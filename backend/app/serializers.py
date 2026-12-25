from rest_framework import serializers
from django.db.models import Q, Max
from datetime import datetime, timedelta
from django.core.mail import send_mail
from django.conf import settings
from django.utils.crypto import get_random_string
import threading
from django.db import transaction
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ObjectDoesNotExist, ValidationError as DjangoValidationError
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken
from .models import *
from .utils import check_upload
from rest_framework import viewsets, permissions
import json
import os
import re

User = get_user_model()

class CustomPasswordChangeSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True)
    confirm_password = serializers.CharField(required=True)

    def validate(self, attrs):
        user = self.context['request'].user

        if not user.check_password(attrs['old_password']):
            raise serializers.ValidationError({"old_password": "Old password is incorrect."})

        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})

        if attrs['old_password'] == attrs['new_password']:
            raise serializers.ValidationError({"new_password": "New password cannot be the same as the old password."})

        return attrs

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save()
        return user

class UserRegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = UserRegister
        fields = ['id', 'username', 'email', 'password', 'role']

    def validate_role(self, value):
        if value not in ['master', 'admin', 'employee']:
            raise serializers.ValidationError("Role must be master, admin, or employee.")
        return value

    def validate_email(self, value):
        email = value.strip().lower()
        queryset = UserRegister.objects.filter(email__iexact=email)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return email

    def create(self, validated_data):
        user = UserRegister.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            role=validated_data['role'],
        )
        return user

class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True,required=False)
    company = serializers.PrimaryKeyRelatedField(
        queryset=Company.objects.all(),
        required=False,
        allow_null=True
    )
    company_name = serializers.SerializerMethodField(read_only=True)
    company_logo = serializers.SerializerMethodField(read_only=True)
    designation = serializers.SerializerMethodField(read_only=True)
    mobile = serializers.SerializerMethodField(read_only=True)
    address = serializers.SerializerMethodField(read_only=True)
    location = serializers.SerializerMethodField(read_only=True)
    employee_id = serializers.SerializerMethodField(read_only=True)
    department_name = serializers.SerializerMethodField(read_only=True)
    reporting_manager_name = serializers.SerializerMethodField(read_only=True)
    date_of_joining = serializers.SerializerMethodField(read_only=True)
    gender = serializers.SerializerMethodField(read_only=True)
    aadhar_no = serializers.SerializerMethodField(read_only=True)
    pan_no = serializers.SerializerMethodField(read_only=True)
    guardian_name = serializers.SerializerMethodField(read_only=True)
    guardian_mobile = serializers.SerializerMethodField(read_only=True)
    date_of_birth = serializers.SerializerMethodField(read_only=True)
    bank_name = serializers.SerializerMethodField(read_only=True)
    account_no = serializers.SerializerMethodField(read_only=True)
    ifsc_code = serializers.SerializerMethodField(read_only=True)
    payment_method = serializers.SerializerMethodField(read_only=True)
    photo = serializers.SerializerMethodField(read_only=True)
    aadhar_card = serializers.SerializerMethodField(read_only=True)
    pan_card = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = UserRegister
        fields = [
            'id', 'username', 'email', 'password', 'role', 'is_active', 
            'first_name', 'last_name', 'company', 'company_name', 'company_logo', 
            'designation', 'mobile', 'address', 'location', 'photo',
            'employee_id', 'department_name', 'reporting_manager_name', 
            'date_of_joining', 'gender', 'aadhar_no', 'pan_no', 
            'aadhar_card', 'pan_card',
            'guardian_name', 'guardian_mobile', 'date_of_birth', 
            'bank_name', 'account_no', 'ifsc_code', 'payment_method'
        ]
        read_only_fields = ['created_by'] 

    def get_company_name(self, obj):
        return obj.company.name if obj.company else None

    def get_company_logo(self, obj):
        logo = getattr(obj.company, 'logo', None) if obj.company else None
        if not logo:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(logo.url) if request else logo.url

    def get_designation(self, obj):
        try:
            return obj.employee_profile.designation.designation_name if obj.employee_profile and obj.employee_profile.designation else obj.role.capitalize()
        except:
            return obj.role.capitalize()

    def get_mobile(self, obj):
        return obj.employee_profile.mobile if obj.employee_profile else None

    def get_address(self, obj):
        return obj.employee_profile.permanent_address if obj.employee_profile else None

    def get_location(self, obj):
        return obj.employee_profile.temporary_address if obj.employee_profile else None

    def get_employee_id(self, obj):
        return obj.employee_profile.employee_id if obj.employee_profile else None

    def get_department_name(self, obj):
        return obj.employee_profile.department.department_name if obj.employee_profile and obj.employee_profile.department else None

    def get_reporting_manager_name(self, obj):
        if obj.employee_profile and obj.employee_profile.reporting_manager:
            rm = obj.employee_profile.reporting_manager
            return f"{rm.first_name or ''} {rm.last_name or ''}".strip() or rm.user.username
        return None

    def get_date_of_joining(self, obj):
        return obj.employee_profile.date_of_joining if obj.employee_profile else None

    def get_gender(self, obj):
        return obj.employee_profile.gender if obj.employee_profile else None

    def get_aadhar_no(self, obj):
        return obj.employee_profile.aadhar_no if obj.employee_profile else None

    def get_pan_no(self, obj):
        return obj.employee_profile.pan_no if obj.employee_profile else None

    def get_guardian_name(self, obj):
        return obj.employee_profile.guardian_name if obj.employee_profile else None

    def get_guardian_mobile(self, obj):
        return obj.employee_profile.guardian_mobile if obj.employee_profile else None

    def get_date_of_birth(self, obj):
        return obj.employee_profile.date_of_birth if obj.employee_profile else None

    def get_bank_name(self, obj):
        return obj.employee_profile.bank_name if obj.employee_profile else None

    def get_account_no(self, obj):
        return obj.employee_profile.account_no if obj.employee_profile else None

    def get_ifsc_code(self, obj):
        return obj.employee_profile.ifsc_code if obj.employee_profile else None

    def get_payment_method(self, obj):
        return obj.employee_profile.payment_method if obj.employee_profile else None

    def get_photo(self, obj):
        if obj.employee_profile and obj.employee_profile.photo:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.employee_profile.photo.url)
            return obj.employee_profile.photo.url
        return None

    def get_aadhar_card(self, obj):
        if obj.employee_profile and obj.employee_profile.aadhar_card:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.employee_profile.aadhar_card.url)
            return obj.employee_profile.aadhar_card.url
        return None

    def get_pan_card(self, obj):
        if obj.employee_profile and obj.employee_profile.pan_card:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.employee_profile.pan_card.url)
            return obj.employee_profile.pan_card.url
        return None

    def validate_role(self, value):
        if value not in ['master', 'admin', 'employee']:
            raise serializers.ValidationError("Role must be master, admin, or employee.")
        return value

    def validate_email(self, value):
        email = value.strip().lower()
        queryset = UserRegister.objects.filter(email__iexact=email)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return email

    def validate(self, data):
        role = data.get('role')
        company = data.get('company')
        
        # Company is optional for all roles
        # If company is provided, it should be valid
        if company and not Company.objects.filter(id=company.id).exists():
            raise serializers.ValidationError("Invalid company selected.")
        
        return data

    def create(self, validated_data):
        password = validated_data.get('password')
        if not password:
            raise serializers.ValidationError({"password": "A password is required for a new user."})
        if not validated_data.get('role'):
            raise serializers.ValidationError({"role": "A role is required."})
        user = UserRegister.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=password,
            role=validated_data['role'],
            company=validated_data.get('company'),
            first_name=validated_data.get('first_name', '') or '',
            last_name=validated_data.get('last_name', '') or '',
            is_active=validated_data.get('is_active', True),
        )
        if validated_data.get('created_by'):
            user.created_by = validated_data['created_by']
            user.save(update_fields=['created_by'])
        return user

    def update(self, instance, validated_data):
        # Never store a raw password: hash it like create does
        password = validated_data.pop('password', None)
        validated_data.pop('created_by', None)
        user = super().update(instance, validated_data)
        if password:
            user.set_password(password)
            user.save(update_fields=['password'])
        return user

class AdminRegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False)
    company_name = serializers.CharField(source='company.name', read_only=True, allow_null=True)

    class Meta:
        model = UserRegister
        fields = ['id', 'username', 'email', 'password', 'first_name', 'last_name', 'company_name', 'is_active']
        read_only_fields = ['is_active']

    def validate_email(self, value):
        email = value.strip().lower()
        queryset = UserRegister.objects.filter(email__iexact=email)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return email

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        user = super().update(instance, validated_data)
        if password:
            user.set_password(password)
            user.save(update_fields=['password'])
        return user

    def create(self, validated_data):
        if not validated_data.get('password'):
            raise serializers.ValidationError({"password": "A password is required for a new administrator."})
        validated_data['role'] = 'admin'
        user = UserRegister.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            role='admin'
        )
        user.first_name = validated_data.get('first_name', '')
        user.last_name = validated_data.get('last_name', '')
        user.save()
        return user

class MasterDashboardSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserRegister
        fields = ['username', 'email']

