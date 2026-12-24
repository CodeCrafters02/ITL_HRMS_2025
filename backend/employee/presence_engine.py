import html
import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from urllib.parse import quote

import pytz
from django.utils import timezone
from django.utils.html import strip_tags

logger = logging.getLogger(__name__)

TZ = pytz.timezone('Asia/Kolkata')
GRAPH = 'https://graph.microsoft.com/v1.0'
ACTIVE_STATES = {'Available', 'Busy', 'DoNotDisturb'}  # working-hour states (idle variants are not working time)
OFFLINE_STATES = {'Offline'}
UNKNOWN_STATES = {'', 'PresenceUnknown'}
STATUS_MAP = {'Available': 'online', 'AvailableIdle': 'online', 'Away': 'away', 'BeRightBack': 'away',
              'Busy': 'busy', 'BusyIdle': 'busy', 'DoNotDisturb': 'dnd'}
AVAILABILITY_LABELS = {
    'Available': 'Available', 'AvailableIdle': 'Available (idle)', 'Away': 'Away', 'BeRightBack': 'Be right back',
    'Busy': 'Busy', 'BusyIdle': 'Busy (idle)', 'DoNotDisturb': 'Do not disturb', 'Offline': 'Offline',
    'PresenceUnknown': 'Unknown',
}
ACTIVITY_LABELS = {  # activities that say more than the availability does
    'InACall': 'In a call', 'InAConferenceCall': 'In a conference call', 'InAMeeting': 'In a meeting',
    'Presenting': 'Presenting', 'Focusing': 'Focusing', 'UrgentInterruptionsOnly': 'Urgent interruptions only',
    'OutOfOffice': 'Out of office', 'OffWork': 'Off work',
}
NON_WORKING_KINDS = {'holiday', 'weekly_off', 'leave'}
EARLY_BUFFER = timedelta(hours=2)
LATE_BUFFER = timedelta(hours=2)
MIN_WORK = timedelta(hours=2)
DEBOUNCE = timedelta(seconds=60)
STALE = timedelta(minutes=5)       # no confirmed presence for this long: stop counting time
LIVE_SLACK = timedelta(minutes=2)  # an open session counts until the last active poll + this


# ---------------------------------------------------------------- labels ----

def teams_label(availability, activity='', ooo=False):
    """Human label for a Teams presence, e.g. 'In a meeting', 'Busy', 'Do not disturb', 'Out of office'."""
    if not availability and not activity:
        return None
    if activity in ACTIVITY_LABELS:
        return ACTIVITY_LABELS[activity]
    if ooo and availability in OFFLINE_STATES | UNKNOWN_STATES | {'Away', 'BeRightBack'}:
        return 'Out of office'
    return AVAILABILITY_LABELS.get(availability, availability or 'Unknown')


def teams_key(label):
    return re.sub(r'[^a-z0-9]+', '_', label.lower()).strip('_') if label else None


def _plain(text, limit=1000):
    text = html.unescape(strip_tags(text or ''))
    return re.sub(r'\s+', ' ', text).strip()[:limit]


def parse_presence(p):
    s = p.get('outOfOfficeSettings') or {}
    activity = p.get('activity') or ''
    ooo = bool(s.get('isOutOfOffice')) or activity == 'OutOfOffice'
    msg = ''
    if ooo:
        msg = _plain(s.get('message'))
        if not msg:
            msg = _plain((((p.get('statusMessage') or {}).get('message')) or {}).get('content'))
    return {'availability': p.get('availability') or '', 'activity': activity, 'ooo': ooo, 'ooo_message': msg}


# ---------------------------------------------------------------- graph ----

def _headers():
    from app.microsoft_directory import get_entra_app_token
    return {'Authorization': f'Bearer {get_entra_app_token()}'}


def resolve_entra_ids(emails):
    import requests
    out = {}
    for e in emails:
        try:
            r = requests.get(f'{GRAPH}/users/{quote(e)}?$select=id', headers=_headers(), timeout=10)
            if r.status_code == 200:
                out[e] = r.json().get('id', '')
        except Exception as exc:
            logger.warning('entra id lookup failed for %s: %s', e, exc)
    return out


def fetch_presences(entra_ids):
    """{entra_id: parsed presence}. Ids missing from the result were not confirmed (failure or no data)."""
    import requests
    out = {}
    ids = list(entra_ids)
    for i in range(0, len(ids), 650):
        chunk = ids[i:i + 650]
        try:
            r = requests.post(f'{GRAPH}/communications/getPresencesByUserId', headers=_headers(), json={'ids': chunk}, timeout=20)
        except Exception as exc:
            logger.warning('presence fetch failed: %s', exc)
            continue
        if r.status_code != 200:
            logger.warning('presence fetch -> %s %s', r.status_code, r.text[:200])
            continue
        for p in r.json().get('value', []):
            if p.get('id'):
                out[p['id']] = parse_presence(p)
    return out


# ---------------------------------------------------------------- shift ----

def _window(shift, d):
    shift = shift.at(d)
    start = TZ.localize(datetime.combine(d, shift.checkin))
    end = TZ.localize(datetime.combine(d, shift.checkout))
    if shift.checkin >= shift.checkout:
        end += timedelta(days=1)
    return start, end


def _candidate_shifts(employee):
    return _bulk_candidate_shifts([employee])[employee.id]


def _bulk_candidate_shifts(emps):
    """{employee_id: [ShiftPolicy]}: assigned shift, else the department's shifts, else the company's."""
    rest = _unassigned_shifts([e for e in emps if not e.shift_assigned_id])
    return {e.id: [e.shift_assigned] if e.shift_assigned_id else rest[e.id] for e in emps}


