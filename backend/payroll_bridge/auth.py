from django.utils import timezone
from rest_framework import authentication, exceptions, permissions

from .models import ApiClient, KEY_PREFIX, hash_key


class _ClientUser:
    """Stands in for request.user when a Payroll API key is used."""
    is_authenticated = True
    is_anonymous = False
    is_active = True
    pk = id = None
    role = 'payroll_api'

    def __init__(self, client):
        self.client = client
        self.username = f'api:{client.name}'


class ApiKeyAuthentication(authentication.BaseAuthentication):
    """`Authorization: Bearer itlpay_...` - a key generated in Admin → Payroll integration."""

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).decode()
        if not header.startswith('Bearer ' + KEY_PREFIX):
            return None
        client = ApiClient.objects.filter(key_hash=hash_key(header[7:].strip()), is_active=True).first()
        if client is None:
            raise exceptions.AuthenticationFailed('Invalid or revoked API key.')
        now = timezone.now()
        if not client.last_used_at or (now - client.last_used_at).total_seconds() > 60:
            ApiClient.objects.filter(pk=client.pk).update(last_used_at=now)
        return _ClientUser(client), client

    def authenticate_header(self, request):
        return 'Bearer'


class HasApiKey(permissions.BasePermission):
    def has_permission(self, request, view):
        return isinstance(request.auth, ApiClient)


class IsCompanyAdmin(permissions.BasePermission):
    """HRMS admin or master (signed in normally) - may manage the company's API keys."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and getattr(request.user, 'role', '') in ('admin', 'master'))