class CompanyWithAdminSerializer(serializers.ModelSerializer):
    admin = serializers.IntegerField(write_only=True, required=False)
    admin_username_input = serializers.CharField(write_only=True, required=False)
    admin_email_input = serializers.EmailField(write_only=True, required=False)
    admin_first_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    admin_last_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    admin_password = serializers.CharField(write_only=True, required=False)
    admin_id = serializers.SerializerMethodField(read_only=True)
    admin_username = serializers.SerializerMethodField(read_only=True)
    admin_email = serializers.SerializerMethodField(read_only=True)
    admin_first_name_value = serializers.SerializerMethodField(read_only=True)
    admin_last_name_value = serializers.SerializerMethodField(read_only=True)
    logo_url = serializers.SerializerMethodField()
    employee_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Company
        fields = [
            'id', 'name', 'address', 'location', 'email', 'phone_number', 'gmail_domains',
            'bank_name', 'account_no', 'ifsc_code', 'branch_name',
            'logo', 'logo_url', 'employee_count',
            'admin',
            'admin_username_input', 'admin_email_input', 'admin_first_name', 'admin_last_name', 'admin_password',
            'admin_id', 'admin_username', 'admin_email', 'admin_first_name_value', 'admin_last_name_value'
        ]
        extra_kwargs = {
            'admin': {'write_only': True}
        }

    def _admin(self, obj):
        # One query per company instead of five (the getters below all need it)
        if not hasattr(obj, '_admin_cache'):
            obj._admin_cache = UserRegister.objects.filter(company=obj, role='admin').order_by('id').first()
        return obj._admin_cache

    def get_admin_id(self, obj):
        admin_user = self._admin(obj)
        return admin_user.id if admin_user else None

    def get_admin_username(self, obj):
        admin_user = self._admin(obj)
        return admin_user.username if admin_user else None

    def get_admin_email(self, obj):
        admin_user = self._admin(obj)
        return admin_user.email if admin_user else None

    def get_admin_first_name_value(self, obj):
        admin_user = self._admin(obj)
        return admin_user.first_name if admin_user else ''

    def get_admin_last_name_value(self, obj):
        admin_user = self._admin(obj)
        return admin_user.last_name if admin_user else ''

    @staticmethod
    def _assignable_admin(admin_id, company=None):
        """Only an administrator account that is free (or already this company's) can be assigned.
        Never an employee, a master, or another company's admin."""
        admin_user = UserRegister.objects.filter(pk=admin_id, role='admin').first()
        if not admin_user:
            raise serializers.ValidationError({"admin": "Administrator not found."})
        if admin_user.company_id and (company is None or admin_user.company_id != company.pk):
            raise serializers.ValidationError({"admin": "This administrator already manages another company."})
        return admin_user

    def get_logo_url(self, obj):
        request = self.context.get('request')
        if request and obj.logo:
            return request.build_absolute_uri(obj.logo.url)
        elif obj.logo:
            return obj.logo.url  # fallback to relative path
        return None
    
    def update(self, instance, validated_data):
        admin_id = validated_data.pop('admin', None)
        admin_username_input = (validated_data.pop('admin_username_input', None) or '').strip()
        admin_email_input = (validated_data.pop('admin_email_input', None) or '').strip().lower()
        admin_first_name = validated_data.pop('admin_first_name', None)
        admin_last_name = validated_data.pop('admin_last_name', None)
        admin_password = validated_data.pop('admin_password', None)

        with transaction.atomic():
            return self._update(instance, validated_data, admin_id, admin_username_input, admin_email_input,
                                admin_first_name, admin_last_name, admin_password)

    def _update(self, instance, validated_data, admin_id, admin_username_input, admin_email_input,
                admin_first_name, admin_last_name, admin_password):
        # Update basic fields
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # Re-assign only when a different administrator was chosen
        current = UserRegister.objects.filter(company=instance, role='admin').order_by('id').first()
        if admin_id is not None and (not current or current.pk != admin_id):
            admin_user = self._assignable_admin(admin_id, instance)
            UserRegister.objects.filter(company=instance, role='admin').exclude(pk=admin_user.pk).update(company=None)
            admin_user.company = instance
            admin_user.save(update_fields=['company'])

        # Update existing admin details (if any fields provided)
        if admin_username_input or admin_email_input or admin_first_name is not None or admin_last_name is not None or admin_password:
            admin_user = UserRegister.objects.filter(company=instance, role='admin').first()
            if not admin_user:
                raise serializers.ValidationError({"detail": "No admin is assigned to this company."})

            if admin_username_input and UserRegister.objects.filter(username__iexact=admin_username_input).exclude(pk=admin_user.pk).exists():
                raise serializers.ValidationError({"admin_username_input": "A user with this username already exists."})
            if admin_email_input and UserRegister.objects.filter(email__iexact=admin_email_input).exclude(pk=admin_user.pk).exists():
                raise serializers.ValidationError({"admin_email_input": "A user with this email already exists."})

            if admin_username_input:
                admin_user.username = admin_username_input
            if admin_email_input:
                admin_user.email = admin_email_input
            if admin_first_name is not None:
                admin_user.first_name = admin_first_name
            if admin_last_name is not None:
                admin_user.last_name = admin_last_name
            if admin_password:
                admin_user.set_password(admin_password)

            admin_user.role = 'admin'
            admin_user.company = instance
            admin_user.save()
        
        return instance


    def create(self, validated_data):
        admin_id = validated_data.pop('admin', None)
        admin_username_input = (validated_data.pop('admin_username_input', None) or '').strip()
        admin_email_input = (validated_data.pop('admin_email_input', None) or '').strip().lower()
        admin_first_name = validated_data.pop('admin_first_name', '') or ''
        admin_last_name = validated_data.pop('admin_last_name', '') or ''
        admin_password = validated_data.pop('admin_password', None)

        # Check everything before anything is written, so a bad admin never leaves a company without one behind
        if admin_id is not None:
            self._assignable_admin(admin_id)
        else:
            if not admin_username_input or not admin_email_input or not admin_password:
                raise serializers.ValidationError(
                    {"detail": "Admin details are required (admin_username_input, admin_email_input, admin_password) when admin is not provided."}
                )
            if UserRegister.objects.filter(username__iexact=admin_username_input).exists():
                raise serializers.ValidationError({"admin_username_input": "A user with this username already exists."})
            if UserRegister.objects.filter(email__iexact=admin_email_input).exists():
                raise serializers.ValidationError({"admin_email_input": "A user with this email already exists."})

        with transaction.atomic():
            company = Company.objects.create(**validated_data)
            return self._create_admin(company, admin_id, admin_username_input, admin_email_input,
                                      admin_first_name, admin_last_name, admin_password)

    def _create_admin(self, company, admin_id, admin_username_input, admin_email_input,
                      admin_first_name, admin_last_name, admin_password):
        if admin_id is not None:
            admin_user = self._assignable_admin(admin_id)
            admin_user.company = company
            admin_user.save(update_fields=['company'])
            
            # Send welcome email to the admin user 
            subject = f"Welcome to {company.name}!"
            message = (
                f"Hi {admin_user.username},\n\n"
                f"You have been registered as an Admin for {company.name}.\n\n"
                f"Your username: {admin_user.username}\n"
                f"Your email: {admin_user.email}\n\n"
                f"Please login and get started!\n\n"
                f"Regards,\n"
                f"{company.name} Team"
            )
            # Send welcome email in the background to avoid blocking the response
            email_thread = threading.Thread(
                target=send_mail,
                args=(subject, message, None, [admin_user.email]),
                kwargs={'fail_silently': False}
            )
            transaction.on_commit(email_thread.start)
        else:
            admin_user = UserRegister.objects.create_user(
                username=admin_username_input,
                email=admin_email_input,
                password=admin_password,
                role='admin',
                company=company,
                first_name=admin_first_name,
                last_name=admin_last_name,
                is_active=True,
            )

        return company
    
class PasswordChangeSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True)
    confirm_password = serializers.CharField(required=True)

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("Old password is not correct.")
        return value

    def validate(self, data):
        if data['new_password'] != data['confirm_password']:
            raise serializers.ValidationError("New password and confirm password do not match.")
        validate_password(data['new_password'], user=self.context['request'].user)
        return data  
    
class CompanySerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    class Meta:
        model = Company
        fields = [
            'id',
            'name',
            'address',
            'location',
            'email',
            'phone_number',
            'gmail_domains',
            'logo',
            'logo_url',
            'bank_name',
            'account_no',
            'ifsc_code',
            'branch_name',
            'theme_preset',
            'theme_primary',
            'theme_mid',
            'theme_accent',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'name','email','created_at', 'updated_at'] 

    def get_logo_url(self, obj):
            request = self.context.get('request')
            if obj.logo and request:
                return request.build_absolute_uri(obj.logo.url)
            elif obj.logo:
                return obj.logo.url
            return None


class CompanyBrandingSerializer(serializers.ModelSerializer):
    """Company identity + brand theme. Readable by everyone in the company; writable by the company admin only (see view)."""
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = ['id', 'name', 'logo_url', 'theme_preset', 'theme_primary', 'theme_mid', 'theme_accent']

    def get_logo_url(self, obj):
        if not obj.logo:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(obj.logo.url) if request else obj.logo.url


