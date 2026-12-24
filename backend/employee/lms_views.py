from datetime import timedelta
from types import SimpleNamespace

from django.db import transaction
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from app.models import Employee, UserRegister
from app.permissions import IsAdminUser, ReadOnlyOrAdmin

from .access import company_id, is_admin, owned
from .models import *
from .performance_views import conflict, my_employee
from .serializers import *
from .utils import issue_certificate_if_eligible, sync_enrollment_progress


class LmsPagination(PageNumberPagination):
    page_size = 10
    max_page_size = 100

    def get_page_size(self, request):
        asked = request.query_params.get('limit') or request.query_params.get('page_size') or ''
        return min(int(asked), self.max_page_size) if asked.isdigit() and int(asked) else self.page_size

    def get_paginated_response(self, data):
        page = self.page
        return Response({
            'count': page.paginator.count, 'next': page.next_page_number() if page.has_next() else None,
            'previous': page.previous_page_number() if page.has_previous() else None,
            'current_page': page.number, 'total_pages': page.paginator.num_pages, 'results': data,
        })


class LmsViewSet(viewsets.ModelViewSet):
    """Company records: everyone reads what they are allowed to, only admins change them."""
    permission_classes = [ReadOnlyOrAdmin]
    filter_backends = [filters.SearchFilter, DjangoFilterBackend]

    @property
    def cid(self):
        return company_id(self.request.user)

    @property
    def me(self):
        return self.request.user.employee_profile

    @property
    def admin(self):
        return is_admin(self.request.user)

    def param(self, name):
        value = self.request.query_params.get(name) or ''
        return value if value.isdigit() else None

    def sender(self):
        return UserRegister.objects.filter(role='admin', company_id=self.cid).first()

    def own(self, qs, field='employee'):
        """Admins get the whole company, everyone else only their own rows."""
        qs = qs.filter(**{f'{field}__company_id': self.cid}) if self.cid else qs.none()
        if self.admin:
            return qs
        return qs.filter(**{field: self.me}) if self.me else qs.none()

    def in_course(self, qs):
        course = self.param('course_id')
        return qs.filter(course_id=course) if course else qs

    def my_courses(self):
        """Courses this person may open: all of the company for admins, else published ones and those they joined."""
        qs = Course.objects.filter(owned(self.request.user))
        return qs if self.admin else qs.filter(Q(status='published') | Q(pk__in=Enrollment.objects.filter(employee=self.me).exclude(status='cancelled').values('course')))


class CourseCategoryViewSet(LmsViewSet):
    serializer_class = CourseCategorySerializer
    pagination_class = LmsPagination
    search_fields = ['name', 'description']

    def get_queryset(self):
        mine = Course.objects.filter(owned(self.request.user))
        return CourseCategory.objects.annotate(courses_count=Count('courses', filter=Q(courses__in=mine))).order_by('name')

    def shared(self, category):
        if category.courses.exclude(owned(self.request.user)).exists():
            raise PermissionDenied('Another company also uses this category, so it can’t be changed.')

    def perform_update(self, serializer):
        self.shared(serializer.instance)
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        self.shared(category)
        n = category.courses.count()
        if n:
            return conflict(f'This category has {n} course{"" if n == 1 else "s"}. Move them to another category first, then delete it.')
        return super().destroy(request, *args, **kwargs)


class EmployeeOptionsAPIView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        people = Employee.objects.filter(company_id=company_id(request.user), is_active=True).order_by('first_name', 'last_name')
        return Response(ReportingManagerSerializer(people, many=True).data)


