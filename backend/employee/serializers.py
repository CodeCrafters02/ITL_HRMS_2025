from rest_framework import serializers
from django.utils import timezone
from app.utils import leave_balance
import os

from app.models import (
    Notification,
    LearningCorner,
    LearningCornerMedia,
    BreakConfig,
    BreakLog,
    Attendance,
    ShiftPolicy,
    Employee,
    EmpLeave,
    Leave,
    CompanyPolicies,
)
from .models import *
from .access import SameCompany, is_admin
from .scoring import hike_for, missing_roles, perf_score, role_rating

class ReportingManagerSerializer(serializers.ModelSerializer):
    designation_name = serializers.CharField(source='designation.designation_name', default=None, read_only=True)
    department_name  = serializers.CharField(source='department.department_name', default=None, read_only=True)

    class Meta:
        model = Employee
        fields = ['id', 'full_name', 'designation_name', 'department_name']

class ShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftPolicy
        fields = ['id', 'shift_type', 'checkin', 'checkout', 'grace_period']

class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ['id', 'title', 'description', 'date']
class EmployeeAttendanceSerializer(serializers.ModelSerializer):

    class Meta:
        model = Attendance
        fields = [
            'id', 'employee', 'company',
            'date', 'check_in', 'check_out',
            'total_work_duration', 'overtime_duration',
            'is_present', 'created_at', 'updated_at'
        ]


class PersonalCalendarSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonalCalendar
        fields = ['id', 'name', 'date', 'description']  
        read_only_fields = ['id']


class AnnouncementSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()
    company_name = serializers.CharField(source="company.name", read_only=True)

    class Meta:
        model = Announcement
        fields = [
            "id",
            "title",
            "body",
            "image_url",
            "company",
            "company_name",
            "created_at",
        ]
        read_only_fields = ["id", "company", "company_name", "created_at", "image_url"]

    def get_image_url(self, obj):
        request = self.context.get("request")
        if obj.image:
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return None


class ProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = ["id", "name"]


class TimeEntrySerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source="project.name", read_only=True)

    class Meta:
        model = TimeEntry
        fields = [
            "id",
            "date",
            "project",
            "project_name",
            "job_name",
            "description",
            "minutes",
            "created_at",
        ]
        read_only_fields = ["id", "project_name", "created_at"]


class TimeEntryCreateSerializer(serializers.Serializer):
    date = serializers.DateField(required=False)
    project_id = serializers.IntegerField()
    job_name = serializers.CharField(required=False, allow_blank=True, max_length=120)
    description = serializers.CharField(required=False, allow_blank=True)
    minutes = serializers.IntegerField(min_value=1, max_value=24 * 60)



class SubTaskCreateSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    status = serializers.CharField(required=False)

    assignedEmployees = serializers.ListField(child=serializers.IntegerField(), required=False)
    taskOwner = serializers.IntegerField(required=False)

    class Meta:
        model = Task
        fields = ['id','title', 'description', 'deadline', 'priority', 'status', 'assignedEmployees', 'taskOwner',  'status']


class TaskAssignmentSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = TaskAssignment
        fields = ['id', 'task', 'employee', 'role', 'status', 'is_seen', 'employee_name', 'avatar_url']

    def get_avatar_url(self, obj):
        request = self.context.get('request', None)
        if obj.employee and obj.employee.photo:
            if request:
                return request.build_absolute_uri(obj.employee.photo.url)
            return obj.employee.photo.url
        return None
class TaskSerializer(serializers.ModelSerializer):
    subtasks = SubTaskCreateSerializer(many=True, write_only=True, required=False)  # For creation
    assignments = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)
    created_at = serializers.SerializerMethodField()

    # Read mode nested subtasks
    subtask_details = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Task
        fields = [
            'id', 'title', 'description', 'created_by',
            'created_at', 'deadline', 'priority', 'status',
            'parent_task', 'subtasks', 'subtask_details',
            'assignments', 'progress'
        ]
        read_only_fields = ['created_at']

    def validate(self, attrs):
        assigned_employees = self.initial_data.get('assignedEmployees', []) or []
        task_owner = self.initial_data.get('taskOwner', None)
        subtasks_data = self.initial_data.get('subtasks', []) or []
        parent_deadline = attrs.get('deadline') or getattr(self.instance, 'deadline', None)

        # Enforce assignee/owner only on create, or when these fields are explicitly provided.
        is_create = self.instance is None
        has_assignment_payload = ('assignedEmployees' in self.initial_data) or ('taskOwner' in self.initial_data)
        if is_create or has_assignment_payload:
            if not assigned_employees:
                raise serializers.ValidationError({'assignedEmployees': 'At least one assignee is required.'})
            if task_owner is None:
                raise serializers.ValidationError({'taskOwner': 'Task owner is required.'})
            if str(task_owner) not in [str(emp_id) for emp_id in assigned_employees]:
                raise serializers.ValidationError({'taskOwner': 'Task owner must be one of assigned employees.'})

        request = self.context.get('request')
        manager = getattr(getattr(request, 'user', None), 'employee_profile', None)
        if manager:
            people = {str(e) for group in [assigned_employees, *[s.get('assignedEmployees') or [] for s in subtasks_data]] for e in group}
            team = {str(pk) for pk in Employee.objects.filter(reporting_manager=manager).values_list('id', flat=True)}
            if people - team:
                raise serializers.ValidationError({'assignedEmployees': 'You can only assign work to people who report to you.'})
            parent = attrs.get('parent_task')
            if parent and (parent.created_by_id != manager.id or parent.parent_task_id or parent == self.instance):
                raise serializers.ValidationError({'parent_task': 'Choose one of your own tasks.'})
        if is_create and attrs.get('deadline') and attrs['deadline'] < timezone.localdate():
            raise serializers.ValidationError({'deadline': "The deadline can't be in the past."})

        for idx, subtask in enumerate(subtasks_data):
            sub_assignees = subtask.get('assignedEmployees', []) or []
            sub_owner = subtask.get('taskOwner')
            sub_deadline = subtask.get('deadline')

            if not subtask.get('title'):
                raise serializers.ValidationError({f'subtasks[{idx}].title': 'Subtask title is required.'})
            if not sub_assignees:
                raise serializers.ValidationError({f'subtasks[{idx}].assignedEmployees': 'At least one assignee is required for subtask.'})
            if sub_owner is None:
                raise serializers.ValidationError({f'subtasks[{idx}].taskOwner': 'Subtask owner is required.'})
            if str(sub_owner) not in [str(emp_id) for emp_id in sub_assignees]:
                raise serializers.ValidationError({f'subtasks[{idx}].taskOwner': 'Subtask owner must be one of subtask assignees.'})
            if parent_deadline and sub_deadline and str(sub_deadline) > str(parent_deadline):
                raise serializers.ValidationError({f'subtasks[{idx}].deadline': 'Subtask deadline cannot be after parent task deadline.'})

        return attrs

    def create(self, validated_data):
        request_user = validated_data.pop('request_user', None)
        assigned_employees = self.initial_data.get('assignedEmployees', [])
        task_owner = self.initial_data.get('taskOwner', None)

        subtasks_data = validated_data.pop('subtasks', [])
        created_by = validated_data['created_by']

        # Create main task
        task = Task.objects.create(**validated_data)

        # Create assignments for main task
        for emp_id in assigned_employees:
            TaskAssignment.objects.create(
                task=task,
                employee_id=emp_id,
                role='owner' if str(emp_id) == str(task_owner) else 'contributor'
            )

        # Create subtasks and their assignments
        for subtask_data in subtasks_data:
            sub_assigned_employees = subtask_data.pop('assignedEmployees', [])
            sub_task_owner = subtask_data.pop('taskOwner', None)

            subtask = Task.objects.create(
                parent_task=task,
                created_by=created_by,
                **subtask_data
            )

            for emp_id in sub_assigned_employees:
                TaskAssignment.objects.create(
                    task=subtask,
                    employee_id=emp_id,
                    role='owner' if str(emp_id) == str(sub_task_owner) else 'contributor'
                )

            subtask.status = subtask.compute_status_from_assignments()
            subtask.save(update_fields=['status'])

        task.status = task.compute_status_from_subtasks()
        task.save(update_fields=['status'])

        return task


    def get_subtask_details(self, obj):
        return TaskSerializer(obj.subtasks.all(), many=True).data

    def get_assignments(self, obj):
        return TaskAssignmentSerializer(obj.assignments.all(), many=True,context=self.context).data

    def get_progress(self, obj):
        return obj.progress()
    
    def get_created_at(self, obj):
        # Format: YYYY-MM-DD HH:MM
        return timezone.localtime(obj.created_at).strftime("%Y-%m-%d %I:%M %p")