def _unassigned_shifts(emps):
    from app.models import ShiftPolicy, DepartmentWiseWorkingDays
    dept_ids = {e.department_id for e in emps if e.department_id}
    dept = {}
    if dept_ids:
        for dw in DepartmentWiseWorkingDays.objects.filter(department_id__in=dept_ids).order_by('pk').prefetch_related('shifts'):
            if dw.department_id not in dept:
                dept[dw.department_id] = list(dw.shifts.all())
    comp, out = {}, {}
    for e in emps:
        if dept.get(e.department_id):
            out[e.id] = dept[e.department_id]
        else:
            if e.company_id not in comp:
                comp[e.company_id] = list(ShiftPolicy.objects.filter(company_id=e.company_id).order_by('pk'))
            out[e.id] = comp[e.company_id]
    return out


def resolve_shift(employee, at):
    """Return (shift, start_dt, end_dt) whose [start-2h, end) window holds `at`, else None."""
    at = at.astimezone(TZ)
    best = None
    for shift in _candidate_shifts(employee):
        for d in (at.date() - timedelta(days=1), at.date()):
            start, end = _window(shift, d)
            if start - EARLY_BUFFER <= at < end:
                if best is None or abs((start - at).total_seconds()) < abs((best[1] - at).total_seconds()):
                    best = (shift, start, end)
    return best


def day_bounds(d):
    d0 = TZ.localize(datetime.combine(d, datetime.min.time()))
    return d0, d0 + timedelta(days=1)


def new_rule(d):
    """From SHIFT_WINDOW_FROM on, a shift counts from 2h before its start until 2h after its end.
    Earlier dates keep the rule they were recorded under (2h before the start until midnight)."""
    from django.conf import settings
    start = getattr(settings, 'SHIFT_WINDOW_FROM', None)
    if isinstance(start, str):
        start = date.fromisoformat(start)
    return start is None or d >= start


def _old_window(d, shifts):
    d0, d1 = day_bounds(d)
    starts = []
    for s in shifts or []:
        v = s.at(d) if s else None
        if v is not None and getattr(v, 'checkin', None):
            starts.append(TZ.localize(datetime.combine(d, v.checkin)) - EARLY_BUFFER)
    return (max(d0, min(starts)) if starts else d0), d1


def _pick_shift(shifts, d, rows, after):
    """The shift whose start is closest to the first activity in its own window, else None."""
    best = None
    for s in shifts:
        start, end = _window(s, d)
        ws, we = start - EARLY_BUFFER, end + LATE_BUFFER
        if after:
            ws = max(ws, after)
        firsts = [max(r[0], ws) for r in rows if min(r[1], we) > max(r[0], ws)]
        if firsts:
            gap = abs(min(firsts) - start)
            if best is None or gap < best[0]:
                best = (gap, s)
    return best[1] if best else None


def _build_windows(emp, d0, d1, shifts, saved, rows, now):
    """{date: window} where a window has d, ws, we (counted time), start, end (the shift), shift and matched.

    Consecutive windows never share time: hours inside a shift stay with that shift, the rest goes to the later one."""
    today, out, prev = now.astimezone(TZ).date(), {}, None
    d = d0 - timedelta(days=2)  # earlier days decide where an overlapping window begins
    while d <= d1 + timedelta(days=1):
        cur = SimpleNamespace(d=d, start=None, end=None, shift=None, matched=True)
        if not new_rule(d):
            cur.ws, cur.we = _old_window(d, shifts)
        else:
            options, assigned = shifts, bool(emp.shift_assigned_id)
            if d < today and (emp.id, d) in saved:  # a later shift change does not rewrite this day
                was = saved[(emp.id, d)]
                assigned = was is not None
                options = [was] if was else _unassigned_shifts([emp])[emp.id]
            shift = options[0] if len(options) == 1 else None
            if len(options) > 1:
                shift = _pick_shift(options, d, rows, prev.we if prev and prev.matched else None)
                if not shift:
                    cur.matched, shift = False, min(options, key=lambda x: x.at(d).checkin)
            if shift:
                cur.start, cur.end = _window(shift, d)
                cur.ws, cur.we = cur.start - EARLY_BUFFER, cur.end + LATE_BUFFER
                cur.shift = shift if assigned else None
            else:
                cur.ws, cur.we = day_bounds(d)
            if prev and prev.matched and cur.matched and cur.ws < prev.we:
                if not new_rule(prev.d) or not cur.start or len(options) > 1:
                    cur.ws = prev.we
                else:
                    cut = min(max(cur.ws, prev.end or cur.ws), cur.start)
                    prev.we = cur.ws = cut
        out[d] = prev = cur
        d += timedelta(days=1)
    return out


def _saved_shifts(ids, d0, d1):
    from employee.models import AttendanceTeamsInfo
    if not new_rule(d1):
        return {}
    return {(i.attendance.employee_id, i.attendance.date): i.shift for i in AttendanceTeamsInfo.objects.filter(
        source='teams', attendance__employee_id__in=ids, attendance__check_in__isnull=False,
        attendance__date__range=(d0 - timedelta(days=2), d1)).select_related('attendance', 'shift')}


def _span(d0, d1):
    """Everything that can touch the windows of these dates."""
    return day_bounds(d0 - timedelta(days=3))[0], day_bounds(d1 + timedelta(days=3))[1]


