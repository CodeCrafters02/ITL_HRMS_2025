"""Payroll integration API.

* `/payroll-bridge/v1/...` - used by the Payroll system with an API key (Authorization: Bearer itlpay_...).
* `/payroll-bridge/keys/...` - used by HRMS admins (normal login) to generate and revoke those keys.
"""
from datetime import date
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.http import FileResponse, Http404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from app.models import AssetRequest, Company, Department, Designation, Employee, Level, LoanApplication, Payslip, ReimbursementRequest

from .auth import ApiKeyAuthentication, HasApiKey, IsCompanyAdmin
from .models import (ApiClient, EmployeePayrollInfo, LoanPayrollStatus, PayrollEmployeeDocument,
                     ReimbursementPayrollStatus)
from .records import attendance_summary, employee_queryset, employee_record, employee_records


class BridgeView(APIView):
    authentication_classes = [ApiKeyAuthentication]
    permission_classes = [HasApiKey]

    @property
    def company_id(self):
        return self.request.auth.company_id


def _money(v, field):
    if v in (None, ''):
        return None
    try:
        return Decimal(str(v))
    except InvalidOperation:
        raise ValidationError({field: 'Not a valid amount.'})


# ---------------------------------------------------------------- health / employees

class HealthView(BridgeView):
    def get(self, request):
        c = Company.objects.filter(pk=self.company_id).first()
        return Response({'ok': True, 'company_id': self.company_id, 'company': c.name if c else None,
                         'employees': Employee.objects.filter(company_id=self.company_id).count()})


# Fields Payroll may change in the HRMS (both systems may edit them). Payroll field -> HRMS Employee field.
WRITABLE = {'phone': 'mobile', 'dob': 'date_of_birth', 'pan': 'pan_no', 'uan': 'uan', 'esic_no': 'esic_no',
            'address': 'temporary_address', 'permanent_address': 'permanent_address', 'bank_name': 'bank_name', 'bank_account_number': 'account_no',
            'bank_ifsc': 'ifsc_code'}
INFO_WRITABLE = {'bank_branch': 'bank_branch', 'bank_account_holder': 'account_holder_name'}


class EmployeesView(BridgeView):
    def get(self, request):
        return Response(employee_records(self.company_id))


class EmployeeDetailView(BridgeView):
    def _get(self, pk):
        e = employee_queryset(self.company_id).filter(pk=pk).first()
        if e is None:
            raise Http404
        return e

    def get(self, request, pk):
        e = self._get(pk)
        return Response(employee_record(e, EmployeePayrollInfo.objects.filter(employee_id=e.pk).first()))

    @transaction.atomic
    def patch(self, request, pk):
        """Write back details edited in Payroll, and the salary copy (Payroll owns the salary)."""
        e = self._get(pk)
        info = EmployeePayrollInfo.objects.filter(employee_id=e.pk).first() or EmployeePayrollInfo(employee_id=e.pk)
        changed = []
        for src, dst in WRITABLE.items():
            if src in request.data:
                v = request.data[src] or None
                if dst in ('temporary_address', 'permanent_address') and v:
                    v = str(v)[:255]  # the HRMS column holds 255 characters
                if dst == 'date_of_birth' and v:
                    v = parse_date(str(v))
                    if v is None:
                        raise ValidationError({src: 'Use YYYY-MM-DD.'})
                if getattr(e, dst) != v:
                    setattr(e, dst, v)
                    changed.append(src)
        for src, dst in INFO_WRITABLE.items():
            if src in request.data and getattr(info, dst) != (request.data[src] or ''):
                setattr(info, dst, request.data[src] or '')
                changed.append(src)
        jd = request.data.get('joining_date')
        if jd and e.date_of_joining is None:  # fill a gap only; a date set in the HRMS always wins
            d = parse_date(str(jd))
            if d is None:
                raise ValidationError({'joining_date': 'Use YYYY-MM-DD.'})
            e.date_of_joining = d
            changed.append('joining_date')
        sal = request.data.get('salary')
        if sal:
            e.basic_salary = _money(sal.get('basic'), 'salary.basic') or e.basic_salary
            e.gross_salary = _money(sal.get('monthly_gross'), 'salary.monthly_gross') or e.gross_salary
            e.ctc = _money(sal.get('ctc_annual'), 'salary.ctc_annual') or e.ctc
            info.monthly_gross = _money(sal.get('monthly_gross'), 'salary.monthly_gross')
            info.monthly_net = _money(sal.get('monthly_net'), 'salary.monthly_net')
            info.salary_effective_from = parse_date(str(sal.get('effective_from') or '')) or info.salary_effective_from
            info.salary_from_payroll = True
            changed.append('salary')
        if changed:
            e.save()
            info.save()
        return Response({'changed': changed, 'record': employee_record(e, info)})