class MyTaskSerializer(serializers.ModelSerializer):
    assignments = TaskAssignmentSerializer(many=True, read_only=True)
    progress = serializers.SerializerMethodField()
    created_by = serializers.PrimaryKeyRelatedField(read_only=True)
    created_at = serializers.SerializerMethodField()
    subtask_details = serializers.SerializerMethodField(read_only=True)
    contributors = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = [
            'id', 'title', 'description', 'contributors',
            'created_by', 'created_at', 'deadline', 'priority', 'status',
            'subtask_details', 'assignments', 'progress'
        ]
        read_only_fields = ['created_at', 'status']

    def get_contributors(self, obj):
        """
        Return a list of employee names assigned to this task (excluding the owner if needed).
        """
        contributors_qs = obj.assignments.filter(role='contributor').select_related('employee')
        return [assign.employee.full_name for assign in contributors_qs]

    def get_subtask_details(self, obj):
        """
        Return only the subtasks assigned to the logged-in employee.
        Uses Prefetch result from the view if available.
        """
        if hasattr(obj, 'employee_subtasks'):
            subtasks_qs = obj.employee_subtasks
        else:
            request = self.context.get('request')
            emp = request.user.employee_profile
            subtasks_qs = obj.subtasks.filter(assignments__employee=emp).distinct()

        return [
            {
                'id': subtask.id,
                'title': subtask.title,
                'description': subtask.description,
                'deadline': subtask.deadline,
                'priority': subtask.priority,
                'status': subtask.status,
                'assignments': TaskAssignmentSerializer(subtask.assignments.all(), many=True, context=self.context).data,
                'progress': subtask.progress()
            }
            for subtask in subtasks_qs
        ]

    def get_progress(self, obj):
        return obj.progress()

    def get_created_at(self, obj):
        return timezone.localtime(obj.created_at).strftime("%Y-%m-%d %I:%M %p")

# serializers.py
class TaskAssignmentStatusUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskAssignment
        fields = ['status']  # Only allow updating status


class EmpLeaveSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    reporting_manager_name = serializers.SerializerMethodField()
    leave_type_name = serializers.SerializerMethodField()

    class Meta:
        model = EmpLeave
        fields = [
            'id',
            'company',
            'employee_name',
            'employee_id',
            'reporting_manager_name',
            'leave_type',
            'leave_type_name',
            'leave_duration',
            'status',
            'reason',
            'rejection_reason',
            'from_date',
            'to_date',
            'created_at',
        ]
        read_only_fields = ['rejection_reason', 'company', 'employee_name', 'employee_id', 'reporting_manager_name','leave_type_name', 'status', 'created_at']

    def validate(self, attrs):
        from_date = attrs.get('from_date')
        to_date = attrs.get('to_date')
        leave_duration = attrs.get('leave_duration', 'full_day')
        if isinstance(leave_duration, str) and leave_duration not in ('half_day', 'full_day'):
            raise serializers.ValidationError({'leave_duration': 'Invalid leave duration.'})
        if leave_duration == 'half_day':
            if not from_date or not to_date or from_date != to_date:
                raise serializers.ValidationError(
                    {'leave_duration': 'Half day leave requires the same from and to date.'}
                )

        if from_date and to_date and to_date < from_date:
            raise serializers.ValidationError({'to_date': "The last day can't be before the first day."})
        if from_date and to_date and (to_date - from_date).days > 365:
            raise serializers.ValidationError({'to_date': 'A leave request can cover at most one year.'})

        today = timezone.localdate()
        if from_date is not None and from_date < today:
            raise serializers.ValidationError({'from_date': 'Leave cannot start on a past date.'})
        if to_date is not None and to_date < today:
            raise serializers.ValidationError({'to_date': 'Leave cannot end on a past date.'})

        return attrs

    def get_employee_name(self, obj):
        if obj.employee:
            return f"{obj.employee.first_name} {obj.employee.last_name}".strip()
        return ""

    def get_reporting_manager_name(self, obj):
        if obj.reporting_manager:
            return f"{obj.reporting_manager.first_name} {obj.reporting_manager.last_name}".strip()
        return ""
    
    def get_leave_type_name(self, obj):
        if obj.leave_type:
            return obj.leave_type.leave_name
        return ""