def windows(employee, d0, d1, now=None):
    """{date: window} for one employee, see _build_windows."""
    from app.models import Attendance
    from employee.models import PresenceSession
    now = now or timezone.now()
    shifts, rows = _candidate_shifts(employee), []
    if new_rule(d1) and (len(shifts) > 1 or not employee.shift_assigned_id):
        a, b = _span(d0, d1)
        rows = _session_rows(PresenceSession.objects.filter(employee=employee, start__lt=b).exclude(end__lt=a),
                             _last_active_map([employee.id]).get(employee.id), now)
        if not rows:  # manual attendance
            rows = [(i, max(o or i, i + timedelta(minutes=1))) for i, o in Attendance.objects.filter(
                employee=employee, check_in__range=(a, b)).values_list('check_in', 'check_out')]
    return _build_windows(employee, d0, d1, shifts, _saved_shifts([employee.id], d0, d1), rows, now)


def day_window(employee, d, now=None):
    """Counted time of the shift that starts on date d."""
    w = windows(employee, d, d, now)[d]
    return w.ws, w.we


def window_at(employee, now=None):
    """The shift window that is running now, else None. After midnight this can be yesterday's shift."""
    now = now or timezone.now()
    today = now.astimezone(TZ).date()
    day = timedelta(days=1)
    wins = windows(employee, today - day, today + day, now)
    return next((w for d in (today - day, today, today + day) for w in [wins[d]] if w.matched and w.ws <= now < w.we), None)


def working_date(employee, now=None):
    """The date attendance belongs to right now: the running shift's start date, else the calendar date."""
    now = now or timezone.now()
    w = window_at(employee, now)
    return w.d if w else now.astimezone(TZ).date()


def bulk_working_dates(emps, now=None):
    """{employee_id: working date}, with one set of queries for everybody."""
    from employee.models import PresenceSession
    now = now or timezone.now()
    today, day = now.astimezone(TZ).date(), timedelta(days=1)
    emps = list(emps)
    ids = [e.id for e in emps]
    shifts, saved = _bulk_candidate_shifts(emps), _saved_shifts(ids, today - day, today + day)
    la, sess = _last_active_map(ids), defaultdict(list)
    a, b = _span(today - day, today + day)
    several = [i for i in ids if len(shifts[i]) > 1]
    for s in PresenceSession.objects.filter(employee_id__in=several, start__lt=b).exclude(end__lt=a) if several else []:
        sess[s.employee_id].append(s)
    out = {}
    for e in emps:
        wins = _build_windows(e, today - day, today + day, shifts[e.id], saved, _session_rows(sess[e.id], la.get(e.id), now), now)
        out[e.id] = next((d for d in (today - day, today, today + day) if wins[d].matched and wins[d].ws <= now < wins[d].we), today)
    return out


def check_in_window(employee, now):
    """(window, error) for a manual check-in: the shift running now, or why it is too early or too late."""
    found, upcoming = None, []
    today, policies = now.astimezone(TZ).date(), _candidate_shifts(employee)
    for s in policies:
        for d in (today - timedelta(days=1), today, today + timedelta(days=1)):
            start, end = _window(s, d)
            ws = start - EARLY_BUFFER
            if ws <= now < end + LATE_BUFFER:
                if not found or abs(start - now) < abs(found.start - now):
                    found = SimpleNamespace(d=d, ws=ws, we=end + LATE_BUFFER, start=start, end=end, shift=s)
            elif ws > now:
                upcoming.append((ws, start))
    if found or not upcoming:
        return found, None
    ws, start = min(upcoming)
    say = lambda t: f"{t.astimezone(TZ):%I:%M %p}".lstrip('0').lower() + (' tomorrow' if t.astimezone(TZ).date() > today else '')
    return None, f"Your shift starts at {say(start)}. You can check in from {say(ws)}."


def counted_seconds(att):
    """Stored hours of a finished record under the new rule (limited to the shift window, or as an admin entered them)."""
    d, total = getattr(att, 'date', None), getattr(att, 'total_work_duration', None)
    return total.total_seconds() if d and total is not None and new_rule(d) else None


def is_next_day(moment, d):
    return bool(moment and moment.astimezone(TZ).date() > d)


def place_times(employee, d, check_in, check_out):
    """Turn the clock times an admin typed for the shift of date d into moments, also after midnight."""
    shift = employee.shift_assigned
    start, end = _window(shift, d) if shift else (None, None)
    on = lambda t, n=0: TZ.localize(datetime.combine(d + timedelta(days=n), t))

    def inside(t):
        if start and not (start - EARLY_BUFFER <= on(t) < end + LATE_BUFFER):
            for n in (1, -1):
                if start - EARLY_BUFFER <= on(t, n) < end + LATE_BUFFER:
                    return on(t, n)
        return on(t)
    a = inside(check_in) if check_in else None
    if not check_out:
        return a, None
    if not a:
        return a, inside(check_out)
    b = TZ.localize(datetime.combine(a.astimezone(TZ).date(), check_out))
    return a, b if b >= a else b + timedelta(days=1)


# ------------------------------------------------------------- day kinds ----

