from rest_framework import viewsets, generics, status
from rest_framework.exceptions import ValidationError
from rest_framework import exceptions as drf_exceptions
from django.shortcuts import get_object_or_404
import pytz
import string
from rest_framework.decorators import action
from rest_framework.response import Response
from django.utils.timezone import localtime
from django.db.models import Sum, Q, Count
from django.utils import timezone
from django.utils.dateparse import parse_date
from datetime import datetime, timedelta, time
from calendar import monthrange
from django.db import transaction
import calendar
from django.contrib.auth import authenticate
from rest_framework_simplejwt.tokens import RefreshToken
from datetime import date
import io
import os
import mimetypes
from django.http import FileResponse
from django.utils import timezone
from .utils import cfg_weekend_days, generate_letter_pdf, fill_placeholders, validate_geofence, compute_attendance_metrics, is_rule_off_day, generate_payslip_pdf, compute_loan_emi, compute_asset_deductions, compute_loan_disbursement, compute_salary_structure_allowances
from decimal import Decimal, ROUND_HALF_UP
from django.core.mail import EmailMessage
from django.core.files.base import ContentFile
import uuid
from rest_framework.views import APIView
from rest_framework.response import Response
import re
import urllib.parse
import requests
from rest_framework.permissions import IsAuthenticated, AllowAny
from .permissions import IsMaster, IsAdminUser, IsCompanyChatUser, CanReadCompanyCalendar, OwnRecordOrAdmin, ReadOnlyOrAdmin
from .serializers import *
from .models import *
from . import login_guard
from .outlook import OutlookMailAPIView, save_ms_refresh_token, sync_ms_profile_photo_later
from .teams import TeamsSSOAPIView

from rest_framework import filters
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django_filters.rest_framework import DjangoFilterBackend
from .chat_serializers import (
    ChatConversationSerializer,
    ChatMessageSerializer,
)


class CustomPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 1000  # dropdowns load whole lists; tables ask for 10-100


class SortFilter(filters.BaseFilterBackend):
    """`?ordering=<column>` or `-<column>`, limited to the columns named in the view's `sort_map`."""

    def filter_queryset(self, request, queryset, view):
        key = (request.query_params.get('ordering') or '').strip()
        fields = getattr(view, 'sort_map', {}).get(key.lstrip('-'))
        if fields:
            sign = '-' if key.startswith('-') else ''
            return queryset.order_by(*(sign + f for f in fields), '-pk')
        return queryset if queryset.ordered else queryset.order_by('-pk')


def in_use(what, **counts):
    """409 answer explaining why something can't be deleted, or None when nothing uses it."""
    used = [f"{n} {label if n != 1 else label.rstrip('s')}" for label, n in counts.items() if n]
    if not used:
        return None
    return Response({'detail': f"This {what} is used by {' and '.join(used)}. Move them to another {what} first, then delete it."},
                    status=status.HTTP_409_CONFLICT)


class MyIPAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')
        return Response({'ip': ip})


class CustomPasswordChangeAPIView(generics.UpdateAPIView):
    serializer_class = CustomPasswordChangeSerializer
    permission_classes = [IsAuthenticated]

    def update(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)