class LeaveSerializer(serializers.ModelSerializer):
    used_count = serializers.SerializerMethodField()
    remaining_count = serializers.SerializerMethodField()
    carried_in = serializers.SerializerMethodField()
    period_total = serializers.SerializerMethodField()
    period_label = serializers.SerializerMethodField()
    pending_count = serializers.SerializerMethodField()

    class Meta:
        model = Leave
        fields = [
            'id', 'leave_name', 'count', 'is_paid', 'used_count', 'remaining_count',
            'accrual', 'carry_forward_month', 'carry_forward_year', 'carry_forward_max',
            'carried_in', 'period_total', 'period_label', 'pending_count',
        ]

    def _balance(self, obj):
        cache = self.context.setdefault('_leave_balances', {})
        if obj.pk not in cache:
            request = self.context.get('request')
            employee = getattr(getattr(request, 'user', None), 'employee_profile', None)
            cache[obj.pk] = leave_balance(employee, obj) if employee else None
        return cache[obj.pk]

    def get_used_count(self, obj):
        b = self._balance(obj)
        return b['used'] if b else 0

    def get_remaining_count(self, obj):
        b = self._balance(obj)
        return b['remaining'] if b else obj.count

    def get_pending_count(self, obj):
        """Days in this period that wait for a decision. They cannot be asked for twice."""
        from app.utils import leave_units_in
        b = self._balance(obj)
        if not b:
            return 0
        employee = self.context['request'].user.employee_profile
        return sum(leave_units_in(lv, b['period_start'], b['period_end']) for lv in EmpLeave.objects.filter(employee=employee, leave_type=obj, status='Pending'))

    def get_carried_in(self, obj):
        b = self._balance(obj)
        return b['carried_in'] if b else 0

    def get_period_total(self, obj):
        b = self._balance(obj)
        return b['total'] if b else obj.count

    def get_period_label(self, obj):
        b = self._balance(obj)
        if not b:
            return ''
        return b['period_start'].strftime('%b %Y') if b['accrual'] == 'monthly' else str(b['period_start'].year)


class EmpLearningCornerSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    video = serializers.SerializerMethodField()
    document = serializers.SerializerMethodField()
    media = serializers.SerializerMethodField()

    class Meta:
        model = LearningCorner
        fields = ['id', 'title', 'description', 'image', 'video', 'document', 'links', 'media']

    def _media_payload(self, obj):
        cached = getattr(self, '_lc_media_cache', None)
        if cached and cached[0] == obj.pk:
            return cached[1]
        request = self.context.get('request')
        if not request:
            self._lc_media_cache = (obj.pk, [])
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
        for field_name, mtype in (
            ('image', LearningCornerMedia.MEDIA_IMAGE),
            ('video', LearningCornerMedia.MEDIA_VIDEO),
            ('document', LearningCornerMedia.MEDIA_DOCUMENT),
        ):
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
        self._lc_media_cache = (obj.pk, out)
        return out

    def get_media(self, obj):
        return self._media_payload(obj)

    def get_image(self, obj):
        for item in self._media_payload(obj):
            if item['media_type'] == LearningCornerMedia.MEDIA_IMAGE:
                return item['url']
        return None

    def get_video(self, obj):
        for item in self._media_payload(obj):
            if item['media_type'] == LearningCornerMedia.MEDIA_VIDEO:
                return item['url']
        return None

    def get_document(self, obj):
        for item in self._media_payload(obj):
            if item['media_type'] == LearningCornerMedia.MEDIA_DOCUMENT:
                return item['url']
        return None



class EmployeeDetailSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True)
    designation_name = serializers.CharField(source='designation.name', read_only=True)
    shift_assigned = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = '__all__'
        # Add department_name and designation_name to the output
        extra_fields = ['department_name', 'designation_name']

    def get_shift_assigned(self, obj):
        """Return shift data with id and shift_type"""
        if obj.shift_assigned:
            return {
                'id': obj.shift_assigned.id,
                'shift_type': obj.shift_assigned.shift_type
            }
        return None

    def to_representation(self, instance):
        rep = super().to_representation(instance)
        # Add department_name and designation_name to the output
        rep['department_name'] = instance.department.department_name if instance.department else None
        rep['designation_name'] = instance.designation.designation_name if instance.designation else None
        return rep


class EmployeeUpdateSerializer(serializers.ModelSerializer):
       class Meta:
        model = Employee
        fields = [
            'first_name', 'middle_name', 'last_name',
            'mobile', 'temporary_address', 'permanent_address',
            'photo', 'aadhar_card', 'pan_card','aadhar_no','pan_no',
            'date_of_birth', 'status']        
        
        
class EmployeeBreakConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = BreakConfig
        fields = ['id', 'break_choice', 'duration_minutes', 'max_short_break_daily_minutes', 'enabled']

class EmployeeBreakLogSerializer(serializers.ModelSerializer):
    break_config = EmployeeBreakConfigSerializer(read_only=True)

    class Meta:
        model = BreakLog
        fields = ['id', 'break_config', 'start', 'end', 'duration_minutes']
        
        
class PolicyConfigurationSerializer(serializers.ModelSerializer):
    document = serializers.SerializerMethodField()

    class Meta:
        model = CompanyPolicies
        fields = ['id', 'name', 'document', 'version', 'published_at']

    def get_document(self, obj):
        request = self.context.get('request')
        if obj.document:
            return request.build_absolute_uri(obj.document.url)
        return None