def bulk_day_kinds(emps, d):
    """{employee_id: (type, leave_or_None, holiday_name)} with type holiday/weekly_off/leave/half_day_leave/working."""
    from app.models import CalendarEvent, DepartmentWiseWorkingDays, EmpLeave
    from app.utils import cfg_weekend_days, is_rule_off_day
    emps = list(emps)
    if not emps:
        return {}
    holidays = {}
    for h in CalendarEvent.objects.filter(company_id__in={e.company_id for e in emps}, is_holiday=True, date=d).order_by('pk'):
        holidays.setdefault(h.company_id, h.name)
    dws = {}
    dept_ids = {e.department_id for e in emps if e.department_id}
    if dept_ids:
        for dw in DepartmentWiseWorkingDays.objects.filter(department_id__in=dept_ids).order_by('pk'):
            dws.setdefault(dw.department_id, dw)
    leaves = {}
    for lv in (EmpLeave.objects.filter(employee_id__in=[e.id for e in emps], status='Approved', from_date__lte=d, to_date__gte=d)
               .select_related('leave_type').order_by('pk')):
        cur = leaves.get(lv.employee_id)
        if cur is None or (cur.leave_duration == 'half_day' and lv.leave_duration != 'half_day'):
            leaves[lv.employee_id] = lv
    name = d.strftime('%A').lower()
    out = {}
    for e in emps:
        dw = dws.get(e.department_id)
        lv = leaves.get(e.id)
        if e.company_id in holidays:
            out[e.id] = ('holiday', None, holidays[e.company_id])
        elif name in cfg_weekend_days(dw, d) or is_rule_off_day(dw, d):
            out[e.id] = ('weekly_off', None, '')
        elif lv:
            out[e.id] = ('half_day_leave' if lv.leave_duration == 'half_day' else 'leave', lv, '')
        else:
            out[e.id] = ('working', None, '')
    return out


def is_working_day(employee, d):
    return bulk_day_kinds([employee], d)[employee.id][0] in ('working', 'half_day_leave')


