from celery import shared_task
from django.utils import timezone
from datetime import timedelta, datetime
import pytz

from app.models import Attendance
from notifications.models import UserNotification


# ---------------------------------------------------------------------------
# Appraisal Cycle auto-status
# ---------------------------------------------------------------------------

@shared_task
def sync_appraisal_cycle_statuses():
    """
    Runs every hour.
    - draft/upcoming -> active  on the start date, once the cycle has questions
    - active -> completed  after the end date, when every deadline and approved extension has passed.
      It stays open until the end date because HR writes the final appraisal after the last deadline.
    """
    from django.db.models import Q
    from .models import AppraisalCycle, AppraisalExtension
    today = timezone.localdate()
    now   = timezone.now()

    activated = AppraisalCycle.objects.filter(
        status__in=['draft', 'upcoming'], start_date__lte=today, end_date__gte=today,
        pk__in=AppraisalCycle.objects.filter(questions__isnull=False).values('pk'),
    ).update(status='active')

    completed = AppraisalCycle.objects.filter(
        Q(peer_deadline__isnull=True) | Q(peer_deadline__lt=now),
        status='active', end_date__lt=today, self_appraisal_deadline__lt=now, manager_eval_deadline__lt=now,
    ).exclude(
        pk__in=AppraisalExtension.objects.filter(status='approved', extended_deadline__gt=now).values('cycle_id'),
    ).update(status='completed')

    return {'activated': activated, 'completed': completed}


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _send_missing_checkout_fcm_and_inapp(employee, attendance, title, message):
    from notifications.service import send_fcm_to_users
    UserNotification.objects.create(
        recipient=employee,
        title=title,
        message=message,
        related_object_id=attendance.id,
    )
    try:
        send_fcm_to_users(
            user_ids=[employee.user_id],
            notif_type='attendance',
            message=message,
            sender=None,
            title=title,
            related_object_id=attendance.id,
            create_user_notifications=False,
            send_teams=False,
        )
    except Exception:
        pass


def _send_missing_checkout_email(employee, title, plain_message,
                                  checkin_time='', shift_end_time='', attendance_date=''):
    from django.core.mail import EmailMultiAlternatives
    from django.conf import settings
    from django.template.loader import render_to_string
    from django.utils import timezone
    import logging
    logger = logging.getLogger(__name__)

    if not employee.email:
        logger.warning('Missing checkout email skipped: employee %s has no email', employee.id)
        return

    portal_url = getattr(settings, 'HRMS_PORTAL_URL', 'http://localhost:5173')

    html_body = render_to_string('emails/missing_checkout.html', {
        'subject': title,
        'employee_name': f"{employee.first_name or ''} {employee.last_name or ''}".strip() or employee.email,
        'checkin_time': checkin_time,
        'shift_end_time': shift_end_time,
        'attendance_date': attendance_date or str(timezone.localdate()),
        'portal_url': portal_url,
        'year': timezone.localdate().year,
    })

    try:
        msg = EmailMultiAlternatives(
            subject=title,
            body=plain_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[employee.email],
        )
        msg.attach_alternative(html_body, 'text/html')
        msg.send(fail_silently=False)
    except Exception as exc:
        logger.error('Missing checkout email failed for %s: %s', employee.email, exc)


# ---------------------------------------------------------------------------
# Task 1: Same-day alert — 2 hours after shift checkout
# ---------------------------------------------------------------------------

