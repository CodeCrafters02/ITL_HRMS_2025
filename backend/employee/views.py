from rest_framework import viewsets, generics,permissions, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404
from rest_framework.decorators import action
from django.utils import timezone
from datetime import datetime, timedelta
import pytz
import calendar
from datetime import date
from django.db.models import Q, Prefetch, Max, Exists, OuterRef, Count, Avg
from django.db.models.functions import TruncMonth
from rest_framework.views import APIView
from calendar import month_name
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters
from rest_framework.pagination import PageNumberPagination




class Pagination(PageNumberPagination):
    page_query_param = "page"
    page_size_query_param = "limit"
    page_size = 10
    max_page_size = 100

    def get_paginated_response(self, data):
        current_page = self.page.number
        total_pages = self.page.paginator.num_pages

        next_page = self.page.next_page_number() if self.page.has_next() else None
        previous_page = self.page.previous_page_number() if self.page.has_previous() else None

        return Response({
            "count": self.page.paginator.count,
            "next": next_page,            # ✅ numeric next
            "previous": previous_page,    # ✅ numeric previous
            "current_page": current_page,
            "total_pages": total_pages,
            "results": data,
        })



class EmployeePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 100
from .utils import calculate_worked_time, calculate_effective_time, get_missing_checkout
from app.utils import is_rule_off_day
import re
from app.models import (
    Attendance,
    Notification,
    LearningCorner,
    LearningCornerMedia,
    ShiftPolicy,
    Employee,
    BreakLog,
    Payroll,
    CalendarEvent,
    EmpLeave,
    CompanyPolicies,
    Level,
    Designation,
    DepartmentWiseWorkingDays,
    Department,
)
from .models import *


def open_attendance(employee, today=None):
    """The running shift's record or, just after a shift that ended after midnight, yesterday's while it is still open."""
    from employee.presence_engine import working_date
    rows = Attendance.objects.filter(employee=employee, check_in__isnull=False).order_by('-check_in')
    running = rows.filter(date=working_date(employee)).first()
    if running:
        return running
    today = today or timezone.localdate()
    record = rows.filter(date=today).first()
    shift = employee.shift_assigned
    if record or not shift or shift.checkin < shift.checkout:
        return record
    started = rows.filter(date=today - timedelta(days=1), check_out__isnull=True).first()
    return started if started and timezone.now() - started.check_in < timedelta(hours=18) else None