# Employee files kept in the HRMS that Payroll may show: key -> (Employee field, label).
EMPLOYEE_DOCUMENTS = {'aadhaar': ('aadhar_card', 'Aadhaar card'), 'pan': ('pan_card', 'PAN card')}


class EmployeeDocumentsView(BridgeView):
    """The ID documents uploaded for an employee in the HRMS (names only; files through the view below)."""

    def get(self, request, pk):
        e = employee_queryset(self.company_id).filter(pk=pk).first()
        if e is None:
            raise Http404
        docs = []
        for key, (field, label) in EMPLOYEE_DOCUMENTS.items():
            f = getattr(e, field)
            if f:
                docs.append({'key': key, 'doc_type': label, 'name': f.name.rsplit('/', 1)[-1]})
        return Response(docs)


class EmployeePhotoView(BridgeView):
    def get(self, request, pk):
        e = employee_queryset(self.company_id).filter(pk=pk).first()
        if e is None or not e.photo:
            raise Http404
        try:
            handle = e.photo.open('rb')
        except FileNotFoundError:
            raise Http404
        return FileResponse(handle, filename=e.photo.name.rsplit('/', 1)[-1])

    @transaction.atomic
    def post(self, request, pk):
        """Replace the employee's profile photo with one uploaded in Payroll."""
        import base64
        from django.core.files.base import ContentFile
        e = Employee.objects.select_for_update().filter(company_id=self.company_id, pk=pk).first()
        if e is None:
            raise Http404
        try:
            data = base64.b64decode(request.data.get('file_base64') or '', validate=True)
        except Exception:
            raise ValidationError({'file_base64': 'Not valid base64.'})
        if not data or len(data) > 5 * 1024 * 1024:
            raise ValidationError({'file_base64': 'The photo must be 5 MB or smaller.'})
        ext = '.png' if data.startswith(b'\x89PNG') else '.jpg' if data.startswith(b'\xff\xd8') else \
            '.webp' if data[:4] == b'RIFF' and data[8:12] == b'WEBP' else None
        if ext is None:
            raise ValidationError({'file_base64': 'A JPG, PNG or WEBP image is required.'})
        old_name = e.photo.name if e.photo else ''
        e.photo.save(f'{e.employee_id or e.pk}_photo{ext}', ContentFile(data), save=False)
        e.save(update_fields=['photo'])
        if old_name and old_name != e.photo.name:
            e.photo.storage.delete(old_name)
        return Response({'name': e.photo.name})


class EmployeeDocumentFileView(BridgeView):
    def get(self, request, pk, key):
        e = employee_queryset(self.company_id).filter(pk=pk).first()
        if e is None or key not in EMPLOYEE_DOCUMENTS:
            raise Http404
        f = getattr(e, EMPLOYEE_DOCUMENTS[key][0])
        if not f:
            raise Http404
        try:
            handle = f.open('rb')
        except FileNotFoundError:
            raise Http404
        return FileResponse(handle, filename=f.name.rsplit('/', 1)[-1])

    @transaction.atomic
    def post(self, request, pk, key):
        """Replace the employee's Aadhaar or PAN card with a file uploaded in Payroll."""
        import base64
        import os
        from django.core.files.base import ContentFile
        e = Employee.objects.select_for_update().filter(company_id=self.company_id, pk=pk).first()
        if e is None or key not in EMPLOYEE_DOCUMENTS:
            raise Http404
        try:
            data = base64.b64decode(request.data.get('file_base64') or '', validate=True)
        except Exception:
            raise ValidationError({'file_base64': 'Not valid base64.'})
        if not data or len(data) > 5 * 1024 * 1024:
            raise ValidationError({'file_base64': 'The file must be 5 MB or smaller.'})
        if _sniff(data) not in DOCUMENT_TYPES:
            raise ValidationError({'file_base64': 'A PDF, JPG or PNG file is required.'})
        field = EMPLOYEE_DOCUMENTS[key][0]
        old = getattr(e, field)
        old_name = old.name if old else ''
        name = os.path.basename(str(request.data.get('filename') or f'{key}_card'))[:100]
        getattr(e, field).save(name, ContentFile(data), save=False)
        e.save(update_fields=[field])
        if old_name and old_name != getattr(e, field).name:
            getattr(e, field).storage.delete(old_name)
        return Response({'key': key, 'doc_type': EMPLOYEE_DOCUMENTS[key][1],
                         'name': getattr(e, field).name.rsplit('/', 1)[-1]})


