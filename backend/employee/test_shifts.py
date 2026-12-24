"""One rule for every shift: counted from 2 hours before the start until 2 hours after the end."""
from datetime import date, time, timedelta
from unittest import mock

from django.test import override_settings
from rest_framework.test import APIClient

from app.day_status import day_rows, summarize
from app.models import Attendance, BreakConfig, BreakLog, CalendarEvent, EmpLeave, Employee, ShiftPolicy, UserRegister
from app.utils import compute_attendance_metrics
from employee import presence_engine as pe
from employee.models import AttendanceTeamsInfo, PresenceState, TeamsAttendanceConfig, WorkingHoursOverride
from employee.tests import FRI, H, M, P, SAT, THU, WED, Base, at

RULE = override_settings(SHIFT_WINDOW_FROM=date(2026, 12, 1))


def clock(t):
    return mock.patch('django.utils.timezone.now', return_value=t)


@RULE
class ShiftBase(Base):
    def hours(self, start, end, shift=None):
        s = shift or self.shift
        s.checkin, s.checkout = time(start), time(end)
        s.save()
        self.emp = Employee.objects.get(pk=self.emp.pk)
        return s

    def day(self, d, now):
        one = pe.day_summary(self.emp, d, now)
        many = pe.bulk_day_summaries([self.emp.id], d, d, now).get((self.emp.id, d))
        self.assertEqual(one['worked'], many['worked'] if many else H(0))
        self.assertEqual(one['first'], many['first'] if many else None)
        return one

    def sync(self, d, now):
        return pe.sync_attendance_rows(self.company.id, d, now)


class WindowTests(ShiftBase):
    def test_examples(self):
        for a, b, ws, we in ((10, 19, at(WED, 8), at(WED, 21)), (22, 6, at(WED, 20), at(THU, 8)), (16, 0, at(WED, 14), at(THU, 2)),
                             (0, 8, at(WED, 0) - H(2), at(WED, 10))):
            self.hours(a, b)
            self.assertEqual(pe.day_window(self.emp, WED), (ws, we))

    def test_time_outside_is_not_counted(self):
        self.hours(10, 19)
        self.session(at(WED, 6), at(WED, 23))
        t = self.day(WED, at(THU, 12))
        self.assertEqual((t['first'], t['last'], t['worked']), (at(WED, 8), at(WED, 21), H(13)))

    def test_night_shift_is_one_day(self):
        self.hours(22, 6)
        self.session(at(WED, 21, 50), at(THU, 6, 10))
        self.assertEqual(self.day(WED, at(THU, 12))['worked'], H(8) + M(20))
        self.assertIsNone(self.day(THU, at(THU, 12))['first'])

    def test_old_dates_keep_the_old_rule(self):
        with override_settings(SHIFT_WINDOW_FROM=THU):
            self.hours(10, 19)
            self.session(at(WED, 9), at(WED, 23))
            self.session(at(THU, 9), at(THU, 23))
            self.assertEqual(self.day(WED, at(FRI, 12))['worked'], H(14))
            self.assertEqual(self.day(THU, at(FRI, 12))['worked'], H(12))

    def test_first_day_of_the_rule_does_not_count_time_twice(self):
        with override_settings(SHIFT_WINDOW_FROM='2026-12-17'):
            self.hours(0, 8)
            self.session(at(WED, 21), at(THU, 8))
            self.assertEqual(self.day(WED, at(THU, 12))['worked'] + self.day(THU, at(THU, 12))['worked'], H(11))

    def test_shift_change_does_not_rewrite_or_double_count(self):
        self.hours(22, 6)
        self.session(at(WED, 22), at(THU, 7))
        self.sync(WED, at(THU, 9))
        early = ShiftPolicy.objects.create(company=self.company, shift_type='Early', checkin=time(6), checkout=time(14))
        Employee.objects.filter(pk=self.emp.pk).update(shift_assigned=early)
        self.emp = Employee.objects.get(pk=self.emp.pk)
        self.assertEqual(self.day(WED, at(THU, 9))['worked'], H(8))  # the shift itself, until the next one starts
        self.assertEqual(self.day(THU, at(THU, 9))['worked'], H(1))
        self.sync(WED, at(THU, 9))
        self.assertEqual(AttendanceTeamsInfo.objects.get(attendance=self.att(WED)).shift_id, self.shift.id)

    def test_no_assigned_shift_uses_the_closest_one(self):
        self.hours(10, 19)
        ShiftPolicy.objects.create(company=self.company, shift_type='Night', checkin=time(22), checkout=time(6))
        Employee.objects.filter(pk=self.emp.pk).update(shift_assigned=None)
        self.emp = Employee.objects.get(pk=self.emp.pk)
        self.session(at(WED, 21, 55), at(THU, 6))
        self.session(at(FRI, 10), at(FRI, 23))
        now = at(SAT, 12)
        self.assertEqual(self.day(WED, now)['worked'], H(8) + M(5))
        self.assertIsNone(self.day(THU, now)['first'])
        self.assertEqual(self.day(FRI, now)['worked'], H(11))

    def test_no_shift_at_all_counts_the_calendar_day(self):
        self.shift.delete()
        self.emp = Employee.objects.get(pk=self.emp.pk)
        self.session(at(WED, 22), at(THU, 2))
        self.assertEqual(self.day(WED, at(THU, 12))['worked'], H(2))
        self.assertEqual(self.day(THU, at(THU, 12))['worked'], H(2))

    def test_working_date(self):
        self.hours(22, 6)
        for t, d in ((at(THU, 1), WED), (at(THU, 7, 59), WED), (at(THU, 9), THU), (at(THU, 20), THU)):
            self.assertEqual(pe.working_date(self.emp, t), d)
            self.assertEqual(pe.bulk_working_dates([self.emp], t), {self.emp.id: d})


