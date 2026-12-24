"""Uploaded files are private unless their folder is listed in PUBLIC_MEDIA_PREFIXES.

`FileField.url` for a private file is a signed link, /files/<token>/<name>, that expires: only people the API gives
the link to can open the file, and a copied or leaked link stops working. Direct /media/<path> requests are answered
only for public folders (logos and images that go into emails, push notifications and the website).

In production nginx must not serve private folders itself: let /media/ through for the public folders only, and
pass /files/ to Django (see deploy notes).

A link alone never opens a private file: the person opening it must be signed in (Authorization header, or the
HttpOnly file cookie the web app gets from /app/file-session/). Sensitive files (ID documents, payslips, bills, loan
papers...) open only for their owner, their company's admins, or a master; profile photos only within the company.
A copied or forwarded link opens for nobody else.
"""
import mimetypes
import os
import posixpath
import time

from django.conf import settings
from django.core import signing
from django.core.files.storage import FileSystemStorage
from django.http import FileResponse, Http404
from django.utils.http import http_date
from django.views.decorators.http import require_GET

PUBLIC_MEDIA_PREFIXES = (
    'company_logos/', 'company/', 'product_images/', 'notifications/', 'announcements/', 'supply_items/',
)
SALT = 'hrms.secure-media'
SENSITIVE_PREFIXES = (
    'employee/aadhar', 'employee/pancard', 'payroll_documents/', 'payslips/', 'reimbursements/bills/',
    'loan/documents/', 'employee_references/resume/', 'asset_documents/',
)
COOKIE = 'hrms_files'


def _window():
    return int(getattr(settings, 'FILE_LINK_SECONDS', 3600))


def _signer():
    key = getattr(settings, 'FILE_SIGNING_KEY', '') or settings.SECRET_KEY
    return signing.Signer(key=key, salt=SALT)


def _clean(name):
    name = posixpath.normpath(str(name).replace('\\', '/')).lstrip('/')
    if name.startswith('..') or name in ('', '.'):
        return None
    return name


def is_public(name):
    n = _clean(name)
    return bool(n) and n.startswith(PUBLIC_MEDIA_PREFIXES)