DOCUMENT_TYPES = ('application/pdf', 'image/jpeg', 'image/png')


def _sniff(data):
    return ('application/pdf' if data.startswith(b'%PDF') else 'image/png' if data.startswith(b'\x89PNG')
            else 'image/jpeg' if data.startswith(b'\xff\xd8') else None)


class PayrollDocumentsView(BridgeView):
    """A document uploaded in Payroll for an employee (or its removal). Idempotent per Payroll document id."""

    @transaction.atomic
    def post(self, request):
        import base64
        from django.core.files.base import ContentFile
        from django.utils.dateparse import parse_datetime
        d = request.data
        if d.get('skip'):
            return Response({'ok': True, 'skipped': True})
        try:
            doc_id = int(d.get('payroll_document_id'))
        except (TypeError, ValueError):
            raise ValidationError({'payroll_document_id': 'Required.'})
        doc = PayrollEmployeeDocument.objects.select_for_update().filter(
            company_id=self.company_id, payroll_document_id=doc_id).first()
        if d.get('status') == 'deleted':
            if doc:
                doc.file.delete(save=False)
                doc.delete()
            return Response({'ok': True, 'status': 'deleted'})
        e = Employee.objects.filter(company_id=self.company_id, pk=d.get('employee_id')).first()
        if e is None:
            raise ValidationError({'employee_id': 'No such employee in this company.'})
        try:
            data = base64.b64decode(d.get('file_base64') or '', validate=True)
        except Exception:
            raise ValidationError({'file_base64': 'Not valid base64.'})
        if _sniff(data) not in DOCUMENT_TYPES:
            raise ValidationError({'file_base64': 'A PDF, JPG or PNG file is required.'})
        if doc is None:
            doc = PayrollEmployeeDocument(company_id=self.company_id, payroll_document_id=doc_id)
        elif doc.file:
            doc.file.delete(save=False)
        doc.employee_id = e.pk
        doc.doc_type = str(d.get('doc_type') or 'Document')[:60]
        doc.original_name = str(d.get('filename') or '')[:200]
        doc.uploaded_at = parse_datetime(str(d.get('uploaded_at') or '')) or timezone.now()
        doc.file.save(doc.original_name or f'payroll_document_{doc_id}', ContentFile(data), save=False)
        doc.save()
        return Response({'ok': True, 'id': doc.pk, 'status': 'saved'}, status=status.HTTP_201_CREATED)


# ---------------------------------------------------------------- attendance

class AttendanceSummaryView(BridgeView):
    def get(self, request):
        try:
            month, year = int(request.query_params['month']), int(request.query_params['year'])
            date(year, month, 1)
        except (KeyError, ValueError):
            raise ValidationError('month and year are required, e.g. ?month=1&year=2027')
        return Response(attendance_summary(self.company_id, year, month))


# ---------------------------------------------------------------- reimbursements

class ReimbursementsView(BridgeView):
    def get(self, request):
        qs = ReimbursementRequest.objects.filter(company_id=self.company_id).select_related('category', 'employee')
        st = {s.request_id: s for s in ReimbursementPayrollStatus.objects.filter(request_id__in=[r.pk for r in qs])}
        base = request.build_absolute_uri('/payroll-bridge/v1/reimbursements/')
        out = []
        for r in qs:
            s = st.get(r.pk)
            out.append({
                'claim_id': f'HRMS-R{r.pk}', 'request_id': r.pk, 'employee_id': str(r.employee_id),
                'employee_email': r.employee.email or '',
                'type': (r.category.name if r.category else r.custom_category) or 'Other',
                'amount': float(r.amount), 'expense_date': r.created_at.date().isoformat(),
                'description': (r.description or '')[:250],
                'attachments': [f'{base}{r.pk}/bill/'] if r.bill_attachment else [],
                'hrms_status': r.status, 'payroll_status': s.payroll_status if s else 'submitted',
                'created_at': r.created_at.isoformat(),
            })
        return Response(out)


