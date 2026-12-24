"""Teams presence attendance tests: python manage.py test employee --settings=innovyx_hrms.settings_test"""
from datetime import date, datetime, time, timedelta
from unittest import mock

from django.test import TestCase

from app.models import (Attendance, BreakLog, CalendarEvent, Company, Department, DepartmentWiseWorkingDays,
                        EmpLeave, Employee, Leave, ShiftPolicy)
from app.utils import compute_attendance_metrics
from employee import presence_engine as pe
from employee.models import (AttendanceTeamsInfo, PresenceActionLog, PresenceSession, PresenceState,
                             TeamsAttendanceConfig, WorkingHoursOverride)

TZ = pe.TZ
WED = date(2026, 12, 16)
THU = date(2026, 12, 17)
FRI = date(2026, 12, 18)
SAT = date(2026, 12, 19)


def at(d, h, m=0, s=0):
    return TZ.localize(datetime.combine(d, time(h, m, s)))


def H(x):
    return timedelta(hours=x)


def M(x):
    return timedelta(minutes=x)


def P(av, act=None, ooo=False, msg=''):
    return {'availability': av, 'activity': av if act is None else act, 'ooo': ooo, 'ooo_message': msg}


class Base(TestCase):
    def setUp(self):
        self.company = Company.objects.create(name='C', address='a', email='c@x.com', phone_number='1')
        self.shift = ShiftPolicy.objects.create(company=self.company, shift_type='General', checkin=time(9),
                                                checkout=time(18), full_day=H(8), half_day=H(4))
        self.emp = Employee.objects.create(company=self.company, email='e@x.com', first_name='E', employee_id='E1',
                                           shift_assigned=self.shift)
        self.cfg = TeamsAttendanceConfig.objects.create(company=self.company, enabled=True, dry_run=False,
                                                        auto_checkin=True, auto_checkout=True)
        self.st = PresenceState.objects.create(employee=self.emp, entra_id='g1')
        self.logs = []

    def apply(self, t, pres):
        self.st.refresh_from_db()
        self.emp.refresh_from_db()
        self.cfg.refresh_from_db()
        pe._apply(self.emp, self.st, pres, self.cfg, t, self.logs)

    def poll(self, start, end, pres, step=M(1)):
        t = start
        while t <= end:
            self.apply(t, pres)
            t += step

    def session(self, a, b=None):
        return PresenceSession.objects.create(employee=self.emp, start=a, end=b)

    def att(self, d):
        return Attendance.objects.filter(employee=self.emp, date=d).order_by('id').first()

    def near(self, a, b, tol=M(2)):
        self.assertLessEqual(abs(a - b), tol, f'{a} != {b}')