class EmployeeReferenceSerializer(serializers.ModelSerializer):
    # Add employee details directly
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True)
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True)

    class Meta:
        model = EmployeeReference
        fields = [
            'id',
            'employee',  # still includes ID
            'employee_name',
            'employee_id',
            'employee_email',
            'employee_designation',
            'employee_department',
            'name',
            'designation',
            'contact_number',
            'email',
            'resume',
            'submitted_at',
            'status',
            'admin_comment',
            'updated_at'
        ]
        # Employee is assigned in the view from request.user.
        read_only_fields = [
            'employee',
            'submitted_at',
            'status',
            'admin_comment',
            'updated_at',
            'employee_name',
            'employee_id',
            'employee_email',
            'employee_designation',
            'employee_department',
        ]

    def validate_resume(self, value):
        from app.utils import check_upload
        return check_upload(value)


class MultiRaterMappingSerializer(SameCompany, serializers.ModelSerializer):
    reviewer_name        = serializers.SerializerMethodField()
    reviewer_designation = serializers.SerializerMethodField()
    reviewer_initials    = serializers.SerializerMethodField()
    reviewer_avatar_bg   = serializers.SerializerMethodField()
    employee_name        = serializers.SerializerMethodField()
    employee_designation = serializers.SerializerMethodField()
    employee_department  = serializers.SerializerMethodField()
    employee_initials    = serializers.SerializerMethodField()
    cycle_name           = serializers.SerializerMethodField()

    class Meta:
        model = MultiRaterMapping
        fields = [
            'id', 'employee', 'reviewer', 'cycle', 'status', 'created_at',
            'reviewer_name', 'reviewer_designation', 'reviewer_initials', 'reviewer_avatar_bg',
            'employee_name', 'employee_designation', 'employee_department', 'employee_initials',
            'cycle_name',
        ]
        read_only_fields = ['status']
        extra_kwargs = {'cycle': {'required': False}}

    def get_employee_name(self, obj):
        if obj.employee:
            return f"{obj.employee.first_name} {obj.employee.last_name}".strip()
        return ""

    def get_employee_designation(self, obj):
        return obj.employee.designation.designation_name if obj.employee and obj.employee.designation else ""

    def get_employee_department(self, obj):
        return obj.employee.department.department_name if obj.employee and obj.employee.department else ""

    def get_employee_initials(self, obj):
        if obj.employee:
            return ((obj.employee.first_name or '')[:1] + (obj.employee.last_name or '')[:1]).upper()
        return ""

    def get_cycle_name(self, obj):
        return obj.cycle.name if obj.cycle else ""

    def get_reviewer_name(self, obj):
        if obj.reviewer:
            return f"{obj.reviewer.first_name} {obj.reviewer.last_name}".strip()
        return ""

    def get_reviewer_designation(self, obj):
        return obj.reviewer.designation.designation_name if obj.reviewer and obj.reviewer.designation else ""

    def get_reviewer_initials(self, obj):
        if obj.reviewer:
            fn = obj.reviewer.first_name or ""
            ln = obj.reviewer.last_name or ""
            return (fn[:1] + ln[:1]).upper()
        return ""

    def get_reviewer_avatar_bg(self, obj):
        colors = ['bg-emerald-500', 'bg-indigo-500', 'bg-amber-500', 'bg-teal-500', 'bg-rose-500', 'bg-blue-500', 'bg-purple-500', 'bg-pink-500', 'bg-cyan-500']
        if obj.reviewer:
            return colors[obj.reviewer.id % len(colors)]
        return 'bg-gray-500'

    def validate(self, attrs):
        attrs = super().validate(attrs)
        employee = attrs.get('employee')
        reviewer = attrs.get('reviewer')
        if employee and reviewer:
            if employee.id == reviewer.id:
                raise serializers.ValidationError("An employee cannot review themselves.")
            if employee.department_id != reviewer.department_id:
                raise serializers.ValidationError("Reviewer must belong to the same department as the employee.")
        return attrs


class KRAMasterSerializer(SameCompany, serializers.ModelSerializer):
    department_names = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = KRAMaster
        fields = ['id', 'title', 'description', 'departments', 'department_names', 'designation', 'status']

    def get_department_names(self, obj):
        return [d.department_name for d in obj.departments.all()]


class KPIMasterSerializer(SameCompany, serializers.ModelSerializer):
    department_names = serializers.SerializerMethodField(read_only=True)
    kra_title = serializers.CharField(source='kra_master.title', read_only=True)

    class Meta:
        model = KPIMaster
        fields = ['id', 'name', 'description', 'kra_master', 'kra_title', 'departments',
                  'department_names', 'measurement_unit', 'target_value', 'status', 'created_at']

    def get_department_names(self, obj):
        return [d.department_name for d in obj.departments.all()]