class ReimbursementBillView(BridgeView):
    def get(self, request, pk):
        r = ReimbursementRequest.objects.filter(company_id=self.company_id, pk=pk).first()
        if r is None or not r.bill_attachment:
            raise Http404
        return FileResponse(r.bill_attachment.open('rb'), filename=r.bill_attachment.name.rsplit('/', 1)[-1])


class ReimbursementDecisionView(BridgeView):
    """Payroll's decision. The HRMS request status follows it, so the employee is notified as usual."""

    @transaction.atomic
    def post(self, request, pk):
        r = ReimbursementRequest.objects.select_for_update().filter(company_id=self.company_id, pk=pk).first()
        if r is None:
            raise Http404
        new = request.data.get('status')
        if new not in ('approved', 'rejected', 'paid', 'submitted'):
            raise ValidationError({'status': 'One of approved, rejected, paid, submitted.'})
        s, _ = ReimbursementPayrollStatus.objects.get_or_create(request_id=r.pk)
        s.payroll_status = new
        s.approved_amount = _money(request.data.get('approved_amount'), 'approved_amount') or s.approved_amount
        s.decision_reason = request.data.get('reason', s.decision_reason) or ''
        s.payroll_month = request.data.get('payroll_month') or s.payroll_month
        s.payroll_year = request.data.get('payroll_year') or s.payroll_year
        if new == 'paid':
            s.paid_at = parse_date(str(request.data.get('paid_at') or '')) or date.today()
        if new in ('approved', 'rejected'):
            s.decided_at = timezone.now()
        s.save()
        hrms_status = {'approved': 'approved', 'paid': 'approved', 'rejected': 'rejected', 'submitted': 'pending'}[new]
        if r.status != hrms_status or (new == 'rejected' and r.rejection_reason != s.decision_reason):
            r.status = hrms_status
            if new == 'rejected':
                r.rejection_reason = s.decision_reason
            r.save()
        return Response({'ok': True, 'hrms_status': r.status, 'payroll_status': s.payroll_status})


# ---------------------------------------------------------------- loans

class LoansView(BridgeView):
    def get(self, request):
        qs = LoanApplication.objects.filter(employee__company_id=self.company_id).select_related('category', 'employee')
        st = {s.loan_id: s for s in LoanPayrollStatus.objects.filter(loan_id__in=[x.pk for x in qs])}
        emp_ids = dict(Employee.objects.filter(user_id__in=[x.employee_id for x in qs]).values_list('user_id', 'pk'))
        out = []
        for x in qs:
            s = st.get(x.pk)
            out.append({
                'loan_id': f'HRMS-L{x.pk}', 'application_id': x.pk, 'employee_id': str(emp_ids.get(x.employee_id, '')),
                'category': x.category.name, 'requested_amount': float(x.requested_amount),
                'repayment_months': x.repayment_months, 'interest_rate': float(x.interest_rate),
                'emi_amount': float(x.emi_amount), 'reason': x.reason or '', 'hrms_status': x.status,
                'payroll_status': s.payroll_status if s else 'submitted', 'created_at': x.created_at.isoformat(),
            })
        return Response(out)


class LoanDecisionView(BridgeView):
    HRMS = {'submitted': 'PENDING', 'approved': 'APPROVED', 'disbursed': 'APPROVED', 'rejected': 'REJECTED', 'cleared': 'CLEARED'}

    @transaction.atomic
    def post(self, request, pk):
        x = LoanApplication.objects.select_for_update().filter(employee__company_id=self.company_id, pk=pk).first()
        if x is None:
            raise Http404
        new = request.data.get('status')
        if new not in self.HRMS:
            raise ValidationError({'status': 'One of ' + ', '.join(self.HRMS) + '.'})
        s, _ = LoanPayrollStatus.objects.get_or_create(loan_id=x.pk)
        s.payroll_status = new
        for f in ('approved_amount', 'interest_rate', 'emi_amount', 'balance'):
            if f in request.data:
                setattr(s, f, _money(request.data[f], f))
        for f in ('emi_count', 'start_month', 'start_year'):
            if request.data.get(f) not in (None, ''):
                setattr(s, f, int(request.data[f]))
        s.decision_reason = request.data.get('reason', s.decision_reason) or ''
        if new in ('approved', 'rejected'):
            s.decided_at = timezone.now()
        if new == 'disbursed':
            s.disbursed_at = parse_date(str(request.data.get('disbursed_at') or '')) or date.today()
        s.save()
        if x.status != self.HRMS[new]:
            x.status = self.HRMS[new]
            if s.decision_reason:
                x.admin_remarks = s.decision_reason
            x.save()
        return Response({'ok': True, 'hrms_status': x.status, 'payroll_status': s.payroll_status})