def close_stale_breaks(employee, attendance):
    """End breaks left running on an earlier day, so they neither block a new break nor count for days."""
    for b in BreakLog.objects.filter(employee=employee, end__isnull=True, start__isnull=False).exclude(attendance=attendance).select_related('attendance', 'break_config'):
        planned = b.start + timedelta(minutes=b.break_config.duration_minutes or 0 if b.break_config else 0)
        out = b.attendance.check_out if b.attendance else None
        b.end = max(b.start, min(planned, out) if out else planned)
        b.duration_minutes = int((b.end - b.start).total_seconds() // 60)
        b.save()


def _employee_access_denied(user):
    """True if user may not use employee endpoints. In DEBUG, an admin who has an
    Employee profile is allowed (dev convenience); production stays employee-only."""
    from django.conf import settings
    from app.models import Employee as _Emp
    if getattr(user, 'role', None) == 'employee':
        return False
    if settings.DEBUG and getattr(user, 'is_authenticated', False):
        return not _Emp.objects.filter(email=user.email).exists()
    return True
from .serializers import *

def get_short_break_daily_quota_minutes(company):
    """
    Company-level daily short-break quota configured in Break Config.
    """
    configured_max = (
        BreakConfig.objects.filter( company=company, enabled=True,break_choice='short_break',
            max_short_break_daily_minutes__isnull=False,).aggregate(max_daily=Max('max_short_break_daily_minutes')).get('max_daily')or 0)
    return int(configured_max)


class EmployeeCompanyInfoAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        employee = getattr(request.user, "employee_profile", None)
        if not employee or not employee.company:
            return Response({"detail": "No company linked."}, status=404)
        company = employee.company
        return Response({
            "company_id": company.id,
            "company_name": company.name,
            "company_logo_url": request.build_absolute_uri(company.logo.url) if company.logo else None
        })

class EmployeeIdAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        try:
            employee = Employee.objects.get(user=user)
        except Employee.DoesNotExist:
            return Response({'detail': 'Employee profile not found.'}, status=404)
        serializer = ReportingManagerSerializer(employee)
        return Response(serializer.data)
    
class ReportingManagerAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        manager_id = request.query_params.get('manager_id')

        if manager_id:
            # Fetch reportees for given manager
            employees = Employee.objects.filter(reporting_manager_id=manager_id, company=request.user.company) if str(manager_id).isdigit() else Employee.objects.none()
        else:
            # Fetch distinct reporting managers
            manager_ids = (
                Employee.objects.filter(company=request.user.company).exclude(reporting_manager__isnull=True)
                .values_list('reporting_manager_id', flat=True)
                .distinct()
            )
            employees = Employee.objects.filter(id__in=list(manager_ids), company=request.user.company)

        serializer = ReportingManagerSerializer(employees, many=True)
        return Response(serializer.data)


class EmployeeAnnouncementsAPIView(generics.ListAPIView):
    serializer_class = AnnouncementSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        employee = getattr(self.request.user, "employee_profile", None)
        if not employee or not employee.company_id:
            return Announcement.objects.none()
        qs = Announcement.objects.filter(company_id=employee.company_id, is_active=True)
        limit = self.request.query_params.get("limit")
        if limit:
            try:
                limit_i = int(limit)
                if 0 < limit_i <= 50:
                    return qs[:limit_i]
            except Exception:
                pass
        return qs


class TimeLogMetaAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        employee = getattr(request.user, "employee_profile", None)
        if not employee or not employee.company_id:
            return Response({"detail": "No company linked."}, status=404)
        projects = Project.objects.filter(company_id=employee.company_id, is_active=True).order_by("name")
        return Response(
            {
                "projects": ProjectSerializer(projects, many=True).data,
            }
        )


class TimeLogListCreateAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        employee = getattr(request.user, "employee_profile", None)
        if not employee:
            return Response({"detail": "Employee not found."}, status=404)
        date_str = request.query_params.get("date")
        if date_str:
            try:
                target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
            except Exception:
                return Response({"detail": "Invalid date format. Use YYYY-MM-DD."}, status=400)
        else:
            target_date = timezone.localdate()

        qs = TimeEntry.objects.filter(employee_id=employee.id, date=target_date).select_related("project")
        return Response({"date": str(target_date), "entries": TimeEntrySerializer(qs, many=True).data})

    def post(self, request):
        employee = getattr(request.user, "employee_profile", None)
        if not employee or not employee.company_id:
            return Response({"detail": "Employee not found."}, status=404)

        ser = TimeEntryCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data

        entry_date = data.get("date") or timezone.localdate()
        if entry_date > timezone.localdate():
            return Response({"detail": "Time can't be logged for a future date."}, status=400)
        logged = sum(TimeEntry.objects.filter(employee_id=employee.id, date=entry_date).values_list('minutes', flat=True))
        if logged + data["minutes"] > 24 * 60:
            return Response({"detail": f"A day has only 24 hours. {logged // 60}h {logged % 60}m is already logged for this date."}, status=400)
        project_id = data["project_id"]
        try:
            project = Project.objects.get(id=project_id, company_id=employee.company_id, is_active=True)
        except Project.DoesNotExist:
            return Response({"detail": "Invalid project."}, status=400)

        entry = TimeEntry.objects.create(
            employee_id=employee.id,
            date=entry_date,
            project=project,
            job_name=data.get("job_name", ""),
            description=data.get("description", ""),
            minutes=data["minutes"],
        )

        return Response(TimeEntrySerializer(entry).data, status=201)


class EmployeeGeofenceConfigAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from app.models import OfficeLocation
        from app.models import WFHRequest
        WFHRequest.apply_due()  # a period may have started or ended since the last background run
        user = request.user
        if not user.company:
            return Response({"detail": "No company linked."}, status=404)
        
        emp = getattr(user, 'employee_profile', None)
        is_wfh = (emp.work_location == 'home') if emp else False

        configs = OfficeLocation.objects.filter(company=user.company, is_active=True, enable_geofencing=True)
        data = []
        for config in configs:
            if config.latitude and config.longitude:
                data.append({
                    "id": config.id,
                    "name": config.name,
                    "latitude": float(config.latitude),
                    "longitude": float(config.longitude),
                    "radius": config.radius
                })
        
        # Geofencing is required only if NOT WFH and there are active configs
        geofence_required = not is_wfh and len(data) > 0

        return Response({
            "office_locations": data,
            "is_wfh": is_wfh,
            "geofence_required": geofence_required
        })


class CheckInAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if _employee_access_denied(user):
            return Response({"detail": "Unauthorized."}, status=403)

        try:
            employee = Employee.objects.get(email=user.email)
        except Employee.DoesNotExist:
            return Response({"detail": "Employee record not found."}, status=404)

        from employee.presence_engine import manual_locked
        if manual_locked(employee)[0]:
            return Response({"detail": "Attendance is controlled by Microsoft Teams status and cannot be changed from HRMS."}, status=403)

        # GPS Security Check (Backend validation)
        from app.models import WFHRequest
        WFHRequest.apply_due()
        lat = request.data.get('lat')
        lon = request.data.get('lon')
        from app.utils import validate_geofence
        is_allowed, error_msg = validate_geofence(user, lat, lon, None)
        if not is_allowed:
            return Response({"detail": error_msg}, status=403)

        from employee.presence_engine import check_in_window, new_rule
        tz = pytz.timezone('Asia/Kolkata')
        now_dt = timezone.localtime(timezone.now(), tz)
        today = now_dt.date()
        window = None
        if new_rule(today):
            window, error = check_in_window(employee, now_dt)
            if error:
                return Response({"detail": error}, status=400)
            today = window.d if window else today

        # Prefer the record that already has check_in so we don't create a duplicate
        existing = (
            Attendance.objects
            .filter(employee=employee, date=today, check_in__isnull=False)
            .order_by('id')
            .first()
        ) or Attendance.objects.filter(employee=employee, date=today).order_by('id').first()

        if existing and existing.check_in:
            return Response({
                "detail": f"Already checked in at {existing.check_in.astimezone(tz).strftime('%H:%M:%S')}"
            }, status=400)

        shifts = [employee.shift_assigned.at(today)] if employee.shift_assigned else list(ShiftPolicy.objects.filter(company=employee.company))
        if not shifts:
            return Response(
                {"detail": "No shift policy configured. Please contact HR/admin."},
                status=status.HTTP_409_CONFLICT,
            )

        selected_shift = None
        early_checkin_buffer = timedelta(hours=2)
        min_work_time = timedelta(hours=2)

        for shift in shifts:
            shift_start_dt = tz.localize(datetime.combine(today, shift.checkin))
            shift_end_dt = tz.localize(datetime.combine(today, shift.checkout))
            if shift.checkin > shift.checkout:
                shift_end_dt += timedelta(days=1)
            early_window_start = shift_start_dt - early_checkin_buffer
            if early_window_start <= now_dt < shift_end_dt:
                if shift_end_dt - now_dt >= min_work_time:
                    selected_shift = shift
                    break

        if window:
            selected_shift = window.shift.at(today)
        if not selected_shift:
            selected_shift = min(
                shifts,
                key=lambda s: (
                    (
                        tz.localize(datetime.combine(today, s.checkin)) - now_dt
                        if tz.localize(datetime.combine(today, s.checkin)) > now_dt
                        else tz.localize(datetime.combine(today + timedelta(days=1), s.checkin)) - now_dt
                    ).total_seconds()
                )
            )

        grace = selected_shift.grace()
        shift_start_dt = tz.localize(datetime.combine(today, selected_shift.checkin))
        if not window and selected_shift.checkin > selected_shift.checkout and now_dt.time() < selected_shift.checkout:
            shift_start_dt -= timedelta(days=1)
        shift_start_with_grace = shift_start_dt + grace

        is_late = now_dt > shift_start_with_grace

        # Reuse the existing record fetched above (handles duplicate-row DBs safely)
        if existing:
            existing.check_in = now_dt
            existing.is_present = True
            existing.company = employee.company
            existing.save(update_fields=['check_in', 'is_present', 'company'])
            attendance = existing
        else:
            attendance = Attendance.objects.create(
                employee=employee,
                company=employee.company,
                date=today,
                check_in=now_dt,
                is_present=True,
            )

        from employee.presence_engine import set_manual_status
        set_manual_status(employee, 'online')

        # Detect missing checkout, skipping weekends and holidays
        missing_checkout_att, missing_checkout_date_val = get_missing_checkout(employee, today)

        if missing_checkout_att:
            try:
                # Stamp the flag so the admin grid and Celery daily task can see it
                if 'MISSING_CHECKOUT' not in (missing_checkout_att.remarks or ''):
                    missing_checkout_att.remarks = (
                        f"{missing_checkout_att.remarks} | MISSING_CHECKOUT"
                        if missing_checkout_att.remarks
                        else 'MISSING_CHECKOUT'
                    )
                    missing_checkout_att.save(update_fields=['remarks'])
                from employee.tasks import send_late_checkout_morning_alert
                send_late_checkout_morning_alert.delay(employee.id, missing_checkout_att.id)
            except Exception:
                # Celery broker may not be running — check-in must never fail because of this
                pass

        serializer = EmployeeAttendanceSerializer(attendance)
        return Response({
            "detail": f"Checked in at {now_dt.strftime('%H:%M:%S')} for shift {selected_shift.shift_type}",
            "is_late": is_late,
            "attendance": serializer.data,
            "missing_checkout_yesterday": missing_checkout_att is not None,
            "missing_checkout_date": str(missing_checkout_date_val) if missing_checkout_date_val else None,
        })


class CheckOutAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if _employee_access_denied(user):
            return Response({"detail": "Unauthorized."}, status=403)

        try:
            employee = Employee.objects.get(email=user.email)
        except Employee.DoesNotExist:
            return Response({"detail": "Employee not found."}, status=404)

        from employee.presence_engine import manual_locked
        if manual_locked(employee)[1]:
            return Response({"detail": "Attendance is controlled by Microsoft Teams status and cannot be changed from HRMS."}, status=403)

        # GPS Security Check (Backend validation)
        lat = request.data.get('lat')
        lon = request.data.get('lon')
        from app.utils import validate_geofence
        is_allowed, error_msg = validate_geofence(user, lat, lon, None)
        if not is_allowed:
            return Response({"detail": error_msg}, status=403)

        today = timezone.localdate()
        now_dt = timezone.localtime(timezone.now(), pytz.timezone('Asia/Kolkata'))

        # Use filter+first to safely handle duplicate rows in the table
        attendance = open_attendance(employee, today)
        if not attendance:
            return Response({"detail": "No check-in record found for today."}, status=404)

        if attendance.check_out:
            return Response({"detail": "Already checked out today."}, status=400)

        # Auto-end any active break before checkout so break duration is always captured.
        active_break = BreakLog.objects.filter(
            employee=employee,
            attendance=attendance,
            end__isnull=True,
        ).last()
        if active_break:
            active_break.end = now_dt
            if active_break.start:
                active_break.duration_minutes = max(0, int((active_break.end - active_break.start).total_seconds() // 60))
            active_break.save()

        close_stale_breaks(employee, attendance)
        attendance.check_out = now_dt
        attendance.calculate_work_duration()
        attendance.save()

        from employee.presence_engine import set_manual_status
        set_manual_status(employee, 'offline')

        serializer = EmployeeAttendanceSerializer(attendance)
        return Response({
            "detail": f"Checked out at {now_dt.strftime('%H:%M:%S')}",
            "attendance": serializer.data
        })

# class DashboardAPIView(APIView):
#     permission_classes = [IsAuthenticated]

#     def get(self, request):
#         user = request.user
#         if _employee_access_denied(user):
#             return Response({"detail": "Unauthorized. Employee role required."}, status=403)

#         try:
#             # Get employee
#             employee = Employee.objects.get(email=user.email)
#             today = timezone.localdate()
#             tz = pytz.timezone('Asia/Kolkata')
#             now = timezone.localtime(timezone.now(), tz)

#             # Today's attendance
#             attendance = Attendance.objects.filter(employee=employee, date=today).first()
#             punch_in = attendance.check_in if attendance else None
#             punch_out = attendance.check_out if attendance else None

#             # Active break
#             active_break = BreakLog.objects.filter(employee=employee, start__date=today, end__isnull=True).first()

#             # Recent finished breaks
#             recent_breaks = BreakLog.objects.filter(
#                 employee=employee,
#                 start__date=today,
#                 end__isnull=False
#             ).order_by('-start')[:5]

#             # Total break minutes
#             breaks = BreakLog.objects.filter(employee=employee, start__date=today, end__isnull=False)
#             break_minutes = sum(int((b.end - b.start).total_seconds() // 60) for b in breaks)

#             # Employee's assigned shift
#             shift = getattr(employee, 'shift_assigned', None)

#             # Late check-in
#             is_late = False
#             if attendance and punch_in and shift:
#                 grace = shift.grace_period or timedelta(minutes=15)
#                 shift_start_dt = datetime.combine(today, shift.checkin)
#                 shift_start_aware = tz.localize(shift_start_dt)
#                 if punch_in > (shift_start_aware + grace):
#                     is_late = True

#             # Overtime calculation
#             overtime = None
#             if attendance and punch_out and shift:
#                 shift_start_dt = datetime.combine(today, shift.checkin)
#                 shift_end_dt = datetime.combine(today, shift.checkout)
#                 # Overnight shift
#                 if shift.checkin > shift.checkout:
#                     shift_end_dt += timedelta(days=1)
#                 shift_end_aware = tz.localize(shift_end_dt)

#                 if punch_out > shift_end_aware:
#                     overtime_delta = punch_out - shift_end_aware
#                     overtime_minutes = overtime_delta.total_seconds() // 60
#                     overtime = {
#                         'hours': int(overtime_minutes // 60),
#                         'minutes': int(overtime_minutes % 60),
#                         'total': round(overtime_minutes / 60, 2)
#                     }

#             # Latest payroll
#             latest_payroll = Payroll.objects.filter(employee=employee).order_by('-payroll_date').first()
#             latest_payroll_data = {
#                 'amount': latest_payroll.net_pay,
#                 'date': latest_payroll.payroll_date
#             } if latest_payroll else None

#             # Birthday message
#             birthday_message = None
#             if employee.date_of_birth:
#                 if employee.date_of_birth.day == today.day and employee.date_of_birth.month == today.month:
#                     birthday_message = f"Happy Birthday, {employee.first_name}! 🎉"

#             # ------------------------
#             # Attendance score calculation
#             # ------------------------
#             attendance_score = 100
#             if not attendance or not punch_in:
#                 attendance_score = 0  # absent
#             else:
#                 # Deduct for late check-in
#                 if is_late:
#                     attendance_score -= 10

#                 # Deduct for short work duration (less than 8 hours)
#                 if punch_in:
#                     end_time = punch_out or now
#                     worked_minutes = int((end_time - punch_in).total_seconds() // 60) - break_minutes
#                     worked_hours = worked_minutes / 60
#                     if worked_hours < 8:
#                         missing_hours = 8 - worked_hours
#                         attendance_score -= min((missing_hours / 0.5) * 2, 20)  # 2 points per 30 min short

#                 # Deduct for long breaks (>60 minutes)
#                 if break_minutes > 60:
#                     attendance_score -= min((break_minutes - 60) / 10, 10)  # 1 point per 10 min extra

#             attendance_score = max(int(round(attendance_score)), 0)

#             # Dashboard response
#             dashboard_data = {
#                 'employee_name': f"{employee.first_name} {employee.last_name}",
#                 'employee_photo': request.build_absolute_uri(employee.photo.url) if employee.photo else None,
#                 'checkin_time': timezone.localtime(punch_in, tz).strftime('%H:%M:%S') if punch_in else None,
#                 'checkout_time': timezone.localtime(punch_out, tz).strftime('%H:%M:%S') if punch_out else None,
#                 'is_late': is_late,
#                 'total_worked': calculate_worked_time(punch_in, punch_out, now)[0],
#                 'effective_time': calculate_effective_time(punch_in, break_minutes, punch_out, now)['formatted'],
#                 'total_break_minutes': break_minutes,
#                 'attendance_score': attendance_score,  # ✅ New field added
#                 'shift_name': shift.shift_type if shift else 'Not assigned',
#                 'shift_timing': f"{shift.checkin.strftime('%H:%M')} - {shift.checkout.strftime('%H:%M')}" if shift else '--:--',
#                 'server_time': now.strftime('%Y-%m-%d %H:%M:%S'),
#                 'active_break': {
#                     'type': active_break.break_config.get_break_choice_display() if active_break and active_break.break_config else None,
#                     'break_config_id': active_break.break_config.id if active_break and active_break.break_config else None,
#                     'start_time': timezone.localtime(active_break.start, tz).strftime('%H:%M:%S') if active_break else None
#                 } if active_break else None,
#                 'recent_breaks': [
#                     {
#                         'type': br.break_config.get_break_choice_display() if br.break_config else None,
#                         'break_config_id': br.break_config.id if br.break_config else None,
#                         'start_time': timezone.localtime(br.start, tz).strftime('%H:%M:%S'),
#                         'end_time': timezone.localtime(br.end, tz).strftime('%H:%M:%S')
#                     } for br in recent_breaks
#                 ] if recent_breaks else None,
#                 'overtime': overtime,
#                 'latest_payroll': latest_payroll_data,
#                 'birthday_message': birthday_message,
#             }

#             return Response({"dashboard_data": dashboard_data})

#         except Employee.DoesNotExist:
#             return Response({"detail": "Employee record not found."}, status=404)
#         except Exception as e:
#             return Response({"detail": f"Error: {str(e)}"}, status=500)


class DashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if _employee_access_denied(user):
            return Response({"detail": "Unauthorized. Employee role required."}, status=403)

        try:
            # Get employee
            employee = Employee.objects.get(email=user.email)
            tz = pytz.timezone('Asia/Kolkata')
            now = timezone.localtime(timezone.now(), tz)
            from employee import presence_engine as _pe
            today = _pe.working_date(employee, now)  # after midnight this is still the running shift's date
            if not _pe.teams_managed(employee):
                # the shift is over but its check-out is still missing: keep showing it until they check out
                started = open_attendance(employee)
                if started and not started.check_out and _pe.new_rule(started.date):
                    today = started.date
            on_shift = {'attendance__employee': employee, 'attendance__date': today} if _pe.new_rule(today) else {'start__date': today}

            # Today's attendance
            attendance = Attendance.objects.filter(employee=employee, date=today).first()
            punch_in = attendance.check_in if attendance else None
            punch_out = attendance.check_out if attendance else None

            # Active break
            active_break = BreakLog.objects.filter(employee=employee, end__isnull=True, **on_shift).first()

            # Recent finished breaks
            recent_breaks = BreakLog.objects.filter(
                employee=employee,
                end__isnull=False,
                **on_shift
            ).order_by('-start')[:5]

            # Total completed break minutes for today
            breaks = BreakLog.objects.filter(employee=employee, end__isnull=False, **on_shift)
            break_minutes = sum(int((b.end - b.start).total_seconds() // 60) for b in breaks)
            short_break_minutes = sum(
                int((b.end - b.start).total_seconds() // 60)
                for b in breaks
                if b.break_config and b.break_config.break_choice == 'short_break'
            )
            # Active break contribution (live)
            active_break_live_minutes = 0
            if active_break and active_break.start:
                active_break_live_minutes = max(
                    0,
                    int((now - timezone.localtime(active_break.start, tz)).total_seconds() // 60),
                )
            total_break_minutes_live = break_minutes + active_break_live_minutes
            active_short_break_live_minutes = (
                active_break_live_minutes
                if active_break and active_break.break_config and active_break.break_config.break_choice == 'short_break'
                else 0
            )
            short_break_minutes_live = short_break_minutes + active_short_break_live_minutes
            short_break_quota_minutes = get_short_break_daily_quota_minutes(employee.company)

            # Employee's assigned shift
            shift = getattr(employee, 'shift_assigned', None)

            # Late check-in
            is_late = False
            if attendance and punch_in and shift:
                grace = shift.grace_period or timedelta(minutes=15)
                shift_start_dt = datetime.combine(today, shift.checkin)
                shift_start_aware = tz.localize(shift_start_dt)
                if punch_in > (shift_start_aware + grace):
                    is_late = True

            # Overtime calculation
            overtime = None
            if attendance and punch_out and shift:
                shift_start_dt = datetime.combine(today, shift.checkin)
                shift_end_dt = datetime.combine(today, shift.checkout)
                # Overnight shift
                if shift.checkin > shift.checkout:
                    shift_end_dt += timedelta(days=1)
                shift_end_aware = tz.localize(shift_end_dt)

                if _pe.new_rule(today):
                    ot = int((attendance.overtime_duration or timedelta()).total_seconds() // 60)
                    overtime = {'hours': ot // 60, 'minutes': ot % 60, 'total': round(ot / 60, 2)} if ot else None
                elif punch_out > shift_end_aware:
                    overtime_delta = punch_out - shift_end_aware
                    overtime_minutes = overtime_delta.total_seconds() // 60
                    overtime = {
                        'hours': int(overtime_minutes // 60),
                        'minutes': int(overtime_minutes % 60),
                        'total': round(overtime_minutes / 60, 2)
                    }

            # Latest payroll
            latest_payroll = Payroll.objects.filter(employee=employee).order_by('-payroll_date').first()
            latest_payroll_data = {
                'amount': latest_payroll.net_pay,
                'date': latest_payroll.payroll_date
            } if latest_payroll else None

            # Weekly hours calculation (Sunday to Saturday - current week only)
            # Sunday is the start of the week, Saturday is the end
            # Calculate days back to most recent Sunday
            days_since_sunday = (today.weekday() + 1) % 7  # Mon=1 day back, Tue=2, ..., Sun=0
            week_start = today - timedelta(days=days_since_sunday)  # Most recent Sunday
            week_end = week_start + timedelta(days=6)  # Following Saturday (7-day week)

            
            # Get all attendances for the week
            weekly_attendances = Attendance.objects.filter(
                employee=employee,
                date__range=[week_start, week_end],
                check_in__isnull=False
            )
            
            total_weekly_minutes = 0
            for att in weekly_attendances:
                # Only include completed attendances (checked out) in weekly total
                # Today's ongoing work will be handled separately by frontend
                if _pe.counted_seconds(att) is not None:
                    total_weekly_minutes += _pe.counted_seconds(att) // 60
                elif att.check_out:
                    worked_delta = att.check_out - att.check_in
                    worked_minutes = worked_delta.total_seconds() // 60
                    
                    # Subtract break time for that day
                    day_breaks = BreakLog.objects.filter(
                        employee=employee,
                        start__date=att.date,
                        end__isnull=False
                    )
                    day_break_minutes = sum(int((b.end - b.start).total_seconds() // 60) for b in day_breaks)
                    
                    effective_minutes = max(0, worked_minutes - day_break_minutes)
                    total_weekly_minutes += effective_minutes
            
            weekly_hours = round(total_weekly_minutes / 60, 2)

            # Birthday message
            birthday_message = None
            if employee.date_of_birth:
                if employee.date_of_birth.day == today.day and employee.date_of_birth.month == today.month:
                    birthday_message = f"Happy Birthday, {employee.first_name}! 🎉"

            # ------------------------
            # ✅ Today's work duration (effective time - excludes breaks)
            # ------------------------
            today_work_duration = None
            count_now = now
            if punch_in and _pe.new_rule(today):
                count_now = max(punch_in, min(now, _pe.day_window(employee, today, now)[1]))
            count_out = min(punch_out, count_now) if punch_out else None
            if punch_in:
                end_time = count_out or count_now
                worked_minutes_today = int((end_time - punch_in).total_seconds() // 60)
                # Subtract today's break time
                effective_minutes_today = max(0, worked_minutes_today - total_break_minutes_live)
                worked_hours_today = effective_minutes_today // 60
                worked_mins_today = effective_minutes_today % 60
                today_work_duration = f"{worked_hours_today}h {worked_mins_today}m"

            # Weekly total (already calculated above with breaks subtracted)
            total_weekly_hours = int(total_weekly_minutes // 60)
            total_weekly_mins = int(total_weekly_minutes % 60)
            total_work_duration_week = f"{total_weekly_hours}h {total_weekly_mins}m"

            # Detect missing checkout, skipping weekends and holidays
            _mc_att, missing_checkout_date_val = get_missing_checkout(employee, today)
            missing_checkout_yesterday = _mc_att is not None

            # Teams-managed company: punch, hours, overtime and lateness come from Teams presence
            _status_override = None
            _teams_worked_secs = None
            _teams_live = None
            if _pe.teams_managed(employee):
                _now = timezone.now()
                _t = _pe.day_summary(employee, today, _now)
                punch_in = _t['first']
                punch_out = None if _t['live'] or not _t['last'] else _t['last']
                _status_override = None  # employee.status already mirrors live Teams presence (online/busy/dnd/away/offline)
                _w = int(_t['worked'].total_seconds() // 60)
                _teams_worked_secs = int(_t['worked'].total_seconds())
                _teams_live = bool(_t['live'])
                today_work_duration = f"{_w // 60}h {_w % 60}m" if punch_in else None
                _since = _pe.teams_since(employee)
                _wk = 0.0
                for _i in range((today - week_start).days + 1):
                    _d = week_start + timedelta(days=_i)
                    if _since and _d >= _since:
                        _wk += _pe.day_summary(employee, _d, _now)['worked'].total_seconds() / 60
                    else:
                        _wk += sum(
                            ((a.check_out - a.check_in).total_seconds() // 60)
                            for a in weekly_attendances if a.date == _d and a.check_out
                        )
                total_weekly_minutes = _wk
                weekly_hours = round(_wk / 60, 2)
                total_work_duration_week = f"{int(_wk // 60)}h {int(_wk % 60)}m"
                _sh = getattr(employee, 'shift_assigned', None)
                if _pe.day_type(employee, today)['type'] in _pe.NON_WORKING_KINDS:
                    overtime = {'hours': _w // 60, 'minutes': _w % 60, 'total': round(_w / 60, 2)} if _w else None
                    is_late = False
                elif _sh:
                    _std = int(_sh.full_day_hours() * 60)
                    _ot = max(0, _w - _std)
                    overtime = {'hours': _ot // 60, 'minutes': _ot % 60, 'total': round(_ot / 60, 2)} if _ot else None
                    is_late = bool(punch_in and timezone.localtime(punch_in, tz) >
                                   tz.localize(datetime.combine(today, _sh.checkin)) + (_sh.grace_period or timedelta(minutes=15)))
                else:
                    overtime = None
                    is_late = False

            # Half day / full day progress for today, using the shift version active today
            _day_shift = shift.at(today) if shift else None
            _half_secs = int(((_day_shift.half_day_hours() if _day_shift else 4.0)) * 3600)
            _full_secs = int(((_day_shift.full_day_hours() if _day_shift else 8.0)) * 3600)
            if _teams_worked_secs is not None:
                _worked_secs = _teams_worked_secs
                _running = bool(_teams_live)
            else:
                _worked_secs = calculate_effective_time(punch_in, total_break_minutes_live, count_out, count_now)['seconds'] if punch_in else 0
                _running = bool(punch_in and not punch_out and not active_break and count_now >= now)
            _day_info = _pe.day_type(employee, today)
            if _day_info['type'] in ('holiday', 'weekly_off', 'leave') and not punch_in:
                _day_state = 'off_day'
            elif not punch_in:
                _day_state = 'not_started'
            elif _worked_secs >= _full_secs:
                _day_state = 'full_day'
            elif _worked_secs >= _half_secs:
                _day_state = 'half_day'
            else:
                _day_state = 'in_progress'
            day_progress = {
                'state': _day_state,
                'worked_seconds': int(_worked_secs),
                'half_day_seconds': _half_secs,
                'full_day_seconds': _full_secs,
                'running': _running,
                'checked_out': bool(punch_out),
            }

            # When time counts today, for the info button
            _win = _pe.windows(employee, today, today, now)[today]
            _at = lambda moment: {'time': timezone.localtime(moment, tz).strftime('%H:%M'),
                                  'next_day': _pe.is_next_day(moment, today),
                                  'day_before': timezone.localtime(moment, tz).date() < today} if moment else None
            _my_shift = _win.shift or shift
            _start, _end = _pe._window(_my_shift, today) if _my_shift else (None, None)
            working_time = {
                'shift': _my_shift.shift_type if _my_shift else None,
                'start': _at(_start), 'end': _at(_end),
                'counted_from': _at(_win.ws) if _win.matched else None,
                'counted_until': _at(_win.we) if _win.matched else None,
                'teams': _teams_worked_secs is not None,
                'grace_minutes': int((_my_shift.at(today).grace_period or timedelta(minutes=15)).total_seconds() // 60) if _my_shift else None,
            }

            # Dashboard response
            dashboard_data = {
                'working_time': working_time,
                'day_progress': day_progress,
                'day_info': _day_info,
                'employee_name': f"{employee.first_name} {employee.last_name}",
                'employee_photo': request.build_absolute_uri(employee.photo.url) if employee.photo else None,
                'status': _status_override or employee.status,
                'weekly_hours': weekly_hours,
                'checkin_time': timezone.localtime(punch_in, tz).strftime('%H:%M:%S') if punch_in else None,
                'checkout_time': timezone.localtime(punch_out, tz).strftime('%H:%M:%S') if punch_out else None,
                'is_late': is_late,
                'total_worked': calculate_worked_time(punch_in, punch_out, now)[0],
                'effective_time': calculate_effective_time(punch_in, total_break_minutes_live, count_out or punch_out, count_now)['formatted'],
                'date': str(today),
                'checkin_next_day': _pe.is_next_day(punch_in, today),
                'checkout_next_day': _pe.is_next_day(punch_out, today),
                'total_break_minutes': break_minutes,
                'total_break_minutes_live': total_break_minutes_live,
                'short_break_minutes': short_break_minutes,
                'short_break_minutes_live': short_break_minutes_live,
                'short_break_quota_minutes': short_break_quota_minutes,
                # Backward-compatible keys used by current dashboard UI.
                'break_quota_minutes': short_break_quota_minutes,
                'break_quota_used_percent': min(
                    100,
                    int(round((short_break_minutes_live / short_break_quota_minutes) * 100))
                ) if short_break_quota_minutes > 0 else 0,
                'today_work_duration': today_work_duration,
                'total_work_duration_week': total_work_duration_week,
                'shift_name': shift.shift_type if shift else 'Not assigned',
                'shift_timing': f"{shift.checkin.strftime('%H:%M')} - {shift.checkout.strftime('%H:%M')}" if shift else '--:--',
                'server_time': now.strftime('%Y-%m-%d %H:%M:%S'),
                'active_break': {
                    'type': active_break.break_config.get_break_choice_display() if active_break and active_break.break_config else None,
                    'break_choice': active_break.break_config.break_choice if active_break and active_break.break_config else None,
                    'break_config_id': active_break.break_config.id if active_break and active_break.break_config else None,
                    'duration_minutes': active_break.break_config.duration_minutes if active_break and active_break.break_config else None,
                    'start_time': timezone.localtime(active_break.start, tz).strftime('%H:%M:%S') if active_break else None
                } if active_break else None,
                'recent_breaks': [
                    {
                        'type': br.break_config.get_break_choice_display() if br.break_config else None,
                        'break_choice': br.break_config.break_choice if br.break_config else None,
                        'break_config_id': br.break_config.id if br.break_config else None,
                        'start_time': timezone.localtime(br.start, tz).strftime('%H:%M:%S'),
                        'end_time': timezone.localtime(br.end, tz).strftime('%H:%M:%S')
                    } for br in recent_breaks
                ] if recent_breaks else None,
                'overtime': overtime,
                'latest_payroll': latest_payroll_data,
                'birthday_message': birthday_message,
                'missing_checkout_yesterday': missing_checkout_yesterday,
                'missing_checkout_date': str(missing_checkout_date_val) if missing_checkout_date_val else None,
            }

            return Response({"dashboard_data": dashboard_data})

        except Employee.DoesNotExist:
            return Response({"detail": "Employee record not found."}, status=404)
        except Exception as e:
            return Response({"detail": f"Error: {str(e)}"}, status=500)

class NotificationListAPIView(generics.ListAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        employee_profile = getattr(user, "employee_profile", None)
        if employee_profile:
            return Notification.objects.filter(company=employee_profile.company).order_by('-date')
        return Notification.objects.none()

from datetime import datetime, timedelta
from calendar import month_name
import pytz
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from app.models import Attendance, BreakLog, Employee, EmpLeave


class AttendanceHistoryAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        from employee import presence_engine as _pe
        try:
            selected_month = int(request.GET.get('month', today.month))
            selected_year = int(request.GET.get('year', today.year))
            date(selected_year, selected_month, 1)
            if not 2000 <= selected_year <= 2100:
                raise ValueError
        except ValueError:
            return Response({"detail": "Choose a valid month and year."}, status=400)

        tz = pytz.timezone('Asia/Kolkata')

        try:
            employee = Employee.objects.get(email=request.user.email)
        except Employee.DoesNotExist:
            return Response({"detail": "Employee not found."}, status=404)
        today = _pe.working_date(employee)  # a shift that is still running is not a missed check-out

        working_days_config = None
        if employee.department:
            working_days_config = DepartmentWiseWorkingDays.objects.filter(
                department=employee.department,
                company=employee.company
            ).first()

        day_aliases = {
            'mon': 'monday', 'monday': 'monday',
            'tue': 'tuesday', 'tues': 'tuesday', 'tuesday': 'tuesday',
            'wed': 'wednesday', 'wednesday': 'wednesday',
            'thu': 'thursday', 'thur': 'thursday', 'thurs': 'thursday', 'thursday': 'thursday',
            'fri': 'friday', 'friday': 'friday',
            'sat': 'saturday', 'saturday': 'saturday',
            'sun': 'sunday', 'sunday': 'sunday',
        }

        def normalize_day_name(value):
            key = str(value or '').strip().lower()
            return day_aliases.get(key, key)

        def day_name_sets(on_date):
            c = working_days_config.at(on_date) if working_days_config else None
            names = lambda v: {normalize_day_name(x) for x in (v if isinstance(v, list) else []) if normalize_day_name(x)}
            return names(c.working_days if c else []), names(c.weekend_days if c else [])

        start_date = datetime(selected_year, selected_month, 1).date()
        if selected_month == 12:
            end_date = datetime(selected_year + 1, 1, 1).date() - timedelta(days=1)
        else:
            end_date = datetime(selected_year, selected_month + 1, 1).date() - timedelta(days=1)

        # Attendance records
        attendances = Attendance.objects.filter(
            employee=employee,
            date__range=(start_date, end_date)
        ).select_related('employee__shift_assigned', 'teams_info').prefetch_related('break_logs')

        # Approved leaves
        approved_leaves = EmpLeave.objects.filter(
            employee=employee,
            status='Approved',
            from_date__lte=end_date,
            to_date__gte=start_date
        )

        approved_leave_days = set()
        for leave in approved_leaves:
            for i in range((leave.to_date - leave.from_date).days + 1):
                approved_leave_days.add(leave.from_date + timedelta(days=i))

        # Index by date
        att_map = {att.date: att for att in attendances}

        # Company holidays in range, so every client can mark them the same way
        holiday_names = {
            h.date: (h.name or 'Holiday')
            for h in CalendarEvent.objects.filter(company=employee.company, is_holiday=True, date__range=(start_date, end_date))
        }

        # Teams presence per day (punch times + working hours) when the company is Teams-managed
        from types import SimpleNamespace
        from employee import presence_engine as _pe
        teams_days = {}
        if _pe.teams_managed(employee):
            _since = _pe.teams_since(employee)
            from employee.models import WorkingHoursOverride as _WO
            _ov_dates = set(_WO.objects.filter(employee=employee, date__range=(start_date, end_date)).values_list('date', flat=True))
            if _since or _ov_dates:
                _now = timezone.now()
                _d = start_date
                while _d <= min(end_date, today):
                    if (_since and _d >= _since) or _d in _ov_dates:
                        _ts = _pe.day_summary(employee, _d, _now)
                        if _ts['first']:
                            teams_days[_d] = _ts
                    _d += timedelta(days=1)

        # Monthly stats
        monthly_data = []
        stats = {
            'present': 0,
            'absent': 0,
            'leave': 0,
            'half_day': 0,
            'late': 0,
            'missing_checkout': 0,
            'working_days': 0
        }

        day = start_date
        while day <= end_date:
            day_name = normalize_day_name(day.strftime('%A'))
            working_day_names, weekend_day_names = day_name_sets(day)
            if working_day_names:
                # Prefer explicit department working-days configuration.
                is_weekend = day_name not in working_day_names
            elif weekend_day_names:
                # Fallback to explicit weekend list when working days are not configured.
                is_weekend = day_name in weekend_day_names
            else:
                # Final fallback only when no department config exists.
                is_weekend = day.weekday() >= 5
            if is_rule_off_day(working_days_config, day):
                is_weekend = True
            status = None  # Don't initialize as 'absent' to avoid double counting
            is_late = False
            late_duration = None
            total_hours = None
            overtime_hours = None
            break_time = '-'
            total_break = 0

            att = att_map.get(day)
            row_source = 'manual'
            _tday = teams_days.get(day)
            if _tday:
                _real = att
                att = SimpleNamespace(
                    check_in=_tday['first'],
                    check_out=None if _tday['live'] else _tday['last'],
                    overtime_duration=None,
                    _teams_seconds=_tday['worked'].total_seconds(),
                    _edited=bool(_tday.get('edited')),
                    _shift=_tday.get('shift'),
                    remarks=getattr(_real, 'remarks', None),
                )

            # Get shift from employee
            shift = getattr(employee, 'shift_assigned', None)
            shift = getattr(att, '_shift', None) or (shift.at(day) if shift else None)

            # Always compute completed break time when attendance exists, even on leave days.
            if att and att.check_in:
                day_breaks = BreakLog.objects.filter(
                    employee=employee,
                    end__isnull=False,
                    **({'attendance__date': day} if _pe.new_rule(day) else {'start__date': day})
                )
                total_break = sum(
                    (b.end - b.start).total_seconds()
                    for b in day_breaks if b.end and b.start
                )
                break_time = f'{int(total_break // 60)} min' if total_break else '-'

            if is_weekend:
                status = 'weekend'
            elif day in approved_leave_days:
                status = 'leave'
                stats['leave'] += 1
            elif day in holiday_names and att and att.check_in and not getattr(att, '_edited', False):
                status = 'holiday'  # worked on a company holiday: overtime, not a present day
            elif att and att.check_in:
                check_in = att.check_in
                check_out = att.check_out

                # Calculate work hours and breaks
                from employee import presence_engine as _pe
                _tsec = getattr(att, '_teams_seconds', None)
                if _tsec is None:
                    _tsec = _pe.teams_worked_seconds(att)
                if _tsec is not None:
                    row_source = 'teams'
                if check_out:
                    work_duration = (check_out - check_in).total_seconds() / 3600
                    work_duration -= total_break / 3600
                    if _tsec is not None:
                        work_duration = _tsec / 3600
                    elif _pe.counted_seconds(att) is not None:
                        work_duration = _pe.counted_seconds(att) / 3600
                    total_hours = round(work_duration, 2)

                    if shift:
                        grace = shift.grace_period or timedelta(minutes=15)
                        shift_start_naive = datetime.combine(day, shift.checkin)
                        shift_start_aware = tz.localize(shift_start_naive)
                        check_in_local = check_in.astimezone(tz)

                        if check_in_local > (shift_start_aware + grace):
                            is_late = True
                            late_delta = check_in_local - (shift_start_aware + grace)
                            late_duration = str(late_delta).split('.')[0]

                        full_day_hours = shift.full_day_hours()
                        half_day_hours = shift.half_day_hours()

                        if work_duration >= full_day_hours:
                            status = 'present'
                            stats['present'] += 1
                        elif work_duration >= half_day_hours:
                            status = 'half_day'
                            stats['half_day'] += 1
                            stats['present'] += 0.5
                            stats['absent'] += 0.5
                        else:
                            status = 'absent'
                            stats['absent'] += 1
                    else:
                        # No shift assigned - use default hours (8.0 full day, 4.0 half day)
                        if work_duration >= 8.0:
                            status = 'present'
                            stats['present'] += 1
                        elif work_duration >= 4.0:
                            status = 'half_day'
                            stats['half_day'] += 1
                            stats['present'] += 0.5
                            stats['absent'] += 0.5
                        else:
                            status = 'absent'
                            stats['absent'] += 1

                    if _tsec is not None and shift and day in teams_days:
                        overtime_hours = round(max(0, _tsec / 3600 - shift.full_day_hours()), 2) or None
                    elif att.overtime_duration:
                        overtime_hours = round(att.overtime_duration.total_seconds() / 3600, 2)

                else:
                    # Missing checkout (incomplete record). For past days mark as 'missing_checkout'
                    # so it does not get treated as an outright 'absent'. For today, keep 'checked_in'.
                    if day < today:
                        status = 'missing_checkout'
                        stats.setdefault('missing_checkout', 0)
                        stats['missing_checkout'] += 1
                    else:
                        status = 'checked_in'
                        if _tsec is not None:
                            total_hours = round(_tsec / 3600, 2)
                        if shift:
                            grace = shift.grace_period or timedelta(minutes=15)
                            shift_start_naive = datetime.combine(day, shift.checkin)
                            shift_start_aware = tz.localize(shift_start_naive)
                            check_in_local = check_in.astimezone(tz)
                            if check_in_local > (shift_start_aware + grace):
                                is_late = True
                                late_delta = check_in_local - (shift_start_aware + grace)
                                late_duration = str(late_delta).split('.')[0]
            else:
                # No attendance record
                if not is_weekend and day in holiday_names and day not in approved_leave_days:
                    status = 'holiday'  # company holiday: not absent, not a working day
                elif not is_weekend and day not in approved_leave_days:
                    # Only mark as absent if it's a past working day or today
                    if day < today and not (employee.date_of_joining and day < employee.date_of_joining):
                        status = 'absent'
                        stats['absent'] += 1
                    else:
                        # Future date - no status yet
                        status = 'no_data'

            if status in ('weekend', 'leave', 'holiday') and _tday and not _tday.get('edited'):
                total_hours = round(_tday['worked'].total_seconds() / 3600, 2)
                overtime_hours = total_hours or None  # every hour on an off day is overtime
                row_source = 'teams'

            if is_late and status in ['present', 'half_day', 'checked_in']:
                stats['late'] += 1

            monthly_data.append({
                'date': str(day),
                'day_name': day.strftime('%A'),
                'check_in': att.check_in.astimezone(tz).strftime('%H:%M:%S') if att and att.check_in else '-',
                'check_out': att.check_out.astimezone(tz).strftime('%H:%M:%S') if att and att.check_out else '-',
                'check_in_next_day': _pe.is_next_day(getattr(att, 'check_in', None), day),
                'check_out_next_day': _pe.is_next_day(getattr(att, 'check_out', None), day),
                'shift': str(shift) if shift else '-',
                'required_full_hours': shift.full_day_hours() if shift else 8.0,
                'required_half_hours': shift.half_day_hours() if shift else 4.0,
                'is_weekend': is_weekend,
                'is_holiday': day in holiday_names,
                'holiday_name': holiday_names.get(day),
                'status': status,
                'is_late': is_late,
                'late_duration': late_duration,
                'total_hours': total_hours if total_hours is not None else '-',
                'overtime_hours': overtime_hours if overtime_hours is not None else '-',
                'break_time': break_time,
                'source': ('admin' if getattr(att, '_edited', False) else row_source),
            })

            if not is_weekend and status != 'holiday' and not (employee.date_of_joining and day < employee.date_of_joining):
                stats['working_days'] += 1

            day += timedelta(days=1)

        # Filtering
        search = request.GET.get('search', '').lower()
        status_filter = request.GET.get('status', 'all')

        filtered_data = []
        status_label_map = {
            'present': 'present',
            'absent': 'absent',
            'leave': 'leave',
            'half_day': 'half day',
            'weekend': 'weekend',
            'checked_in': 'checked in',
            'no_data': 'no data'
        }

        for row in monthly_data:
            match_search = not search or search in row['date'].lower() or search in row['day_name'].lower() or search in status_label_map.get(row['status'], '').lower()
            match_status = status_filter == 'all' or row['status'] == status_filter
            if match_search and match_status:
                filtered_data.append(row)

        # Pagination
        try:
            page = max(1, int(request.GET.get('page', 1)))
            page_size = max(1, min(100, int(request.GET.get('page_size', 10))))
        except ValueError:
            page = 1
            page_size = 10

        total_count = len(filtered_data)
        total_pages = (total_count + page_size - 1) // page_size
        start_index = (page - 1) * page_size
        end_index = start_index + page_size
        paginated_data = filtered_data[start_index:end_index]

        return Response({
            'months': [{'value': i, 'name': month_name[i]} for i in range(1, 13)],
            'years': list(range(today.year - 5, today.year + 6)),
            'selected_month': selected_month,
            'selected_year': selected_year,
            'selected_month_name': month_name[selected_month],
            'monthly_data': paginated_data,
            'count': total_count,
            'total_pages': total_pages,
            'summary': stats
        })

class EmployeeCalendarAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = date.today()
        try:
            year = int(request.GET.get('year', today.year))
            month = int(request.GET.get('month', today.month))
            day = min(int(request.GET.get('day', today.day)), calendar.monthrange(year, month)[1])
            current_date = date(year, month, day)
        except ValueError:
            return Response({'detail': 'Choose a valid date.'}, status=400)
        company = request.user.company or getattr(request.user.employee_profile, 'company', None)

        cal = calendar.Calendar(firstweekday=6)
        month_days = cal.monthdayscalendar(year, month)

        weeks = []
        for week_days in month_days:
            week = []
            for day_num in week_days:
                if day_num == 0:
                    week.append({'day': ''})
                    continue

                day_date = date(year, month, day_num)

                admin_events = CalendarEvent.objects.filter(date=day_date, company=company) if company else []
                personal_events = PersonalCalendar.objects.filter(date=day_date, created_by=request.user)

                week.append({
                    'day': day_num,
                    'date': str(day_date),
                    'admin_events': [{'id': e.id, 'title': e.name,'description':e.description} for e in admin_events],
                    'personal_events': [{'id': e.id, 'title': e.name} for e in personal_events],
                    'is_today': day_date == today,
                    'is_selected': day_date == current_date
                })
            weeks.append(week)

        prev_month = (current_date.replace(day=1) - timedelta(days=1))
        next_month = (current_date.replace(day=1) + timedelta(days=32)).replace(day=1)

        return Response({
            'current_date': str(current_date),
            'weeks': weeks,
            'prev_month': {'year': prev_month.year, 'month': prev_month.month},
            'next_month': {'year': next_month.year, 'month': next_month.month},
        })

    def post(self, request):
        serializer = PersonalCalendarSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(created_by=request.user)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def put(self, request, pk=None):
        if not pk:
            return Response({'error': 'Event ID is required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            event = PersonalCalendar.objects.get(id=pk, created_by=request.user)
        except PersonalCalendar.DoesNotExist:
            return Response({'error': 'Event not found or unauthorized'}, status=status.HTTP_404_NOT_FOUND)

        serializer = PersonalCalendarSerializer(event, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


    def delete(self, request, pk=None):
            if not pk:
                return Response({'error': 'Event ID is required'}, status=status.HTTP_400_BAD_REQUEST)

            try:
                event = PersonalCalendar.objects.get(id=pk, created_by=request.user)
                event.delete()
                return Response({'message': 'Event deleted successfully'}, status=status.HTTP_204_NO_CONTENT)
            except PersonalCalendar.DoesNotExist:
                return Response({'error': 'Event not found or unauthorized'}, status=status.HTTP_404_NOT_FOUND)

    
def assign_people(task, manager, owner_id, employee_ids):
    """Replace who works on a task. People who stay keep the progress they already reported."""
    from django.db import transaction
    ids = {str(e) for e in employee_ids or []}
    if not ids or str(owner_id) not in ids:
        raise ValidationError({"detail": "Choose at least one person, and an owner from among them."})
    team = {str(e.id): e for e in Employee.objects.filter(reporting_manager=manager)}
    if ids - set(team):
        raise ValidationError({"detail": "You can only assign work to people who report to you."})
    with transaction.atomic():
        TaskAssignment.objects.filter(task=task).exclude(employee_id__in=[team[i].id for i in ids]).delete()
        return [TaskAssignment.objects.update_or_create(task=task, employee=team[i], defaults={'role': 'owner' if i == str(owner_id) else 'contributor'})[0] for i in ids]


def refresh_task_status(task):
    task.status = task.compute_status_from_subtasks()
    task.save(update_fields=['status'])
    if task.parent_task_id:
        refresh_task_status(task.parent_task)


class TaskListCreateAPIView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskSerializer
    pagination_class = EmployeePagination
    filter_backends = [filters.SearchFilter]
    search_fields = ['title', 'description']

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Task.objects.none()

        # Ensure the logged-in user is linked to an employee profile
        try:
            manager = getattr(user, 'employee_profile', None)
        except Employee.DoesNotExist:
            return Task.objects.none()

        # Allow listing only if they have reporting employees (manager role check)
        if not manager or not Employee.objects.filter(reporting_manager=manager).exists():
            return Task.objects.none()

        return Task.objects.filter(created_by=manager, parent_task__isnull=True)

    def perform_create(self, serializer):
        user = self.request.user
        if not user.is_authenticated:
            raise PermissionDenied("You must be logged in.")

        manager = getattr(user, 'employee_profile', None)

        if not manager or not Employee.objects.filter(reporting_manager=manager).exists():
            raise PermissionDenied("Only reporting managers can create tasks.")

        serializer.save(created_by=manager, request_user=user)


class TaskDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskSerializer

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Task.objects.none()

        manager = getattr(user, 'employee_profile', None)
        # Return all tasks (including subtasks) created by this manager
        return Task.objects.filter(created_by=manager) if manager else Task.objects.none()

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        # Update subtasks status if provided
        subtasks_data = request.data.get('subtasks', None)
        if subtasks_data:
            for subtask_data in subtasks_data:
                subtask_id = subtask_data.get('id', None)
                if subtask_id:
                    try:
                        subtask = Task.objects.get(id=subtask_id, parent_task=instance)
                        new_status = subtask_data.get('status', subtask.status)
                        if new_status != subtask.status and new_status in dict(Task.STATUS):
                            subtask.status = new_status
                            subtask.save()
                    except Task.DoesNotExist:
                        # You can log or handle this case if needed
                        pass

        return Response(serializer.data)
class UpdateStatusByManagerAPIView(APIView):
    permission_classes = [IsAuthenticated]

    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        user_employee = getattr(request.user, "employee_profile", None)

        try:
            parent_task = Task.objects.get(pk=pk)
        except Task.DoesNotExist:
            return Response({"detail": "Parent task not found."}, status=status.HTTP_404_NOT_FOUND)

        # Permission: Only creator (manager) can update
        if not user_employee or parent_task.created_by != user_employee:
            return Response({"detail": "Permission denied on parent task."}, status=status.HTTP_403_FORBIDDEN)

        wanted = [request.data.get('status'), *[s.get('status') for s in request.data.get('subtasks', [])]]
        if any(w and w not in dict(Task.STATUS) for w in wanted):
            return Response({"detail": "Choose a valid status."}, status=400)

        # Update parent task status if provided
        parent_status = request.data.get('status')
        if parent_status:
            parent_task.status = parent_status
            parent_task.save()

        # Update subtasks statuses if provided
        subtasks_data = request.data.get('subtasks', [])
        for subtask_data in subtasks_data:
            subtask_id = subtask_data.get('id')
            subtask_status = subtask_data.get('status')
            if not (subtask_id and subtask_status):
                continue

            try:
                subtask = Task.objects.get(id=subtask_id, parent_task=parent_task)
            except Task.DoesNotExist:
                continue

            # Permission: Only creator (manager) can update subtask
            if subtask.created_by != user_employee:
                continue  # Skip subtasks not created by manager

            subtask.status = subtask_status
            subtask.save()

        serializer = TaskSerializer(parent_task, context={'request': request})
        return Response(serializer.data)

class TaskAssignAPIView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskAssignmentSerializer

    def post(self, request, pk):
        user = request.user

        try:
            manager = getattr(user, 'employee_profile', None)
        except Employee.DoesNotExist:
            return Response(
                {"detail": "You are not linked to an employee profile."},
                status=status.HTTP_403_FORBIDDEN
            )

        # Ensure the manager created the task
        task = get_object_or_404(Task, id=pk, created_by=manager)

        owner_id = request.data.get('owner')
        employee_ids = request.data.get('employees', [])

        assignments = assign_people(task, manager, owner_id, employee_ids)

        # Serialize with request context to get full avatar URL
        serializer = self.get_serializer(assignments, many=True, context={'request': request})

        return Response({
            "detail": "Assignments updated successfully.",
            "assigned_employees": serializer.data
        }, status=status.HTTP_200_OK)


class SubTaskAssignAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        manager = getattr(request.user, 'employee_profile', None)
        if not manager:
            return Response({"detail": "You are not linked to an employee profile."}, status=status.HTTP_403_FORBIDDEN)
        assign_people(get_object_or_404(Task, id=pk, created_by=manager), manager, request.data.get('owner'), request.data.get('contributors', []))
        return Response({"detail": "Subtask assignments updated successfully."})

    patch = post


class MyTasksAPIView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MyTaskSerializer
    pagination_class = EmployeePagination
    filter_backends = [filters.SearchFilter, DjangoFilterBackend]
    search_fields = ['title', 'description', 'subtasks__title']
    filterset_fields = ['status', 'priority']

    def get_queryset(self):
        user = self.request.user
        emp = user.employee_profile
        if not emp:
            return Task.objects.none()

        # Filter subtasks assigned to this employee
        employee_subtasks = (
            Task.objects.filter(
                parent_task__isnull=False,
                assignments__employee=emp
            )
            .select_related('parent_task')
            .prefetch_related(
                Prefetch('assignments', queryset=TaskAssignment.objects.select_related('employee'))
            )
        )

        # Main tasks assigned to this employee OR having assigned subtasks
        queryset = (
            Task.objects.filter(
                Q(assignments__employee=emp) |
                Q(subtasks__assignments__employee=emp)
            )
            .filter(parent_task__isnull=True)  # Only main tasks
            .prefetch_related(
                Prefetch(
                    'subtasks',
                    queryset=employee_subtasks.distinct(),
                    to_attr='employee_subtasks'
                ),
                Prefetch('assignments', queryset=TaskAssignment.objects.select_related('employee'))
            )
            .select_related('created_by')
            .distinct()
        )

        return queryset

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        
        # Calculate summary statistics for ALL tasks matching the criteria (before pagination)
        # Note: Summary usually reflects the user's overall state, not just filtered view
        # But to match the frontend expectations, I'll provide global vs filtered stats
        
        user = request.user
        emp = user.employee_profile
        
        all_tasks = self.get_queryset()
        now = timezone.now().date()
        
        summary = {
            'total': all_tasks.count(),
            'done': all_tasks.filter(status='done').count(),
            'in_progress': all_tasks.filter(status__in=['inprogress', 'inreview']).count(),
            'overdue': all_tasks.exclude(status='done').filter(deadline__lt=now).count(),
        }

        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            response = self.get_paginated_response(serializer.data)
            response.data['summary'] = summary
            return response

        serializer = self.get_serializer(queryset, many=True)
        return Response({
            'results': serializer.data,
            'summary': summary
        })


class UpdateAssignmentStatusAPIView(generics.UpdateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskAssignmentStatusUpdateSerializer
    queryset = TaskAssignment.objects.all()

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        task = instance.task
        user_employee = getattr(request.user, "employee_profile", None)

        # --- Permission checks ---
        is_assigned_person = instance.employee == user_employee
        is_manager = task.created_by == user_employee

        if not user_employee or not (is_assigned_person or is_manager):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        # --- Update status ---
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        refresh_task_status(task)

        return Response({"detail": "Assignment status updated."})


class EmpLeaveListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = EmpLeaveSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = EmployeePagination
    filter_backends = [filters.SearchFilter, DjangoFilterBackend]
    search_fields = ['reason', 'leave_type__leave_name', 'status']
    filterset_fields = ['status']

    def get_queryset(self):
        user = self.request.user
        if not hasattr(user, 'employee_profile') or user.employee_profile is None:
            return EmpLeave.objects.none()
        emp = user.employee_profile
        return EmpLeave.objects.filter(employee=emp).order_by('-created_at')

    def perform_create(self, serializer):
        user = self.request.user
        if not hasattr(user, 'employee_profile') or user.employee_profile is None:
            raise ValidationError("You do not have an employee profile. Only employees can apply for leave.")
            
        emp = user.employee_profile
        start_date = serializer.validated_data.get("from_date")
        end_date = serializer.validated_data.get("to_date")
        leave_type = serializer.validated_data.get("leave_type")
        leave_duration = serializer.validated_data.get("leave_duration", "full_day")

        # Check if leave already exists in the given date range (ignore Rejected and Cancelled)
        exists = EmpLeave.objects.filter(
            employee=emp,
            from_date__lte=end_date,
            to_date__gte=start_date
        ).exclude(status__in=['Rejected', 'Cancelled']).exists()

        if exists:
            raise ValidationError("An active leave application (Pending or Approved) already exists for the given dates.")

        if not leave_type or leave_type.company_id != emp.company_id:
            raise ValidationError({"leave_type": "Choose a leave type."})

        if leave_type and not leave_type.applies_to(emp):
            raise ValidationError(f"{leave_type.leave_name} is not applicable to your department.")

        # Validate each entitlement period (month or year) the request touches
        from app.utils import leave_balance, leave_period_bounds, leave_units_in
        waiting = list(EmpLeave.objects.filter(employee=emp, leave_type=leave_type, status='Pending'))
        cursor = start_date
        while cursor <= end_date and leave_type:
            p_start, p_end = leave_period_bounds(leave_type, cursor)
            if leave_duration == "half_day" and start_date == end_date:
                requested = 0.5
            else:
                requested = float((min(end_date, p_end) - max(start_date, p_start)).days + 1)
            bal = leave_balance(emp, leave_type, cursor)
            pending = sum(leave_units_in(lv, p_start, p_end) for lv in waiting)
            if requested > bal['remaining'] - pending:
                label = cursor.strftime('%B %Y') if bal['accrual'] == 'monthly' else str(cursor.year)
                raise ValidationError(
                    f"Insufficient leave balance for {label}. You have {bal['remaining']:g} days remaining "
                    f"for {leave_type.leave_name}" + (f", {pending:g} of them already waiting for approval" if pending else "")
                    + f", but requested {requested:g} days."
                )
            cursor = p_end + timedelta(days=1)

        serializer.save(
            company=emp.company,
            employee=emp,
            reporting_manager=emp.reporting_manager
        )


class LeaveListAPIView(generics.ListAPIView):
    serializer_class = LeaveSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        emp = self.request.user.employee_profile
        ids = [l.pk for l in Leave.objects.filter(company=emp.company).prefetch_related('departments') if l.applies_to(emp)]
        return Leave.objects.filter(pk__in=ids)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['request'] = self.request  # required for dynamic count
        return context


class EmpLeaveListAPIView(generics.ListAPIView):
    """Leave requests addressed to the signed-in manager.

    Without `page`/`page_size` it returns the plain list (the sidebar badge counts use that).
    With them it paginates and supports `search` and `status`, and adds per-status `counts`.
    """
    serializer_class = EmpLeaveSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [filters.SearchFilter]
    search_fields = ['employee__first_name', 'employee__last_name', 'leave_type__leave_name', 'reason']

    @property
    def paginator(self):
        if not hasattr(self, '_paginator'):
            q = self.request.query_params
            self._paginator = EmployeePagination() if ('page' in q or 'page_size' in q) else None
        return self._paginator

    def get_queryset(self):
        manager = self.request.user.employee_profile
        qs = EmpLeave.objects.filter(reporting_manager=manager).order_by('-created_at', '-id')
        status_param = self.request.query_params.get('status')
        if status_param and status_param.lower() != 'all':
            qs = qs.filter(status__iexact=status_param)
        return qs

    def list(self, request, *args, **kwargs):
        resp = super().list(request, *args, **kwargs)
        if isinstance(resp.data, dict) and 'results' in resp.data:
            base = EmpLeave.objects.filter(reporting_manager=request.user.employee_profile)
            resp.data['counts'] = {st: base.filter(status=st).count() for st in ('Pending', 'Approved', 'Rejected', 'Cancelled')}
        return resp


class ApproveEmpLeaveAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, leave_id):
        manager = request.user.employee_profile
        leave = get_object_or_404(EmpLeave, id=leave_id, reporting_manager=manager)
        if leave.status == 'Pending':
            leave.status = 'Approved'
            leave.save()
            return Response({'detail': 'Leave approved.'})
        return Response({'detail': f'This leave is already {leave.status.lower()}.'}, status=400)


class RejectEmpLeaveAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, leave_id):
        manager = request.user.employee_profile
        leave = get_object_or_404(EmpLeave, id=leave_id, reporting_manager=manager)
        if leave.status == 'Pending':
            rejection_reason = request.data.get('rejection_reason', '')
            leave.status = 'Rejected'
            leave.rejection_reason = rejection_reason
            leave.save()
            return Response({'detail': 'Leave rejected.'})
        return Response({'detail': f'This leave is already {leave.status.lower()}.'}, status=400)

class CancelEmpLeaveAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, leave_id):
        emp = request.user.employee_profile
        leave = get_object_or_404(EmpLeave, id=leave_id, employee=emp)

        if leave.status not in ["Pending", "Approved"]:
            return Response(
                {"detail": "Only pending or approved leaves can be cancelled."},
                status=400
            )

        if leave.status == "Approved" and leave.from_date < timezone.localdate():
            return Response({"detail": "This leave has already started. Ask HR to change it."}, status=400)

        if leave.status == "Pending":
            leave.delete()
            return Response({"detail": "Pending leave request cancelled and removed."})

        if leave.status == "Approved":            
            leave.status = "Cancelled"
            leave.save()
            return Response({"detail": "Approved leave has been cancelled."})
    
class EmpLearningCornerAPIView(generics.ListAPIView):
    serializer_class = EmpLearningCornerSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = EmployeePagination
    filter_backends = [filters.SearchFilter]
    search_fields = ["title", "description"]

    def get_queryset(self):
        user = self.request.user
        employee_profile = getattr(user, "employee_profile", None)
        if not employee_profile:
            return LearningCorner.objects.none()

        qs = LearningCorner.objects.filter(company=employee_profile.company).prefetch_related("media_items")
        asset_type = (self.request.query_params.get("type") or "all").strip().lower()
        if asset_type == "image":
            qs = qs.filter(
                Q(image__isnull=False) & ~Q(image="")
                | Exists(
                    LearningCornerMedia.objects.filter(
                        learning_corner_id=OuterRef("pk"),
                        media_type=LearningCornerMedia.MEDIA_IMAGE,
                    )
                )
            ).distinct()
        elif asset_type == "video":
            qs = qs.filter(
                Q(video__isnull=False) & ~Q(video="")
                | Exists(
                    LearningCornerMedia.objects.filter(
                        learning_corner_id=OuterRef("pk"),
                        media_type=LearningCornerMedia.MEDIA_VIDEO,
                    )
                )
            ).distinct()
        elif asset_type == "document":
            qs = qs.filter(
                Q(document__isnull=False) & ~Q(document="")
                | Exists(
                    LearningCornerMedia.objects.filter(
                        learning_corner_id=OuterRef("pk"),
                        media_type=LearningCornerMedia.MEDIA_DOCUMENT,
                    )
                )
            ).distinct()
        return qs.order_by("-id")

class EmployeeProfileAPIView(generics.RetrieveUpdateAPIView):
    queryset = Employee.objects.all()
    permission_classes = [IsAuthenticated]

    def update(self, request, *args, **kwargs):
        if 'status' in request.data:
            from employee.presence_engine import teams_managed
            emp = Employee.objects.filter(user=request.user).first()
            if emp and teams_managed(emp):
                data = request.data.copy()
                data.pop('status', None)
                request._full_data = data
        return super().update(request, *args, **kwargs)

    def get_serializer_class(self):
        # Use detailed serializer for GET to return all fields
        if self.request.method == 'GET':
            return EmployeeDetailSerializer
        # Use update serializer for PUT/PATCH to restrict editable fields
        elif self.request.method in ['PUT', 'PATCH']:
            return EmployeeUpdateSerializer
        return EmployeeDetailSerializer

    def get_object(self):
        try:
            return Employee.objects.get(user=self.request.user)
        except Employee.DoesNotExist:
            # Fallback for users (Master/Admin) who don't have an Employee profile yet
            user = self.request.user
            if self.request.method not in ('GET', 'HEAD', 'OPTIONS'):
                raise ValidationError({'detail': 'There is no employee profile for this account.'})
            return Employee(
                user=user,
                first_name=user.first_name,
                last_name=user.last_name,
                email=user.email,
            )


class EmployeeProfileByIdAPIView(generics.RetrieveAPIView):
    queryset = Employee.objects.all()
    serializer_class = EmployeeDetailSerializer
    permission_classes = [IsAuthenticated]
    # Full record with ID and bank details: HR of the same company, or the person themselves
    lookup_field = 'employee_id'

    def get_queryset(self):
        u = self.request.user
        if u.role == 'master':
            return Employee.objects.all()
        qs = Employee.objects.filter(company=u.company)
        return qs if u.role == 'admin' else qs.filter(user=u)

    lookup_url_kwarg = 'employee_id'


class BreakLogAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        employee = request.user.employee_profile
        if not employee:
            return Response([])
        configs = BreakConfig.objects.filter(company=employee.company, enabled=True)
        serializer = EmployeeBreakConfigSerializer(configs, many=True)
        return Response(serializer.data)

    def post(self, request):
        employee = request.user.employee_profile
        action = request.data.get("action")  # "start" or "end"
        today = timezone.localdate()

        if not employee:
            return Response({"detail": "Employee profile not found."}, status=404)
        attendance = open_attendance(employee, today)
        if not attendance or not attendance.check_in:
            return Response({"detail": "You must check in before using breaks."}, status=400)
        if attendance.check_out:
            return Response({"detail": "Breaks are not allowed after checkout."}, status=400)

        close_stale_breaks(employee, attendance)

        if action == "start":
            break_config_id = request.data.get("break_config_id")
            if not break_config_id:
                return Response({"detail": "break_config_id is required to start a break."}, status=400)
                
            break_config = get_object_or_404(
                BreakConfig, 
                id=break_config_id, 
                company=employee.company, 
                enabled=True
            )

            # Prevent starting a new break if one is active
            active_break = BreakLog.objects.filter(
                employee=employee, 
                end__isnull=True
            ).first()
            if active_break:
                return Response({"detail": "You already have an active break."}, status=400)

            # Allow only one meal break per day per employee.
            if break_config.break_choice == 'meal_break':
                meal_break_exists_today = BreakLog.objects.filter(
                    employee=employee,
                    attendance=attendance,
                    break_config__break_choice='meal_break',
                ).exists()
                if meal_break_exists_today:
                    return Response(
                        {"detail": "Meal break already used for today. Only one meal break is allowed per day."},
                        status=400,
                    )

            # Enforce quota only for short breaks.
            if break_config.break_choice == 'short_break':
                short_break_quota_minutes = get_short_break_daily_quota_minutes(employee.company)
                completed_short_break_minutes = sum(
                    int((b.end - b.start).total_seconds() // 60)
                    for b in BreakLog.objects.filter(
                        employee=employee,
                        attendance=attendance,
                        end__isnull=False,
                        break_config__break_choice='short_break',
                    )
                )
                requested_short_break_minutes = int(break_config.duration_minutes or 0)
                projected_short_break_minutes = completed_short_break_minutes + requested_short_break_minutes

                if short_break_quota_minutes > 0 and completed_short_break_minutes >= short_break_quota_minutes:
                    return Response(
                        {
                            "detail": (
                                f"Daily short-break quota exceeded "
                                f"({completed_short_break_minutes}/{short_break_quota_minutes} mins)."
                            )
                        },
                        status=400,
                    )
                if short_break_quota_minutes > 0 and projected_short_break_minutes > short_break_quota_minutes:
                    remaining = max(0, short_break_quota_minutes - completed_short_break_minutes)
                    return Response(
                        {
                            "detail": (
                                f"Cannot start this short break. Remaining short-break quota is {remaining} mins, "
                                f"but selected break is {requested_short_break_minutes} mins."
                            )
                        },
                        status=400,
                    )

            break_log = BreakLog.objects.create(
                employee=employee,
                attendance=attendance,
                break_config=break_config,  
                start=timezone.now()
            )

            from employee.presence_engine import set_manual_status
            set_manual_status(employee, 'away')

            return Response(EmployeeBreakLogSerializer(break_log).data, status=201)

        elif action == "end":
            # Find any active break regardless of config ID
            active_break = BreakLog.objects.filter(
                employee=employee, 
                end__isnull=True
            ).last() # Use last() to get the most recent active one if multiple exist (though shouldn't)
            
            if not active_break:
                return Response({"detail": "No active break found for you."}, status=400)

            active_break.end = timezone.now()
            if active_break.start:
                diff = active_break.end - active_break.start
                active_break.duration_minutes = int(diff.total_seconds() // 60)
            active_break.save()

            from employee.presence_engine import set_manual_status
            set_manual_status(employee, 'online')

            return Response(EmployeeBreakLogSerializer(active_break).data)

        else:
            return Response({"detail": "Invalid action. Use 'start' or 'end'."}, status=400)

class EmployeePolicySerializer(serializers.ModelSerializer):
    """Employees only see the latest published version (no version history)."""
    file_name = serializers.SerializerMethodField()
    published_time = serializers.SerializerMethodField()

    class Meta:
        model = CompanyPolicies
        fields = ['id', 'name', 'document', 'version', 'published_at', 'published_time', 'file_name']

    def get_published_time(self, obj):
        v = obj.versions.first()
        return v.created_at if v else None

    def get_file_name(self, obj):
        import os
        return os.path.basename(obj.document.name) if obj.document else ''


class EmployeeCompanyPoliciesAPIView(generics.ListAPIView):
    serializer_class = EmployeePolicySerializer
    permission_classes = [IsAuthenticated]
    pagination_class = EmployeePagination
    filter_backends = [filters.SearchFilter]
    search_fields = ["name", "version"]

    def get_queryset(self):
        user = self.request.user
        return CompanyPolicies.objects.filter(company=user.company, is_active=True).order_by("-published_at", "-id")


class EmployeeCompanyPolicyFileAPIView(APIView):
    """Streams the latest document of an active policy so it can be viewed in the browser."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        import mimetypes
        import os
        from django.http import FileResponse
        policy = get_object_or_404(CompanyPolicies, pk=pk, company=request.user.company, is_active=True)
        doc = policy.document
        if not doc or not doc.storage.exists(doc.name):
            return Response({"detail": "Document not found."}, status=404)
        content_type = mimetypes.guess_type(doc.name)[0] or 'application/octet-stream'
        return FileResponse(doc.open('rb'), content_type=content_type, filename=os.path.basename(doc.name))

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context.update({"request": self.request})
        return context


class EmployeeHierarchyAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def extract_level_number(self, level_name):
        match = re.search(r'(\d+)', level_name)
        return int(match.group(1)) if match else None

    def get(self, request):
        user = request.user
        try:
            employee = Employee.objects.select_related('level', 'designation', 'reporting_manager').get(user=user)
        except Employee.DoesNotExist:
            return Response({'error': 'Employee not found.'}, status=404)

        # Current employee info
        current_level = employee.level
        current_designation = employee.designation

        from employee.presence_engine import teams_availability_map, display_status, teams_presence_map, presence_fields

        def _live(emp):
            av = teams_availability_map([emp.id]).get(emp.id) or None
            return {'status': display_status(emp.status, av), 'teams_status': av,
                    **presence_fields(teams_presence_map([emp.id]), emp.id)}

        # Reporting manager info
        reporting_manager = getattr(employee, 'reporting_manager', None)
        reportees = []
        if reporting_manager:
            # Get reportees for this manager (excluding the current employee)
            reportees_qs = Employee.objects.filter(reporting_manager=reporting_manager).exclude(id=employee.id)
            reportees = [
                {
                    'id': rep.id,
                    'name': rep.full_name,
                    'designation': rep.designation.designation_name if rep.designation else None,
                    **_live(rep),
                }
                for rep in reportees_qs
            ]
            manager_info = {
                'id': reporting_manager.id,
                **_live(reporting_manager),
                'name': reporting_manager.full_name,
                'level': reporting_manager.level.level_name if reporting_manager.level else None,
                'designation': reporting_manager.designation.designation_name if reporting_manager.designation else None,
                'reportees': reportees,
            }
        else:
            # If no reporting manager (e.g., CEO), get direct reportees for this employee
            reportees_qs = Employee.objects.filter(reporting_manager=employee)
            reportees = [
                {
                    'id': rep.id,
                    'name': rep.full_name,
                    'designation': rep.designation.designation_name if rep.designation else None,
                    **_live(rep),
                }
                for rep in reportees_qs
            ]
            manager_info = None

        # Higher authority (next higher level by numeric order in level name)
        current_level_number = self.extract_level_number(current_level.level_name) if current_level else None
        all_levels = Level.objects.filter(company=employee.company)
        higher_levels = [
            lvl for lvl in all_levels
            if self.extract_level_number(lvl.level_name) is not None and self.extract_level_number(lvl.level_name) < current_level_number
        ] if current_level_number is not None else []

        next_higher_level = max(higher_levels, key=lambda lvl: self.extract_level_number(lvl.level_name)) if higher_levels else None

        if next_higher_level:
            # Get all designations for this level
            designations = Designation.objects.filter(level=next_higher_level)
            employees_at_level = Employee.objects.filter(company=employee.company, level=next_higher_level)
            if employees_at_level.count() == 1:
                higher_emp = employees_at_level.first()
                higher_info = {
                    'level': next_higher_level.level_name,
                    'employee_name': higher_emp.full_name,
                    'designation': higher_emp.designation.designation_name if higher_emp.designation else None,
                }
            else:
                # If multiple employees, show level and designation only
                higher_info = {
                    'level': next_higher_level.level_name,
                    'designation': designations.first().designation_name if designations.exists() else None,
                    'employee_count': employees_at_level.count(),
                }
        else:
            higher_info = None

        response_data = {
            'employee': {
                'name': employee.full_name,
                'level': current_level.level_name if current_level else None,
                'designation': current_designation.designation_name if current_designation else None,
            },
            'reporting_manager': manager_info,
            'higher_authority': higher_info,
        }
        # If the current employee has no reporting manager, add their reportees to the response
        if not reporting_manager:
            response_data['reportees'] = reportees
        return Response(response_data)
    
from rest_framework import viewsets, permissions, serializers, decorators, response, status
from .models import EmployeeReference, Employee
from .serializers import EmployeeReferenceSerializer
from rest_framework import filters
from rest_framework.pagination import PageNumberPagination


class EmployeeReferencePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 100


class EmployeeReferenceViewSet(viewsets.ModelViewSet):
    serializer_class = EmployeeReferenceSerializer
    queryset = EmployeeReference.objects.all().order_by('-submitted_at')
    pagination_class = EmployeeReferencePagination
    filter_backends = [filters.SearchFilter]
    search_fields = [
        'employee__employee_id',
        'employee__first_name',
        'employee__middle_name',
        'employee__last_name',
        'name',
        'designation',
        'email',
        'contact_number',
        'status',
        'admin_comment',
    ]

    def get_permissions(self):
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user

        # Admin: only see references from employees in the same company
        if user.role == "admin" and user.company:
            queryset = EmployeeReference.objects.filter(
                employee__company=user.company
            ).select_related('employee', 'employee__department', 'employee__designation').order_by('-submitted_at')
            status_filter = self.request.query_params.get("status")
            if status_filter and status_filter != "All":
                queryset = queryset.filter(status=status_filter)
            return queryset

        # Superuser sees all
        if user.is_superuser:
            queryset = EmployeeReference.objects.all().select_related('employee', 'employee__department', 'employee__designation').order_by('-submitted_at')
            status_filter = self.request.query_params.get("status")
            if status_filter and status_filter != "All":
                queryset = queryset.filter(status=status_filter)
            return queryset

        # Regular employee: only own references
        try:
            employee = Employee.objects.get(user=user)
        except Employee.DoesNotExist:
            return EmployeeReference.objects.none()

        queryset = EmployeeReference.objects.filter(employee=employee).select_related('employee', 'employee__department', 'employee__designation').order_by('-submitted_at')
        status_filter = self.request.query_params.get("status")
        if status_filter and status_filter != "All":
            queryset = queryset.filter(status=status_filter)
        return queryset

    def _locked(self):
        """Referrals can be changed or withdrawn only by the person who sent them, and only before a decision."""
        ref = self.get_object()
        if ref.employee.user_id != self.request.user.pk:
            return response.Response({"detail": "You can only change your own referrals."}, status=403)
        if ref.status != 'Pending':
            return response.Response({"detail": f"This referral is already {ref.status.lower()} and can no longer be changed."}, status=400)
        return None

    def update(self, request, *args, **kwargs):
        return self._locked() or super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self._locked() or super().destroy(request, *args, **kwargs)

    def perform_create(self, serializer):
        """Attach logged-in employee automatically"""
        try:
            employee = Employee.objects.get(user=self.request.user)
        except Employee.DoesNotExist:
            raise serializers.ValidationError("Employee record not found for this user.")
        serializer.save(employee=employee)

    @decorators.action(
        detail=True,
        methods=["patch"],
        permission_classes=[permissions.IsAuthenticated],
        url_path="review",
    )
    def review(self, request, pk=None):
        """Admin review: approve/reject + comment"""
        reference = self.get_object()

        # Ensure admin and employee are in same company
        admin_user = request.user
        if not (admin_user.role == "admin" or admin_user.is_superuser):
            return response.Response(
                {"error": "Only admins can review employee references."},
                status=status.HTTP_403_FORBIDDEN
            )
        if reference.employee.company != admin_user.company:
            return response.Response(
                {"error": "You are not allowed to review references from another company."},
                status=status.HTTP_403_FORBIDDEN
            )

        status_value = request.data.get("status")
        admin_comment = request.data.get("admin_comment", "")

        if status_value not in ["Pending", "Approved", "Rejected"]:
            return response.Response(
                {"error": "Invalid status."},
                status=status.HTTP_400_BAD_REQUEST
            )

        reference.status = status_value
        reference.admin_comment = admin_comment
        reference.save(update_fields=["status", "admin_comment"])

        return response.Response(
            {"message": "Reference reviewed successfully."},
            status=status.HTTP_200_OK
        )

class AttendanceChartDataAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        range_type = request.GET.get('range', 'week')
        try:
            offset = int(request.GET.get('offset', 0))
        except ValueError:
            offset = 0

        employee = getattr(request.user, 'employee_profile', None)
        if not employee:
            return Response({"detail": "Employee profile not found."}, status=404)

        tz = pytz.timezone('Asia/Kolkata')
        now = timezone.localtime(timezone.now(), tz)
        from employee import presence_engine as _pe
        today = _pe.working_date(employee, now)

        series_data = [] # Hours worked
        labels = []
        holidays_flags = []

        # Get company holidays
        holidays = set(CalendarEvent.objects.filter(
            company=employee.company, 
            is_holiday=True
        ).values_list('date', flat=True))
        
        # Get weekend config
        working_days_config = DepartmentWiseWorkingDays.objects.filter(
            department=employee.department, 
            company=employee.company
        ).first()
        weekend_days_at = lambda dd: (working_days_config.at(dd).weekend_days if working_days_config and working_days_config.at(dd) else ['Saturday', 'Sunday'])

        period_label = ""
        _tsince = _pe.teams_since(employee) if _pe.teams_managed(employee) else None

        if range_type == 'week':
            # Offset shifts the 7-day window
            base_end = today - timedelta(days=7 * offset)
            base_start = base_end - timedelta(days=6)
            period_label = f"{base_start.strftime('%b %d')} - {base_end.strftime('%b %d, %Y')}"

            for i in range(6, -1, -1):
                d = base_end - timedelta(days=i)
                att = Attendance.objects.filter(employee=employee, date=d).first()
                hours = 0
                if att:
                    if att.total_work_duration:
                        hours = round(att.total_work_duration.total_seconds() / 3600, 2)
                    elif d == today and att.check_in and not att.check_out:
                         # Live calculation for today
                        now_dt = timezone.now()
                        total_breaks_secs = sum(
                            [(b.end - b.start).total_seconds() for b in att.break_logs.filter(start__isnull=False, end__isnull=False)],
                            0
                        )
                        # Active break?
                        active_b = att.break_logs.filter(end__isnull=True, start__isnull=False).first()
                        if active_b:
                            total_breaks_secs += (now_dt - active_b.start).total_seconds()
                        
                        live_secs = (now_dt - att.check_in).total_seconds() - total_breaks_secs
                        hours = round(max(0, live_secs) / 3600, 2)

                day_name = d.strftime('%a')
                day_full_name = d.strftime('%A')
                
                if _tsince and d >= _tsince:
                    hours = round(_pe.day_summary(employee, d)['worked'].total_seconds() / 3600, 2)

                series_data.append(hours)
                labels.append(day_name)
                holidays_flags.append(d in holidays or day_full_name in weekend_days_at(d) or is_rule_off_day(working_days_config, d))

        elif range_type == 'month':
            # Offset shifts by 30-day buckets
            base_end = today - timedelta(days=30 * offset)
            base_start = base_end - timedelta(days=29)
            period_label = f"{base_start.strftime('%b %d')} - {base_end.strftime('%b %d, %Y')}"

            for i in range(29, -1, -1):
                d = base_end - timedelta(days=i)
                att = Attendance.objects.filter(employee=employee, date=d).first()
                hours = 0
                if att:
                    if att.total_work_duration:
                        hours = round(att.total_work_duration.total_seconds() / 3600, 2)
                    elif d == today and att.check_in and not att.check_out:
                        # Live calculation
                        now_dt = timezone.now()
                        total_breaks_secs = sum(
                            [(b.end - b.start).total_seconds() for b in att.break_logs.filter(start__isnull=False, end__isnull=False)],
                            0
                        )
                        active_b = att.break_logs.filter(end__isnull=True, start__isnull=False).first()
                        if active_b:
                            total_breaks_secs += (now_dt - active_b.start).total_seconds()
                        
                        live_secs = (now_dt - att.check_in).total_seconds() - total_breaks_secs
                        hours = round(max(0, live_secs) / 3600, 2)

                if _tsince and d >= _tsince:
                    hours = round(_pe.day_summary(employee, d)['worked'].total_seconds() / 3600, 2)

                series_data.append(hours)
                labels.append(str(d.day))
                holidays_flags.append(d in holidays or d.strftime('%A') in weekend_days_at(d) or is_rule_off_day(working_days_config, d))

        elif range_type == 'year':
            # Offset shifts by 12-month buckets
            current_month_start = today.replace(day=1)
            # Find the starting month for the 12-month window based on offset
            # (month - offset*12)
            base_end_month = (current_month_start.month - (offset * 12) - 1) % 12 + 1
            base_end_year = current_month_start.year + (current_month_start.month - (offset * 12) - 1) // 12
            base_end_date = current_month_start.replace(year=base_end_year, month=base_end_month)

            # Period label for year
            start_month_idx = (base_end_month - 11 - 1) % 12 + 1
            start_year = base_end_year + (base_end_month - 11 - 1) // 12
            start_date = current_month_start.replace(year=start_year, month=start_month_idx)
            period_label = f"{start_date.strftime('%b %Y')} - {base_end_date.strftime('%b %Y')}"

            for i in range(11, -1, -1):
                # Calculate the year and month accurately
                m = (base_end_month - i - 1) % 12 + 1
                y = base_end_year + (base_end_month - i - 1) // 12
                
                monthly_atts = Attendance.objects.filter(
                    employee=employee, 
                    date__year=y, 
                    date__month=m
                )
                
                total_seconds = 0
                for a in monthly_atts:
                    if _tsince and a.date >= _tsince:
                        continue
                    if a.total_work_duration:
                        total_seconds += a.total_work_duration.total_seconds()
                    elif a.date == today and a.check_in and not a.check_out:
                        now_dt = timezone.now()
                        brk_secs = sum([(b.end - b.start).total_seconds() for b in a.break_logs.filter(start__isnull=False, end__isnull=False)], 0)
                        active_b = a.break_logs.filter(end__isnull=True, start__isnull=False).first()
                        if active_b:
                            brk_secs += (now_dt - active_b.start).total_seconds()
                        total_seconds += max(0, (now_dt - a.check_in).total_seconds() - brk_secs)
                
                if _tsince:
                    _m0 = _pe.day_bounds(date(y, m, 1))[0]
                    _m1 = _pe.day_bounds(date(y + (m == 12), m % 12 + 1, 1))[0]
                    _from = max(_m0, _pe.day_bounds(_tsince)[0])
                    first, last = max(date(y, m, 1), _tsince), date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)
                    split = next((first + timedelta(days=n) for n in range((last - first).days + 1)
                                  if _pe.new_rule(first + timedelta(days=n))), None)
                    if split:  # only the time inside each shift counts
                        _m1 = _pe.day_bounds(split)[0]
                        total_seconds += sum(t['worked'].total_seconds() for t in
                                             _pe.bulk_day_summaries([employee.id], split, last).values())
                    if _m1 > _from:
                        total_seconds += _pe.worked_range(employee, _from, _m1).total_seconds()

                series_data.append(round(total_seconds / 3600, 2))
                labels.append(month_name[m][:3])
                holidays_flags.append(False)

        return Response({
            "series": series_data,
            "labels": labels,
            "holidays": holidays_flags,
            "range": range_type,
            "period_label": period_label,
            "offset": offset
        })


class PresenceSummaryAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from datetime import date as _date
        from employee import presence_engine as pe
        from employee.models import PresenceState
        user = request.user
        code = request.query_params.get('employee_code')
        target = request.query_params.get('target')
        is_admin_view = bool(code) and getattr(user, 'role', None) == 'admin'
        if is_admin_view:
            employee = Employee.objects.filter(employee_id=code, company_id=user.company_id).first()
            if not employee:
                return Response({"detail": "Employee not found."}, status=404)
        elif target:
            me = Employee.objects.filter(email=user.email).first()
            employee = Employee.objects.filter(pk=target, company_id=user.company_id).first() if str(target).isdigit() else None
            if not me or not employee:
                return Response({"detail": "Employee not found."}, status=404)
            # only people in the caller's own downline: walk up from the target and require the caller on that chain
            node, seen, ok = employee, set(), False
            while node and node.pk not in seen:
                seen.add(node.pk)
                if node.reporting_manager_id == me.pk:
                    ok = True
                    break
                node = node.reporting_manager
            if not ok:
                return Response({"detail": "Not in your reporting hierarchy."}, status=403)
            is_admin_view = True
        else:
            if _employee_access_denied(user):
                return Response({"detail": "Unauthorized."}, status=403)
            try:
                employee = Employee.objects.get(email=user.email)
            except Employee.DoesNotExist:
                return Response({"detail": "Employee not found."}, status=404)

        tz, now = pe.TZ, timezone.now()
        raw = request.query_params.get('date')
        try:
            current_day = pe.working_date(employee, now)
            day = _date.fromisoformat(raw) if raw else current_day
        except ValueError:
            return Response({"detail": "Invalid date."}, status=400)
        att = Attendance.objects.filter(employee=employee, date=day, check_in__isnull=False).order_by('-check_in').first()
        st = PresenceState.objects.filter(employee=employee).first() if (is_admin_view or day != current_day) \
            else (pe.refresh_one(employee) or PresenceState.objects.filter(employee=employee).first())
        fmt = lambda d: d.astimezone(tz).strftime('%H:%M') if d else None
        hm = lambda td: {"seconds": int(td.total_seconds()), "label": f"{int(td.total_seconds()//3600)}h {int(td.total_seconds()%3600//60):02d}m"}
        ci, co = pe.manual_locked(employee)
        data = {
            "locked": {"checkin": ci, "checkout": co},
            "date": str(day),
            "current": {"availability": st.availability, "activity": st.activity,
                        "since": fmt(st.since),
                        "label": pe.teams_label(st.availability, st.activity, st.out_of_office),
                        "key": pe.teams_key(pe.teams_label(st.availability, st.activity, st.out_of_office)),
                        "out_of_office": st.out_of_office, "ooo_message": st.ooo_message} if st else None,
        }
        from employee.models import PresenceLog
        d0 = tz.localize(datetime.combine(day, datetime.min.time()))
        d1 = d0 + timedelta(days=1)
        _win = pe.windows(employee, day, day, now)[day]
        _ws0, _we0 = _win.ws, _win.we  # counted part of the day
        if _we0 > d1 or _ws0 < d0:  # a shift across midnight: show the shift, not the calendar day
            d0, d1 = _ws0, _we0
        segs = []
        for l in PresenceLog.objects.filter(employee=employee, started_at__lt=d1).exclude(ended_at__lt=d0).order_by('started_at'):
            a_, b_ = max(l.started_at, d0), min(l.ended_at or now, d1)
            if b_ > a_:
                segs.append({"status": l.availability, "start": fmt(a_), "end": fmt(b_) if l.ended_at else "now",
                             **hm(b_ - a_)})
        data["timeline"] = segs
        sess = pe.merged_sessions(employee, _ws0, _we0, now)
        worked = pe.worked_range(employee, _ws0, _we0, now)
        _kind = pe.day_type(employee, day)
        data["day"] = _kind
        _ov = pe.get_override(employee, day)
        if _ov and _ov.status == 'Present':
            worked = timedelta(seconds=_ov.worked_seconds)
            data["edited_by_admin"] = True
        info = getattr(att, 'teams_info', None) if att else None
        shift = _win.shift or (info.shift if info else None) or employee.shift_assigned
        std = timedelta(hours=shift.full_day_hours()) if shift else timedelta(hours=8)
        live = bool(sess and _we0 > now and sess[-1][1] >= now - timedelta(seconds=1))
        _sh = _win.shift or employee.shift_assigned
        if _sh:
            _lt = now.astimezone(tz)
            _ws, _we = pe._window(_sh, _lt.date())
            _ys, _ye = pe._window(_sh, _lt.date() - timedelta(days=1))
            if _ys <= _lt < _ye:
                _ws, _we = _ys, _ye
            if pe.new_rule(day):
                _ws, _we = pe._window(_sh, day)
            _in = pe.worked_range(employee, _ws, min(_we, now), now) if now > _ws else timedelta()
            data["shift"] = {"assigned": True, "type": _sh.shift_type,
                             "start": _ws.strftime('%H:%M'), "end": _we.strftime('%H:%M'),
                             "working": hm(_in), "outside": hm(max(worked - _in, timedelta())),
                             "full_day": hm(timedelta(hours=_sh.full_day_hours()))}
        else:
            data["shift"] = {"assigned": False}
        punch = [sess[0][0], None if live else sess[-1][1]] if sess else [None, None]
        if data.get("edited_by_admin"):  # the corrected times, not the ones Teams saw
            punch, live = [_ov.check_in, _ov.check_out], False
            if data["shift"]["assigned"] and _ov.check_in and _ov.check_out:
                _in = min(worked, max(min(_ov.check_out, _we) - max(_ov.check_in, _ws), timedelta()))
                data["shift"].update(working=hm(_in), outside=hm(worked - _in))
        data.update({
            "punch": {"in": fmt(punch[0]),
                      "out": fmt(punch[1]),
                      "in_next_day": pe.is_next_day(punch[0], day),
                      "out_next_day": pe.is_next_day(punch[1], day),
                      "live": live},
            "attendance": {"check_in": fmt(att.check_in), "check_out": fmt(att.check_out),
                           "source": info.source if info else "manual"} if att else None,
            "working": hm(worked),
            "overtime": hm(worked if _kind['type'] in pe.NON_WORKING_KINDS and not data.get("edited_by_admin")
                           else max(worked - std, timedelta())),
            "statuses": [{"status": k, **hm(v)} for k, v in sorted(pe.status_totals(employee, d0, d1, now).items(), key=lambda kv: -kv[1])],
            "sessions": [{"start": fmt(a), "end": "now" if live and i == len(sess) - 1 else fmt(b)} for i, (a, b) in enumerate(sess)],
        })
        return Response(data)