class MasterRegisterViewSet(viewsets.ModelViewSet):
    queryset = UserRegister.objects.filter(role='master')
    serializer_class = UserRegisterSerializer

    def get_permissions(self):
        # Creating the very first master is open (first-time setup); everything else needs a master login.
        if self.action == 'create' and not UserRegister.objects.filter(role='master').exists():
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated(), IsMaster()]

    def create(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data.get('email')
        if UserRegister.objects.filter(email=email).exists():
            return Response({"detail": "Email already exists."}, status=status.HTTP_400_BAD_REQUEST)
        if serializer.validated_data['role'] != 'master':
            return Response({"error": "Role must be 'master'"}, status=status.HTTP_400_BAD_REQUEST)
        self.perform_create(serializer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
class UserManagementViewSet(viewsets.ModelViewSet):
    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated, IsMaster]  # user accounts of every company: masters only
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['username', 'email', 'first_name', 'last_name', 'role', 'company__name']
    ordering_fields = ['id', 'username', 'email', 'role', 'company__name', 'is_active']
    ordering = ['id']

    def get_queryset(self):
        queryset = UserRegister.objects.select_related('company').all()
        params = self.request.query_params
        created_by = params.get('created_by')
        if created_by:
            queryset = queryset.filter(created_by=created_by)
        role = params.get('role')
        if role in ('master', 'admin', 'employee'):
            queryset = queryset.filter(role=role)
        company = params.get('company')
        if company == 'none':
            queryset = queryset.filter(company__isnull=True)
        elif company and company.isdigit():
            queryset = queryset.filter(company_id=int(company))
        is_active = params.get('is_active')
        if is_active in ('true', 'false'):
            queryset = queryset.filter(is_active=(is_active == 'true'))
        return queryset

    @action(detail=False, methods=['get'])
    def summary(self, request):
        counts = UserRegister.objects.aggregate(
            total=Count('id'),
            active=Count('id', filter=Q(is_active=True)),
            inactive=Count('id', filter=Q(is_active=False)),
            masters=Count('id', filter=Q(role='master')),
            admins=Count('id', filter=Q(role='admin')),
            employees=Count('id', filter=Q(role='employee')),
        )
        return Response(counts)

    def perform_create(self, serializer):
        user = self.request.user
        if user.is_authenticated:
            serializer.save(created_by=user)
        else:
            serializer.save()

    @staticmethod
    def _is_last_active_master(target):
        return (target.role == 'master' and target.is_active
                and not UserRegister.objects.filter(role='master', is_active=True).exclude(pk=target.pk).exists())

    def perform_update(self, serializer):
        target, me = serializer.instance, self.request.user
        data = serializer.validated_data
        loses_master = ('role' in data and data['role'] != 'master') or data.get('is_active') is False
        if target.pk == me.pk and loses_master:
            raise drf_exceptions.ValidationError({"detail": "You cannot deactivate your own account or remove your own master role."})
        if loses_master and self._is_last_active_master(target):
            raise drf_exceptions.ValidationError({"detail": "This is the last active master account. Add another master first."})
        serializer.save()

    def perform_destroy(self, instance):
        if instance.pk == self.request.user.pk:
            raise drf_exceptions.ValidationError({"detail": "You cannot delete your own account."})
        if self._is_last_active_master(instance):
            raise drf_exceptions.ValidationError({"detail": "This is the last active master account and cannot be deleted."})
        instance.delete()


class AdminRegisterViewSet(viewsets.ModelViewSet):
    serializer_class = AdminRegisterSerializer
    permission_classes = [IsAuthenticated, IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['username', 'email', 'first_name', 'last_name', 'company__name']
    ordering_fields = ['id', 'username', 'email', 'first_name', 'company__name']
    ordering = ['id']

    def get_queryset(self):
        unassigned = self.request.query_params.get('unassigned') == 'true'
        include_id = self.request.query_params.get('include_id')
        include_id = include_id if include_id and include_id.isdigit() else None
        
        queryset_filter = Q(role='admin')
        
        if unassigned:
            if include_id:
                queryset_filter &= (Q(company__isnull=True) | Q(id=include_id))
            else:
                queryset_filter &= Q(company__isnull=True)
            
        assigned = self.request.query_params.get('assigned')
        if assigned in ('true', 'false'):
            queryset_filter &= Q(company__isnull=(assigned == 'false'))

        return UserRegister.objects.filter(queryset_filter).select_related('company')

    def update(self, request, pk=None, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        try:
            admin = UserRegister.objects.get(pk=pk, role='admin')
        except UserRegister.DoesNotExist:
            return Response({'detail': 'Admin not found.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = AdminRegisterSerializer(admin, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def create(self, request):
        serializer = AdminRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
class PasswordChangeView(generics.UpdateAPIView):
    serializer_class = PasswordChangeSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user

    def update(self, request, *args, **kwargs):
        user = self.get_object()
        serializer = self.get_serializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        user.set_password(serializer.validated_data['new_password'])
        user.save()

        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)

class MasterDashboardView(APIView):
    permission_classes = [IsAuthenticated,IsMaster]

    def get(self, request):
        user = request.user

        if user.role != 'master':
            return Response(
                {"detail": "You are not authorized for this dashboard."},
                status=status.HTTP_403_FORBIDDEN
            )

        from django.db.models.functions import TruncMonth
        from app.models import Employee

        now = timezone.now()
        users = UserRegister.objects.all()
        admins_by_company = {}
        for row in users.filter(role='admin').order_by('username').values('company_id', 'username', 'email'):
            admins_by_company.setdefault(row['company_id'], []).append({'username': row['username'], 'email': row['email']})
        companies = Company.objects.annotate(
            employee_count=Count('users', filter=Q(users__role='employee'), distinct=True),
            active_employee_count=Count('users', filter=Q(users__role='employee', users__is_active=True), distinct=True),
        ).order_by('name')

        companies_data = [{
            "id": company.id,
            "name": company.name,
            "address": company.address,
            "location": company.location,
            "email": company.email,
            "phone_number": company.phone_number,
            "logo": request.build_absolute_uri(company.logo.url) if company.logo else None,
            "admins": admins_by_company.get(company.id, []),
            "employee_count": company.employee_count,
            "active_employee_count": company.active_employee_count,
            "entra_auto_sync": company.entra_auto_sync,
            "entra_last_sync_at": company.entra_last_sync_at,
            "created_at": company.created_at,
        } for company in companies]

        # New accounts per month, last 6 months (oldest first, empty months included)
        start = (now.replace(day=1, hour=0, minute=0, second=0, microsecond=0) - timedelta(days=150)).replace(day=1)
        joined = {r['m'].strftime('%Y-%m'): r['n'] for r in users.filter(date_joined__gte=start)
                  .annotate(m=TruncMonth('date_joined')).values('m').annotate(n=Count('id')) if r['m']}
        growth, cursor = [], start
        for _ in range(6):
            key = cursor.strftime('%Y-%m')
            growth.append({"month": key, "label": cursor.strftime('%b'), "count": joined.get(key, 0)})
            cursor = (cursor + timedelta(days=32)).replace(day=1)

        recent = [{
            "id": u.id, "username": u.username, "email": u.email, "role": u.role,
            "name": f"{u.first_name} {u.last_name}".strip(),
            "company": u.company.name if u.company_id else None,
            "last_login": u.last_login,
        } for u in users.filter(last_login__isnull=False).select_related('company').order_by('-last_login')[:6]]

        return Response({
            "companies": companies_data,
            "total_companies": len(companies_data),
            "total_admins": users.filter(role='admin').count(),
            "total_masters": users.filter(role='master').count(),
            "total_employees": users.filter(role='employee').count(),
            "active_users": users.filter(is_active=True).count(),
            "inactive_users": users.filter(is_active=False).count(),
            "new_users_30d": users.filter(date_joined__gte=now - timedelta(days=30)).count(),
            "signed_in_24h": users.filter(last_login__gte=now - timedelta(hours=24)).count(),
            "employees_with_profile": Employee.objects.count(),
            "growth": growth,
            "recent_logins": recent,
            "generated_at": now,
        })

def get_client_ip(request):
    x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded_for:
        ip = x_forwarded_for.split(',')[0]
    else:
        ip = request.META.get('REMOTE_ADDR')
    return ip

class LoginAPIView(APIView):

    def post(self, request):
        username, password = str(request.data.get("username") or "").strip(), str(request.data.get("password") or "")
        tries = [(f"login:{username.lower()}:{login_guard.client_ip(request)}", 10), (f"login:{username.lower()}", 50)]
        if any(login_guard.blocked(key, limit) for key, limit in tries):
            return login_guard.wait_response()

        # Login with either username or email
        match = UserRegister.objects.filter(username=username).first() or UserRegister.objects.filter(email__iexact=username).first() if username else None
        user = authenticate(username=match.username, password=password) if match else None
        for key, _ in tries:
            login_guard.clear(key) if user else login_guard.count(key)

        if user is not None:
            RelievedEmployee.apply_due()  # last working day may have passed since the last background run
            # Check Employee profile activation status directly
            if hasattr(user, 'employee') and not user.employee.is_active:
                return Response({"detail": "Your employee account is inactive. Please contact HR."}, status=status.HTTP_403_FORBIDDEN)

            if not user.is_active:
                return Response({"detail": "User account is disabled."}, status=status.HTTP_403_FORBIDDEN)

            # ✅ Issue JWT tokens
            UserRegister.objects.filter(pk=user.pk).update(last_login=timezone.now())
            refresh = RefreshToken.for_user(user)
            access_token = str(refresh.access_token)
            refresh_token = str(refresh)

            # Update status to online
            if hasattr(user, 'employee'):
                from employee.presence_engine import set_manual_status
                set_manual_status(user.employee, 'online')

            return Response({
                "access": access_token,
                "refresh": refresh_token,
                "id": user.id,
                "username": user.username,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "role": user.role,
                "is_reporting_manager": user.is_reporting_manager
            }, status=status.HTTP_200_OK)

        return Response({"detail": "Invalid credentials"}, status=status.HTTP_401_UNAUTHORIZED)
     
from rest_framework import filters
from rest_framework.pagination import PageNumberPagination

class CompanyWithAdminViewSet(viewsets.ModelViewSet):
    queryset = Company.objects.all()
    serializer_class = CompanyWithAdminSerializer
    permission_classes = [IsAuthenticated, IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'email', 'location', 'phone_number']
    ordering_fields = ['id', 'name', 'email', 'location', 'employee_count']
    ordering = ['id']

    def get_queryset(self):
        queryset = Company.objects.annotate(
            employee_count=Count('users', filter=Q(users__role='employee'), distinct=True),
            admin_count=Count('users', filter=Q(users__role='admin'), distinct=True),
        )
        has_admin = self.request.query_params.get('has_admin')
        if has_admin == 'true':
            queryset = queryset.filter(admin_count__gt=0)
        elif has_admin == 'false':
            queryset = queryset.filter(admin_count=0)
        return queryset

    def get_serializer_context(self):
        return {'request': self.request}


class CompanyLogoAPIView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        company = getattr(request.user, 'company', None)
        if not company:
            return Response({'detail': 'No company found.'}, status=404)
        
        serializer = CompanyWithAdminSerializer(company, context={'request': request})
        return Response(serializer.data)


class CompanyUpdateAPIView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    
    def get(self, request):
       
        user = request.user
        company = getattr(user, 'company', None)
        if not company:
            return Response({"detail": "No company found for user."}, status=status.HTTP_404_NOT_FOUND)
        serializer = CompanySerializer(company, context={"request": request})
        return Response(serializer.data, status=status.HTTP_200_OK)

    def put(self, request, pk):
        try:
            company = Company.objects.get(pk=pk)
        except Company.DoesNotExist:
            return Response({"detail": "Company not found."}, status=status.HTTP_404_NOT_FOUND)

        if company.pk != getattr(request.user, 'company_id', None):
            return Response({"detail": "You can only update your own company."}, status=status.HTTP_403_FORBIDDEN)

        serializer = CompanySerializer(company, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


_HEX_RE = re.compile(r'^#[0-9a-fA-F]{6}$')
_LOGO_TYPES = {'image/png', 'image/jpeg', 'image/webp', 'image/gif'}
_LOGO_MAX_BYTES = 2 * 1024 * 1024
_THEME_PRESETS = {'', 'emerald', 'indigo', 'sunset', 'rose', 'teal', 'violet', 'crimson', 'navy', 'slate'}


class CompanyBrandingAPIView(APIView):
    """GET: any authenticated user of the company. PATCH: company admin only."""
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == 'GET':
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsAdminUser()]

    def _company(self, request):
        return getattr(request.user, 'company', None)

    def get(self, request):
        company = self._company(request)
        if not company:
            return Response({"detail": "No company found for user."}, status=status.HTTP_404_NOT_FOUND)
        return Response(CompanyBrandingSerializer(company, context={"request": request}).data)

    def patch(self, request):
        company = self._company(request)
        if not company:
            return Response({"detail": "No company found for user."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        errors = {}

        if 'name' in data:
            name = (data.get('name') or '').strip()
            if len(name) < 2 or len(name) > 100:
                errors['name'] = 'Company name must be between 2 and 100 characters.'
            else:
                company.name = name

        for field in ('theme_primary', 'theme_mid', 'theme_accent'):
            if field in data:
                val = (data.get(field) or '').strip()
                if val and not _HEX_RE.match(val):
                    errors[field] = 'Use a 6-digit hex colour such as #0062E0.'
                else:
                    setattr(company, field, val.lower())
        if 'theme_preset' in data:
            preset = (data.get('theme_preset') or '').strip()
            if preset not in _THEME_PRESETS:
                errors['theme_preset'] = 'Unknown theme preset.'
            else:
                company.theme_preset = preset

        logo = request.FILES.get('logo')
        if logo:
            if logo.content_type not in _LOGO_TYPES:
                errors['logo'] = 'Logo must be a PNG, JPG, WebP or GIF image.'
            elif logo.size > _LOGO_MAX_BYTES:
                errors['logo'] = 'Logo must be 2 MB or smaller.'

        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        remove_logo = str(data.get('remove_logo', '')).lower() in ('1', 'true', 'yes')
        if logo or remove_logo:
            if company.logo:
                company.logo.delete(save=False)
            company.logo = logo if logo else None

        company.save()
        return Response(CompanyBrandingSerializer(company, context={"request": request}).data)


class AdminDashboardAPIView(APIView):
    permission_classes = [IsAuthenticated,IsAdminUser]
    def get(self, request):
        tz = pytz.timezone('Asia/Kolkata')
        now = timezone.localtime(timezone.now(), tz)
        today = now.date()
        company = request.user.company

        # Personal birthday message for the admin
        birthday_message = None
        emp_profile = request.user.employee_profile
        if emp_profile and emp_profile.date_of_birth:
            if emp_profile.date_of_birth.day == today.day and emp_profile.date_of_birth.month == today.month:
                birthday_message = f"Happy Birthday, {request.user.first_name or request.user.username}! 🎉"

        # Department count
        total_departments = Department.objects.filter(company=company).count()

        # Leaves today
        leaves_today = EmpLeave.objects.filter(
            company=company,
            from_date__lte=today,
            to_date__gte=today,
            status='Approved'
        ).count()

        # Employee Overview (excluding admin/master roles)
        base_employee_qs = Employee.objects.filter(company=company, is_active=True).exclude(user__role__in=['admin', 'master'])
        total_employees = base_employee_qs.count()
        active_employees_count = total_employees
        inactive_employees = Employee.objects.filter(company=company, is_active=False).exclude(user__role__in=['admin', 'master']).count()
        new_joinees = Employee.objects.filter(
            company=company,
            date_of_joining__year=today.year,
            date_of_joining__month=today.month
        ).exclude(user__role__in=['admin', 'master']).count()
        
        exits_this_month = Employee.objects.filter(
            company=company,
            relieved_info__relieving_date__year=today.year,
            relieved_info__relieving_date__month=today.month
        ).exclude(user__role__in=['admin', 'master']).count()
        # Upcoming Birthdays (next 30 days)
        # NOTE: month/day range filtering breaks across month/year boundaries.
        # Compute each employee's next birthday date and filter in Python (company sizes are typically manageable).
        next_30 = today + timezone.timedelta(days=30)
        upcoming_birthdays = []
        for e in base_employee_qs.only('id', 'first_name', 'last_name', 'date_of_birth'):
            dob = e.date_of_birth
            if not dob:
                continue
            try:
                next_bday = dob.replace(year=today.year)
            except ValueError:
                # Handle Feb 29 in non-leap years: treat as Feb 28
                next_bday = timezone.datetime(today.year, 2, 28).date()
            if next_bday < today:
                try:
                    next_bday = next_bday.replace(year=today.year + 1)
                except ValueError:
                    next_bday = timezone.datetime(today.year + 1, 2, 28).date()
            if today <= next_bday <= next_30:
                upcoming_birthdays.append((next_bday, e))
        upcoming_birthdays.sort(key=lambda x: x[0])
        

        # Attendance Snapshot - Calculate based on shift timing
        from .day_status import day_rows, summarize
        week = day_rows(company, base_employee_qs.select_related('shift_assigned'), today - timedelta(days=6), today)
        attendance_snapshot = summarize([r for r in week if r['current']])
        attendance_trend = []
        for n in range(6, -1, -1):
            d = today - timedelta(days=n)
            attendance_trend.append({'date': d, **summarize([r for r in week if r['date'] == str(d)])})

        # Pending Leave Requests
        pending_leaves = EmpLeave.objects.filter(company=company, status='Pending').count()

        from employee.models import RegistrationRequest
        pending = {
            'leave': pending_leaves,
            'wfh': WFHRequest.objects.filter(employee__company=company, status='pending').count(),
            'seats': SeatBooking.objects.filter(employee__company=company, status='pending', is_active=True).count(),
            'rooms': ConferenceRoomBooking.objects.filter(room__company=company, status='pending').count(),
            'registrations': RegistrationRequest.objects.filter(Q(company=company) | Q(company__isnull=True), status='pending').count(),
            'assets': AssetRequest.objects.filter(company=company, approval_status='pending').count(),
        }
        departments = list(Department.objects.filter(company=company)
                           .annotate(people=Count('employees', filter=Q(employees__is_active=True) & ~Q(employees__user__role__in=['admin', 'master'])))
                           .order_by('-people', 'department_name').values('id', 'department_name', 'people'))

        return Response({
            "department_count": total_departments,
            "leaves_today": leaves_today,
            "employee_overview": {
                "total": total_employees,
                "active": active_employees_count,
                "inactive": inactive_employees,
                "new_joinees": new_joinees,
                "exits_this_month": exits_this_month,
            },
            "upcoming_birthdays": [
                {
                    "name": f"{(e.first_name or '').strip()} {(e.last_name or '').strip()}".strip() or str(e.employee_id or e.id),
                    "date_of_birth": e.date_of_birth,
                }
                for _, e in upcoming_birthdays
            ],
           
            "attendance_snapshot": attendance_snapshot,
            "pending_leave_requests": pending_leaves,
            "attendance_trend": attendance_trend,
            "pending": pending,
            "departments": departments,
            "birthday_message": birthday_message,
        })


class DepartmentViewSet(viewsets.ModelViewSet):
    serializer_class = DepartmentSerializer
    permission_classes = [IsAuthenticated, IsAdminUser | IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'department_name': ('department_name',), 'creation_date': ('creation_date',)}
    search_fields = ['department_name']
    
    def get_queryset(self):
        user = self.request.user
        if user.role == 'master':
            qs = Department.objects.all().order_by('id')
            company = self.request.query_params.get('company')
            return qs.filter(company_id=company) if company and company.isdigit() else qs
        return Department.objects.filter(company=user.company).order_by('id')

    def perform_create(self, serializer):
        company = self.request.user.company
        if not company:
            raise serializers.ValidationError({"company": "No company found for the current user."})
        serializer.save(company=company)

    def destroy(self, request, *args, **kwargs):
        d = self.get_object()
        return in_use('department', employees=d.employees.count(), designations=d.designation_set.count()) or super().destroy(request, *args, **kwargs)


class LevelViewSet(viewsets.ModelViewSet):
    serializer_class = LevelSerializer
    permission_classes = [IsAuthenticated, IsAdminUser | IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'level_name': ('level_name',)}
    search_fields = ['level_name', 'description']
   
    def get_queryset(self):
        user = self.request.user
        if user.role == 'master':
            qs = Level.objects.all().order_by('id')
            company = self.request.query_params.get('company')
            return qs.filter(company_id=company) if company and company.isdigit() else qs
        return Level.objects.filter(company=user.company).order_by('id')

    def perform_create(self, serializer):
        company = self.request.user.company
        if not company:
            raise serializers.ValidationError({"company": "No company found for the current user."})
        serializer.save(company=company)

    def destroy(self, request, *args, **kwargs):
        lv = self.get_object()
        return in_use('level', employees=lv.employees.count(), designations=lv.designations.count()) or super().destroy(request, *args, **kwargs)


class DesignationViewSet(viewsets.ModelViewSet):
    serializer_class = DesignationSerializer
    permission_classes = [IsAuthenticated, IsAdminUser | IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'designation_name': ('designation_name',), 'department_name': ('department__department_name',), 'level_name': ('level__level_name',)}
    search_fields = ['designation_name', 'department__department_name', 'level__level_name']
   
    def get_queryset(self):
        user = self.request.user
        if user.role == 'master':
            qs = Designation.objects.select_related('department', 'level').order_by('id')
            company = self.request.query_params.get('company')
            if company and company.isdigit():
                qs = qs.filter(company_id=company)
        else:
            qs = Designation.objects.filter(company=user.company).select_related('department', 'level').order_by('id')

        dept = self.request.query_params.get('department')
        if dept and dept.isdigit():
            qs = qs.filter(department_id=dept)
        lvl = self.request.query_params.get('level')
        if lvl and lvl.isdigit():
            qs = qs.filter(level_id=lvl)
        return qs

    def perform_create(self, serializer):
        company = self.request.user.company
        if not company:
            raise serializers.ValidationError({"company": "No company found for the current user."})
        serializer.save(company=company)

    def destroy(self, request, *args, **kwargs):
        d = self.get_object()
        return in_use('designation', employees=d.employees.count()) or super().destroy(request, *args, **kwargs)


class EmployeeViewSet(viewsets.ModelViewSet):
    queryset = Employee.objects.all()
    serializer_class = EmployeeSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = [
        'employee_id',
        'first_name',
        'middle_name',
        'last_name',
        'email',
        'mobile',
        'department__department_name',
        'designation__designation_name',
        'level__level_name',
    ]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated])
    def toggle_work_location(self, request, pk=None):
        if not (request.user.role == 'admin' or request.user.role == 'master'):
            return Response({"detail": "Only admins can manually toggle work location."}, status=status.HTTP_403_FORBIDDEN)
        
        employee = self.get_object()
        old_loc = employee.work_location
        new_loc = 'home' if old_loc == 'office' else 'office'
        reason = request.data.get('reason', f"Direct change by {request.user.username}")

        employee.work_location = new_loc
        employee.save()

        # Create log
        WorkLocationLog.objects.create(
            employee=employee,
            from_location=old_loc,
            to_location=new_loc,
            changed_by=getattr(request.user, 'employee_profile', None),
            reason=reason
        )

        return Response({
            "detail": f"Successfully changed {employee.full_name}'s location to {new_loc}",
            "work_location": new_loc
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'])
    def me(self, request):
        emp_profile = getattr(request.user, 'employee_profile', None)
        if not emp_profile:
            return Response({"error": "No employee profile found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = self.get_serializer(emp_profile)
        return Response(serializer.data)

    def _ensure_employee_profiles_for_company(self, company):
        """
        Ensure every employee `UserRegister` in this company has an `Employee` profile.
        This fixes mismatches where SSO-created users exist without an Employee record,
        causing Admin "Employee Register" to appear incomplete.
        """
        if not company:
            return

        # Users with role=employee but no Employee profile (OneToOne reverse is `employee` by default)
        missing_profile_users = (
            UserRegister.objects.filter(role__in=["employee", "admin"], company=company, employee__isnull=True)
            .only("id", "first_name", "last_name", "email", "company_id")
        )

        for u in missing_profile_users:
            if not u.email:
                continue

            # Prefer linking an existing Employee row (created earlier via HR) by email+company
            existing = (
                Employee.objects.filter(company=company, email__iexact=u.email)
                .select_related("company")
                .first()
            )
            if existing:
                if not existing.user_id:
                    existing.user_id = u.id
                    # Backfill basic fields if empty
                    if not existing.first_name:
                        existing.first_name = u.first_name or existing.first_name
                    if not existing.last_name:
                        existing.last_name = u.last_name or existing.last_name
                    if not existing.email:
                        existing.email = u.email
                    existing.save(update_fields=["user", "first_name", "last_name", "email"])
                continue

            # Otherwise create a lightweight Employee profile
            Employee.objects.create(
                user_id=u.id,
                company=company,
                first_name=u.first_name or None,
                last_name=u.last_name or None,
                email=u.email,
            )

    # What an employee (not admin/master) may see of a coworker: directory details only. Their own record, and every
    # record for admins, is returned in full. ID numbers and files, bank, salary, contact and family details are not.
    COWORKER_FIELDS = {
        'id', 'employee_id', 'first_name', 'middle_name', 'last_name', 'full_name', 'email', 'photo',
        'company', 'company_name', 'department', 'department_name', 'designation', 'designation_name',
        'level', 'reporting_manager', 'reporting_manager_name', 'reporting_level', 'reporting_level_name',
        'date_of_joining', 'work_location', 'is_active',
    }

    def _redact(self, item):
        user = self.request.user
        if getattr(user, 'role', '') in ('admin', 'master') or not isinstance(item, dict):
            return item
        own = getattr(getattr(user, 'employee_profile', None), 'pk', None)
        if item.get('id') == own:
            return item
        return {k: v for k, v in item.items() if k in self.COWORKER_FIELDS}

    def list(self, request, *args, **kwargs):
        resp = super().list(request, *args, **kwargs)
        if isinstance(resp.data, dict) and isinstance(resp.data.get('results'), list):
            resp.data['results'] = [self._redact(d) for d in resp.data['results']]
        elif isinstance(resp.data, list):
            resp.data = [self._redact(d) for d in resp.data]
        return resp

    def retrieve(self, request, *args, **kwargs):
        resp = super().retrieve(request, *args, **kwargs)
        resp.data = self._redact(resp.data)
        return resp

    def get_permissions(self):
        # Employees can view (list/retrieve) employees from their company,
        # but cannot create/update/delete.
        if self.action in ['list', 'retrieve', 'get_reporting_manager_choices', 'me']:
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUser | IsMaster]
        return [permission() for permission in permission_classes]

    def get_queryset(self):
        user = self.request.user
        qs = Employee.objects.all()
        if user.role != 'master':
            company = getattr(user, 'company', None)
            if not company:
                # Fallback (SSO/legacy): infer company from linked employee profile
                emp = Employee.objects.filter(user=user).select_related('company').first()
                company = emp.company if emp else None
            if company:
                # Keep the Employee register complete for this company
                self._ensure_employee_profiles_for_company(company)
                qs = qs.filter(company=company)
                include_admins = self.request.query_params.get('include_admins', 'false').lower() == 'true'
                if not include_admins:
                    qs = qs.exclude(user__role__in=['admin', 'master'])
            else:
                qs = qs.none()

        dept_id = self.request.query_params.get('department')
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        desig_id = self.request.query_params.get('designation')
        if desig_id:
            qs = qs.filter(designation_id=desig_id)
        is_active = self.request.query_params.get('is_active')
        if is_active is not None and is_active != '':
            qs = qs.filter(is_active=(is_active.lower() in ['true', '1', 'active']))

        company_id = self.request.query_params.get('company')
        if company_id and user.role == 'master':
            qs = qs.filter(company_id=company_id)

        ordering = (self.request.query_params.get('ordering') or '').strip()
        sortable = {'employee_id', 'first_name', 'email', 'company__name', 'department__department_name', 'designation__designation_name', 'is_active'}
        order = ordering if ordering.lstrip('-') in sortable else 'employee_id'

        return qs.select_related(
            'department', 'designation', 'level', 'reporting_manager', 
            'reporting_level', 'shift_assigned'
        ).order_by(order, 'id')

    def perform_destroy(self, instance):
        """
        When deleting an Employee, also delete the linked UserRegister account.
        The OneToOneField CASCADE only works UserRegister→Employee (not reverse),
        so we must manually clean up the UserRegister to avoid orphaned login accounts.
        """
        linked_user = instance.user
        instance.delete()
        if linked_user:
            linked_user.delete()

    @action(detail=False, methods=['get'], url_path='get-reporting-manager-choices')
    def get_reporting_manager_choices(self, request):
        company = getattr(request.user, 'company', None)
        if not company:
            return Response({"error": "User has no company"}, status=status.HTTP_400_BAD_REQUEST)

        reporting_level_id = request.query_params.get('reporting_level_id')

        # Fetch all levels for this company
        levels = Level.objects.filter(company=company).order_by('id')
        if reporting_level_id:
            levels = levels.filter(id=reporting_level_id)

        response_data = []

        for level in levels:
            # Find all designations for this level
            designations = Designation.objects.filter(company=company, level=level)

            # Get all employees belonging to these designations
            employees = Employee.objects.filter(
                company=company,
                designation__in=designations
            ).order_by('id')

            level_data = {
                "level_id": level.id,
                "level_name": level.level_name,
                "employees": [
                    {
                        "id": emp.id,
                        "name": emp.full_name or emp.user.first_name or emp.user.username
                    }
                    for emp in employees
                ]
            }

            response_data.append(level_data)

        return Response(response_data, status=status.HTTP_200_OK)

    
class SupplyItemViewSet(viewsets.ModelViewSet):
    serializer_class = SupplyItemSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = CustomPagination

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsAdminUser()]
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {k: (k,) for k in ('item_code', 'item_name', 'sub_category', 'available_quantity')}
    search_fields = ['item_code', 'item_name', 'vendor_details', 'sub_category']

    def get_queryset(self):
        return SupplyItem.objects.filter(company=self.request.user.company).order_by('item_code')


class FixedAssetViewSet(viewsets.ModelViewSet):
    serializer_class = FixedAssetSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = CustomPagination
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {k: (k,) for k in ('asset_tag', 'category', 'model_brand', 'status')}
    search_fields = ['asset_tag', 'serial_number', 'model_brand', 'category', 'status']

    def get_queryset(self):
        qs = FixedAsset.objects.filter(company=self.request.user.company).select_related(
            'assigned_to', 'variable_supply_item'
        )
        if getattr(self.request.user, 'role', None) == 'employee':
            emp = getattr(self.request.user, 'employee_profile', None)
            if emp:
                qs = qs.filter(assigned_to=emp)
            else:
                qs = qs.none()
        return qs

    def perform_create(self, serializer):
        if self.request.user.role != 'admin':
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only admins can create assets.")
        serializer.save()

    def perform_update(self, serializer):
        if self.request.user.role != 'admin':
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only admins can update assets.")
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role != 'admin':
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only admins can delete assets.")
        instance.delete()


class AssetRequestViewSet(viewsets.ModelViewSet):
    serializer_class = AssetRequestSerializer
    pagination_class = CustomPagination
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    filter_backends = [filters.SearchFilter, DjangoFilterBackend]
    filterset_fields = ['approval_status', 'batch_id']
    search_fields = ['remarks', 'approval_status', 'requested_by__first_name', 'requested_by__last_name']

    def get_permissions(self):
        # Employees can create requests and view their own.
        if self.action in ("create", "list", "retrieve", "destroy", "order"):
            return [IsAuthenticated()]
        # Only admins can approve/edit/delete requests
        return [IsAuthenticated(), IsAdminUser()]

    def get_queryset(self):
        qs = AssetRequest.objects.filter(company=self.request.user.company).select_related(
            'requested_by', 'related_fixed_asset', 'related_supply_item'
        )
        if getattr(self.request.user, 'role', None) == 'employee':
            emp = getattr(self.request.user, 'employee_profile', None)
            if emp:
                qs = qs.filter(requested_by=emp)
            else:
                qs = qs.none()
        kind = self.request.query_params.get('kind')
        if kind == 'core':
            qs = qs.filter(related_fixed_asset__isnull=False)
        elif kind == 'supply':
            qs = qs.filter(related_supply_item__isnull=False)
        return qs.order_by('-created_at', '-id')
    def perform_create(self, serializer):
        u = self.request.user
        emp = getattr(u, 'employee_profile', None) if getattr(u, 'role', None) == 'employee' else None
        
        if u.role == 'employee' and not emp:
            raise serializers.ValidationError({"detail": "There is no employee profile for this account."})
        supply_item = serializer.validated_data.get('related_supply_item')
        qty = serializer.validated_data.get('requested_quantity', 1)

        with transaction.atomic():
            if supply_item:
                supply_item = SupplyItem.objects.select_for_update().get(pk=supply_item.pk)
                if supply_item.available_quantity < qty:
                    raise serializers.ValidationError({"detail": f"Only {supply_item.available_quantity} {supply_item.item_name} left in stock."})
                if supply_item.max_per_order and qty > supply_item.max_per_order:
                    raise serializers.ValidationError({"detail": f"You can order at most {supply_item.max_per_order} {supply_item.item_name} at a time."})
                supply_item.available_quantity -= qty
                supply_item.save(update_fields=['available_quantity', 'updated_at'])
            serializer.save(company=u.company, **({'requested_by': emp} if emp else {}))

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated])
    def order(self, request):
        """Several supply items as one order: everything is reserved, or nothing is."""
        items, note = request.data.get('items'), str(request.data.get('remarks') or '').strip()
        if not isinstance(items, list) or not 1 <= len(items) <= 50 or not all(isinstance(i, dict) for i in items):
            return Response({"detail": "Add at least one item."}, status=400)
        batch, saved = f"BATCH-{uuid.uuid4().hex[:12].upper()}", []
        with transaction.atomic():
            for i in items:
                s = self.get_serializer(data={'related_supply_item': i.get('id'), 'requested_quantity': i.get('quantity'), 'remarks': note, 'batch_id': batch})
                s.is_valid(raise_exception=True)
                if not s.validated_data.get('related_supply_item'):
                    raise serializers.ValidationError({"detail": "Choose the items from the catalog."})
                self.perform_create(s)
                saved.append(s.data)
        return Response(saved, status=201)

    def destroy(self, request, *args, **kwargs):
        if request.user.role == 'employee' and self.get_object().approval_status != 'pending':
            return Response({"detail": "This request has already been decided and can't be withdrawn."}, status=400)
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=['post'], url_path='batch-action')
    def batch_action(self, request):
        batch_id = request.data.get('batch_id')
        new_status = request.data.get('status')
        if not batch_id or not new_status:
            return Response({"detail": "batch_id and status required."}, status=400)
            
        from django.db.models import Q
        reqs = AssetRequest.objects.filter(
            Q(batch_id=batch_id) | Q(id=batch_id if str(batch_id).isdigit() else -1),
            company=request.user.company
        )
        if not reqs.exists():
            return Response({"detail": f"No requests found for ID/Batch: {batch_id}."}, status=404)

        if new_status not in dict(AssetRequest.APPROVAL_CHOICES):
            return Response({"detail": "Choose approved, rejected or pending."}, status=400)
        payment = None
        if new_status == 'approved' and request.data.get('employee_payment_amount') not in (None, ''):
            try:
                payment = Decimal(str(request.data['employee_payment_amount']))
            except ArithmeticError:
                payment = Decimal('-1')
            if not payment.is_finite() or payment < 0:
                return Response({"detail": "Enter the employee payment as a number, 0 or more."}, status=400)

        with transaction.atomic():
            for index, r in enumerate(reqs.order_by('id')):
                item = SupplyItem.objects.select_for_update().filter(pk=r.related_supply_item_id).first()
                was_rejected = r.approval_status == 'rejected'
                if item and was_rejected != (new_status == 'rejected'):
                    # Rejecting returns the reserved stock; taking a rejection back reserves it again
                    item.available_quantity += r.requested_quantity if new_status == 'rejected' else -r.requested_quantity
                    if item.available_quantity < 0:
                        transaction.set_rollback(True)
                        return Response({"detail": f"Not enough {item.item_name} in stock."}, status=400)
                    item.save(update_fields=['available_quantity', 'updated_at'])
                r.approval_status = new_status
                if new_status == 'approved':
                    r.admin_action_type = request.data.get('admin_action_type', r.admin_action_type)
                    if payment is not None:
                        # The amount is for the whole order. Payroll charges every row above 0, so only one row carries it
                        r.employee_payment_amount = payment if index == 0 else Decimal('0')
                r.save()

        return Response({"detail": f"Batch {batch_id} set to {new_status}."})

    def perform_update(self, serializer):
        instance = self.get_object()
        new_status = serializer.validated_data.get('approval_status')
        old_status = instance.approval_status
        # Capture asset details if approving
        if new_status == 'approved':
            serializer.validated_data['admin_action_type'] = self.request.data.get('admin_action_type', instance.admin_action_type)
            payment_val = self.request.data.get('employee_payment_amount')
            if payment_val is not None:
                try:
                    serializer.validated_data['employee_payment_amount'] = Decimal(str(payment_val))
                except:
                    pass
        
        serializer.save()
       # If changing TO rejected from something else -> add stock back
        if new_status == 'rejected' and old_status != 'rejected':
            if instance.related_supply_item:
                instance.related_supply_item.available_quantity += instance.requested_quantity
                instance.related_supply_item.save()
        
        # If changing FROM rejected to something else -> reduce stock
        elif new_status != 'rejected' and old_status == 'rejected':
            if instance.related_supply_item:
                instance.related_supply_item.available_quantity -= instance.requested_quantity
                instance.related_supply_item.save()
                
        serializer.save()

    def perform_destroy(self, instance):
        # If we delete a request that wasn't rejected, return the reserved stock
        if instance.approval_status != 'rejected' and instance.related_supply_item:
            instance.related_supply_item.available_quantity += instance.requested_quantity
            instance.related_supply_item.save()
        instance.delete()

class AssetSupportingDocumentViewSet(viewsets.ModelViewSet):
    serializer_class = AssetSupportingDocumentSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        qs = AssetSupportingDocument.objects.filter(company=self.request.user.company)
        fa = self.request.query_params.get('fixed_asset')
        si = self.request.query_params.get('supply_item')
        ar = self.request.query_params.get('asset_request')
        if fa:
            qs = qs.filter(fixed_asset_id=fa)
        if si:
            qs = qs.filter(supply_item_id=si)
        if ar:
            qs = qs.filter(asset_request_id=ar)
        return qs.order_by('-uploaded_at')

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company, uploaded_by=self.request.user)

class ReimbursementCategoryViewSet(viewsets.ModelViewSet):
    queryset = ReimbursementCategory.objects.all()
    serializer_class = ReimbursementCategorySerializer
    permission_classes = [ReadOnlyOrAdmin]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['name', 'description']
    
    def get_queryset(self):
        user = self.request.user
        if user.role == 'master':
            return ReimbursementCategory.objects.all().order_by('id')
        return ReimbursementCategory.objects.filter(company=user.company).order_by('id')

    def perform_create(self, serializer):
        user = self.request.user
        if user.role == 'master':
            serializer.save()
        else:
            serializer.save(company=user.company)

class ReimbursementRequestViewSet(viewsets.ModelViewSet):
    serializer_class = ReimbursementRequestSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['employee__first_name', 'employee__last_name', 'category__name', 'custom_category', 'description', 'status']

    def get_queryset(self):
        user = self.request.user
        company = user.company
        emp = getattr(user, 'employee_profile', None)
        
        if user.role == 'admin' or user.role == 'master':
            queryset = ReimbursementRequest.objects.filter(company=company)
        elif emp:
            queryset = ReimbursementRequest.objects.filter(
                Q(employee=emp) | Q(reporting_manager=emp)
            )
        else:
            queryset = ReimbursementRequest.objects.none()
            
        if emp and self.request.query_params.get('mine') == 'true':
            queryset = queryset.filter(employee=emp)

        # Advanced Filtering
        status_param = self.request.query_params.get('status')
        if status_param:
            queryset = queryset.filter(status=status_param)

        employee_param = self.request.query_params.get('employee')
        if employee_param:
            queryset = queryset.filter(employee_id=employee_param)

        manager_param = self.request.query_params.get('reporting_manager')
        if manager_param:
            queryset = queryset.filter(reporting_manager_id=manager_param)

        start_date = self.request.query_params.get('start_date')
        if start_date:
            queryset = queryset.filter(created_at__date__gte=start_date)

        end_date = self.request.query_params.get('end_date')
        if end_date:
            queryset = queryset.filter(created_at__date__lte=end_date)
            
        return queryset.order_by('-created_at')

    @action(detail=False, methods=['get'])
    def stats(self, request):
        user = self.request.user
        is_admin = user.role in ['admin', 'master']
        # employees get totals for their own claims only; search/status/date filters apply to both
        queryset = self.filter_queryset(self.get_queryset())
        if not is_admin:
            emp = getattr(user, 'employee_profile', None)
            queryset = queryset.filter(employee=emp) if emp else queryset.none()
        
        # Overall totals
        overall = queryset.aggregate(
            total_amount=Sum('amount'),
            approved_amount=Sum('amount', filter=Q(status='approved')),
            pending_amount=Sum('amount', filter=Q(status='pending'))
        )

        # Employee-wise totals (only for approved ones usually, or based on filters)
        employee_wise = queryset.values(
            'employee_id', 
            'employee__first_name', 
            'employee__last_name'
        ).annotate(
            total=Sum('amount'),
            approved=Sum('amount', filter=Q(status='approved')),
            count=Count('id')
        ).order_by('-total')

        return Response({
            "overall": overall,
            "employee_wise": employee_wise if is_admin else []
        })

    def perform_create(self, serializer):
        emp = self.request.user.employee_profile
        if not emp:
            raise serializers.ValidationError("Employee profile required to request reimbursement.")
        
        category_id = self.request.data.get('category')
        if category_id:
            try:
                category = ReimbursementCategory.objects.get(id=category_id)
                if category.min_tenure_months > 0:
                    if not emp.date_of_joining:
                        raise serializers.ValidationError(f"This category requires {category.min_tenure_months} months of tenure. Your joining date is not set.")
                    
                    # Calculate tenure in months
                    today = timezone.localdate()
                    joining = emp.date_of_joining
                    tenure_months = (today.year - joining.year) * 12 + (today.month - joining.month)
                    
                    # Adjust if day of month hasn't reached yet
                    if today.day < joining.day:
                        tenure_months -= 1
                        
                    if tenure_months < category.min_tenure_months:
                        raise serializers.ValidationError(f"You must complete at least {category.min_tenure_months} months of tenure to apply for this reimbursement. Current tenure: {tenure_months} months.")
            except ReimbursementCategory.DoesNotExist:
                pass

        serializer.save(
            employee=emp,
            company=emp.company,
            reporting_manager=emp.reporting_manager,
            status='pending'
        )

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        return Response({"detail": "Reimbursement approvals now happen in the Payroll system."}, status=status.HTTP_410_GONE)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        return Response({"detail": "Reimbursement approvals now happen in the Payroll system."}, status=status.HTTP_410_GONE)

    def _locked(self):
        """Employees can change or withdraw only their own request, and only while it is waiting for a decision."""
        obj, user = self.get_object(), self.request.user
        if user.role in ('admin', 'master'):
            return None
        if obj.employee.user_id != user.pk:
            return Response({'detail': 'You can only change your own requests.'}, status=status.HTTP_403_FORBIDDEN)
        if obj.status.lower() != 'pending':
            return Response({'detail': 'This request has already been decided and can no longer be changed.'}, status=status.HTTP_400_BAD_REQUEST)
        return None

    def update(self, request, *args, **kwargs):
        return self._locked() or super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self._locked() or super().destroy(request, *args, **kwargs)


class RecruitmentViewSet(viewsets.ModelViewSet):
    queryset = Recruitment.objects.all()
    serializer_class = RecruitmentSerializer
    permission_classes = [IsAuthenticated, IsAdminUser | IsMaster]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {k: (k,) for k in ('reference_id', 'name', 'email', 'job_title', 'status', 'interview_date')}
    search_fields = ['reference_id', 'name', 'email', 'job_title', 'status', 'guardian_name']

    def get_queryset(self):
        qs = Recruitment.objects.order_by('-id')
        return qs if self.request.user.role == 'master' else qs.filter(company=self.request.user.company)

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

    def perform_update(self, serializer):
        old_status = serializer.instance.status
        instance = serializer.save()

        # Trigger email only if status field is updated
        new_status = self.request.data.get('status')
        if new_status and new_status != old_status:
            if new_status == 'rejected':
                send_mail(
                    subject='Application Status',
                    message=(
                        f"Dear {instance.name},\n\n"
                        f"We regret to inform you that you were not selected for the position of {instance.job_title}.\n"
                        "We wish you all the best in your future endeavors.\n\n"
                        f"Regards,\n{instance.company.name if instance.company else 'HR team'}"
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[instance.email],
                    fail_silently=True,
                )

class LeaveViewSet(viewsets.ModelViewSet):
    queryset = Leave.objects.all()
    serializer_class = LeaveSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'leave_name': ('leave_name',), 'count': ('count',)}
    search_fields = ['leave_name']

    def get_queryset(self):
        return Leave.objects.filter(company=self.request.user.company).prefetch_related('departments')

    def perform_create(self, serializer):
        company = self.request.user.company
        if not company:
            raise serializers.ValidationError("No company found for your admin.")
        serializer.save(company=company, effective_from=date.today())

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        changed = any(f in v and v[f] != getattr(instance, f) for f in Leave.POLICY_FIELDS)
        eff = instance.effective_from
        if changed:
            raw = request.data.get('effective_from')
            try:
                eff = date.fromisoformat(str(raw)[:10]) if raw else date.today()
            except ValueError:
                return Response({'detail': 'Invalid effective date.'}, status=400)
            if instance.effective_from and eff <= instance.effective_from:
                return Response({'detail': f'Effective date must be after the current version started ({instance.effective_from}).'}, status=400)
            LeavePolicyHistory.objects.create(
                leave=instance, valid_from=instance.effective_from, valid_to=eff - timedelta(days=1),
                **{f: getattr(instance, f) for f in Leave.POLICY_FIELDS},
            )
        serializer.save(effective_from=eff)
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        n = EmpLeave.objects.filter(leave_type=self.get_object()).count()
        if n:
            return Response({'detail': f"This leave type has {n} leave request{'s' if n != 1 else ''} on record, so it can't be deleted. Set its days to 0 to stop new requests."}, status=status.HTTP_409_CONFLICT)
        return super().destroy(request, *args, **kwargs)


class LearningCornerViewSet(viewsets.ModelViewSet):
    queryset = LearningCorner.objects.all()
    serializer_class = LearningCornerSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'title': ('title',)}
    search_fields = ['title', 'description']
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        user = self.request.user
        qs = LearningCorner.objects.filter(company=user.company).prefetch_related('media_items')
        media_type = self.request.query_params.get('media_type')
        if media_type in ('image', 'video', 'document'):
            legacy = {'image': 'image', 'video': 'video', 'document': 'document'}[media_type]
            qs = qs.filter(Q(media_items__media_type=media_type) | (Q(**{legacy + '__isnull': False}) & ~Q(**{legacy: ''}))).distinct()
        sort = self.request.query_params.get('sort')
        ordering = {'newest': '-id', 'oldest': 'id', 'az': 'title'}.get(sort, 'id')
        return qs.order_by(ordering)

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

    @action(detail=True, methods=['delete'], url_path=r'media/(?P<media_id>[0-9]+)')
    def delete_media(self, request, pk=None, media_id=None):
        learning_corner = self.get_object()
        media = get_object_or_404(LearningCornerMedia, id=int(media_id), learning_corner=learning_corner)
        if media.file:
            media.file.delete(save=False)
        media.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class NotificationViewSet(viewsets.ModelViewSet):
    queryset = Notification.objects.all()
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated,IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        user = self.request.user
        return Notification.objects.filter(company=user.company)

    def perform_create(self, serializer):
        # Ensure notifications are strictly tied to the admin's company.
        company = self.request.user.company
        if company:
            serializer.save(company=company)
        else:
            serializer.save()

class ShiftPolicyViewSet(viewsets.ModelViewSet):
    serializer_class = ShiftPolicySerializer
    permission_classes = [IsAuthenticated,IsAdminUser]

    def get_permissions(self):
        # Masters can read every company's shifts (to assign one to an employee); only admins change them
        if self.action in ('list', 'retrieve') and getattr(self.request.user, 'role', '') == 'master':
            return [IsAuthenticated(), IsMaster()]
        return super().get_permissions()
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'shift_type': ('shift_type',), 'checkin': ('checkin',)}
    search_fields = ['shift_type']

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

    def update(self, request, *args, **kwargs):
        ShiftPolicy.promote_due()
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        policy = {f: v[f] for f in ShiftPolicy.POLICY_FIELDS if f in v}
        changed = any(val != getattr(instance, f) for f, val in policy.items())

        if changed:
            raw = request.data.get('effective_from')
            today = timezone.localdate()
            try:
                eff = date.fromisoformat(str(raw)[:10]) if raw else today + timedelta(days=1)
            except ValueError:
                return Response({'detail': 'Invalid effective date.'}, status=400)
            if eff <= today:
                return Response({'detail': 'Shift changes apply to upcoming days only. Choose tomorrow or a later date.'}, status=400)
            if instance.effective_from and eff <= instance.effective_from:
                return Response({'detail': f'Effective date must be after the current version started ({instance.effective_from}).'}, status=400)
            # Non-schedule fields (name) are saved now; the timings wait for their date.
            for k, val in v.items():
                if k not in ShiftPolicy.POLICY_FIELDS:
                    setattr(instance, k, val)
            full = {f: policy.get(f, getattr(instance, f)) for f in ShiftPolicy.POLICY_FIELDS}
            secs = lambda d_: None if d_ is None else int(d_.total_seconds())
            instance.pending_effective_from = eff
            instance.pending_data = {
                'checkin': full['checkin'].strftime('%H:%M:%S'), 'checkout': full['checkout'].strftime('%H:%M:%S'),
                'grace_period': secs(full['grace_period']), 'half_day': secs(full['half_day']), 'full_day': secs(full['full_day']),
            }
            instance.save()
            return Response(self.get_serializer(instance).data)

        # Timings equal the live ones: save other fields; this also cancels any pending change.
        for k, val in v.items():
            setattr(instance, k, val)
        if instance.pending_effective_from and policy:
            instance.pending_effective_from = None
            instance.pending_data = None
        instance.save()
        return Response(self.get_serializer(instance).data)

    def get_queryset(self):
        ShiftPolicy.promote_due()
        user = self.request.user
        if user.role == 'master':
            qs = ShiftPolicy.objects.all().order_by('id')
            company = self.request.query_params.get('company')
            return qs.filter(company_id=company) if company and company.isdigit() else qs
        return ShiftPolicy.objects.filter(company=user.company)

    def destroy(self, request, *args, **kwargs):
        n = Employee.objects.filter(shift_assigned=self.get_object()).count()
        return in_use('shift', employees=n) or super().destroy(request, *args, **kwargs)


