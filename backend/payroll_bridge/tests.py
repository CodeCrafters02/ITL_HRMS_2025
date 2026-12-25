"""Payroll -> HRMS payslip flow: python manage.py test payroll_bridge --settings=innovyx_hrms.settings_test"""
import base64
import shutil
import tempfile
from unittest import mock

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from app.models import Company, Employee, Payslip, UserRegister
from payroll_bridge.models import ApiClient

PDF = b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'
MEDIA = tempfile.mkdtemp(prefix='hrms-test-media-')


@override_settings(MEDIA_ROOT=MEDIA)
class PayslipFlowTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.company = Company.objects.create(name='C', address='a', email='c@x.com', phone_number='1')
        self.other_company = Company.objects.create(name='D', address='a', email='d@x.com', phone_number='2')
        self.user = UserRegister.objects.create_user(username='e', email='e@x.com', password='x', role='employee', company=self.company)
        self.user2 = UserRegister.objects.create_user(username='f', email='f@x.com', password='x', role='employee', company=self.company)
        self.admin = UserRegister.objects.create_user(username='a', email='a@x.com', password='x', role='admin', company=self.company)
        self.emp = Employee.objects.create(company=self.company, user=self.user, email='e@x.com', employee_id='E1', first_name='E')
        self.emp2 = Employee.objects.create(company=self.company, user=self.user2, email='f@x.com', employee_id='E2', first_name='F')
        self.outsider = Employee.objects.create(company=self.other_company, email='o@x.com', employee_id='O1', first_name='O')
        _, self.key = ApiClient.issue(self.company.id, 'Payroll Mgt Keys')
        self.payroll = APIClient()
        self.payroll.credentials(HTTP_AUTHORIZATION=f'Bearer {self.key}')
        patcher = mock.patch('payroll_bridge.views._notify_payslip')
        self.notify = patcher.start()
        self.addCleanup(patcher.stop)

    def push(self, **over):
        body = {'employee_id': self.emp.pk, 'month': 12, 'year': 2026, 'status': 'valid',
                'pdf_base64': base64.b64encode(PDF).decode(), 'filename': 'Payslip Dec 2026.pdf'}
        body.update(over)
        with self.captureOnCommitCallbacks(execute=True):
            return self.payroll.post('/payroll-bridge/v1/payslips/', body, format='json')

    def as_(self, u):
        c = APIClient()
        c.force_authenticate(u)
        return c

    def mine(self, u=None, **params):
        r = self.as_(u or self.user).get('/app/payslips/', params)
        self.assertEqual(r.status_code, 200, r.content[:200])
        return r.data['results'] if isinstance(r.data, dict) else r.data

    def test_push_then_employee_sees_and_downloads(self):
        r = self.push()
        self.assertEqual(r.status_code, 201, r.content)
        self.notify.assert_called_once()
        rows = self.mine()
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]['month'], rows[0]['year']), (12, 2026))
        url = rows[0]['file']
        self.assertIn('/files/', url)
        path = '/files/' + url.split('/files/', 1)[1]
        from rest_framework_simplejwt.tokens import AccessToken

        def get(u):  # Authorization: Bearer <access token>, exactly what the mobile app sends
            return APIClient(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(u)}').get(path)
        resp = get(self.user)
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(b''.join(resp.streaming_content).startswith(b'%PDF'))
        # a coworker cannot, an admin of the company can, nobody signed out can
        self.assertEqual(get(self.user2).status_code, 403)
        self.assertEqual(get(self.admin).status_code, 200)
        self.assertEqual(APIClient().get(path).status_code, 401)
        self.assertEqual(self.mine(self.user2), [])

    def test_year_filter(self):
        self.push(month=11, year=2025)
        self.push(month=1, year=2026)
        self.assertEqual([r['year'] for r in self.mine(year=2026)], [2026])
        self.assertEqual(len(self.mine()), 2)
        self.assertEqual([(r['month'], r['year']) for r in self.mine()], [(1, 2026), (11, 2025)])

    def test_republish_replaces_file_and_does_not_notify_twice(self):
        self.push()
        self.push(pdf_base64=base64.b64encode(PDF + b'\n% v2').decode())
        self.assertEqual(Payslip.objects.filter(employee=self.emp).count(), 1)
        self.assertEqual(self.notify.call_count, 1)
        with Payslip.objects.get().file.open('rb') as f:
            self.assertTrue(f.read().endswith(b'% v2'))

    def test_withdraw_hides_and_republish_notifies(self):
        self.push()
        r = self.push(status='cancelled')
        self.assertEqual(r.data['status'], 'withdrawn')
        self.assertEqual(self.mine(), [])
        self.push()
        self.assertEqual(len(self.mine()), 1)
        self.assertEqual(self.notify.call_count, 2)

    def test_replaces_old_hrms_payslip_for_same_month(self):
        Payslip.objects.create(employee=self.emp, company=self.company, payslip_id='OLD-1', month=12, year=2026, status='Published')
        self.push()
        self.assertEqual([r['payslip_id'] for r in self.mine()], ['PAYROLL-%d-202612' % self.emp.pk])

    def test_bad_input_rejected(self):
        self.assertEqual(self.push(month=13).status_code, 400)
        self.assertEqual(self.push(month=0).status_code, 400)
        self.assertEqual(self.push(pdf_base64=base64.b64encode(b'not a pdf').decode()).status_code, 400)
        self.assertEqual(self.push(pdf_base64='%%%').status_code, 400)
        self.assertEqual(self.push(employee_id=self.outsider.pk).status_code, 400)
        self.assertEqual(Payslip.objects.count(), 0)

    def test_filename_cannot_escape_folder(self):
        r = self.push(filename='../../secrets/evil')
        self.assertEqual(r.status_code, 201)
        name = Payslip.objects.get().file.name
        self.assertTrue(name.startswith('payslips/') and '..' not in name and name.endswith('.pdf'), name)

    def test_key_required_and_revocable(self):
        anon = APIClient()
        self.assertEqual(anon.post('/payroll-bridge/v1/payslips/', {}, format='json').status_code, 401)
        ApiClient.objects.get().revoke()
        self.assertEqual(self.push().status_code, 401)