def _company_of(serializer):
    """Company the record belongs to: its own when editing, the signed-in user's when adding."""
    if serializer.instance is not None and getattr(serializer.instance, 'company', None):
        return serializer.instance.company
    return getattr(getattr(serializer.context.get('request'), 'user', None), 'company', None)


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ['id', 'department_name', 'creation_date']

    def validate_department_name(self, value):
        value = value.strip()
        company = _company_of(self)
        qs = Department.objects.filter(company=company, department_name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if company and qs.exists():
            raise serializers.ValidationError('A department with this name already exists.')
        return value


class LevelSerializer(serializers.ModelSerializer):
    class Meta:
        model = Level
        fields = ['id', 'level_name', 'description', 'company']
        read_only_fields = ['company']

    def validate_level_name(self, value):
        value = value.strip()
        company = _company_of(self)
        qs = Level.objects.filter(company=company, level_name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if company and qs.exists():
            raise serializers.ValidationError('A level with this name already exists.')
        return value

class DesignationSerializer(serializers.ModelSerializer):
    department_name = serializers.SerializerMethodField(read_only=True)
    level_name = serializers.SerializerMethodField(read_only=True)

    basic_pay = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Designation
        fields = ['id', 'designation_name', 'department', 'department_name', 'level', 'level_name', 'basic_pay']

    def get_basic_pay(self, obj):
        salary_config = getattr(obj, 'salary_config', None)
        return salary_config.basic_pay if salary_config else 0.00

    def get_department_name(self, obj):
        return obj.department.department_name if obj.department else None

    def get_level_name(self, obj):
        return obj.level.level_name if obj.level else None

    def validate(self, attrs):
        inst = self.instance
        designation_name = attrs.get('designation_name', getattr(inst, 'designation_name', '') or '').strip()
        department = attrs.get('department', getattr(inst, 'department', None))
        level = attrs.get('level', getattr(inst, 'level', None))
        company = _company_of(self)
        if company:
            for field, obj in (('department', department), ('level', level)):
                if obj and obj.company_id != company.id:
                    raise serializers.ValidationError({field: f'Choose a {field} from your own company.'})

        # Case-insensitive check for existing designation
        qs = Designation.objects.filter(
            department=department,
            level=level,
            designation_name__iexact=designation_name
        )
        # Exclude self in update
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({
                'designation_name': 'A designation with this name, department, and level already exists.'
            })
        return attrs

class DesignationSalarySerializer(serializers.ModelSerializer):
    designation_name = serializers.CharField(source='designation.designation_name', read_only=True)
    department_name = serializers.CharField(source='designation.department.department_name', read_only=True)

    class Meta:
        model = DesignationSalary
        fields = ['id', 'company', 'designation', 'designation_name', 'department_name', 'basic_pay', 'created_at', 'updated_at']
        read_only_fields = ['company']
        


class ShiftPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftPolicy
        fields = '__all__'
        read_only_fields = ['effective_from', 'pending_effective_from', 'pending_data']

    def validate(self, attrs):
        import datetime as _dt
        inst = self.instance
        get = lambda k: attrs.get(k, getattr(inst, k, None))
        checkin, checkout = get('checkin'), get('checkout')
        grace, half, full = get('grace_period'), get('half_day'), get('full_day')
        errs = {}

        # Defaults: full day = check-in to check-out, half day = half of the full day
        if checkin and checkout and checkin != checkout:
            _w = _dt.datetime.combine(_dt.date.min, checkout) - _dt.datetime.combine(_dt.date.min, checkin)
            if _w <= _dt.timedelta(0):
                _w += _dt.timedelta(days=1)
            if full is None:
                full = attrs['full_day'] = _w
            if half is None:
                half = attrs['half_day'] = full / 2

        window = None
        if checkin and checkout:
            if checkin == checkout:
                errs['checkout'] = 'Check-out must be different from check-in.'
            else:
                window = _dt.datetime.combine(_dt.date.min, checkout) - _dt.datetime.combine(_dt.date.min, checkin)
                if window <= _dt.timedelta(0):
                    window += _dt.timedelta(days=1)  # overnight shift
                if window < _dt.timedelta(hours=1):
                    errs['checkout'] = 'Shift must be at least 1 hour long.'
                elif window > _dt.timedelta(hours=16):
                    errs['checkout'] = 'Shift cannot exceed 16 hours.'

        if full is not None:
            if full <= _dt.timedelta(0):
                errs['full_day'] = 'Full day hours must be greater than zero.'
            elif window and full > window:
                errs['full_day'] = 'Full day hours cannot be more than the shift duration (check-in to check-out).'
        if half is not None:
            if half <= _dt.timedelta(0):
                errs['half_day'] = 'Half day hours must be greater than zero.'
            elif full is not None and half >= full:
                errs['half_day'] = 'Half day hours must be less than the full day hours.'
            elif full is None and window and half >= window:
                errs['half_day'] = 'Half day hours must be less than the shift duration.'
        if grace is not None:
            if grace < _dt.timedelta(0) or grace > _dt.timedelta(hours=2):
                errs['grace_period'] = 'Grace period must be between 0 and 2 hours.'
            elif window and grace >= window:
                errs['grace_period'] = 'Grace period must be shorter than the shift.'

        name = (attrs.get('shift_type') or '').strip()
        request = self.context.get('request')
        company = getattr(getattr(request, 'user', None), 'company', None)
        if name and company and (inst is None or inst.shift_type.strip().lower() != name.lower()):
            if ShiftPolicy.objects.filter(company=company, shift_type__iexact=name).exists():
                errs['shift_type'] = 'A shift with this name already exists.'

        if errs:
            raise serializers.ValidationError(errs)
        return attrs


       
class EmployeeSerializer(serializers.ModelSerializer):
    company = serializers.PrimaryKeyRelatedField(queryset=Company.objects.all(), required=False, allow_null=True)
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all(), required=False, allow_null=True)
    designation = serializers.PrimaryKeyRelatedField(queryset=Designation.objects.all(), required=False, allow_null=True)
    level = serializers.PrimaryKeyRelatedField(queryset=Level.objects.all(), required=False, allow_null=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    reporting_level = serializers.PrimaryKeyRelatedField(
        queryset=Level.objects.all(), write_only=True, required=False, allow_null=True
    )
    reporting_manager = serializers.PrimaryKeyRelatedField(
        queryset=Employee.objects.all(), required=False, allow_null=True
    )
    reporting_manager_name = serializers.SerializerMethodField()
    reporting_level_name = serializers.SerializerMethodField()
    asset_details = serializers.PrimaryKeyRelatedField(
        queryset=SupplyItem.objects.all(), many=True, required=False, allow_null=True
    )

    department_name = serializers.SerializerMethodField()
    designation_name = serializers.SerializerMethodField()
    asset_names = serializers.SerializerMethodField()
    source_choices = serializers.SerializerMethodField()
    shift_assigned = ShiftPolicySerializer(read_only=True)
    # Writable counterpart of shift_assigned (the nested field above is read-only)
    shift_assigned_id = serializers.PrimaryKeyRelatedField(
        source='shift_assigned', queryset=ShiftPolicy.objects.all(), write_only=True, required=False, allow_null=True)
    company_name = serializers.SerializerMethodField()
    active_loan_emi = serializers.SerializerMethodField()
    active_loans_breakdown = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = [
            'id', 'employee_id', 'first_name', 'middle_name', 'last_name', 'full_name', 'gender',
            'email', 'date_of_birth', 'mobile', 'temporary_address', 'permanent_address', 'photo',
            'aadhar_no', 'aadhar_card', 'pan_no', 'pan_card', 'guardian_name', 'guardian_mobile',
            'category', 'company', 'company_name', 'department', 'department_name', 'designation', 'designation_name',
            'level', 'reporting_manager', 'reporting_level', 'reporting_level_name', 'reporting_manager_name',
            'payment_method', 'account_no', 'ifsc_code', 'bank_name', 'source_of_employment',
            'who_referred', 'date_of_joining', 'previous_employer', 'date_of_releaving',
            'previous_designation_name', 'previous_salary', 'basic_salary', 'ctc', 'gross_salary',
            'epf_status', 'uan', 'asset_details', 'asset_names', 'esic_status', 'esic_no',
            'source_choices', 'shift_assigned', 'shift_assigned_id', 'password', 'active_loan_emi', 'active_loans_breakdown',
            'work_location', 'is_active'
        ]

    def get_department_name(self, obj):
        return obj.department.department_name if obj.department else None

    def get_company_name(self, obj):
        return obj.company.name if obj.company else None

    def get_designation_name(self, obj):
        return obj.designation.designation_name if obj.designation else None

    def get_asset_names(self, obj):
        if not obj.id:
            return []
        return [item.item_name for item in obj.supply_items.all()]

    def get_source_choices(self, obj):
        return [{'value': key, 'label': label} for key, label in Employee.SOURCE_CHOICES]

    def get_reporting_manager_name(self, obj):
        """Return full name of reporting manager."""
        if obj.reporting_manager:
            return f"{obj.reporting_manager.first_name} {obj.reporting_manager.last_name}".strip()
        return None
    
    def get_reporting_level_name(self, obj):
        return obj.reporting_level.level_name if obj.reporting_level else None

    def to_internal_value(self, data):
        # A PATCH from a form can only send "" to clear a value; nullable dates, numbers and names need None
        if self.partial and hasattr(data, 'getlist'):
            blanks = {name for name, field in self.fields.items()
                      if name in data and data.get(name) == '' and not field.read_only
                      and field.allow_null and not getattr(field, 'allow_blank', False)
                      and not isinstance(field, serializers.ManyRelatedField)}
            if blanks:
                data = {name: (data.getlist(name) if isinstance(self.fields.get(name), serializers.ManyRelatedField)
                               else None if name in blanks else data.get(name)) for name in data}
        return super().to_internal_value(data)

    def to_representation(self, instance):
        rep = super().to_representation(instance)
        rep['reporting_level'] = instance.reporting_level_id  # write-only above, but edit forms must show it
        return rep

    def get_active_loan_emi(self, obj):
        if not obj.user:
            return 0
        # Sum all currently active loans (APPROVED status)
        from django.db.models import Sum
        total_emi = LoanApplication.objects.filter(
            employee=obj.user, 
            status='APPROVED'
        ).aggregate(total=Sum('emi_amount'))['total'] or 0
        return float(total_emi)

    def get_active_loans_breakdown(self, obj):
        if not obj.user:
            return []
        loans = LoanApplication.objects.filter(employee=obj.user, status='APPROVED').select_related('category')
        return [
            {
                'id': loan.id,
                'category': loan.category.name,
                'emi': float(loan.emi_amount),
                'requested_amount': float(loan.requested_amount),
                'repayment_months': loan.repayment_months,
                'date': loan.created_at.strftime('%Y-%m-%d')
            }
            for loan in loans
        ]

    def validate(self, data):
        email = data.get('email')
        source = data.get('source_of_employment')
        ref = data.get('who_referred')
        reporting_level = data.get('reporting_level')
        reporting_manager = data.get('reporting_manager')

        request = self.context.get('request')
        if not request:
            raise serializers.ValidationError("Request context is required.")

        company_id = self.initial_data.get('company')
        if request.user.role == 'master' and company_id:
            company = Company.objects.filter(id=company_id).first()
            if not company:
                raise serializers.ValidationError({"company": "Invalid company provided."})
        elif request.user.role == 'master':
            # Master editing without sending a company: keep the employee's own company
            company = getattr(self.instance, 'company', None)
        else:
            company = request.user.company
        if company is None:
            raise serializers.ValidationError({"company": "Select the company this employee belongs to."})

        # Every linked record must come from the same company
        for field, label in (('department', 'department'), ('designation', 'designation'), ('level', 'level'),
                             ('shift_assigned', 'shift')):
            value = data.get(field)
            owner = getattr(value, 'company_id', None) if value is not None else None
            if owner is not None and owner != company.id:
                raise serializers.ValidationError({field if field != 'shift_assigned' else 'shift_assigned_id':
                                                   f"The selected {label} belongs to a different company."})
        
        if email:
            email = email.strip().lower()
            data['email'] = email
            existing_users = UserRegister.objects.filter(email__iexact=email)
            if self.instance and getattr(self.instance, 'user_id', None):
                existing_users = existing_users.exclude(pk=self.instance.user_id)
            if existing_users.exists():
                raise serializers.ValidationError({"email": "A user with this email already exists."})

        if self.instance is None:  # Means create, not update
            if not email:
                raise serializers.ValidationError({"email": "Email is required for employee creation."})


        if source != 'internalreference' and ref:
            raise serializers.ValidationError(
                "who_referred should only be set if source_of_employment is 'internalreference'"
            )

        if reporting_level and reporting_level.company_id != company.id:
            raise serializers.ValidationError("Selected reporting level is not part of your company.")

        if reporting_manager:
            if reporting_manager.company_id != company.id:
                raise serializers.ValidationError("Selected reporting manager is not from your company.")

            if reporting_level and reporting_manager.level_id != reporting_level.id:
                raise serializers.ValidationError("Reporting manager is not assigned to the selected reporting level.")
            
            if self.instance and reporting_manager.id == self.instance.id:
                raise serializers.ValidationError("An employee cannot be their own reporting manager.")

        # Non-master users can only create/update employees in their own company.
        if request.user.role != 'master':
            data['company'] = company

        return data

    def create(self, validated_data):
        reporting_level = validated_data.pop('reporting_level', None)
        assets = validated_data.pop('asset_details', [])
        raw_password = validated_data.pop('password', '').strip()
        request = self.context['request']
        admin_user = request.user
        
        company_id = self.initial_data.get('company')
        if admin_user.role == 'master' and company_id:
            assigned_company = Company.objects.get(id=company_id)
        else:
            assigned_company = admin_user.company

        employee_id = self.generate_employee_id()
        username = self.generate_username(validated_data)
        password = raw_password or get_random_string(8)

        # Ensure email exists in validated_data
        email = validated_data.get('email')
        if not email:
            raise serializers.ValidationError({"email": "Email is required for employee creation."})

        # Check if email already exists in UserRegister (handles unique constraint)
        if UserRegister.objects.filter(email=email).exists():
            raise serializers.ValidationError({"email": "A user with this email already exists."})

        # Check if username already exists (handles race conditions)
        if UserRegister.objects.filter(username=username).exists():
            # Regenerate username if it exists
            username = self.generate_username(validated_data)

        try:
            user = UserRegister.objects.create_user(
                username=username,
                email=email,
                password=password,
                role='employee',
                company=assigned_company
            )
        except Exception as e:
            # Handle any database constraint violations
            if 'unique' in str(e).lower() or 'duplicate' in str(e).lower():
                if 'email' in str(e).lower():
                    raise serializers.ValidationError({"email": "A user with this email already exists."})
                elif 'username' in str(e).lower():
                    # Regenerate username and try again
                    username = self.generate_username(validated_data)
                    user = UserRegister.objects.create_user(
                        username=username,
                        email=email,
                        password=password,
                        role='employee',
                        company=assigned_company
                    )
                else:
                    raise serializers.ValidationError({"error": f"Database constraint violation: {str(e)}"})
            else:
                raise

        validated_data['company'] = assigned_company
        validated_data['user'] = user
        validated_data['employee_id'] = employee_id

        designation = validated_data.get('designation')
        if designation and designation.level:
            validated_data['level'] = designation.level

        # Check if employee_id already exists before creating (handles race conditions)
        if Employee.objects.filter(employee_id=employee_id).exists():
            # Regenerate employee_id if it exists
            employee_id = self.generate_employee_id()
            validated_data['employee_id'] = employee_id

        try:
            employee = Employee.objects.create(**validated_data)
        except Exception as e:
            # Handle any database constraint violations
            if 'unique' in str(e).lower() or 'duplicate' in str(e).lower():
                if 'employee_id' in str(e).lower():
                    # Regenerate employee_id and try again
                    employee_id = self.generate_employee_id()
                    validated_data['employee_id'] = employee_id
                    employee = Employee.objects.create(**validated_data)
                else:
                    raise serializers.ValidationError({"error": f"Database constraint violation: {str(e)}"})
            else:
                raise

        for item in assets:
            pk = item if isinstance(item, int) else getattr(item, 'pk', item)
            supply = SupplyItem.objects.get(pk=pk)
            if supply.company_id != assigned_company.id:
                raise serializers.ValidationError('Supply item does not belong to your company.')
            if supply.available_quantity <= 0:
                raise serializers.ValidationError(f"Supply item '{supply.item_name}' is out of stock.")
            supply.available_quantity -= 1
            supply.save(update_fields=['available_quantity', 'updated_at'])
            EmployeeSupplyAssignment.objects.create(employee=employee, supply_item=supply)

        self.send_welcome_email(user, password)

        return employee

    def update(self, instance, validated_data):
        request = self.context.get('request')
        if not request:
            raise serializers.ValidationError("Request context is required.")

        # Admins cannot move employees across companies.
        if request.user.role != 'master':
            validated_data['company'] = request.user.company

        employee = super().update(instance, validated_data)

        # Linked auth user must always remain an employee and match employee company.
        if employee.user:
            employee.user.role = 'employee'
            employee.user.company = employee.company
            employee.user.save(update_fields=['role', 'company'])

        return employee



    def generate_employee_id(self):
        """Generate a unique employee ID in format EMP-XXXX (always 4-digit zero-padded).
        Always continues from the highest existing employee ID to ensure sequential continuation.
        """
        # Always get the highest existing employee ID number to ensure continuation
        max_id = self._get_highest_employee_id_number()
        
        # Start from max_id + 1 to ensure continuation (no gaps)
        current_id = max_id + 1
        
        # Ensure we don't exceed 9999 (4-digit limit)
        if current_id > 9999:
            raise serializers.ValidationError(
                {"employee_id": "Maximum employee ID limit reached (EMP-9999). Please contact administrator."}
            )
        
        # Try to find an available ID (handles race conditions)
        max_attempts = 1000
        attempt = 0
        
        while attempt < max_attempts:
            # Generate new ID in format EMP-XXXX (always 4-digit zero-padded)
            new_id = f'EMP-{current_id:04d}'
            
            # Check if this ID already exists (handles race conditions)
            if not Employee.objects.filter(employee_id=new_id).exists():
                return new_id
            
            # If ID exists (race condition), increment and try next sequential number
            current_id += 1
            attempt += 1
            
            # Check limit again
            if current_id > 9999:
                raise serializers.ValidationError(
                    {"employee_id": "Maximum employee ID limit reached (EMP-9999). Please contact administrator."}
                )
        
        # If we've exhausted all attempts, do a final search for next available
        # This ensures we always continue sequentially
        for candidate_id in range(max_id + 1, 10000):
            new_id = f'EMP-{candidate_id:04d}'
            if not Employee.objects.filter(employee_id=new_id).exists():
                return new_id
        
        # Last resort: should never reach here
        raise serializers.ValidationError(
            {"employee_id": "Unable to generate employee ID. Please contact administrator."}
        )
    
    def _get_highest_employee_id_number(self):
        """Get the highest numeric employee ID from existing employees.
        This ensures we always continue from the highest existing ID.
        """
        try:
            # Get all employees with valid EMP-XXXX format IDs
            employees = Employee.objects.filter(
                employee_id__isnull=False
            ).exclude(employee_id='').filter(
                employee_id__startswith='EMP-'
            )
            
            max_id = 0
            for emp in employees:
                try:
                    # Extract numeric part (format: EMP-XXXX)
                    numeric_part = emp.employee_id.split('-')[-1]
                    # Ensure it's exactly 4 digits
                    if len(numeric_part) == 4 and numeric_part.isdigit():
                        emp_id_num = int(numeric_part)
                        if emp_id_num > max_id:
                            max_id = emp_id_num
                except (ValueError, IndexError):
                    continue
            
            return max_id
        except Exception:
            return 0

    def generate_username(self, validated_data):
        first_name = validated_data.get('first_name', '').strip().lower()
        middle_name = validated_data.get('middle_name', '').strip().lower()
        last_name = validated_data.get('last_name', '').strip().lower()
        
        # Build base username
        name_parts = [first_name]
        if middle_name:
            name_parts.append(middle_name)
        if last_name:
            name_parts.append(last_name)
        
        base_username = '.'.join(name_parts)
        
        # Clean the username (remove special characters, replace spaces with dots)
        import re
        base_username = re.sub(r'[^a-z0-9.]', '', base_username)
        base_username = re.sub(r'\.+', '.', base_username).strip('.')
        
        # If base_username is empty, fallback to random
        if not base_username:
            return f'emp_{get_random_string(6)}'
        
        # Check for uniqueness and add counter if needed
        username = base_username
        counter = 1
        while UserRegister.objects.filter(username=username).exists():
            username = f"{base_username}{counter}"
            counter += 1
        
        return username

    def send_welcome_email(self, user, password):
        subject = 'Welcome to the Company!'
        message = (
            f'Hello {user.first_name} {user.last_name},\n\n'
            f'Your employee account has been created.\n\n'
            f'Username: {user.username}\n'
            f'Password: {password}\n\n'
            f'Please log in and change your password after first login.\n\n'
            f'Thank you!'
        )
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [user.email])
    
    
class SupplyItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplyItem
        fields = '__all__'
        read_only_fields = ('company', 'created_at', 'updated_at')

    def validate(self, attrs):
        inst = self.instance
        total = attrs.get('total_stock', inst.total_stock if inst else None)
        avail = attrs.get('available_quantity', inst.available_quantity if inst else None)
        if total is None:
            total = 0
        if avail is None:
            avail = 0
        if avail > total:
            raise serializers.ValidationError({'available_quantity': 'Cannot exceed total stock.'})
        return attrs

    def create(self, validated_data):
        request = self.context['request']
        validated_data['company'] = request.user.company
        return super().create(validated_data)


class FixedAssetSerializer(serializers.ModelSerializer):
    assigned_to_name = serializers.SerializerMethodField(read_only=True)
    variable_catalog_code = serializers.SerializerMethodField(read_only=True)
    variable_catalog_name = serializers.SerializerMethodField(read_only=True)
    assignee_emp_id = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = FixedAsset
        fields = '__all__'
        read_only_fields = ('company', 'created_at', 'updated_at')

    def get_assigned_to_name(self, obj):
        if not obj.assigned_to_id:
            return None
        e = obj.assigned_to
        return f"{(e.first_name or '').strip()} {(e.last_name or '').strip()}".strip() or str(e.employee_id)

    def get_variable_catalog_code(self, obj):
        return obj.variable_supply_item.item_code if obj.variable_supply_item_id else None

    def get_variable_catalog_name(self, obj):
        return obj.variable_supply_item.item_name if obj.variable_supply_item_id else None

    def get_assignee_emp_id(self, obj):
        return obj.assigned_to.employee_id if obj.assigned_to else None

    def create(self, validated_data):
        request = self.context['request']
        validated_data['company'] = request.user.company
        return super().create(validated_data)

    def validate(self, attrs):
        request = self.context['request']
        company = getattr(request.user, 'company', None)
        inst = self.instance
        if 'variable_supply_item' in attrs:
            vs = attrs.get('variable_supply_item')
        else:
            vs = inst.variable_supply_item if inst else None
        if vs is not None and company and vs.company_id != company.id:
            raise serializers.ValidationError({'variable_supply_item': 'Supply item must belong to your company.'})
        assigned = attrs.get('assigned_to', inst.assigned_to if inst else None)
        status = attrs.get('status', inst.status if inst else None)
        if status == 'in_use' and not assigned:
            raise serializers.ValidationError({'assigned_to': 'Required when status is In-Use.'})
        return attrs


class AssetRequestSerializer(serializers.ModelSerializer):
    requested_by = serializers.PrimaryKeyRelatedField(
        queryset=Employee.objects.all(), 
        required=False, 
        allow_null=True
    )
    requested_by_name = serializers.SerializerMethodField(read_only=True)
    image_url = serializers.SerializerMethodField(read_only=True)
    item_name = serializers.SerializerMethodField(read_only=True)
    item_image = serializers.SerializerMethodField(read_only=True)
    item_price = serializers.SerializerMethodField(read_only=True)
    requester_emp_id = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = AssetRequest
        fields = '__all__'
        read_only_fields = ('company', 'created_at', 'updated_at')

    def get_fields(self):
        fields = super().get_fields()
        if getattr(getattr(self.context.get('request'), 'user', None), 'role', '') not in ('admin', 'master'):
            for name in ('approval_status', 'admin_action_type', 'employee_payment_amount', 'requested_by'):  # HR decides these
                fields[name].read_only = True
        return fields

    def validate(self, attrs):
        user = self.context['request'].user
        item, asset = attrs.get('related_supply_item'), attrs.get('related_fixed_asset')
        for name in ('related_supply_item', 'related_fixed_asset', 'requested_by'):
            if attrs.get(name) and attrs[name].company_id != user.company_id:
                raise serializers.ValidationError({name: 'Choose one from the list.'})
        if user.role == 'employee' and asset and asset.assigned_to_id != getattr(user.employee_profile, 'id', None):
            raise serializers.ValidationError({'related_fixed_asset': 'Choose an asset that is assigned to you.'})
        if attrs.get('requested_quantity') == 0:
            raise serializers.ValidationError({'requested_quantity': 'Order at least 1.'})
        if not self.instance and not item and not asset and not (attrs.get('remarks') or '').strip():
            raise serializers.ValidationError({'remarks': 'Describe what you need.'})
        return attrs

    def get_item_price(self, obj):
        if obj.related_supply_item:
            return float(obj.related_supply_item.unit_price or 0)
        return 0.0

    def get_requested_by_name(self, obj):
        e = obj.requested_by
        return f"{(e.first_name or '').strip()} {(e.last_name or '').strip()}".strip() or str(e.employee_id)

    def get_requester_emp_id(self, obj):
        return obj.requested_by.employee_id if obj.requested_by else None

    def get_image_url(self, obj):
        request = self.context.get('request')
        if obj.image and request:
            return request.build_absolute_uri(obj.image.url)
        return None

    def get_item_name(self, obj):
        if obj.related_fixed_asset:
            return f"{obj.related_fixed_asset.asset_tag} ({obj.related_fixed_asset.model_brand})"
        if obj.related_supply_item:
            return obj.related_supply_item.item_name
        return "General Request"

    def get_item_image(self, obj):
        request = self.context.get('request')
        img = None
        if obj.related_supply_item and obj.related_supply_item.image:
            img = obj.related_supply_item.image
        if img and request:
            return request.build_absolute_uri(img.url)
        return None

    def create(self, validated_data):
        request = self.context['request']
        validated_data['company'] = request.user.company
        return super().create(validated_data)


class AssetSupportingDocumentSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField(read_only=True)
    uploaded_by_username = serializers.CharField(source='uploaded_by.username', read_only=True)

    class Meta:
        model = AssetSupportingDocument
        fields = '__all__'
        read_only_fields = ('company', 'uploaded_at', 'uploaded_by')

    def get_file_url(self, obj):
        request = self.context.get('request')
        if obj.file and request:
            return request.build_absolute_uri(obj.file.url)
        return None

    def validate(self, attrs):
        fa = attrs.get('fixed_asset_id') or attrs.get('fixed_asset')
        si = attrs.get('supply_item_id') or attrs.get('supply_item')
        ar = attrs.get('asset_request_id') or attrs.get('asset_request')
        if self.instance:
            fa = fa or self.instance.fixed_asset_id
            si = si or self.instance.supply_item_id
            ar = ar or self.instance.asset_request_id
        ids = sum(1 for x in (fa, si, ar) if x)
        if ids != 1:
            raise serializers.ValidationError('Link exactly one of fixed_asset, supply_item, or asset_request.')
        return attrs

    def create(self, validated_data):
        # company / uploaded_by set in view perform_create
        return super().create(validated_data)


class RecruitmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Recruitment
        fields = '__all__'
        read_only_fields = ['id', 'reference_id', 'company']
        
        
class LeaveSerializer(serializers.ModelSerializer):
    departments = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all(), many=True, required=False)
    department_names = serializers.SerializerMethodField()

    class Meta:
        model = Leave
        fields = [
            'id', 'leave_name', 'count', 'is_paid', 'departments', 'department_names',
            'accrual', 'carry_forward_month', 'carry_forward_year', 'carry_forward_max', 'effective_from',
        ]
        read_only_fields = ['effective_from']

    def get_department_names(self, obj):
        return [d.department_name for d in obj.departments.all()]

    def validate(self, attrs):
        request = self.context.get('request')
        company = getattr(getattr(request, 'user', None), 'company', None)
        name = (attrs.get('leave_name') or getattr(self.instance, 'leave_name', '') or '').strip().lower()
        depts = attrs.get('departments')
        if depts is None:
            depts = list(self.instance.departments.all()) if self.instance else []
        dept_ids = {d.id for d in depts}
        if company and name:
            clash = Leave.objects.filter(company=company, leave_name__iexact=name)
            if self.instance:
                clash = clash.exclude(pk=self.instance.pk)
            for other in clash:
                other_ids = {d.id for d in other.departments.all()}
                if not dept_ids or not other_ids or dept_ids & other_ids:
                    raise serializers.ValidationError('A leave type with this name already applies to one of the selected departments.')
        if attrs.get('accrual', getattr(self.instance, 'accrual', 'yearly')) == 'yearly':
            attrs['carry_forward_month'] = False
        return attrs