class DepartmentWiseWorkingDaysViewSet(viewsets.ModelViewSet):
    queryset = DepartmentWiseWorkingDays.objects.all()
    serializer_class = DepartmentWiseWorkingDaysSerializer
    permission_classes = [IsAuthenticated,IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['department__department_name', 'shifts__shift_type']

    def get_queryset(self):
        user = self.request.user
        company = getattr(user, 'company', None)
        qs = DepartmentWiseWorkingDays.objects.all()
        if company:
            qs = qs.filter(company=company)
        return qs

    def _check_duplicate(self, department_id, shift_ids, company_id, current_id=None):
        existing_qs = DepartmentWiseWorkingDays.objects.filter(department_id=department_id)
        if company_id:
            existing_qs = existing_qs.filter(company_id=company_id)
        else:
            existing_qs = existing_qs.filter(company__isnull=True)
            
        if current_id:
            existing_qs = existing_qs.exclude(id=current_id)

        if not shift_ids:
            if existing_qs.filter(shifts__isnull=False).exists():
                return 'Shift-specific records already exist. Cannot add "All Shifts" record.'
        else:
            if existing_qs.filter(shifts__isnull=True).exists():
                return 'An "All Shifts" record exists. Cannot add shift-specific records.'

            # If any requested shift is already assigned in another record for this department
            conflicting = existing_qs.filter(shifts__id__in=shift_ids).distinct()
            if conflicting.exists():
                return 'One or more of the selected shifts are already configured for this department.'
        return None

    def create(self, request, *args, **kwargs):
        department_id = request.data.get('department')
        shift_ids = request.data.get('shifts', [])
        company_id = self.request.user.company.id

        if not department_id:
            return Response({'detail': 'Department is required.'}, status=400)

        err = self._check_duplicate(department_id, shift_ids, company_id)
        if err:
            return Response({'detail': err}, status=400)

        serializer = self.get_serializer(data={
            'department': department_id,
            'shifts': shift_ids,
            'working_days_count': request.data.get('working_days_count'),
            'week_start_day': request.data.get('week_start_day'),
            'week_end_day': request.data.get('week_end_day'),
            'working_days': request.data.get('working_days', []),
            'weekend_days': request.data.get('weekend_days', []),
            'off_day_rules': request.data.get('off_day_rules', []),
            'company': company_id
        })
        serializer.is_valid(raise_exception=True)
        eff, eff_err = self._effective_date(request)
        if eff_err:
            return Response({'detail': eff_err}, status=400)
        serializer.save(effective_from=eff)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    @staticmethod
    def _effective_date(request):
        raw = request.data.get('effective_from')
        if not raw:
            return date.today(), None
        try:
            return date.fromisoformat(str(raw)[:10]), None
        except ValueError:
            return None, 'Invalid effective date.'

    SCHEDULE_FIELDS = ('week_start_day', 'week_end_day', 'working_days', 'weekend_days', 'off_day_rules')

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        
        department_id = request.data.get('department', instance.department_id)
        shift_ids = request.data.get('shifts')
        if shift_ids is None:
            shift_ids = list(instance.shifts.values_list('id', flat=True))
            
        company_id = getattr(self.request.user.company, 'id', None)
        
        err = self._check_duplicate(department_id, shift_ids, company_id, current_id=instance.id)
        if err:
            return Response({'detail': err}, status=400)
            
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data
        changed = any(f in v and (v[f] or None) != (getattr(instance, f) or None) for f in self.SCHEDULE_FIELDS)
        eff = instance.effective_from
        if changed:
            eff, eff_err = self._effective_date(request)
            if eff_err:
                return Response({'detail': eff_err}, status=400)
            if instance.effective_from and eff <= instance.effective_from:
                return Response({'detail': f'Effective date must be after the current version started ({instance.effective_from}).'}, status=400)
            DepartmentWorkingDaysHistory.objects.create(
                config=instance, valid_from=instance.effective_from, valid_to=eff - timedelta(days=1),
                **{f: getattr(instance, f) for f in self.SCHEDULE_FIELDS},
            )
        serializer.save(effective_from=eff)
        return Response(serializer.data)


class CalendarEventViewSet(viewsets.ModelViewSet):
    serializer_class = CalendarEventSerializer

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [IsAuthenticated(), CanReadCompanyCalendar()]
        return [IsAuthenticated(), IsAdminUser()]

    def get_queryset(self):
        return CalendarEvent.objects.filter(company=self.request.user.company)

    @staticmethod
    def _key(day, name):
        """Same day and same name, whatever the capitals and spacing, is the same entry."""
        return str(day), ' '.join(name.split()).casefold()

    def perform_create(self, serializer):
        company = self.request.user.company
        data = serializer.validated_data
        with transaction.atomic():
            Company.objects.select_for_update().get(pk=company.pk)
            same_day = CalendarEvent.objects.filter(company=company, date=data['date']).values_list('date', 'name')
            if self._key(data['date'], data['name']) in {self._key(d, n) for d, n in same_day}:
                raise serializers.ValidationError({'detail': f"{data['name']} is already on the calendar for this day."})
            serializer.save(company=company)

    @action(detail=False, methods=['post'], url_path='bulk-import')
    def bulk_import(self, request):
        """
        Bulk import company holidays/events.

        Expected JSON body:
        {
          "rows": [
            { "date": "2026-03-03", "name": "Holiday name", "description": "", "is_holiday": true }
          ]
        }
        """
        company = request.user.company
        rows = request.data.get('rows')
        if not isinstance(rows, list):
            return Response({'detail': 'rows must be a list'}, status=status.HTTP_400_BAD_REQUEST)

        created = updated = skipped = invalid = 0
        out = []
        with transaction.atomic():
            # One import at a time per company, so a double click cannot add the list twice
            Company.objects.select_for_update().get(pk=company.pk)
            existing = {}
            for event in CalendarEvent.objects.filter(company=company).order_by('id'):
                existing.setdefault(self._key(event.date, event.name), event)

            for r in rows:
                r = r if isinstance(r, dict) else {}
                name = ' '.join(str(r.get('name') or '').split())
                try:
                    day = parse_date(str(r.get('date') or ''))
                except ValueError:
                    day = None
                if not name or not day or len(name) > CalendarEvent._meta.get_field('name').max_length:
                    invalid += 1
                    continue
                desc = str(r.get('description') or '').strip()
                is_holiday = bool(r.get('is_holiday', True))

                obj = existing.get(self._key(day, name))
                if obj is None:
                    obj = CalendarEvent.objects.create(company=company, date=day, name=name, description=desc, is_holiday=is_holiday)
                    existing[self._key(day, name)] = obj
                    created += 1
                elif (desc and obj.description != desc) or obj.is_holiday != is_holiday:
                    obj.description = desc or obj.description
                    obj.is_holiday = is_holiday
                    obj.save(update_fields=['description', 'is_holiday', 'updated_at'])
                    updated += 1
                else:
                    skipped += 1
                out.append({'id': obj.id, 'name': obj.name, 'date': str(obj.date), 'description': obj.description, 'is_holiday': obj.is_holiday})

        return Response({'created': created, 'updated': updated, 'skipped': skipped, 'invalid': invalid, 'results': out})


class ChatConversationViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, IsCompanyChatUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ["name", "members__user__username", "members__user__email"]
    serializer_class = ChatConversationSerializer

    def get_queryset(self):
        user = self.request.user
        return (
            ChatConversation.objects.filter(company=user.company, members__user=user)
            .distinct()
            .order_by("-updated_at")
        )

    def perform_create(self, serializer):
        # Only group conversations created via REST; DMs can be created via action below
        user = self.request.user
        company = user.company
        conv_type = self.request.data.get("type") or "group"
        if conv_type != "group":
            raise serializers.ValidationError({"type": "Only group conversations can be created here."})
        name = (self.request.data.get("name") or "").strip()
        if not name:
            raise serializers.ValidationError({"name": "Group name is required."})

        conversation = serializer.save(company=company, created_by=user, type="group", name=name)
        # creator becomes admin with full permissions
        ChatConversationMember.objects.create(
            conversation=conversation,
            user=user,
            role="admin",
            can_add_members=True,
            can_remove_members=True,
            can_revoke_roles=True,
        )

        # optional initial members
        member_ids = self.request.data.get("member_ids") or []
        if isinstance(member_ids, str):
            member_ids = [x for x in member_ids.split(",") if x.strip()]
        for uid in member_ids:
            try:
                uid_int = int(uid)
            except Exception:
                continue
            if uid_int == user.id:
                continue
            target = UserRegister.objects.filter(id=uid_int, company=company).first()
            if not target:
                continue
            ChatConversationMember.objects.get_or_create(conversation=conversation, user=target, defaults={"role": "member"})

    @action(detail=False, methods=["post"], url_path="dm")
    def create_dm(self, request):
        """Create (or get) a DM conversation between current user and another user in same company."""
        user = request.user
        company = user.company
        other_id = request.data.get("user_id")
        if not other_id:
            return Response({"detail": "user_id is required."}, status=400)
        company_id = company.id
        other = UserRegister.objects.filter(
            Q(id=other_id),
            Q(company_id=company_id) | Q(employee__company_id=company_id),
            Q(role__in=["admin", "employee"]),
        ).first()
        if not other:
            return Response({"detail": "User not found in your company."}, status=404)
        if other.id == user.id:
            return Response({"detail": "Cannot DM yourself."}, status=400)

        # find existing dm with exactly these two members
        existing = (
            ChatConversation.objects.filter(company=company, type="dm", members__user=user)
            .filter(members__user=other)
            .distinct()
            .first()
        )
        if existing:
            ser = self.get_serializer(existing)
            return Response(ser.data, status=200)

        conv = ChatConversation.objects.create(company=company, type="dm", created_by=user, name=None)
        ChatConversationMember.objects.create(conversation=conv, user=user, role="member")
        ChatConversationMember.objects.create(conversation=conv, user=other, role="member")
        ser = self.get_serializer(conv)
        return Response(ser.data, status=201)

    @action(detail=True, methods=["post"], url_path="members/add")
    def add_member(self, request, pk=None):
        user = request.user
        conv = self.get_object()
        if conv.type != "group":
            return Response({"detail": "Members can only be managed for groups."}, status=400)
        actor = ChatConversationMember.objects.filter(conversation=conv, user=user).first()
        if not actor or not actor.can_add_members:
            return Response({"detail": "Not allowed."}, status=403)

        # Support adding a single user_id OR multiple member_ids
        ids = request.data.get("member_ids") or request.data.get("user_ids") or request.data.get("user_id")
        if isinstance(ids, str):
            ids = [x for x in ids.split(",") if x.strip()]
        if isinstance(ids, (int, float)):
            ids = [int(ids)]
        if not isinstance(ids, list):
            ids = [ids] if ids else []

        added = 0
        for member_id in ids:
            try:
                mid = int(member_id)
            except Exception:
                continue
            if mid == user.id:
                continue
            target = UserRegister.objects.filter(id=mid, company=user.company).first()
            if not target:
                continue
            ChatConversationMember.objects.get_or_create(conversation=conv, user=target, defaults={"role": "member"})
            added += 1
        conv.save(update_fields=["updated_at"])
        return Response({"detail": f"Members added: {added}."}, status=200)

    @action(detail=True, methods=["post"], url_path="members/remove")
    def remove_member(self, request, pk=None):
        user = request.user
        conv = self.get_object()
        if conv.type != "group":
            return Response({"detail": "Members can only be managed for groups."}, status=400)
        actor = ChatConversationMember.objects.filter(conversation=conv, user=user).first()
        if not actor or not actor.can_remove_members:
            return Response({"detail": "Not allowed."}, status=403)

        member_id = request.data.get("user_id")
        target_member = ChatConversationMember.objects.filter(conversation=conv, user_id=member_id).first()
        if not target_member:
            return Response({"detail": "Member not found."}, status=404)
        target_member.delete()
        conv.save(update_fields=["updated_at"])
        return Response({"detail": "Member removed."}, status=200)

    @action(detail=True, methods=["patch"], url_path="members/permissions")
    def update_member_permissions(self, request, pk=None):
        user = request.user
        conv = self.get_object()
        actor = ChatConversationMember.objects.filter(conversation=conv, user=user).first()
        if not actor or not actor.can_revoke_roles:
            return Response({"detail": "Not allowed."}, status=403)

        member_id = request.data.get("user_id")
        target = ChatConversationMember.objects.filter(conversation=conv, user_id=member_id).first()
        if not target:
            return Response({"detail": "Member not found."}, status=404)

        # Normalize roles and permissions:
        # - admin: full access
        # - member: message only (no member management)
        # - viewer: read-only (no sending messages enforced elsewhere)
        new_role = request.data.get("role", target.role)
        if new_role not in ("admin", "member", "viewer"):
            new_role = target.role

        if new_role == "admin":
            target.role = "admin"
            target.can_add_members = True
            target.can_remove_members = True
            target.can_revoke_roles = True
        elif new_role == "viewer":
            target.role = "viewer"
            target.can_add_members = False
            target.can_remove_members = False
            target.can_revoke_roles = False
        else:
            target.role = "member"
            target.can_add_members = False
            target.can_remove_members = False
            target.can_revoke_roles = False
        target.save()
        return Response({"detail": "Permissions updated."}, status=200)

    @action(detail=True, methods=["post"], url_path="seen")
    def mark_as_seen(self, request, pk=None):
        """Manually mark conversation as seen by the current user."""
        conv = self.get_object()
        ChatConversationMember.objects.filter(conversation=conv, user=request.user).update(last_seen_at=timezone.now())
        return Response({"detail": "Conversation marked as seen."}, status=200)


class ChatMessageViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, IsCompanyChatUser]
    pagination_class = CustomPagination
    serializer_class = ChatMessageSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        user = self.request.user
        qs = ChatMessage.objects.filter(company=user.company, conversation__members__user=user).distinct()
        conversation_id = self.request.query_params.get("conversation")
        if conversation_id:
            qs = qs.filter(conversation_id=conversation_id)
        return qs.order_by("-created_at")

    def list(self, request, *args, **kwargs):
        resp = super().list(request, *args, **kwargs)
        # Mark conversation as seen when messages are fetched.
        conversation_id = request.query_params.get("conversation")
        if conversation_id:
            ChatConversationMember.objects.filter(conversation_id=conversation_id, user_id=request.user.id).update(last_seen_at=timezone.now())
        return resp

    def perform_create(self, serializer):
        user = self.request.user
        # For multipart/form-data uploads, some clients omit/rename keys; prefer validated_data when present.
        conv_obj = serializer.validated_data.get("conversation") if hasattr(serializer, "validated_data") else None
        conv_id = (
            getattr(conv_obj, "id", None)
            or self.request.data.get("conversation")
            or self.request.data.get("conversation_id")
        )
        if not conv_id:
            raise serializers.ValidationError({"conversation": "conversation (or conversation_id) is required."})

        conv = ChatConversation.objects.filter(id=conv_id, company=user.company, members__user=user).first()
        if not conv:
            raise serializers.ValidationError({"conversation": "Conversation not found or not allowed."})
        if conv.type == "group":
            member = ChatConversationMember.objects.filter(conversation_id=conv.id, user_id=user.id).only("role").first()
            if member and member.role == "viewer":
                raise serializers.ValidationError({"detail": "View-only members cannot send messages."})
        msg = serializer.save(company=user.company, sender=user, conversation=conv)
        # Sender has "seen" their own message
        ChatConversationMember.objects.filter(conversation_id=conv.id, user_id=user.id).update(last_seen_at=timezone.now())
        # bump conversation updated_at
        ChatConversation.objects.filter(id=conv.id).update(updated_at=timezone.now())
        return msg