class LabelTests(TestCase):
    def test_every_availability_has_a_label(self):
        for av in ['Available', 'AvailableIdle', 'Away', 'BeRightBack', 'Busy', 'BusyIdle', 'DoNotDisturb',
                   'Offline', 'PresenceUnknown']:
            self.assertTrue(pe.teams_label(av, av))

    def test_specific_labels(self):
        cases = [
            (('Busy', 'InAMeeting'), 'In a meeting'), (('Busy', 'InACall'), 'In a call'),
            (('Busy', 'InAConferenceCall'), 'In a conference call'), (('DoNotDisturb', 'Presenting'), 'Presenting'),
            (('DoNotDisturb', 'Focusing'), 'Focusing'), (('Busy', 'Busy'), 'Busy'),
            (('DoNotDisturb', 'DoNotDisturb'), 'Do not disturb'), (('BeRightBack', 'BeRightBack'), 'Be right back'),
            (('AvailableIdle', 'Inactive'), 'Available (idle)'), (('BusyIdle', 'Inactive'), 'Busy (idle)'),
            (('Offline', 'OffWork'), 'Off work'), (('Available', 'OutOfOffice'), 'Out of office'),
            (('Offline', 'Offline'), 'Offline'), (('PresenceUnknown', 'PresenceUnknown'), 'Unknown'),
        ]
        for (av, act), label in cases:
            self.assertEqual(pe.teams_label(av, act), label, (av, act))
        self.assertEqual(pe.teams_label('Away', 'Away', ooo=True), 'Out of office')
        self.assertEqual(pe.teams_label('Available', 'Available', ooo=True), 'Available')
        self.assertIsNone(pe.teams_label('', ''))
        self.assertEqual(pe.teams_key('In a meeting'), 'in_a_meeting')

    def test_display_status(self):
        self.assertEqual(pe.display_status('offline', 'Busy'), 'busy')
        self.assertEqual(pe.display_status('offline', 'BusyIdle'), 'busy')
        self.assertEqual(pe.display_status('offline', 'DoNotDisturb'), 'dnd')
        self.assertEqual(pe.display_status('offline', 'Available'), 'online')
        self.assertEqual(pe.display_status('offline', 'BeRightBack'), 'away')
        self.assertEqual(pe.display_status('online', 'Offline'), 'offline')
        self.assertEqual(pe.display_status('away', 'PresenceUnknown'), 'away')
        self.assertEqual(pe.display_status('away', None), 'away')

    def test_parse_presence_out_of_office(self):
        p = pe.parse_presence({'availability': 'Away', 'activity': 'OutOfOffice',
                               'outOfOfficeSettings': {'isOutOfOffice': True, 'message': '<p>Back&nbsp;at  <b>3pm</b></p>'}})
        self.assertTrue(p['ooo'])
        self.assertEqual(p['ooo_message'], 'Back at 3pm')
        p = pe.parse_presence({'availability': 'Away', 'activity': 'Away',
                               'outOfOfficeSettings': {'isOutOfOffice': True, 'message': None},
                               'statusMessage': {'message': {'content': 'At the dentist', 'contentType': 'text'}}})
        self.assertEqual(p['ooo_message'], 'At the dentist')
        p = pe.parse_presence({'availability': 'Available', 'activity': 'Available',
                               'outOfOfficeSettings': {'isOutOfOffice': False, 'message': 'old'}, 'statusMessage': None})
        self.assertFalse(p['ooo'])
        self.assertEqual(p['ooo_message'], '')

    def test_fetch_failure_returns_nothing(self):
        with mock.patch('employee.presence_engine._headers', return_value={}), \
                mock.patch('requests.post', side_effect=ConnectionError('down')):
            self.assertEqual(pe.fetch_presences(['a']), {})