def signed_url(name):
    """A link valid until the end of the next window (so 1-2 x FILE_LINK_SECONDS) and identical within a window,
    which lets browsers cache it."""
    w = _window()
    expires = (int(time.time()) // w + 2) * w
    token = _signer().sign_object({'n': name, 'e': expires}, compress=True)
    return f'/files/{token}/{posixpath.basename(name)}'


class SignedMediaStorage(FileSystemStorage):
    def url(self, name):
        if name is None or is_public(name):
            return super().url(name)
        return signed_url(_clean(name) or name)


def _serve(name, max_age):
    path = os.path.join(settings.MEDIA_ROOT, *name.split('/'))
    if not os.path.isfile(path):
        raise Http404
    ctype, encoding = mimetypes.guess_type(path)
    resp = FileResponse(open(path, 'rb'), content_type=ctype or 'application/octet-stream')
    if encoding:
        resp['Content-Encoding'] = encoding
    resp['X-Content-Type-Options'] = 'nosniff'
    resp['Cache-Control'] = f'private, max-age={max(int(max_age), 0)}'
    resp['Expires'] = http_date(time.time() + max(int(max_age), 0))
    return resp


def is_sensitive(name):
    return bool(name) and name.startswith(SENSITIVE_PREFIXES)


def _session_seconds():
    lifetime = (getattr(settings, 'SIMPLE_JWT', {}) or {}).get('ACCESS_TOKEN_LIFETIME')
    return int(lifetime.total_seconds()) + 3600 if lifetime else 26 * 3600


def _cookie_signer():
    key = getattr(settings, 'FILE_SIGNING_KEY', '') or settings.SECRET_KEY
    return signing.TimestampSigner(key=key, salt=SALT + '.session')


def _request_user(request):
    """The signed-in user: from an Authorization: Bearer token, else from the file cookie."""
    from rest_framework_simplejwt.authentication import JWTAuthentication
    try:
        found = JWTAuthentication().authenticate(request)
        if found:
            return found[0]
    except Exception:
        pass
    raw = request.COOKIES.get(COOKIE)
    if not raw:
        return None
    try:
        uid = _cookie_signer().unsign_object(raw, max_age=_session_seconds()).get('u')
    except signing.BadSignature:
        return None
    from app.models import UserRegister
    return UserRegister.objects.filter(pk=uid, is_active=True).first()


def _owner(name):
    """(company_id, user ids allowed besides admins) of a sensitive file, or None when no record points to it."""
    from django.db.models import Q
    from app.models import (AssetSupportingDocument, Employee, LoanApplication, Payslip, ReimbursementRequest)
    if name.startswith(('employee/aadhar', 'employee/pancard')):
        e = Employee.objects.filter(Q(aadhar_card=name) | Q(pan_card=name)).values('company_id', 'user_id').first()
        return e and (e['company_id'], {e['user_id']})
    if name.startswith('payroll_documents/'):
        from payroll_bridge.models import PayrollEmployeeDocument
        d = PayrollEmployeeDocument.objects.filter(file=name).values('company_id', 'employee_id').first()
        if d:
            return d['company_id'], {Employee.objects.filter(pk=d['employee_id']).values_list('user_id', flat=True).first()}
        return None
    if name.startswith('payslips/'):
        p = Payslip.objects.filter(file=name).values('company_id', 'employee__user_id').first()
        return p and (p['company_id'], {p['employee__user_id']})
    if name.startswith('reimbursements/bills/'):
        r = ReimbursementRequest.objects.filter(bill_attachment=name).values(
            'company_id', 'employee__user_id', 'reporting_manager__user_id').first()
        return r and (r['company_id'], {r['employee__user_id'], r['reporting_manager__user_id']})
    if name.startswith('loan/documents/'):
        loan = LoanApplication.objects.filter(supporting_document=name).values('employee_id', 'employee__company_id').first()
        return loan and (loan['employee__company_id'], {loan['employee_id']})
    if name.startswith('employee_references/resume/'):
        from employee.models import EmployeeReference
        ref = EmployeeReference.objects.filter(resume=name).values('employee__company_id', 'employee__user_id').first()
        return ref and (ref['employee__company_id'], {ref['employee__user_id']})
    if name.startswith('asset_documents/'):
        a = AssetSupportingDocument.objects.filter(file=name).values('company_id', 'uploaded_by_id').first()
        return a and (a['company_id'], {a['uploaded_by_id']})
    return None


def may_open(user, name):
    """Signed-in users may open private files; sensitive ones and photos are limited further."""
    if user is None:
        return False
    role = getattr(user, 'role', '')
    if role == 'master':
        return True
    if name.startswith('employee/photos'):
        from app.models import Employee
        company_id = Employee.objects.filter(photo=name).values_list('company_id', flat=True).first()
        return bool(company_id) and company_id == user.company_id
    if not is_sensitive(name):
        return True
    owner = _owner(name)
    if not owner:
        return False
    company_id, users = owner
    if role == 'admin' and company_id and company_id == user.company_id:
        return True
    return user.pk in (users or set())


def _refuse(status, text):
    from django.http import HttpResponse
    resp = HttpResponse(f'<!doctype html><meta charset="utf-8"><title>{text}</title>'
                        f'<p style="font:15px system-ui;margin:3rem auto;max-width:28rem;color:#334155">{text}</p>',
                        status=status)
    resp['Cache-Control'] = 'no-store'
    return resp


@require_GET
def signed_file(request, token, filename=''):
    try:
        data = _signer().unsign_object(token)
    except signing.BadSignature:
        raise Http404
    name, expires = _clean(data.get('n')), int(data.get('e') or 0)
    remaining = expires - time.time()
    if not name or remaining <= 0:
        raise Http404
    user = _request_user(request)
    if user is None:
        return _refuse(401, 'Sign in to the HRMS to open this file.')
    if not may_open(user, name):
        return _refuse(403, 'You do not have access to this file.')
    resp = _serve(name, 0)
    resp['Cache-Control'] = 'private, no-store'
    return resp


def _same_site(request):
    """Microsoft Teams shows the HRMS inside its own page, where browsers send only SameSite=None cookies, and those
    need https. The cookie only allows reading /files/, and other websites cannot read those answers (CORS)."""
    return 'None' if request.is_secure() else 'Lax'


def _file_session_view():
    from rest_framework.permissions import AllowAny, IsAuthenticated
    from rest_framework.response import Response
    from rest_framework.views import APIView

    class FileSessionView(APIView):
        """POST (signed in): set the HttpOnly cookie that lets this browser open the user's sensitive files.
        DELETE: remove it (sign out)."""

        def get_permissions(self):
            return [AllowAny()] if self.request.method == 'DELETE' else [IsAuthenticated()]

        def post(self, request):
            from app.outlook import refresh_ms_profile_photo_daily
            refresh_ms_profile_photo_daily(request.user)
            resp = Response({'ok': True})
            resp.set_cookie(COOKIE, _cookie_signer().sign_object({'u': request.user.pk}), max_age=_session_seconds(),
                            path='/files/', httponly=True, secure=request.is_secure(), samesite=_same_site(request))
            return resp

        def delete(self, request):
            resp = Response({'ok': True})
            resp.delete_cookie(COOKIE, path='/files/', samesite=_same_site(request))
            return resp

    return FileSessionView


FileSessionView = _file_session_view()


@require_GET
def public_media(request, path):
    """/media/<path>: public folders only. A private file is never served here, whoever asks."""
    name = _clean(path)
    if not name or not is_public(name):
        raise Http404
    return _serve(name, 86400)
