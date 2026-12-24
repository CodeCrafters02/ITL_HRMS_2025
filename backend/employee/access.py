"""Who may see and change performance and learning records."""
from django.db.models import Q
from rest_framework import serializers


def is_admin(user):
    return user.is_authenticated and getattr(user, 'role', '') == 'admin'


def company_id(user):
    return getattr(user, 'company_id', None) or getattr(user.employee_profile, 'company_id', None)


def owned(user):
    """Records of the user's company, plus old ones saved before they had a company."""
    cid = company_id(user)
    return Q(company_id=cid) | Q(company__isnull=True) if cid else Q(pk__in=[])


OWNER_PATHS = ('company_id', 'employee.company_id', 'course.company_id', 'cycle.company_id', 'assessment.course.company_id',
               'learning_path.created_by.company_id', 'created_by.company_id')


def owner_of(obj):
    for path in OWNER_PATHS:
        value = obj
        for part in path.split('.'):
            value = getattr(value, part, None)
        if value:
            return value
    return None


class SameCompany:
    """Serializer mixin: every linked record must belong to the signed-in person's company."""

    def validate(self, attrs):
        request = self.context.get('request')
        if request:
            cid = company_id(request.user)
            for name, value in attrs.items():
                linked = value if isinstance(value, (list, tuple)) else [value]
                if any(hasattr(v, '_meta') and owner_of(v) not in (None, cid) for v in linked):
                    raise serializers.ValidationError({name: 'This record belongs to another company.'})
        return super().validate(attrs)