class ContinuousFeedbackSerializer(SameCompany, serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField(read_only=True)
    receiver_name = serializers.SerializerMethodField(read_only=True)
    category_display = serializers.CharField(source='get_category_display', read_only=True)

    class Meta:
        model = ContinuousFeedback
        fields = ['id', 'sender', 'receiver', 'sender_name', 'receiver_name', 'feedback_text',
                  'category', 'category_display', 'rating', 'visibility', 'acknowledged',
                  'created_at', 'updated_at']
        read_only_fields = ['sender', 'created_at', 'updated_at']
        extra_kwargs = {'rating': {'min_value': 1, 'max_value': 5}}

    def validate_receiver(self, value):
        if self.instance and value != self.instance.receiver:
            raise serializers.ValidationError('Feedback can’t be moved to another person.')
        return value

    def get_sender_name(self, obj):
        return f"{obj.sender.first_name} {obj.sender.last_name}".strip() if obj.sender else "System"

    def get_receiver_name(self, obj):
        return f"{obj.receiver.first_name} {obj.receiver.last_name}".strip() if obj.receiver else None


class EmployeeKRASerializer(SameCompany, serializers.ModelSerializer):
    kra_title = serializers.CharField(source='kra_master.title', read_only=True)
    kra_description = serializers.CharField(source='kra_master.description', read_only=True)
    reviewer_name = serializers.SerializerMethodField(read_only=True)
    employee_name = serializers.SerializerMethodField(read_only=True)
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True, default='')
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True, default='')
    evaluation = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = EmployeeKRA
        fields = ['id', 'employee', 'employee_name', 'employee_designation', 'employee_department',
                  'kra_master', 'kra_title', 'kra_description', 'reviewer', 'reviewer_name',
                  'weightage', 'target_description', 'self_mapped', 'created_at', 'evaluation']
        read_only_fields = ['self_mapped']
        extra_kwargs = {'weightage': {'min_value': 1, 'max_value': 100, 'required': True}}

    def get_reviewer_name(self, obj):
        if obj.reviewer:
            return f"{obj.reviewer.first_name} {obj.reviewer.last_name}".strip()
        return None

    def get_employee_name(self, obj):
        if obj.employee:
            return f"{obj.employee.first_name} {obj.employee.last_name}".strip()
        return None

    def get_evaluation(self, obj):
        ev = getattr(obj, 'evaluation', None)
        return {'id': ev.id, 'score': float(ev.score), 'remarks': ev.remarks, 'evaluated_at': ev.updated_at.strftime('%Y-%m-%d')} if ev else None

    def validate(self, attrs):
        attrs = super().validate(attrs)
        now = lambda k: attrs[k] if k in attrs else getattr(self.instance, k, None)
        employee, kra, reviewer = now('employee'), now('kra_master'), now('reviewer')
        if reviewer and reviewer == employee:
            raise serializers.ValidationError({'detail': 'An employee can’t review their own KRA.'})
        others = EmployeeKRA.objects.filter(employee=employee).exclude(pk=getattr(self.instance, 'pk', None))
        if others.filter(kra_master=kra).exists():
            raise serializers.ValidationError({'detail': 'This KRA is already assigned to this employee.'})
        if not self.instance and kra.status != 'active':
            raise serializers.ValidationError({'detail': 'This KRA is inactive.'})
        used = sum(others.values_list('weightage', flat=True))
        if used + (now('weightage') or 0) > 100:
            raise serializers.ValidationError({'detail': f'Weightage can’t go over 100%. {max(100 - used, 0)}% is left for this employee.'})
        return attrs


class KRAEvaluationSerializer(SameCompany, serializers.ModelSerializer):
    kra_title = serializers.CharField(source='employee_kra.kra_master.title', read_only=True)
    weightage = serializers.IntegerField(source='employee_kra.weightage', read_only=True)
    employee_name = serializers.SerializerMethodField(read_only=True)
    reviewer_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = KRAEvaluation
        fields = ['id', 'employee_kra', 'kra_title', 'weightage', 'score', 'remarks', 'employee_name', 'reviewer_name', 'evaluated_at', 'updated_at']

    def get_employee_name(self, obj):
        e = obj.employee_kra.employee
        return f"{e.first_name} {e.last_name}".strip() if e else None

    def get_reviewer_name(self, obj):
        r = obj.employee_kra.reviewer
        return f"{r.first_name} {r.last_name}".strip() if r else None

    def validate_score(self, value):
        if not (0 <= float(value) <= 5):
            raise serializers.ValidationError("Score must be between 0 and 5.")
        return value


class AppraisalExtensionSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    employee_initials = serializers.SerializerMethodField()
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True, default='')
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True, default='')
    requester_name = serializers.SerializerMethodField()
    cycle_name = serializers.CharField(source='cycle.name', read_only=True)

    class Meta:
        model = AppraisalExtension
        fields = [
            'id', 'cycle', 'cycle_name', 'employee', 'employee_name', 'employee_initials',
            'employee_designation', 'employee_department',
            'requester', 'requester_name', 'original_deadline', 'extended_deadline',
            'reason', 'status',
        ]
        read_only_fields = ['requester', 'status']
        extra_kwargs = {'employee': {'required': False}}

    def get_employee_name(self, obj):
        return f"{obj.employee.first_name} {obj.employee.last_name}".strip()

    def get_employee_initials(self, obj):
        parts = [obj.employee.first_name, obj.employee.last_name]
        return ''.join(p[0].upper() for p in parts if p)[:2]

    def get_requester_name(self, obj):
        if not obj.requester:
            return None
        return f"{obj.requester.first_name} {obj.requester.last_name}".strip()


class SalaryHikeConfigSerializer(SameCompany, serializers.ModelSerializer):
    cycle_name = serializers.CharField(source='cycle.name', read_only=True)

    class Meta:
        model = SalaryHikeConfig
        fields = ['id', 'cycle', 'cycle_name', 'min_rating', 'max_rating', 'recommended_hike_percentage']

    def validate(self, attrs):
        attrs = super().validate(attrs)
        now = lambda k: attrs[k] if k in attrs else getattr(self.instance, k, None)
        low, high, hike = now('min_rating'), now('max_rating'), now('recommended_hike_percentage')
        if not 0 <= low < high <= 5:
            raise serializers.ValidationError({'detail': 'Ratings run from 0 to 5, and the lowest must be below the highest.'})
        if not 0 <= hike <= 100:
            raise serializers.ValidationError({'detail': 'The hike must be between 0 and 100%.'})
        if SalaryHikeConfig.objects.filter(cycle=now('cycle'), min_rating__lt=high, max_rating__gt=low).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError({'detail': 'This band overlaps another one in the cycle.'})
        return attrs


class AppraisalCycleSerializer(serializers.ModelSerializer):
    question_count = serializers.IntegerField(read_only=True, default=0)
    self_count = serializers.IntegerField(read_only=True, default=0)
    manager_count = serializers.IntegerField(read_only=True, default=0)
    peer_count = serializers.IntegerField(read_only=True, default=0)
    hr_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = AppraisalCycle
        fields = [
            'id', 'name', 'start_date', 'end_date',
            'self_appraisal_deadline', 'manager_eval_deadline', 'peer_deadline', 'status',
            'question_count', 'self_count', 'manager_count', 'peer_count', 'hr_count',
        ]

    def validate_status(self, value):
        if value not in ('draft', 'active', 'completed') and value != getattr(self.instance, 'status', None):
            raise serializers.ValidationError('Choose draft, active or completed.')
        return value

    def validate(self, attrs):
        now = lambda k: attrs[k] if k in attrs else getattr(self.instance, k, None)
        start, end = now('start_date'), now('end_date')
        if end < start:
            raise serializers.ValidationError({'detail': 'The end date must be on or after the start date.'})
        for field, label in (('self_appraisal_deadline', 'self appraisal'), ('peer_deadline', 'peer review'), ('manager_eval_deadline', 'manager review')):
            if field in attrs and attrs[field] and not start <= timezone.localdate(attrs[field]) <= end:
                raise serializers.ValidationError({'detail': f'The {label} deadline must fall between the start and end dates.'})
        return super().validate(attrs)