@shared_task
def send_missing_checkout_alerts():
    """
    Runs every 30 minutes. For each employee whose shift checkout time was
    2+ hours ago and who still hasn't checked out, sends FCM push + email.
    Idempotent per employee: skips anyone already flagged MISSING_CHECKOUT_ALERTED.
    """
    from django.conf import settings
    if not getattr(settings, 'CHECKOUT_REMINDER_ENABLED', False):
        return {'alerted': 0, 'disabled': True}
    from app.models import ShiftPolicy
    tz = pytz.timezone('Asia/Kolkata')
    now = timezone.now()
    today = timezone.localdate()

    from employee.presence_engine import day_window, new_rule
    atts = Attendance.objects.filter(
        date__range=(today - timedelta(days=1), today),  # yesterday: shifts that end after midnight
        check_in__isnull=False,
        check_out__isnull=True,
    ).select_related('employee', 'employee__shift_assigned', 'employee__user', 'employee__company').order_by('employee_id', '-date', 'id')

    seen_employees: set = set()
    alerted = 0

    for a in atts:
        emp = a.employee

        # One alert per employee per day regardless of duplicate rows
        if (emp.id, a.date) in seen_employees or (a.date < today and not new_rule(a.date)):
            continue
        seen_employees.add((emp.id, a.date))

        from employee.presence_engine import is_working_day
        if not is_working_day(emp, a.date):
            continue

        # Prefer employee's own assigned shift; fall back to any company shift
        shift = emp.shift_assigned
        if not shift:
            shift = ShiftPolicy.objects.filter(company=emp.company).first()
        if not shift:
            continue

        remarks = a.remarks or ''
        shift_time_str = shift.checkout.strftime('%H:%M')
        alert_flag = f"MISSING_CHECKOUT_ALERTED_AT_{shift_time_str}"
        if alert_flag in remarks:
            continue

        # Build shift checkout datetime; handle overnight shifts
        shift = shift.at(a.date)
        checkout_dt = tz.localize(datetime.combine(a.date, shift.checkout))
        if shift.checkin >= shift.checkout:
            checkout_dt += timedelta(days=1)

        if now < (day_window(emp, a.date, now)[1] if new_rule(a.date) else checkout_dt + timedelta(hours=2)):
            continue

        # Stamp ALL duplicate rows for this employee+date so no row re-alerts
        new_flags = f"MISSING_CHECKOUT | MISSING_CHECKOUT_ALERTED | {alert_flag}"
        # Deduplicate existing flags to keep remarks clean
        existing_parts = [p.strip() for p in remarks.split('|') if p.strip()]
        for flag in [f"MISSING_CHECKOUT_ALERTED_AT_{shift_time_str}", 'MISSING_CHECKOUT', 'MISSING_CHECKOUT_ALERTED']:
            if flag not in existing_parts:
                existing_parts.append(flag)
        stamped_remarks = ' | '.join(existing_parts)

        Attendance.objects.filter(
            employee=emp, date=a.date,
            check_in__isnull=False, check_out__isnull=True,
        ).update(remarks=stamped_remarks)

        checkin_local = timezone.localtime(a.check_in, tz).strftime('%H:%M')
        shift_end_local = shift.checkout.strftime('%H:%M')
        title = "Checkout Reminder"
        message = (
            f"Hi {emp.first_name}, you checked in at {checkin_local} on {a.date:%d %b %Y} "
            "but haven't checked out yet. Please check out now or "
            "your attendance will be marked as missing checkout."
        )
        _send_missing_checkout_fcm_and_inapp(emp, a, title, message)
        _send_missing_checkout_email(
            emp, title, message,
            checkin_time=checkin_local,
            shift_end_time=shift_end_local,
            attendance_date=a.date.strftime('%d %b %Y'),
        )
        alerted += 1

    return {'alerted': alerted}


# ---------------------------------------------------------------------------
# Task 2: Morning alert — triggered on next-day check-in
# ---------------------------------------------------------------------------

@shared_task
def send_late_checkout_morning_alert(employee_id, attendance_id):
    """
    Fired from CheckInAPIView when yesterday's attendance has MISSING_CHECKOUT.
    Sends FCM push + in-app + email telling the employee to contact their manager.
    """
    from app.models import Employee
    try:
        emp = Employee.objects.get(id=employee_id)
        a = Attendance.objects.get(id=attendance_id)
    except Exception:
        return

    title = "Missing Checkout — Action Required"
    message = (
        f"Hi {emp.first_name}, yesterday ({a.date.strftime('%d %b %Y')}) you forgot "
        "to check out. Your attendance has been marked as late checkout. "
        "Please contact your manager to confirm and maintain correct attendance records."
    )
    tz = pytz.timezone('Asia/Kolkata')
    checkin_local = timezone.localtime(a.check_in, tz).strftime('%H:%M') if a.check_in else ''
    _send_missing_checkout_fcm_and_inapp(emp, a, title, message)
    _send_missing_checkout_email(
        emp, title, message,
        checkin_time=checkin_local,
        attendance_date=a.date.strftime('%d %b %Y'),
    )


# ---------------------------------------------------------------------------
# Task 3: Daily morning sweep (existing, extended with FCM + email)
# ---------------------------------------------------------------------------

@shared_task
def flag_missing_checkouts():
    """
    Runs every 30 minutes. Finds attendances whose shift window has ended (2 hours
    after the shift) with check_in but no check_out, marks MISSING_CHECKOUT in remarks, and sends in-app
    notification + FCM push + email to each affected employee.
    """
    from employee.presence_engine import day_window, manual_locked
    now, today = timezone.now(), timezone.localdate()
    atts = Attendance.objects.filter(
        date__range=(today - timedelta(days=1), today),
        check_in__isnull=False,
        check_out__isnull=True,
    ).select_related('employee', 'employee__user')

    count = 0
    for a in atts:
        note = 'MISSING_CHECKOUT'
        if note in (a.remarks or ''):
            continue  # already told
        if now < day_window(a.employee, a.date, now)[1] or manual_locked(a.employee)[1]:
            continue  # still running, or closed automatically from Teams
        a.remarks = ' | '.join(p for p in (a.remarks, note) if p)
        a.save(update_fields=['remarks'])

        emp = a.employee
        try:
            check_in_local = timezone.localtime(a.check_in).strftime('%H:%M:%S')
        except Exception:
            check_in_local = 'Unknown'

        title = "Missing Checkout Detected"
        message = (
            f"Hi {emp.first_name}, you checked in on {a.date} at {check_in_local} "
            "but did not check out. Your attendance has been marked as late checkout. "
            "Please contact your manager to confirm and maintain correct attendance records."
        )

        _send_missing_checkout_fcm_and_inapp(emp, a, title, message)
        _send_missing_checkout_email(emp, title, message)
        count += 1

    return {'flagged': count}
