"""Performance and learning rules: who may do what, and that nobody can score or approve themselves."""
import tempfile
from datetime import datetime, time, timedelta
from decimal import Decimal
from io import BytesIO
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from app.models import Company, Department, Employee, UserRegister
from employee.models import *
from employee.tasks import sync_appraisal_cycle_statuses


class World(TestCase):
    def setUp(self):
        self.c1, self.c2 = (Company.objects.create(name=n, address='a', email=f'{n}@x.com', phone_number=n) for n in ('C1', 'C2'))
        self.dept = Department.objects.create(company=self.c1, department_name='Sales')
        self.boss = self.person('boss', self.c1)
        self.ann = self.person('ann', self.c1, reporting_manager=self.boss, basic_salary=Decimal('1000'))
        self.bob = self.person('bob', self.c1, reporting_manager=self.boss)
        self.out = self.person('out', self.c2)
        self.hr = self.person('hr', self.c1, role='admin')
        self.hr2 = self.person('hr2', self.c2, role='admin')
        self.today = timezone.localdate()

    def person(self, name, company, role='employee', **kw):
        u = UserRegister.objects.create_user(username=name, email=f'{name}@x.com', password='x', role=role, company=company)
        e = Employee.objects.filter(user=u).first() or Employee(user=u, company=company)
        for k, v in {'employee_id': name, 'first_name': name, 'email': u.email, 'company': company, 'department': self.dept if company == self.c1 else None, **kw}.items():
            setattr(e, k, v)
        e.save()
        return e

    def call(self, who, method, path, body=None, fmt='json'):
        api = APIClient()
        if who:
            api.force_authenticate(UserRegister.objects.get(pk=who.user_id))
        return getattr(api, method)(f'/employee/{path}', body, format=fmt) if body is not None else getattr(api, method)(f'/employee/{path}')

    def want(self, code, who, method, path, body=None, fmt='json'):
        r = self.call(who, method, path, body, fmt)
        self.assertEqual(r.status_code, code, (method, path, getattr(r, 'data', '')))
        return getattr(r, 'data', None)

    def rows(self, who, path):
        d = self.want(200, who, 'get', path)
        return d['results'] if isinstance(d, dict) and 'results' in d else d