class TeamsShiftTests(ShiftBase):
    def test_night_shift_from_check_in_to_close(self):
        self.hours(22, 6)
        self.poll(at(WED, 21, 55), at(THU, 5, 55), P('Available'), step=M(4))
        a = self.att(WED)
        self.near(a.check_in, at(WED, 21, 55), M(5))
        self.assertIsNone(a.check_out)
        self.assertEqual(pe.close_finished_shifts(at(THU, 0, 10)), [])
        self.poll(at(THU, 5, 56), at(THU, 7, 59), P('Away'), step=M(4))
        pe.close_finished_shifts(at(THU, 8))
        self.near(self.att(WED).check_out, at(THU, 5, 56), M(5))
        self.near(self.att(WED).total_work_duration, H(8), M(6))
        self.assertIsNone(self.att(THU))

    def test_check_in_after_midnight_goes_on_the_start_date(self):
        self.hours(22, 6)
        self.poll(at(THU, 0, 30), at(THU, 0, 36), P('Available'))
        self.assertIsNotNone(self.att(WED).check_in)
        self.assertIsNone(self.att(THU))

    def test_midnight_shift_opens_the_evening_before(self):
        self.hours(0, 8)
        self.poll(at(WED, 23), at(WED, 23, 6), P('Available'))
        self.assertIsNone(self.att(WED))
        self.assertIsNotNone(self.att(THU).check_in)

    def test_active_past_the_window_closes_at_its_end(self):
        self.hours(10, 19)
        self.poll(at(WED, 10), at(WED, 21, 2), P('Available'), step=M(3))
        pe.close_finished_shifts(at(WED, 21, 3))
        self.assertEqual(self.att(WED).check_out, at(WED, 21))
        self.poll(at(WED, 21, 4), at(WED, 21, 20), P('Available'))
        self.assertEqual(Attendance.objects.filter(employee=self.emp).count(), 1)

    def test_teams_failure_closes_at_last_active(self):
        self.hours(10, 19)
        self.poll(at(WED, 10), at(WED, 15), P('Available'), step=M(4))
        pe.close_finished_shifts(at(WED, 21, 3))
        self.near(self.att(WED).check_out, at(WED, 15), M(5))

    def test_holiday_and_leave_follow_the_start_date(self):
        self.hours(22, 6)
        CalendarEvent.objects.create(company=self.company, name='Festival', date=THU, is_holiday=True)
        self.session(at(WED, 22), at(THU, 6))
        self.session(at(THU, 22), at(FRI, 2))
        self.sync(WED, at(FRI, 12))
        self.sync(THU, at(FRI, 12))
        self.assertTrue(self.att(WED).is_present)
        self.assertFalse(self.att(THU).is_present)
        self.assertEqual(self.att(THU).overtime_duration, H(4))

    def test_month_end_counts_in_the_start_month(self):
        self.hours(22, 6)
        last, first = date(2026, 12, 31), date(2027, 1, 1)
        self.session(at(last, 22), at(first, 6))
        self.sync(last, at(first, 9))
        self.sync(first, at(first, 9))
        self.assertEqual(compute_attendance_metrics(self.emp, last, last)['present_days'], 1)
        self.assertEqual(compute_attendance_metrics(self.emp, first, first)['present_days'], 0)