class ChatCompanyUsersAPIView(APIView):
    """
    List users in the current admin's company (admins + employees) for starting DMs.
    """

    permission_classes = [IsAuthenticated, IsCompanyChatUser]

    def _ensure_employee_profiles_for_company(self, company):
        """
        Ensure `UserRegister(role='employee')` users are represented in chat user picker
        even if they were created via SSO and don't yet have an Employee profile.
        """
        if not company:
            return

        missing_profile_users = (
            UserRegister.objects.filter(role__in=["employee", "admin"], company=company, employee__isnull=True)
            .only("id", "first_name", "last_name", "email", "company_id")
        )
        for u in missing_profile_users:
            if not u.email:
                continue
            existing = Employee.objects.filter(company=company, email__iexact=u.email).first()
            if existing:
                if not existing.user_id:
                    existing.user_id = u.id
                    if not existing.first_name:
                        existing.first_name = u.first_name or existing.first_name
                    if not existing.last_name:
                        existing.last_name = u.last_name or existing.last_name
                    if not existing.email:
                        existing.email = u.email
                    existing.save(update_fields=["user", "first_name", "last_name", "email"])
                continue
            Employee.objects.create(
                user_id=u.id,
                company=company,
                first_name=u.first_name or None,
                last_name=u.last_name or None,
                email=u.email,
            )

    def get(self, request):
        user = request.user
        company = getattr(user, "company", None)
        if not company:
            # fallback for employee accounts missing UserRegister.company
            emp = Employee.objects.filter(user=user).select_related("company").first()
            company = emp.company if emp else None
        if not company:
            return Response({"results": []}, status=200)

        # Keep chat picker complete for this company
        self._ensure_employee_profiles_for_company(company)

        q = (request.query_params.get("q") or "").strip()
        # Include:
        # - users where UserRegister.company == company
        # - employee-linked users where Employee.company == company
        company_id = company.id
        qs = (
            UserRegister.objects.filter(Q(company_id=company_id) | Q(employee__company_id=company_id))
            .exclude(id=user.id)
            .filter(role__in=["admin", "employee"])
            .select_related("employee")
            .distinct()
        )
        if q:
            qs = qs.filter(
                Q(username__icontains=q)
                | Q(email__icontains=q)
                | Q(first_name__icontains=q)
                | Q(last_name__icontains=q)
            )
        qs = qs.order_by("username")[:50]

        results = [
            {
                "id": u.id,
                "username": u.username,
                # Prefer Employee profile data when available (SSO/legacy users sometimes
                # have incorrect/missing fields on UserRegister).
                "email": (getattr(getattr(u, "employee", None), "email", None) or u.email or u.username),
                "first_name": (getattr(getattr(u, "employee", None), "first_name", None) or u.first_name),
                "last_name": (getattr(getattr(u, "employee", None), "last_name", None) or u.last_name),
                "role": u.role,
                "status": getattr(getattr(u, "employee", None), "status", "offline"),
                "photo": request.build_absolute_uri(u.employee.photo.url) if getattr(u, "employee", None) and getattr(u.employee, "photo", None) and hasattr(u.employee.photo, "url") else None,
            }
            for u in qs
        ]
        return Response({"results": results}, status=200)

class RelievedEmployeeViewSet(viewsets.ModelViewSet):

    @action(detail=False, methods=['get'], url_path='search-employee')
    def search_employee(self, request):
        from .utils import person_search
        query = request.GET.get('q', '')
        company = request.user.company
        employees = Employee.objects.filter(
            is_active=True,
            company=company,
            relieved_info__isnull=True,
        ).exclude(user__role__in=['admin', 'master']).filter(person_search(query))[:20]
        results = [
            {
                'id': emp.id,
                'employee_id': emp.employee_id,
                'full_name': emp.full_name,
                'department': emp.department.department_name if emp.department else '',
                'designation': emp.designation.designation_name if emp.designation else '',
            }
            for emp in employees
        ]
        return Response(results, status=status.HTTP_200_OK)
    queryset = RelievedEmployee.objects.all()
    serializer_class = RelievedEmployeeSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee_id': ('employee__employee_id',), 'employee_name': ('employee__first_name', 'employee__last_name'), 'relieving_date': ('relieving_date',)}
    search_fields = [
        'employee__employee_id',
        'employee__first_name',
        'employee__middle_name',
        'employee__last_name',
        'employee__department__department_name',
        'employee__designation__designation_name',
    ]

    def get_queryset(self):
        RelievedEmployee.apply_due()
        return RelievedEmployee.objects.filter(employee__company=self.request.user.company).select_related('employee').order_by('-relieving_date', '-id')

    def perform_create(self, serializer):
        due = serializer.validated_data['relieving_date'] <= timezone.localdate()
        relieved = serializer.save(applied=False)
        if due:
            relieved.apply()


class PayslipViewSet(viewsets.ReadOnlyModelViewSet):
    """Read-only. Payslips are made in the Payroll system and arrive through payroll_bridge."""
    serializer_class = PayslipSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    search_fields = ['payslip_id', 'employee__first_name', 'employee__last_name', 'employee__employee_id']

    def get_queryset(self):
        user = self.request.user
        if user.role in ['admin', 'master']:
            qs = Payslip.objects.filter(company=user.company)
        else:
            qs = Payslip.objects.filter(employee__user=user, status='Published')
        for field in ('year', 'month'):  # optional ?year=2026&month=12 filters (the mobile app sends year)
            value = self.request.query_params.get(field)
            if value and str(value).isdigit():
                qs = qs.filter(**{field: int(value)})
        return qs.order_by('-year', '-month', '-created_at')