class PerformanceTests(World):
    def setUp(self):
        super().setUp()
        end = timezone.make_aware(datetime.combine(self.today + timedelta(days=10), time(18)))
        self.cycle = AppraisalCycle.objects.create(company=self.c1, name='Now', status='active', start_date=self.today - timedelta(days=5), end_date=self.today + timedelta(days=30),
                                                   self_appraisal_deadline=end, manager_eval_deadline=end, peer_deadline=end)
        self.q = {r: AppraisalQuestion.objects.create(cycle=self.cycle, question_text=r, role_type=r) for r in ('self', 'manager', 'peer', 'hr')}
        self.kra = KRAMaster.objects.create(company=self.c1, title='Sell')

    def review(self, who, target, role, rating=4, code=200, **kw):
        return self.want(code, who, 'post', 'appraisal-evaluations/submit_feedback/', {
            'target_employee_id': target.id, 'cycle_id': self.cycle.id, 'role_type': role, 'answers': [{'question_id': self.q[role].id, 'rating_score': rating}], **kw})

    def test_peer_reviewer_stays_anonymous(self):
        self.full_review()
        names = lambda who, path='appraisal-evaluations/?mine=true': {a['submitted_by_name'] for e in self.rows(who, path) for a in e['answers'] if a['role_type'] == 'peer'}
        self.assertEqual(names(self.ann), {None})
        self.assertNotEqual(names(self.hr, 'appraisal-evaluations/?all_evaluations=true'), {None})

    def full_review(self):
        MultiRaterMapping.objects.create(cycle=self.cycle, employee=self.ann, reviewer=self.bob)
        self.review(self.ann, self.ann, 'self')
        self.review(self.bob, self.ann, 'peer')
        self.review(self.boss, self.ann, 'manager')
        self.review(self.hr, self.ann, 'hr')
        return AppraisalEvaluation.objects.get(employee=self.ann)

    def test_setup_is_for_admins_of_the_company(self):
        band = SalaryHikeConfig.objects.create(cycle=self.cycle, min_rating=3, max_rating=5, recommended_hike_percentage=10)
        for path, body in (('kra-master/', {'title': 'x'}), ('kpi-master/', {'name': 'x'}), ('appraisal-cycles/', {}), ('appraisal-questions/', {}), ('salary-hike-config/', {}), ('multirater/', {})):
            self.want(403, self.ann, 'post', path, body)
        self.want(403, self.ann, 'get', 'salary-hike-config/')
        self.want(403, self.ann, 'delete', f'appraisal-cycles/{self.cycle.id}/')
        for path in (f'appraisal-cycles/{self.cycle.id}/', f'kra-master/{self.kra.id}/', f'salary-hike-config/{band.id}/', f'appraisal-questions/{self.q["self"].id}/'):
            self.want(404, self.hr2, 'delete', path)
        self.want(400, self.hr2, 'post', 'appraisal-questions/', {'cycle': self.cycle.id, 'question_text': 'x'})
        self.want(403, self.ann, 'get', 'performance-dashboard/')
        self.want(403, self.ann, 'get', 'all-employees-list/')
        self.assertEqual({e['id'] for e in self.want(200, self.hr, 'get', 'all-employees-list/')}, {self.ann.id, self.bob.id, self.boss.id})
        self.assertEqual({q['role_type'] for q in self.rows(self.ann, 'appraisal-questions/')}, {'self', 'manager', 'peer'})
        self.want(401, None, 'get', 'appraisal-cycles/')

    def test_profile_is_private(self):
        self.want(403, self.bob, 'get', f'performance-profile/{self.ann.id}/')
        self.want(404, self.hr2, 'get', f'performance-profile/{self.ann.id}/')
        self.want(200, self.ann, 'get', f'performance-profile/{self.ann.id}/?start_date=2026-01-01&end_date=2026-12-31')
        self.want(400, self.ann, 'get', f'performance-profile/{self.ann.id}/?start_date=2026-02-31')
        self.want(200, self.hr, 'get', f'performance-profile/{self.ann.id}/')
        self.want(200, self.ann, 'get', 'performance-dashboard/my/')

    def test_only_real_reviewers_can_review(self):
        self.review(self.bob, self.ann, 'self', code=403)
        self.review(self.bob, self.ann, 'manager', code=403)
        self.review(self.bob, self.ann, 'peer', code=403)
        self.review(self.bob, self.ann, 'hr', code=403)
        self.review(self.hr, self.hr, 'hr', code=403)
        self.review(self.hr, self.out, 'hr', code=404)
        self.review(self.ann, self.ann, 'self', rating=99, code=400)
        self.review(self.ann, self.ann, 'self', rating=None, code=400)
        self.review(self.ann, self.ann, 'self')
        self.review(self.ann, self.ann, 'self', rating=5, code=400)
        ev = self.full_review_after_self()
        self.assertEqual((ev.status, float(ev.self_overall_rating), float(ev.hr_overall_rating)), ('completed', 4.0, 4.0))

    def full_review_after_self(self):
        self.review(self.hr, self.ann, 'hr')
        self.review(self.boss, self.ann, 'manager')  # a later manager review must not reopen a completed appraisal
        return AppraisalEvaluation.objects.get(employee=self.ann)

    def test_yes_counts_as_full_marks_and_scales_convert(self):
        AppraisalQuestion.objects.create(cycle=self.cycle, question_text='yes?', role_type='self', question_type='yes_no')
        AppraisalQuestion.objects.filter(pk=self.q['self'].pk).update(max_score=10)
        yes = AppraisalQuestion.objects.get(question_type='yes_no')
        self.want(200, self.ann, 'post', 'appraisal-evaluations/submit_feedback/', {'target_employee_id': self.ann.id, 'cycle_id': self.cycle.id, 'role_type': 'self',
                  'answers': [{'question_id': self.q['self'].id, 'rating_score': 6}, {'question_id': yes.id, 'rating_score': 1}]})
        self.assertEqual(float(AppraisalEvaluation.objects.get(employee=self.ann).self_overall_rating), 4.0)

    def test_draft_then_submit_self_appraisal(self):
        ev = self.want(201, self.ann, 'post', 'appraisal-evaluations/', {'cycle': self.cycle.id, 'status': 'completed'})
        self.assertEqual(ev['status'], 'draft')
        self.assertNotIn('recommended_hike', ev)
        url = f'appraisal-evaluations/{ev["id"]}/'
        self.want(405, self.ann, 'patch', url, {'status': 'completed'})
        self.want(405, self.ann, 'delete', url)
        self.want(404, self.bob, 'get', url)
        self.want(400, self.ann, 'post', url + 'save_answers/', {'answers': [{'question_id': self.q['hr'].id, 'rating_score': 5}]})
        self.want(400, self.ann, 'post', url + 'save_answers/', {'answers': [], 'submit': True})
        answer = {'answers': [{'question_id': self.q['self'].id, 'rating_score': 3}]}
        self.assertEqual(self.want(200, self.ann, 'post', url + 'save_answers/', answer)['status'], 'draft')
        self.assertEqual(self.want(200, self.ann, 'post', url + 'save_answers/', {**answer, 'submit': True})['status'], 'submitted_self')
        self.want(409, self.ann, 'post', url + 'save_answers/', answer)

    def test_hike_once_and_only_when_complete(self):
        SalaryHikeConfig.objects.create(cycle=self.cycle, min_rating=3, max_rating=5, recommended_hike_percentage=10)
        self.want(403, self.ann, 'post', 'appraisal-evaluations/apply_salary_hike/', {'cycle_id': self.cycle.id})
        self.want(404, self.hr2, 'post', 'appraisal-evaluations/apply_salary_hike/', {'cycle_id': self.cycle.id})
        self.review(self.ann, self.ann, 'self')
        go = lambda: self.want(200, self.hr, 'post', 'appraisal-evaluations/apply_salary_hike/', {'cycle_id': self.cycle.id})['results'][0]
        self.assertIn('Waiting for', go()['reason'])
        MultiRaterMapping.objects.create(cycle=self.cycle, employee=self.ann, reviewer=self.bob)
        for who, role in ((self.bob, 'peer'), (self.boss, 'manager'), (self.hr, 'hr')):
            self.review(who, self.ann, role)
        self.assertEqual(go()['new_basic'], 1100.0)
        self.assertIn('already applied', go()['reason'])
        self.ann.refresh_from_db()
        self.assertEqual(self.ann.basic_salary, Decimal('1100.00'))
        row = self.rows(self.hr, 'appraisal-evaluations/?all_evaluations=true')[0]
        self.assertEqual((row['hike_percent'], row['waiting_for']), ('10.00', []))

    def test_hike_left_to_payroll(self):
        from payroll_bridge.models import EmployeePayrollInfo
        SalaryHikeConfig.objects.create(cycle=self.cycle, min_rating=3, max_rating=5, recommended_hike_percentage=10)
        self.full_review()
        EmployeePayrollInfo.objects.create(employee_id=self.ann.id, salary_from_payroll=True)
        r = self.want(200, self.hr, 'post', 'appraisal-evaluations/apply_salary_hike/', {'cycle_id': self.cycle.id})['results'][0]
        self.assertIn('Payroll', r['reason'])

    def test_extension_matches_deadline_and_needs_an_admin(self):
        day = lambda d: f'{d}T23:59:00'
        until = self.today + timedelta(days=20)
        body = {'cycle': self.cycle.id, 'employee': self.bob.id, 'requester': self.bob.id, 'original_deadline': day(timezone.localdate(self.cycle.self_appraisal_deadline)),
                'extended_deadline': day(until), 'reason': 'x', 'status': 'approved'}
        ext = self.want(201, self.ann, 'post', 'appraisal-extensions/', body)
        self.assertEqual((ext['status'], ext['employee']), ('pending', self.ann.id))
        self.want(400, self.ann, 'post', 'appraisal-extensions/', body)
        self.want(400, self.bob, 'post', 'appraisal-extensions/', {**body, 'extended_deadline': day(self.today + timedelta(days=60))})
        self.want(403, self.ann, 'patch', f'appraisal-extensions/{ext["id"]}/approve/', {})
        self.want(403, self.ann, 'patch', f'appraisal-extensions/{ext["id"]}/', {'status': 'approved'})
        self.want(404, self.hr2, 'patch', f'appraisal-extensions/{ext["id"]}/approve/', {})
        self.want(200, self.hr, 'patch', f'appraisal-extensions/{ext["id"]}/approve/', {})
        self.want(409, self.hr, 'patch', f'appraisal-extensions/{ext["id"]}/reject/', {})
        with mock.patch('django.utils.timezone.now', return_value=timezone.now() + timedelta(days=15)):
            sync_appraisal_cycle_statuses()
            self.cycle.refresh_from_db()
            self.assertEqual(self.cycle.status, 'active')
            self.review(self.bob, self.bob, 'self', code=400)
            self.review(self.ann, self.ann, 'self')

    def test_cycle_opens_and_closes_on_time(self):
        empty = AppraisalCycle.objects.create(company=self.c1, name='Empty', status='draft', start_date=self.today, end_date=self.today + timedelta(days=9), self_appraisal_deadline=timezone.now(), manager_eval_deadline=timezone.now())
        ready = AppraisalCycle.objects.create(company=self.c1, name='Ready', status='draft', start_date=self.today, end_date=self.today + timedelta(days=9), self_appraisal_deadline=timezone.now(), manager_eval_deadline=timezone.now())
        AppraisalQuestion.objects.create(cycle=ready, question_text='q', role_type='self')
        sync_appraisal_cycle_statuses()
        status = lambda c: AppraisalCycle.objects.get(pk=c.pk).status
        self.assertEqual((status(empty), status(ready)), ('draft', 'active'))
        with mock.patch('django.utils.timezone.now', return_value=timezone.now() + timedelta(days=15)):
            sync_appraisal_cycle_statuses()  # every deadline has passed, but HR still has to finish
            self.assertEqual(status(self.cycle), 'active')
            self.review(self.hr, self.ann, 'hr')
        with mock.patch('django.utils.timezone.now', return_value=timezone.now() + timedelta(days=32)):
            sync_appraisal_cycle_statuses()
            self.assertEqual(status(self.cycle), 'completed')

    def test_kra_rules(self):
        mine = self.want(201, self.ann, 'post', 'employee-kra/', {'employee': self.ann.id, 'kra_master': self.kra.id, 'weightage': 60, 'reviewer': self.bob.id})
        self.assertEqual((mine['reviewer'], mine['self_mapped']), (self.boss.id, True))
        other = KRAMaster.objects.create(company=self.c1, title='B')
        self.want(400, self.ann, 'post', 'employee-kra/', {'employee': self.ann.id, 'kra_master': self.kra.id, 'weightage': 10})
        self.want(400, self.ann, 'post', 'employee-kra/', {'employee': self.ann.id, 'kra_master': other.id, 'weightage': 50})
        self.want(400, self.ann, 'post', 'employee-kra/', {'employee': self.ann.id, 'kra_master': other.id, 'weightage': -50})
        self.want(403, self.ann, 'post', 'employee-kra/', {'employee': self.bob.id, 'kra_master': other.id, 'weightage': 50})
        self.want(403, self.ann, 'patch', f'employee-kra/{mine["id"]}/', {'weightage': 10})
        self.want(200, self.hr, 'patch', f'employee-kra/{mine["id"]}/', {'weightage': 100})
        self.want(400, self.hr, 'patch', f'employee-kra/{mine["id"]}/', {'weightage': 101})
        given = self.want(201, self.hr, 'post', 'employee-kra/', {'employee': self.bob.id, 'kra_master': other.id, 'weightage': 50, 'reviewer': self.boss.id})
        self.want(403, self.bob, 'delete', f'employee-kra/{given["id"]}/')
        score = {'employee_kra': mine['id'], 'score': 5}
        self.want(403, self.ann, 'post', 'kra-evaluations/', score)
        self.want(403, self.bob, 'post', 'kra-evaluations/', score)
        self.want(400, self.hr2, 'post', 'kra-evaluations/', score)
        self.want(201, self.boss, 'post', 'kra-evaluations/', score)
        self.want(200, self.boss, 'post', 'kra-evaluations/', {**score, 'score': 4})
        self.want(403, self.ann, 'post', 'kra-evaluations/', score)
        self.want(409, self.ann, 'delete', f'employee-kra/{mine["id"]}/')
        self.want(409, self.hr, 'delete', f'kra-master/{self.kra.id}/')
        self.assertEqual(len(self.rows(self.bob, f'employee-kra/?employee_id={self.ann.id}')), 0)

    def test_feedback_rules(self):
        note = self.want(201, self.bob, 'post', 'continuous-feedback/', {'receiver': self.ann.id, 'sender': self.boss.id, 'feedback_text': 'hi', 'rating': 4})
        self.assertEqual(note['sender'], self.bob.id)
        self.want(400, self.bob, 'post', 'continuous-feedback/', {'receiver': self.out.id, 'feedback_text': 'hi'})
        self.want(400, self.bob, 'post', 'continuous-feedback/', {'receiver': self.ann.id, 'feedback_text': 'hi', 'rating': 50})
        url = f'continuous-feedback/{note["id"]}/'
        self.want(403, self.ann, 'patch', url, {'rating': 5})
        self.want(403, self.ann, 'delete', url)
        self.want(200, self.ann, 'patch', url, {'acknowledged': True})
        self.want(403, self.bob, 'patch', url, {'acknowledged': False})
        self.assertEqual(self.rows(self.boss, f'continuous-feedback/?receiver={self.ann.id}'), [])
        self.want(200, self.bob, 'patch', url, {'visibility': 'team'})
        self.assertEqual(len(self.rows(self.boss, f'continuous-feedback/?receiver={self.ann.id}')), 1)
        self.assertEqual(self.rows(self.out, 'continuous-feedback/'), [])

    def test_cycle_and_question_safety(self):
        base = {'name': 'N', 'start_date': str(self.today), 'end_date': str(self.today + timedelta(days=9)), 'self_appraisal_deadline': f'{self.today}T10:00', 'manager_eval_deadline': f'{self.today}T10:00'}
        self.want(400, self.hr, 'post', 'appraisal-cycles/', {**base, 'end_date': str(self.today - timedelta(days=1))})
        self.want(400, self.hr, 'post', 'appraisal-cycles/', {**base, 'self_appraisal_deadline': '2030-01-01T10:00'})
        new = self.want(201, self.hr, 'post', 'appraisal-cycles/', base)
        self.assertEqual(AppraisalCycle.objects.get(pk=new['id']).company_id, self.c1.id)
        self.want(204, self.hr, 'delete', f'appraisal-cycles/{new["id"]}/')
        self.review(self.ann, self.ann, 'self')
        self.want(409, self.hr, 'delete', f'appraisal-cycles/{self.cycle.id}/')
        self.want(409, self.hr, 'delete', f'appraisal-questions/{self.q["self"].id}/')
        self.want(400, self.hr, 'patch', f'appraisal-questions/{self.q["self"].id}/', {'max_score': 3})
        self.want(200, self.hr, 'patch', f'appraisal-questions/{self.q["self"].id}/', {'max_score': 5})
        band = {'cycle': self.cycle.id, 'min_rating': 1, 'max_rating': 3, 'recommended_hike_percentage': 5}
        one = self.want(201, self.hr, 'post', 'salary-hike-config/', band)
        self.want(400, self.hr, 'post', 'salary-hike-config/', {**band, 'min_rating': 2, 'max_rating': 4})
        self.want(201, self.hr, 'post', 'salary-hike-config/', {**band, 'min_rating': 3, 'max_rating': 5})
        self.want(200, self.hr, 'patch', f'salary-hike-config/{one["id"]}/', {'recommended_hike_percentage': 6})

    def test_reviewers_and_hr_page(self):
        pair = {'employee': self.ann.id, 'reviewer': self.bob.id, 'cycle': self.cycle.id}
        m = self.want(201, self.hr, 'post', 'multirater/', pair)
        self.want(400, self.hr, 'post', 'multirater/', pair)
        self.want(400, self.hr, 'post', 'multirater/', {**pair, 'reviewer': self.out.id})
        self.assertEqual(self.rows(self.ann, 'multirater/'), [])
        self.assertEqual({t['relation'] for t in self.want(200, self.bob, 'get', 'appraisal-evaluations/my_feedback_targets/')['targets']}, {'self', 'peer'})
        self.review(self.bob, self.ann, 'peer')
        self.want(409, self.hr, 'delete', f'multirater/{m["id"]}/')
        self.want(403, self.ann, 'get', 'hr-direct-appraisal/')
        body = {'employee_id': self.ann.id, 'answers': [{'question_id': self.q['hr'].id, 'rating_score': 5}]}
        self.want(200, self.hr, 'post', 'hr-direct-appraisal/', body)
        self.want(400, self.hr, 'post', 'hr-direct-appraisal/', body)
        self.assertTrue(self.want(200, self.hr, 'get', f'hr-direct-appraisal/?employee_id={self.ann.id}')['is_completed'])
        self.want(400, self.hr2, 'get', 'hr-direct-appraisal/')

    def test_kra_tasks_and_backfill(self):
        k = EmployeeKRA.objects.create(employee=self.ann, kra_master=self.kra, weightage=10)
        body = {'employee_id': self.ann.id, 'kra_id': k.id, 'title': 't', 'deadline': '2030-01-01'}
        self.want(403, self.ann, 'post', 'kra-tasks/', body)
        self.want(400, self.boss, 'post', 'kra-tasks/', {**body, 'deadline': 'soon'})
        self.want(201, self.boss, 'post', 'kra-tasks/', body)
        self.assertEqual(len(self.want(200, self.ann, 'get', f'kra-tasks/?employee_id={self.ann.id}')), 1)
        self.want(403, self.bob, 'get', f'kra-tasks/?employee_id={self.ann.id}')
        KRAMaster.objects.update(company=None)
        call_command('backfill_company', verbosity=0)
        self.assertEqual(KRAMaster.objects.get().company_id, self.c1.id)


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class LearningTests(World):
    def setUp(self):
        super().setUp()
        self.course = Course.objects.create(company=self.c1, created_by=self.hr, title='Safety', status='published')
        self.lesson = CourseContent.objects.create(course=self.course, title='L1')
        self.quiz = Assessment.objects.create(course=self.course, title='Q', pass_marks=60, max_attempts=2)
        self.q1 = AssessmentQuestion.objects.create(assessment=self.quiz, question_text='1+1', options=['2', '3'], correct_answer='2')
        self.join = Enrollment.objects.create(employee=self.ann, course=self.course)

    def attempt(self, answer, code=201, who=None, **kw):
        with mock.patch('app.utils.generate_certificate_pdf', return_value=BytesIO(b'%PDF')):
            return self.want(code, who or self.ann, 'post', 'assessment-attempts/', {'assessment': self.quiz.id, 'enrollment': self.join.id, 'answers': [{'question': self.q1.id, 'answer': answer}], **kw})

    def finish_lessons(self):
        self.want(201, self.ann, 'post', 'lesson-progresses/', {'enrollment': self.join.id, 'content': self.lesson.id})

    def test_catalogue_is_admin_only_and_per_company(self):
        draft = Course.objects.create(company=self.c1, title='Draft')
        for path, body in (('courses/', {'title': 'x'}), ('course-categories/', {'name': 'x'}), ('course-contents/', {'course': self.course.id, 'title': 'x'}), ('assessments/', {'course': self.course.id, 'title': 'x'}),
                           ('assessment-questions/', {}), ('certificates/', {}), ('compliance-assignments/', {}), ('training-sessions/', {}), ('session-attendances/', {}), ('assignments/', {}), ('learning-paths/', {'title': 'x'}), ('certificate-signatures/', {})):
            self.want(403, self.ann, 'post', path, body)
        self.want(403, self.ann, 'get', 'lms-dashboard/')
        self.want(403, self.ann, 'get', 'employee-options/')
        self.want(200, self.hr, 'get', 'lms-dashboard/')
        self.assertEqual([c['id'] for c in self.rows(self.bob, 'courses/')], [self.course.id])
        self.assertEqual({c['id'] for c in self.rows(self.hr, 'courses/')}, {self.course.id, draft.id})
        self.assertEqual(self.rows(self.hr2, 'courses/'), [])
        self.assertEqual(self.rows(self.out, f'course-contents/?course_id={self.course.id}'), [])
        self.want(400, self.hr2, 'post', 'course-contents/', {'course': self.course.id, 'title': 'x'})
        self.want(409, self.hr, 'delete', f'courses/{self.course.id}/')
        cat = CourseCategory.objects.create(name='Cat')
        Course.objects.filter(pk=self.course.pk).update(category=cat)
        self.want(403, self.hr2, 'patch', f'course-categories/{cat.id}/', {'name': 'Mine'})
        self.want(409, self.hr, 'delete', f'course-categories/{cat.id}/')
        Employee.objects.filter(pk=self.hr.pk).delete()  # the course must survive its author leaving
        self.assertEqual(len(self.rows(self.bob, 'courses/')), 1)

    def test_quiz_is_marked_on_the_server(self):
        self.assertNotIn('correct_answer', self.rows(self.ann, f'assessment-questions/?assessment_id={self.quiz.id}')[0])
        self.assertIn('correct_answer', self.rows(self.hr, f'assessment-questions/?assessment_id={self.quiz.id}')[0])
        self.attempt('2', 400)  # lessons first
        self.finish_lessons()
        self.want(400, self.ann, 'post', 'assessment-attempts/', {'assessment': self.quiz.id, 'score': 100, 'is_passed': True})
        bad = self.attempt('3', score=100, is_passed=True)
        self.assertEqual((float(bad['score']), bad['is_passed'], bad['answers'][0]['correct_answer']), (0.0, False, None))
        self.want(405, self.ann, 'patch', f'assessment-attempts/{bad["id"]}/', {'is_passed': True})
        self.want(405, self.ann, 'delete', f'assessment-attempts/{bad["id"]}/')
        self.attempt('2', 400, who=self.bob)
        self.assertEqual(Certificate.objects.count(), 0)
        ComplianceAssignment.objects.create(course=self.course, employee=self.ann, due_date=self.today)
        good = self.attempt(' 2 ')
        self.assertTrue(good['is_passed'])
        self.assertEqual(Certificate.objects.filter(employee=self.ann).count(), 1)
        self.join.refresh_from_db()
        self.assertEqual((self.join.status, self.join.progress_percentage, ComplianceAssignment.objects.get().status), ('completed', 100, 'completed'))
        self.attempt('2', 400)
        self.assertEqual(self.rows(self.bob, 'assessment-answers/'), [])

    def test_required_training(self):
        body = lambda e: {'employee': e.id, 'course': self.course.id, 'due_date': str(self.today + timedelta(days=5)), 'status': 'completed'}
        r = self.want(201, self.hr, 'post', 'compliance-assignments/', body(self.bob))
        self.assertEqual((r['status'], Enrollment.objects.get(employee=self.bob).status), ('pending', 'enrolled'))
        self.want(400, self.hr, 'post', 'compliance-assignments/', body(self.bob))
        self.want(400, self.hr, 'post', 'compliance-assignments/', body(self.out))
        self.want(403, self.bob, 'patch', f'compliance-assignments/{r["id"]}/', {'status': 'completed'})
        Enrollment.objects.filter(pk=self.join.pk).update(status='completed')
        self.assertEqual(self.want(201, self.hr, 'post', 'compliance-assignments/', body(self.ann))['status'], 'completed')
        draft = Course.objects.create(company=self.c1, title='D')
        self.want(400, self.hr, 'post', 'compliance-assignments/', {**body(self.ann), 'course': draft.id})
        self.want(400, self.hr, 'post', 'course-contents/', {'course': draft.id, 'title': 'Empty', 'content_type': 'pdf'})
        self.want(400, self.hr, 'post', 'course-contents/', {'course': draft.id, 'title': 'Bad', 'content_type': 'link', 'external_url': 'javascript:alert(1)'})
        self.want(201, self.hr, 'post', 'course-contents/', {'course': draft.id, 'title': 'Ok', 'content_type': 'link', 'external_url': 'https://example.com'})

    def test_attempt_limit(self):
        self.finish_lessons()
        self.attempt('3')
        self.assertEqual(self.attempt('3')['answers'][0]['correct_answer'], '2')
        self.attempt('2', 400)

    def test_question_needs_a_valid_answer(self):
        base = {'assessment': self.quiz.id, 'question_text': 'x', 'question_type': 'mcq', 'options': ['a', 'b'], 'marks': 1}
        self.want(400, self.hr, 'post', 'assessment-questions/', {**base, 'correct_answer': 'c'})
        self.want(400, self.hr, 'post', 'assessment-questions/', base)
        self.want(201, self.hr, 'post', 'assessment-questions/', {**base, 'correct_answer': 'a'})

    def test_enrolment_needs_approval(self):
        self.want(400, self.bob, 'post', 'enrollments/', {'course': self.course.id})
        self.want(405, self.ann, 'patch', f'enrollments/{self.join.id}/', {'status': 'completed'})
        self.want(403, self.ann, 'delete', f'enrollments/{self.join.id}/')
        self.want(403, self.bob, 'post', 'lesson-progresses/', {'enrollment': self.join.id, 'content': self.lesson.id})
        ComplianceAssignment.objects.create(course=self.course, employee=self.bob, due_date=self.today)
        self.want(201, self.bob, 'post', 'enrollments/', {'course': self.course.id})
        other = CourseContent.objects.create(course=Course.objects.create(company=self.c1, title='Other', status='published'), title='x')
        self.want(400, self.ann, 'post', 'lesson-progresses/', {'enrollment': self.join.id, 'content': other.id})

    def test_nobody_approves_their_own_request(self):
        r = self.want(201, self.bob, 'post', 'training-requests/', {'course': self.course.id, 'admin_status': 'approved', 'manager_status': 'approved', 'budget_status': 'approved'})
        self.assertEqual((r['final_status'], r['budget_status']), ('pending', 'not_required'))
        self.want(400, self.bob, 'post', 'training-requests/', {'course': self.course.id})
        self.want(400, self.ann, 'post', 'training-requests/', {'course': self.course.id})
        self.want(400, self.bob, 'post', 'training-requests/', {})
        url = f'training-requests/{r["id"]}/'
        self.want(403, self.bob, 'patch', url, {'manager_status': 'approved'})
        self.want(403, self.boss, 'patch', url, {'admin_status': 'approved'})
        self.want(404, self.hr2, 'patch', url, {'admin_status': 'approved'})
        self.want(404, self.ann, 'patch', url, {'manager_status': 'approved'})
        self.want(200, self.boss, 'patch', url, {'manager_status': 'approved', 'manager_remarks': 'ok'})
        self.assertEqual(Enrollment.objects.get(employee=self.bob).status, 'enrolled')
        self.want(400, self.boss, 'patch', url, {'manager_status': 'rejected'})
        self.want(200, self.hr, 'patch', url, {'admin_status': 'rejected'})  # the admin has the last word
        self.assertEqual(Enrollment.objects.get(employee=self.bob).status, 'cancelled')
        self.assertEqual(self.rows(self.hr, 'training-requests/?status=approved'), [])
        self.assertEqual(len(self.rows(self.hr, 'training-requests/?status=rejected')), 1)
        self.want(400, self.hr, 'patch', url, {'admin_status': 'approved'})
        self.want(403, self.bob, 'delete', url)
        again = self.want(201, self.bob, 'post', 'training-requests/', {'course': self.course.id})
        self.want(200, self.hr, 'patch', f'training-requests/{again["id"]}/', {'admin_status': 'approved'})
        self.assertEqual(Enrollment.objects.get(employee=self.bob).status, 'enrolled')

    def test_nobody_grades_their_own_work(self):
        a = Assignment.objects.create(course=self.course, title='A', due_date=timezone.now() + timedelta(days=1), max_marks=10)
        f = lambda: SimpleUploadedFile('w.txt', b'x')
        s = self.want(201, self.ann, 'post', 'assignment-submissions/', {'assignment': a.id, 'submitted_file': f(), 'marks_obtained': 10, 'status': 'graded'}, 'multipart')
        self.assertEqual((s['status'], s['marks_obtained']), ('submitted', None))
        url = f'assignment-submissions/{s["id"]}/'
        s = self.want(200, self.ann, 'patch', url, {'submitted_file': f(), 'marks_obtained': 10, 'status': 'graded'}, 'multipart')
        self.assertEqual((s['status'], s['marks_obtained']), ('submitted', None))
        self.want(400, self.ann, 'post', 'assignment-submissions/', {'assignment': a.id, 'submitted_file': f()}, 'multipart')
        self.want(400, self.bob, 'post', 'assignment-submissions/', {'assignment': a.id, 'submitted_file': f()}, 'multipart')
        self.want(400, self.hr, 'patch', url, {'marks_obtained': 11})
        self.want(200, self.hr, 'patch', url, {'marks_obtained': 9})
        self.want(400, self.ann, 'patch', url, {'submitted_file': f()}, 'multipart')

    def test_reviews_wishlist_certificates(self):
        self.want(400, self.ann, 'post', 'course-reviews/', {'course': self.course.id, 'rating': 5})
        Enrollment.objects.filter(pk=self.join.pk).update(status='completed')
        self.want(400, self.ann, 'post', 'course-reviews/', {'course': self.course.id, 'rating': 9})
        rv = self.want(201, self.ann, 'post', 'course-reviews/', {'course': self.course.id, 'rating': 5})
        self.want(403, self.hr, 'patch', f'course-reviews/{rv["id"]}/', {'rating': 1})
        self.want(201, self.bob, 'post', 'course-wishlists/', {'course': self.course.id})
        self.want(400, self.bob, 'post', 'course-wishlists/', {'course': self.course.id})
        self.want(400, self.out, 'post', 'course-wishlists/', {'course': self.course.id})
        body = {'employee': self.ann.id, 'certificate_name': 'x', 'certificate_number': '1', 'issue_date': '2020-01-01', 'expiry_date': '2021-01-01'}
        self.want(400, self.hr2, 'post', 'certificates/', body)
        self.want(201, self.hr, 'post', 'certificates/', body)
        self.assertEqual(self.rows(self.ann, 'certificates/')[0]['status'], 'expired')
        self.assertEqual(self.rows(self.bob, 'certificates/'), [])
