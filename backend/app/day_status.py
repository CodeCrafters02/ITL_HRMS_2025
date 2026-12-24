"""One answer to "who was in on this day?", shared by the admin dashboard and Attendance Details."""
from collections import Counter
from datetime import datetime, timedelta

from django.utils import timezone

STATUSES = ('present', 'absent', 'leave', 'holiday', 'weekly_off', 'not_in')


def _teams_map(company, emps, d0, d1):
    from employee import presence_engine
    from employee.models import TeamsAttendanceConfig
    try:
        if TeamsAttendanceConfig.objects.filter(company=company, enabled=True, dry_run=False).exists():
            return presence_engine.bulk_day_summaries([e.id for e in emps], d0, d1)
    except Exception:
        import logging
        logging.getLogger(__name__).exception('Teams day summaries unavailable; using stored attendance')
    return {}


def _shift_start(shift, d):
    if not (shift and shift.checkin):
        return None
    start = timezone.make_aware(datetime.combine(d, shift.checkin), timezone.get_current_timezone())
    return start + shift.grace()


def day_rows(company, employees, from_date, to_date, now=None):
    """One dict per employee and day, oldest day first. Days after today have not happened yet and are left out."""
    from app.models import Attendance
    from employee.presence_engine import bulk_day_kinds, bulk_working_dates, is_next_day
    now = now or timezone.now()
    today = timezone.localtime(now).date()
    to_date = min(to_date, today)
    emps = list(employees)
    if not emps or from_date > to_date:
        return []

    atts = {}
    for a in Attendance.objects.filter(company=company, employee__in=emps, date__range=(from_date, to_date)).order_by('id'):
        cur = atts.get((a.employee_id, a.date))
        if cur is None or (a.check_in and not cur.check_in):
            atts[(a.employee_id, a.date)] = a
    teams = _teams_map(company, emps, from_date, to_date)
    current = bulk_working_dates(emps, now) if to_date == today else {}

    rows = []
    d = from_date
    while d <= to_date:
        kinds = bulk_day_kinds(emps, d)
        for e in emps:
            att, t = atts.get((e.id, d)), teams.get((e.id, d))
            if not att and not t and e.date_of_joining and d < e.date_of_joining:
                continue  # not employed yet
            kind, leave, holiday = kinds[e.id]
            shift = (t or {}).get('shift') or (e.shift_assigned.at(d) if e.shift_assigned else None)
            edited = bool(t and t.get('edited'))
            row = {
                'id': att.id if att else None,
                'employee_id': e.employee_id,
                'employee_name': f"{e.first_name or ''} {e.last_name or ''}".strip(),
                'date': str(d),
                'current': d == min(current.get(e.id, today), today),  # after midnight a running shift is still "today"
                'check_in': att.check_in if att else None,
                'check_out': att.check_out if att else None,
                'total_work_duration': att.total_work_duration if att else '--',
                'total_break_time': att.total_break_time if att else '--',
                'overtime_duration': att.overtime_duration if att else '--',
                'leave': (att.leave_id if att else None) or (leave.id if leave else None),
                'holiday_name': holiday,
                'source': ('admin' if edited else 'teams') if t else ('manual' if att else None),
            }
            came = bool(t) or bool(att and (att.is_present or att.check_in))
            if t:
                row['check_in'] = t['first']
                row['check_out'] = None if t['live'] else t['last']
                row['total_work_duration'] = t['worked']
                row['overtime_duration'] = max(t['worked'] - timedelta(hours=shift.full_day_hours() if shift else 8.0), timedelta())

            off = {'holiday': 'holiday', 'weekly_off': 'weekly_off', 'leave': 'leave'}.get(kind)
            if off and not edited:
                row['status'] = off
                if t:
                    row['overtime_duration'] = t['worked']  # worked on an off day: all of it is overtime
            elif came and not (att and att.leave_id and not t):
                row['status'] = 'present'
            elif kind == 'half_day_leave' or (att and att.leave_id):
                row['status'] = 'leave'
            else:
                start = _shift_start(shift, d)
                row['status'] = 'not_in' if d == today and start and now < start else 'absent'

            limit = _shift_start(shift, d)
            row['is_late'] = bool(row['status'] == 'present' and kind == 'working' and limit and row['check_in'] and row['check_in'] > limit)
            row['check_in_next_day'], row['check_out_next_day'] = is_next_day(row['check_in'], d), is_next_day(row['check_out'], d)
            row['is_present'] = row['status'] == 'present'
            rows.append(row)
        d += timedelta(days=1)
    return rows


def summarize(rows):
    c = Counter(r['status'] for r in rows)
    return {'total': len(rows), **{s: c.get(s, 0) for s in STATUSES}, 'late': sum(1 for r in rows if r['is_late'])}