class FlexibleJSONField(serializers.JSONField):
    def to_internal_value(self, data):
        if isinstance(data, str):
            if not data.strip():
                return []
            try:
                return json.loads(data)
            except (ValueError, TypeError):
                self.fail('invalid')
        return super().to_internal_value(data)

def guess_learning_corner_media_type(filename: str) -> str:
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    if ext in ("jpg", "jpeg", "png", "gif", "webp", "bmp", "svg"):
        return LearningCornerMedia.MEDIA_IMAGE
    if ext in ("mp4", "webm", "mov", "avi", "mkv", "ogv", "m4v", "wmv"):
        return LearningCornerMedia.MEDIA_VIDEO
    return LearningCornerMedia.MEDIA_DOCUMENT


class LearningCornerSerializer(serializers.ModelSerializer):
    links = FlexibleJSONField(required=False, allow_null=True)
    image_url = serializers.SerializerMethodField()
    video_url = serializers.SerializerMethodField()
    document_url = serializers.SerializerMethodField()
    media = serializers.SerializerMethodField()

    class Meta:
        model = LearningCorner
        fields = [
            'id', 'title', 'description',
            'image', 'video', 'document', 'links',
            'image_url', 'video_url', 'document_url',
            'media',
        ]
        read_only_fields = ['id', 'image_url', 'video_url', 'document_url', 'media']
        extra_kwargs = {
            'image': {'required': False, 'allow_null': True},
            'video': {'required': False, 'allow_null': True},
            'document': {'required': False, 'allow_null': True},
        }

    def get_image_url(self, obj):
        request = self.context.get('request')
        return request.build_absolute_uri(obj.image.url) if obj.image else None

    def get_video_url(self, obj):
        request = self.context.get('request')
        return request.build_absolute_uri(obj.video.url) if obj.video else None

    def get_document_url(self, obj):
        request = self.context.get('request')
        return request.build_absolute_uri(obj.document.url) if obj.document else None

    def get_media(self, obj):
        request = self.context.get('request')
        if not request:
            return []
        out = []
        seen_urls = set()
        for m in obj.media_items.all().order_by('sort_order', 'id'):
            if not m.file:
                continue
            try:
                url = request.build_absolute_uri(m.file.url)
            except ValueError:
                continue
            seen_urls.add(url)
            out.append({
                'id': m.id,
                'url': url,
                'media_type': m.media_type,
                'filename': os.path.basename(m.file.name) if m.file.name else '',
            })
        for field_name, mtype in (('image', LearningCornerMedia.MEDIA_IMAGE), ('video', LearningCornerMedia.MEDIA_VIDEO), ('document', LearningCornerMedia.MEDIA_DOCUMENT)):
            f = getattr(obj, field_name, None)
            if not f:
                continue
            try:
                url = request.build_absolute_uri(f.url)
            except ValueError:
                continue
            if url in seen_urls:
                continue
            seen_urls.add(url)
            out.append({
                'id': None,
                'url': url,
                'media_type': mtype,
                'filename': os.path.basename(f.name) if getattr(f, 'name', None) else '',
            })
        return out

    def _save_media_files_from_request(self, instance, request):
        files = request.FILES.getlist('media_files')
        if not files:
            return

        agg = instance.media_items.aggregate(m=Max('sort_order'))
        max_order = agg['m']
        if max_order is None:
            max_order = -1
        for i, f in enumerate(files):
            LearningCornerMedia.objects.create(
                learning_corner=instance,
                file=f,
                media_type=guess_learning_corner_media_type(getattr(f, 'name', '') or ''),
                sort_order=max_order + 1 + i,
            )

    def create(self, validated_data):
        instance = super().create(validated_data)
        request = self.context.get('request')
        if request:
            self._save_media_files_from_request(instance, request)
        return instance

    def update(self, instance, validated_data):
        # Only update fields that are present in validated_data
        for attr, value in validated_data.items():
            if attr in ['image', 'video', 'document']:
                if value is not None:
                    setattr(instance, attr, value)
                # If value is None, do not overwrite existing file
            else:
                setattr(instance, attr, value)
        instance.save()
        request = self.context.get('request')
        if request:
            self._save_media_files_from_request(instance, request)
        return instance


class NotificationSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = '__all__'

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None
        
        
class DepartmentWiseWorkingDaysSerializer(serializers.ModelSerializer):
    shifts = serializers.PrimaryKeyRelatedField(
        queryset=ShiftPolicy.objects.all(), many=True, required=False
    )

    class Meta:
        model = DepartmentWiseWorkingDays
        fields = [
            'id', 'department', 'shifts', 'working_days_count',
            'week_start_day', 'week_end_day', 'working_days', 'weekend_days', 'off_day_rules', 'effective_from', 'company'
        ]
        read_only_fields = ['effective_from']

    def validate(self, attrs):
        company = _company_of(self)
        dept = attrs.get('department')
        if company and dept and dept.company_id != company.id:
            raise serializers.ValidationError({'department': 'Choose a department from your own company.'})
        if company and any(sh.company_id != company.id for sh in attrs.get('shifts') or []):
            raise serializers.ValidationError({'shifts': 'Choose shifts from your own company.'})
        return attrs

    def validate_off_day_rules(self, value):
        days = {'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'}
        out = []
        for r in value or []:
            wd = str(r.get('weekday', '')).lower() if isinstance(r, dict) else ''
            weeks = r.get('weeks') or [] if isinstance(r, dict) else []
            if wd not in days or not isinstance(weeks, list) or any(w not in (1, 2, 3, 4, 5, -1) for w in weeks):
                raise serializers.ValidationError('Invalid off day rule.')
            out.append({'weekday': wd, 'weeks': sorted(set(weeks))})
        return out


class CalendarEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = CalendarEvent
        fields = '__all__'
        
        
class RelievedEmployeeSerializer(serializers.ModelSerializer):
    employee = serializers.PrimaryKeyRelatedField(queryset=Employee.objects.all(), write_only=True)
    employee_details = EmployeeSerializer(source='employee', read_only=True)
    employee_id = serializers.SerializerMethodField(read_only=True)
    employee_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = RelievedEmployee
        fields = ['id', 'employee', 'employee_details', 'employee_id', 'employee_name', 'relieving_date', 'remarks', 'applied']
        read_only_fields = ['applied']


    def get_employee_id(self, obj):
        return obj.employee.employee_id if obj.employee else None

    def get_employee_name(self, obj):
        return obj.employee.full_name if obj.employee else None

    def validate(self, attrs):
        employee = attrs.get('employee') or getattr(self.instance, 'employee', None)
        company = getattr(getattr(self.context.get('request'), 'user', None), 'company', None)
        if self.instance is None:
            if not employee or (company and employee.company_id != company.id):
                raise serializers.ValidationError({'employee': 'Choose an employee from your own company.'})
            if RelievedEmployee.objects.filter(employee=employee).exists():
                raise serializers.ValidationError({'employee': 'This employee has already been relieved.'})
        day = attrs.get('relieving_date')
        if day and employee:
            today = timezone.localdate()
            if employee.date_of_joining and day < employee.date_of_joining:
                raise serializers.ValidationError({'relieving_date': f'Relieving date cannot be before the joining date ({employee.date_of_joining:%d %b %Y}).'})
            if not employee.date_of_joining and day.year < today.year - 10:
                raise serializers.ValidationError({'relieving_date': 'Relieving date is too far in the past.'})
            if (day - today).days > 366:
                raise serializers.ValidationError({'relieving_date': 'Relieving date cannot be more than a year ahead.'})
        return attrs


class AllowanceTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = AllowanceType
        fields = ['id', 'name', 'amount']

class DeductionPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = DeductionPolicy
        fields = ['id', 'name', 'amount']

class GrossSalaryComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = GrossSalaryComponent
        fields = ['id', 'company', 'name', 'calc_type', 'value', 'is_active', 'order', 'created_at']
        read_only_fields = ['company', 'created_at']

class SalaryDeductionComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalaryDeductionComponent
        fields = ['id', 'company', 'name', 'calc_type', 'value', 'deduct_from',
                  'has_threshold', 'threshold_on', 'threshold_amount',
                  'is_active', 'order', 'created_at']
        read_only_fields = ['company', 'created_at']

class SalaryStructureSerializer(serializers.ModelSerializer):
    allowances = AllowanceTypeSerializer(many=True, required=False)
    deductions = DeductionPolicySerializer(many=True, required=False)
   
    class Meta:
        model = SalaryStructure
        fields = [
            'id', 'company', 'name',
            'basic_percent', 'hra_percent', 'conveyance_percent',
            'medical_percent', 'special_percent', 'service_charge_percent',
            'total_working_days', 'created_at',
            'allowances', 'deductions'
        ]
        read_only_fields = ['company', 'created_at']

    def create(self, validated_data):
        allowances = validated_data.pop('allowances', [])
        deductions = validated_data.pop('deductions', [])
        salary_structure = SalaryStructure.objects.create(**validated_data)

        for allowance in allowances:
            AllowanceType.objects.create(salary_structure=salary_structure, **allowance)

        for deduction in deductions:
            DeductionPolicy.objects.create(salary_structure=salary_structure, **deduction)

        return salary_structure

    def update(self, instance, validated_data):
        allowances = validated_data.pop('allowances', [])
        deductions = validated_data.pop('deductions', [])

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        instance.allowances.all().delete()
        instance.deductions.all().delete()

        for allowance in allowances:
            AllowanceType.objects.create(salary_structure=instance, **allowance)

        for deduction in deductions:
            DeductionPolicy.objects.create(salary_structure=instance, **deduction)

        return instance

class PayrollBatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = PayrollBatch
        fields = ['id', 'company', 'month', 'year', 'status']

class PayrollSerializer(serializers.ModelSerializer):
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_name = serializers.SerializerMethodField()
    payroll_date = serializers.DateField(format="%Y-%m-%d", read_only=True)
    designation = serializers.SerializerMethodField()
    department = serializers.SerializerMethodField()


    def get_employee_name(self, obj):
        return f"{obj.employee.first_name} {obj.employee.last_name}"
    def get_designation(self, obj):
        return obj.employee.designation.designation_name if obj.employee and obj.employee.designation else ""

    def get_department(self, obj):
        return obj.employee.department.department_name if obj.employee and obj.employee.department else ""

    class Meta:
        model = Payroll
        fields = [
            'id', 'employee_id', 'employee_name','designation','department', 'payroll_date',
            'gross_salary', 'basic_salary', 'hra', 'conveyance', 'medical',
            'special_allowance', 'service_charges', 'pf', 'income_tax', 'loan_emi', 'loan_disbursement', 'net_pay',
            'total_working_days', 'days_paid', 'loss_of_pay_days',
            'other_allowances', 'other_deductions','payroll_date'
        ]
        read_only_fields = ['payroll_date']

class PayslipSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id_str = serializers.CharField(source='employee.employee_id', read_only=True)
    company_name = serializers.CharField(source='company.name', read_only=True)
    
    class Meta:
        model = Payslip
        fields = [
            'id', 'payslip_id', 'employee', 'employee_name', 'employee_id_str',
            'company', 'company_name', 'month', 'year', 'file', 'status', 'created_at'
        ]
        read_only_fields = ['id', 'payslip_id', 'created_at']

class IncomeTaxConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = IncomeTaxConfig
        fields = '__all__'  
        read_only_fields = ['id','company']      

    def create(self, validated_data):
        request = self.context.get('request')
        if not request or not hasattr(request.user, 'company') or not request.user.company:
            raise serializers.ValidationError({'company': 'Company is required.'})
        validated_data['company'] = request.user.company
        return super().create(validated_data) 
        
        
class FinalizedSalarySerializer(serializers.ModelSerializer):
    class Meta:
        model = FinalizedSalary
        fields = '__all__'
        read_only_fields = ['company']

class AttendanceSerializer(serializers.ModelSerializer):
    employee_id = serializers.SerializerMethodField()
    employee_name = serializers.SerializerMethodField()
    is_late = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()


    class Meta:
        model = Attendance
        fields = [
            'id',
            'employee_id',
            'employee_name',
            'check_in',
            'check_out',
            'total_work_duration',
            'total_break_time',
            'overtime_duration',
            'is_present',
            'leave',
            'remarks',
            'date',
            'is_late',
            'status',
        ]

    def get_employee_id(self, obj):
        return obj.employee.employee_id if obj.employee else None

    def get_employee_name(self, obj):
        return f"{obj.employee.first_name} {obj.employee.last_name}" if obj.employee else ""

    def get_is_late(self, obj):
        check_in = obj.check_in
        shift = obj.employee.shift_assigned if obj.employee else None
        shift = shift.at(obj.date) if shift else None

        if not (check_in and shift and shift.checkin and shift.grace_period):
            return False

        # Convert check-in to local time
        check_in = timezone.localtime(check_in)

        # Construct shift start datetime in local timezone
        from employee.presence_engine import new_rule
        shift_start_dt = datetime.combine(obj.date if new_rule(obj.date) else check_in.date(), shift.checkin)
        shift_start_dt = timezone.make_aware(shift_start_dt, timezone.get_current_timezone())

        # Add grace period
        allowed_latest_checkin = shift_start_dt + shift.grace_period

        return check_in > allowed_latest_checkin

    def get_status(self, obj):
        if not obj.check_in:
            return 'absent'
        
        # Determine status based on check-in time
        check_in = timezone.localtime(obj.check_in)
        check_in_time = check_in.time()
        today = obj.date
        
        # Get shift or use company defaults
        shift = obj.employee.shift_assigned if obj.employee else None
        
        # Get company default values from shift policies
        company = obj.company
        default_grace_period = self._get_company_default_grace_period(company)
        default_half_day_duration = self._get_company_default_half_day(company)
        
        if shift:
            shift_start = shift.checkin
            grace_period = shift.grace_period if shift.grace_period else default_grace_period
            half_day_duration = shift.half_day if shift.half_day else default_half_day_duration
            
            # Calculate grace time and half day time
            grace_time = (datetime.combine(today, shift_start) + grace_period).time()
            half_day_time = (datetime.combine(today, shift_start) + half_day_duration).time()
            
            if check_in_time >= half_day_time:
                return 'full_day_leave'
            elif check_in_time >= grace_time:
                return 'half_day'
            else:
                return 'present'
        else:
            # No shift assigned - use company defaults
            default_shift_start = time(9, 0)
            
            grace_time = (datetime.combine(today, default_shift_start) + default_grace_period).time()
            half_day_time = (datetime.combine(today, default_shift_start) + default_half_day_duration).time()
            
            if check_in_time >= half_day_time:
                return 'full_day_leave'
            elif check_in_time >= grace_time:
                return 'half_day'
            else:
                return 'present'
    
    def _get_company_default_grace_period(self, company):
        """Get the default grace period for the company from its shift policies."""
        from .models import ShiftPolicy
        
        shift_policies = ShiftPolicy.objects.filter(company=company)
        
        if shift_policies.exists():
            grace_periods = [shift.grace_period for shift in shift_policies if shift.grace_period]
            if grace_periods:
                return min(grace_periods)
        
        return timedelta(minutes=15)
    
    def _get_company_default_half_day(self, company):
        """Get the default half day duration for the company from its shift policies."""
        from .models import ShiftPolicy
        
        shift_policies = ShiftPolicy.objects.filter(company=company)
        
        if shift_policies.exists():
            half_days = [shift.half_day for shift in shift_policies if shift.half_day]
            if half_days:
                return min(half_days)
        
        return timedelta(hours=4)

        
class CompanyPolicyVersionSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.SerializerMethodField()
    file_name = serializers.SerializerMethodField()

    class Meta:
        model = CompanyPolicyVersion
        fields = ['id', 'version', 'published_at', 'change_note', 'uploaded_by_name', 'file_name', 'created_at']

    def get_uploaded_by_name(self, obj):
        u = obj.uploaded_by
        return (u.get_full_name() or u.username) if u else None

    def get_file_name(self, obj):
        return os.path.basename(obj.document.name) if obj.document else None


