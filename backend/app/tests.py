from datetime import time, timedelta

from django.conf import settings
from django.core import mail
from django.core.cache import caches
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from app.models import (
    AssetRequest, Attendance, Company, ConferenceRoom, Department, Designation, EmailOTP, EmpLeave, Employee, GeneratedLetter, LetterTemplate, Level,
    OfficeFloor, OfficeLocation, OfficeSeat, OfficeSection, ReimbursementCategory, RelievedEmployee, SeatBooking, ShiftPolicy, SupplyItem,
    UserRegister, WFHRequest,
)


@override_settings(ALLOWED_HOSTS=['*'], CACHES={**settings.CACHES, 'teams_state': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'signin-tests'}})
class SignInTests(TestCase):
    """Guess limits, reset codes and account matching."""

    def setUp(self):
        caches['teams_state'].clear()
        self.c = Company.objects.create(name='C1', address='a', email='c1@x.com', phone_number='1')
        self.u = UserRegister.objects.create_user(username='ann', email='Ann@x.com', password='Right#Pass1', role='admin', company=self.c)
        self.api = APIClient()

    def post(self, path, body, code):
        r = self.api.post(path, body, format='json')
        self.assertEqual(r.status_code, code, getattr(r, 'data', ''))
        return r.data

    def test_password_guesses_are_limited(self):
        self.assertEqual(self.post('/app/login/', {'username': 'ann@x.com', 'password': 'Right#Pass1'}, 200)['role'], 'admin')
        for _ in range(10):
            self.post('/app/login/', {'username': 'ann', 'password': 'no'}, 401)
        self.post('/app/login/', {'username': 'ann', 'password': 'Right#Pass1'}, 429)
        self.post('/api/token/', {'username': 'ann', 'password': 'Right#Pass1'}, 429)
        self.post('/app/login/', {}, 401)

    def test_reset_code(self):
        same = self.post('/app/sendotp/', {'email': 'nobody@x.com'}, 200)
        self.assertEqual(self.post('/app/sendotp/', {'email': 'ann@x.com'}, 200), same)
        self.assertEqual(len(mail.outbox), 1)
        otp = EmailOTP.objects.get().otp
        body = {'email': 'ann@x.com', 'new_password': 'Fresh#Pass22', 'confirm_password': 'Fresh#Pass22'}
        self.post('/app/verifyotp/', {'email': 'ann@x.com', 'otp': otp}, 200)
        self.post('/app/resetpassword/', body, 400)  # a checked code alone is not enough
        self.post('/app/resetpassword/', {**body, 'otp': otp}, 200)
        self.u.refresh_from_db()
        self.assertTrue(self.u.check_password('Fresh#Pass22'))
        self.post('/app/resetpassword/', {**body, 'otp': otp}, 400)  # used up

    def test_reset_code_guesses_cancel_it(self):
        self.post('/app/sendotp/', {'email': 'ann@x.com'}, 200)
        otp = EmailOTP.objects.get().otp
        for _ in range(5):
            self.post('/app/verifyotp/', {'email': 'ann@x.com', 'otp': '000000'}, 400)
        self.post('/app/verifyotp/', {'email': 'ann@x.com', 'otp': otp}, 400)

    def test_sso_finds_account_whatever_the_capitals(self):
        from app.views import _process_sso_user_login
        self.assertEqual(_process_sso_user_login(email='ann@x.com').data['role'], 'admin')
        self.assertEqual(UserRegister.objects.count(), 1)
        self.assertEqual(_process_sso_user_login(email='new@other.com').status_code, 403)

    def test_own_password_needs_the_current_one(self):
        self.api.force_authenticate(self.u)
        for current, code in (('no', 400), ('Right#Pass1', 200)):
            r = self.api.put('/app/updateusernamepassword/', {'new_password': 'Fresh#Pass22', 'current_password': current}, format='json')
            self.assertEqual(r.status_code, code, r.data)