class CourseViewSet(LmsViewSet):
    serializer_class = CourseSerializer
    pagination_class = LmsPagination
    search_fields = ['title', 'description']
    filterset_fields = ['category', 'difficulty_level', 'status', 'is_compliance']

    def get_queryset(self):
        return self.my_courses().select_related('category').prefetch_related('contents').annotate(enrollments_count=Count('enrollments', distinct=True)).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.me, company_id=self.cid)

    def destroy(self, request, *args, **kwargs):
        n = self.get_object().enrollments.count()
        if n:
            return conflict(f'{n} {"person is" if n == 1 else "people are"} enrolled in this course. Archive it instead, so their progress is kept.')
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=['get'], permission_classes=[IsAdminUser])
    def summary(self, request):
        return Response(Course.objects.filter(owned(request.user)).aggregate(
            total=Count('id'), published=Count('id', filter=Q(status='published')), draft=Count('id', filter=Q(status='draft')), compliance=Count('id', filter=Q(is_compliance=True))))

    @action(detail=True, methods=['get'], url_path='certificate-preview', permission_classes=[IsAdminUser])
    def certificate_preview(self, request, pk=None):
        from app.utils import generate_certificate_pdf
        course = self.get_object()
        sample = SimpleNamespace(full_name='Sample Employee', company=request.user.company or getattr(self.me, 'company', None))
        pdf = generate_certificate_pdf(sample, course, 'CERT-SAMPLE-00000000', timezone.localdate(), request=request)
        response = HttpResponse(pdf.read(), content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="certificate_preview_{course.id}.pdf"'
        return response


class CourseContentViewSet(LmsViewSet):
    serializer_class = CourseContentSerializer

    def get_queryset(self):
        qs = CourseContent.objects.filter(course__in=self.my_courses()).order_by('sequence', 'id')
        course = self.param('course_id')
        return qs.filter(course_id=course) if course else qs


class LearningPathViewSet(LmsViewSet):
    serializer_class = LearningPathSerializer
    search_fields = ['title', 'description']

    def get_queryset(self):
        return LearningPath.objects.filter(created_by__company_id=self.cid).order_by('-id') if self.cid else LearningPath.objects.none()

    def perform_create(self, serializer):
        serializer.save(created_by=my_employee(self.request))


class LearningPathCourseViewSet(LmsViewSet):
    serializer_class = LearningPathCourseSerializer

    def get_queryset(self):
        qs = LearningPathCourse.objects.filter(learning_path__created_by__company_id=self.cid).order_by('sequence', 'id') if self.cid else LearningPathCourse.objects.none()
        path = self.param('learning_path_id')
        return qs.filter(learning_path_id=path) if path else qs


class LearningPathAssignmentViewSet(LmsViewSet):
    serializer_class = LearningPathAssignmentSerializer
    pagination_class = LmsPagination
    search_fields = ['employee__first_name', 'employee__last_name', 'learning_path__title']
    filterset_fields = ['learning_path', 'employee']

    def get_queryset(self):
        return self.own(LearningPathAssignment.objects.select_related('employee__designation', 'employee__department', 'learning_path', 'assigned_by')).order_by('-id')

    def perform_create(self, serializer):
        serializer.save(assigned_by=self.me)


class ComplianceAssignmentViewSet(LmsViewSet):
    serializer_class = ComplianceAssignmentSerializer
    pagination_class = LmsPagination
    search_fields = ['employee__first_name', 'employee__last_name', 'course__title']
    filterset_fields = ['course', 'employee', 'status']

    def get_queryset(self):
        if self.cid:
            ComplianceAssignment.objects.filter(employee__company_id=self.cid, status='pending', due_date__lt=timezone.localdate()).update(status='overdue')
            ComplianceAssignment.objects.filter(employee__company_id=self.cid, status='overdue', due_date__gte=timezone.localdate()).update(status='pending')
        return self.own(ComplianceAssignment.objects.select_related('employee__designation', 'employee__department', 'course')).order_by('-id')

    def perform_update(self, serializer):
        serializer.save(employee=serializer.instance.employee, course=serializer.instance.course)

    @transaction.atomic
    def perform_create(self, serializer):
        employee, course = serializer.validated_data['employee'], serializer.validated_data['course']
        if course.status != 'published':
            raise ValidationError({'detail': 'Publish the course before you assign it.'})
        if ComplianceAssignment.objects.filter(employee=employee, course=course).exists():
            raise ValidationError({'detail': f'{employee.full_name} already has this course.'})
        joined = enroll(employee, course, 'admin', self.me)
        done = joined.status == 'completed'
        row = serializer.save(status='completed' if done else 'pending', completed_at=joined.completed_at or timezone.now() if done else None)
        if not done:
            notify(employee, 'New required training', f'Finish "{course.title}" by {row.due_date:%d %b %Y}. Open it in My learning.', row.id, self.sender())


class CertificateViewSet(LmsViewSet):
    serializer_class = CertificateSerializer
    pagination_class = LmsPagination
    search_fields = ['certificate_name', 'certificate_number', 'employee__first_name', 'employee__last_name']
    filterset_fields = ['employee', 'course', 'status', 'source']

    def get_queryset(self):
        if self.cid:
            Certificate.objects.filter(employee__company_id=self.cid, status='valid', expiry_date__lt=timezone.localdate()).update(status='expired')
        qs = self.own(Certificate.objects.select_related('employee', 'course')).order_by('-issue_date', '-id')
        return qs.filter(employee=self.me) if self.request.query_params.get('mine') == 'true' else qs


class CertificateSignatureViewSet(LmsViewSet):
    serializer_class = CertificateSignatureSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        return CertificateSignature.objects.filter(company_id=self.cid) if self.cid else CertificateSignature.objects.none()

    def perform_create(self, serializer):
        if not self.cid:
            raise ValidationError({'detail': 'Your account is not linked to a company.'})
        if self.get_queryset().exists():
            raise ValidationError({'detail': 'Your company already has a signature. Edit or delete it first.'})
        serializer.save(company_id=self.cid, uploaded_by=self.me)


def enroll(employee, course, how, by=None):
    """Enrol once; a cancelled enrolment is opened again."""
    row, new = Enrollment.objects.get_or_create(employee=employee, course=course, defaults={'enrolled_by': how, 'enrolled_by_employee': by, 'status': 'enrolled'})
    if not new and row.status == 'cancelled':
        row.status = 'enrolled'
        row.save(update_fields=['status'])
        sync_enrollment_progress(row)
    return row


def notify(recipient, title, message, about, sender):
    from notifications.models import UserNotification
    try:
        with transaction.atomic():
            UserNotification.objects.create(recipient=recipient, title=title, message=message, related_object_id=about, sender=sender)
    except Exception:
        pass  # a missing notification must not undo the request itself


def final_status(request):
    return request.admin_status if request.admin_status in ('approved', 'rejected') else request.manager_status


class TrainingRequestViewSet(LmsViewSet):
    serializer_class = TrainingRequestSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = LmsPagination
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']
    search_fields = ['employee__first_name', 'employee__last_name', 'course__title', 'custom_course_title', 'reason']
    filterset_fields = ['employee', 'course', 'manager_status', 'admin_status']

    def get_queryset(self):
        me = self.me
        qs = TrainingRequest.objects.filter(employee__company_id=self.cid).select_related('employee', 'course', 'manager').order_by('-created_at') if self.cid else TrainingRequest.objects.none()
        if not self.admin:
            qs = qs.filter(Q(employee=me) | Q(employee__reporting_manager=me) | Q(manager=me)) if me else qs.none()
        params = self.request.query_params
        if params.get('mine') == 'true':
            qs = qs.filter(employee=me) if me else qs.none()
        if params.get('team') == 'true':
            qs = qs.filter(Q(employee__reporting_manager=me) | Q(manager=me)).exclude(employee=me) if me else qs.none()
        wanted = params.get('status') or params.get('final_status')
        undecided = ~Q(admin_status__in=['approved', 'rejected'])
        if wanted in ('approved', 'rejected'):
            qs = qs.filter(Q(admin_status=wanted) | (undecided & Q(manager_status=wanted)))
        elif wanted == 'pending':
            qs = qs.filter(undecided).exclude(manager_status__in=['approved', 'rejected'])
        budget = (params.get('budget_required') or '').lower()
        return qs.filter(budget_required=budget in ('true', '1', 'yes')) if budget in ('true', '1', 'yes', 'false', '0', 'no') else qs

    def perform_create(self, serializer):
        me, data = my_employee(self.request), serializer.validated_data
        course, title = data.get('course'), (data.get('custom_course_title') or '').strip()
        if not course and not title:
            raise ValidationError({'detail': 'Choose a course or write the name of the training you need.'})
        if course:
            if course.status != 'published':
                raise ValidationError({'detail': 'This course is not open for enrolment.'})
            if Enrollment.objects.filter(employee=me, course=course).exclude(status='cancelled').exists():
                raise ValidationError({'detail': 'You are already enrolled in this course.'})
        undecided = TrainingRequest.objects.filter(employee=me, admin_status='pending', manager_status='pending')
        if (undecided.filter(course=course) if course else undecided.filter(course=None, custom_course_title__iexact=title)).exists():
            raise ValidationError({'detail': 'You already have a request waiting for this training.'})
        budget = bool(data.get('budget_required'))
        row = serializer.save(employee=me, manager=me.reporting_manager, custom_course_title='' if course else title, manager_status='pending', admin_status='pending',
                              manager_remarks='', admin_remarks='', budget_required=budget, budget_status='pending' if budget else 'not_required')
        people = {e.pk: e for e in [me.reporting_manager, *Employee.objects.filter(user__role='admin', user__company_id=self.cid)] if e and e.pk != me.pk}
        for person in people.values():
            notify(person, 'New enrollment request', f'{me.full_name} asked to join "{row.course_title_display}". Approve or reject the request.', row.id, self.sender())

    @transaction.atomic
    def perform_update(self, serializer):
        row = TrainingRequest.objects.select_for_update().get(pk=serializer.instance.pk)
        me, data = self.me, dict(serializer.validated_data)
        fields = {'admin_status', 'admin_remarks', 'budget_required', 'budget_status'} if self.admin else set()
        if me and row.employee_id != me.pk and me.pk in (row.manager_id, row.employee.reporting_manager_id):
            fields |= {'manager_status', 'manager_remarks'}
        if not fields:
            raise PermissionDenied('Only the reporting manager or an admin can decide this request.')
        changes = {k: v for k, v in data.items() if getattr(row, k) != v}
        if set(changes) - fields:
            raise PermissionDenied('You can’t change this part of the request.')
        before = final_status(row)
        if ('manager_status' in changes and before != 'pending') or ('admin_status' in changes and row.admin_status != 'pending'):
            raise ValidationError({'detail': f'This request was already {before}.'})
        if any(changes.get(k) == 'not_required' for k in ('manager_status', 'admin_status')):
            raise ValidationError({'detail': 'Approve or reject the request.'})
        if 'budget_required' in changes and 'budget_status' not in changes:
            changes['budget_status'] = 'pending' if changes['budget_required'] else 'not_required'
        row = serializer.save(**changes)
        after = final_status(row)
        if after == before:
            return
        by = 'admin' if row.admin_status == after else 'manager'
        if row.course:
            if after == 'approved':
                enroll(row.employee, row.course, by, me)
            elif before == 'approved':  # an admin overruled the manager before the course was started
                Enrollment.objects.filter(employee=row.employee, course=row.course, lesson_progress__isnull=True).exclude(status='completed').update(status='cancelled')
        text = 'has been approved. You can open the course in My learning.' if after == 'approved' and row.course else f'has been {after}.'
        notify(row.employee, f'Enrollment {after}', f'Your request for "{row.course_title_display}" {text}', row.id, self.sender())

    def perform_destroy(self, instance):
        mine = self.me and instance.employee_id == self.me.pk and final_status(instance) == 'pending'
        if not (self.admin or mine):
            raise PermissionDenied('You can only withdraw your own request while it is waiting.')
        instance.delete()


class TrainingSessionViewSet(LmsViewSet):
    serializer_class = TrainingSessionSerializer
    pagination_class = LmsPagination
    search_fields = ['title', 'location', 'meeting_link', 'course__title']
    filterset_fields = ['course', 'session_type']

    def get_queryset(self):
        if not self.cid:
            return TrainingSession.objects.none()
        qs = TrainingSession.objects.filter(Q(course__company_id=self.cid) | Q(created_by__company_id=self.cid)).select_related('course').annotate(attendees_count=Count('attendance')).order_by('start_datetime')
        now, when = timezone.now(), self.request.query_params.get('status')
        if when == 'upcoming':
            return qs.filter(end_datetime__gte=now)
        return qs.filter(end_datetime__lt=now) if when in ('past', 'completed') else qs

    def perform_create(self, serializer):
        serializer.save(created_by=my_employee(self.request))


class SessionAttendanceViewSet(LmsViewSet):
    serializer_class = SessionAttendanceSerializer
    search_fields = ['employee__first_name', 'employee__last_name', 'session__title']
    filterset_fields = ['session', 'employee', 'status']

    def get_queryset(self):
        qs = self.own(SessionAttendance.objects.select_related('employee__designation', 'employee__department', 'session')).order_by('employee__first_name', 'id')
        session = self.param('session_id')
        return qs.filter(session_id=session) if session else qs


class AssessmentViewSet(LmsViewSet):
    serializer_class = AssessmentSerializer
    pagination_class = LmsPagination
    search_fields = ['title', 'course__title']
    filterset_fields = ['course', 'assessment_type']

    def get_queryset(self):
        return self.in_course(Assessment.objects.filter(course__in=self.my_courses())).select_related('course').annotate(questions_count=Count('questions', distinct=True), attempts_count=Count('attempts', distinct=True)).order_by('-id')

    def destroy(self, request, *args, **kwargs):
        n = self.get_object().attempts.count()
        if n:
            return conflict(f'This quiz has {n} attempt{"" if n == 1 else "s"}, so it can’t be deleted.')
        return super().destroy(request, *args, **kwargs)


class AssessmentQuestionViewSet(LmsViewSet):
    serializer_class = AssessmentQuestionSerializer

    def get_queryset(self):
        qs = AssessmentQuestion.objects.filter(assessment__course__in=self.my_courses()).order_by('id')
        quiz = self.param('assessment_id')
        return qs.filter(assessment_id=quiz) if quiz else qs


class AssessmentAttemptViewSet(LmsViewSet):
    serializer_class = AssessmentAttemptSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'head', 'options']
    search_fields = ['employee__first_name', 'employee__last_name', 'assessment__title']
    filterset_fields = ['assessment', 'employee', 'is_passed']

    def get_queryset(self):
        qs = self.own(AssessmentAttempt.objects.select_related('employee', 'assessment').prefetch_related('answers__question')).order_by('-started_at')
        quiz = self.param('assessment_id')
        return qs.filter(assessment_id=quiz) if quiz else qs

    def create(self, request, *args, **kwargs):
        """Mark the quiz here. The score never comes from the browser or the app."""
        me = my_employee(request)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        quiz, given = serializer.validated_data['assessment'], request.data.get('answers')
        if not isinstance(given, list):
            raise ValidationError({'detail': 'Update the app to take this quiz.'})
        given = {str(a.get('question')): str(a.get('answer') or '').strip() for a in given if isinstance(a, dict)}
        with transaction.atomic():
            joined = Enrollment.objects.select_for_update().filter(employee=me, course=quiz.course).exclude(status__in=['cancelled', 'waitlisted']).first()
            if not joined:
                raise ValidationError({'detail': 'Join this course before you take its quiz.'})
            total = quiz.course.contents.count()
            if LessonProgress.objects.filter(enrollment=joined, is_completed=True).count() < total:
                raise ValidationError({'detail': 'Finish all lessons before you take this quiz.'})
            past = AssessmentAttempt.objects.filter(employee=me, assessment=quiz)
            if past.filter(is_passed=True).exists():
                raise ValidationError({'detail': 'You have already passed this quiz.'})
            used = past.count()
            if used >= max(quiz.max_attempts, 1):
                raise ValidationError({'detail': 'You have used all your attempts for this quiz.'})
            questions = list(quiz.questions.all())
            if not questions:
                raise ValidationError({'detail': 'This quiz has no questions yet.'})
            same = lambda q: bool(given.get(str(q.pk))) and given[str(q.pk)].casefold() == q.correct_answer.strip().casefold()
            marks, full = sum(q.marks for q in questions if same(q)), sum(q.marks for q in questions)
            score = round(marks * 100 / full) if full else 0
            attempt = AssessmentAttempt.objects.create(assessment=quiz, employee=me, enrollment=joined, attempt_number=used + 1, score=score,
                                                       is_passed=score >= quiz.pass_marks, submitted_at=timezone.now())
            AssessmentAnswer.objects.bulk_create([AssessmentAnswer(attempt=attempt, question=q, answer_text=given.get(str(q.pk), ''), is_correct=same(q), marks_awarded=q.marks if same(q) else 0) for q in questions])
        if attempt.is_passed:
            issue_certificate_if_eligible(joined, request=request)
        return Response(self.get_serializer(attempt).data, status=status.HTTP_201_CREATED)


class AssessmentAnswerViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AssessmentAnswerSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = AssessmentAnswer.objects.filter(attempt__employee__company_id=company_id(user)).select_related('question', 'attempt__assessment').order_by('id')
        if not is_admin(user):
            qs = qs.filter(attempt__employee__user=user)
        attempt = self.request.query_params.get('attempt_id') or ''
        return qs.filter(attempt_id=attempt) if attempt.isdigit() else qs


class AssignmentViewSet(LmsViewSet):
    serializer_class = AssignmentSerializer
    search_fields = ['title', 'course__title']
    filterset_fields = ['course']

    def get_queryset(self):
        return self.in_course(Assignment.objects.filter(course__in=self.my_courses())).select_related('course').annotate(submissions_count=Count('submissions')).order_by('-id')


class AssignmentSubmissionViewSet(LmsViewSet):
    serializer_class = AssignmentSubmissionSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'head', 'options']
    search_fields = ['employee__first_name', 'employee__last_name', 'assignment__title']
    filterset_fields = ['assignment', 'employee', 'status']

    def get_queryset(self):
        qs = self.own(AssignmentSubmission.objects.select_related('employee', 'assignment')).order_by('-submitted_at')
        assignment = self.param('assignment_id')
        return qs.filter(assignment_id=assignment) if assignment else qs

    def handed_in(self, assignment):
        return {'status': 'late' if timezone.now() > assignment.due_date else 'submitted', 'marks_obtained': None, 'trainer_comments': '', 'graded_at': None}

    def perform_create(self, serializer):
        me, assignment = my_employee(self.request), serializer.validated_data['assignment']
        if not serializer.validated_data.get('submitted_file'):
            raise ValidationError({'detail': 'Choose a file to hand in.'})
        if not Enrollment.objects.filter(employee=me, course=assignment.course).exclude(status='cancelled').exists():
            raise ValidationError({'detail': 'Join this course before you hand in work.'})
        if AssignmentSubmission.objects.filter(employee=me, assignment=assignment).exists():
            raise ValidationError({'detail': 'You already handed in this assignment. Replace the file instead.'})
        serializer.save(employee=me, **self.handed_in(assignment))

    def perform_update(self, serializer):
        row, data = serializer.instance, serializer.validated_data
        if self.me and row.employee_id == self.me.pk:
            if row.status == 'graded':
                raise ValidationError({'detail': 'This work has been graded, so the file can’t be replaced.'})
            serializer.save(employee=row.employee, assignment=row.assignment, submitted_file=data.get('submitted_file') or row.submitted_file, **self.handed_in(row.assignment))
            return
        if not self.admin:
            raise PermissionDenied('Only an admin can grade this work.')
        marks = data.get('marks_obtained')
        if marks is not None and not 0 <= marks <= row.assignment.max_marks:
            raise ValidationError({'detail': f'Marks must be between 0 and {row.assignment.max_marks}.'})
        serializer.save(assignment=row.assignment, submitted_file=row.submitted_file, status='resubmit_requested' if data.get('status') == 'resubmit_requested' else 'graded', graded_at=timezone.now())