# ---------------------------------------------------------------- asset charges

class DesignationsView(BridgeView):
    """All designations of the company (also ones with no employee yet), with department and level."""

    def get(self, request):
        from django.db.models import Count, Q
        qs = (Designation.objects.filter(company_id=self.company_id).select_related('department', 'level')
              .annotate(staff=Count('employees', filter=Q(employees__is_active=True))).order_by('designation_name'))
        return Response([{'id': d.pk, 'name': d.designation_name,
                          'department': d.department.department_name if d.department_id else '',
                          'level': d.level.level_name if d.level_id else '', 'employees': d.staff} for d in qs])


class OrgOptionsView(BridgeView):
    """Lists Payroll uses for its filters: the names match what /employees/ sends for each employee."""

    def get(self, request):
        cid = self.company_id
        company = Company.objects.filter(pk=cid).first()
        names = lambda qs, f: sorted({v.strip() for v in qs.values_list(f, flat=True) if v and v.strip()})
        return Response({
            'departments': names(Department.objects.filter(company_id=cid), 'department_name'),
            'designations': names(Designation.objects.filter(company_id=cid), 'designation_name'),
            'grades': names(Level.objects.filter(company_id=cid), 'level_name'),
            'locations': [company.location.strip()] if company and (company.location or '').strip() else [],
        })


class PayslipsView(BridgeView):
    """A payslip published (or withdrawn) in Payroll. It is stored in the HRMS payslip table, so the
    employee's "My Payslips" on the web and in the mobile app shows it without any other change."""

    @transaction.atomic
    def post(self, request):
        import base64
        from django.core.files.base import ContentFile
        d = request.data
        if d.get('skip') or not d.get('employee_id'):
            return Response({'ok': True, 'skipped': True})
        e = Employee.objects.filter(company_id=self.company_id, pk=d['employee_id']).first()
        if e is None:
            raise ValidationError({'employee_id': 'No such employee in this company.'})
        try:
            month, year = int(d['month']), int(d['year'])
        except (KeyError, TypeError, ValueError):
            raise ValidationError({'month': 'month and year are required.'})
        if not (1 <= month <= 12 and 2000 <= year <= 2100):
            raise ValidationError({'month': 'month must be 1-12 and year 2000-2100.'})
        ref = f'PAYROLL-{e.pk}-{year}{month:02d}'
        slip = Payslip.objects.select_for_update().filter(payslip_id=ref).first()
        if d.get('status') != 'valid':
            if slip:
                slip.status = 'Draft'  # hidden from the employee
                slip.save(update_fields=['status'])
            return Response({'ok': True, 'payslip_id': ref, 'status': 'withdrawn'})
        try:
            pdf = base64.b64decode(d.get('pdf_base64') or '', validate=True)
        except Exception:
            raise ValidationError({'pdf_base64': 'Not valid base64.'})
        if not pdf.startswith(b'%PDF'):
            raise ValidationError({'pdf_base64': 'A PDF file is required.'})
        newly = slip is None or slip.status != 'Published'
        if slip is None:
            slip = Payslip(payslip_id=ref, employee=e, company_id=self.company_id, month=month, year=year)
        elif slip.file:
            slip.file.delete(save=False)
        slip.status = 'Published'
        slip.file.save(_pdf_name(d.get('filename'), ref), ContentFile(pdf), save=False)
        slip.save()
        # A payslip the old HRMS payroll made for the same month is replaced by this one.
        Payslip.objects.filter(employee=e, month=month, year=year, status='Published').exclude(pk=slip.pk) \
            .update(status='Draft')
        if newly:
            transaction.on_commit(lambda: _notify_payslip(slip))
        return Response({'ok': True, 'payslip_id': ref, 'status': 'published'}, status=status.HTTP_201_CREATED)