class AttendanceViewSet(viewsets.ModelViewSet):
    queryset = Attendance.objects.all()
    serializer_class = AttendanceSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination

    def get_queryset(self):
        # Base queryset for existing attendance records
        queryset = Attendance.objects.filter(company=self.request.user.company)
        
        from_date = self.request.query_params.get('from_date')
        to_date = self.request.query_params.get('to_date')
        if from_date:
            queryset = queryset.filter(date__gte=from_date)
        if to_date:
            queryset = queryset.filter(date__lte=to_date)
            
        search = self.request.query_params.get('search')
        if search:
            from .utils import person_search
            queryset = queryset.filter(person_search(search, prefix='employee__'))
        return queryset

    def _rows(self, request):
        from .day_status import day_rows
        q = request.query_params
        today = timezone.localdate()

        def day(name):
            try:
                return date.fromisoformat(q.get(name) or str(today))
            except ValueError:
                raise serializers.ValidationError({'detail': 'Dates must look like 2026-12-31.'})
        d0, d1 = sorted((day('from_date'), day('to_date')))
        if (d1 - d0).days > 92:
            raise serializers.ValidationError({'detail': 'Choose a range of three months or less.'})
        emps = (Employee.objects.filter(company=request.user.company, is_active=True)
                .exclude(user__role__in=['admin', 'master']).select_related('shift_assigned').order_by('employee_id', 'id'))
        search = q.get('search', '').strip()
        if search:
            from .utils import person_search
            emps = emps.filter(person_search(search))
        return day_rows(request.user.company, emps, d0, d1)

    def list(self, request, *args, **kwargs):
        rows = self._rows(request)
        wanted = request.query_params.get('status', 'all').lower()
        if wanted == 'late':
            rows = [r for r in rows if r['is_late']]
        elif wanted not in ('', 'all', 'all statuses'):
            rows = [r for r in rows if r['status'] == wanted]
        key = request.query_params.get('ordering') or ''
        col = {'employee': 'employee_name', 'date': 'date', 'status': 'status'}.get(key.lstrip('-'))
        if col:
            rows.sort(key=lambda r: r[col].lower(), reverse=key.startswith('-'))
        return self.get_paginated_response(self.paginate_queryset(rows))

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Totals for the chosen dates and search."""
        from .day_status import summarize
        return Response(summarize(self._rows(request)))

    def _is_employee_late(self, attendance):
        """Check if an employee was late for their shift"""
        check_in = attendance.check_in
        shift = getattr(attendance.employee, 'shift_assigned', None)
        shift = shift.at(attendance.date) if shift else None

        if not (check_in and shift and shift.checkin):
            return False

        # Convert check-in to local time
        check_in = timezone.localtime(check_in)

        # Construct shift start datetime in local timezone
        from employee.presence_engine import new_rule
        shift_start_dt = datetime.combine(attendance.date if new_rule(attendance.date) else check_in.date(), shift.checkin)
        shift_start_dt = timezone.make_aware(shift_start_dt, timezone.get_current_timezone())

        # Add grace period
        allowed_latest_checkin = shift_start_dt + shift.grace()

        return check_in > allowed_latest_checkin

    @action(detail=False, methods=['get'])
    def log(self, request):
        current_date = timezone.localdate()
        month = int(request.query_params.get('month', current_date.month))
        year = int(request.query_params.get('year', current_date.year))

        num_days = monthrange(year, month)[1]
        month_dates = [datetime(year, month, day).date() for day in range(1, num_days + 1)]

        company = request.user.company
        employees = Employee.objects.filter(company=company).exclude(user__role__in=['admin', 'master'])

        attendance_qs = Attendance.objects.filter(
            date__year=year,
            date__month=month,
            company=company
        ).select_related('employee')

        approved_leaves = EmpLeave.objects.filter(
            status='Approved',
            from_date__lte=month_dates[-1],
            to_date__gte=month_dates[0],
            company=company
        ).select_related('leave_type', 'employee')

        holidays = CalendarEvent.objects.filter(
            is_holiday=True,
            date__year=year,
            date__month=month
        )

        def build_valid_days(week_start, week_end):
            DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
            start_idx = DAYS.index(week_start)
            end_idx = DAYS.index(week_end)
            if start_idx <= end_idx:
                return DAYS[start_idx:end_idx + 1]
            return DAYS[start_idx:] + DAYS[:end_idx + 1]

        attendance_records = {}

        for emp in employees:
            emp_id = emp.id
            dw = DepartmentWiseWorkingDays.objects.filter(department=emp.department).first() if emp.department else None
            daily_records = {}
            for date in month_dates:
                day_name = date.strftime('%A').lower()
                dwd = dw.at(date) if dw else None
                valid_days = build_valid_days(dwd.week_start_day, dwd.week_end_day) if dwd else []
                if (valid_days and day_name not in valid_days) or is_rule_off_day(dw, date):
                    continue

                daily_records[str(date)] = {
                    'status': '-',
                    'punch_in': None,
                    'punch_out': None,
                    'worked_hours': 0.0,
                    'is_late': False,
                    'leave_type': '',
                    'is_holiday': False,
                    'holiday_name': '',
                }

            attendance_records[emp_id] = {
                'employee_id': emp.id,
                'employee_name': emp.full_name,
                'daily_records': daily_records,
                'total_hours': 0.0,
                'attendance_percentage': 0.0,
            }

        # Mark holidays
        for holiday in holidays:
            for emp_id, record in attendance_records.items():
                if str(holiday.date) in record['daily_records']:
                    daily = record['daily_records'][str(holiday.date)]
                    daily['status'] = 'H'
                    daily['is_holiday'] = True
                    daily['holiday_name'] = holiday.name

        # Mark approved leaves
        for leave in approved_leaves:
            emp_id = leave.employee.id
            leave_days = [leave.from_date + timedelta(days=i) for i in range((leave.to_date - leave.from_date).days + 1)]
            for day in leave_days:
                day_str = str(day)
                if emp_id in attendance_records and day_str in attendance_records[emp_id]['daily_records']:
                    daily = attendance_records[emp_id]['daily_records'][day_str]
                    if daily['status'] != 'H':
                        daily['status'] = 'L'
                        daily['leave_type'] = leave.leave_type.leave_name if leave.leave_type else ''

        # Punch, worked hours
        for record in attendance_qs:
            emp_id = record.employee.id
            day = str(record.date)

            if emp_id not in attendance_records or day not in attendance_records[emp_id]['daily_records']:
                continue

            daily = attendance_records[emp_id]['daily_records'][day]
            daily['punch_in'] = record.check_in
            daily['punch_out'] = record.check_out

            if record.leave:
                daily['status'] = 'L'
                continue

            shift = getattr(record.employee, 'shift_assigned', None)
            shift = shift.at(record.date) if shift else None

            if record.check_in and shift:
                shift_start = timezone.make_aware(datetime.combine(record.date, shift.checkin))
                grace = shift.grace()
                if record.check_in > shift_start + grace:
                    daily['is_late'] = True

            if record.check_in and record.check_out:
                pin = timezone.localtime(record.check_in)
                pout = timezone.localtime(record.check_out)
                worked_seconds = (pout - pin).total_seconds()

                breaks = record.break_logs.all()
                for b in breaks:
                    if b.start and b.end:
                        worked_seconds -= (b.end - b.start).total_seconds()
                from employee.presence_engine import counted_seconds
                if counted_seconds(record) is not None:
                    worked_seconds = counted_seconds(record)

                daily['worked_hours'] = max(round(worked_seconds / 3600, 2), 0.0)

        # Compute totals
        for emp_id, emp_data in attendance_records.items():
            total_present = 0.0
            total_hours = 0.0

            for date, daily in emp_data['daily_records'].items():
                if daily['status'] in ['H', 'L']:
                    total_present += 1
                    continue

                worked_hours = daily['worked_hours']

                shift_record = attendance_qs.filter(employee__id=emp_id, date=date).first()
                shift = getattr(shift_record.employee, 'shift_assigned', None) if shift_record else None
                shift = shift.at(shift_record.date) if shift else None

                if not shift:
                    continue

                full_day = shift.full_day_hours()
                half_day = shift.half_day_hours()

                if worked_hours >= full_day:
                    daily['status'] = 'P'
                    total_present += 1
                elif worked_hours >= half_day:
                    daily['status'] = 'H'
                    total_present += 0.5
                else:
                    daily['status'] = 'A'

                total_hours += worked_hours

            num_working_days = len(emp_data['daily_records'])
            emp_data['total_hours'] = round(total_hours, 2)
            emp_data['attendance_percentage'] = round((total_present / num_working_days) * 100, 2) if num_working_days else 0.0
            
            # Add shift info for frontend
            shift = emp.shift_assigned
            emp_data['shift_info'] = {
                'full_day': shift.full_day_hours() if shift else 8.0,
                'half_day': shift.half_day_hours() if shift else 4.0,
                'checkin': shift.checkin.strftime('%H:%M') if shift else '09:00',
                'checkout': shift.checkout.strftime('%H:%M') if shift else '18:00',
            }

        return Response({
            'month_dates': month_dates,
            'attendance_records': list(attendance_records.values()),
        })
 
class AttendanceLogView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    
    def post(self, request):
        employee_id = request.data.get('employee_id')
        date_str = request.data.get('date')
        check_in = request.data.get('check_in')
        check_out = request.data.get('check_out')
        remarks = request.data.get('remarks', '')
        status_val = request.data.get('status', None)  # Optional: Present/Absent/Leave/Half Day/Holiday

        if not employee_id or not date_str:
            return Response({'error': 'employee_id and date are required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            emp = Employee.objects.get(employee_id=employee_id, company=request.user.company)
        except Employee.DoesNotExist:
            return Response({'error': 'Employee not found.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            date_obj = datetime.strptime(date_str, '%Y-%m-%d').date()
        except Exception:
            return Response({'error': 'Invalid date format. Use YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

        from employee import presence_engine as _pe
        from employee.models import WorkingHoursOverride
        teams_managed = _pe.teams_managed(emp)
        if teams_managed and request.data.get('reset'):
            WorkingHoursOverride.objects.filter(employee=emp, date=date_obj).delete()
            _pe.sync_attendance_rows(emp.company_id, date_obj, employee_ids=[emp.id])
            return Response({'message': 'Reset to Microsoft Teams data.', 'employee_id': emp.employee_id, 'date': date_str})

        # Prefer the record that has real check-in data (the "live" attendance row).
        # Falls back to oldest record, then creates if none exist at all.
        # Uses filter+first throughout to safely handle duplicate rows.
        att = (
            Attendance.objects
            .filter(employee=emp, date=date_obj, check_in__isnull=False)
            .order_by('id')
            .first()
        )
        if att is None:
            att = (
                Attendance.objects
                .filter(employee=emp, date=date_obj)
                .order_by('id')
                .first()
            )
        if att is None:
            att = Attendance.objects.create(employee=emp, date=date_obj, company=emp.company)

        # Prefill check-in if exists and no check-out
        prefill = {}
        if att.check_in and not att.check_out:
            prefill['check_in'] = att.check_in.strftime('%H:%M')

        # A time before the check-in belongs to the next morning (a shift that crosses midnight)
        try:
            as_time = lambda v: datetime.strptime(v[:5], '%H:%M').time() if v else None
            known_in = localtime(att.check_in).time() if check_in is None and att.check_in and not status_val else None
            in_at, out_at = _pe.place_times(emp, date_obj, as_time(check_in) or known_in, as_time(check_out))
        except (TypeError, ValueError):
            return Response({'error': 'Enter times as HH:MM.'}, status=status.HTTP_400_BAD_REQUEST)

        # Update fields if provided
        if status_val:
            if status_val.lower() == 'present':
                att.is_present = True
                if check_in:
                    att.check_in = in_at
                else:
                    att.check_in = None
                    
                if check_out:
                    att.check_out = out_at
                else:
                    att.check_out = None
                
                # Recalculate duration if we have times
                att.calculate_work_duration(limit=False)
            elif status_val.lower() == 'absent':
                att.is_present = False
                att.check_in = None
                att.check_out = None
                att.total_work_duration = None
                att.overtime_duration = None
                att.total_break_time = None
        else:
            # Default behavior if status not provided: update what's sent
            if check_in is not None:
                if check_in:
                    att.check_in = in_at
                else:
                    att.check_in = None
                    
            if check_out is not None:
                if check_out:
                    att.check_out = out_at
                else:
                    att.check_out = None
            
            att.calculate_work_duration(limit=False)

        if remarks is not None:
            att.remarks = remarks

        att.save(update_fields=[
            'is_present', 'check_in', 'check_out',
            'total_work_duration', 'overtime_duration', 'total_break_time',
            'remarks', 'updated_at',
        ])

        # Teams-managed company: store the admin's values as an override that wins over Teams data
        if teams_managed and status_val and status_val.lower() in ('present', 'absent'):
            wh = request.data.get('working_hours')
            if status_val.lower() == 'present':
                if wh not in (None, ''):
                    try:
                        worked_s = max(0, int(float(wh) * 3600))
                    except (TypeError, ValueError):
                        return Response({'error': 'working_hours must be a number of hours.'}, status=400)
                elif att.check_in and att.check_out:
                    worked_s = max(0, int((att.check_out - att.check_in).total_seconds()))
                else:
                    worked_s = 0
                WorkingHoursOverride.objects.update_or_create(
                    employee=emp, date=date_obj,
                    defaults={'status': 'Present', 'check_in': att.check_in, 'check_out': att.check_out,
                              'worked_seconds': worked_s, 'reason': (remarks or '')[:255], 'edited_by': request.user},
                )
                att.total_work_duration = timedelta(seconds=worked_s)
                sh = emp.shift_assigned.at(att.date) if emp.shift_assigned else None
                att.overtime_duration = max(att.total_work_duration - timedelta(hours=sh.full_day_hours()), timedelta()) if sh else timedelta()
                att.save(update_fields=['total_work_duration', 'overtime_duration'])
            else:
                WorkingHoursOverride.objects.update_or_create(
                    employee=emp, date=date_obj,
                    defaults={'status': 'Absent', 'check_in': None, 'check_out': None, 'worked_seconds': 0,
                              'reason': (remarks or '')[:255], 'edited_by': request.user},
                )

        # Silence all other duplicate rows for this (employee, date) so the
        # GET deduplication always returns this record's data, not a stale duplicate.
        Attendance.objects.filter(
            employee=emp, date=date_obj
        ).exclude(pk=att.pk).update(
            check_in=None, check_out=None,
            total_work_duration=None, overtime_duration=None, total_break_time=None,
        )

        return Response({
            'message': 'Attendance updated successfully.',
            'employee_id': emp.employee_id,
            'date': date_str,
            'is_present': att.is_present,
            'check_in': localtime(att.check_in).strftime('%H:%M') if att.check_in else None,
            'check_out': localtime(att.check_out).strftime('%H:%M') if att.check_out else None,
            'check_out_next_day': _pe.is_next_day(att.check_out, date_obj),
            'remarks': att.remarks,
        }, status=status.HTTP_200_OK)
        
    def get(self, request):
        month = request.query_params.get('month')  
        if not month:
            return Response({"error": "Month parameter required (format: YYYY-MM)"}, status=400)

        try:
            year, month_num = map(int, month.split('-'))
            start_date = datetime(year, month_num, 1).date()
            month_end_date = datetime(year, month_num, monthrange(year, month_num)[1]).date()
            today = timezone.localdate()
            # For attendance calculation, only consider up to today if viewing current/future month
            effective_end_date = min(month_end_date, today)
            end_date = month_end_date  # Still use full month for holidays/reference
        except (ValueError, IndexError):
            return Response({"error": "Invalid month format. Use YYYY-MM"}, status=400)

        # ── Backend search & filter on Employee queryset ──
        search_query = request.query_params.get('search', '').strip()
        department_filter = request.query_params.get('department', '').strip()
        status_filter = request.query_params.get('status', '').strip()  # Present/Absent/Leave/Half Day

        # Get holidays for the month
        holidays = CalendarEvent.objects.filter(
            date__range=(start_date, end_date), 
            is_holiday=True,
            company=request.user.company
        )
        holidays_dict = {h.date: h.name for h in holidays}

        # Get employees with related data (excluding admin/master roles)
        employees = Employee.objects.filter(
            company=request.user.company,
            is_active=True
        ).exclude(user__role__in=['admin', 'master']).select_related('department').prefetch_related('attendances')

        # Apply search filter on employees
        if search_query:
            from .utils import person_search
            employees = employees.filter(person_search(search_query, 'email'))

        # Apply department filter
        if department_filter:
            employees = employees.filter(department__department_name__iexact=department_filter)

        employees = employees.order_by('first_name', 'last_name')

        # Teams presence per employee/day (punch times + working hours) for Teams-managed companies
        teams_map = {}
        try:
            from employee import presence_engine as _pe
            from employee.models import TeamsAttendanceConfig
            if TeamsAttendanceConfig.objects.filter(company=request.user.company, enabled=True, dry_run=False).exists():
                teams_map = _pe.bulk_day_summaries(
                    list(employees.values_list('id', flat=True)), start_date, effective_end_date
                )
        except Exception:
            teams_map = {}

        result = []
        
        for emp in employees:
            # Get all attendance records for this employee in the month
            attendance_qs = Attendance.objects.filter(
                employee=emp, 
                date__range=(start_date, end_date)
            ).select_related('employee__shift_assigned').prefetch_related('break_logs')
            
            # Get department working days configuration
            dept_working_days = DepartmentWiseWorkingDays.objects.filter(
                department=emp.department,
                company=request.user.company
            ).first()

            
            # Determine working days for this employee (full month for reference)
            all_working_days = self._get_working_days_for_month(
                start_date, end_date, dept_working_days, holidays_dict
            )
            # Working days only up to today (for absent marking & percentage calculation)
            elapsed_working_days = self._get_working_days_for_month(
                start_date, effective_end_date, dept_working_days, holidays_dict
            )
            
            daily_data = []
            present_days = absent_days = leave_days = half_days = late_days = 0
            total_worked_hours = 0.0
            leave_summary = {}

            # Deduplicate by date: prefer the record that has check_in (real attendance).
            # This ensures the same row is used by both GET and POST so edits are visible.
            best_by_date = {}
            for att in attendance_qs.order_by('date', 'id'):
                d = att.date
                if d not in best_by_date or (not best_by_date[d].check_in and att.check_in):
                    best_by_date[d] = att

            # Days with Teams presence but no attendance row: synthesize one from Teams data
            if teams_map:
                from types import SimpleNamespace as _NS
                for (_eid, _d), _t in teams_map.items():
                    if _eid == emp.id and _d not in best_by_date:
                        best_by_date[_d] = _NS(
                            date=_d, leave=None, employee=emp, check_in=_t['first'],
                            check_out=None if _t['live'] else _t['last'],
                            break_logs=_NS(all=lambda: []), remarks='',
                        )

            # Process one record per date (only working days for this department)
            for att in sorted(best_by_date.values(), key=lambda x: x.date):
                ad = att.date
                if ad in holidays_dict:
                    continue
                if ad.strftime('%A').lower() not in self._valid_weekday_names(dept_working_days, ad) or is_rule_off_day(dept_working_days, ad):
                    continue
                daily_record = self._process_attendance_record(att, emp.company, teams_map.get((emp.id, att.date)))
                daily_data.append(daily_record)
                
                # Count status types
                att_status = daily_record["status"]
                worked_hours = daily_record["worked_hours"]
                
                if att_status == "Present":
                    present_days += 1
                    total_worked_hours += worked_hours
                    if daily_record["is_late"]:
                        late_days += 1
                elif att_status == "Half Day":
                    half_days += 1
                    present_days += 0.5
                    total_worked_hours += worked_hours
                    if daily_record["is_late"]:
                        late_days += 1
                elif att_status == "Leave":
                    leave_days += 1
                    leave_type = daily_record["leave_type"]
                    if leave_type:
                        leave_summary[leave_type] = leave_summary.get(leave_type, 0) + 1
                elif att_status == "Absent":
                    absent_days += 1
                # Note: Holidays are not counted in any category as they're non-working days

            def _with_teams_overtime(rec, d):
                # Worked on a holiday / weekly off (Teams): show the times, count every hour as overtime
                _t = teams_map.get((emp.id, d))
                if _t and _t.get('first'):
                    _h = round(_t['worked'].total_seconds() / 3600, 2)
                    rec.update({"check_in": localtime(_t['first']).strftime('%H:%M') if _t['first'] else None,
                                "check_out": None if _t['live'] or not _t['last'] else localtime(_t['last']).strftime('%H:%M'),
                                "check_in_next_day": _pe.is_next_day(_t['first'], d),
                                "check_out_next_day": _pe.is_next_day(None if _t['live'] else _t['last'], d),
                                "worked_hours": _h, "overtime_hours": _h})
                return rec

            # Add holidays to daily data
            for holiday_date, holiday_name in holidays_dict.items():
                if start_date <= holiday_date <= end_date:
                    daily_data.append(_with_teams_overtime({
                        "date": str(holiday_date),
                        "status": "Holiday",
                        "check_in": None,
                        "check_out": None,
                        "worked_hours": 0.0,
                        "scheduled_hours": 0.0,
                        "break_time": 0.0,
                        "overtime_hours": 0.0,
                        "is_late": False,
                        "late_by_minutes": 0,
                        "early_departure": False,
                        "early_departure_minutes": 0,
                        "leave_type": None,
                        "leave_type_initials": None,
                        "half_day": False,
                        "remarks": holiday_name,
                        "shift_type": None
                    }, holiday_date))

            # Fill missing days as Absent (only for elapsed working days, not future)
            all_dates = set(best_by_date.keys())   # deduplicated dates only
            all_dates.update(holidays_dict.keys())
            
            for single_date in elapsed_working_days:
                if single_date not in all_dates:
                    daily_data.append({
                        "date": str(single_date),
                        "status": "Absent",
                        "check_in": None,
                        "check_out": None,
                        "worked_hours": 0.0,
                        "scheduled_hours": 8.0,  # Default
                        "break_time": 0.0,
                        "overtime_hours": 0.0,
                        "is_late": False,
                        "late_by_minutes": 0,
                        "early_departure": False,
                        "early_departure_minutes": 0,
                        "leave_type": None,
                        "leave_type_initials": None,
                        "half_day": False,
                        "remarks": "No attendance record",
                        "shift_type": None
                    })
                    absent_days += 1

            # Add future working days as "Upcoming" (no absent marking)
            for single_date in all_working_days:
                if single_date > effective_end_date and single_date not in all_dates:
                    daily_data.append({
                        "date": str(single_date),
                        "status": "Upcoming",
                        "check_in": None,
                        "check_out": None,
                        "worked_hours": 0.0,
                        "scheduled_hours": 0.0,
                        "break_time": 0.0,
                        "overtime_hours": 0.0,
                        "is_late": False,
                        "late_by_minutes": 0,
                        "early_departure": False,
                        "early_departure_minutes": 0,
                        "leave_type": None,
                        "leave_type_initials": None,
                        "half_day": False,
                        "remarks": "",
                        "shift_type": None
                    })

            # Department off-days (weekdays not in working_days / weekend_days) show as Holiday (★)
            by_date = {d["date"]: i for i, d in enumerate(daily_data)}
            wd_list = []
            off_cursor = start_date
            while off_cursor <= end_date:
                if off_cursor in holidays_dict:
                    off_cursor += timedelta(days=1)
                    continue
                day_key = off_cursor.strftime('%A').lower()
                if day_key in self._valid_weekday_names(dept_working_days, off_cursor) and not is_rule_off_day(dept_working_days, off_cursor):
                    off_cursor += timedelta(days=1)
                    continue
                iso = str(off_cursor)
                remark = self._off_day_remark(off_cursor, wd_list, dept_working_days)
                rec = {
                    "date": iso,
                    "status": "Holiday",
                    "check_in": None,
                    "check_out": None,
                    "worked_hours": 0.0,
                    "scheduled_hours": 0.0,
                    "break_time": 0.0,
                    "overtime_hours": 0.0,
                    "is_late": False,
                    "late_by_minutes": 0,
                    "early_departure": False,
                    "early_departure_minutes": 0,
                    "leave_type": None,
                    "leave_type_initials": None,
                    "half_day": False,
                    "remarks": remark,
                    "shift_type": None
                }
                rec = _with_teams_overtime(rec, off_cursor)
                if iso in by_date:
                    daily_data[by_date[iso]] = rec
                else:
                    daily_data.append(rec)
                    by_date[iso] = len(daily_data) - 1
                off_cursor += timedelta(days=1)

            daily_data.sort(key=lambda x: x["date"])

            # Calculate totals and percentages
            total_working_days = len(all_working_days)
            elapsed_working_day_count = len(elapsed_working_days)
            total_days_present = present_days  # This includes half days as 0.5
            
            # Attendance percentage based on elapsed working days only (not future)
            attendance_percentage = (total_days_present / elapsed_working_day_count * 100) if elapsed_working_day_count > 0 else 0
            
            # Average working hours per present day
            avg_hours_per_day = total_worked_hours / present_days if present_days > 0 else 0
            
            # Calculate monthly expected working hours
            total_expected_hours = 0.0
            total_overtime_hours = 0.0
            total_break_time = 0.0
            
            for daily_record in daily_data:
                total_overtime_hours += daily_record["overtime_hours"]  # includes hours worked on holidays / off days
                if daily_record["status"] not in ["Holiday"]:
                    total_expected_hours += daily_record["scheduled_hours"]
                    total_break_time += daily_record["break_time"]
            
            # Working hours efficiency (actual vs expected)
            hours_efficiency = (total_worked_hours / total_expected_hours * 100) if total_expected_hours > 0 else 0
            
            # Working hours shortage/surplus
            hours_variance = total_worked_hours - total_expected_hours

            # Get company's shift policies for reference
            company_shifts = ShiftPolicy.objects.filter(company=request.user.company)
            shift_policies_info = [
                {
                    "id": shift.id,
                    "shift_type": shift.shift_type or f"Shift {shift.id}",
                    "full_day_hours": shift.full_day_hours(),
                    "half_day_hours": shift.half_day_hours(),
                    "checkin": shift.checkin.strftime('%H:%M') if shift.checkin else None,
                    "checkout": shift.checkout.strftime('%H:%M') if shift.checkout else None,
                    "grace_period_minutes": int(shift.grace().total_seconds() / 60) if shift.grace() else 0
                }
                for shift in company_shifts
            ]

            # Determine today's status for this employee (for status filter)
            today_iso = str(today)
            today_record = next((d for d in daily_data if d["date"] == today_iso), None)
            today_status = today_record["status"] if today_record else "Absent"

            result.append({
                "employee_id": emp.employee_id,
                "employee_name": emp.full_name,
                "department": emp.department.department_name if emp.department else None,
                "month": month,
                "today_status": today_status,
                
                # Monthly Working Days Statistics
                "total_working_days": total_working_days,
                "total_present_days": round(total_days_present, 2),
                "total_absent_days": absent_days,
                "total_leave_days": leave_days,
                "total_half_days": half_days,
                "total_late_days": late_days,
                "total_holidays": len(holidays_dict),
                
                # Monthly Working Hours Statistics
                "total_worked_hours": round(total_worked_hours, 2),
                "total_expected_hours": round(total_expected_hours, 2),
                "total_overtime_hours": round(total_overtime_hours, 2),
                "total_break_time": round(total_break_time, 2),
                "hours_variance": round(hours_variance, 2),  # Positive = overtime, Negative = shortage
                
                # Monthly Percentages & Averages
                "percentage_present": round(attendance_percentage, 2),
                "hours_efficiency": round(hours_efficiency, 2),  # Actual vs Expected hours percentage
                "average_hours_per_day": round(avg_hours_per_day, 2),
                "average_hours_per_working_day": round(total_worked_hours / total_working_days, 2) if total_working_days > 0 else 0,
                
                # Additional Monthly Insights
                "monthly_summary": {
                    "productive_days": present_days + half_days,  # Days with any work done
                    "non_productive_days": absent_days,
                    "leave_utilization": leave_days,
                    "punctuality_score": round((present_days - late_days) / present_days * 100, 2) if present_days > 0 else 100,
                    "overtime_frequency": sum(1 for d in daily_data if d["overtime_hours"] > 0),
                    "break_usage_hours": round(total_break_time, 2)
                },
                
                # Reference Data
                "holidays": [{"date": str(d), "name": n} for d, n in holidays_dict.items()],
                "leave_summary": leave_summary,
                "shift_policies": shift_policies_info,
                "daily_attendance": sorted(daily_data, key=lambda x: x["date"])
            })

        # ── Apply today's status filter after building result ──
        if status_filter and status_filter.lower() != 'all':
            result = [r for r in result if r.get("today_status", "").lower() == status_filter.lower()]

        # ── Pagination ──
        total_count = len(result)
        try:
            page = int(request.query_params.get('page', 1))
        except (ValueError, TypeError):
            page = 1
        try:
            page_size = int(request.query_params.get('page_size', 10))
        except (ValueError, TypeError):
            page_size = 10
        page_size = min(page_size, 100)  # Max 100

        total_pages = max(1, -(-total_count // page_size))  # ceil division
        page = max(1, min(page, total_pages))
        start_idx = (page - 1) * page_size
        end_idx = start_idx + page_size
        paginated_result = result[start_idx:end_idx]

        # Collect unique departments for filter dropdown
        all_departments = list(
            Employee.objects.filter(
                company=request.user.company,
                is_active=True,
                department__isnull=False
            ).values_list('department__department_name', flat=True).distinct().order_by('department__department_name')
        )

        return Response({
            "count": total_count,
            "page": page,
            "page_size": page_size,
            "total_pages": total_pages,
            "departments": all_departments,
            "results": paginated_result
        })

    def _valid_weekday_names(self, dept_working_days, d=None):
        """Lowercase weekday names that count as working days for the department (as configured on date d)."""
        if d is not None and dept_working_days is not None:
            dept_working_days = dept_working_days.at(d)
        weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        if dept_working_days:
            wd = dept_working_days.working_days
            if isinstance(wd, list) and len(wd) > 0:
                return [str(x).lower() for x in wd]
            ws = (dept_working_days.week_start_day or '').strip().lower()
            we = (dept_working_days.week_end_day or '').strip().lower()
            if ws in weekdays and we in weekdays:
                si, ei = weekdays.index(ws), weekdays.index(we)
                if si <= ei:
                    return weekdays[si : ei + 1]
                return weekdays[si:] + weekdays[: ei + 1]
        # No department row: same default as payroll and Teams attendance (Saturday and Sunday off)
        return ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']

    def _off_day_remark(self, d, weekend_days_list, cfg=None):
        """Tooltip text for a non-working weekday (dept schedule)."""
        long_name = d.strftime('%A')
        c = cfg.at(d) if cfg is not None else None
        weekend_days_list = (c.weekend_days or []) if c else []
        if is_rule_off_day(cfg, d):
            return f'Off day ({long_name}, week {(d.day - 1) // 7 + 1})'
        if isinstance(weekend_days_list, list):
            for entry in weekend_days_list:
                if str(entry).lower() == long_name.lower():
                    return f'Off day ({entry})'
        return 'Off day (non-working)'

    def _get_working_days_for_month(self, start_date, end_date, dept_working_days, holidays):
        """Dates in range that are working days for the department (excludes company holidays)."""
        working_days = []
        current_date = start_date
        while current_date <= end_date:
            day_name = current_date.strftime('%A').lower()
            if day_name in self._valid_weekday_names(dept_working_days, current_date) and not is_rule_off_day(dept_working_days, current_date) and current_date not in holidays:
                working_days.append(current_date)
            current_date += timedelta(days=1)

        return working_days

    def _process_attendance_record(self, attendance, company, teams=None):
        """Process a single attendance record and return comprehensive data"""
        # shift_policy = attendance.shift
        shift_policy = attendance.employee.shift_assigned  

        
        # If no shift assigned, get company's default shift
        if not shift_policy:
            shift_policy = ShiftPolicy.objects.filter(company=company).first()
        if shift_policy:
            shift_policy = shift_policy.at(attendance.date)
        from employee import presence_engine as _pe
        one_rule = _pe.new_rule(attendance.date)
        shift_policy = (teams or {}).get('shift') or shift_policy
        
        # Calculate basic worked hours
        worked_hours = 0.0
        scheduled_hours = shift_policy.full_day_hours() if shift_policy else 8.0
        break_time = 0.0
        overtime_hours = 0.0
        
        check_in_src = teams['first'] if teams else attendance.check_in
        check_out_src = (None if teams['live'] else teams['last']) if teams else attendance.check_out

        if teams:
            worked_hours = round(teams['worked'].total_seconds() / 3600, 2)
            break_time = 0.0
            if attendance.leave and not teams.get('edited'):
                overtime_hours = worked_hours  # worked on a full-day leave: all overtime
            elif worked_hours > scheduled_hours:
                overtime_hours = round(worked_hours - scheduled_hours, 2)
        elif attendance.check_in and attendance.check_out:
            # Calculate total time between check-in and check-out
            check_in_dt = attendance.check_in
            check_out_dt = attendance.check_out
            
            # Convert to local time for calculation
            check_in_local = localtime(check_in_dt)
            check_out_local = localtime(check_out_dt)
            
            total_seconds = (check_out_local - check_in_local).total_seconds()
            
            # Deduct break time
            break_logs = attendance.break_logs.all()
            total_break_seconds = 0
            
            for break_log in break_logs:
                if break_log.start and break_log.end:
                    break_duration = (break_log.end - break_log.start).total_seconds()
                    total_break_seconds += break_duration
            
            break_time = round(total_break_seconds / 3600, 2)
            worked_hours = round((total_seconds - total_break_seconds) / 3600, 2)
            worked_hours = max(0, worked_hours)  # Ensure non-negative
            if _pe.counted_seconds(attendance) is not None:
                worked_hours = round(_pe.counted_seconds(attendance) / 3600, 2)
            
            # Calculate overtime (hours worked beyond scheduled hours)
            if worked_hours > scheduled_hours:
                overtime_hours = worked_hours - scheduled_hours

        # Determine status based on worked hours and shift policy
        status = "Absent"
        half_day = False
        
        if attendance.leave:
            status = "Leave"
        elif teams and teams['live']:
            status = "Present"
        elif worked_hours > 0 and shift_policy:
            if worked_hours >= shift_policy.full_day_hours():
                status = "Present"
            elif worked_hours >= shift_policy.half_day_hours():
                status = "Half Day"
                half_day = True
            else:
                status = "Absent"  # Insufficient hours worked
        elif worked_hours > 0:
            # No shift policy, use default thresholds
            if worked_hours >= 8.0:
                status = "Present"
            elif worked_hours >= 4.0:
                status = "Half Day"
                half_day = True
            else:
                status = "Absent"

        # Check if late
        is_late = False
        late_minutes = 0
        if shift_policy and check_in_src:
            scheduled_checkin = datetime.combine(attendance.date, shift_policy.checkin)
            actual_checkin = (localtime(check_in_src).replace(tzinfo=None) if one_rule
                              else datetime.combine(attendance.date, localtime(check_in_src).time()))
            grace_period = shift_policy.grace()
            
            if actual_checkin > (scheduled_checkin + grace_period):
                is_late = True
                late_minutes = int((actual_checkin - scheduled_checkin).total_seconds() / 60)

        # Check for early departure
        early_departure = False
        early_departure_minutes = 0
        if shift_policy and check_out_src:
            scheduled_checkout = datetime.combine(attendance.date, shift_policy.checkout)
            actual_checkout = datetime.combine(attendance.date, localtime(check_out_src).time())
            if one_rule:
                actual_checkout = localtime(check_out_src).replace(tzinfo=None)
                if shift_policy.checkout <= shift_policy.checkin:
                    scheduled_checkout += timedelta(days=1)
            
            if actual_checkout < scheduled_checkout:
                early_departure = True
                early_departure_minutes = int((scheduled_checkout - actual_checkout).total_seconds() / 60)

        # Get leave information
        leave_type_val = None
        leave_type_initials = None
        if attendance.leave and attendance.leave.leave_type:
            leave_type_val = attendance.leave.leave_type.leave_name
            leave_type_initials = leave_type_val[:2].upper() if leave_type_val else None

        return {
            "date": str(attendance.date),
            "status": status,
            "check_in": localtime(check_in_src).strftime("%H:%M") if check_in_src else None,
            "check_out": localtime(check_out_src).strftime("%H:%M") if check_out_src else None,
            "check_in_next_day": _pe.is_next_day(check_in_src, attendance.date),
            "check_out_next_day": _pe.is_next_day(check_out_src, attendance.date),
            "source": ("admin" if teams and teams.get("edited") else "teams") if teams else "manual",
            "worked_hours": worked_hours,
            "scheduled_hours": scheduled_hours,
            "break_time": break_time,
            "overtime_hours": overtime_hours,
            "is_late": is_late,
            "late_by_minutes": late_minutes,
            "early_departure": early_departure,
            "early_departure_minutes": early_departure_minutes,
            "leave_type": leave_type_val,
            "leave_type_initials": leave_type_initials,
            "half_day": half_day,
            "remarks": attendance.remarks or "",
            "shift_type": shift_policy.shift_type if shift_policy else None
        }


class CompanyPoliciesViewSet(viewsets.ModelViewSet):
    queryset = CompanyPolicies.objects.all()
    serializer_class = PolicyConfigurationSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['name', 'description', 'version']

    def get_queryset(self):
        qs = CompanyPolicies.objects.filter(company=self.request.user.company).prefetch_related('versions__uploaded_by').order_by('-id')
        is_active = self.request.query_params.get('is_active')
        if is_active is not None and is_active != '':
            qs = qs.filter(is_active=(is_active.lower() in ['true', '1', 'active']))
        return qs

    def list(self, request, *args, **kwargs):
        # Backfill v1.0 history rows for policies uploaded before versioning existed
        legacy = CompanyPolicies.objects.filter(company=request.user.company, versions__isnull=True).exclude(document='')
        CompanyPolicyVersion.objects.bulk_create([
            CompanyPolicyVersion(policy=p, version=p.version, document=p.document.name, published_at=p.published_at)
            for p in legacy
        ])
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

    @transaction.atomic
    def perform_update(self, serializer):
        serializer.save()

    @action(detail=True, methods=['get'], url_path='file')
    def file(self, request, pk=None):
        """Stream the current document, or a past one via ?version=<version id>, for in-app preview."""
        policy = self.get_object()
        version_id = request.query_params.get('version')
        doc = get_object_or_404(policy.versions, pk=version_id).document if version_id else policy.document
        if not doc or not doc.storage.exists(doc.name):
            return Response({"detail": "Document not found."}, status=status.HTTP_404_NOT_FOUND)
        content_type = mimetypes.guess_type(doc.name)[0] or 'application/octet-stream'
        return FileResponse(doc.open('rb'), content_type=content_type, filename=os.path.basename(doc.name))

class ApprovedLeaveLogView(generics.ListAPIView):
    """
    Admin approved leave logs with backend pagination + search.
    """
    serializer_class = LeaveLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = [
        "employee__first_name",
        "employee__last_name",
        "employee__email",
        "reporting_manager__first_name",
        "reporting_manager__last_name",
        "reason",
        "leave_type__leave_name",
    ]

    def get_queryset(self):
        qs = EmpLeave.objects.filter(
            status="Approved",
            company=self.request.user.company,
        ).select_related("employee", "reporting_manager", "leave_type")

        employee_id = self.request.query_params.get("employee_id")
        from_date = self.request.query_params.get("from_date")
        to_date = self.request.query_params.get("to_date")

        if employee_id:
            qs = qs.filter(employee__id=employee_id)
        if from_date:
            qs = qs.filter(from_date__gte=from_date)
        if to_date:
            qs = qs.filter(from_date__lte=to_date)
        return qs.order_by("-from_date", "-id")


class RejectedLeaveLogView(generics.ListAPIView):
    serializer_class = LeaveLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = [
        "employee__first_name",
        "employee__last_name",
        "employee__email",
        "reporting_manager__first_name",
        "reporting_manager__last_name",
        "reason",
        "leave_type__leave_name",
    ]

    def get_queryset(self):
        qs = EmpLeave.objects.filter(
            status='Rejected',
            company=self.request.user.company
        ).select_related('employee', 'reporting_manager', 'leave_type')

        from_date = self.request.query_params.get('from_date')
        to_date = self.request.query_params.get('to_date')
        employee_id = self.request.query_params.get('employee_id')

        if from_date:
            qs = qs.filter(from_date__gte=from_date)
        if to_date:
            qs = qs.filter(from_date__lte=to_date)
        if employee_id:
            qs = qs.filter(employee__id=employee_id)

        return qs.order_by("-from_date", "-id")

class PendingLeaveLogView(generics.ListAPIView):
    """
    Admin pending leave requests with backend pagination + search.
    """
    serializer_class = LeaveLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee_name': ('employee__first_name', 'employee__last_name'), 'leave_type': ('leave_type__leave_name',), 'from_date': ('from_date',), 'status': ('status',)}
    search_fields = [
        "employee__first_name",
        "employee__last_name",
        "employee__employee_id",
        "employee__email",
        "reporting_manager__first_name",
        "reporting_manager__last_name",
        "reason",
        "leave_type__leave_name",
    ]

    def get_queryset(self):
        qs = EmpLeave.objects.filter(
            status="Pending",
            company=self.request.user.company,
        ).select_related("employee", "reporting_manager", "leave_type")

        from_date = self.request.query_params.get("from_date")
        to_date = self.request.query_params.get("to_date")

        if from_date:
            qs = qs.filter(from_date__gte=from_date)
        if to_date:
            qs = qs.filter(from_date__lte=to_date)
        return qs.order_by("-from_date", "-id")

class LeaveHistoryView(generics.ListAPIView):
    """
    Admin combined leave history (Approved/Rejected) with backend pagination + search.
    """
    serializer_class = LeaveLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee_name': ('employee__first_name', 'employee__last_name'), 'leave_type': ('leave_type__leave_name',), 'from_date': ('from_date',), 'status': ('status',)}
    search_fields = [
        "employee__first_name",
        "employee__last_name",
        "employee__employee_id",
        "employee__email",
        "reporting_manager__first_name",
        "reporting_manager__last_name",
        "reason",
        "leave_type__leave_name",
    ]

    def get_queryset(self):
        # Default to Approved/Rejected, but allow filtering by status if provided
        status_filter = self.request.query_params.get("status", "history")
        
        qs = EmpLeave.objects.filter(company=self.request.user.company).select_related("employee", "reporting_manager", "leave_type")
        
        if status_filter == "history":
            qs = qs.filter(status__in=["Approved", "Rejected"])
        elif status_filter != "all":
            qs = qs.filter(status=status_filter)

        from_date = self.request.query_params.get("from_date")
        to_date = self.request.query_params.get("to_date")

        if from_date:
            qs = qs.filter(from_date__gte=from_date)
        if to_date:
            qs = qs.filter(from_date__lte=to_date)

        return qs.order_by("-from_date", "-id")

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())

        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            response = self.get_paginated_response(serializer.data)
            
            # Add extra stats for the dashboard cards
            stats_qs = EmpLeave.objects.filter(company=request.user.company)
            response.data['approved_count'] = stats_qs.filter(status='Approved').count()
            response.data['rejected_count'] = stats_qs.filter(status='Rejected').count()
            
            return response

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

class AdminApproveEmpLeaveView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, leave_id):
        company = request.user.company
        leave = get_object_or_404(EmpLeave, id=leave_id, company=company)
        if leave.status == 'Pending':
            leave.status = 'Approved'
            leave.save()
            return Response({'detail': 'Leave approved successfully.'})
        return Response({'detail': f'This leave is already {leave.status.lower()}.'}, status=400)

class AdminRejectEmpLeaveView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, leave_id):
        company = request.user.company
        leave = get_object_or_404(EmpLeave, id=leave_id, company=company)
        if leave.status == 'Pending':
            rejection_reason = str(request.data.get('reason') or '').strip()
            if not rejection_reason:
                return Response({'detail': 'Give a reason for rejecting this leave.'}, status=400)
            leave.status = 'Rejected'
            leave.rejection_reason = rejection_reason
            leave.save()
            return Response({'detail': 'Leave rejected successfully.'})
        return Response({'detail': f'This leave is already {leave.status.lower()}.'}, status=400)
   
class UserLogListView(generics.ListAPIView):
    serializer_class = UserLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_queryset(self):
        qs = UserRegister.objects.filter(company=self.request.user.company)
        username = self.request.query_params.get('username')
        if username:
            qs = qs.filter(username=username)
        return qs


class UserLogDeleteView(generics.DestroyAPIView):
    serializer_class = UserLogSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_queryset(self):
        return UserRegister.objects.filter(company=self.request.user.company)


class BreakConfigViewSet(viewsets.ModelViewSet):
    serializer_class = BreakConfigSerializer
    permission_classes = [IsAuthenticated,IsAdminUser]

    def get_queryset(self):
        return BreakConfig.objects.filter(company=self.request.user.company)

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)
        
        
        
class LetterTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = LetterTemplateSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'title': ('title',), 'created_at': ('created_at',)}
    search_fields = ['title', 'content', 'email_content']

    def get_queryset(self):
        return LetterTemplate.objects.filter(
            company=self.request.user.company
        ).order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company, created_by=self.request.user)

    @action(detail=True, methods=["post"], url_path="preview")
    def preview(self, request, pk=None):
        """
        Preview a letter template with candidate data before sending
        """
        template = self.get_object()
        candidate_data = request.data.get("candidate_data", {})

        try:
            # Use safe Python string.Template
            tmpl = string.Template(template.content)
            rendered_text = tmpl.safe_substitute(candidate_data)  
            
            return Response({
                "template_id": template.id,
                "preview_text": rendered_text,
                "input_data": candidate_data
            }, status=status.HTTP_200_OK)

        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        


class GenerateLetterContentAPIView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]


    def post(self, request):
        
        template_id = request.data.get('template_id')
        letter_type = request.data.get('type')
        employee_id = request.data.get('employee_id')
        candidate_id = request.data.get('candidate_id')
        relieved_employee_id = request.data.get('relieved_employee_id')
        email_content = request.data.get('email_content')

        if not letter_type:
            return Response({'error': 'Letter type is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Fetch template
        try:
            template = LetterTemplate.objects.get(id=template_id, company=request.user.company)
        except LetterTemplate.DoesNotExist:
            return Response({'error': 'Template not found'}, status=status.HTTP_404_NOT_FOUND)

        # Determine which model to use
        obj = None
        obj_type = None
        recipient_email = None
        if employee_id:
            try:
                obj = Employee.objects.select_related('company', 'department', 'designation').get(id=employee_id, company=request.user.company)
                obj_type = 'employee'
                recipient_email = obj.email
            except Employee.DoesNotExist:
                return Response({'error': 'Employee not found'}, status=status.HTTP_404_NOT_FOUND)
        elif candidate_id:
            try:
                obj = Recruitment.objects.get(id=candidate_id, company=request.user.company)
                obj_type = 'candidate'
                recipient_email = obj.email
            except Recruitment.DoesNotExist:
                return Response({'error': 'Candidate not found'}, status=status.HTTP_404_NOT_FOUND)
        elif relieved_employee_id:
            try:
                obj = RelievedEmployee.objects.select_related('employee').get(id=relieved_employee_id, employee__company=request.user.company)
                obj_type = 'relievedemployee'
                recipient_email = obj.employee.email if obj.employee else None
            except RelievedEmployee.DoesNotExist:
                return Response({'error': 'Relieved employee not found'}, status=status.HTTP_404_NOT_FOUND)
        else:
            return Response({'error': 'No valid person id provided.'}, status=status.HTTP_400_BAD_REQUEST)

        # Build data dict for placeholders
        data = {}
        if obj_type == 'employee':
            data = {
                'name': obj.full_name,
                'employee_id': obj.employee_id,
                'designation': obj.designation.designation_name if obj.designation else '',
                'department': obj.department.department_name if obj.department else '',
                'joining_date': obj.date_of_joining.strftime('%Y-%m-%d') if obj.date_of_joining else '',
                'last_working_date': obj.date_of_releaving.strftime('%Y-%m-%d') if obj.date_of_releaving else '',
                'ctc': str(obj.ctc) if obj.ctc else '',
                'company': obj.company.name if obj.company else '',
                'location': obj.company.location if obj.company else '',
            }
        elif obj_type == 'candidate':
            data = {
                'name': obj.name,
                'designation': obj.job_title,
                'joining_date': obj.appointment_date.strftime('%Y-%m-%d') if obj.appointment_date else '',
                'ctc': str(obj.salary) if obj.salary else '',
                'company': request.user.company.name if hasattr(request.user, 'company') and request.user.company else '',
                'location': request.user.company.location if hasattr(request.user, 'company') and request.user.company else '',
                'address': obj.address or '',
            }
        elif obj_type == 'relievedemployee':
            emp = obj.employee
            data = {
                'name': emp.full_name,
                'employee_id': emp.employee_id,
                'designation': emp.designation.designation_name if emp.designation else '',
                'department': emp.department.department_name if emp.department else '',
                'joining_date': emp.date_of_joining.strftime('%Y-%m-%d') if emp.date_of_joining else '',
                'last_working_date': obj.relieving_date.strftime('%Y-%m-%d') if obj.relieving_date else '',
                'ctc': str(emp.ctc) if emp.ctc else '',
                'company': emp.company.name if emp.company else '',
                'location': emp.company.location if emp.company else '',
            }

        # Find all placeholders in the template
        placeholders = set(re.findall(r'<(\w+)>', template.content))

        # Replace placeholders in letter content
        def replacer(match):
            key = match.group(1)
            return str(data.get(key, f'<{key}>'))
        filled_content = re.sub(r'<(\w+)>', replacer, template.content)

        # Replace placeholders in email_content (only <name> and <company> for safety)
        if email_content:
            email_content = re.sub(r'<(name|company)>', lambda m: str(data.get(m.group(1), f'<{m.group(1)}>')), email_content)

        generated_letter = None
        if obj_type == 'candidate':
            generated_letter, created = GeneratedLetter.objects.get_or_create(
                candidate=obj,
                template=template,
                type=letter_type,
                defaults={
                    'content': filled_content,
                    'title': template.title,
                }
            )
            if not created:
                generated_letter.content = filled_content
                generated_letter.title = template.title
                generated_letter.save()
        elif obj_type == 'employee':
            generated_letter, created = GeneratedLetter.objects.get_or_create(
                employee=obj,
                template=template,
                type=letter_type,
                defaults={
                    'content': filled_content,
                    'title': template.title,
                }
            )
            if not created:
                generated_letter.content = filled_content
                generated_letter.title = template.title
                generated_letter.save()
        elif obj_type == 'relievedemployee':
            generated_letter, created = GeneratedLetter.objects.get_or_create(
                relieved_employee=obj,
                template=template,
                type=letter_type,
                defaults={
                    'content': filled_content,
                    'title': template.title,
                }
            )
            if not created:
                generated_letter.content = filled_content
                generated_letter.title = template.title
                generated_letter.save()

        # --- EMAIL SENDING LOGIC ---
        # Only send if not already sent
        if hasattr(generated_letter, 'sent') and generated_letter.sent:
            return Response({
                'content': filled_content,
                'placeholders': list(placeholders),
                'filled': data,
                'generated_letter_id': generated_letter.id if generated_letter else None,
                'email_status': 'already_sent'
            }, status=status.HTTP_200_OK)

        # Generate PDF (implement generate_letter_pdf to return PDF bytes)
        try:
            # Determine company for PDF context
            if obj_type == 'candidate':
                company = request.user.company
            elif obj_type == 'employee':
                company = obj.company
            elif obj_type == 'relievedemployee':
                company = emp.company
            else:
                company = None
            pdf_bytes = generate_letter_pdf(company, template.title, filled_content, request)
        except Exception as e:
            return Response({'error': f'PDF generation failed: {str(e)}'}, status=500)

        # Send email if recipient email is present (always send for offer/appointment letters)
        if recipient_email:
            try:
                # Use email_content if available, otherwise use a default message
                email_body = email_content if email_content else f"Please find attached the {template.title} for your review."
                
                email = EmailMessage(
                    subject=template.title,
                    body=email_body,
                    to=[recipient_email]
                )
                email.attach(f"{template.title}.pdf", pdf_bytes, "application/pdf")
                email.send()
                # Mark as sent
                generated_letter.sent = True
                generated_letter.sent_at = timezone.now()
                generated_letter.save()
                email_status = 'sent'
            except Exception as e:
                email_status = f'error: {str(e)}'
        else:
            email_status = 'no_recipient_email'

        return Response({
            'content': filled_content,
            'placeholders': list(placeholders),
            'filled': data,
            'generated_letter_id': generated_letter.id if generated_letter else None,
            'email_status': email_status
        }, status=status.HTTP_200_OK)
        


class GeneratedLetterViewSet(viewsets.ModelViewSet):
    queryset = GeneratedLetter.objects.all()
    serializer_class = GeneratedLetterSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_queryset(self):
        queryset = super().get_queryset().filter(template__company=self.request.user.company).order_by('-id')
        letter_type = self.request.query_params.get('type')
        template_id = self.request.query_params.get('template_id')
        candidate_id = self.request.query_params.get('candidate_id')
        relieved_id = self.request.query_params.get('relieved_id')

        if letter_type:
            queryset = queryset.filter(type=letter_type)
        if template_id:
            queryset = queryset.filter(template_id=template_id)
        if candidate_id:
            queryset = queryset.filter(candidate_id=candidate_id)
        if relieved_id:
            queryset = queryset.filter(relieved_employee_id=relieved_id)
        return queryset

    def perform_create(self, serializer):
        company, v = self.request.user.company, serializer.validated_data
        relieved = v.get('relieved_employee')
        for obj in (v.get('template'), v.get('employee'), v.get('candidate'), relieved and relieved.employee):
            if obj and obj.company_id != company.id:
                raise serializers.ValidationError({'detail': 'Letters can only use records from your own company.'})
        instance = serializer.save()
        uploaded_file = self.request.FILES.get('file')
        if uploaded_file:
            # Save the file and set file_path (adjust path as needed)
            instance.file_path = f'letters/{os.path.basename(uploaded_file.name)}'
            instance.save()


from rest_framework.permissions import IsAuthenticated,AllowAny

class RefreshTokenView(APIView):
    permission_classes = [AllowAny] 

    def post(self, request):
        try:
            serializer = RefreshTokenSerializer(data=request.data)
            if serializer.is_valid():
                return Response(serializer.validated_data)
            return Response({"status":"failed","response_code":status.HTTP_404_NOT_FOUND,"message":serializer.errors})
        except Exception as e:
            message = str(e)
            return Response({"status":"failed","response_code":status.HTTP_500_INTERNAL_SERVER_ERROR,"message":message})
        


class AssignShiftAPIView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, *args, **kwargs):
        """
        Assign a shift to an employee.
        Expects JSON: { "employee_id": 1, "shift_id": 2 }
        """
        employee_id = request.data.get("employee_id")
        shift_id = request.data.get("shift_id")

        try:
            employee = Employee.objects.get(id=employee_id, company=request.user.company)
        except (Employee.DoesNotExist, ValueError, TypeError):
            return Response({"error": "Employee not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            shift = ShiftPolicy.objects.get(id=shift_id, company=request.user.company)
        except (ShiftPolicy.DoesNotExist, ValueError, TypeError):
            return Response({"error": "Shift not found"}, status=status.HTTP_404_NOT_FOUND)

        employee.shift_assigned = shift
        employee.save()

        serializer = AssignShiftSerializer(employee)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
class UserProfileView(generics.RetrieveAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user

class UserUpdateView(generics.UpdateAPIView):
    serializer_class = UserUpdateSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    # Name sent by the page -> field on the employee record
    EMPLOYEE_FIELDS = {**{k: k for k in ('first_name', 'last_name', 'mobile', 'aadhar_no', 'pan_no', 'guardian_name', 'guardian_mobile', 'gender', 'date_of_birth',
                                         'bank_name', 'account_no', 'ifsc_code', 'payment_method', 'photo', 'aadhar_card', 'pan_card')},
                       'address': 'permanent_address', 'location': 'temporary_address'}

    def get_object(self):
        return self.request.user

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        user = self.get_object()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if 'new_password' in data:
            if user.has_usable_password() and not user.check_password(request.data.get('current_password') or ''):
                return Response({"detail": "Your current password is not correct."}, status=status.HTTP_400_BAD_REQUEST)
            user.set_password(data['new_password'])
        for name in ('username', 'first_name', 'last_name'):
            if name in data:
                setattr(user, name, data[name])
        user.save()

        details = {field: data[name] for name, field in self.EMPLOYEE_FIELDS.items() if name in data}
        employee = user.employee_profile
        if not employee and set(details) - {'first_name', 'last_name'}:
            # Contact details and the photo live on the employee record. A master belongs to no company, so there is nowhere to keep them.
            if user.role == 'master' or not user.company:
                return Response({"detail": "Contact details and a photo can only be saved for people who belong to a company."}, status=status.HTTP_400_BAD_REQUEST)
            employee = Employee(user=user, company=user.company, email=user.email, first_name=user.first_name, last_name=user.last_name)
        if employee and details:
            for field, value in details.items():
                setattr(employee, field, value if value != '' or field in ('first_name', 'last_name') else None)
            employee.save()
        return Response({"detail": "Profile updated successfully."})

import logging
import secrets
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


class SendOtpView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = str(request.data.get("email") or "").strip().lower()
        if not email:
            return Response({"error": "Email is required"}, status=status.HTTP_400_BAD_REQUEST)
        key = f"otp-send:{email}"
        if login_guard.blocked(key, 5):
            return login_guard.wait_response()
        login_guard.count(key)

        # The answer is the same for unknown addresses, so nobody can find out who has an account
        if UserRegister.objects.filter(email__iexact=email, is_active=True).exists():
            otp = str(secrets.randbelow(900000) + 100000)
            EmailOTP.objects.filter(email__iexact=email).delete()
            EmailOTP.objects.create(email=email, otp=otp)
            login_guard.clear(f"otp-try:{email}")
            try:
                send_mail("Your code to reset your password",
                          f"Hello,\n\nYour code to reset your password is {otp}. It works for 5 minutes. Don't share it with anyone.\n\n"
                          "If you did not ask for this, you can ignore this email.\n\nTeam Innovyx Tech Labs", settings.EMAIL_HOST_USER, [email])
            except Exception:
                logger.exception("Password reset email failed")
        return Response({"message": "If this address has an account, a code is on its way."})


def _check_otp(email, otp):
    """The matching, unexpired code or None. Five wrong guesses cancel the code."""
    key, found = f"otp-try:{email}", EmailOTP.objects.filter(email__iexact=email).first()
    if not found or found.is_expired() or login_guard.blocked(key, 5):
        return None
    if secrets.compare_digest(found.otp.encode(), str(otp or "").strip().encode()):
        return found
    login_guard.count(key)
    if login_guard.blocked(key, 5):
        found.delete()
    return None


class VerifyOTPView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not _check_otp(str(request.data.get('email') or '').strip().lower(), request.data.get('otp')):
            return Response({'error': 'This code is wrong or no longer valid. Ask for a new one.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'message': 'OTP verified successfully'})


class ResetPasswordView(APIView):
    """Needs the emailed code itself, so a code someone else checked can't be used by a stranger."""
    permission_classes = [AllowAny]

    def post(self, request):
        email, new_password = str(request.data.get("email") or "").strip().lower(), request.data.get("new_password")
        if not all([email, new_password, request.data.get("otp")]):
            return Response({"error": "email, otp and new_password are required."}, status=status.HTTP_400_BAD_REQUEST)
        if new_password != request.data.get("confirm_password"):
            return Response({"error": "Passwords do not match."}, status=status.HTTP_400_BAD_REQUEST)
        found = _check_otp(email, request.data["otp"])
        user = UserRegister.objects.filter(email__iexact=email, is_active=True).first()
        if not found or not user:
            return Response({"error": "This code is wrong or no longer valid. Ask for a new one."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as e:
            return Response({"error": " ".join(e.messages)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(new_password)
        user.save(update_fields=["password"])
        found.delete()
        return Response({"message": "Password reset successful."})


class EmployeeStatusViewSet(viewsets.ModelViewSet):
    serializer_class = EmployeeStatusSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'put', 'patch', 'head', 'options']  # people are added and removed in the Employee register

    def update(self, request, *args, **kwargs):
        from employee.presence_engine import teams_managed
        emp = self.get_object()
        if request.user.role not in ('admin', 'master') and emp.user_id != request.user.pk:
            return Response({"detail": "You can only change your own status."}, status=status.HTTP_403_FORBIDDEN)
        if teams_managed(emp):
            return Response({"detail": "Status is managed by Microsoft Teams."}, status=403)
        return super().update(request, *args, **kwargs)

    def get_queryset(self):
        user = self.request.user
        qs = Employee.objects.order_by('id')
        return qs if user.role == 'master' else qs.filter(company=user.company)
    
class EmployeeReporteesView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        emp_id = request.data.get("employee_id")
        if not emp_id:
            return Response({"error": "employee_id is required"})
        
        try:
            scope = Employee.objects.all() if request.user.role == 'master' else Employee.objects.filter(company=request.user.company)
            manager = scope.get(id=emp_id)
        except (Employee.DoesNotExist, ValueError, TypeError):
            return Response({"error": "Employee not found"})
        
        search = (request.query_params.get("search") or request.data.get("search") or "").strip()
        reportees = Employee.objects.filter(reporting_manager=manager)
        if search:
            from .utils import person_search
            reportees = reportees.filter(person_search(search, 'middle_name', 'department__department_name', 'designation__designation_name', 'status'))
        reportees = reportees.order_by("first_name", "last_name", "id")

        paginator = CustomPagination()
        paginated_qs = paginator.paginate_queryset(reportees, request, view=self)
        serializer = ReportingEmployeesSerializer(paginated_qs, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


class OrganizationHierarchyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        company = user.company
        if not company:
            return Response([])

        # Fetch all employees in the company (excluding 'master' role)
        employees = Employee.objects.filter(company=company).exclude(user__role='master').select_related('designation', 'user', 'reporting_manager')
        
        # Build map of manager_id -> list of direct reportees
        manager_map = {}
        for emp in employees:
            mid = emp.reporting_manager_id
            if mid not in manager_map:
                manager_map[mid] = []
            manager_map[mid].append(emp)

        from employee.presence_engine import teams_availability_map, display_status, teams_presence_map, presence_fields
        _teams = teams_availability_map(e.id for e in employees)
        _tp = teams_presence_map(e.id for e in employees)

        def build_node(emp):
            return {
                'id': emp.id,
                'user_id': emp.user.id if emp.user else None,
                'name': f"{(emp.first_name or '').strip()} {(emp.last_name or '').strip()}".strip() or (emp.user.username if emp.user else "Unknown"),
                'designation': emp.designation.designation_name if emp.designation else (emp.user.role.capitalize() if emp.user else "Employee"),
                'photo': request.build_absolute_uri(emp.photo.url) if emp.photo and hasattr(emp.photo, 'url') else None,
                'email': emp.email,
                'mobile': emp.mobile,
                'employee_id': emp.employee_id,
                'department': emp.department.department_name if emp.department else None,
                'status': display_status(emp.status, _teams.get(emp.id)),
                'teams_status': _teams.get(emp.id) or None,
                **presence_fields(_tp, emp.id),
                'children': [build_node(child) for child in manager_map.get(emp.id, [])]
            }

        # Identify roots (those with no reporting manager or manager not in the same dataset)
        all_ids = set(emp.id for emp in employees)
        roots = [emp for emp in employees if emp.reporting_manager_id is None or emp.reporting_manager_id not in all_ids]
        
        tree = [build_node(root) for root in roots]
        return Response(tree)


class PersonalReportingLineView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        try:
            # Get the employee profile for the current user
            employee = Employee.objects.select_related('reporting_manager', 'user', 'designation').get(user=user)
        except Employee.DoesNotExist:
            return Response([])

        from employee.presence_engine import teams_availability_map, display_status, teams_presence_map, presence_fields
        _teams = {}

        def build_node_simple(emp, depth=0, max_depth=2):
            """
            Builds a node and potentially its children up to a certain depth.
            depth 0: Root (Manager or Employee if no manager)
            depth 1: Children (Employee/Peers or Employee's Reportees)
            depth 2: Grandchildren (Employee's Reportees if depth 0 was Manager)
            """
            node = {
                'id': emp.id,
                'user_id': emp.user.id if emp.user else None,
                'name': f"{(emp.first_name or '').strip()} {(emp.last_name or '').strip()}".strip() or (emp.user.username if emp.user else "Unknown"),
                'designation': emp.designation.designation_name if emp.designation else (emp.user.role.capitalize() if emp.user else "Employee"),
                'photo': request.build_absolute_uri(emp.photo.url) if emp.photo and hasattr(emp.photo, 'url') else None,
                'email': emp.email,
                'mobile': emp.mobile,
                'employee_id': emp.employee_id,
                'department': emp.department.department_name if emp.department else None,
                'status': display_status(emp.status, teams_availability_map([emp.id]).get(emp.id)),
                'teams_status': teams_availability_map([emp.id]).get(emp.id) or None,
                **presence_fields(teams_presence_map([emp.id]), emp.id),
                'children': []
            }

            # Decide whether to fetch children based on depth and identity
            should_fetch_children = False
            if depth < max_depth:
                if depth == 0:
                    should_fetch_children = True # Manager always gets their reportees
                elif depth == 1 and emp.id == employee.id:
                    should_fetch_children = True # Only the current employee gets their reportees at this level

            if should_fetch_children:
                children_qs = Employee.objects.filter(reporting_manager=emp).exclude(user__role='master').select_related('user', 'designation')
                node['children'] = [build_node_simple(child, depth=depth+1, max_depth=max_depth) for child in children_qs]
            
            return node

        manager = employee.reporting_manager
        if manager:
            # Start from manager to show peers
            tree = [build_node_simple(manager, depth=0, max_depth=2)]
        else:
            # No manager, start from employee
            tree = [build_node_simple(employee, depth=0, max_depth=1)]

        return Response(tree)


# Office Structure ViewSets
class OfficeLocationViewSet(viewsets.ModelViewSet):
    serializer_class = OfficeLocationSerializer
    
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUser]
        return [permission() for permission in permission_classes]
    
    def get_queryset(self):
        return OfficeLocation.objects.filter(company=self.request.user.company)

    def get_serializer_context(self):
        return {'request': self.request}


class OfficeFloorViewSet(viewsets.ModelViewSet):
    serializer_class = OfficeFloorSerializer
    queryset = OfficeFloor.objects.none()  # Base queryset to satisfy DRF requirements
    
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUser]
        return [permission() for permission in permission_classes]
    
    def get_queryset(self):
        location_id = self.request.query_params.get('location')
        queryset = OfficeFloor.objects.filter(company=self.request.user.company).prefetch_related('sections__seats__employee')
        if location_id:
            queryset = queryset.filter(location_id=location_id)
        return queryset

    def get_serializer_context(self):
        return {'request': self.request}

    def perform_create(self, serializer):
        instance = serializer.save(company=self.request.user.company)
        self.sync_seats(instance)

    def perform_update(self, serializer):
        instance = serializer.save()
        if 'layout_data' in serializer.validated_data:
            self.sync_seats(instance)

    def sync_seats(self, floor):
        """
        Synchronizes visual seat elements from layout_data with OfficeSeat database records.
        """
        layout_data = floor.layout_data
        if not layout_data or 'elements' not in layout_data:
            return

        # 1. Get or create a default section for the floor
        # Use first available section or create a default one
        section = OfficeSection.objects.filter(floor=floor).first()
        if not section:
            section = OfficeSection.objects.create(
                floor=floor,
                name="Main Section",
                position_x=0, 
                position_y=0
            )

        # 2. Extract seat elements from layout
        layout_seats = [e for e in layout_data['elements'] if e.get('type') == 'seat']
        seat_numbers = [str(s.get('name')) for s in layout_seats if s.get('name')]

        # 3. Create or update seats found in layout
        for ls in layout_seats:
            seat_num = str(ls.get('name'))
            if not seat_num:
                continue
            
            OfficeSeat.objects.update_or_create(
                section=section,
                seat_number=seat_num,
                defaults={
                    'position_x': ls.get('x', 0),
                    'position_y': ls.get('y', 0),
                    'rotation': ls.get('rotation', 0),
                    'is_available': True
                }
            )

        # 4. Remove seats that no longer exist in the layout
        OfficeSeat.objects.filter(section__floor=floor).exclude(seat_number__in=seat_numbers).delete()


class OfficeSectionViewSet(viewsets.ModelViewSet):
    serializer_class = OfficeSectionSerializer
    
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUser]
        return [permission() for permission in permission_classes]
    
    def get_queryset(self):
        floor_id = self.request.query_params.get('floor')
        queryset = OfficeSection.objects.filter(floor__company=self.request.user.company).select_related('department', 'floor').prefetch_related('seats__employee')
        if floor_id:
            queryset = queryset.filter(floor_id=floor_id)
        return queryset


class OfficeSeatViewSet(viewsets.ModelViewSet):
    serializer_class = OfficeSeatSerializer
    
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUser]
        return [permission() for permission in permission_classes]
    
    def get_queryset(self):
        section_id = self.request.query_params.get('section')
        floor_id = self.request.query_params.get('floor')
        queryset = OfficeSeat.objects.filter(section__floor__company=self.request.user.company).select_related('employee', 'section')
        if section_id:
            queryset = queryset.filter(section_id=section_id)
        if floor_id:
            queryset = queryset.filter(section__floor_id=floor_id)
        return queryset