class ApiShiftTests(ShiftBase):
    def setUp(self):
        super().setUp()
        self.admin = UserRegister.objects.create_user(username='adm', email='adm@x.com', password='x', role='admin', company=self.company)
        self.user = UserRegister.objects.create_user(username='e', email='e@x.com', password='x', role='employee', company=self.company)
        self.emp.user = self.user
        self.emp.save()
        self.hours(22, 6)

    def manual(self):
        TeamsAttendanceConfig.objects.all().update(enabled=False)
        PresenceState.objects.all().delete()

    def call(self, t, method, path, body=None, who=None, code=200):
        api = APIClient()
        api.force_authenticate(who or UserRegister.objects.get(pk=self.user.pk))
        with clock(t), mock.patch('app.utils.validate_geofence', return_value=(True, '')), mock.patch.object(pe, 'refresh_one', return_value=None):
            r = getattr(api, method)(path, body or {}, **({} if method == 'get' else {'format': 'json'}))
        self.assertEqual(r.status_code, code, getattr(r, 'data', r))
        return r.data

    def test_manual_night_shift(self):
        self.manual()
        self.assertIn('from 8:00 pm', self.call(at(WED, 15), 'post', '/employee/checkin/', code=400)['detail'])
        self.assertTrue(self.call(at(THU, 0, 30), 'post', '/employee/checkin/')['is_late'])
        self.assertIsNone(self.att(THU))
        meal = BreakConfig.objects.create(company=self.company, break_choice='meal_break', duration_minutes=30, enabled=True)
        self.call(at(THU, 2), 'post', '/employee/employee-breaks/', {'action': 'start', 'break_config_id': meal.id}, code=201)
        d = self.call(at(THU, 2, 10), 'get', '/employee/dashboard/')['dashboard_data']
        self.assertEqual((d['date'], d['checkin_time'], d['checkin_next_day']), (str(WED), '00:30:00', True))
        self.assertIsNotNone(d['active_break'])
        w = d['working_time']
        self.assertEqual([(w[k]['time'], w[k]['next_day']) for k in ('start', 'end', 'counted_from', 'counted_until')],
                         [('22:00', False), ('06:00', True), ('20:00', False), ('08:00', True)])
        self.call(at(THU, 2, 30), 'post', '/employee/employee-breaks/', {'action': 'end'})
        self.assertEqual(self.call(at(THU, 8, 30), 'get', '/employee/dashboard/')['dashboard_data']['date'], str(WED))
        self.call(at(THU, 6), 'post', '/employee/checkout/')
        self.assertEqual(self.att(WED).total_work_duration, H(5))
        row = {x['date']: x for x in self.call(at(THU, 12), 'get', '/employee/attendance-history/?month=12&year=2026&page_size=100')['monthly_data']}[str(WED)]
        self.assertEqual((row['check_out'], row['check_out_next_day'], row['total_hours']), ('06:00:00', True, 5.0))

    def test_running_night_shift_is_not_a_missed_check_out(self):
        self.manual()
        self.call(at(WED, 22), 'post', '/employee/checkin/')
        rows = {x['date']: x for x in self.call(at(THU, 1), 'get', '/employee/attendance-history/?month=12&year=2026&page_size=100')['monthly_data']}
        self.assertEqual((rows[str(WED)]['status'], rows[str(THU)]['status']), ('checked_in', 'no_data'))

    def test_late_check_out_is_saved_but_not_counted(self):
        self.manual()
        self.hours(10, 19)
        self.call(at(WED, 10), 'post', '/employee/checkin/')
        self.call(at(WED, 23), 'post', '/employee/checkout/')
        a = self.att(WED)
        self.assertEqual((a.check_out, a.total_work_duration, a.overtime_duration), (at(WED, 23), H(11), H(3)))
        row = {x['date']: x for x in self.call(at(THU, 12), 'get', '/employee/attendance-history/?month=12&year=2026&page_size=100')['monthly_data']}[str(WED)]
        self.assertEqual((row['total_hours'], row['overtime_hours']), (11.0, 3.0))
        self.assertEqual(self.call(at(WED, 23, 30), 'get', '/employee/dashboard/')['dashboard_data']['day_progress']['worked_seconds'], 11 * 3600)

    def test_admin_edit_across_midnight(self):
        for manual in (False, True):
            if manual:
                self.manual()
                WorkingHoursOverride.objects.all().delete()
            r = self.call(at(FRI, 12), 'post', '/app/attendance-logs/', {'employee_id': 'E1', 'date': str(WED), 'status': 'Present', 'check_in': '22:00', 'check_out': '06:00'}, who=self.admin)
            self.assertEqual((r['check_in'], r['check_out'], r['check_out_next_day']), ('22:00', '06:00', True))
            a = self.att(WED)
            self.assertEqual((a.check_out, a.total_work_duration), (at(THU, 6), H(8)))
            r = self.call(at(FRI, 12), 'get', '/app/attendance-logs/?month=2026-12', who=self.admin)
            e = (r.get('results') or r.get('employees') or r.get('data'))[0]
            day = {x['date']: x for x in e['daily_attendance']}[str(WED)]
            if not manual:
                s = self.call(at(FRI, 12), 'get', f'/employee/presence-summary/?date={WED}')
                self.assertEqual((s['punch']['in'], s['punch']['out'], s['shift']['outside']['seconds']), ('22:00', '06:00', 0))
            Employee.objects.filter(pk=self.emp.pk).update(first_name='Ann', last_name='Lee')
            for q, n in (('Ann Lee', 1), ('E1', 1), ('Ann Ray', 0)):
                self.assertEqual(self.call(at(FRI, 12), 'get', f'/app/attendance/?from_date={WED}&to_date={WED}&search={q}', who=self.admin)['count'], n)
            self.assertEqual((day['status'], day['check_out_next_day'], day['is_late'], day['early_departure'], day['worked_hours']), ('Present', True, False, False, 8.0))

    def test_admin_hours_outside_the_window_are_kept(self):
        self.manual()
        self.hours(10, 19)
        self.call(at(FRI, 12), 'post', '/app/attendance-logs/', {'employee_id': 'E1', 'date': str(WED), 'status': 'Present', 'check_in': '10:00', 'check_out': '23:00'}, who=self.admin)
        self.assertEqual(self.att(WED).total_work_duration, H(13))
        self.call(at(FRI, 12), 'post', '/app/attendance-logs/', {'employee_id': 'E1', 'date': str(WED), 'status': 'Present', 'check_in': 'ten'}, who=self.admin, code=400)

    def test_presence_summary_shows_the_running_shift(self):
        self.session(at(WED, 22), at(THU, 0, 59))
        PresenceState.objects.filter(pk=self.st.pk).update(last_active_at=at(THU, 0, 59))
        d = self.call(at(THU, 1), 'get', '/employee/presence-summary/')
        self.assertEqual((d['date'], d['punch']['in'], d['shift']['start'], d['shift']['end']), (str(WED), '22:00', '22:00', '06:00'))
        d = self.call(at(THU, 12), 'get', '/employee/presence-summary/?date=' + str(WED))
        self.assertTrue(d['punch']['out_next_day'])

    def test_snapshot_uses_the_running_shift(self):
        self.session(at(WED, 22), at(THU, 1))
        PresenceState.objects.filter(pk=self.st.pk).update(last_active_at=at(THU, 1))
        with clock(at(THU, 1)):
            rows = day_rows(self.company, [self.emp], WED, THU)
        self.assertEqual(summarize([r for r in rows if r['current']])['present'], 1)
        with clock(at(THU, 12)):
            rows = day_rows(self.company, [self.emp], WED, THU)
        self.assertEqual(summarize([r for r in rows if r['current']])['not_in'], 1)

    def test_reminder_waits_for_the_window(self):
        from employee.tasks import flag_missing_checkouts
        self.manual()
        self.call(at(WED, 22), 'post', '/employee/checkin/')
        with mock.patch('employee.tasks._send_missing_checkout_fcm_and_inapp') as push, mock.patch('employee.tasks._send_missing_checkout_email'):
            for t, n in ((at(THU, 6), 0), (at(THU, 8, 1), 1), (at(THU, 8, 31), 1)):
                with clock(t):
                    flag_missing_checkouts()
                self.assertEqual(push.call_count, n)

    def test_chart_counts_only_shift_time(self):
        self.hours(10, 19)
        self.session(at(WED, 6), at(WED, 23))
        for r in ('week', 'month', 'year'):
            path = '/employee/attendance-chart/'
            d = self.call(at(THU, 12), 'get', f'{path}?range={r}')
            self.assertEqual(sum(d['series']), 13.0, r)