class AppraisalQuestionSerializer(SameCompany, serializers.ModelSerializer):
    cycle_name = serializers.CharField(source='cycle.name', read_only=True)
    max_score = serializers.IntegerField(required=False, allow_null=True, default=5)

    class Meta:
        model = AppraisalQuestion
        fields = ['id', 'cycle', 'cycle_name', 'question_text', 'question_type', 'role_type', 'max_score']

    def validate_question_type(self, value):
        if value not in ('scale', 'yes_no'):
            raise serializers.ValidationError('Choose a rating or a yes/no question.')
        return value

    def validate_role_type(self, value):
        if value not in ('self', 'manager', 'peer', 'hr'):
            raise serializers.ValidationError('Choose who answers this question.')
        return value

    def validate_max_score(self, value):
        if value is None:
            return 5
        if not 2 <= value <= 10:
            raise serializers.ValidationError('The highest rating must be between 2 and 10.')
        return value


class AppraisalAnswerSerializer(serializers.ModelSerializer):
    question_text      = serializers.CharField(source='question.question_text', read_only=True)
    question_type      = serializers.CharField(source='question.question_type', read_only=True)
    max_score          = serializers.IntegerField(source='question.max_score',  read_only=True)
    role_type          = serializers.CharField(source='question.role_type',     read_only=True)
    submitted_by_name  = serializers.SerializerMethodField()

    class Meta:
        model = AppraisalAnswer
        fields = ['id', 'evaluation', 'question', 'question_text', 'question_type',
                  'max_score', 'role_type', 'submitted_by', 'submitted_by_name', 'rating_score', 'comment']
        read_only_fields = ['submitted_by']

    def to_representation(self, obj):
        # Colleagues review in confidence: only HR and the reviewer see who wrote a peer review.
        data, user = super().to_representation(obj), self.context['request'].user
        if data['role_type'] == 'peer' and not is_admin(user) and getattr(obj.submitted_by, 'user_id', None) != user.pk:
            data['submitted_by'] = data['submitted_by_name'] = None
        return data

    def get_submitted_by_name(self, obj):
        if not obj.submitted_by:
            return None
        emp = obj.submitted_by
        return emp.full_name or f"{emp.first_name} {emp.last_name}".strip() or f"Employee #{emp.id}"


class AppraisalEvaluationSerializer(SameCompany, serializers.ModelSerializer):
    answers = AppraisalAnswerSerializer(many=True, read_only=True)
    cycle_name = serializers.CharField(source='cycle.name', read_only=True)
    employee_name = serializers.SerializerMethodField()
    perf_score = serializers.SerializerMethodField()
    peer_overall_rating = serializers.SerializerMethodField()
    recommended_hike = serializers.SerializerMethodField()
    waiting_for = serializers.SerializerMethodField()

    class Meta:
        model = AppraisalEvaluation
        fields = ['id', 'employee', 'employee_name', 'manager', 'cycle', 'cycle_name',
                  'self_overall_rating', 'manager_overall_rating', 'hr_overall_rating',
                  'peer_overall_rating', 'perf_score', 'status', 'answers', 'recommended_hike',
                  'waiting_for', 'hike_percent', 'hike_applied_at']
        read_only_fields = ['employee', 'manager', 'self_overall_rating',
                            'manager_overall_rating', 'hr_overall_rating', 'status', 'hike_percent', 'hike_applied_at']

    def get_employee_name(self, obj):
        return f"{obj.employee.first_name} {obj.employee.last_name}".strip() if obj.employee else ""

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if not is_admin(self.context['request'].user):
            for k in ('recommended_hike', 'waiting_for', 'hike_percent', 'hike_applied_at'):
                data.pop(k)
        return data

    def get_recommended_hike(self, obj):
        hike = hike_for(obj.cycle, perf_score(obj))
        return float(hike) if hike is not None else None

    def get_waiting_for(self, obj):
        return missing_roles(obj)

    def get_peer_overall_rating(self, obj):
        return role_rating(obj.answers.all(), 'peer')

    def get_perf_score(self, obj):
        return perf_score(obj)


class CourseCategorySerializer(serializers.ModelSerializer):
    courses_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = CourseCategory
        fields = ['id', 'name', 'description', 'courses_count']



class CourseContentSerializer(SameCompany, serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()
    filename = serializers.SerializerMethodField()

    class Meta:
        model = CourseContent
        fields = [
            'id', 'course', 'title', 'content_type', 'file', 'file_url', 'filename',
            'external_url', 'duration_minutes', 'sequence', 'created_at'
        ]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        now = lambda k: attrs[k] if k in attrs else getattr(self.instance, k, None)
        if now('content_type') == 'link' and not now('external_url'):
            raise serializers.ValidationError({'detail': 'Enter the web address of this lesson.'})
        if not now('file') and not now('external_url'):
            raise serializers.ValidationError({'detail': 'Upload a file or enter a web address.'})
        return attrs

    def get_file_url(self, obj):
        request = self.context.get('request')
        if obj.file:
            if request:
                return request.build_absolute_uri(obj.file.url)
            return obj.file.url
        return None

    def get_filename(self, obj):
        if obj.file:
            return os.path.basename(obj.file.name)
        return None


class CourseSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    thumbnail_url = serializers.SerializerMethodField()
    contents = CourseContentSerializer(many=True, read_only=True)
    enrollments_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Course
        fields = [
            'id', 'title', 'description', 'category', 'category_name',
            'difficulty_level', 'duration_hours',
            'language', 'thumbnail', 'thumbnail_url', 'is_compliance',
            'compliance_due_days', 'status', 'created_by', 'created_at',
            'updated_at', 'contents', 'enrollments_count'
        ]
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_thumbnail_url(self, obj):
        request = self.context.get('request')
        if obj.thumbnail:
            if request:
                return request.build_absolute_uri(obj.thumbnail.url)
            return obj.thumbnail.url
        return None



class LearningPathCourseSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_difficulty = serializers.CharField(source='course.difficulty_level', read_only=True)
    course_duration = serializers.DecimalField(source='course.duration_hours', max_digits=6, decimal_places=2, read_only=True)

    class Meta:
        model = LearningPathCourse
        fields = ['id', 'learning_path', 'course', 'course_title', 'course_difficulty', 'course_duration', 'sequence', 'is_mandatory']


class LearningPathSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.full_name', read_only=True)
    courses_count = serializers.SerializerMethodField(read_only=True)
    assignments_count = serializers.SerializerMethodField(read_only=True)
    path_courses = LearningPathCourseSerializer(many=True, read_only=True)

    class Meta:
        model = LearningPath
        fields = ['id', 'title', 'description', 'created_by', 'created_by_name', 'created_at', 'courses_count', 'assignments_count', 'path_courses']
        read_only_fields = ['created_by', 'created_at']

    def get_courses_count(self, obj):
        return obj.path_courses.count()

    def get_assignments_count(self, obj):
        return obj.assignments.count()


class LearningPathAssignmentSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True, default=None)
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True, default=None)
    learning_path_title = serializers.CharField(source='learning_path.title', read_only=True)
    assigned_by_name = serializers.CharField(source='assigned_by.full_name', read_only=True)

    class Meta:
        model = LearningPathAssignment
        fields = [
            'id', 'learning_path', 'learning_path_title', 'employee', 'employee_name',
            'employee_id', 'employee_email', 'employee_designation', 'employee_department',
            'assigned_by', 'assigned_by_name', 'assigned_at'
        ]
        read_only_fields = ['assigned_by', 'assigned_at']


class ComplianceAssignmentSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True, default=None)
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True, default=None)

    class Meta:
        model = ComplianceAssignment
        fields = [
            'id', 'course', 'course_title', 'employee', 'employee_name', 'employee_id',
            'employee_email', 'employee_designation', 'employee_department', 'due_date',
            'status', 'completed_at', 'reminder_sent_at', 'assigned_at'
        ]
        read_only_fields = ['completed_at', 'reminder_sent_at', 'assigned_at']
        validators = []  # the view explains a repeated assignment in plain words


class CertificateSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    course_title = serializers.CharField(source='course.title', read_only=True, default=None)
    certificate_file_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Certificate
        fields = [
            'id', 'employee', 'employee_name', 'employee_id', 'employee_email', 'course',
            'course_title', 'certificate_name', 'issuing_authority', 'source',
            'certificate_number', 'certificate_file', 'certificate_file_url',
            'issue_date', 'expiry_date', 'status', 'created_at'
        ]
        read_only_fields = ['created_at']

    def get_certificate_file_url(self, obj):
        request = self.context.get('request')
        if obj.certificate_file:
            if request:
                return request.build_absolute_uri(obj.certificate_file.url)
            return obj.certificate_file.url
        return None


class CertificateSignatureSerializer(serializers.ModelSerializer):
    signature_image_url = serializers.SerializerMethodField()

    class Meta:
        model = CertificateSignature
        fields = [
            'id', 'company', 'signature_image', 'signature_image_url',
            'signatory_name', 'signatory_title', 'uploaded_by', 'created_at', 'updated_at'
        ]
        read_only_fields = ['company', 'uploaded_by', 'created_at', 'updated_at']

    def get_signature_image_url(self, obj):
        request = self.context.get('request')
        if obj.signature_image:
            if request:
                return request.build_absolute_uri(obj.signature_image.url)
            return obj.signature_image.url
        return None


class TrainingRequestSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    course_title = serializers.CharField(source='course.title', read_only=True, default=None)
    manager_name = serializers.CharField(source='manager.full_name', read_only=True, default=None)
    final_status = serializers.SerializerMethodField()
    decided_by = serializers.SerializerMethodField()

    class Meta:
        model = TrainingRequest
        fields = [
            'id', 'employee', 'employee_name', 'employee_id', 'employee_email', 'course',
            'course_title', 'custom_course_title', 'reason', 'manager', 'manager_name',
            'manager_status', 'manager_remarks', 'admin_status', 'admin_remarks',
            'final_status', 'decided_by',
            'budget_required', 'budget_status', 'created_at', 'updated_at'
        ]
        read_only_fields = ['employee', 'manager', 'created_at', 'updated_at']

    def get_final_status(self, obj):
        if obj.admin_status in ('approved', 'rejected'):
            return obj.admin_status
        if obj.manager_status in ('approved', 'rejected'):
            return obj.manager_status
        return 'pending'

    def get_decided_by(self, obj):
        if obj.admin_status in ('approved', 'rejected'):
            return 'admin'
        if obj.manager_status in ('approved', 'rejected'):
            return 'manager'
        return None


class TrainingSessionSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True, default=None)
    attendees_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = TrainingSession
        fields = [
            'id', 'course', 'course_title', 'title', 'session_type',
            'start_datetime', 'end_datetime', 'location',
            'meeting_link', 'max_seats', 'created_by', 'created_at', 'attendees_count'
        ]
        read_only_fields = ['created_by', 'created_at']



class SessionAttendanceSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    employee_designation = serializers.CharField(source='employee.designation.designation_name', read_only=True, default=None)
    employee_department = serializers.CharField(source='employee.department.department_name', read_only=True, default=None)
    session_title = serializers.CharField(source='session.title', read_only=True)

    class Meta:
        model = SessionAttendance
        fields = [
            'id', 'session', 'session_title', 'employee', 'employee_name', 'employee_id',
            'employee_email', 'employee_designation', 'employee_department', 'status',
            'feedback_rating', 'feedback_text'
        ]


class AssessmentQuestionSerializer(SameCompany, serializers.ModelSerializer):
    class Meta:
        model = AssessmentQuestion
        fields = ['id', 'assessment', 'question_text', 'question_type', 'options', 'correct_answer', 'marks']
        extra_kwargs = {'marks': {'min_value': 1}}

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if not is_admin(self.context['request'].user):
            data.pop('correct_answer')
        return data

    def validate(self, attrs):
        attrs = super().validate(attrs)
        now = lambda k: attrs[k] if k in attrs else getattr(self.instance, k, None)
        answer, options = (now('correct_answer') or '').strip(), [str(o).strip() for o in now('options') or [] if str(o).strip()]
        if not answer:
            raise serializers.ValidationError({'detail': 'Enter the correct answer.'})
        if now('question_type') == 'mcq' and len(options) < 2:
            raise serializers.ValidationError({'detail': 'Add at least two options.'})
        if now('question_type') == 'mcq' and answer.casefold() not in [o.casefold() for o in options]:
            raise serializers.ValidationError({'detail': 'The correct answer must be one of the options.'})
        return attrs