class EnrollmentViewSet(LmsViewSet):
    serializer_class = EnrollmentSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = LmsPagination
    http_method_names = ['get', 'post', 'delete', 'head', 'options']
    search_fields = ['employee__first_name', 'employee__last_name', 'employee__employee_id', 'employee__email', 'employee__department__department_name', 'course__title']
    filterset_fields = ['course', 'status', 'employee']

    def get_queryset(self):
        qs = self.own(Enrollment.objects.select_related('employee__department', 'course').annotate(
            lessons=Count('course__contents', distinct=True), lessons_done=Count('lesson_progress', filter=Q(lesson_progress__is_completed=True), distinct=True))).order_by('-enrolled_at')
        if not self.admin:
            qs = qs.exclude(status='cancelled')
        return qs.filter(employee=self.me) if self.request.query_params.get('mine') == 'true' else qs

    def perform_create(self, serializer):
        me, course = my_employee(self.request), serializer.validated_data['course']
        if course.status != 'published':
            raise ValidationError({'detail': 'This course is not open for enrolment.'})
        if Enrollment.objects.filter(employee=me, course=course).exclude(status='cancelled').exists():
            raise ValidationError({'detail': 'You are already enrolled in this course.'})
        assigned = ComplianceAssignment.objects.filter(employee=me, course=course).exists() or LearningPathCourse.objects.filter(course=course, learning_path__assignments__employee=me).exists()
        if not (self.admin or assigned):
            raise ValidationError({'detail': 'This course needs approval. Send an enrolment request from the course catalog.'})
        serializer.instance = enroll(me, course, 'self', me)

    def perform_destroy(self, instance):
        if not self.admin:
            raise PermissionDenied('Ask your admin to remove you from this course.')
        instance.delete()


