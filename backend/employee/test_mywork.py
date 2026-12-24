"""My work rules: requests, bookings, leave, tasks and attendance as an employee."""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from app.models import (AssetRequest, Attendance, BreakConfig, BreakLog, CalendarEvent, ConferenceRoom, EmpLeave, FixedAsset, Leave, LoanApplication, LoanCategory,
                        OfficeFloor, OfficeSeat, OfficeSection, ReimbursementCategory, SeatBooking, ShiftPolicy, SupplyItem)
from employee.models import EmployeeReference, Task, TaskAssignment
from employee.test_growth import World
from rest_framework.test import APIClient
from app.models import Employee, UserRegister


class MyWorkTests(World):
    def app(self, code, who, method, path, body=None):
        api = APIClient()
        api.force_authenticate(UserRegister.objects.get(pk=who.user_id))
        r = getattr(api, method)(f'/app/{path}', body or {}, format='json')
        self.assertEqual(r.status_code, code, (method, path, getattr(r, 'data', '')))
        return r.data

    def test_referral_cannot_be_self_approved_or_changed_after_a_decision(self):
        body = {'name': 'Zed', 'designation': 'Dev', 'contact_number': '1', 'email': 'z@x.com', 'status': 'Approved', 'admin_comment': 'ok'}
        d = self.want(201, self.ann, 'post', 'employeereference/', body)
        ref = EmployeeReference.objects.get(pk=d['id'])
        self.assertEqual((ref.status, ref.admin_comment), ('Pending', None))
        path = f'employeereference/{ref.pk}/'
        self.want(200, self.ann, 'patch', path, {'name': 'Zed B', 'status': 'Approved'})
        ref.refresh_from_db()
        self.assertEqual((ref.name, ref.status), ('Zed B', 'Pending'))
        self.want(200, self.hr, 'patch', f'{path}review/', {'status': 'Rejected', 'admin_comment': 'No opening'})
        self.want(400, self.ann, 'patch', path, {'name': 'X'})
        self.want(400, self.ann, 'delete', path)

    def test_profile_cannot_change_employee_id(self):
        self.want(200, self.ann, 'patch', 'employee-profile/', {'employee_id': 'CEO1', 'mobile': '9999999999'})
        self.ann.refresh_from_db()
        self.assertEqual((self.ann.employee_id, self.ann.mobile), ('ann', '9999999999'))

    def test_loan_rules_hold_when_saving(self):
        cat = LoanCategory.objects.create(company=self.c1, name='Car', min_tenure_months=6, max_repayment_months=12, max_loan_limit=1000)
        other = LoanCategory.objects.create(company=self.c2, name='Theirs', max_loan_limit=99999)
        cat.interest_slabs.create(min_amount=0, max_amount=1000, interest_rate=12)
        ask = lambda code, **kw: self.app(code, self.ann, 'post', 'loan-applications/', {'category': cat.id, 'requested_amount': 600, 'repayment_months': 12, **kw})
        self.ann.date_of_joining = self.today - timedelta(days=30)
        self.ann.save()
        ask(400)
        self.ann.date_of_joining = self.today - timedelta(days=400)
        self.ann.save()
        for bad in ({'requested_amount': 5000}, {'requested_amount': 0}, {'requested_amount': -5}, {'repayment_months': 0}, {'repayment_months': 60}, {'category': other.id}):
            ask(400, **bad)
        pk = ask(201, status='APPROVED', admin_remarks='yes')['id']
        loan = LoanApplication.objects.get(pk=pk)
        self.assertEqual((loan.status, loan.emi_amount, loan.admin_remarks), ('PENDING', Decimal('56.00'), None))
        ask(400)
        self.app(400, self.ann, 'patch', f'loan-applications/{pk}/', {'requested_amount': 99999})
        self.app(200, self.ann, 'patch', f'loan-applications/{pk}/', {'requested_amount': 1000})
        loan.refresh_from_db()
        self.assertEqual(loan.emi_amount, Decimal('93.33'))
        self.app(400, self.ann, 'post', 'loan-applications/check_eligibility/', {'category_id': cat.id, 'amount': 'abc'})

    def test_asset_requests_need_hr_and_real_stock(self):
        item = SupplyItem.objects.create(company=self.c1, item_code='P', item_name='Pen', total_stock=5, available_quantity=5, max_per_order=3)
        theirs = SupplyItem.objects.create(company=self.c2, item_code='Q', item_name='Ink', total_stock=5, available_quantity=5)
        ask = lambda code, **kw: self.app(code, self.ann, 'post', 'asset-requests/', {'related_supply_item': item.id, 'requested_quantity': 2, **kw})
        for bad in ({'requested_quantity': 0}, {'requested_quantity': -4}, {'requested_quantity': 4}, {'related_supply_item': theirs.id}):
            ask(400, **bad)
        pk = ask(201, approval_status='approved', employee_payment_amount='0', requested_by=self.bob.id)['id']
        req = AssetRequest.objects.get(pk=pk)
        self.assertEqual((req.approval_status, req.requested_by), ('pending', self.ann))
        item.refresh_from_db()
        self.assertEqual(item.available_quantity, 3)
        self.app(404, self.bob, 'delete', f'asset-requests/{pk}/')
        self.app(204, self.ann, 'delete', f'asset-requests/{pk}/')
        item.refresh_from_db()
        self.assertEqual(item.available_quantity, 5)
        laptop = FixedAsset.objects.create(company=self.c1, asset_tag='L1', status='in_use', assigned_to=self.bob, assignment_date=self.today)
        self.app(400, self.ann, 'post', 'asset-requests/', {'related_fixed_asset': laptop.id})
        self.app(201, self.bob, 'post', 'asset-requests/', {'related_fixed_asset': laptop.id, 'remarks': 'Broken'})
        self.app(400, self.ann, 'post', 'asset-requests/', {})

    def test_claims_and_wfh(self):
        cat, theirs = (ReimbursementCategory.objects.create(company=c, name='Travel') for c in (self.c1, self.c2))
        claim = lambda code, **kw: self.app(code, self.ann, 'post', 'reimbursement-requests/', {'category': cat.id, 'amount': 10, 'description': 'Taxi', **kw})
        claim(400, amount=-10)
        claim(400, amount=0)
        claim(400, category=theirs.id)
        self.assertEqual(claim(201, status='approved')['status'], 'pending')
        wfh = lambda code, **kw: self.app(code, self.ann, 'post', 'wfh-requests/', {'request_type': 'wfh', 'reason': 'Plumber', **kw})
        wfh(400, from_date=str(self.today), to_date=str(self.today - timedelta(days=1)))
        wfh(201)
        wfh(400)

    def seats(self):
        floor = OfficeFloor.objects.create(company=self.c1, name='F1', floor_number=1)
        section = OfficeSection.objects.create(floor=floor, name='A')
        return floor, [OfficeSeat.objects.create(section=section, seat_number=n) for n in ('S1', 'S2')]

    def test_seat_bookings(self):
        floor, (s1, s2) = self.seats()
        day = self.today + timedelta(days=1)
        book = lambda code, who=self.ann, **kw: self.app(code, who, 'post', 'seat-bookings/', {'seat': s1.id, 'booking_type': 'daily', 'start_date': str(day), 'start_time': '09:00', 'end_time': '18:00', **kw})
        book(400, start_date=str(self.today - timedelta(days=1)))
        book(400, end_time='08:00')
        book(400, who=self.out)
        pk = book(201)['id']
        book(400, who=self.bob)
        book(400, who=self.bob, booking_type='permanent', start_date=str(self.today))  # would run into the booking tomorrow
        self.app(403, self.ann, 'patch', f'seat-bookings/{pk}/', {'end_date': str(day + timedelta(days=90)), 'booking_type': 'weekly'})
        self.app(200, self.ann, 'post', f'seat-bookings/{pk}/cancel/')
        self.app(404, self.ann, 'post', f'seat-bookings/{pk}/cancel/')
        s2.employee = self.boss
        s2.save()
        book(400, seat=s2.id)
        book(201, who=self.boss, seat=s2.id)
        self.assertEqual(SeatBooking.objects.filter(is_active=True).count(), 1)

    def test_room_bookings(self):
        floor, _ = self.seats()
        room = ConferenceRoom.objects.create(company=self.c1, floor=floor, name='R1')
        day = str(self.today + timedelta(days=1))
        book = lambda code, who=self.ann, **kw: self.app(code, who, 'post', 'conference-room-bookings/', {'room': room.id, 'date': day, 'start_time': '10:00', 'end_time': '11:00', **kw})
        book(400, date=str(self.today - timedelta(days=1)))
        book(400, end_time='09:00')
        book(400, who=self.out)
        d = book(201)
        self.assertEqual(d['status'], 'approved')
        book(400, who=self.bob, start_time='10:30', end_time='11:30')
        self.app(403, self.ann, 'patch', f"conference-room-bookings/{d['id']}/", {'end_time': '20:00'})
        self.app(200, self.ann, 'post', f"conference-room-bookings/{d['id']}/cancel/")
        self.app(400, self.ann, 'post', f"conference-room-bookings/{d['id']}/cancel/")

    def test_leave_limits(self):
        kind = Leave.objects.create(company=self.c1, leave_name='Casual', count=3)
        theirs = Leave.objects.create(company=self.c2, leave_name='Theirs', count=30)
        first = self.today.replace(month=1, day=10) + timedelta(days=365)
        first = first.replace(month=3, day=1)
        ask = lambda code, a, b, **kw: self.want(code, self.ann, 'post', 'employee-leave-create/', {'leave_type': kind.id, 'from_date': str(first + timedelta(days=a)), 'to_date': str(first + timedelta(days=b)), 'reason': 'x', **kw})
        ask(400, 5, 2)
        ask(400, 0, 0, leave_type=None)
        ask(400, 0, 0, leave_type=theirs.id)
        d = ask(201, 0, 1, rejection_reason='mine')
        self.assertIsNone(EmpLeave.objects.get(pk=d['id']).rejection_reason)
        ask(400, 5, 6)  # 2 of 3 days already wait for approval
        ask(201, 5, 5)
        old = EmpLeave.objects.create(company=self.c1, employee=self.ann, leave_type=kind, status='Approved', from_date=self.today - timedelta(days=3), to_date=self.today - timedelta(days=2))
        self.want(400, self.ann, 'post', f'emp-leaves/{old.pk}/cancel/')

    def test_tasks_stay_inside_the_team(self):
        day = str(self.today + timedelta(days=5))
        make = lambda code, who, team, **kw: self.want(code, who, 'post', 'tasks/', {'title': 'T', 'deadline': day, 'priority': 'low', 'assignedEmployees': team, 'taskOwner': team[0], **kw})
        make(400, self.boss, [self.out.id])
        make(400, self.boss, [self.ann.id], deadline=str(self.today - timedelta(days=1)))
        make(400, self.boss, [self.ann.id], subtasks=[{'title': 's', 'deadline': day, 'priority': 'low', 'assignedEmployees': [self.out.id], 'taskOwner': self.out.id}])
        make(400, self.ann, [self.bob.id])
        task = Task.objects.get(pk=make(201, self.boss, [self.ann.id, self.bob.id])['id'])
        mine, his = (TaskAssignment.objects.get(task=task, employee=e) for e in (self.ann, self.bob))
        self.want(200, self.ann, 'patch', f'tasks-assignment/{mine.pk}/status/', {'status': 'done'})
        self.want(403, self.ann, 'patch', f'tasks-assignment/{his.pk}/status/', {'status': 'done'})
        self.want(400, self.boss, 'post', f'task-assign/{task.pk}/', {'owner': self.out.id, 'employees': [self.out.id]})
        self.assertEqual(task.assignments.count(), 2)
        self.want(200, self.boss, 'post', f'task-assign/{task.pk}/', {'owner': self.ann.id, 'employees': [self.ann.id]})
        self.assertEqual(task.assignments.get().status, 'done')
        self.want(400, self.boss, 'patch', f'tasks/update-status/{task.pk}/', {'status': 'nonsense'})

    def test_night_shift_can_check_out_after_midnight(self):
        shift = ShiftPolicy.objects.create(company=self.c1, shift_type='Night', checkin='22:00', checkout='06:00')
        att = Attendance.objects.create(employee=self.ann, company=self.c1, date=self.today - timedelta(days=1), check_in=timezone.now() - timedelta(hours=7), is_present=True)
        self.want(404, self.ann, 'post', 'checkout/', {})
        self.ann.shift_assigned = shift
        self.ann.save()
        self.want(200, self.ann, 'post', 'checkout/', {})
        att.refresh_from_db()
        self.assertIsNotNone(att.check_out)

    def test_forgotten_break_does_not_block_or_count_for_days(self):
        cfg = BreakConfig.objects.create(company=self.c1, break_choice='meal_break', duration_minutes=30, enabled=True)
        now = timezone.now()
        old = Attendance.objects.create(employee=self.ann, company=self.c1, date=self.today - timedelta(days=2), check_in=now - timedelta(days=2))
        Attendance.objects.create(employee=self.ann, company=self.c1, date=self.today, check_in=now)
        stuck = BreakLog.objects.create(employee=self.ann, attendance=old, break_config=cfg, start=now - timedelta(days=2))
        self.want(201, self.ann, 'post', 'employee-breaks/', {'action': 'start', 'break_config_id': cfg.id})
        stuck.refresh_from_db()
        self.assertEqual(stuck.duration_minutes, 30)

    def test_history_and_calendar(self):
        self.ann.date_of_joining = self.today
        self.ann.save()
        self.want(400, self.ann, 'get', 'attendance-history/?month=13')
        self.assertEqual(self.want(200, self.ann, 'get', 'attendance-history/')['summary']['absent'], 0)
        CalendarEvent.objects.create(company=self.c2, name='Secret', date=self.today)
        self.assertNotIn('Secret', str(self.want(200, self.ann, 'get', 'employee-calendar/')))
        self.want(400, self.ann, 'get', 'employee-calendar/?month=99')
        self.assertEqual(self.want(200, self.out, 'get', 'reporting-managers/'), [])

    def test_supply_order_is_all_or_nothing(self):
        pen, pad = (SupplyItem.objects.create(company=self.c1, item_code=n, item_name=n, total_stock=5, available_quantity=q, max_per_order=5) for n, q in (('Pen', 5), ('Pad', 1)))
        order = lambda code, *rows: self.app(code, self.ann, 'post', 'asset-requests/order/', {'items': [{'id': i.id, 'quantity': q} for i, q in rows], 'remarks': 'For the desk'})
        order(400)
        order(400, (pen, 2), (pad, 2))
        pen.refresh_from_db()
        self.assertEqual((pen.available_quantity, AssetRequest.objects.count()), (5, 0))
        rows = order(201, (pen, 2), (pad, 1))
        self.assertEqual(len({r['batch_id'] for r in rows}), 1)

    def test_managers_see_only_their_own_claims_when_asked(self):
        cat = ReimbursementCategory.objects.create(company=self.c1, name='Travel')
        self.app(201, self.ann, 'post', 'reimbursement-requests/', {'category': cat.id, 'amount': 10, 'description': 'Taxi'})
        self.assertEqual(self.app(200, self.boss, 'get', 'reimbursement-requests/')['count'], 1)
        self.assertEqual(self.app(200, self.boss, 'get', 'reimbursement-requests/?mine=true')['count'], 0)

    def test_uploads_are_checked(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        body = {'name': 'Zed', 'designation': 'Dev', 'contact_number': '1', 'email': 'z@x.com', 'resume': SimpleUploadedFile('cv.html', b'<script>')}
        self.want(400, self.ann, 'post', 'employeereference/', body, 'multipart')

    def test_home_period_starts_and_ends_by_itself(self):
        from app.models import WFHRequest
        day = lambda n: self.today + timedelta(days=n)
        place = lambda: type(self.ann).objects.get(pk=self.ann.pk).work_location
        pk = self.app(201, self.ann, 'post', 'wfh-requests/', {'request_type': 'wfh', 'reason': 'Move', 'from_date': str(day(2)), 'to_date': str(day(3))})['id']
        self.app(200, self.boss, 'post', f'wfh-requests/{pk}/approve/')
        steps = []
        for n in (0, 2, 2, 3, 4, 5):
            WFHRequest.apply_due(day(n))
            steps.append(place())
        self.assertEqual(steps, ['office', 'home', 'home', 'home', 'office', 'office'])
        pk = self.app(201, self.ann, 'post', 'wfh-requests/', {'request_type': 'wfh', 'reason': 'For good'})['id']
        self.app(200, self.boss, 'post', f'wfh-requests/{pk}/approve/')
        WFHRequest.apply_due(day(300))
        self.assertEqual(place(), 'home')


class ProfileTests(World):
    PATH = '/app/updateusernamepassword/'

    def put(self, code, who, body, fmt='json'):
        api = APIClient()
        api.force_authenticate(UserRegister.objects.get(pk=who.user_id))
        r = api.put(self.PATH, body, format=fmt)
        self.assertEqual(r.status_code, code, r.data)
        self.ann.refresh_from_db()
        return r.data

    def test_details_are_saved_cleaned_and_cleared(self):
        self.put(200, self.ann, {'pan_no': 'abcde1234f', 'aadhar_no': '1234 5678 9012', 'mobile': '98765 43210', 'ifsc_code': 'hdfc0001234', 'guardian_name': 'Sam'})
        self.assertEqual((self.ann.pan_no, self.ann.aadhar_no, self.ann.mobile, self.ann.ifsc_code), ('ABCDE1234F', '123456789012', '9876543210', 'HDFC0001234'))
        self.put(200, self.ann, {'guardian_name': '', 'pan_no': ''})
        self.assertEqual((self.ann.guardian_name, self.ann.pan_no, self.ann.mobile), (None, None, '9876543210'))

    def test_wrong_values_are_refused(self):
        for body in ({'pan_no': 'ABC'}, {'mobile': '12'}, {'aadhar_no': '1'}, {'account_no': 'x'}, {'ifsc_code': 'HDFC'}, {'gender': 'robot'},
                     {'date_of_birth': '2999-01-01'}, {'username': ''}, {'username': 'BOB@x.com'}, {'new_password': '123', 'current_password': 'x'}):
            self.put(400, self.ann, body)

    def test_files_are_checked(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        for name in ('photo', 'pan_card'):
            self.put(400, self.ann, {name: SimpleUploadedFile('x.exe', b'MZ')}, 'multipart')

    def test_password_needs_the_current_one(self):
        self.put(400, self.ann, {'new_password': 'Long-enough-42', 'current_password': 'wrong'})
        self.put(200, self.ann, {'new_password': 'Long-enough-42', 'current_password': 'x'})
        self.assertTrue(UserRegister.objects.get(pk=self.ann.user_id).check_password('Long-enough-42'))

    def test_master_does_not_become_an_employee(self):
        master = UserRegister.objects.create_user(username='m', email='m@x.com', password='x', role='master')
        Employee.objects.filter(user=master).delete()
        who = type('Who', (), {'user_id': master.pk})
        self.put(200, who, {'first_name': 'Max'})
        self.put(400, who, {'mobile': '9876543210'})
        self.assertFalse(Employee.objects.filter(user=master).exists())