class AssessmentAnswerSerializer(serializers.ModelSerializer):
    question_text = serializers.CharField(source='question.question_text', read_only=True)
    question_type = serializers.CharField(source='question.question_type', read_only=True)

    correct_answer = serializers.SerializerMethodField()

    class Meta:
        model = AssessmentAnswer
        fields = ['id', 'attempt', 'question', 'question_text', 'question_type', 'answer_text', 'is_correct', 'marks_awarded', 'correct_answer']

    def get_correct_answer(self, obj):
        """Shown to the learner only when there is nothing left to retake."""
        attempt = obj.attempt
        last = attempt.is_passed or attempt.attempt_number >= attempt.assessment.max_attempts
        return obj.question.correct_answer if last or is_admin(self.context['request'].user) else None


class AssessmentAttemptSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    assessment_title = serializers.CharField(source='assessment.title', read_only=True)
    answers = AssessmentAnswerSerializer(many=True, read_only=True)

    class Meta:
        model = AssessmentAttempt
        fields = [
            'id', 'assessment', 'assessment_title', 'employee', 'employee_name', 'employee_id',
            'enrollment', 'attempt_number', 'score', 'is_passed', 'started_at', 'submitted_at',
            'answers'
        ]
        read_only_fields = ['employee', 'enrollment', 'attempt_number', 'score', 'is_passed', 'started_at', 'submitted_at']


class AssessmentSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    questions_count = serializers.IntegerField(read_only=True, default=0)

    attempts_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Assessment
        fields = [
            'id', 'course', 'course_title', 'title', 'assessment_type', 'pass_marks',
            'time_limit_minutes', 'max_attempts', 'created_at', 'questions_count', 'attempts_count'
        ]
        read_only_fields = ['created_at']
        extra_kwargs = {'pass_marks': {'max_value': 100}, 'max_attempts': {'min_value': 1}}



class AssignmentSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    submissions_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Assignment
        fields = ['id', 'course', 'course_title', 'title', 'description', 'due_date', 'max_marks', 'created_at', 'submissions_count']
        read_only_fields = ['created_at']



class AssignmentSubmissionSerializer(SameCompany, serializers.ModelSerializer):
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_id = serializers.CharField(source='employee.employee_id', read_only=True)
    employee_email = serializers.CharField(source='employee.email', read_only=True)
    assignment_title = serializers.CharField(source='assignment.title', read_only=True)
    submitted_file_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = AssignmentSubmission
        fields = [
            'id', 'assignment', 'assignment_title', 'employee', 'employee_name', 'employee_id',
            'employee_email', 'submitted_file', 'submitted_file_url', 'status',
            'marks_obtained', 'trainer_comments', 'submitted_at', 'graded_at'
        ]
        read_only_fields = ['employee', 'submitted_at', 'graded_at']

    def get_submitted_file_url(self, obj):
        request = self.context.get('request')
        if obj.submitted_file:
            if request:
                return request.build_absolute_uri(obj.submitted_file.url)
            return obj.submitted_file.url
        return None


class EnrollmentSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_description = serializers.CharField(source='course.description', read_only=True)
    course_image_url = serializers.SerializerMethodField(read_only=True)
    course_difficulty = serializers.CharField(source='course.difficulty_level', read_only=True)
    course_estimated_hours = serializers.DecimalField(source='course.duration_hours', max_digits=6, decimal_places=2, read_only=True)
    progress_percentage = serializers.SerializerMethodField(read_only=True)
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)
    employee_code = serializers.CharField(source='employee.employee_id', read_only=True)
    department_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Enrollment
        fields = [
            'id', 'course', 'course_title', 'course_description', 'course_image_url',
            'course_difficulty', 'course_estimated_hours', 'employee', 'employee_name',
            'employee_code', 'department_name',
            'enrolled_at', 'status', 'enrolled_by', 'progress_percentage', 'completed_at'
        ]
        read_only_fields = ['employee', 'status', 'enrolled_at', 'completed_at', 'enrolled_by']

    def get_department_name(self, obj):
        return obj.employee.department.department_name if obj.employee.department else None

    def get_course_image_url(self, obj):
        request = self.context.get('request')
        if obj.course.thumbnail:
            if request:
                return request.build_absolute_uri(obj.course.thumbnail.url)
            return obj.course.thumbnail.url
        return None

    def get_progress_percentage(self, obj):
        if not hasattr(obj, 'lessons'):
            return obj.progress_percentage
        return round(min(obj.lessons_done / obj.lessons, 1) * 100, 2) if obj.lessons else (100 if obj.status == 'completed' else 0)


class LessonProgressSerializer(SameCompany, serializers.ModelSerializer):
    class Meta:
        model = LessonProgress
        fields = ['id', 'enrollment', 'content', 'is_completed', 'completed_at']
        read_only_fields = ['completed_at']


class CourseReviewSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)

    class Meta:
        model = CourseReview
        fields = ['id', 'course', 'course_title', 'employee', 'employee_name', 'rating', 'review_text', 'created_at']
        read_only_fields = ['employee', 'created_at']
        extra_kwargs = {'rating': {'min_value': 1, 'max_value': 5}}


class CourseWishlistSerializer(SameCompany, serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_image_url = serializers.SerializerMethodField(read_only=True)
    employee_name = serializers.CharField(source='employee.full_name', read_only=True)

    class Meta:
        model = CourseWishlist
        fields = ['id', 'course', 'course_title', 'course_image_url', 'employee', 'employee_name', 'added_at']
        read_only_fields = ['employee', 'added_at']

    def get_course_image_url(self, obj):
        request = self.context.get('request')
        if obj.course.thumbnail:
            if request:
                return request.build_absolute_uri(obj.course.thumbnail.url)
            return obj.course.thumbnail.url
        return None