class PolicyConfigurationSerializer(serializers.ModelSerializer):
    ALLOWED_EXTENSIONS = ('.pdf', '.doc', '.docx', '.txt')

    versions = CompanyPolicyVersionSerializer(many=True, read_only=True)
    change_note = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=500)
    published_at = serializers.DateField(required=False)

    class Meta:
        model = CompanyPolicies
        fields = ['id', 'company', 'name', 'document', 'is_active', 'version', 'published_at', 'versions',
                  'change_note', 'created_at']
        read_only_fields = ['company', 'version', 'created_at']
        extra_kwargs = {'document': {'required': False}}

    def validate_document(self, value):
        if value and not value.name.lower().endswith(self.ALLOWED_EXTENSIONS):
            raise serializers.ValidationError('Only PDF, Word (.doc/.docx) or text (.txt) files are allowed.')
        return value

    def validate(self, attrs):
        if not self.instance and not attrs.get('document'):
            raise serializers.ValidationError({'document': 'Document is required.'})
        return attrs

    def _user(self):
        request = self.context.get('request')
        return getattr(request, 'user', None) if request else None

    def create(self, validated_data):
        note = validated_data.pop('change_note', '')
        published_at = validated_data.pop('published_at', None) or timezone.localdate()
        policy = CompanyPolicies.objects.create(version='1.0', published_at=published_at, **validated_data)
        CompanyPolicyVersion.objects.create(
            policy=policy, version=policy.version, document=policy.document.name,
            published_at=published_at, change_note=note, uploaded_by=self._user(),
        )
        return policy

    def update(self, instance, validated_data):
        # A new document publishes a new version; metadata-only edits keep the current one
        document = validated_data.pop('document', None)
        note = validated_data.pop('change_note', '')
        published_at = validated_data.pop('published_at', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if document:
            ver = CompanyPolicyVersion.objects.create(
                policy=instance, version=instance.next_version(), document=document,
                published_at=published_at or timezone.localdate(), change_note=note, uploaded_by=self._user(),
            )
            instance.document = ver.document.name
            instance.version = ver.version
            instance.published_at = ver.published_at
        instance.save()
        return instance

 
 
class LeaveLogSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    manager_name = serializers.SerializerMethodField()
    leave_type = serializers.SerializerMethodField()
    leave_duration = serializers.SerializerMethodField()
    class Meta:
        model = EmpLeave
        fields = ['id', 'employee_name', 'manager_name', 'from_date', 'to_date', 'status','reason','leave_type', 'leave_duration']

    def get_employee_name(self, obj):
        return str(obj.employee)

    def get_manager_name(self, obj):
        return str(obj.reporting_manager) if obj.reporting_manager else ''
    
    def get_leave_type(self, obj):
        return obj.leave_type.leave_name if obj.leave_type else ''

    def get_leave_duration(self, obj):
        return obj.get_leave_duration_display()

        
class UserLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserRegister
        fields = ['id', 'username', 'role']
        
        
class BreakConfigSerializer(serializers.ModelSerializer):
    break_choice_display = serializers.CharField(source='get_break_choice_display', read_only=True)

    class Meta:
        model = BreakConfig
        fields = [
            'id',
            'break_choice',
            'break_choice_display',
            'duration_minutes',
            'max_short_break_daily_minutes',
            'enabled'
        ]

    def validate(self, attrs):
        break_choice = attrs.get('break_choice', getattr(self.instance, 'break_choice', None))
        duration_minutes = attrs.get('duration_minutes', getattr(self.instance, 'duration_minutes', None))
        max_short_break_daily_minutes = attrs.get(
            'max_short_break_daily_minutes',
            getattr(self.instance, 'max_short_break_daily_minutes', None),
        )

        if break_choice == 'short_break':
            if not duration_minutes or duration_minutes <= 0:
                raise serializers.ValidationError({'duration_minutes': 'Duration is required for short break.'})
            if not max_short_break_daily_minutes or max_short_break_daily_minutes <= 0:
                raise serializers.ValidationError(
                    {'max_short_break_daily_minutes': 'Daily max short break minutes is required.'}
                )
        else:
            # Non-short breaks should not carry daily short-break cap.
            attrs['max_short_break_daily_minutes'] = None

        return attrs
             


class UserUpdateSerializer(serializers.Serializer):
    """Only what is sent is changed. An empty value clears an optional detail."""
    username = serializers.CharField(required=False, max_length=150)
    first_name = serializers.CharField(required=False, max_length=100)
    last_name = serializers.CharField(required=False, max_length=100, allow_blank=True)
    mobile = serializers.CharField(required=False, allow_blank=True)
    address = serializers.CharField(required=False, allow_blank=True, max_length=255)
    location = serializers.CharField(required=False, allow_blank=True, max_length=255)
    new_password = serializers.CharField(required=False, write_only=True, trim_whitespace=False)
    photo = serializers.FileField(required=False)
    aadhar_card = serializers.FileField(required=False)
    pan_card = serializers.FileField(required=False)
    aadhar_no = serializers.CharField(required=False, allow_blank=True)
    pan_no = serializers.CharField(required=False, allow_blank=True)
    guardian_name = serializers.CharField(required=False, allow_blank=True, max_length=100)
    guardian_mobile = serializers.CharField(required=False, allow_blank=True)
    gender = serializers.ChoiceField(required=False, choices=Employee.GENDER_CHOICES)
    date_of_birth = serializers.DateField(required=False)
    bank_name = serializers.CharField(required=False, allow_blank=True, max_length=50)
    account_no = serializers.CharField(required=False, allow_blank=True)
    ifsc_code = serializers.CharField(required=False, allow_blank=True)
    payment_method = serializers.ChoiceField(required=False, allow_blank=True, choices=Employee.PAYMENT_CHOICES)

    def _match(self, value, pattern, message, drop=r'[\s-]'):
        value = re.sub(drop, '', value).upper()
        if value and not re.fullmatch(pattern, value):
            raise serializers.ValidationError(message)
        return value

    def validate_username(self, value):
        others = UserRegister.objects.exclude(pk=self.context['request'].user.pk)
        if others.filter(Q(username__iexact=value) | Q(email__iexact=value)).exists():
            raise serializers.ValidationError('This username is taken. Choose another one.')
        return value

    def validate_new_password(self, value):
        try:
            validate_password(value, user=self.context['request'].user)
        except DjangoValidationError as e:
            raise serializers.ValidationError(' '.join(e.messages))
        return value

    def validate_date_of_birth(self, value):
        if not 1900 < value.year or value >= timezone.localdate():
            raise serializers.ValidationError('Enter a date of birth in the past.')
        return value

    def validate_mobile(self, value):
        return self._match(value, r'\d{10,11}', 'Enter a mobile number with 10 digits.')

    def validate_guardian_mobile(self, value):
        return self._match(value, r'\+?\d{10,13}', 'Enter a guardian mobile number with 10 digits.')

    def validate_aadhar_no(self, value):
        return self._match(value, r'\d{12}', 'An Aadhaar number has 12 digits.')

    def validate_pan_no(self, value):
        return self._match(value, r'[A-Z]{5}\d{4}[A-Z]', 'A PAN looks like ABCDE1234F.')

    def validate_account_no(self, value):
        return self._match(value, r'\d{6,20}', 'Enter the account number with digits only.')

    def validate_ifsc_code(self, value):
        return self._match(value, r'[A-Z]{4}0[A-Z0-9]{6}', 'An IFSC code looks like HDFC0001234.')

    def validate_photo(self, value):
        return check_upload(value, ('png', 'jpg', 'jpeg', 'webp'), 5)

    def validate_aadhar_card(self, value):
        return check_upload(value)

    def validate_pan_card(self, value):
        return check_upload(value)


class LetterTemplateSerializer(serializers.ModelSerializer):
    company_details = CompanySerializer(source="company", read_only=True)

    class Meta:
        model = LetterTemplate
        fields = [
            "id", "company", "company_details", "title", "content", "email_content", "created_by", "created_at"
        ]
        read_only_fields = ["id", "company", "created_by", "created_at", "company_details"]

class GeneratedLetterSerializer(serializers.ModelSerializer):
    class Meta:
        model = GeneratedLetter
        fields = '__all__'
        extra_kwargs = {
            'file_path': {'required': False, 'allow_blank': True, 'allow_null': True}
        }

class EmployeeStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = Employee
        fields = ['id', 'employee_id', 'first_name', 'last_name', 'status']


class ReportingEmployeesSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    department_name = serializers.SerializerMethodField()
    designation_name = serializers.SerializerMethodField()
    photo = serializers.SerializerMethodField()
    aadhar_card = serializers.SerializerMethodField()
    pan_card = serializers.SerializerMethodField()
    is_checked_in = serializers.SerializerMethodField()
    teams_status = serializers.SerializerMethodField()
    teams_presence = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
 
    class Meta:
        model = Employee
        fields = [
            'id',
            'employee_id',
            'full_name',
            'status',
            'teams_status',
            'teams_presence',
            'department_name',
            'designation_name',
            'photo',
            'aadhar_card',
            'pan_card',
            'is_checked_in',
        ]
 
    def get_status(self, obj):
        from employee.presence_engine import display_status
        return display_status(obj.status, self.get_teams_status(obj))

    def get_teams_status(self, obj):
        from employee.presence_engine import teams_availability_map
        return teams_availability_map([obj.id]).get(obj.id) or None

    def get_teams_presence(self, obj):
        from employee.presence_engine import teams_presence_map, presence_fields
        return presence_fields(teams_presence_map([obj.id]), obj.id)

    def get_department_name(self, obj):
        return obj.department.department_name if obj.department else None
 
    def get_designation_name(self, obj):
        return obj.designation.designation_name if obj.designation else None

    def get_photo(self, obj):
        if obj.photo:
            request = self.context.get('request')
            if request:
                try:
                    return request.build_absolute_uri(obj.photo.url)
                except:
                    # Fallback to relative URL if build_absolute_uri fails
                    return obj.photo.url
            return obj.photo.url
        return None

    def get_aadhar_card(self, obj):
        if obj.aadhar_card:
            request = self.context.get('request')
            if request:
                try:
                    return request.build_absolute_uri(obj.aadhar_card.url)
                except Exception:
                    return obj.aadhar_card.url
            return obj.aadhar_card.url
        return None

    def get_pan_card(self, obj):
        if obj.pan_card:
            request = self.context.get('request')
            if request:
                try:
                    return request.build_absolute_uri(obj.pan_card.url)
                except Exception:
                    return obj.pan_card.url
            return obj.pan_card.url
        return None
    
    def get_is_checked_in(self, obj):
        """Check if employee is currently checked in (has check_in but no check_out)"""
        from employee.presence_engine import day_window
        now, today = timezone.now(), timezone.localdate()
        open_rows = Attendance.objects.filter(employee=obj, check_in__isnull=False, check_out__isnull=True,
                                              date__gte=today - timedelta(days=1)).order_by('-date')
        # yesterday's shift still counts while its window is running
        return any(a.date >= today or now < day_window(obj, a.date, now)[1] for a in open_rows)




class AssignShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = Employee
        fields = ['id', 'shift_assigned']
 
    # Optional: validate if shift exists
    def validate_shift_assigned(self, value):
        if value is None:
            raise serializers.ValidationError("Shift must be selected")
        return value


class RefreshTokenSerializer(serializers.Serializer):
    refresh = serializers.CharField()
   
    def validate(self, data):
        refresh = data.get("refresh")
        try:
            token = RefreshToken(refresh)
            # Get user from token
            user_id = token.payload.get('user_id')
            if not user_id:
                raise serializers.ValidationError("Invalid refresh token.")
           
            # Get user instance
            user = UserRegister.objects.get(id=user_id)
           
            # Create new refresh token with user data
            new_refresh = RefreshToken.for_user(user)
            new_refresh['username'] = user.username    
            new_refresh['role'] = user.role
           
            return {
                "access": str(new_refresh.access_token)
            }
        except Exception as e:
            raise serializers.ValidationError("Invalid refresh token.")


class SeatBookingSerializer(serializers.ModelSerializer):
    employee_details = serializers.SerializerMethodField()
    seat_details = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = SeatBooking
        fields = ['id', 'seat', 'employee', 'booking_type', 'status', 'start_date', 'end_date', 'start_time', 'end_time', 'is_active', 'created_at', 'employee_details', 'seat_details', 'is_mine']
        read_only_fields = ['created_at', 'employee']  # employee set automatically by viewset

    def get_fields(self):
        fields = super().get_fields()
        user = getattr(self.context.get('request'), 'user', None)
        if getattr(user, 'role', '') not in ('admin', 'master'):
            for name in ('status', 'is_active'):  # approving a booking is the admin's decision
                fields[name].read_only = True
        return fields

    def validate(self, data):
        get = lambda k: data.get(k, getattr(self.instance, k, None))
        seat = get('seat')
        start_date = get('start_date')
        end_date = get('end_date') or start_date
        start_time = get('start_time')
        end_time = get('end_time')

        user = getattr(self.context.get('request'), 'user', None)
        is_admin = getattr(user, 'role', '') in ('admin', 'master')
        if seat.section.floor.company_id != getattr(user, 'company_id', None) and getattr(user, 'role', '') != 'master':
            raise serializers.ValidationError({"detail": "Choose a seat from the map."})
        if not self.instance and start_date < timezone.localdate():
            raise serializers.ValidationError({"detail": "Choose today or a later date."})
        if bool(start_time) != bool(end_time) or (start_time and end_time <= start_time):
            raise serializers.ValidationError({"detail": "The end time must be after the start time."})
        if not is_admin and (not seat.is_available or (seat.employee_id and seat.employee.user_id != user.pk)):
            raise serializers.ValidationError({"detail": f"Seat {seat.seat_number} can't be booked."})
        # The days the booking will really cover
        kind = get('booking_type') or 'daily'
        if kind == 'permanent':
            end_date = datetime.max.date()
        elif kind == 'weekly':
            end_date = get('end_date') or start_date + timedelta(days=6)
        else:
            end_date = start_date

        # Check 0: Basic Date Sanity
        if end_date and start_date and end_date < start_date:
            raise serializers.ValidationError({"detail": "End date cannot be before start date."})
        
        request = self.context.get('request')
        user = request.user if request else None
        
        # Current booking instance (if updating)
        instance_id = self.instance.id if self.instance else None

        # Check 1: Seat Overlap - Is the seat already booked by ANYONE?
        seat_queryset = SeatBooking.objects.filter(
            seat=seat,
            is_active=True,
            status__in=['pending', 'approved']
        )
        
        if instance_id:
            seat_queryset = seat_queryset.exclude(id=instance_id)
        
        # Date overlap check for seat
        seat_date_overlap = seat_queryset.filter(
            Q(start_date__lte=end_date),
            Q(end_date__gte=start_date) | Q(end_date__isnull=True)
        )
        
        for booking in seat_date_overlap:
            if not start_time or not end_time or not booking.start_time or not booking.end_time:
                raise serializers.ValidationError({"detail": f"Seat {seat.seat_number} is already booked for these dates."})
            if start_time < booking.end_time and end_time > booking.start_time:
                bStart = booking.start_time.strftime('%H:%M') if booking.start_time else '00:00'
                bEnd = booking.end_time.strftime('%H:%M') if booking.end_time else '23:59'
                raise serializers.ValidationError({"detail": f"Seat {seat.seat_number} is already booked during this time: {bStart} to {bEnd}"})

        # Check 2: Employee Overlap - Does the CURRENT EMPLOYEE already have a booking?
        if user and hasattr(user, 'employee'):
            employee = user.employee
            emp_queryset = SeatBooking.objects.filter(
                employee=employee,
                is_active=True,
                status__in=['pending', 'approved']
            )
            
            if instance_id:
                emp_queryset = emp_queryset.exclude(id=instance_id)
                
            emp_date_overlap = emp_queryset.filter(
                Q(start_date__lte=end_date),
                Q(end_date__gte=start_date) | Q(end_date__isnull=True)
            )
            
            for booking in emp_date_overlap:
                if not start_time or not end_time or not booking.start_time or not booking.end_time:
                    raise serializers.ValidationError({"detail": f"You already have a seat booking for these dates."})
                if start_time < booking.end_time and end_time > booking.start_time:
                    bStart = booking.start_time.strftime('%H:%M') if booking.start_time else '00:00'
                    bEnd = booking.end_time.strftime('%H:%M') if booking.end_time else '23:59'
                    raise serializers.ValidationError({"detail": f"You already have a booking for seat {booking.seat.seat_number} during this time: {bStart} to {bEnd}"})

        return data

    def get_employee_details(self, obj):
        return {
            'id': obj.employee.id,
            'name': obj.employee.full_name,
            'employee_id': obj.employee.employee_id
        }

    def get_seat_details(self, obj):
        return {
            "seat_number": obj.seat.seat_number,
            "section": obj.seat.section.name,
            "floor": obj.seat.section.floor.name,
            "floor_id": obj.seat.section.floor.id
        }

    def get_is_mine(self, obj):
        request = self.context.get('request')
        if request and hasattr(request, 'user') and hasattr(request.user, 'employee'):
            return obj.employee_id == request.user.employee.id
        return False


# Office Structure Serializers
class OfficeSeatSerializer(serializers.ModelSerializer):
    employee_details = serializers.SerializerMethodField()
    bookings_details = serializers.SerializerMethodField()
    
    class Meta:
        model = OfficeSeat
        fields = ['id', 'section', 'seat_number', 'employee', 'employee_details', 'bookings_details', 'position_x', 'position_y', 'rotation', 'is_available', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']
    
    def get_employee_details(self, obj):
        if obj.employee:
            return {
                'id': obj.employee.id,
                'employee_id': obj.employee.employee_id,
                'name': obj.employee.full_name,
                'designation': obj.employee.designation.designation_name if obj.employee.designation else None,
                'photo': obj.employee.photo.url if obj.employee.photo else None
            }
        return None

    def get_bookings_details(self, obj):
        return SeatBookingSerializer(obj.bookings.filter(start_date__gte=timezone.now().date(), is_active=True), many=True).data


class OfficeSectionSerializer(serializers.ModelSerializer):
    seats = OfficeSeatSerializer(many=True, read_only=True)
    department_name = serializers.CharField(source='department.department_name', read_only=True)
    
    class Meta:
        model = OfficeSection
        fields = ['id', 'floor', 'name', 'department', 'department_name', 'position_x', 'position_y', 'width', 'height', 'rotation', 'color', 'seats', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class OfficeLocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OfficeLocation
        fields = '__all__'
        read_only_fields = ['company']

    def validate(self, attrs):
        get = lambda k: attrs.get(k, getattr(self.instance, k, None))
        lat, lng = get('latitude'), get('longitude')
        errs = {}
        if lat is not None and not -90 <= lat <= 90:
            errs['latitude'] = 'Latitude must be between -90 and 90.'
        if lng is not None and not -180 <= lng <= 180:
            errs['longitude'] = 'Longitude must be between -180 and 180.'
        if (lat is None) != (lng is None):
            errs['longitude' if lng is None else 'latitude'] = 'Enter both latitude and longitude.'
        if attrs.get('radius') is not None and not 10 <= attrs['radius'] <= 50000:
            errs['radius'] = 'Radius must be between 10 and 50,000 metres.'
        # Checked when geofencing is being switched on, so unrelated edits still save
        if attrs.get('enable_geofencing') and (not lat or not lng) and not errs:
            errs['enable_geofencing'] = 'Set the office latitude and longitude before turning on geofencing.'
        if errs:
            raise serializers.ValidationError(errs)
        return attrs

    def create(self, validated_data):
        request = self.context.get('request')
        if request and request.user.company:
            validated_data['company'] = request.user.company
        return super().create(validated_data)


class OfficeFloorSerializer(serializers.ModelSerializer):
    sections = OfficeSectionSerializer(many=True, read_only=True)
    location_name = serializers.CharField(source='location.name', read_only=True)
    
    class Meta:
        model = OfficeFloor
        fields = ['id', 'name', 'floor_number', 'description', 'layout_data', 'sections', 'created_at', 'updated_at', 'company', 'location', 'location_name']
        read_only_fields = ['created_at', 'updated_at', 'company']
    
    def create(self, validated_data):
        request = self.context.get('request')
        if not request or not hasattr(request.user, 'company') or not request.user.company:
            raise serializers.ValidationError({"detail": "User account is not associated with a company. Cannot create floors."})
        
        company = request.user.company
        location = validated_data.get('location')
        floor_number = validated_data.get('floor_number')

        if location and location.company != company:
             raise serializers.ValidationError({"detail": "Invalid location selected for your company."})

        # Proactive uniqueness check to prevent 500 IntegrityError
        if OfficeFloor.objects.filter(location=location, floor_number=floor_number).exists():
            raise serializers.ValidationError({"detail": f"Floor number {floor_number} already exists for this office location."})

        validated_data['company'] = company
        return super().create(validated_data)


# Conference Room Serializers
class ConferenceRoomSerializer(serializers.ModelSerializer):
    floor_name = serializers.CharField(source='floor.name', read_only=True)
    class Meta:
        model = ConferenceRoom
        fields = ['id', 'company', 'floor', 'floor_name', 'name', 'capacity', 'layout_element_id', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['company']

    def validate_floor(self, floor):
        company = _company_of(self)
        if floor and company and floor.company_id != company.id:
            raise serializers.ValidationError('Choose a floor from your own company.')
        return floor

class ConferenceRoomBookingSerializer(serializers.ModelSerializer):
    employee_details = serializers.SerializerMethodField(read_only=True)
    room_details = serializers.SerializerMethodField(read_only=True)
    is_mine = serializers.SerializerMethodField(read_only=True)
    
    class Meta:
        model = ConferenceRoomBooking
        fields = ['id', 'room', 'room_details', 'employee', 'employee_details', 'date', 'start_time', 'end_time', 'status', 'purpose', 'is_mine', 'created_at']
        read_only_fields = ['employee', 'status', 'created_at']

    def get_is_mine(self, obj):
        request = self.context.get('request')
        if request and hasattr(request.user, 'employee'):
            return obj.employee == request.user.employee
        return False

    def get_employee_details(self, obj):
        return {
            "name": f"{obj.employee.first_name} {obj.employee.last_name}",
            "employee_id": obj.employee.employee_id
        }
        
    def get_room_details(self, obj):
        return {
            "name": obj.room.name,
            "floor": obj.room.floor.name,
            "floor_id": obj.room.floor.id,
            "layout_element_id": obj.room.layout_element_id
        }

class ConferenceRoomConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConferenceRoomConfig
        fields = ['id', 'company', 'approval_limit_minutes']
        read_only_fields = ['company']


class ReimbursementCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ReimbursementCategory
        fields = '__all__'
        read_only_fields = ['company']

def payroll_progress(serializer, obj, model, key, paid_states, paid_field):
    """When Payroll decided a request and paid it. All rows of a list are read with one query."""
    known = serializer.context.setdefault('_payroll_' + model, None)
    if known is None:
        from django.apps import apps
        rows = getattr(serializer.parent, 'instance', None)
        ids = [r.pk for r in rows] if isinstance(serializer.parent, serializers.ListSerializer) and rows is not None and not hasattr(rows, 'all') else [obj.pk]
        known = {getattr(r, key): r for r in apps.get_model('payroll_bridge', model).objects.filter(**{key + '__in': ids})}
        if len(ids) > 1:
            serializer.context['_payroll_' + model] = known
    row = known.get(obj.pk)
    return {
        'decided_on': timezone.localtime(row.decided_at).date().isoformat() if row and row.decided_at else None,
        'paid': bool(row and row.payroll_status in paid_states),
        'paid_on': getattr(row, paid_field).isoformat() if row and getattr(row, paid_field) else None,
    }


class ReimbursementRequestSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    category_name = serializers.SerializerMethodField()
    reporting_manager_name = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    class Meta:
        model = ReimbursementRequest
        fields = [
            'id', 'company', 'employee', 'employee_name', 'category', 'category_name',
            'custom_category', 'amount', 'description', 'bill_attachment', 'status', 
            'reporting_manager', 'reporting_manager_name', 'rejection_reason', 'created_at', 'updated_at', 'progress'
        ]
        read_only_fields = ['company', 'employee', 'status', 'reporting_manager', 'rejection_reason', 'created_at', 'updated_at']

    def get_progress(self, obj):
        return payroll_progress(self, obj, 'ReimbursementPayrollStatus', 'request_id', ('paid',), 'paid_at')

    def validate_bill_attachment(self, value):
        from app.utils import check_upload
        return check_upload(value)

    def validate(self, attrs):
        request = self.context.get('request')
        if attrs.get('amount') is not None and attrs['amount'] <= 0:
            raise serializers.ValidationError({'amount': 'Enter an amount above 0.'})
        category = attrs.get('category')
        if category and request and category.company_id != request.user.company_id:
            raise serializers.ValidationError({'category': 'Choose a category from the list.'})
        if not self.instance and not category and not (attrs.get('custom_category') or '').strip():
            raise serializers.ValidationError({'category': 'Choose a category.'})
        return attrs

    def get_category_name(self, obj):
        if obj.category:
            return obj.category.name
        return obj.custom_category or "Other"

    def get_reporting_manager_name(self, obj):
        if obj.reporting_manager:
            return obj.reporting_manager.full_name
        return None

class LoanInterestSlabSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoanInterestSlab
        fields = '__all__'

class LoanCategorySerializer(serializers.ModelSerializer):
    interest_slabs = LoanInterestSlabSerializer(many=True, read_only=True)
    allowed_levels_display = serializers.SerializerMethodField()

    class Meta:
        model = LoanCategory
        fields = '__all__'
        read_only_fields = ['company']

    def get_allowed_levels_display(self, obj):
        return [{"id": l.id, "level_name": l.level_name} for l in obj.allowed_levels.all()]

class LoanApplicationSerializer(serializers.ModelSerializer):
    employee_details = serializers.SerializerMethodField()
    category_name = serializers.ReadOnlyField(source='category.name')
    repayment_end_month = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    class Meta:
        model = LoanApplication
        fields = '__all__'
        read_only_fields = ['employee', 'interest_rate', 'emi_amount', 'status', 'admin_remarks', 'manager_approved_by', 'admin_approved_by']

    def validate_supporting_document(self, value):
        from app.utils import check_upload
        return check_upload(value)

    def get_employee_details(self, obj):
        profile = obj.employee.employee_profile
        return {
            "full_name": profile.full_name if profile else obj.employee.get_full_name() or obj.employee.username,
            "employee_id": profile.employee_id if profile else ""
        }

    def get_progress(self, obj):
        return payroll_progress(self, obj, 'LoanPayrollStatus', 'loan_id', ('disbursed', 'cleared'), 'disbursed_at')

    def get_repayment_end_month(self, obj):
        if not obj.created_at or not obj.repayment_months:
            return None
        # Calculate year and month after adding repayment_months
        # obj.created_at is a datetime object
        total_months = obj.created_at.month + obj.repayment_months
        year = obj.created_at.year + (total_months - 1) // 12
        month = (total_months - 1) % 12 + 1
        import datetime
        end_date = datetime.date(year, month, 1)
        return end_date.strftime('%B %Y')


class WFHRequestSerializer(serializers.ModelSerializer):
    employee_name = serializers.ReadOnlyField(source='employee.full_name')
    employee_username = serializers.ReadOnlyField(source='employee.user.username')
    employee_current_location = serializers.ReadOnlyField(source='employee.work_location')
    reporting_manager_name = serializers.ReadOnlyField(source='reporting_manager.full_name')
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = WFHRequest
        fields = '__all__'
        read_only_fields = ['employee', 'reporting_manager', 'status', 'rejection_reason']

    def validate(self, attrs):
        request = self.context.get('request')
        start, end = (attrs.get(k, getattr(self.instance, k, None)) for k in ('from_date', 'to_date'))
        if start and end and end < start:
            raise serializers.ValidationError({"detail": "The last day can't be before the first day."})
        emp_profile = getattr(request.user, 'employee_profile', None) if request and request.user.is_authenticated else None
        if emp_profile:
            if not self.instance and WFHRequest.objects.filter(employee=emp_profile, status='pending').exists():
                raise serializers.ValidationError({"detail": "You already have a request waiting for approval."})
            req_type = attrs.get('request_type', getattr(self.instance, 'request_type', 'wfh'))
            
            current_loc = emp_profile.work_location if hasattr(emp_profile, 'work_location') else 'office'
            
            if req_type == 'wfh' and current_loc == 'home':
                raise serializers.ValidationError({"detail": "You are already working from home."})
            if req_type == 'wfo' and current_loc == 'office':
                raise serializers.ValidationError({"detail": "You are already working from the office."})
                
        return attrs

class WorkLocationLogSerializer(serializers.ModelSerializer):
    employee_name = serializers.ReadOnlyField(source='employee.full_name')
    changed_by_name = serializers.ReadOnlyField(source='changed_by.full_name')

    class Meta:
        model = WorkLocationLog
        fields = '__all__'