class LessonProgressViewSet(LmsViewSet):
    serializer_class = LessonProgressSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'head', 'options']
    filterset_fields = ['enrollment']

    def get_queryset(self):
        qs, joined = self.own(LessonProgress.objects.all(), 'enrollment__employee').order_by('-id'), self.param('enrollment_id')
        return qs.filter(enrollment_id=joined) if joined else qs

    def perform_create(self, serializer):
        joined, lesson = serializer.validated_data['enrollment'], serializer.validated_data['content']
        if joined.employee.user_id != self.request.user.pk:
            raise PermissionDenied('You can only complete lessons in your own courses.')
        if joined.status in ('cancelled', 'waitlisted') or lesson.course_id != joined.course_id:
            raise ValidationError({'detail': 'This lesson is not part of a course you have joined.'})
        row = serializer.save(is_completed=True, completed_at=timezone.now())
        sync_enrollment_progress(row.enrollment)
        issue_certificate_if_eligible(row.enrollment, request=self.request)


class CourseReviewViewSet(LmsViewSet):
    serializer_class = CourseReviewSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = LmsPagination
    search_fields = ['course__title', 'review_text', 'employee__first_name', 'employee__last_name']
    filterset_fields = ['course', 'rating']

    def get_queryset(self):
        qs = self.own(CourseReview.objects.select_related('course', 'employee')).order_by('-created_at')
        if self.request.query_params.get('mine') == 'true':
            qs = qs.filter(employee=self.me)
        course = self.param('course_id')
        return qs.filter(course_id=course) if course else qs

    def perform_create(self, serializer):
        me, course = my_employee(self.request), serializer.validated_data['course']
        if CourseReview.objects.filter(employee=me, course=course).exists():
            raise ValidationError({'detail': 'You have already reviewed this course.'})
        done = Certificate.objects.filter(employee=me, course=course).exists() or Enrollment.objects.filter(employee=me, course=course, status='completed').exists()
        if not done:
            raise ValidationError({'detail': 'You can review a course after you complete it.'})
        serializer.save(employee=me)

    def perform_update(self, serializer):
        if not self.me or serializer.instance.employee_id != self.me.pk:
            raise PermissionDenied('Only the person who wrote this review can change it.')
        serializer.save(course=serializer.instance.course)