class SeatBookingViewSet(viewsets.ModelViewSet):
    queryset = SeatBooking.objects.all()
    serializer_class = SeatBookingSerializer
    permission_classes = [permissions.IsAuthenticated, OwnRecordOrAdmin]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee': ('employee__first_name', 'employee__last_name'), 'seat_number': ('seat__seat_number',), 'location': ('seat__section__floor__name', 'seat__seat_number'), 'start_date': ('start_date',), 'booking_type': ('booking_type',), 'status': ('status',)}
    search_fields = ['employee__first_name', 'employee__last_name', 'employee__employee_id', 'seat__seat_number', 'booking_type']
    
    @property
    def paginator(self):
        if self.request.query_params.get('all') == 'true' or (self.request.query_params.get('floor') and not self.request.query_params.get('page')):
            return None
        return super().paginator
    
    def get_queryset(self):
        # For history view, we want to see even cancelled/rejected (inactive) bookings
        is_history = self.request.query_params.get('history', 'false').lower() == 'true'
        
        if is_history:
            queryset = SeatBooking.objects.all()
            if self.request.user.role == 'employee':
                queryset = queryset.filter(employee__user=self.request.user)
        else:
            queryset = SeatBooking.objects.filter(is_active=True)
        
        # Enforce company security: Admins and Employees should only see bookings from their own company
        if self.request.user.role in ['admin', 'employee']:
            if self.request.user.company:
                queryset = queryset.filter(employee__company=self.request.user.company)
            else:
                # If for some reason an admin/employee has no company, they see nothing
                queryset = queryset.none()
        elif self.request.user.role == 'master':
            # Masters might want to filter by company if provided
            target_company = self.request.query_params.get('company_id')
            if target_company:
                queryset = queryset.filter(employee__company_id=target_company)

        date_str = self.request.query_params.get('date', None)
        floor_id = self.request.query_params.get('floor', None)
        seat_number = self.request.query_params.get('seat_number', None)
        status = self.request.query_params.get('status', None)
        start_time_str = self.request.query_params.get('start_time', None)
        end_time_str = self.request.query_params.get('end_time', None)
        
        # When viewing the map, we want to see both approved AND pending bookings
        # to ensure users don't try to book seats that are already requested.
        if (date_str or floor_id) and not is_history:
            queryset = queryset.filter(status__in=['approved', 'pending'])
        
        if status:
            queryset = queryset.filter(status=status)
            
        if date_str:
            try:
                target_date = datetime.strptime(date_str, '%Y-%m-%d').date()
                queryset = queryset.filter(
                    Q(start_date__lte=target_date),
                    Q(end_date__gte=target_date) | Q(end_date__isnull=True)
                )
            except ValueError:
                pass

        if start_time_str and end_time_str:
            try:
                target_start = datetime.strptime(start_time_str, '%H:%M').time()
                target_end = datetime.strptime(end_time_str, '%H:%M').time()
                
                queryset = queryset.filter(
                    Q(start_time__lt=target_end) | Q(start_time__isnull=True),
                    Q(end_time__gt=target_start) | Q(end_time__isnull=True)
                )
            except ValueError:
                pass
        
        if floor_id:
            queryset = queryset.filter(seat__section__floor_id=floor_id)
            
        if seat_number:
            queryset = queryset.filter(seat__seat_number=seat_number)
            
        # Final fallback: If no specific search filters are used, 
        # employees only see their own bookings. Admins/Masters see everything in their scope.
        if not date_str and not floor_id and not status and not is_history:
            if self.request.user.role == 'employee' and hasattr(self.request.user, 'employee'):
                queryset = queryset.filter(employee=self.request.user.employee)
        
        return queryset.select_related('employee', 'seat__section__floor').order_by('-created_at')

    def perform_create(self, serializer):
        if not hasattr(self.request.user, 'employee'):
            raise serializers.ValidationError({"detail": "Only employees can book seats."})
            
        employee = self.request.user.employee
        booking_type = serializer.validated_data.get('booking_type', 'daily')
        start_date = serializer.validated_data.get('start_date')
        end_date = serializer.validated_data.get('end_date')

        # Logic for end_date based on type
        if booking_type == 'permanent':
            end_date = None
        elif booking_type == 'weekly' and not end_date:
            end_date = start_date + timedelta(days=6)
        elif booking_type == 'daily':
            end_date = start_date

        # Auto-approve daily bookings
        status = 'approved' if booking_type == 'daily' else 'pending'

        with transaction.atomic():
            OfficeSeat.objects.select_for_update().get(pk=serializer.validated_data['seat'].pk)
            serializer.validate(serializer.validated_data)
            serializer.save(employee=employee, end_date=end_date, status=status)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser | IsMaster])
    def approve(self, request, pk=None):
        booking = self.get_object()
        if booking.status != 'pending':
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
        booking.status = 'approved'
        booking.save()
        return Response({'status': 'booking approved'})

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser | IsMaster])
    def reject(self, request, pk=None):
        booking = self.get_object()
        if booking.status != 'pending':
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
        booking.status = 'rejected'
        booking.is_active = False # Rejection cancels the booking
        booking.save()
        return Response({'status': 'booking rejected'})

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        user = request.user
        
        # Check if user is admin/master OR the owner of the booking
        is_admin_or_master = user.role in ['admin', 'master']
        is_owner = hasattr(user, 'employee') and booking.employee == user.employee
        
        if not (is_admin_or_master or is_owner):
            return Response({'detail': 'You do not have permission to cancel this booking.'}, status=status.HTTP_403_FORBIDDEN)
        if booking.status not in ('pending', 'approved'):
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
            
        booking.status = 'cancelled'
        booking.is_active = False
        booking.save()
        return Response({'status': 'booking cancelled'})