def day_type(employee, d):
    """What kind of day d is for this employee: holiday, weekly_off, leave, half_day_leave or working."""
    kind, lv, hname = bulk_day_kinds([employee], d)[employee.id]
    if kind == 'holiday':
        return {'type': kind, 'label': 'Holiday', 'detail': hname}
    if kind == 'weekly_off':
        from app.models import DepartmentWiseWorkingDays
        from app.utils import is_rule_off_day
        dw = DepartmentWiseWorkingDays.objects.filter(department_id=employee.department_id).order_by('pk').first() \
            if employee.department_id else None
        name = d.strftime('%A')
        if is_rule_off_day(dw, d):
            nth = (d.day - 1) // 7 + 1
            ordinal = {1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th'}[nth]
            return {'type': kind, 'label': 'Weekly off', 'detail': f'{ordinal} {name}'}
        return {'type': kind, 'label': 'Weekly off', 'detail': name}
    if lv:
        leave_name = lv.leave_type.leave_name if lv.leave_type else 'Leave'
        label = 'Half-day leave' if kind == 'half_day_leave' else 'On leave'
        return {'type': kind, 'label': label, 'detail': leave_name, 'leave_id': lv.id}
    return {'type': 'working', 'label': 'Working day', 'detail': ''}


def geofence_blocks(employee):
    from app.utils import validate_geofence
    user = getattr(employee, 'user', None)
    if not user:
        return True
    ok, _ = validate_geofence(user, None, None, None)
    return not ok


def manual_locked(employee):
    """(checkin_locked, checkout_locked): Teams presence drives attendance for this company."""
    from employee.models import TeamsAttendanceConfig
    c = TeamsAttendanceConfig.objects.filter(company_id=employee.company_id, enabled=True, dry_run=False).first()
    return (bool(c and c.auto_checkin), bool(c and c.auto_checkout))


# ----------------------------------------------------------- attendance ----

def find_open_attendance(employee):
    from app.models import Attendance
    return (Attendance.objects.filter(employee=employee, check_in__isnull=False, check_out__isnull=True)
            .order_by('-check_in').first())


def auto_check_in(employee, shift, at, d=None):
    from app.models import Attendance
    from employee.models import AttendanceTeamsInfo
    at = at.astimezone(TZ)
    d = d or at.date()
    att = Attendance.objects.filter(employee=employee, date=d, check_in__isnull=True).order_by('id').first()
    if att:
        att.check_in, att.is_present, att.company = at, True, employee.company
        att.save(update_fields=['check_in', 'is_present', 'company'])
    else:
        att = Attendance.objects.create(employee=employee, company=employee.company, date=d, check_in=at, is_present=True)
    AttendanceTeamsInfo.objects.update_or_create(attendance=att, defaults={'shift': shift, 'source': 'teams'})
    return att


def auto_check_out(employee, att, at):
    from app.models import BreakLog
    at = max(at.astimezone(TZ), att.check_in)
    for b in BreakLog.objects.filter(employee=employee, end__isnull=True, start__gte=att.check_in):
        b.end = max(at, b.start) if b.start else at
        b.duration_minutes = max(0, int((b.end - b.start).total_seconds() // 60)) if b.start else 0
        b.save()
    att.check_out = at
    note = 'Auto check-out via Teams presence'
    if note not in (att.remarks or ''):
        att.remarks = f"{att.remarks} | {note}" if att.remarks else note
    att.save(update_fields=['check_out', 'remarks'])
    att.calculate_work_duration()


# --------------------------------------------------------- sessions/hours --

def _union(intervals):
    out = []
    for a, b in sorted(intervals):
        if b <= a:
            continue
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [(a, b) for a, b in out]


def _overlap(segs, other):
    total = timedelta()
    for a, b in segs:
        for c, e in other:
            ov = min(b, e) - max(a, c)
            if ov > timedelta():
                total += ov
    return total


def _cap(last_active, start, now):
    """Where an open session currently ends: never beyond the last confirmed active poll + slack."""
    cap = min(now, last_active + LIVE_SLACK) if last_active else start
    return max(start, cap)


def _last_active_map(employee_ids):
    from employee.models import PresenceState
    return dict(PresenceState.objects.filter(employee_id__in=list(employee_ids)).values_list('employee_id', 'last_active_at'))


def merged_sessions(employee, start, end, now=None, merge_gap=timedelta()):
    """Presence sessions overlapping [start, end], clipped, with short gaps merged."""
    from employee.models import PresenceSession
    now = now or timezone.now()
    la = _last_active_map([employee.id]).get(employee.id)
    rows = PresenceSession.objects.filter(employee=employee, start__lt=end).exclude(end__lt=start).order_by('start')
    out = []
    for s in rows:
        a, b = max(s.start, start), min(s.end or _cap(la, s.start, now), end)
        if b <= a:
            continue
        if out and a - out[-1][1] <= merge_gap:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [(a, b) for a, b in out]


def _break_intervals(employee_ids, start, end, now):
    from app.models import BreakLog
    out = defaultdict(list)
    for b in BreakLog.objects.filter(employee_id__in=list(employee_ids), start__isnull=False, start__lt=end):
        be = b.end or now
        if be > start:
            out[b.employee_id].append((b.start, be))
    return out


def worked_time(employee, att, now=None, merge_gap=timedelta()):
    """Sum of presence sessions inside the attendance window, minus overlapping breaks."""
    now = now or timezone.now()
    end = att.check_out or now
    if new_rule(att.date):
        ws, we = day_window(employee, att.date, now)
        end = max(att.check_in, min(end, we))
    return worked_range(employee, att.check_in, end, now, merge_gap)


def worked_range(employee, start, end, now=None, merge_gap=timedelta()):
    now = now or timezone.now()
    sess = _union(merged_sessions(employee, start, end, now, merge_gap))
    brk = _union((max(a, start), min(b, end)) for a, b in _break_intervals([employee.id], start, end, now)[employee.id])
    total = sum((b - a for a, b in sess), timedelta()) - _overlap(sess, brk)
    return max(total, timedelta())


def status_totals(employee, start, end, now=None):
    from employee.models import PresenceLog
    now = now or timezone.now()
    tot = defaultdict(timedelta)
    for l in PresenceLog.objects.filter(employee=employee, started_at__lt=end).exclude(ended_at__lt=start):
        a, b = max(l.started_at, start), min(l.ended_at or now, end)
        if b > a:
            tot[l.availability] += b - a
    return tot


# ----------------------------------------------------------------- poll ----

def _apply(emp, st, pres, cfg, now, logs):
    from employee.models import PresenceLog, PresenceSession, AttendanceTeamsInfo, PresenceActionLog

    availability, activity = pres['availability'], pres['activity']
    prev_poll, prev_active = st.last_polled_at, st.last_active_at
    confirmed = bool(prev_poll and timedelta() <= now - prev_poll <= STALE)
    unknown = availability in UNKNOWN_STATES

    if (st.availability, st.activity) != (availability, activity):
        PresenceLog.objects.filter(employee=emp, ended_at__isnull=True).update(ended_at=now)
        PresenceLog.objects.create(employee=emp, availability=availability or 'PresenceUnknown', activity=activity, started_at=now)
    if st.availability != availability or not st.since:
        st.since = now  # only a change of the main status restarts the clock
    st.availability, st.activity, st.last_polled_at = availability, activity, now
    st.out_of_office, st.ooo_message = pres.get('ooo', False), pres.get('ooo_message', '')
    active = availability in ACTIVE_STATES
    if active:
        st.last_active_at = now
    st.save()

    if cfg.enabled and not cfg.dry_run and not unknown:
        new_status = STATUS_MAP.get(availability, 'offline')
        if emp.status != new_status:
            type(emp).objects.filter(pk=emp.pk).update(status=new_status)
            emp.status = new_status

    gap = timedelta(minutes=cfg.merge_gap_minutes)
    open_s = PresenceSession.objects.filter(employee=emp, end__isnull=True).order_by('-start').first()
    if open_s and (not active or not confirmed):
        # A known change seen on time ends now; otherwise only the last confirmed active moment counts.
        end = now if (confirmed and not unknown) else (prev_active or open_s.start)
        open_s.end = max(open_s.start, min(end, now))
        open_s.save(update_fields=['end'])
        open_s = None
    if active and not open_s:
        last = PresenceSession.objects.filter(employee=emp, end__isnull=False).order_by('-end').first()
        if confirmed and last and timedelta() <= now - last.end <= gap:
            last.end = None
            last.save(update_fields=['end'])
            open_s = last
        else:
            open_s = PresenceSession.objects.create(employee=emp, start=now)

    if unknown:
        return

    def record(action, detail=''):
        PresenceActionLog.objects.create(employee=emp, action=action, at=now, dry_run=cfg.dry_run, detail=detail[:255])
        logs.append((emp.id, action, cfg.dry_run))

    open_att = find_open_attendance(emp)

    if not open_att and active and cfg.auto_checkin and open_s and now - open_s.start >= DEBOUNCE:
        w = window_at(emp, now)
        if not w:
            return
        today = w.d
        from app.models import Attendance
        if Attendance.objects.filter(employee=emp, date=today, check_in__isnull=False).exists():
            return
        if not is_working_day(emp, today):
            return  # worked time on off days is recorded as overtime by sync_attendance_rows
        if new_rule(today):
            shift = w.shift
        else:
            found = resolve_shift(emp, now)
            shift = found[0] if found else None
        if not cfg.dry_run:
            auto_check_in(emp, shift, now, today)
        record('check_in', f'shift {shift.shift_type}' if shift else 'no shift')
        return

    if open_att and cfg.auto_checkout and not active and st.last_active_at:
        info = AttendanceTeamsInfo.objects.filter(attendance=open_att).first()
        if not info or info.source != 'teams':
            return  # never auto-close manual attendance
        if new_rule(open_att.date):
            end = windows(emp, open_att.date, open_att.date, now)[open_att.date].end
        else:
            w = resolve_shift(emp, open_att.check_in) or resolve_shift(emp, st.last_active_at)
            end = w[2] if w else None
        if not end or now < end:
            return
        if availability not in OFFLINE_STATES or now - st.since < timedelta(minutes=cfg.offline_grace_minutes):
            return
        if not cfg.dry_run:
            auto_check_out(emp, open_att, st.last_active_at)
        record('check_out', f'last active {st.last_active_at.astimezone(TZ):%H:%M}')


def close_stale_sessions(company_id, now=None):
    """Close open sessions whose presence has not been confirmed recently (Graph outage, user gone)."""
    from employee.models import PresenceSession
    now = now or timezone.now()
    rows = list(PresenceSession.objects.filter(employee__company_id=company_id, end__isnull=True))
    la = _last_active_map({s.employee_id for s in rows})
    n = 0
    for s in rows:
        last = la.get(s.employee_id)
        if last and now - last <= STALE:
            continue
        s.end = max(s.start, min(last or s.start, now))
        s.save(update_fields=['end'])
        n += 1
    return n


def ensure_configs():
    from app.models import Company
    from employee.models import TeamsAttendanceConfig
    for c in Company.objects.filter(teams_attendance_config__isnull=True):
        TeamsAttendanceConfig.objects.get_or_create(
            company=c, defaults=dict(enabled=True, dry_run=False, auto_checkin=True, auto_checkout=True))


def _poll_company(cfg, now, logs):
    from app.models import Employee
    from employee.models import PresenceState
    emps = list(Employee.objects.filter(company=cfg.company).exclude(email__isnull=True).exclude(email='')
                .select_related('user', 'company', 'shift_assigned'))
    states = {s.employee_id: s for s in PresenceState.objects.filter(employee__in=emps)}
    missing = [e for e in emps if e.id not in states or not states[e.id].entra_id]
    if missing:
        ids = resolve_entra_ids([e.email for e in missing])
        for e in missing:
            if ids.get(e.email):
                st = states.get(e.id) or PresenceState(employee=e)
                st.entra_id = ids[e.email]
                st.save()
                states[e.id] = st
    by_id = {s.entra_id: e for e in emps for s in [states.get(e.id)] if s and s.entra_id}
    for gid, pres in (fetch_presences(by_id) if by_id else {}).items():
        emp = by_id.get(gid)
        if emp:
            try:
                _apply(emp, states[emp.id], pres, cfg, now, logs)
            except Exception as exc:
                logger.error('presence apply failed for %s: %s', emp.id, exc, exc_info=True)
    close_stale_sessions(cfg.company_id, now)
    if not cfg.dry_run:
        today = now.astimezone(TZ).date()
        # the last one is for shifts that start just after midnight: their window opens the evening before
        for d in (today - timedelta(days=1), today, (now.astimezone(TZ) + EARLY_BUFFER).date()):
            if d > today and not new_rule(d):
                continue
            try:
                sync_attendance_rows(cfg.company_id, d, now, cfg)
            except Exception as exc:
                logger.error('attendance sync failed for %s: %s', d, exc, exc_info=True)


def poll_once(now=None):
    from employee.models import TeamsAttendanceConfig
    now = now or timezone.now()
    logs = []
    try:
        ensure_configs()
    except Exception as exc:
        logger.error('ensure_configs failed: %s', exc)
    for cfg in TeamsAttendanceConfig.objects.filter(enabled=True).select_related('company'):
        try:
            _poll_company(cfg, now, logs)
        except Exception as exc:
            logger.error('presence poll failed for company %s: %s', cfg.company_id, exc, exc_info=True)
    return logs


def refresh_one(employee, max_age=10):
    """Fetch this employee's live Teams presence now (throttled) and apply it."""
    from employee.models import TeamsAttendanceConfig, PresenceState
    now = timezone.now()
    st = PresenceState.objects.filter(employee=employee).first()
    if st and st.last_polled_at and (now - st.last_polled_at).total_seconds() < max_age:
        return st
    try:
        if not st or not st.entra_id:
            gid = resolve_entra_ids([employee.email]).get(employee.email)
            if not gid:
                return st
            st = st or PresenceState(employee=employee)
            st.entra_id = gid
            st.save()
        got = fetch_presences([st.entra_id]).get(st.entra_id)
        if not got:
            return st
        cfg = TeamsAttendanceConfig.objects.filter(company_id=employee.company_id, enabled=True).first()
        if cfg:
            _apply(employee, st, got, cfg, now, [])
        else:
            st.availability, st.activity, st.last_polled_at = got['availability'], got['activity'], now
            st.out_of_office, st.ooo_message = got['ooo'], got['ooo_message']
            st.save()
    except Exception as exc:
        logger.warning('live presence refresh failed for %s: %s', employee.id, exc)
    return PresenceState.objects.filter(employee=employee).first()


def close_finished_shifts(now=None):
    """Close attendance that is still open after its shift window has ended, at the last active time."""
    from app.models import Attendance
    from employee.models import TeamsAttendanceConfig, PresenceState
    now = (now or timezone.now()).astimezone(TZ)
    closed = []
    for cfg in TeamsAttendanceConfig.objects.filter(enabled=True, dry_run=False):
        if cfg.auto_checkout:
            atts = Attendance.objects.filter(
                employee__company_id=cfg.company_id, check_in__isnull=False, check_out__isnull=True
            ).select_related('employee', 'employee__company', 'employee__shift_assigned')
            for att in atts:
                emp = att.employee
                since = teams_since(emp)
                if not since or att.check_in.astimezone(TZ).date() < since:
                    continue  # leave pre-Teams (manual) history untouched
                boundary = day_window(emp, att.date, now)[1]
                if now < boundary:
                    continue
                st = PresenceState.objects.filter(employee=emp).first()
                at = boundary
                if (st and st.last_active_at and att.check_in <= st.last_active_at < boundary
                        and (st.availability not in ACTIVE_STATES or boundary - st.last_active_at > STALE)):
                    at = st.last_active_at
                auto_check_out(emp, att, at)
                closed.append(att.id)
        try:
            sync_attendance_rows(cfg.company_id, now.date() - timedelta(days=1), now, cfg)
        except Exception as exc:
            logger.error('attendance sync failed for company %s: %s', cfg.company_id, exc, exc_info=True)
    return closed


# ------------------------------------------------- teams-driven reports ----

def teams_managed(employee):
    from employee.models import TeamsAttendanceConfig
    return TeamsAttendanceConfig.objects.filter(company_id=employee.company_id, enabled=True, dry_run=False).exists()


def teams_since(employee):
    """Local date of the first recorded presence session (None when no Teams data yet)."""
    from employee.models import PresenceSession
    s = PresenceSession.objects.filter(employee=employee).order_by('start').values_list('start', flat=True).first()
    return s.astimezone(TZ).date() if s else None


def _summarize(rows, breaks, ws, we, now):
    """rows: [(start, end, open_and_live)] -> {'first','last','live','worked'} for window [ws, we), or None."""
    segs = _union((max(a, ws), min(b, we)) for a, b, _ in rows if min(b, we) > max(a, ws))
    if not segs:
        return None
    brk = _union((max(a, ws), min(b, we)) for a, b in breaks if min(b, we) > max(a, ws))
    worked = sum((b - a for a, b in segs), timedelta()) - _overlap(segs, brk)
    live = ws <= now < we and any(o and a < we for a, b, o in rows)
    return {'first': segs[0][0], 'last': segs[-1][1], 'live': live, 'worked': max(worked, timedelta())}


def _session_rows(sessions, last_active, now):
    out = []
    for s in sessions:
        if s.end is not None:
            out.append((s.start, s.end, False))
        else:
            b = _cap(last_active, s.start, now)
            out.append((s.start, b, bool(last_active and last_active + LIVE_SLACK >= now)))
    return out


def day_summary(employee, d, now=None):
    """Teams-based punch/working summary for one local date."""
    from employee.models import PresenceSession
    now = now or timezone.now()
    ov = get_override(employee, d)
    if ov:
        return _override_summary(ov)
    w = windows(employee, d, d, now)[d]
    ws, we = w.ws, w.we
    sess = PresenceSession.objects.filter(employee=employee, start__lt=we).exclude(end__lt=ws)
    rows = _session_rows(sess, _last_active_map([employee.id]).get(employee.id), now)
    t = _summarize(rows, _break_intervals([employee.id], ws, we, now)[employee.id], ws, we, now)
    return {**(t or {'first': None, 'last': None, 'live': False, 'worked': timedelta()}), 'shift': w.shift and w.shift.at(d)}


def _override_summary(ov):
    present = ov.status == 'Present'
    return {
        'first': ov.check_in if present else None,
        'last': ov.check_out if present else None,
        'live': False,
        'worked': timedelta(seconds=ov.worked_seconds) if present else timedelta(),
        'edited': True,
        'override_status': ov.status,
    }


def get_override(employee, d):
    from employee.models import WorkingHoursOverride
    return WorkingHoursOverride.objects.filter(employee=employee, date=d).first()


def teams_worked_seconds(att, now=None):
    """Session-based worked seconds for a Teams-sourced attendance row, else None."""
    info = getattr(att, 'teams_info', None)
    if not info or info.source != 'teams' or not att.check_in:
        return None
    return worked_time(att.employee, att, now).total_seconds()


def refresh_live_totals(att, now=None):
    """Keep stored duration/overtime of an open Teams attendance current so reports see live hours."""
    from app.models import Attendance
    info = getattr(att, 'teams_info', None)
    if not info or info.source != 'teams' or att.check_out:
        return
    from employee.models import WorkingHoursOverride
    if WorkingHoursOverride.objects.filter(employee=att.employee, date=att.date).exists():
        return
    worked = worked_time(att.employee, att, now)
    sh = info.shift or att.employee.shift_assigned
    sh = sh.at(att.date) if sh else None
    std = timedelta(hours=sh.full_day_hours()) if sh else timedelta(hours=8)
    Attendance.objects.filter(pk=att.pk).update(total_work_duration=worked, overtime_duration=max(worked - std, timedelta()))


def bulk_day_summaries(employee_ids, from_date, to_date, now=None):
    """{(employee_id, date): {'first','last','live','worked'}} from Teams sessions inside each day's window."""
    from app.models import Employee
    from employee.models import PresenceSession, WorkingHoursOverride
    now = now or timezone.now()
    ids = list(employee_ids)
    r0, r1 = _span(from_date, to_date) if new_rule(to_date) else (day_bounds(from_date)[0], day_bounds(to_date)[1])
    emps = list(Employee.objects.filter(id__in=ids).select_related('shift_assigned'))
    shifts, saved = _bulk_candidate_shifts(emps), _saved_shifts(ids, from_date, to_date)
    la = _last_active_map(ids)
    sess = defaultdict(list)
    for s in PresenceSession.objects.filter(employee_id__in=ids, start__lt=r1).exclude(end__lt=r0):
        sess[s.employee_id].append(s)
    brk = _break_intervals(ids, r0, r1, now)
    out = {}
    for e in emps:
        if e.id not in sess:
            continue
        rows = _session_rows(sess[e.id], la.get(e.id), now)
        wins = _build_windows(e, from_date, to_date, shifts[e.id], saved, rows, now)
        d = from_date
        while d <= to_date:
            w = wins[d]
            t = _summarize(rows, brk.get(e.id, []), w.ws, w.we, now)
            if t:
                out[(e.id, d)] = {**t, 'shift': w.shift and w.shift.at(d), 'policy': w.shift}
            d += timedelta(days=1)

    for ov in WorkingHoursOverride.objects.filter(employee_id__in=ids, date__range=(from_date, to_date)):
        key = (ov.employee_id, ov.date)
        if ov.status == 'Present':
            out[key] = _override_summary(ov)
        else:
            out.pop(key, None)
    return out


OFF_DAY_REMARKS = {
    'holiday': 'Worked on holiday (Teams) - counted as overtime',
    'weekly_off': 'Worked on weekly off (Teams) - counted as overtime',
    'leave': 'Worked on leave day (Teams) - counted as overtime',
}


def sync_attendance_rows(company_id, d, now=None, cfg=None, employee_ids=None):
    """Make the stored Attendance row for date `d` mirror Teams presence so payroll/reports read Teams-based data.

    Working days: present, overtime beyond the shift. Holidays, weekly offs and full-day leave: not present,
    every worked minute is overtime (leave rows are linked to the leave)."""
    from app.models import Attendance, Employee
    from employee.models import AttendanceTeamsInfo, TeamsAttendanceConfig, WorkingHoursOverride
    now = now or timezone.now()
    cfg = cfg or TeamsAttendanceConfig.objects.filter(company_id=company_id).first()
    if not cfg or not cfg.enabled or cfg.dry_run or not cfg.auto_checkin:
        return 0
    qs = (Employee.objects.filter(company_id=company_id, is_active=True)
          .exclude(user__role__in=['admin', 'master']).select_related('shift_assigned'))
    if employee_ids is not None:
        qs = qs.filter(id__in=list(employee_ids))
    emps = {e.id: e for e in qs}
    if not emps:
        return 0
    edited = set(WorkingHoursOverride.objects.filter(employee_id__in=emps, date=d).values_list('employee_id', flat=True))
    todo = {eid: t for (eid, _), t in bulk_day_summaries(list(emps), d, d, now).items() if eid not in edited and t['first']}
    kinds = bulk_day_kinds([emps[i] for i in todo], d)
    n = 0
    for eid, t in todo.items():
        emp = emps[eid]
        kind, lv, _ = kinds[eid]
        policy = t['policy'] if new_rule(d) else emp.shift_assigned
        sh = policy.at(d) if policy else None
        worked = t['worked']
        if kind in NON_WORKING_KINDS:
            present, ot = False, worked
        else:
            present = True  # no shift: 8h full day, the same default payroll uses
            ot = max(worked - timedelta(hours=sh.full_day_hours() if sh else 8.0), timedelta())
        att = (Attendance.objects.filter(employee=emp, date=d, check_in__isnull=False).order_by('id').first()
               or Attendance.objects.filter(employee=emp, date=d).order_by('id').first())
        info = AttendanceTeamsInfo.objects.filter(attendance=att).first() if att else None
        if att and att.leave_id and kind != 'leave' and not (info and info.source == 'teams'):
            continue  # linked to leave by someone else
        out = None if t['live'] else t['last']
        if not cfg.auto_checkout:
            out = att.check_out if att else None
        values = {'check_in': t['first'], 'check_out': out, 'total_work_duration': worked, 'overtime_duration': ot,
                  'is_present': present, 'leave_id': lv.id if kind == 'leave' else None}
        remark = OFF_DAY_REMARKS.get(kind)
        if att:
            changed = {k: v for k, v in values.items() if getattr(att, k) != v}
            if remark and remark not in (att.remarks or ''):
                changed['remarks'] = f'{att.remarks} | {remark}' if att.remarks else remark
            if changed:
                Attendance.objects.filter(pk=att.pk).update(updated_at=now, **changed)
        else:
            att = Attendance.objects.create(employee=emp, company_id=company_id, date=d, remarks=remark, **values)
        if not info or info.source != 'teams' or info.shift_id != (policy.id if policy else None):
            AttendanceTeamsInfo.objects.update_or_create(attendance=att, defaults={'shift': policy, 'source': 'teams'})
        n += 1
    return n


def set_manual_status(employee, status):
    """Manual online/away/offline writes are ignored when Teams presence drives status."""
    if teams_managed(employee):
        return
    employee.status = status
    employee.save(update_fields=['status'])


def display_status(stored, availability):
    """online/busy/dnd/away/offline from live Teams presence, falling back to the stored value when there is none."""
    if availability and availability not in UNKNOWN_STATES:
        return STATUS_MAP.get(availability, 'offline')
    return stored


def teams_availability_map(employee_ids):
    from employee.models import PresenceState
    return dict(PresenceState.objects.filter(employee_id__in=list(employee_ids)).values_list('employee_id', 'availability'))


def teams_presence_map(employee_ids):
    """{employee_id: {'teams_label', 'teams_key', 'teams_activity', 'out_of_office', 'ooo_message'}}."""
    from employee.models import PresenceState
    out = {}
    for av, act, ooo, msg, eid in PresenceState.objects.filter(employee_id__in=list(employee_ids)).values_list(
            'availability', 'activity', 'out_of_office', 'ooo_message', 'employee_id'):
        label = teams_label(av, act, ooo)
        out[eid] = {'teams_label': label, 'teams_key': teams_key(label), 'teams_activity': act or None,
                    'out_of_office': bool(ooo), 'ooo_message': msg or ''}
    return out


def presence_fields(presence_map, employee_id):
    return presence_map.get(employee_id) or {'teams_label': None, 'teams_key': None, 'teams_activity': None,
                                             'out_of_office': False, 'ooo_message': ''}