class CourseWishlistViewSet(LmsViewSet):
    serializer_class = CourseWishlistSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = LmsPagination
    http_method_names = ['get', 'post', 'delete', 'head', 'options']
    search_fields = ['course__title', 'course__description', 'course__category__name']
    filterset_fields = ['course']

    def get_queryset(self):
        qs = CourseWishlist.objects.filter(employee=self.me).select_related('course', 'employee').order_by('-added_at') if self.me else CourseWishlist.objects.none()
        category = self.request.query_params.get('category')
        return qs.filter(course__category__name__iexact=category) if category else qs

    def perform_create(self, serializer):
        me, course = my_employee(self.request), serializer.validated_data['course']
        if CourseWishlist.objects.filter(employee=me, course=course).exists():
            raise ValidationError({'detail': 'This course is already in your wishlist.'})
        serializer.save(employee=me)


class LMSDashboardAPIView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        cid, now, today = company_id(request.user), timezone.now(), timezone.localdate()
        courses = Course.objects.filter(owned(request.user))
        enrollments = Enrollment.objects.filter(employee__company_id=cid).exclude(status='cancelled')
        certificates = Certificate.objects.filter(employee__company_id=cid)
        reviews = CourseReview.objects.filter(employee__company_id=cid)
        ComplianceAssignment.objects.filter(employee__company_id=cid, status='pending', due_date__lt=today).update(status='overdue')
        compliance = ComplianceAssignment.objects.filter(employee__company_id=cid)
        requests = TrainingRequest.objects.filter(employee__company_id=cid)
        sessions = TrainingSession.objects.filter(Q(course__company_id=cid) | Q(created_by__company_id=cid))
        pct = lambda part, whole: round(part * 100 / whole, 1) if whole else 0
        total, completed = enrollments.count(), enrollments.filter(status='completed').count()
        undecided = ~Q(admin_status__in=['approved', 'rejected'])
        decided = lambda s: requests.filter(Q(admin_status=s) | (undecided & Q(manager_status=s))).count()

        def split(qs, field, labels, key):
            return [{key: labels.get(r[field], r[field]), 'count': r['count']} for r in qs.order_by().values(field).annotate(count=Count('id')).order_by('-count')]

        months, first = [], today.replace(day=1)
        for _ in range(6):
            months.insert(0, first)
            first = (first - timedelta(days=1)).replace(day=1)

        def by_month(qs, field):
            return {timezone.localtime(r['m']).strftime('%Y-%m'): r['count'] for r in qs.filter(**{f'{field}__isnull': False}).order_by().annotate(m=TruncMonth(field)).values('m').annotate(count=Count('id'))}

        joined, finished, issued = by_month(enrollments, 'enrolled_at'), by_month(enrollments, 'completed_at'), by_month(certificates, 'created_at')
        ratings = {r['course']: r['avg'] for r in reviews.order_by().values('course').annotate(avg=Avg('rating'))}
        top = enrollments.order_by().values('course', 'course__title', 'course__category__name').annotate(n=Count('id'), done=Count('id', filter=Q(status='completed'))).order_by('-n', 'course__title')[:6]
        depts = enrollments.order_by().values('employee__department__department_name').annotate(enrolled=Count('id'), completed=Count('id', filter=Q(status='completed'))).order_by('-enrolled')[:8]
        return Response({
            'summary': {
                'total_courses': courses.count(), 'published_courses': courses.filter(status='published').count(),
                'total_enrollments': total, 'completed_enrollments': completed, 'completion_rate': pct(completed, total),
                'avg_progress': round(enrollments.aggregate(a=Avg('progress_percentage'))['a'] or 0, 1),
                'active_learners': enrollments.order_by().values('employee').distinct().count(),
                'total_certificates': certificates.count(), 'valid_certificates': certificates.filter(status='valid').exclude(expiry_date__lt=today).count(),
                'compliance_completion_rate': pct(compliance.filter(status='completed').count(), compliance.count()),
                'avg_course_rating': round(reviews.aggregate(a=Avg('rating'))['a'] or 0, 2),
                'pending_training_requests': requests.filter(admin_status='pending', manager_status='pending').count(),
            },
            'courses_by_category': [{'name': r['category__name'] or 'Uncategorized', 'count': r['count']} for r in courses.order_by().values('category__name').annotate(count=Count('id')).order_by('-count')],
            'courses_by_difficulty': split(courses, 'difficulty_level', dict(Course.DIFFICULTY_CHOICES), 'level'),
            'enrollment_status_breakdown': split(enrollments, 'status', dict(Enrollment.STATUS_CHOICES), 'status'),
            'monthly_enrollment_trend': [{'month': m.strftime('%b %Y'), 'enrollments': joined.get(m.strftime('%Y-%m'), 0), 'completions': finished.get(m.strftime('%Y-%m'), 0)} for m in months],
            'top_courses': [{'id': r['course'], 'title': r['course__title'], 'category': r['course__category__name'] or 'Uncategorized', 'enrollments': r['n'],
                             'completion_rate': pct(r['done'], r['n']), 'avg_rating': round(ratings.get(r['course']) or 0, 2)} for r in top],
            'department_completion': [{'department': r['employee__department__department_name'] or 'Unassigned', 'enrolled': r['enrolled'], 'completed': r['completed'], 'completion_rate': pct(r['completed'], r['enrolled'])} for r in depts],
            'compliance_status': split(compliance, 'status', dict(ComplianceAssignment.STATUS_CHOICES), 'status'),
            'certificate_trend': [{'month': m.strftime('%b %Y'), 'count': issued.get(m.strftime('%Y-%m'), 0)} for m in months],
            'training_request_funnel': [{'stage': 'Submitted', 'count': requests.count()}, {'stage': 'Approved', 'count': decided('approved')}, {'stage': 'Rejected', 'count': decided('rejected')}],
            'upcoming_sessions': [{'id': s.id, 'title': s.title, 'session_type': s.session_type, 'start_datetime': s.start_datetime, 'registered_count': s.registered}
                                  for s in sessions.filter(start_datetime__gte=now).annotate(registered=Count('attendance')).order_by('start_datetime')[:5]],
        })