# --------------------------- CONFERENCE ROOM MANAGEMENT ---------------------------------

class ConferenceRoomViewSet(viewsets.ModelViewSet):
    serializer_class = ConferenceRoomSerializer
    permission_classes = [ReadOnlyOrAdmin]

    def get_queryset(self):
        user = self.request.user
        qs = ConferenceRoom.objects.order_by('name')
        if user.role != 'master':
            qs = qs.filter(company=user.company)
        floor = self.request.query_params.get('floor')
        return qs.filter(floor_id=floor) if floor and floor.isdigit() else qs

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

class ConferenceRoomBookingViewSet(viewsets.ModelViewSet):
    serializer_class = ConferenceRoomBookingSerializer
    permission_classes = [IsAuthenticated, OwnRecordOrAdmin]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee': ('employee__first_name', 'employee__last_name'), 'room': ('room__name',), 'schedule': ('date', 'start_time')}
    search_fields = ['employee__first_name', 'employee__last_name', 'employee__employee_id', 'room__name', 'purpose']

    def get_queryset(self):
        user = self.request.user
        queryset = ConferenceRoomBooking.objects.all()
        
        # Filtering
        status = self.request.query_params.get('status')
        date = self.request.query_params.get('date')
        is_history = self.request.query_params.get('history') == 'true'
        room_id = self.request.query_params.get('room')
        floor_id = self.request.query_params.get('floor')
        
        if user.role != 'master':
            queryset = queryset.filter(room__company=user.company)
            
        if status:
            queryset = queryset.filter(status=status)
        if date:
            queryset = queryset.filter(date=date)
        if room_id:
            queryset = queryset.filter(room_id=room_id)
        if floor_id:
            queryset = queryset.filter(room__floor_id=floor_id)
            
        if is_history:
             queryset = queryset.filter(date__lt=timezone.now().date())
        
        # Fallback: if no filters applied, show only the user's active/future bookings.
        # Skip this for detail actions (like approve) to prevent 404s for admins.
        if not status and not date and not is_history and not self.detail and hasattr(user, 'employee'):
            queryset = queryset.filter(employee=user.employee, date__gte=timezone.now().date())

        return queryset.select_related('employee', 'room__floor').order_by('-date', '-start_time')

    def perform_create(self, serializer):
        user = self.request.user
        if not hasattr(user, 'employee'):
            raise serializers.ValidationError({"detail": "Only employees can book conference rooms."})
            
        employee = user.employee
        room = serializer.validated_data['room']
        start_time = serializer.validated_data['start_time']
        end_time = serializer.validated_data['end_time']
        date = serializer.validated_data['date']

        now = timezone.localtime()
        if room.company_id != user.company_id or not room.is_active:
            raise serializers.ValidationError({"detail": "Choose a room from the map."})
        if end_time <= start_time:
            raise serializers.ValidationError({"detail": "End time must be after start time."})
        if date < now.date() or (date == now.date() and end_time <= now.time()):
            raise serializers.ValidationError({"detail": "Choose a time that has not passed yet."})

        # Duration check for approval
        config, created = ConferenceRoomConfig.objects.get_or_create(company=user.company)
        limit = config.approval_limit_minutes
        
        # Calculate duration in minutes
        duration = (datetime.combine(date, end_time) - datetime.combine(date, start_time)).total_seconds() / 60
        
        status = 'approved' if duration <= limit else 'pending'
        
        clash = Q(date=date, status__in=['pending', 'approved'], start_time__lt=end_time, end_time__gt=start_time)
        with transaction.atomic():
            ConferenceRoom.objects.select_for_update().get(pk=room.pk)
            if ConferenceRoomBooking.objects.filter(clash, room=room).exists():
                raise serializers.ValidationError({"detail": "Room is already booked for this time."})
            if ConferenceRoomBooking.objects.filter(clash, employee=employee).exists():
                raise serializers.ValidationError({"detail": "You already have another room booked during this overlapping time period."})
            serializer.save(employee=employee, status=status)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser | IsMaster])
    def approve(self, request, pk=None):
        booking = self.get_object()
        if booking.status != 'pending':
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
        booking.status = 'approved'
        booking.save()
        return Response({'status': 'booking approved'})

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser | IsMaster])
    def reject(self, request, pk=None):
        booking = self.get_object()
        if booking.status != 'pending':
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
        booking.status = 'rejected'
        booking.save()
        return Response({'status': 'booking rejected'})

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        user = request.user
        
        # Check if user is admin/master OR the owner of the booking
        is_admin_or_master = user.role in ['admin', 'master']
        is_owner = hasattr(user, 'employee') and booking.employee == user.employee
        
        if not (is_admin_or_master or is_owner):
            return Response({'detail': 'You do not have permission to cancel this booking.'}, status=status.HTTP_403_FORBIDDEN)
        if booking.status not in ('pending', 'approved'):
            return Response({'detail': f'This booking is already {booking.status}.'}, status=400)
            
        booking.status = 'cancelled'
        booking.save()
        return Response({'status': 'booking cancelled'})

class ConferenceRoomConfigViewSet(viewsets.ModelViewSet):
    serializer_class = ConferenceRoomConfigSerializer
    
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [permissions.IsAuthenticated()]
        return [permissions.IsAuthenticated(), (IsAdminUser | IsMaster)()]

    def get_queryset(self):
        return ConferenceRoomConfig.objects.filter(company=self.request.user.company)

    def perform_create(self, serializer):
        # Ensure only one config per company
        if ConferenceRoomConfig.objects.filter(company=self.request.user.company).exists():
             raise serializers.ValidationError({"detail": "Config already exists for this company."})
        serializer.save(company=self.request.user.company)


from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from django.conf import settings
from rest_framework.permissions import AllowAny

def _normalize_domain_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    parts = []
    for x in str(raw).split(","):
        d = (x or "").strip().lower()
        if d.startswith("@"):
            d = d[1:]
        if d:
            parts.append(d)
    return parts


def _company_for_email_domain(email: str):
    domain = (email.split("@")[-1] if "@" in email else "").strip().lower()
    if not domain:
        return None
    # gmail_domains is comma-separated; easiest safe match is to scan companies.
    for c in Company.objects.exclude(gmail_domains__isnull=True).exclude(gmail_domains__exact="").only("id", "gmail_domains"):
        if domain in _normalize_domain_list(c.gmail_domains):
            return c
    return None


def _ensure_employee_for_company_user(*, user: UserRegister, email: str, first_name: str = "", last_name: str = ""):
    """
    If user logs in via SSO for the first time and their email domain matches a company's allowed domains,
    auto-create/link an Employee profile under that company.
    """
    if user.role != "employee":
        return
    if getattr(user, "company_id", None):
        return

    company = _company_for_email_domain(email)
    if not company:
        return

    # Link user to company
    user.company_id = company.id
    user.save(update_fields=["company"])

    # Link or create Employee
    emp = Employee.objects.filter(email__iexact=email).select_related("company").first()
    if emp:
        if not emp.company_id:
            emp.company_id = company.id
        if not emp.user_id:
            emp.user_id = user.id
        if not emp.first_name and first_name:
            emp.first_name = first_name
        if not emp.last_name and last_name:
            emp.last_name = last_name
        emp.save()
        return

    Employee.objects.create(
        user_id=user.id,
        company_id=company.id,
        email=email,
        first_name=first_name or None,
        last_name=last_name or None,
    )


def _process_sso_user_login(*, email: str, first_name: str = "", last_name: str = "", extra_data: dict = None):
    email = (email or "").strip().lower()
    if not email:
        return Response({"detail": "Valid email address is required for SSO."}, status=status.HTTP_400_BAD_REQUEST)

    RelievedEmployee.apply_due()  # last working day may have passed since the last background run

    # --- Activation check (Early check via Email) ---
    emp = Employee.objects.filter(email__iexact=email).first()
    if emp and not emp.is_active:
        return Response(
            {"detail": "Your employee profile is inactive. Please contact your HR administrator."},
            status=status.HTTP_403_FORBIDDEN
        )

    # Determine role for new user:
    # If NO users exist on the platform yet, the first SSO user becomes 'master'.
    # All subsequent users default to 'employee'.
    if UserRegister.objects.count() == 0:
        default_role = "master"
    else:
        default_role = "employee"

    # Find or Create User. Accounts typed in by hand can hold capitals, so the match ignores case.
    user = UserRegister.objects.filter(email__iexact=email).order_by("-is_active", "id").first()
    created = user is None
    if created:
        user, created = UserRegister.objects.get_or_create(
            email=email,
            defaults={
                "username": email,
                "first_name": first_name or "",
                "last_name": last_name or "",
                "role": default_role,
                "is_active": True
            }
        )
    if created:
        user.set_unusable_password()
        user.save()

    # --- Activation check (Secondary check via User account) ---
    if not user.is_active:
        return Response(
            {"detail": "Your account is disabled. Please contact your HR administrator."},
            status=status.HTTP_403_FORBIDDEN
        )

    print(f"[SSO] Authenticating Microsoft user: '{email}' (role={user.role}, created={created})")

    # ── Domain / Company validation ──
    # Master and admin users always bypass domain checks
    if user.role not in ('master', 'admin'):
        # Check if email domain matches any company
        matched_company = _company_for_email_domain(email)
        user_has_company = getattr(user, 'company_id', None)

        # For brand-new users with no matching company → reject & cleanup
        if created and not matched_company:
            user.delete()
            print(f"[SSO] 403 Forbidden: Email domain '{email.split('@')[-1] if '@' in email else email}' is not authorized for any registered company.")
            return Response(
                {"detail": "Your email domain is not authorized for any registered company. Please contact your HR administrator."},
                status=status.HTTP_403_FORBIDDEN
            )

        # For existing users with no company association and no matching domain → reject
        if not created and not user_has_company and not matched_company:
            print(f"[SSO] 403 Forbidden: User '{email}' has no company association.")
            return Response(
                {"detail": "Your account is not associated with any company. Please contact your HR administrator."},
                status=status.HTTP_403_FORBIDDEN
            )

    # If this is an employee login, ensure profile is synced and ID generated
    if user.role == "employee":
        emp = Employee.objects.filter(email__iexact=email).first()
        if emp:
            # Link to User account if needed
            if not emp.user_id:
                emp.user_id = user.id
            # Sync activation status from Employee profile
            if not emp.is_active:
                user.is_active = False
                user.save(update_fields=["is_active", "company"])
            else:
                user.save(update_fields=["company"])
            # Trigger model save (generates employee_id if missing)
            emp.save()
        elif not getattr(user, "company_id", None):
            # If no Employee profile yet, try auto-link via company domain
            _ensure_employee_for_company_user(user=user, email=email, first_name=first_name, last_name=last_name)

    # Update status to online
    if hasattr(user, 'employee'):
        from employee.presence_engine import set_manual_status
        set_manual_status(user.employee, 'online')

    # Return tokens
    UserRegister.objects.filter(pk=user.pk).update(last_login=timezone.now())
    refresh = RefreshToken.for_user(user)
    payload = {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "id": user.id,
        "username": user.username,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "role": user.role,
        "is_reporting_manager": user.is_reporting_manager
    }
    if extra_data and isinstance(extra_data, dict):
        payload.update(extra_data)
    return Response(payload, status=status.HTTP_200_OK)