def _pdf_name(raw, ref):
    """Safe file name for a pushed payslip: no folders, only plain characters, always .pdf."""
    import re
    name = re.sub(r'[^A-Za-z0-9._-]+', '_', str(raw or '').replace('\\', '/').rsplit('/', 1)[-1]).strip('._')
    if not name:
        name = ref
    return (name if name.lower().endswith('.pdf') else f'{name}.pdf')[-120:]


def _notify_payslip(slip):
    """Push notification to the employee (web and mobile), as the old HRMS payslip rollout did."""
    import calendar
    import logging
    try:
        from notifications.service import send_fcm_to_users
        if slip.employee.user_id:
            send_fcm_to_users(user_ids=[slip.employee.user_id], notif_type='payroll', title='Payslip Published',
                              message=f'Your payslip for {calendar.month_name[slip.month]} {slip.year} has been '
                                      f'published. You can now view and download it.',
                              sender=None, related_object_id=slip.id, create_user_notifications=True)
    except Exception as exc:  # a notification problem must not fail the payslip
        logging.getLogger(__name__).warning('Payslip notification failed: %s', exc)


class AssetChargesView(BridgeView):
    def get(self, request):
        qs = AssetRequest.objects.filter(company_id=self.company_id, approval_status='approved',
                                         employee_payment_amount__gt=0) \
            .select_related('related_fixed_asset', 'related_supply_item')
        return Response([{
            'charge_id': f'HRMS-A{a.pk}', 'employee_id': str(a.requested_by_id), 'amount': float(a.employee_payment_amount),
            'description': (str(a.related_fixed_asset or a.related_supply_item or 'Asset') + f' - {a.admin_action_type or "charge"}')[:250],
            'date': a.updated_at.date().isoformat(),
        } for a in qs])


# ---------------------------------------------------------------- API keys (HRMS admins)

def _company_for(request):
    u = request.user
    if u.role == 'master':
        cid = request.data.get('company_id') or request.query_params.get('company_id') or u.company_id
    else:
        cid = u.company_id
    if not cid or not Company.objects.filter(pk=cid).exists():
        raise ValidationError({'company_id': 'Choose a company.'})
    return int(cid)


def _key_json(c):
    return {'id': c.id, 'name': c.name, 'key_prefix': c.key_prefix, 'is_active': c.is_active,
            'created_at': c.created_at, 'last_used_at': c.last_used_at, 'revoked_at': c.revoked_at}


class KeysView(APIView):
    permission_classes = [IsCompanyAdmin]

    def get(self, request):
        cid = _company_for(request)
        return Response({'company_id': cid, 'base_url': request.build_absolute_uri('/payroll-bridge/v1/'),
                         'keys': [_key_json(c) for c in ApiClient.objects.filter(company_id=cid)]})

    def post(self, request):
        cid = _company_for(request)
        name = (request.data.get('name') or 'Payroll system').strip()[:100]
        client, raw = ApiClient.issue(cid, name, request.user.pk)
        data = _key_json(client)
        data['key'] = raw  # shown once
        data['base_url'] = request.build_absolute_uri('/payroll-bridge/v1/')
        return Response(data, status=status.HTTP_201_CREATED)


class KeyRevokeView(APIView):
    permission_classes = [IsCompanyAdmin]

    def post(self, request, pk):
        c = ApiClient.objects.filter(pk=pk, company_id=_company_for(request)).first()
        if c is None:
            raise Http404
        c.revoke()
        return Response(_key_json(c))


class EmployeePayrollDocumentsView(APIView):
    """For the HRMS employee profile (normal login): documents that came from Payroll."""
    permission_classes = [IsCompanyAdmin]

    def get(self, request, pk):
        e = Employee.objects.filter(pk=pk).values('company_id').first()
        if e is None or (request.user.role != 'master' and e['company_id'] != request.user.company_id):
            raise Http404
        docs = PayrollEmployeeDocument.objects.filter(company_id=e['company_id'], employee_id=pk)
        return Response([{'id': d.pk, 'doc_type': d.doc_type, 'name': d.original_name,
                          'uploaded_at': d.uploaded_at, 'url': request.build_absolute_uri(d.file.url)}
                         for d in docs if d.file])
