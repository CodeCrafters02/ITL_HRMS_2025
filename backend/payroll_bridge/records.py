"""HRMS records in the format the Payroll system reads (see Payroll's mock_data/*.json)."""
import calendar
from datetime import date, timedelta
from decimal import Decimal

from app.models import CalendarEvent, DepartmentWiseWorkingDays, EmpLeave, Employee
from app.utils import cfg_weekend_days, compute_attendance_metrics, is_rule_off_day

from .models import EmployeePayrollInfo


def _s(v):
    return '' if v is None else str(v)


def employee_queryset(company_id):
    return (Employee.objects.filter(company_id=company_id)
            .select_related('department', 'designation', 'level', 'company', 'user', 'relieved_info'))


def employee_record(e, info=None):
    full_name = ' '.join(p for p in (e.first_name, e.middle_name, e.last_name) if p).strip() or e.full_name
    relieved = getattr(e, 'relieved_info', None)
    exited = bool(relieved) or not e.is_active
    rec = {
        'id': str(e.pk),
        'employee_code': e.employee_id,
        'name': full_name,
        'email': e.email or (e.user.email if e.user else ''),
        'phone': _s(e.mobile),
        'dob': e.date_of_birth.isoformat() if e.date_of_birth else None,
        'gender': (e.gender or '').capitalize(),
        'department': e.department.department_name if e.department else '',
        'designation': e.designation.designation_name if e.designation else '',
        'grade': e.level.level_name if e.level else '',
        'location': _s(e.company.location),
        'joining_date': e.date_of_joining.isoformat() if e.date_of_joining else None,
        'pan': _s(e.pan_no),
        'uan': _s(e.uan),
        'esic_no': _s(e.esic_no),
        'address': _s(e.temporary_address),  # current / temporary address
        'permanent_address': _s(e.permanent_address),
        'status': 'exited' if exited else 'active',
        'last_working_day': relieved.relieving_date.isoformat() if relieved else None,
        'payment_mode': 'cash' if e.payment_method == 'cash' else 'bank',
        'bank_account_holder': (info.account_holder_name if info and info.account_holder_name else full_name),
        'bank_name': _s(e.bank_name),
        'bank_account_number': _s(e.account_no),
        'bank_ifsc': _s(e.ifsc_code),
        'bank_branch': info.bank_branch if info else '',
        # file name only: Payroll downloads the photo from employees/<id>/photo/ when this changes
        'photo': e.photo.name if e.photo else '',
    }
    basic, gross = e.basic_salary or Decimal(0), e.gross_salary or Decimal(0)
    # The salary is sent only until Payroll takes it over (first import); after that Payroll owns it.
    if basic > 0 and not (info and info.salary_from_payroll):
        rec['salary'] = {
            'basic': float(basic),
            'hra': 0,
            'special_allowance': float(max(gross - basic, Decimal(0))),
            'ctc_annual': float(e.ctc or gross * 12),
            'pf_applicable': e.epf_status == 'yes',
            'monthly_tds': 0,
            'pay_basis': 'attendance',
        }
    return rec


def employee_records(company_id):
    emps = list(employee_queryset(company_id).order_by('pk'))
    infos = {i.employee_id: i for i in EmployeePayrollInfo.objects.filter(employee_id__in=[e.pk for e in emps])}
    return [employee_record(e, infos.get(e.pk)) for e in emps]


def _unpaid_leave_workdays(e, start, end):
    """Unpaid leave counted only on working days (weekends and holidays inside a leave are not LOP).
    A half-day leave counts as 0.5."""
    cfg = DepartmentWiseWorkingDays.objects.filter(company=e.company, department=e.department).first()
    holidays = set(CalendarEvent.objects.filter(company=e.company, is_holiday=True, date__range=(start, end))
                   .values_list('date', flat=True))
    days = {}
    for lv in EmpLeave.objects.filter(employee=e, status='Approved', from_date__lte=end, to_date__gte=start) \
            .select_related('leave_type'):
        if lv.leave_type and lv.leave_type.is_paid:
            continue
        weight = Decimal('0.5') if lv.leave_duration == 'half_day' else Decimal(1)
        d = max(lv.from_date, start)
        while d <= min(lv.to_date, end):
            if d not in holidays and d.strftime('%A').lower() not in cfg_weekend_days(cfg, d) and not is_rule_off_day(cfg, d):
                days[d] = max(days.get(d, Decimal(0)), weight)
            d += timedelta(days=1)
    return sum(days.values(), Decimal(0))


def attendance_summary(company_id, year, month):
    """One row per employee for the month, using the HRMS's own attendance rules.

    LOP = absent working days + half days × 0.5 + unpaid leave on working days. Only the days the
    employee was employed are counted (joining / relieving inside the month), and only up to today:
    days that have not happened yet are never counted as absent (`as_of` says how far the month is counted).
    """
    first, last = date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])
    today = date.today()
    rows = []
    for e in employee_queryset(company_id).order_by('pk'):
        start = max(first, e.date_of_joining or first)
        relieved = getattr(e, 'relieved_info', None)
        end = min(last, relieved.relieving_date) if relieved else last
        if start > end:
            continue
        counted_to = min(end, today)
        if start > counted_to:  # month (or employment) not started yet
            m = {'expected_working_days': 0, 'present_days': 0, 'half_days': 0, 'paid_leaves': 0,
                 'absent_days': 0, 'checked_in_days': 0, 'overtime_hours': 0}
            unpaid = Decimal(0)
        else:
            m = compute_attendance_metrics(e, start, counted_to)
            unpaid = _unpaid_leave_workdays(e, start, counted_to)
        lop = Decimal(m['absent_days']) + Decimal(m['half_days']) * Decimal('0.5') + unpaid
        rows.append({
            'employee_id': str(e.pk), 'employee_code': e.employee_id,
            'from': start.isoformat(), 'to': end.isoformat(), 'as_of': min(end, today).isoformat(),
            'complete': today >= end,
            'working_days': m['expected_working_days'], 'present_days': m['present_days'],
            'half_days': m['half_days'], 'paid_leave_days': m['paid_leaves'], 'unpaid_leave_days': float(unpaid),
            'absent_days': m['absent_days'], 'missing_checkout_days': m['checked_in_days'],
            'overtime_hours': m['overtime_hours'], 'lop_days': float(lop),
        })
    return rows