class GoogleLoginAPIView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        token = request.data.get("credential")
        if not token:
            return Response({"detail": "Credential missing"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Verify Google Token
            idinfo = id_token.verify_oauth2_token(
                token,
                google_requests.Request(),
                settings.GOOGLE_CLIENT_ID,
                clock_skew_in_seconds=10
            )

            if not idinfo.get("email_verified"):
                return Response({"detail": "Google has not confirmed this email address."}, status=status.HTTP_401_UNAUTHORIZED)
            email = (idinfo.get("email") or "").strip().lower()
            first_name = idinfo.get("given_name", "")
            last_name = idinfo.get("family_name", "")

            return _process_sso_user_login(email=email, first_name=first_name, last_name=last_name)

        except ValueError as e:
            print("Google verify error:", str(e))
            return Response({"detail": f"Invalid Google token: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            return Response({"detail": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class MicrosoftAuthURLAPIView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        client_id = getattr(settings, 'MICROSOFT_CLIENT_ID', '')
        if not client_id:
            return Response(
                {"detail": "Microsoft Client ID (MICROSOFT_CLIENT_ID) is not configured in backend .env."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        tenant_id = getattr(settings, 'MICROSOFT_TENANT_ID', 'common') or 'common'
        redirect_uri = request.query_params.get('redirect_uri') or getattr(settings, 'MICROSOFT_REDIRECT_URI', '')
        state = request.query_params.get('state') or 'ms_login'

        scopes = request.query_params.get('scope') or "openid profile email User.Read Calendars.ReadWrite Mail.ReadWrite Mail.Send offline_access"
        auth_url = (
            f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/authorize?"
            f"client_id={urllib.parse.quote(client_id)}&"
            f"response_type=code&"
            f"redirect_uri={urllib.parse.quote(redirect_uri)}&"
            f"response_mode=query&"
            f"scope={urllib.parse.quote(scopes)}&"
            f"state={urllib.parse.quote(state)}&"
            f"prompt=select_account"
        )
        return Response({
            "auth_url": auth_url,
            "client_id": client_id,
            "tenant_id": tenant_id,
            "redirect_uri": redirect_uri
        }, status=status.HTTP_200_OK)


class MicrosoftLoginAPIView(APIView):
    """Microsoft Entra ID SSO.

    * Web:    {"code", "redirect_uri"} — authorization code exchanged server-side (client secret).
    * Mobile: {"id_token"} — public-client PKCE flow; the ID token is verified against Microsoft's
      signing keys (audience = client ID, issuer = configured tenant).
    """
    permission_classes = [AllowAny]
    _jwks_cache = {"at": 0, "tenant": None, "certs": {}}

    @classmethod
    def _signing_certs(cls, tenant):
        import time
        cache = cls._jwks_cache
        if cache["certs"] and cache["tenant"] == tenant and time.time() - cache["at"] < 3600:
            return cache["certs"]
        keys = requests.get(f"https://login.microsoftonline.com/{tenant}/discovery/v2.0/keys", timeout=10).json().get("keys", [])
        certs = {
            k["kid"]: f"-----BEGIN CERTIFICATE-----{chr(10)}{k['x5c'][0]}{chr(10)}-----END CERTIFICATE-----{chr(10)}"
            for k in keys if k.get("kid") and k.get("x5c")
        }
        cls._jwks_cache = {"at": time.time(), "tenant": tenant, "certs": certs}
        return certs

    def _login_with_id_token(self, token, ms_refresh_token=None, ms_access_token=None):
        from google.auth import jwt as gjwt

        client_id = getattr(settings, 'MICROSOFT_CLIENT_ID', '')
        tenant = getattr(settings, 'MICROSOFT_TENANT_ID', '') or 'organizations'
        if not client_id:
            return Response({"detail": "Microsoft sign-in is not configured on the server (MICROSOFT_CLIENT_ID)."},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            claims = gjwt.decode(token, certs=self._signing_certs(tenant), audience=client_id, clock_skew_in_seconds=10)
            tid = claims.get("tid", "")
            if claims.get("iss") != f"https://login.microsoftonline.com/{tid}/v2.0":
                raise ValueError("unexpected issuer")
            if tenant not in ("common", "organizations") and tid != tenant:
                raise ValueError("token is from a different tenant")
        except ValueError as e:
            return Response({"detail": f"Invalid Microsoft token: {e}"}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            return Response({"detail": f"Could not verify Microsoft token: {e}"}, status=status.HTTP_502_BAD_GATEWAY)

        email = (claims.get("email") or claims.get("preferred_username") or claims.get("upn") or "").strip().lower()
        if "@" not in email:
            return Response({"detail": "Your Microsoft account has no email address."}, status=status.HTTP_400_BAD_REQUEST)
        first_name = claims.get("given_name") or ""
        last_name = claims.get("family_name") or ""
        if not first_name and claims.get("name"):
            first_name, _, last_name = claims["name"].partition(" ")
        resp = _process_sso_user_login(email=email, first_name=first_name, last_name=last_name)
        if resp.status_code == 200:
            if ms_refresh_token:
                save_ms_refresh_token(resp.data.get("id"), ms_refresh_token, public_client=True)
            # Photo: the app's own access token if sent, else the stored refresh token, else the HRMS app token
            sync_ms_profile_photo_later(resp.data.get("id"), ms_access_token)
        return resp

    def post(self, request):
        code = request.data.get("code")
        mobile_id_token = request.data.get("id_token")
        if not code and mobile_id_token:
            return self._login_with_id_token(mobile_id_token, request.data.get("ms_refresh_token"),
                                             request.data.get("ms_access_token"))
        if not code:
            return Response({"detail": "Authorization code is required."}, status=status.HTTP_400_BAD_REQUEST)

        client_id = getattr(settings, 'MICROSOFT_CLIENT_ID', '')
        client_secret = getattr(settings, 'MICROSOFT_CLIENT_SECRET', '')
        tenant_id = getattr(settings, 'MICROSOFT_TENANT_ID', 'common') or 'common'
        redirect_uri = request.data.get("redirect_uri") or getattr(settings, 'MICROSOFT_REDIRECT_URI', '')

        if not client_id or not client_secret:
            return Response(
                {"detail": "Microsoft Entra ID credentials (MICROSOFT_CLIENT_ID or MICROSOFT_CLIENT_SECRET) are not configured in backend .env."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        token_url = f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token"
        data = {
            "client_id": client_id,
            "client_secret": client_secret,
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
        }

        try:
            token_resp = requests.post(token_url, data=data, timeout=15)
            token_data = token_resp.json()
        except requests.RequestException as e:
            return Response({"detail": f"Failed to connect to Microsoft token service: {str(e)}"}, status=status.HTTP_502_BAD_GATEWAY)

        if token_resp.status_code != 200 or "access_token" not in token_data:
            err_msg = token_data.get("error_description") or token_data.get("error") or "Token exchange failed"
            logger.warning("Microsoft sign-in failed: %s", err_msg)
            return Response({"detail": "Microsoft did not accept this sign-in. Please try again."}, status=status.HTTP_400_BAD_REQUEST)

        access_token = token_data.get("access_token")
        id_token_raw = token_data.get("id_token")

        email = ""
        first_name = ""
        last_name = ""

        # 1. Fast-path: Decode user identity directly from id_token in memory (instant, eliminates extra network call)
        if id_token_raw:
            try:
                import base64
                import json
                parts = id_token_raw.split(".")
                if len(parts) >= 2:
                    payload_b64 = parts[1]
                    rem = len(payload_b64) % 4
                    if rem > 0:
                        payload_b64 += "=" * (4 - rem)
                    claims = json.loads(base64.urlsafe_b64decode(payload_b64).decode("utf-8"))
                    email = claims.get("email") or claims.get("preferred_username") or claims.get("upn") or ""
                    first_name = claims.get("given_name") or ""
                    last_name = claims.get("family_name") or ""
                    if not first_name and not last_name:
                        display_name = claims.get("name") or ""
                        parts_name = display_name.split(maxsplit=1)
                        first_name = parts_name[0] if parts_name else ""
                        last_name = parts_name[1] if len(parts_name) > 1 else ""
            except Exception as e:
                print(f"[SSO] id_token decode notice: {e}")

        # 2. Fallback: Only call Microsoft Graph /v1.0/me if email was not available in id_token
        if not email and access_token:
            try:
                graph_resp = requests.get(
                    "https://graph.microsoft.com/v1.0/me",
                    headers={"Authorization": f"Bearer {access_token}"},
                    timeout=5
                )
                if graph_resp.status_code == 200:
                    profile = graph_resp.json()
                    email = profile.get("mail") or profile.get("userPrincipalName") or ""
                    if not first_name:
                        first_name = profile.get("givenName") or ""
                    if not last_name:
                        last_name = profile.get("surname") or ""
                    if not first_name and not last_name:
                        display_name = profile.get("displayName") or ""
                        parts_name = display_name.split(maxsplit=1)
                        first_name = parts_name[0] if parts_name else ""
                        last_name = parts_name[1] if len(parts_name) > 1 else ""
            except requests.RequestException:
                pass

        email = (email or "").strip().lower()
        if not email:
            return Response(
                {"detail": "Unable to retrieve verified email from your Microsoft account."},
                status=status.HTTP_400_BAD_REQUEST
            )

        extra_data = {
            "ms_access_token": access_token or "",
            "ms_refresh_token": token_data.get("refresh_token") or "",
            "ms_expires_in": token_data.get("expires_in", 3600),
        }
        resp = _process_sso_user_login(email=email, first_name=first_name, last_name=last_name, extra_data=extra_data)
        if resp.status_code == 200:
            save_ms_refresh_token(resp.data.get("id"), token_data.get("refresh_token"), scope=token_data.get("scope", ""))
            sync_ms_profile_photo_later(resp.data.get("id"), access_token)
        return resp


class MicrosoftCalendarTokenAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        action = request.data.get("action", "exchange")
        client_id = getattr(settings, 'MICROSOFT_CLIENT_ID', '')
        client_secret = getattr(settings, 'MICROSOFT_CLIENT_SECRET', '')
        tenant_id = getattr(settings, 'MICROSOFT_TENANT_ID', 'common') or 'common'
        token_url = f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token"

        if not client_id or not client_secret:
            return Response(
                {"detail": "Microsoft Entra ID credentials (MICROSOFT_CLIENT_ID or MICROSOFT_CLIENT_SECRET) are not configured in backend."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        if action == "refresh":
            refresh_token = request.data.get("refresh_token")
            if not refresh_token:
                return Response({"detail": "Refresh token is required."}, status=status.HTTP_400_BAD_REQUEST)
            data = {
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
                "scope": "openid profile email User.Read Calendars.ReadWrite offline_access",
            }
        else:
            code = request.data.get("code")
            redirect_uri = request.data.get("redirect_uri") or getattr(settings, 'MICROSOFT_REDIRECT_URI', '')
            if not code:
                return Response({"detail": "Authorization code is required."}, status=status.HTTP_400_BAD_REQUEST)
            data = {
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
            }

        try:
            token_resp = requests.post(token_url, data=data, timeout=15)
            token_data = token_resp.json()
        except requests.RequestException as e:
            return Response({"detail": f"Failed to connect to Microsoft token service: {str(e)}"}, status=status.HTTP_502_BAD_GATEWAY)

        if token_resp.status_code != 200 or "access_token" not in token_data:
            err_msg = token_data.get("error_description") or token_data.get("error") or "Token exchange failed"
            return Response({"detail": f"Microsoft token error: {err_msg}"}, status=status.HTTP_400_BAD_REQUEST)

        return Response({
            "access_token": token_data.get("access_token"),
            "refresh_token": token_data.get("refresh_token") or "",
            "expires_in": token_data.get("expires_in", 3600),
            "scope": token_data.get("scope", "")
        }, status=status.HTTP_200_OK)

class LoanCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = LoanCategorySerializer
    permission_classes = [ReadOnlyOrAdmin]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['name', 'description']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'master':
            return LoanCategory.objects.all().order_by('-created_at')
        if hasattr(user, 'company') and user.company:
            return LoanCategory.objects.filter(company=user.company).order_by('-created_at')
        return LoanCategory.objects.none()

    def perform_create(self, serializer):
        serializer.save(company=self.request.user.company)

class LoanApplicationViewSet(viewsets.ModelViewSet):
    queryset = LoanApplication.objects.all()
    serializer_class = LoanApplicationSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    search_fields = ['category__name', 'status', 'employee__first_name', 'employee__last_name', 'employee__employee__employee_id', 'employee__username']

    def destroy(self, request, *args, **kwargs):
        user = request.user
        instance = self.get_object()
        if user.role in ['admin', 'master']:
            return super().destroy(request, *args, **kwargs)
        if instance.employee == user and instance.status == 'PENDING':
            return super().destroy(request, *args, **kwargs)
        from rest_framework.response import Response
        return Response({"error": "You do not have permission to delete this loan."}, status=403)

    def get_queryset(self):
        user = self.request.user
        qs = LoanApplication.objects.filter(employee__company=user.company).order_by('-created_at')

        mine_only = self.request.query_params.get('mine') == 'true'
        history_only = self.request.query_params.get('history') == 'true'
        pending_only = self.request.query_params.get('pending') == 'true'
        status_filter = self.request.query_params.get('status')

        if mine_only:
            qs = qs.filter(employee=user)
            if status_filter:
                qs = qs.filter(status=status_filter.upper())
            return qs

        if user.role in ['admin', 'master']:
            if history_only:
                qs = qs.exclude(status__in=['PENDING', 'MANAGER_APPROVED'])
            elif pending_only:
                qs = qs.filter(status__in=['PENDING', 'MANAGER_APPROVED']).exclude(
                    status='PENDING',
                    employee__employee__reporting_manager__user__role='employee'
                )
            else:
                qs = qs.exclude(
                    status='PENDING', 
                    employee__employee__reporting_manager__user__role='employee'
                )
            if status_filter:
                qs = qs.filter(status=status_filter.upper())
            return qs
            
        # For managers (even if they are employees), show their reportees' applications + their own
        if user.is_reporting_manager:
            try:
                employee_profile = user.employee_profile
                reportee_user_ids = Employee.objects.filter(reporting_manager=employee_profile).values_list('user_id', flat=True)
                qs = qs.filter(employee_id__in=reportee_user_ids) | qs.filter(employee=user)
            except:
                qs = qs.filter(employee=user)
            if status_filter:
                qs = qs.filter(status=status_filter.upper())
            return qs
        
        # Regular employees only see their own
        qs = qs.filter(employee=user)
        if status_filter:
            qs = qs.filter(status=status_filter.upper())
        return qs

    def _terms(self, category, amount, months=None, ignore=None):
        """(problem, interest rate) for a loan the signed-in employee asks for. The same rules apply to checking and to saving."""
        user, employee = self.request.user, self.request.user.employee_profile
        if not employee:
            return "Only employees can apply for a loan.", 0
        if not category or category.company_id != user.company_id or not category.is_active:
            return "This loan type is not available.", 0
        if LoanApplication.objects.filter(employee=user, status__in=['PENDING', 'MANAGER_APPROVED', 'APPROVED']).exclude(pk=ignore).exists():
            return "You already have an active or pending loan. Please clear your current loan before applying for a new one.", 0
        if not employee.date_of_joining:
            return "Date of joining not set. Please contact HR.", 0
        today, joined = timezone.localdate(), employee.date_of_joining
        tenure = max(0, (today.year - joined.year) * 12 + today.month - joined.month - (today.day < joined.day))
        if tenure < category.min_tenure_months:
            return f"Minimum company tenure required: {category.min_tenure_months} months. Your tenure: {tenure} months.", 0
        if category.allowed_levels.exists() and not category.allowed_levels.filter(id=employee.level_id).exists():
            return f"Your level ({employee.level.level_name if employee.level else 'not set'}) is not eligible for this loan type.", 0
        if not amount.is_finite() or amount <= 0:
            return "Enter an amount above 0.", 0
        if amount > category.max_loan_limit:
            return f"Requested amount exceeds the maximum limit of ₹{category.max_loan_limit} for this loan.", 0
        if months is not None and not 1 <= months <= category.max_repayment_months:
            return f"Choose a repayment period from 1 to {category.max_repayment_months} months.", 0
        slab = category.interest_slabs.filter(min_amount__lte=amount, max_amount__gte=amount).first() or category.interest_slabs.order_by('-max_amount').first()
        return None, slab.interest_rate if slab else 0

    @action(detail=False, methods=['post'])
    def check_eligibility(self, request):
        try:
            amount = Decimal(str(request.data.get('amount') or 0))
        except ArithmeticError:
            return Response({"eligible": False, "reason": "Enter the amount as a number."}, status=400)
        category_id = request.data.get('category_id')
        category = LoanCategory.objects.filter(id=category_id).first() if str(category_id).isdigit() else None
        reason, rate = self._terms(category, amount)
        if reason:
            return Response({"eligible": False, "reason": reason})
        return Response({"eligible": True, "interest_rate": float(rate), "max_repayment_months": category.max_repayment_months})

    def _save_terms(self, serializer, **extra):
        get = lambda k: serializer.validated_data.get(k, getattr(serializer.instance, k, None))
        amount, months = get('requested_amount'), get('repayment_months')
        with transaction.atomic():
            UserRegister.objects.select_for_update().get(pk=self.request.user.pk)  # two quick clicks must not make two loans
            reason, rate = self._terms(get('category'), amount, months, ignore=getattr(serializer.instance, 'pk', None))
            if reason:
                raise serializers.ValidationError({"detail": reason})
            interest = amount * Decimal(rate) * months / 12 / 100
            serializer.save(interest_rate=rate, emi_amount=round((amount + interest) / months, 2), **extra)

    def perform_create(self, serializer):
        self._save_terms(serializer, employee=self.request.user)

    def perform_update(self, serializer):
        if serializer.instance.employee_id == self.request.user.pk:
            self._save_terms(serializer)
        else:
            serializer.save()

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        return Response({"detail": "Loan approvals now happen in the Payroll system."}, status=status.HTTP_410_GONE)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        return Response({"detail": "Loan approvals now happen in the Payroll system."}, status=status.HTTP_410_GONE)

    @action(detail=True, methods=['post'])
    def clear(self, request, pk=None):
        return Response({"detail": "Loan closures now happen in the Payroll system."}, status=status.HTTP_410_GONE)

    def _locked(self):
        """Employees can change or withdraw only their own request, and only while it is waiting for a decision."""
        obj, user = self.get_object(), self.request.user
        if user.role in ('admin', 'master'):
            return None
        if obj.employee_id != user.pk:
            return Response({'detail': 'You can only change your own requests.'}, status=status.HTTP_403_FORBIDDEN)
        if obj.status.lower() != 'pending':
            return Response({'detail': 'This request has already been decided and can no longer be changed.'}, status=status.HTTP_400_BAD_REQUEST)
        return None

    def update(self, request, *args, **kwargs):
        return self._locked() or super().update(request, *args, **kwargs)


class LoanInterestSlabViewSet(viewsets.ModelViewSet):
    serializer_class = LoanInterestSlabSerializer
    permission_classes = [ReadOnlyOrAdmin]

    def get_queryset(self):
        qs = LoanInterestSlab.objects.all()
        if self.request.user.role != 'master':
            qs = qs.filter(category__company=self.request.user.company)
        category_id = self.request.query_params.get('category_id')
        return qs.filter(category_id=category_id) if category_id and category_id.isdigit() else qs

class WFHRequestViewSet(viewsets.ModelViewSet):
    serializer_class = WFHRequestSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee': ('employee__first_name', 'employee__last_name'), 'employee_name': ('employee__first_name', 'employee__last_name'), 'status': ('status',), 'created_at': ('created_at',)}
    search_fields = ['employee__user__first_name', 'employee__user__last_name', 'employee__employee_id', 'reason', 'status', 'request_type']

    def get_queryset(self):
        if self.request.method == 'GET':
            WFHRequest.apply_due()
        user = self.request.user
        mine = self.request.query_params.get('mine') == 'true'
        status_filter = self.request.query_params.get('status')
        
        emp_profile = user.employee_profile

        if mine:
            if not emp_profile:
                return WFHRequest.objects.none()
            qs = WFHRequest.objects.filter(employee=emp_profile).order_by('-created_at')
            if status_filter:
                qs = qs.filter(status=status_filter.lower())
            return qs

        if user.role in ['admin', 'master']:
            if user.role == 'master':
                qs = WFHRequest.objects.all().order_by('-created_at')
            else:
                qs = WFHRequest.objects.filter(employee__company=user.company).order_by('-created_at')
            if status_filter:
                qs = qs.filter(status=status_filter.lower())
            return qs

        if not emp_profile:
            return WFHRequest.objects.none()

        # APPROVALS: Only show requests where current user is the reporting manager
        qs = WFHRequest.objects.filter(reporting_manager=emp_profile).order_by('-created_at')
        if status_filter:
            qs = qs.filter(status=status_filter.lower())
        return qs

    def perform_create(self, serializer):
        emp_profile = self.request.user.employee_profile
        if not emp_profile:
            raise serializers.ValidationError("User must have an employee profile to request WFH.")
        
        # Automatically assign the employee's reporting manager
        serializer.save(
            employee=emp_profile,
            reporting_manager=emp_profile.reporting_manager
        )

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        wfh_request = self.get_object()
        
        # Permission check: Only reporting manager or admin can approve
        if request.user.role not in ['admin', 'master'] and request.user.employee_profile != wfh_request.reporting_manager:
            return Response({"detail": "You do not have permission to approve this request."}, status=status.HTTP_403_FORBIDDEN)

        if wfh_request.status != 'pending':
            return Response({"detail": "Only pending requests can be approved."}, status=status.HTTP_400_BAD_REQUEST)
        if wfh_request.to_date and wfh_request.to_date < timezone.localdate():
            return Response({"detail": "The requested dates have already passed. Reject this request instead."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            wfh_request.status = 'approved'
            wfh_request.save()

            by, employee = getattr(request.user, 'employee_profile', None), wfh_request.employee
            if wfh_request.from_date and wfh_request.from_date > timezone.localdate():
                WorkLocationLog.objects.create(employee=employee, from_location=employee.work_location, to_location=employee.work_location, changed_by=by,
                                               reason=f"Approved for later (#{wfh_request.pk}): {wfh_request.reason}")
            else:
                wfh_request.move(wfh_request.place, 'Approved period started', by)

        return Response({"status": "approved", "work_location": employee.work_location})

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        wfh_request = self.get_object()
        rejection_reason = request.data.get('rejection_reason', 'No reason provided')

        # Permission check
        if request.user.role not in ['admin', 'master'] and request.user.employee_profile != wfh_request.reporting_manager:
            return Response({"detail": "You do not have permission to reject this request."}, status=status.HTTP_403_FORBIDDEN)

        if wfh_request.status != 'pending':
            return Response({"detail": "Only pending requests can be rejected."}, status=status.HTTP_400_BAD_REQUEST)

        wfh_request.status = 'rejected'
        wfh_request.rejection_reason = rejection_reason
        wfh_request.save()

        return Response({"status": "rejected"})

    def _locked(self):
        """Employees can change or withdraw only their own request, and only while it is waiting for a decision."""
        obj, user = self.get_object(), self.request.user
        if user.role in ('admin', 'master'):
            return None
        if obj.employee.user_id != user.pk:
            return Response({'detail': 'You can only change your own requests.'}, status=status.HTTP_403_FORBIDDEN)
        if obj.status.lower() != 'pending':
            return Response({'detail': 'This request has already been decided and can no longer be changed.'}, status=status.HTTP_400_BAD_REQUEST)
        return None

    def update(self, request, *args, **kwargs):
        return self._locked() or super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self._locked() or super().destroy(request, *args, **kwargs)


class WorkLocationLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = WorkLocationLogSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = CustomPagination
    filter_backends = [filters.SearchFilter, SortFilter]
    sort_map = {'employee': ('employee__first_name', 'employee__last_name'), 'employee_name': ('employee__first_name', 'employee__last_name'), 'date': ('date',)}
    search_fields = ['employee__user__first_name', 'employee__user__last_name', 'employee__employee_id', 'from_location', 'to_location', 'reason', 'changed_by__user__first_name', 'changed_by__user__last_name']

    def get_queryset(self):
        user = self.request.user
        qs = WorkLocationLog.objects.all().select_related('employee__user', 'changed_by__user').order_by('-date')
        if user.role != 'master' and user.company:
            qs = qs.filter(employee__company=user.company)
        return qs


# --------------------------- DEMO MODE ENDPOINTS ---------------------------------

class DemoStatusAPIView(APIView):
    """Check if demo mode is enabled on the backend."""
    permission_classes = [AllowAny]

    def get(self, request):
        settings = SystemSettings.get_settings()
        return Response({
            "demo_mode_enabled": settings.demo_mode_enabled,
            "demo_username": settings.demo_username if settings.demo_mode_enabled else None
        })


class DemoLoginAPIView(APIView):
    """Login with demo credentials - only works when demo mode is enabled."""
    permission_classes = [AllowAny]

    def post(self, request):
        settings = SystemSettings.get_settings()

        # Check if demo mode is enabled
        if not settings.demo_mode_enabled:
            return Response(
                {"detail": "Demo mode is currently disabled."},
                status=status.HTTP_403_FORBIDDEN
            )

        # Validate credentials
        username = request.data.get("username")
        password = request.data.get("password")

        if username != settings.demo_username or password != settings.demo_password:
            return Response(
                {"detail": "Invalid demo credentials."},
                status=status.HTTP_401_UNAUTHORIZED
            )

        # Generate JWT tokens for demo user
        # Create a mock user data structure for the response
        demo_user_data = {
            "id": 0,
            "username": settings.demo_username,
            "email": "demo@innovyx.com",
            "role": "employee",
            "first_name": "Alex",
            "last_name": "Demo"
        }

        # Generate tokens with demo-specific claims
        from rest_framework_simplejwt.tokens import RefreshToken
        refresh = RefreshToken()
        refresh.payload['user_id'] = 0
        refresh.payload['username'] = settings.demo_username
        refresh.payload['role'] = 'employee'
        refresh.payload['demo'] = True  # Flag to identify demo tokens

        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "username": settings.demo_username,
            "role": "employee",
            "first_name": "Alex",
            "last_name": "Demo",
            "email": "demo@innovyx.com",
            "demo_mode": True
        })


class SystemSettingsAPIView(APIView):
    """Demo sign-in settings. They apply to every company, so only the master can see or change them."""
    permission_classes = [IsAuthenticated, IsMaster]

    def get(self, request, pk=None):
        """Get current system settings."""
        settings = SystemSettings.get_settings()
        return Response({
            "id": settings.id,
            "demo_mode_enabled": settings.demo_mode_enabled,
            "demo_username": settings.demo_username,
            "demo_password_set": bool(settings.demo_password),
            "updated_at": settings.updated_at.isoformat() if settings.updated_at else None,
        })

    def post(self, request, pk=None):
        """Create or update system settings."""
        settings = SystemSettings.get_settings()

        # Update fields if provided
        if 'demo_mode_enabled' in request.data:
            settings.demo_mode_enabled = request.data['demo_mode_enabled']
        if 'demo_username' in request.data:
            settings.demo_username = request.data['demo_username']
        if request.data.get('demo_password'):
            settings.demo_password = request.data['demo_password']

        settings.save()

        return Response({
            "id": settings.id,
            "demo_mode_enabled": settings.demo_mode_enabled,
            "demo_username": settings.demo_username,
            "demo_password_set": bool(settings.demo_password),
            "updated_at": settings.updated_at.isoformat() if settings.updated_at else None,
        })

    def put(self, request, pk=None):
        """Update system settings (same as POST for convenience)."""
        return self.post(request, pk=pk)