class SessionTests(Base):
    def test_normal_day(self):
        self.poll(at(WED, 9), at(WED, 12), P('Available'))
        self.poll(at(WED, 12, 1), at(WED, 13), P('Away'))
        self.poll(at(WED, 13, 1), at(WED, 18), P('Available'))
        self.poll(at(WED, 18, 1), at(WED, 18, 30), P('Offline'))
        t = pe.day_summary(self.emp, WED, at(WED, 19))
        self.near(t['worked'], H(8), M(3))
        self.assertEqual(t['first'], at(WED, 9))
        self.assertFalse(t['live'])

    def test_busy_dnd_meeting_presenting_count(self):
        self.poll(at(WED, 9), at(WED, 10), P('Busy', 'InAMeeting'))
        self.poll(at(WED, 10, 1), at(WED, 11), P('DoNotDisturb', 'Presenting'))
        self.apply(at(WED, 11, 1), P('Away'))
        self.near(pe.day_summary(self.emp, WED, at(WED, 12))['worked'], H(2))

    def test_idle_away_brb_offline_do_not_count(self):
        for av in ['AvailableIdle', 'BusyIdle', 'Away', 'BeRightBack', 'Offline']:
            self.poll(at(WED, 9), at(WED, 9, 30), P(av))
        self.assertIsNone(pe.day_summary(self.emp, WED, at(WED, 12))['first'])

    def test_unknown_stops_counting(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        self.poll(at(WED, 10, 1), at(WED, 12), P('PresenceUnknown'))
        self.assertFalse(PresenceSession.objects.filter(end__isnull=True).exists())
        self.near(pe.day_summary(self.emp, WED, at(WED, 12))['worked'], H(1))

    def test_missing_polls_are_capped_and_closed(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        t = pe.day_summary(self.emp, WED, at(WED, 12))
        self.assertLessEqual(t['worked'], H(1) + pe.LIVE_SLACK)
        self.assertFalse(t['live'])
        pe.close_stale_sessions(self.company.id, at(WED, 10, 10))
        self.assertEqual(PresenceSession.objects.get().end, at(WED, 10))

    def test_outage_gap_not_counted(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        self.poll(at(WED, 11), at(WED, 12), P('Available'))
        self.near(pe.day_summary(self.emp, WED, at(WED, 12, 30))['worked'], H(2), M(3))

    def test_live_while_active(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        t = pe.day_summary(self.emp, WED, at(WED, 10, 0, 30))
        self.assertTrue(t['live'])

    def test_window_starts_two_hours_before_shift(self):
        self.session(at(WED, 5), at(WED, 8))
        t = pe.day_summary(self.emp, WED, at(WED, 12))
        self.assertEqual(t['first'], at(WED, 7))
        self.assertEqual(t['worked'], H(1))

    def test_day_ends_at_midnight(self):
        self.session(at(WED, 22), at(THU, 1))
        t = pe.day_summary(self.emp, WED, at(THU, 12))
        self.assertEqual(t['worked'], H(2))
        self.assertEqual(t['last'], at(THU, 0))
        self.assertIsNone(pe.day_summary(self.emp, THU, at(THU, 12))['first'])

    def test_night_shift_counts_until_midnight(self):
        self.shift.checkin, self.shift.checkout = time(22), time(6)
        self.shift.save()
        self.emp.refresh_from_db()
        self.session(at(WED, 21), at(THU, 3))
        self.assertEqual(pe.day_summary(self.emp, WED, at(THU, 12))['worked'], H(3))
        self.assertIsNone(pe.day_summary(self.emp, THU, at(THU, 12))['first'])

    def test_overlapping_breaks_counted_once(self):
        self.session(at(WED, 9), at(WED, 17))
        BreakLog.objects.create(employee=self.emp, start=at(WED, 12), end=at(WED, 13))
        BreakLog.objects.create(employee=self.emp, start=at(WED, 12, 30), end=at(WED, 13, 30))
        self.assertEqual(pe.day_summary(self.emp, WED, at(WED, 18))['worked'], H(6.5))
        self.assertEqual(pe.bulk_day_summaries([self.emp.id], WED, WED, at(WED, 18))[(self.emp.id, WED)]['worked'], H(6.5))
        self.assertEqual(pe.worked_range(self.emp, at(WED, 0), at(THU, 0), at(WED, 18)), H(6.5))

    def test_bulk_matches_single(self):
        self.session(at(WED, 6), at(WED, 12))
        self.session(at(WED, 23), at(THU, 10))
        b = pe.bulk_day_summaries([self.emp.id], WED, THU, at(THU, 12))
        for d in (WED, THU):
            s = pe.day_summary(self.emp, d, at(THU, 12))
            self.assertEqual(b[(self.emp.id, d)]['worked'], s['worked'])
            self.assertEqual(b[(self.emp.id, d)]['first'], s['first'])

    def test_out_of_office(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available', 'Available', True, 'Travelling'))
        m = pe.teams_presence_map([self.emp.id])[self.emp.id]
        self.assertTrue(m['out_of_office'])
        self.assertEqual(m['ooo_message'], 'Travelling')
        self.assertEqual(m['teams_label'], 'Available')
        self.poll(at(WED, 10, 1), at(WED, 11), P('Away', 'OutOfOffice', True, 'Travelling'))
        self.assertEqual(pe.teams_presence_map([self.emp.id])[self.emp.id]['teams_label'], 'Out of office')
        self.near(pe.day_summary(self.emp, WED, at(WED, 12))['worked'], H(1))
        self.assertIsNone(self.att(WED).leave_id)
        self.apply(at(WED, 11, 5), P('Available'))
        self.assertFalse(pe.teams_presence_map([self.emp.id])[self.emp.id]['out_of_office'])

    def test_employee_status_follows_teams(self):
        for av, st in [('Busy', 'busy'), ('DoNotDisturb', 'dnd'), ('Available', 'online'), ('Away', 'away'),
                       ('Offline', 'offline')]:
            self.apply(at(WED, 9), P(av))
            self.emp.refresh_from_db()
            self.assertEqual(self.emp.status, st)
        self.apply(at(WED, 9, 1), P('PresenceUnknown'))
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.status, 'offline')


class AutoCheckTests(Base):
    def test_checkin_not_delayed_by_status_change(self):
        self.apply(at(WED, 9), P('Available'))
        self.apply(at(WED, 9, 0, 30), P('Busy', 'InAMeeting'))
        self.apply(at(WED, 9, 1), P('Busy', 'InAMeeting'))
        a = self.att(WED)
        self.assertIsNotNone(a)
        self.assertEqual(a.check_in, at(WED, 9, 1))
        self.assertEqual(AttendanceTeamsInfo.objects.get(attendance=a).source, 'teams')

    def test_no_checkin_before_window(self):
        self.poll(at(WED, 6), at(WED, 6, 50), P('Available'))
        self.assertIsNone(self.att(WED))

    def test_checkin_late_in_day(self):
        self.poll(at(WED, 17), at(WED, 17, 5), P('Available'))
        self.assertIsNotNone(self.att(WED))

    def test_no_auto_checkin_on_holiday(self):
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        self.poll(at(THU, 9), at(THU, 11), P('Available'))
        self.assertFalse(PresenceActionLog.objects.filter(action='check_in').exists())
        self.assertIsNone(self.att(THU))

    def test_auto_checkout_after_shift_and_grace(self):
        self.poll(at(WED, 9), at(WED, 18), P('Available'), step=M(5))
        self.poll(at(WED, 18, 1), at(WED, 18, 30), P('Offline'))
        a = self.att(WED)
        self.assertEqual(a.check_out, at(WED, 18))

    def test_no_auto_checkout_before_grace(self):
        self.poll(at(WED, 9), at(WED, 18), P('Available'), step=M(5))
        self.poll(at(WED, 18, 1), at(WED, 18, 15), P('Offline'))
        self.assertIsNone(self.att(WED).check_out)

    def test_grace_not_reset_by_activity_change(self):
        self.poll(at(WED, 9), at(WED, 18), P('Available'), step=M(5))
        self.poll(at(WED, 18, 1), at(WED, 18, 15), P('Offline', 'Offline'))
        self.poll(at(WED, 18, 16), at(WED, 18, 22), P('Offline', 'OffWork'))
        self.assertIsNotNone(self.att(WED).check_out)

    def test_away_does_not_auto_checkout(self):
        self.poll(at(WED, 9), at(WED, 18), P('Available'), step=M(5))
        self.poll(at(WED, 18, 1), at(WED, 19), P('Away'))
        self.assertIsNone(self.att(WED).check_out)

    def test_manual_row_not_auto_checked_out(self):
        Attendance.objects.create(employee=self.emp, company=self.company, date=WED, check_in=at(WED, 9))
        self.apply(at(WED, 9), P('Available'))
        self.poll(at(WED, 18, 1), at(WED, 19), P('Offline'))
        self.assertIsNone(self.att(WED).check_out)

    def test_dry_run_changes_no_attendance(self):
        self.cfg.dry_run = True
        self.cfg.save()
        self.poll(at(WED, 9), at(WED, 9, 5), P('Available'))
        self.assertIsNone(self.att(WED))
        self.assertTrue(PresenceActionLog.objects.filter(action='check_in', dry_run=True).exists())
        self.assertEqual(pe.sync_attendance_rows(self.company.id, WED, at(WED, 10)), 0)


class SyncTests(Base):
    def sync(self, d, now):
        return pe.sync_attendance_rows(self.company.id, d, now)

    def test_working_day(self):
        self.session(at(WED, 9), at(WED, 18, 30))
        self.sync(WED, at(WED, 20))
        a = self.att(WED)
        self.assertTrue(a.is_present)
        self.assertEqual(a.total_work_duration, H(9.5))
        self.assertEqual(a.overtime_duration, H(1.5))
        self.assertEqual(a.check_out, at(WED, 18, 30))
        self.assertEqual(a.teams_info.source, 'teams')
        m = compute_attendance_metrics(self.emp, WED, WED)
        self.assertEqual((m['present_days'], m['absent_days'], m['overtime_hours']), (1, 0, 1.5))

    def test_no_shift_uses_eight_hour_day(self):
        self.emp.shift_assigned = None
        self.emp.save()
        self.session(at(WED, 9), at(WED, 19))
        self.sync(WED, at(WED, 20))
        self.assertEqual(self.att(WED).overtime_duration, H(2))

    def test_open_session_today_is_live(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        self.sync(WED, at(WED, 10, 0, 30))
        self.assertIsNone(self.att(WED).check_out)

    def test_holiday_is_overtime_not_present(self):
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        self.session(at(THU, 10), at(THU, 14))
        self.sync(THU, at(THU, 20))
        a = self.att(THU)
        self.assertFalse(a.is_present)
        self.assertEqual(a.overtime_duration, H(4))
        self.assertIn('holiday', a.remarks)
        m = compute_attendance_metrics(self.emp, THU, THU)
        self.assertEqual((m['present_days'], m['absent_days'], m['overtime_hours']), (0, 0, 4.0))

    def test_weekly_off_is_overtime(self):
        self.session(at(SAT, 10), at(SAT, 13))
        self.sync(SAT, at(SAT, 20))
        a = self.att(SAT)
        self.assertFalse(a.is_present)
        self.assertEqual(a.overtime_duration, H(3))
        self.assertEqual(compute_attendance_metrics(self.emp, SAT, SAT)['overtime_hours'], 3.0)

    def test_department_weekend_any_case(self):
        dept = Department.objects.create(company=self.company, department_name='D')
        DepartmentWiseWorkingDays.objects.create(company=self.company, department=dept, working_days_count=6,
                                                 weekend_days=['friday'])
        self.emp.department = dept
        self.emp.save()
        self.assertEqual(pe.day_type(self.emp, FRI)['type'], 'weekly_off')
        self.assertEqual(pe.day_type(self.emp, SAT)['type'], 'working')

    def test_full_day_leave_is_linked_and_overtime(self):
        lt = Leave.objects.create(company=self.company, leave_name='Casual', is_paid=True)
        lv = EmpLeave.objects.create(company=self.company, employee=self.emp, from_date=FRI, to_date=FRI,
                                     status='Approved', leave_type=lt)
        self.session(at(FRI, 10), at(FRI, 12))
        self.sync(FRI, at(FRI, 20))
        a = self.att(FRI)
        self.assertEqual(a.leave_id, lv.id)
        self.assertFalse(a.is_present)
        self.assertEqual(a.overtime_duration, H(2))
        m = compute_attendance_metrics(self.emp, FRI, FRI)
        self.assertEqual((m['present_days'], m['absent_days'], m['paid_leaves'], m['overtime_hours']), (0, 0, 1, 2.0))
        lv.status = 'Rejected'
        lv.save()
        self.sync(FRI, at(FRI, 21))
        a.refresh_from_db()
        self.assertIsNone(a.leave_id)
        self.assertTrue(a.is_present)
        self.assertEqual(a.overtime_duration, timedelta())

    def test_half_day_leave_counts_as_work(self):
        EmpLeave.objects.create(company=self.company, employee=self.emp, from_date=FRI, to_date=FRI,
                                status='Approved', leave_duration='half_day')
        self.session(at(FRI, 9), at(FRI, 13))
        self.sync(FRI, at(FRI, 20))
        a = self.att(FRI)
        self.assertTrue(a.is_present)
        self.assertIsNone(a.leave_id)

    def test_external_leave_link_left_alone(self):
        lv = EmpLeave.objects.create(company=self.company, employee=self.emp, from_date=WED, to_date=WED, status='Rejected')
        Attendance.objects.create(employee=self.emp, company=self.company, date=WED, leave=lv, is_present=False)
        self.session(at(WED, 9), at(WED, 17))
        self.sync(WED, at(WED, 20))
        self.assertIsNone(self.att(WED).check_in)

    def test_auto_checkin_off_writes_nothing(self):
        self.cfg.auto_checkin = False
        self.cfg.save()
        self.session(at(WED, 9), at(WED, 17))
        self.assertEqual(self.sync(WED, at(WED, 20)), 0)
        self.assertIsNone(self.att(WED))

    def test_auto_checkout_off_keeps_existing_checkout(self):
        self.cfg.auto_checkout = False
        self.cfg.save()
        Attendance.objects.create(employee=self.emp, company=self.company, date=WED, check_in=at(WED, 9), check_out=at(WED, 17))
        self.session(at(WED, 9), at(WED, 18))
        self.sync(WED, at(WED, 20))
        a = self.att(WED)
        self.assertEqual(a.check_out, at(WED, 17))
        self.assertEqual(a.total_work_duration, H(9))

    def test_yesterday_closed_at_midnight_when_still_active(self):
        self.session(at(WED, 9))
        PresenceState.objects.filter(pk=self.st.pk).update(last_active_at=at(THU, 0, 4), last_polled_at=at(THU, 0, 4))
        self.sync(WED, at(THU, 0, 5))
        a = self.att(WED)
        self.assertEqual(a.check_out, at(THU, 0))
        self.assertEqual(a.total_work_duration, H(15))

    def test_unchanged_row_not_rewritten(self):
        self.session(at(WED, 9), at(WED, 17))
        self.sync(WED, at(WED, 20))
        first = self.att(WED).updated_at
        self.sync(WED, at(WED, 21))
        self.assertEqual(self.att(WED).updated_at, first)

    def test_admin_override_wins(self):
        self.session(at(WED, 9), at(WED, 17))
        WorkingHoursOverride.objects.create(employee=self.emp, date=WED, status='Absent')
        self.sync(WED, at(WED, 20))
        self.assertIsNone(self.att(WED))

    def test_previous_bad_row_is_fixed(self):
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        Attendance.objects.create(employee=self.emp, company=self.company, date=THU, check_in=at(THU, 10), is_present=True)
        self.session(at(THU, 10), at(THU, 12))
        self.sync(THU, at(THU, 20))
        a = self.att(THU)
        self.assertFalse(a.is_present)
        self.assertEqual(a.check_out, at(THU, 12))
        self.assertEqual(Attendance.objects.filter(employee=self.emp, date=THU).count(), 1)


class MidnightTests(Base):
    def test_away_overnight_checks_out_at_last_active(self):
        self.poll(at(WED, 9), at(WED, 18), P('Available'), step=M(5))
        self.poll(at(WED, 18, 1), at(WED, 23, 59), P('Away'), step=M(4))
        pe.close_finished_shifts(at(THU, 0))
        a = self.att(WED)
        self.near(a.check_out, at(WED, 18))
        self.near(a.total_work_duration, H(9))

    def test_active_at_midnight_checks_out_at_midnight(self):
        self.poll(at(WED, 9), at(WED, 23), P('Available'), step=M(4))
        self.poll(at(WED, 23, 1), at(WED, 23, 59), P('Available'))
        pe.close_finished_shifts(at(THU, 0))
        self.assertEqual(self.att(WED).check_out, at(THU, 0))

    def test_sync_runs_even_when_auto_checkout_off(self):
        self.cfg.auto_checkout = False
        self.cfg.save()
        self.session(at(WED, 9), at(WED, 17))
        pe.close_finished_shifts(at(THU, 0))
        self.assertIsNotNone(self.att(WED))


class PollTests(Base):
    def test_graph_failure_closes_sessions(self):
        self.poll(at(WED, 9), at(WED, 10), P('Available'))
        with mock.patch.object(pe, 'fetch_presences', return_value={}), \
                mock.patch.object(pe, 'resolve_entra_ids', return_value={}):
            pe.poll_once(at(WED, 10, 30))
        self.assertEqual(PresenceSession.objects.get().end, at(WED, 10))
        self.near(self.att(WED).total_work_duration, H(1))

    def test_poll_once_applies_and_syncs_yesterday(self):
        self.session(at(WED, 9), at(WED, 17))
        with mock.patch.object(pe, 'fetch_presences', return_value={'g1': P('Offline')}), \
                mock.patch.object(pe, 'resolve_entra_ids', return_value={}):
            pe.poll_once(at(THU, 9))
        self.assertEqual(self.att(WED).total_work_duration, H(8))
        self.st.refresh_from_db()
        self.assertEqual(self.st.availability, 'Offline')

    def test_one_company_failing_does_not_stop_others(self):
        c2 = Company.objects.create(name='C2', address='a', email='c2@x.com', phone_number='2')
        TeamsAttendanceConfig.objects.create(company=c2, enabled=True, dry_run=False, auto_checkin=True, auto_checkout=True)
        calls = []
        real = pe._poll_company

        def fake(cfg, now, logs):
            calls.append(cfg.company_id)
            if cfg.company_id == self.company.id:
                raise RuntimeError('boom')
            return real(cfg, now, logs)
        with mock.patch.object(pe, '_poll_company', side_effect=fake), \
                mock.patch.object(pe, 'fetch_presences', return_value={}):
            pe.poll_once(at(WED, 10))
        self.assertEqual(sorted(calls), sorted([self.company.id, c2.id]))

    def test_recompute_command(self):
        from django.core.management import call_command
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        self.session(at(WED, 9), at(WED, 17))
        self.session(at(THU, 9), at(THU, 11))
        call_command('recompute_teams_attendance', '--from', str(WED), '--to', str(THU), verbosity=0)
        self.assertTrue(self.att(WED).is_present)
        self.assertFalse(self.att(THU).is_present)
        self.assertEqual(self.att(THU).overtime_duration, H(2))


class ApiTests(Base):
    """End-to-end through the report endpoints."""

    def setUp(self):
        super().setUp()
        from rest_framework.test import APIClient
        from app.models import UserRegister
        self.admin = UserRegister.objects.create_user(username='adm', email='adm@x.com', password='x', role='admin',
                                                      company=self.company)
        self.user = UserRegister.objects.create_user(username='e', email='e@x.com', password='x', role='employee',
                                                     company=self.company)
        self.emp.user = self.user
        self.emp.save()
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        self.session(at(WED, 9), at(WED, 18))
        self.session(at(THU, 10), at(THU, 12))
        self.session(at(SAT, 10), at(SAT, 13))
        for d in (WED, THU, SAT):
            pe.sync_attendance_rows(self.company.id, d, at(SAT, 23))
        self.client = APIClient()

    def as_(self, u):
        self.client.force_authenticate(u)

    def test_daily_report(self):
        self.as_(self.admin)
        r = self.client.get('/app/attendance/', {'from_date': str(WED), 'to_date': str(SAT), 'page_size': 100})
        self.assertEqual(r.status_code, 200, r.content[:300])
        rows = {x['date']: x for x in (r.data['results'] if 'results' in r.data else r.data)}
        self.assertEqual(rows[str(WED)]['status'], 'present')
        self.assertEqual(rows[str(THU)]['status'], 'holiday')
        self.assertEqual(rows[str(THU)]['overtime_duration'], H(2))
        self.assertEqual(rows[str(SAT)]['status'], 'weekly_off')
        self.assertEqual(rows[str(SAT)]['overtime_duration'], H(3))

    def test_monthly_report(self):
        self.as_(self.admin)
        r = self.client.get('/app/attendance-logs/', {'month': '2026-12'})
        self.assertEqual(r.status_code, 200, r.content[:300])
        data = r.data.get('results', r.data) if isinstance(r.data, dict) else r.data
        emp_rows = data if isinstance(data, list) else data.get('employees') or data.get('data')
        e = emp_rows[0]
        days = {x['date']: x for x in e['daily_attendance']}
        self.assertEqual(days[str(THU)]['status'], 'Holiday')
        self.assertEqual(days[str(THU)]['overtime_hours'], 2.0)
        self.assertEqual(days[str(SAT)]['overtime_hours'], 3.0)
        self.assertEqual(days[str(WED)]['status'], 'Present')
        self.assertEqual(days[str(WED)]['overtime_hours'], 1.0)

    def test_employee_history(self):
        self.as_(self.user)
        r = self.client.get('/employee/attendance-history/', {'month': 12, 'year': 2026, 'page_size': 100})
        self.assertEqual(r.status_code, 200, r.content[:300])
        rows = {x['date']: x for x in r.data['monthly_data']}
        self.assertEqual(rows[str(WED)]['status'], 'present')
        self.assertEqual(rows[str(THU)]['status'], 'holiday')
        self.assertEqual(rows[str(THU)]['overtime_hours'], 2.0)
        self.assertEqual(rows[str(SAT)]['status'], 'weekend')
        self.assertEqual(rows[str(SAT)]['overtime_hours'], 3.0)

    def test_presence_summary_and_cards(self):
        PresenceState.objects.filter(pk=self.st.pk).update(availability='Busy', activity='InAMeeting',
                                                            out_of_office=True, ooo_message='Back Monday')
        self.as_(self.admin)
        r = self.client.get('/employee/presence-summary/', {'date': str(THU), 'employee_id': self.emp.id})
        if r.status_code != 200:
            self.as_(self.user)
            r = self.client.get('/employee/presence-summary/', {'date': str(THU)})
        self.assertEqual(r.status_code, 200, r.content[:300])
        self.assertEqual(r.data['day']['type'], 'holiday')
        self.assertEqual(r.data['working']['seconds'], 7200)
        self.assertEqual(r.data['overtime']['seconds'], 7200)
        self.assertEqual(r.data['current']['label'], 'In a meeting')
        self.assertEqual(r.data['current']['ooo_message'], 'Back Monday')
        self.as_(self.admin)
        r = self.client.get('/app/organization-hierarchy/')
        self.assertEqual(r.status_code, 200, r.content[:300])
        node = r.data[0]
        self.assertEqual(node['status'], 'busy')
        self.assertEqual(node['teams_label'], 'In a meeting')
        self.assertTrue(node['out_of_office'])
        self.assertEqual(node['ooo_message'], 'Back Monday')


class PhotoSyncTests(TestCase):
    """Microsoft 365 photo -> HRMS employee photo."""

    def setUp(self):
        import tempfile
        from app.models import UserRegister
        self.media = tempfile.mkdtemp(prefix='hrms-photo-')
        self.override = self.settings(MEDIA_ROOT=self.media)
        self.override.enable()
        self.company = Company.objects.create(name='C', address='a', email='c@x.com', phone_number='1')
        self.user = UserRegister.objects.create_user(username='p', email='p@x.com', password='x', role='employee', company=self.company)
        self.emp = Employee.objects.create(company=self.company, user=self.user, email='p@x.com', employee_id='P1')

    def tearDown(self):
        import shutil
        self.override.disable()
        shutil.rmtree(self.media, ignore_errors=True)

    @staticmethod
    def resp(status, body=b'', ctype='image/png'):
        r = mock.Mock(status_code=status, content=body, headers={'Content-Type': ctype})
        return r

    def run_sync(self, responses, access_token=None, delegated=True):
        from app import outlook
        calls = []

        def fake_get(url, headers=None, timeout=None):
            calls.append(url)
            return responses.pop(0)
        with mock.patch.object(outlook.requests, 'get', side_effect=fake_get), \
                mock.patch.object(outlook, '_graph_token', return_value='delegated') if delegated else \
                mock.patch.object(outlook, '_graph_token', side_effect=outlook.OutlookReauthRequired('not_connected')), \
                mock.patch('app.microsoft_directory.get_entra_app_token', return_value='app'):
            ok = outlook.sync_ms_profile_photo(self.user.id, access_token)
        return ok, calls

    def test_daily_refresh_for_open_sessions(self):
        from django.core.cache import caches
        from app import outlook
        caches['teams_state'].delete(f'ms_photo_checked:{self.user.pk}')
        with mock.patch.object(outlook, 'sync_ms_profile_photo_later') as later:
            outlook.refresh_ms_profile_photo_daily(self.user)
            outlook.refresh_ms_profile_photo_daily(self.user)
            later.assert_called_once_with(self.user.pk)
            caches['teams_state'].delete(f'ms_photo_checked:{self.user.pk}')
            Employee.objects.filter(pk=self.emp.pk).update(photo='employee/photos/mine.png')
            outlook.refresh_ms_profile_photo_daily(self.user)
            later.assert_called_once()
        caches['teams_state'].delete(f'ms_photo_checked:{self.user.pk}')

    def test_file_cookie_works_inside_teams(self):
        from rest_framework.test import APIClient
        c = APIClient()
        c.force_authenticate(self.user)
        with mock.patch('app.outlook.refresh_ms_profile_photo_daily'):
            safe = c.post('/app/file-session/', secure=True).cookies['hrms_files']
            plain = c.post('/app/file-session/').cookies['hrms_files']
        self.assertEqual((safe['samesite'], bool(safe['secure'])), ('None', True))
        self.assertEqual((plain['samesite'], bool(plain['secure'])), ('Lax', False))

    def test_delegated_token_used(self):
        ok, calls = self.run_sync([self.resp(200, b'\x89PNG' + b'1' * 50)], access_token='at')
        self.assertTrue(ok)
        self.assertTrue(calls[0].endswith('/me/photo/$value'))
        self.emp.refresh_from_db()
        self.assertTrue(self.emp.photo.name.startswith('employee/photos/ms_profile_'))

    def test_falls_back_to_app_token_when_delegated_fails(self):
        ok, calls = self.run_sync([self.resp(401, b'{}', 'application/json'), self.resp(200, b'\x89PNG' + b'2' * 50)])
        self.assertTrue(ok)
        self.assertIn('/users/p%40x.com/photo/$value', calls[1])

    def test_no_refresh_token_uses_app_token(self):
        ok, calls = self.run_sync([self.resp(200, b'\x89PNG' + b'3' * 50)], delegated=False)
        self.assertTrue(ok)
        self.assertEqual(len(calls), 1)
        self.assertIn('/users/', calls[0])

    def test_no_photo_keeps_existing(self):
        ok, calls = self.run_sync([self.resp(404, b'{}', 'application/json')], access_token='at')
        self.assertFalse(ok)
        self.assertEqual(len(calls), 1)
        self.emp.refresh_from_db()
        self.assertFalse(self.emp.photo)

    def test_unchanged_photo_not_rewritten(self):
        body = b'\x89PNG' + b'4' * 50
        self.run_sync([self.resp(200, body)], access_token='at')
        self.emp.refresh_from_db()
        first = self.emp.photo.name
        ok, _ = self.run_sync([self.resp(200, body)], access_token='at')
        self.assertFalse(ok)
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.photo.name, first)

    def test_photo_link_is_https_behind_proxy(self):
        from rest_framework.test import APIClient
        self.run_sync([self.resp(200, b'\x89PNG' + b'5' * 50)], access_token='at')
        c = APIClient()
        c.force_authenticate(self.user)
        r = c.get('/app/organization-hierarchy/', HTTP_X_FORWARDED_PROTO='https')
        self.assertEqual(r.status_code, 200, r.content[:200])
        self.assertTrue(r.data[0]['photo'].startswith('https://'), r.data[0]['photo'])
        self.assertIn('/files/', r.data[0]['photo'])
