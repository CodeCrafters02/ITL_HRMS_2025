from datetime import datetime, timedelta

# Monday=0 … Sunday=6  (matches Python's date.weekday())
_DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def get_missing_checkout(employee, today):
    """
    Return (Attendance, date) for the most recent past *working* day on which
    the employee genuinely checked in but never checked out.

    Skips:
    - Company holidays and the department's configured weekend days
    - Auto-generated / placeholder records (remarks contain 'Off day',
      'No attendance record', 'auto', etc.)
    Looks back up to 14 calendar days.
    Returns (None, None) when nothing is found or on any unexpected error.
    """
    # Remarks substrings that indicate a system-generated placeholder row,
    # NOT a real employee check-in.
    # Only skip explicit non-working-day markers. A row is already required to
    # have a real check_in below, so stale 'no attendance record' / 'auto'
    # remarks on a genuine check-in must NOT suppress the missing-checkout alert.
    SKIP_REMARKS = ('off day', 'holiday')

    try:
        from app.models import CalendarEvent, DepartmentWiseWorkingDays, Attendance

        # Weekend days from the employee's department config (default: Sat + Sun)
        from app.utils import is_rule_off_day
        weekend_names = {'Saturday', 'Sunday'}
        dwwd = None
        if getattr(employee, 'department_id', None):
            dwwd = DepartmentWiseWorkingDays.objects.filter(
                department_id=employee.department_id
            ).first()
            if dwwd and dwwd.weekend_days:
                weekend_names = set(dwwd.weekend_days)

        # Company holiday dates
        holiday_dates: set = set()
        if getattr(employee, 'company_id', None):
            holiday_dates = set(
                CalendarEvent.objects.filter(
                    is_holiday=True,
                    company_id=employee.company_id,
                ).values_list('date', flat=True)
            )

        for days_back in range(1, 15):
            check_date = today - timedelta(days=days_back)

            # Skip weekends
            dwd = dwwd.at(check_date) if dwwd else None
            wn = set(dwd.weekend_days) if dwd and dwd.weekend_days else {'Saturday', 'Sunday'}
            if _DAY_NAMES[check_date.weekday()] in wn or is_rule_off_day(dwwd, check_date):
                continue

            # Skip holidays
            if check_date in holiday_dates:
                continue

            att = Attendance.objects.filter(
                employee=employee,
                date=check_date,
                check_in__isnull=False,   # must have genuinely checked in
            ).first()

            # No real check-in that day (absent / leave): look at the day before.
            if not att:
                continue

            # Skip system-generated / placeholder records
            remarks_lower = (att.remarks or '').lower()
            if any(kw in remarks_lower for kw in SKIP_REMARKS):
                continue

            # This is the most recent previous working day with a real check-in.
            # Alert only if it was left without a check-out; if it was completed
            # normally, stop here so an older miss is not re-reported every day.
            if att.check_out is None:
                return att, check_date
            return None, None

        return None, None
    except Exception:
        return None, None


def calculate_worked_time(check_in, check_out=None, now=None):
    """
    Calculates total worked time.
    Returns tuple: (formatted string, total seconds)
    """
    if not check_in:
        return "0h 0m", 0

    end_time = check_out or now or datetime.now(check_in.tzinfo)
    total_seconds = int((end_time - check_in).total_seconds())
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    return f"{hours}h {minutes}m", total_seconds


def calculate_effective_time(check_in, break_minutes=0, check_out=None, now=None):
    """
    Calculates effective work time after subtracting break time.
    Returns dict: {'formatted': 'Xh Xm', 'seconds': Y}
    """
    if not check_in:
        return {"formatted": "0h 0m", "seconds": 0}

    end_time = check_out or now or datetime.now(check_in.tzinfo)
    total_seconds = int((end_time - check_in).total_seconds())
    effective_seconds = max(total_seconds - (break_minutes * 60), 0)
    hours = effective_seconds // 3600
    minutes = (effective_seconds % 3600) // 60
    return {
        "formatted": f"{hours}h {minutes}m",
        "seconds": effective_seconds
    }


def sync_enrollment_progress(enrollment):
    """Keep the saved progress and status in step with the finished lessons."""
    from django.utils import timezone
    total = enrollment.course.contents.count()
    done = enrollment.lesson_progress.filter(is_completed=True).count()
    enrollment.progress_percentage = min(100, round(done * 100 / total)) if total else 0
    if done and enrollment.status == 'enrolled':
        enrollment.status, enrollment.started_at = 'in_progress', enrollment.started_at or timezone.now()
    enrollment.save(update_fields=['progress_percentage', 'status', 'started_at'])


def issue_certificate_if_eligible(enrollment, request=None):
    """
    Auto-issue a course-completion Certificate once an employee has finished
    every syllabus item and passed every quiz/assessment attached to the
    course. Idempotent — a Certificate is only ever created once per
    (employee, course).
    """
    import uuid
    from django.core.files.base import ContentFile
    from django.utils import timezone
    from .models import CourseContent, LessonProgress, Assessment, AssessmentAttempt, Certificate, ComplianceAssignment

    course = enrollment.course
    employee = enrollment.employee

    lessons = CourseContent.objects.filter(course=course).count()
    quizzes = Assessment.objects.filter(course=course, questions__isnull=False).distinct()
    if not lessons and not quizzes:
        return
    if LessonProgress.objects.filter(enrollment=enrollment, is_completed=True).count() < lessons:
        return
    passed = AssessmentAttempt.objects.filter(employee=employee, assessment__in=quizzes, is_passed=True).values('assessment').distinct().count()
    if passed < len(quizzes):
        return

    if enrollment.status != 'completed':
        enrollment.status, enrollment.completed_at, enrollment.progress_percentage = 'completed', timezone.now(), 100
        enrollment.save(update_fields=['status', 'completed_at', 'progress_percentage'])
    ComplianceAssignment.objects.filter(employee=employee, course=course).exclude(status='completed').update(status='completed', completed_at=timezone.now())

    if Certificate.objects.filter(employee=employee, course=course).exists():
        return

    from app.utils import generate_certificate_pdf

    company = getattr(employee, 'company', None)
    certificate_number = f"CERT-{course.id}-{employee.id}-{uuid.uuid4().hex[:8].upper()}"
    issue_date = timezone.now().date()
    pdf_buffer = generate_certificate_pdf(employee, course, certificate_number, issue_date, request=request)

    certificate = Certificate.objects.create(
        employee=employee,
        course=course,
        certificate_name=f"{course.title} - Certificate of Completion",
        issuing_authority=company.name if company and getattr(company, 'name', None) else '',
        source='internal',
        certificate_number=certificate_number,
        issue_date=issue_date,
        status='valid',
    )
    certificate.certificate_file.save(f"certificate_{certificate_number}.pdf", ContentFile(pdf_buffer.read()), save=True)
    return certificate