class RequestProgressTests(TestCase):
    """What an employee sees about the decision and payment of loans and expense claims."""

    def setUp(self):
        from app.models import LoanApplication, LoanCategory, ReimbursementRequest
        self.company = Company.objects.create(name='C', address='a', email='c@x.com', phone_number='1')
        self.user = UserRegister.objects.create_user(username='e', email='e@x.com', password='x', role='employee', company=self.company)
        self.emp = Employee.objects.create(company=self.company, user=self.user, email='e@x.com', employee_id='E1', first_name='E')
        kind = LoanCategory.objects.create(company=self.company, name='Personal', max_loan_limit=100000)
        self.loans = [LoanApplication.objects.create(employee=self.user, category=kind, requested_amount=1000, repayment_months=10,
                                                     interest_rate=0, emi_amount=100) for _ in range(3)]
        self.claims = [ReimbursementRequest.objects.create(company=self.company, employee=self.emp, amount=10, description='x',
                                                           custom_category='Travel') for _ in range(3)]
        _, key = ApiClient.issue(self.company.id, 'k')
        self.payroll = APIClient()
        self.payroll.credentials(HTTP_AUTHORIZATION=f'Bearer {key}')

    def rows(self, path):
        c = APIClient()
        c.force_authenticate(self.user)
        r = c.get(path, {'mine': 'true'})
        self.assertEqual(r.status_code, 200, r.content[:200])
        return {x['id']: x for x in (r.data['results'] if isinstance(r.data, dict) else r.data)}

    def test_steps_follow_payroll(self):
        from django.utils import timezone
        from payroll_bridge.models import LoanPayrollStatus, ReimbursementPayrollStatus
        today, now = timezone.localdate(), timezone.now()
        a, b, _ = self.loans
        LoanPayrollStatus.objects.create(loan_id=a.pk, payroll_status='approved', decided_at=now)
        LoanPayrollStatus.objects.create(loan_id=b.pk, payroll_status='disbursed', decided_at=now, disbursed_at=today)
        ReimbursementPayrollStatus.objects.create(request_id=self.claims[0].pk, payroll_status='paid', decided_at=now, paid_at=today)
        day = today.isoformat()
        none = {'decided_on': None, 'paid': False, 'paid_on': None}
        got = self.rows('/app/loan-applications/')
        self.assertEqual([got[x.pk]['progress'] for x in self.loans], [
            {'decided_on': day, 'paid': False, 'paid_on': None}, {'decided_on': day, 'paid': True, 'paid_on': day}, none])
        got = self.rows('/app/reimbursement-requests/')
        self.assertEqual([got[x.pk]['progress'] for x in self.claims], [{'decided_on': day, 'paid': True, 'paid_on': day}, none, none])
