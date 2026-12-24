from rest_framework import permissions

class IsAdminUser(permissions.BasePermission):
    """
    Allows access only to users with role = 'admin'
    """

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == 'admin'


class IsMaster(permissions.BasePermission):
    """
    Allows access only to users with role = 'master'
    """

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == 'master'


class IsCompanyChatUser(permissions.BasePermission):
    """
    Allows access to chat features for users in roles: admin, employee.
    """

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role in ("admin", "employee")


class CanReadCompanyCalendar(permissions.BasePermission):
    """
    Admin or employee with a company can read company calendar / holiday events (list & retrieve).
    """

    def has_permission(self, request, view):
        u = request.user
        if not u.is_authenticated:
            return False
        if not getattr(u, "company_id", None):
            return False
        return u.role in ("admin", "employee")


class ReadOnlyOrAdmin(permissions.BasePermission):
    """Everyone signed in can read; only admins and masters can add, change or delete."""

    def has_permission(self, request, view):
        u = request.user
        return u.is_authenticated and (request.method in permissions.SAFE_METHODS or u.role in ("admin", "master"))


class OwnRecordOrAdmin(permissions.BasePermission):
    """Bookings are edited by admins only (employees cancel and book again). Employees may delete their own. Actions check for themselves."""

    def has_object_permission(self, request, view, obj):
        if view.action not in ("update", "partial_update", "destroy") or request.user.role in ("admin", "master"):
            return True
        return view.action == "destroy" and getattr(obj.employee, "user_id", None) == request.user.pk