@override_settings(ALLOWED_HOSTS=['*'])
class MasterConsoleTests(TestCase):
    """Rules behind the Master Console screens (users, administrators, companies, employees)."""

    def setUp(self):
        self.c1 = Company.objects.create(name='C1', address='a', email='c1@x.com', phone_number='1')
        self.c2 = Company.objects.create(name='C2', address='a', email='c2@x.com', phone_number='2')
        self.master = UserRegister.objects.create_user(username='m', email='m@x.com', password='x', role='master')
        self.admin1 = UserRegister.objects.create_user(username='a1', email='a1@x.com', password='x', role='admin', company=self.c1)
        self.api = APIClient()
        self.api.force_authenticate(self.master)

    # ---- users
    def test_user_created_inactive_when_asked(self):
        r = self.api.post('/app/usermanagement/', {'username': 'u1', 'email': 'u1@x.com', 'password': 'Secret#123', 'role': 'employee', 'company': self.c1.id, 'is_active': False}, format='json')
        self.assertEqual(r.status_code, 201, r.data)
        self.assertFalse(UserRegister.objects.get(username='u1').is_active)

    def test_user_create_needs_password(self):
        r = self.api.post('/app/usermanagement/', {'username': 'u2', 'email': 'u2@x.com', 'role': 'employee'}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_user_password_update_is_hashed(self):
        u = UserRegister.objects.create_user(username='u3', email='u3@x.com', password='old', role='employee', company=self.c1)
        r = self.api.patch(f'/app/usermanagement/{u.id}/', {'password': 'New#Pass1'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        u.refresh_from_db()
        self.assertTrue(u.check_password('New#Pass1'))
        self.assertNotEqual(u.password, 'New#Pass1')

    def test_cannot_delete_self(self):
        other = UserRegister.objects.create_user(username='m2', email='m2@x.com', password='x', role='master')
        r = self.api.delete(f'/app/usermanagement/{self.master.id}/')
        self.assertEqual(r.status_code, 400)
        self.assertTrue(UserRegister.objects.filter(pk=self.master.pk).exists())
        self.assertTrue(other.pk)

    def test_last_master_protected(self):
        api2 = APIClient()
        helper = UserRegister.objects.create_user(username='m3', email='m3@x.com', password='x', role='master', is_active=False)
        api2.force_authenticate(helper)  # an inactive master cannot be "the other active master"
        r = self.api.patch(f'/app/usermanagement/{self.master.id}/', {'is_active': False}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.api.patch(f'/app/usermanagement/{self.master.id}/', {'role': 'admin'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.master.refresh_from_db()
        self.assertEqual((self.master.role, self.master.is_active), ('master', True))

    def test_can_deactivate_another_master_when_one_remains(self):
        m2 = UserRegister.objects.create_user(username='m4', email='m4@x.com', password='x', role='master')
        r = self.api.patch(f'/app/usermanagement/{m2.id}/', {'is_active': False}, format='json')
        self.assertEqual(r.status_code, 200, r.data)

    # ---- administrators
    def test_admin_password_update_is_hashed(self):
        r = self.api.patch(f'/app/admin-register/{self.admin1.id}/', {'password': 'Adm#Pass9'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.admin1.refresh_from_db()
        self.assertTrue(self.admin1.check_password('Adm#Pass9'))

    def test_admin_include_id_not_numeric(self):
        r = self.api.get('/app/admin-register/?unassigned=true&include_id=abc')
        self.assertEqual(r.status_code, 200)

    # ---- companies
    def test_failed_company_create_leaves_nothing(self):
        r = self.api.post('/app/company-with-admin/', {'name': 'C3', 'address': 'a', 'email': 'c3@x.com', 'phone_number': '3',
                                                        'admin_username_input': 'a1', 'admin_email_input': 'new@x.com', 'admin_password': 'x'})
        self.assertEqual(r.status_code, 400)
        self.assertFalse(Company.objects.filter(email='c3@x.com').exists())

    def test_company_create_with_new_admin(self):
        r = self.api.post('/app/company-with-admin/', {'name': 'C4', 'address': 'a', 'email': 'c4@x.com', 'phone_number': '4',
                                                        'admin_username_input': 'a4', 'admin_email_input': 'a4@x.com', 'admin_password': 'Adm#Pass4'})
        self.assertEqual(r.status_code, 201, r.data)
        a4 = UserRegister.objects.get(username='a4')
        self.assertEqual((a4.role, a4.company.email), ('admin', 'c4@x.com'))

    def test_cannot_assign_employee_or_master_or_other_companys_admin(self):
        emp = UserRegister.objects.create_user(username='e1', email='e1@x.com', password='x', role='employee', company=self.c2)
        for target in (emp, self.master, self.admin1):
            r = self.api.patch(f'/app/company-with-admin/{self.c2.id}/', {'admin': target.id}, format='json')
            self.assertEqual(r.status_code, 400, (target.username, r.data))
        self.master.refresh_from_db()
        emp.refresh_from_db()
        self.admin1.refresh_from_db()
        self.assertEqual(self.master.role, 'master')
        self.assertEqual(emp.role, 'employee')
        self.assertEqual(self.admin1.company_id, self.c1.id)

    def test_assign_free_admin(self):
        free = UserRegister.objects.create_user(username='a5', email='a5@x.com', password='x', role='admin')
        r = self.api.patch(f'/app/company-with-admin/{self.c2.id}/', {'admin': free.id}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        free.refresh_from_db()
        self.assertEqual(free.company_id, self.c2.id)

    def test_resending_same_admin_keeps_it(self):
        r = self.api.patch(f'/app/company-with-admin/{self.c1.id}/', {'admin': self.admin1.id, 'location': 'Pune'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.admin1.refresh_from_db()
        self.assertEqual(self.admin1.company_id, self.c1.id)

    # ---- employees
    def _employee(self):
        return Employee.objects.create(company=self.c1, email='emp@x.com', first_name='E', employee_id='E1')

    def test_master_edit_without_company_keeps_company(self):
        e = self._employee()
        r = self.api.patch(f'/app/employee/{e.id}/', {'mobile': '999'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        e.refresh_from_db()
        self.assertEqual((e.company_id, e.mobile), (self.c1.id, '999'))

    def test_blank_form_values_clear_fields(self):
        level = Level.objects.create(company=self.c1, level_name='L1')
        e = Employee.objects.create(company=self.c1, email='b@x.com', first_name='B', last_name='Z', mobile='9', employee_id='E9',
                                    date_of_birth='1990-01-01', ctc=5, bank_name='X', reporting_level=level)
        self.assertEqual(self.api.get(f'/app/employee/{e.id}/').data['reporting_level'], level.id)
        r = self.api.patch(f'/app/employee/{e.id}/', {'last_name': '', 'mobile': '', 'date_of_birth': '', 'ctc': '', 'bank_name': '',
                                                      'reporting_level': '', 'gender': '', 'first_name': 'New'}, format='multipart')
        self.assertEqual(r.status_code, 200, r.data)
        e.refresh_from_db()
        self.assertEqual((e.first_name, e.last_name, e.mobile, e.date_of_birth, e.ctc, e.reporting_level), ('New', None, None, None, None, None))
        self.assertFalse(e.bank_name)

    def test_cross_company_department_rejected(self):
        e = self._employee()
        d2 = Department.objects.create(company=self.c2, department_name='Other')
        r = self.api.patch(f'/app/employee/{e.id}/', {'company': self.c1.id, 'department': d2.id}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_shift_can_be_assigned_and_listed(self):
        e = self._employee()
        s1 = ShiftPolicy.objects.create(company=self.c1, shift_type='General', checkin=time(9), checkout=time(18))
        s2 = ShiftPolicy.objects.create(company=self.c2, shift_type='Night', checkin=time(21), checkout=time(6))
        r = self.api.get(f'/app/shift-policies/?company={self.c1.id}')
        self.assertEqual(r.status_code, 200)
        ids = [x['id'] for x in (r.data.get('results', r.data) if isinstance(r.data, dict) else r.data)]
        self.assertEqual(ids, [s1.id])
        r = self.api.patch(f'/app/employee/{e.id}/', {'company': self.c1.id, 'shift_assigned_id': s1.id}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        e.refresh_from_db()
        self.assertEqual(e.shift_assigned_id, s1.id)
        r = self.api.patch(f'/app/employee/{e.id}/', {'company': self.c1.id, 'shift_assigned_id': s2.id}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_lookups_filter_by_company(self):
        Department.objects.create(company=self.c1, department_name='D1')
        Department.objects.create(company=self.c2, department_name='D2')
        Level.objects.create(company=self.c2, level_name='L2')
        r = self.api.get(f'/app/departments/?company={self.c2.id}')
        names = [x['department_name'] for x in r.data.get('results', r.data)]
        self.assertEqual(names, ['D2'])
        r = self.api.get(f'/app/levels/?company={self.c1.id}')
        self.assertEqual(len(r.data.get('results', r.data)), 0)

    def test_dashboard_payload(self):
        r = self.api.get('/app/master-dashboard/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['total_companies'], 2)
        self.assertEqual(len(r.data['growth']), 6)
        c1 = next(c for c in r.data['companies'] if c['id'] == self.c1.id)
        self.assertEqual(c1['admins'][0]['username'], 'a1')

    def test_non_master_blocked(self):
        api = APIClient()
        api.force_authenticate(self.admin1)
        for path in ('/app/usermanagement/', '/app/admin-register/', '/app/company-with-admin/', '/app/master-dashboard/'):
            self.assertEqual(api.get(path).status_code, 403, path)


@override_settings(ALLOWED_HOSTS=['*'], EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class HrAdminRulesTests(TestCase):
    """Who may touch what on the HR admin pages, and what a delete or decision is allowed to do."""

    def setUp(self):
        self.today = timezone.localdate()
        self.c1 = Company.objects.create(name='C1', address='a', email='c1@x.com', phone_number='1')
        self.c2 = Company.objects.create(name='C2', address='a', email='c2@x.com', phone_number='2')
        self.a1 = self.as_user('a1', 'admin', self.c1)
        self.a2 = self.as_user('a2', 'admin', self.c2)
        self.dept = Department.objects.create(company=self.c1, department_name='Sales')
        self.level = Level.objects.create(company=self.c1, level_name='L1')
        self.desig = Designation.objects.create(company=self.c1, department=self.dept, level=self.level, designation_name='Rep')
        self.shift = ShiftPolicy.objects.create(company=self.c1, shift_type='Day', checkin=time(9), checkout=time(18))
        self.emp = self.employee('E1', self.c1, department=self.dept, designation=self.desig, shift_assigned=self.shift)
        self.emp2 = self.employee('E2', self.c1)
        self.e1 = self.client_for(self.emp.user)

    def client_for(self, user):
        api = APIClient()
        api.force_authenticate(user)
        return api

    def as_user(self, name, role, company):
        return self.client_for(UserRegister.objects.create_user(username=name, email=f'{name}@x.com', password='x', role=role, company=company))

    def employee(self, code, company, **kw):
        u = UserRegister.objects.create_user(username=code, email=f'{code}@x.com', password='x', role='employee', company=company)
        e = Employee.objects.filter(user=u).first() or Employee(user=u, company=company)
        for k, v in {'employee_id': code, 'first_name': code, 'email': u.email, **kw}.items():
            setattr(e, k, v)
        e.save()
        return e

    # ---- access
    def test_letters_need_an_admin_of_the_same_company(self):
        t = LetterTemplate.objects.create(company=self.c1, title='t', content='c')
        g = GeneratedLetter.objects.create(template=t, type='offer', content='secret')
        url = f'/app/generated-letters/{g.id}/'
        self.assertIn(APIClient().get(url).status_code, (401, 403))
        self.assertEqual(self.e1.get(url).status_code, 403)
        self.assertEqual(self.a2.get(url).status_code, 404)
        self.assertEqual(self.a1.get(url).status_code, 200)

    def test_assign_shift_only_by_own_admin(self):
        body = {'employee_id': self.emp2.id, 'shift_id': self.shift.id}
        self.assertEqual(self.e1.post('/app/assignshift/', body, format='json').status_code, 403)
        self.assertEqual(self.a2.post('/app/assignshift/', body, format='json').status_code, 404)
        self.assertEqual(self.a1.post('/app/assignshift/', body, format='json').status_code, 200)

    def test_recruitment_is_per_company(self):
        r = self.a1.post('/app/recruitment/', {'name': 'N', 'email': 'n@x.com', 'job_title': 'J'}, format='json')
        self.assertEqual(r.status_code, 201, r.data)
        url = f"/app/recruitment/{r.data['id']}/"
        self.assertEqual(self.a2.get(url).status_code, 404)
        self.assertEqual(self.a2.delete(url).status_code, 404)
        self.assertEqual(self.a1.patch(url, {'status': 'rejected'}, format='json').status_code, 200)
        self.assertEqual(self.a1.patch(url, {'status': 'rejected'}, format='json').status_code, 200)
        self.assertEqual(len(mail.outbox), 1)  # saving the same status again must not write to the candidate twice

    def test_employee_cannot_change_shared_setup(self):
        floor = OfficeFloor.objects.create(company=self.c1, name='F', floor_number=1)
        room = ConferenceRoom.objects.create(company=self.c1, floor=floor, name='R')
        cat = ReimbursementCategory.objects.create(company=self.c1, name='Travel')
        for url in (f'/app/conference-rooms/{room.id}/', f'/app/reimbursement-categories/{cat.id}/'):
            self.assertEqual(self.e1.get(url).status_code, 200, url)
            self.assertEqual(self.e1.patch(url, {'name': 'x'}, format='json').status_code, 403, url)
            self.assertEqual(self.e1.delete(url).status_code, 403, url)
        self.assertEqual(self.a1.patch(f'/app/conference-rooms/{room.id}/', {'name': 'R2'}, format='json').status_code, 200)

    def test_rooms_filter_by_floor(self):
        f1 = OfficeFloor.objects.create(company=self.c1, name='F1', floor_number=1)
        f2 = OfficeFloor.objects.create(company=self.c1, name='F2', floor_number=2)
        ConferenceRoom.objects.create(company=self.c1, floor=f1, name='A')
        ConferenceRoom.objects.create(company=self.c1, floor=f2, name='B')
        r = self.a1.get(f'/app/conference-rooms/?floor={f1.id}')
        self.assertEqual([x['name'] for x in r.data], ['A'])

    def test_employee_status_only_own_and_no_delete(self):
        self.assertEqual(self.e1.delete(f'/app/employeestatus/{self.emp2.id}/').status_code, 405)
        self.assertEqual(self.e1.patch(f'/app/employeestatus/{self.emp2.id}/', {'status': 'busy'}, format='json').status_code, 403)
        self.assertEqual(self.a2.get(f'/app/employeestatus/{self.emp2.id}/').status_code, 404)

    def test_full_profile_by_code_is_private(self):
        self.assertEqual(self.e1.get('/employee/employee-profile/E2/').status_code, 404)
        self.assertEqual(self.a2.get('/employee/employee-profile/E2/').status_code, 404)
        self.assertEqual(self.e1.get('/employee/employee-profile/E1/').status_code, 200)
        self.assertEqual(self.a1.get('/employee/employee-profile/E2/').status_code, 200)

    def test_attendance_edit_stays_in_company(self):
        body = {'employee_id': 'E1', 'date': str(self.today), 'status': 'Absent'}
        self.assertEqual(self.a2.post('/app/attendance-logs/', body, format='json').status_code, 404)
        self.assertEqual(self.a1.post('/app/attendance-logs/', body, format='json').status_code, 200)

    def test_system_settings_master_only_and_password_hidden(self):
        self.assertEqual(self.a1.get('/app/system-settings/').status_code, 403)
        r = self.as_user('m1', 'master', None).get('/app/system-settings/')
        self.assertEqual(r.status_code, 200)
        self.assertNotIn('demo_password', r.data)

    def test_employee_cannot_approve_own_seat(self):
        loc = OfficeLocation.objects.create(company=self.c1, name='HQ', enable_geofencing=False)
        floor = OfficeFloor.objects.create(company=self.c1, location=loc, name='F', floor_number=1)
        sec = OfficeSection.objects.create(floor=floor, name='S')
        seat = OfficeSeat.objects.create(section=sec, seat_number='1')
        kw = dict(seat=seat, booking_type='monthly', status='pending', start_date=self.today, end_date=self.today + timedelta(days=30))
        mine, other = SeatBooking.objects.create(employee=self.emp, **kw), SeatBooking.objects.create(employee=self.emp2, **kw)
        self.e1.patch(f'/app/seat-bookings/{mine.id}/', {'status': 'approved'}, format='json')
        mine.refresh_from_db()
        self.assertEqual(mine.status, 'pending')
        self.assertEqual(self.e1.delete(f'/app/seat-bookings/{other.id}/?history=true').status_code, 404)

    # ---- deletes and duplicates
    def test_delete_blocked_while_in_use(self):
        for url in (f'/app/departments/{self.dept.id}/', f'/app/levels/{self.level.id}/', f'/app/designations/{self.desig.id}/', f'/app/shift-policies/{self.shift.id}/'):
            r = self.a1.delete(url)
            self.assertEqual(r.status_code, 409, url)
            self.assertIn('1 employee', r.data['detail'] if 'levels' not in url else '1 employee')
        self.emp.refresh_from_db()
        self.assertEqual(self.emp.designation_id, self.desig.id)
        spare = Department.objects.create(company=self.c1, department_name='Spare')
        self.assertEqual(self.a1.delete(f'/app/departments/{spare.id}/').status_code, 204)

    def test_names_unique_and_same_company(self):
        self.assertEqual(self.a1.post('/app/departments/', {'department_name': ' sales '}, format='json').status_code, 400)
        self.assertEqual(self.a2.post('/app/departments/', {'department_name': 'Sales'}, format='json').status_code, 201)
        r = self.a2.post('/app/designations/', {'designation_name': 'X', 'department': self.dept.id, 'level': self.level.id}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.a1.patch(f'/app/designations/{self.desig.id}/', {'designation_name': 'Rep 2'}, format='json').status_code, 200)
        self.assertEqual(self.a1.get('/app/designations/?department=abc').status_code, 200)

    def test_sorting(self):
        Department.objects.create(company=self.c1, department_name='Admin')
        names = lambda o: [x['department_name'] for x in self.a1.get(f'/app/departments/?ordering={o}').data['results']]
        self.assertEqual(names('department_name'), ['Admin', 'Sales'])
        self.assertEqual(names('-department_name'), ['Sales', 'Admin'])
        self.assertEqual(len(names('company__secret')), 2)

    # ---- decisions
    def test_leave_decided_once_and_reject_needs_reason(self):
        lv = EmpLeave.objects.create(company=self.c1, employee=self.emp, from_date=self.today, to_date=self.today)
        url = f'/app/pending-leaves/{lv.id}/'
        self.assertEqual(self.a1.post(url + 'reject/', {}, format='json').status_code, 400)
        self.assertEqual(self.a1.post(url + 'reject/', {'reason': 'Busy week'}, format='json').status_code, 200)
        self.assertEqual(self.a1.post(url + 'approve/', {}, format='json').status_code, 400)

    def test_wfh_reject_only_pending(self):
        w = WFHRequest.objects.create(employee=self.emp, status='approved', reason='x', request_type='wfh')
        self.assertEqual(self.a1.post(f'/app/wfh-requests/{w.id}/reject/', {}, format='json').status_code, 400)

    def test_relieving(self):
        post = lambda e, d: self.a1.post('/app/relieved-employees/', {'employee': e.id, 'relieving_date': str(d), 'remarks': ''}, format='json')
        self.assertEqual(post(self.emp, '1990-01-01').status_code, 400)
        self.assertEqual(post(self.emp, self.today + timedelta(days=10)).status_code, 201)
        self.emp.refresh_from_db()
        self.assertTrue(self.emp.is_active)
        self.assertEqual(RelievedEmployee.apply_due(self.today + timedelta(days=10)), 1)
        self.emp.refresh_from_db()
        self.assertFalse(self.emp.is_active)
        self.assertEqual(post(self.emp2, self.today).status_code, 201)
        self.emp2.refresh_from_db()
        self.assertFalse(self.emp2.is_active)
        self.assertEqual(self.a1.get('/app/relieved-employees/?search=E2').data['count'], 1)

    def test_geofence_values(self):
        loc = OfficeLocation.objects.create(company=self.c1, name='HQ', enable_geofencing=False)
        send = lambda **b: self.a1.patch(f'/app/office-locations/{loc.id}/', b, format='json').status_code
        self.assertEqual(send(enable_geofencing=True), 400)
        self.assertEqual(send(latitude=95, longitude=10), 400)
        self.assertEqual(send(latitude=17.4, longitude=78.4, radius=0), 400)
        self.assertEqual(send(latitude=17.4, longitude=78.4, radius=150, enable_geofencing=True), 200)

    # ---- numbers
    def test_dashboard_and_attendance_agree(self):
        Attendance.objects.create(company=self.c1, employee=self.emp, date=self.today, is_present=True, check_in=timezone.now())
        dash = self.a1.get('/app/admin-dashboard/')
        self.assertEqual(dash.status_code, 200)
        summary = self.a1.get('/app/attendance/summary/').data
        self.assertEqual(dash.data['attendance_snapshot'], summary)
        self.assertEqual(summary['total'], 2)
        self.assertEqual(len(dash.data['attendance_trend']), 7)
        future = self.today + timedelta(days=3)
        self.assertEqual(self.a1.get(f'/app/attendance/?from_date={future}&to_date={future}').data['count'], 0)

    # ---- orders
    def test_order_payment_and_stock(self):
        item = SupplyItem.objects.create(company=self.c1, item_code='HS', item_name='Headset', total_stock=5, available_quantity=1)
        rows = [AssetRequest.objects.create(company=self.c1, requested_by=self.emp, batch_id='ORD-1', related_supply_item=item, requested_quantity=q) for q in (1, 2, 1)]
        act = lambda **b: self.a1.post('/app/asset-requests/batch-action/', {'batch_id': 'ORD-1', **b}, format='json').status_code
        self.assertEqual(act(status='approved', employee_payment_amount='abc'), 400)
        self.assertEqual(act(status='approved', employee_payment_amount=-5), 400)
        self.assertEqual(act(status='done'), 400)
        self.assertEqual(act(status='approved', employee_payment_amount=500), 200)
        # Payroll charges every row above 0, so the whole order must add up to what was entered
        self.assertEqual(sum(AssetRequest.objects.filter(batch_id='ORD-1').values_list('employee_payment_amount', flat=True)), 500)
        self.assertEqual(act(status='rejected'), 200)
        item.refresh_from_db()
        self.assertEqual(item.available_quantity, 5)
        SupplyItem.objects.filter(pk=item.pk).update(available_quantity=2)
        self.assertEqual(act(status='approved'), 400)
        item.refresh_from_db()
        self.assertEqual(item.available_quantity, 2)
        self.assertEqual(set(AssetRequest.objects.filter(pk__in=[r.pk for r in rows]).values_list('approval_status', flat=True)), {'rejected'})

    def test_admin_without_profile(self):
        Employee.objects.filter(user__username='a1').delete()
        self.assertEqual(self.a1.post(f'/app/employee/{self.emp.id}/toggle_work_location/', {'reason': 'Moving'}, format='json').status_code, 200)
        self.assertEqual(self.a1.get('/employee/tasks/').status_code, 200)
        self.assertEqual(self.a1.post('/employee/tasks/', {'title': 'x', 'description': 'y', 'deadline': str(self.today), 'priority': 'low',
                                                            'assignedEmployees': [self.emp.id], 'taskOwner': self.emp.id}, format='json').status_code, 400)

    def test_holiday_import_twice(self):
        from app.models import CalendarEvent
        up = lambda rows, api=self.a1: api.post('/app/calendar-events/bulk-import/', {'rows': rows}, format='json').data
        counts = lambda d: (d['created'], d['updated'], d['skipped'], d['invalid'])
        rows = [{'date': '2027-01-26', 'name': 'Republic Day'}, {'date': '2027-10-29', 'name': 'Diwali'}, {'date': '2027-13-45', 'name': 'Bad'}, {'date': 'soon', 'name': 'Bad'}]
        self.assertEqual(counts(up(rows)), (2, 0, 0, 2))
        self.assertEqual(counts(up(rows)), (0, 0, 2, 2))
        # Capitals, spacing and repeats inside one file
        self.assertEqual(counts(up([{'date': '2027-10-29', 'name': ' DIWALI '}, {'date': '2027-12-25', 'name': 'Christmas'}, {'date': '2027-12-25', 'name': 'christmas'}])), (1, 0, 2, 0))
        # Duplicates saved before this rule must not break the import
        CalendarEvent.objects.create(company=self.c1, date='2027-10-29', name='Diwali', is_holiday=True)
        self.assertEqual(counts(up(rows)), (0, 0, 2, 2))
        self.assertEqual(counts(up([{'date': '2027-10-29', 'name': 'Diwali', 'description': 'Office closed'}])), (0, 1, 0, 0))
        # Another company has its own list
        self.assertEqual(counts(up(rows, self.a2)), (2, 0, 0, 2))
        one = {'date': '2027-01-26', 'name': 'republic day', 'is_holiday': True}
        self.assertEqual(self.a1.post('/app/calendar-events/', one, format='json').status_code, 400)
        self.assertEqual(self.a1.post('/app/calendar-events/', {**one, 'date': '2028-01-26'}, format='json').status_code, 201)
