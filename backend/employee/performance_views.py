from collections import defaultdict
from datetime import datetime
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from app.models import Employee
from app.permissions import IsAdminUser, ReadOnlyOrAdmin

from .access import company_id, is_admin, owned
from .models import *
from .scoring import hike_for, missing_roles, perf_score, role_rating
from .serializers import *

AVATAR_COLORS = ['bg-emerald-500', 'bg-indigo-500', 'bg-amber-500', 'bg-teal-500', 'bg-rose-500', 'bg-blue-500', 'bg-purple-500', 'bg-pink-500', 'bg-cyan-500', 'bg-violet-500']
SKILL_POINTS = {'beginner': 2.0, 'intermediate': 3.5, 'advanced': 4.25, 'expert': 5.0}
COURSE_LEVELS = {'beginner': 'beginner', 'intermediate': 'intermediate', 'advanced': 'expert'}
STATUS_ORDER = {'submitted_self': 1, 'submitted_manager': 2, 'completed': 3}
DEADLINES = {'self': ('self_appraisal_deadline', 'Self appraisal'), 'peer': ('peer_deadline', 'Peer appraisal'), 'manager': ('manager_eval_deadline', 'Manager evaluation')}
BOXES = {
    ('Low', 'Low'): 'Risk', ('Low', 'Medium'): 'Inconsistent Player', ('Low', 'High'): 'Potential Gem',
    ('Medium', 'Low'): 'Average Performer', ('Medium', 'Medium'): 'Core Player', ('Medium', 'High'): 'High Potential',
    ('High', 'Low'): 'Solid Performer', ('High', 'Medium'): 'High Performer', ('High', 'High'): 'Star Performer',
}


def conflict(message):
    return Response({'detail': message}, status=status.HTTP_409_CONFLICT)


def full_name(e):
    return (f'{e.first_name or ""} {e.last_name or ""}'.strip() or f'Employee #{e.pk}') if e else None


def initials(e):
    return ((e.first_name or '')[:1] + (e.last_name or '')[:1]).upper() or '?'


def dept_name(e):
    return e.department.department_name if e.department else None


def desig_name(e):
    return e.designation.designation_name if e.designation else None


def photo_url(request, e):
    return request.build_absolute_uri(e.photo.url) if e.photo else None


def my_employee(request):
    me = request.user.employee_profile
    if not me:
        raise PermissionDenied('Your account has no employee profile.')
    return me


def staff(request):
    """Active employees of the signed-in person's company who can be reviewed."""
    return Employee.objects.filter(company_id=company_id(request.user), is_active=True, user__role='employee').select_related('department', 'designation')


def int_param(request, name, default):
    try:
        return max(1, int(request.query_params.get(name) or default))
    except ValueError:
        return default


def mean(values):
    values = [float(v) for v in values if v is not None]
    return sum(values) / len(values) if values else None


def blend(*pairs):
    """Weighted average of the scores that exist."""
    pairs = [(s, w) for s, w in pairs if s is not None]
    return sum(s * w for s, w in pairs) / sum(w for _, w in pairs) if pairs else None


def band(score):
    return 'Low' if score < 2.5 else 'High' if score >= 4 else 'Medium'


def score_people(employees):
    """Performance and potential (0 to 5) for each employee, with the parts they are made of."""
    ids = [e.pk for e in employees]
    group = lambda rows, key: {k: [r for r in rows if key(r) == k] for k in {key(r) for r in rows}}
    evals = group(list(AppraisalEvaluation.objects.filter(employee_id__in=ids).select_related('cycle')), lambda r: r.employee_id)
    kras = group(list(KRAEvaluation.objects.filter(employee_kra__employee_id__in=ids).select_related('employee_kra__kra_master')), lambda r: r.employee_kra.employee_id)
    notes = group(list(ContinuousFeedback.objects.filter(receiver_id__in=ids, rating__isnull=False)), lambda r: r.receiver_id)
    skills = group(list(EmployeeSkill.objects.filter(employee_id__in=ids).select_related('skill')), lambda r: r.employee_id)
    out = {}
    for e in employees:
        ev, kr, fb, sk = evals.get(e.pk, []), kras.get(e.pk, []), notes.get(e.pk, []), skills.get(e.pk, [])
        weight = sum(k.employee_kra.weightage for k in kr)
        kra = sum(float(k.score) * k.employee_kra.weightage for k in kr) / weight if weight else mean(k.score for k in kr)
        rated = [(x, x.hr_overall_rating or x.manager_overall_rating) for x in ev if x.hr_overall_rating or x.manager_overall_rating]
        own = [f for f in fb if f.sender_id == e.pk]
        others = [f for f in fb if f.sender_id != e.pk]
        boss = [f for f in others if f.sender_id == e.reporting_manager_id]
        level = lambda s: SKILL_POINTS.get((s.proficiency_level or '').lower(), 3.0)
        appraisal, peers, skill = mean(r for _, r in rated), mean(f.rating for f in others), mean(level(s) for s in sk)
        self_rating, self_note, manager = mean(x.self_overall_rating for x in ev), mean(f.rating for f in own), mean(f.rating for f in boss)
        performance = blend((kra, .5), (appraisal, .3), (peers, .2))
        potential = blend((skill, .4), (blend((self_rating, .6), (self_note, .4)), .2), (manager, .2), (kra, .2))
        part = lambda score, w, items: {'score': round(score, 2) if score is not None else None, 'weight': w, 'items': items}
        cycle = lambda x: x.cycle.name if x.cycle else 'General'
        note = lambda f: {'type': f.get_category_display(), 'rating': f.rating, 'text': f.feedback_text[:80]}
        p, q = band(performance or 0), band(potential or 0)
        out[e.pk] = {
            'has_scores': performance is not None or potential is not None,
            'performance_score': round(performance or 0, 2), 'potential_score': round(potential or 0, 2),
            'performance_label': p, 'potential_label': q,
            'box_title': BOXES[(p, q)] if performance is not None or potential is not None else 'Not rated yet',
            'perf_breakdown': {
                'kra': part(kra, 50, [{'title': k.employee_kra.kra_master.title, 'score': float(k.score), 'weightage': k.employee_kra.weightage, 'remarks': k.remarks} for k in kr]),
                'appraisal': part(appraisal, 30, [{'cycle': cycle(x), 'rating': float(r), 'source': 'HR' if x.hr_overall_rating else 'Manager'} for x, r in rated]),
                'feedback': part(peers, 20, [{'type': f.get_category_display(), 'rating': f.rating} for f in others]),
            },
            'pot_breakdown': {
                'skills': part(skill, 40, [{'name': s.skill.name, 'level': s.proficiency_level, 'mapped': level(s)} for s in sk]),
                'self_appraisal': part(self_rating, 12, [{'cycle': cycle(x), 'rating': float(x.self_overall_rating)} for x in ev if x.self_overall_rating is not None]),
                'self_feedback': part(self_note, 8, [note(f) for f in own]),
                'manager_feedback': part(manager, 20, [note(f) for f in boss]),
                'kra_review': part(kra, 20, [{'title': k.employee_kra.kra_master.title, 'score': float(k.score)} for k in kr]),
            },
        }
    return out


def skill_rows(employee):
    """Skills entered for the employee plus the ones their valid certificates prove."""
    rows = [{'id': s.id, 'skill_name': s.skill.name, 'category': s.skill.category or '', 'proficiency_level': s.proficiency_level, 'approval_status': s.approval_status, 'source': 'manual'}
            for s in EmployeeSkill.objects.filter(employee=employee).select_related('skill')]
    seen = {r['skill_name'].lower() for r in rows}
    for c in Certificate.objects.filter(employee=employee, status='valid').exclude(expiry_date__lt=timezone.localdate()).select_related('course__category'):
        name = c.certificate_name or (c.course.title if c.course else '')
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        rows.append({'id': -c.id, 'skill_name': name, 'category': c.course.category.name if c.course and c.course.category else 'Certificate',
                     'proficiency_level': COURSE_LEVELS.get(c.course.difficulty_level if c.course else '', 'intermediate'), 'approval_status': 'approved', 'source': 'certificate'})
    return rows


class AllEmployeesAPIView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        qs = staff(request)
        departments = sorted({d for d in qs.values_list('department__department_name', flat=True) if d})
        search, dept = (request.query_params.get(k, '').strip() for k in ('search', 'department'))
        for word in search.split():
            qs = qs.filter(Q(first_name__icontains=word) | Q(last_name__icontains=word) | Q(employee_id__icontains=word) | Q(designation__designation_name__icontains=word))
        if dept:
            qs = qs.filter(department__department_name__iexact=dept)
        qs = qs.order_by('first_name', 'last_name', 'id')
        row = lambda e: {
            'id': e.id, 'employee_id': e.employee_id or '', 'first_name': e.first_name, 'last_name': e.last_name, 'full_name': full_name(e),
            'department': e.department_id, 'department_name': dept_name(e) or '', 'designation_name': desig_name(e) or '',
            'photo': photo_url(request, e), 'avatarBg': AVATAR_COLORS[e.id % len(AVATAR_COLORS)], 'initials': initials(e),
        }
        if not (request.query_params.get('page') or request.query_params.get('page_size')):
            return Response([row(e) for e in qs])
        from django.core.paginator import Paginator
        pages = Paginator(qs, min(int_param(request, 'page_size', 10), 100))
        return Response({'results': [row(e) for e in pages.get_page(int_param(request, 'page', 1))], 'total_pages': pages.num_pages,
                         'total_records': pages.count, 'departments': departments})


class MultiRaterMappingViewSet(viewsets.ModelViewSet):
    serializer_class = MultiRaterMappingSerializer
    permission_classes = [ReadOnlyOrAdmin]

    def get_queryset(self):
        qs = MultiRaterMapping.objects.filter(employee__company_id=company_id(self.request.user)).select_related(
            'employee__designation', 'employee__department', 'reviewer__designation', 'cycle').order_by('-id')
        if not is_admin(self.request.user):
            qs = qs.filter(reviewer=self.request.user.employee_profile)
        for name in ('employee_id', 'reviewer_id', 'cycle_id'):
            value = self.request.query_params.get(name)
            if value and value.isdigit():
                qs = qs.filter(**{name: value})
        return qs

    def perform_create(self, serializer):
        cycle = serializer.validated_data.get('cycle') or active_cycle(self.request)
        if not cycle:
            raise ValidationError({'detail': 'Start an appraisal cycle first, then choose reviewers.'})
        if cycle.status not in ('draft', 'active'):
            raise ValidationError({'detail': 'This cycle has finished. Choose an open cycle.'})
        if MultiRaterMapping.objects.filter(employee=serializer.validated_data['employee'], reviewer=serializer.validated_data['reviewer'], cycle=cycle).exists():
            raise ValidationError({'detail': 'This person already reviews the employee in this cycle.'})
        serializer.save(cycle=cycle, status='nominated')

    def destroy(self, request, *args, **kwargs):
        m = self.get_object()
        if AppraisalAnswer.objects.filter(evaluation__employee=m.employee, evaluation__cycle=m.cycle, submitted_by=m.reviewer, question__role_type='peer').exists():
            return conflict('This reviewer has already sent their feedback, so they can’t be removed.')
        return super().destroy(request, *args, **kwargs)


class EmployeePerformanceProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, emp_id):
        employee = get_object_or_404(Employee.objects.select_related('department', 'designation', 'reporting_manager'), id=emp_id, company_id=company_id(request.user))
        if employee.user_id != request.user.pk and not is_admin(request.user):
            raise PermissionDenied('You can only open your own performance profile.')
        raw = [request.query_params.get(k, '').strip() for k in ('start_date', 'end_date')]
        try:
            start, end = (parse_date(r) if r else None for r in raw)
        except ValueError:
            raise ValidationError({'detail': 'Enter valid dates.'})

        def between(qs, field):
            if start:
                qs = qs.filter(**{f'{field}__gte': start})
            return qs.filter(**{f'{field}__lte': end}) if end else qs

        day = lambda d: d.strftime('%Y-%m-%d') if d else None
        num = lambda v: float(v) if v is not None else None
        evaluations = between(AppraisalEvaluation.objects.filter(employee=employee), 'cycle__start_date').select_related('cycle').prefetch_related('answers__question').order_by('-cycle__start_date')
        return Response({
            'employee_details': {
                'id': employee.id, 'employee_id': employee.employee_id, 'first_name': employee.first_name, 'last_name': employee.last_name, 'full_name': full_name(employee),
                'department_name': dept_name(employee), 'designation_name': desig_name(employee), 'reporting_manager_name': full_name(employee.reporting_manager),
                'photo': photo_url(request, employee), 'initials': initials(employee), 'avatarBg': 'bg-teal-500',
            },
            'kras': [{'id': k.id, 'kra_name': k.kra_master.title, 'weightage': k.weightage, 'target_description': k.target_description, 'created_at': day(k.created_at)}
                     for k in between(EmployeeKRA.objects.filter(employee=employee), 'created_at__date').select_related('kra_master')],
            'skills': skill_rows(employee),
            'certificates': [{
                'id': c.id, 'certificate_name': c.certificate_name, 'course_name': c.course.title if c.course else None, 'issuing_authority': c.issuing_authority,
                'source': c.get_source_display(), 'certificate_number': c.certificate_number,
                'certificate_file': request.build_absolute_uri(c.certificate_file.url) if c.certificate_file else None,
                'issue_date': day(c.issue_date), 'expiry_date': day(c.expiry_date), 'status': c.get_status_display(),
            } for c in Certificate.objects.filter(employee=employee).select_related('course')],
            'evaluations': [{
                'id': ev.id, 'cycle_name': ev.cycle.name, 'cycle_start': day(ev.cycle.start_date), 'cycle_end': day(ev.cycle.end_date),
                'self_rating': num(ev.self_overall_rating), 'manager_rating': num(ev.manager_overall_rating),
                'final_rating': num(ev.hr_overall_rating or ev.manager_overall_rating), 'status': ev.status,
                'answers': [{'id': a.id, 'question': a.question_id, 'question_text': a.question.question_text, 'question_type': a.question.question_type,
                             'max_score': a.question.max_score, 'role_type': a.question.role_type, 'rating_score': num(a.rating_score), 'comment': a.comment} for a in ev.answers.all()],
            } for ev in evaluations],
            'feedbacks': [{'id': f.id, 'feedback_type': f.get_category_display(), 'feedback_text': f.feedback_text, 'rating': f.rating,
                           'given_by_name': full_name(f.sender), 'created_at': timezone.localtime(f.created_at).strftime('%Y-%m-%d %H:%M')}
                          for f in between(ContinuousFeedback.objects.filter(receiver=employee), 'created_at__date').select_related('sender')],
            'date_range': {'start': raw[0] or None, 'end': raw[1] or None},
            'nine_box': score_people([employee])[employee.pk],
        })


class MyPerformanceDashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        me = my_employee(request)
        num = lambda v: float(v) if v is not None else None
        when = lambda d, f='%Y-%m-%d %H:%M': timezone.localtime(d).strftime(f) if d else None
        kras = [{'id': k.id, 'kra_name': k.kra_master.title, 'weightage': k.weightage, 'target_description': k.target_description}
                for k in EmployeeKRA.objects.filter(employee=me).select_related('kra_master')]
        skills = skill_rows(me)
        evaluations = [{'id': ev.id, 'cycle_name': ev.cycle.name, 'self_rating': num(ev.self_overall_rating), 'manager_rating': num(ev.manager_overall_rating),
                        'final_rating': num(ev.hr_overall_rating or ev.manager_overall_rating), 'status': ev.status, 'self_appraisal_deadline': when(ev.cycle.self_appraisal_deadline)}
                       for ev in AppraisalEvaluation.objects.filter(employee=me).select_related('cycle').order_by('-id')]
        note = lambda f: {'id': f.id, 'feedback_type': f.get_category_display(), 'feedback_text': f.feedback_text, 'rating': f.rating, 'created_at': when(f.created_at)}
        received = [{**note(f), 'given_by_name': full_name(f.sender)} for f in ContinuousFeedback.objects.filter(receiver=me).select_related('sender')]
        given = [{**note(f), 'receiver_name': full_name(f.receiver), 'visibility': f.visibility} for f in ContinuousFeedback.objects.filter(sender=me).select_related('receiver')]
        box = {k: v for k, v in score_people([me])[me.pk].items() if not k.endswith('_breakdown')}
        current = next((e for e in evaluations if e['status'] != 'completed'), evaluations[0] if evaluations else None)
        return Response({
            'summary': {
                'kras_count': len(kras), 'total_kra_weightage': sum(k['weightage'] for k in kras), 'skills_count': len(skills),
                'feedbacks_received_count': len(received), 'feedbacks_provided_count': len(given),
                'active_appraisal_status': current['status'] if current else 'No active cycle', 'active_appraisal_cycle': current['cycle_name'] if current else None,
                'performance_label': box['performance_label'], 'potential_label': box['potential_label'], 'box_title': box['box_title'],
            },
            'kras': kras, 'skills': skills, 'evaluations': evaluations, 'feedbacks_received': received, 'feedbacks_provided': given, 'nine_box': box,
        })


class PerformanceDashboardAPIView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        qs = staff(request)
        options = lambda field: sorted({v for v in qs.values_list(field, flat=True) if v})
        departments, designations = options('department__department_name'), options('designation__designation_name')
        search, dept, desig = (request.query_params.get(k, '').strip() for k in ('search', 'department', 'designation'))
        people = qs
        for word in search.split():
            people = people.filter(Q(first_name__icontains=word) | Q(last_name__icontains=word) | Q(designation__designation_name__icontains=word))
        if dept:
            people = people.filter(department__department_name__iexact=dept)
        if desig:
            people = people.filter(designation__designation_name__iexact=desig)
        people = list(people.order_by('first_name', 'last_name', 'id'))
        scores = score_people(people)
        return Response({
            'employees': [{
                'id': e.id, 'name': full_name(e), 'initials': initials(e), 'avatarBg': AVATAR_COLORS[e.id % len(AVATAR_COLORS)],
                'designation': desig_name(e) or '', 'department': dept_name(e) or '', 'has_scores': scores[e.pk]['has_scores'],
                'performance': scores[e.pk]['performance_label'].lower(), 'potential': scores[e.pk]['potential_label'].lower(),
                'performanceScore': round(scores[e.pk]['performance_score'] * 20, 1), 'potentialScore': round(scores[e.pk]['potential_score'] * 20, 1),
            } for e in people],
            'departments': departments, 'designations': designations,
        })


class CompanyLibrary(viewsets.ModelViewSet):
    """A list every employee of the company can read and only its admins can change."""
    permission_classes = [ReadOnlyOrAdmin]

    def perform_create(self, serializer):
        serializer.save(company_id=company_id(self.request.user))


class KRAMasterViewSet(CompanyLibrary):
    serializer_class = KRAMasterSerializer

    def get_queryset(self):
        qs = KRAMaster.objects.filter(owned(self.request.user)).prefetch_related('departments').order_by('title')
        dept = self.request.query_params.get('department')
        return qs.filter(departments__id=dept).distinct() if dept and dept.isdigit() else qs

    def destroy(self, request, *args, **kwargs):
        n = self.get_object().employee_linkages.count()
        if n:
            return conflict(f'This KRA is assigned to {n} {"person" if n == 1 else "people"}. Make it inactive instead, so their reviews are kept.')
        return super().destroy(request, *args, **kwargs)


class KPIMasterViewSet(CompanyLibrary):
    serializer_class = KPIMasterSerializer

    def get_queryset(self):
        qs = KPIMaster.objects.filter(owned(self.request.user)).prefetch_related('departments').select_related('kra_master').order_by('name')
        dept, kra = (self.request.query_params.get(k) for k in ('department', 'kra_master'))
        if dept and dept.isdigit():
            qs = qs.filter(departments__id=dept).distinct()
        return qs.filter(kra_master_id=kra) if kra and kra.isdigit() else qs


class ContinuousFeedbackViewSet(viewsets.ModelViewSet):
    serializer_class = ContinuousFeedbackSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        qs = ContinuousFeedback.objects.filter(receiver__company_id=company_id(user)).select_related('sender', 'receiver')
        me = user.employee_profile
        if not is_admin(user):
            # A manager sees what others wrote to their team only when it was not marked private.
            qs = qs.filter(Q(receiver=me) | Q(sender=me) | (Q(receiver__reporting_manager=me) & ~Q(visibility='private'))) if me else qs.none()
        if params.get('mine') == 'true':
            qs = qs.filter(receiver=me) if me else qs.none()
        elif (params.get('receiver') or '').isdigit():
            qs = qs.filter(receiver_id=params['receiver'])
        if (params.get('sender') or '').isdigit():
            qs = qs.filter(sender_id=params['sender'])
        return qs.filter(category=params['category']) if params.get('category') else qs

    @action(detail=False, methods=['get'])
    def my_reportees(self, request):
        me = request.user.employee_profile
        people = Employee.objects.filter(reporting_manager=me, is_active=True).select_related('designation', 'department').order_by('first_name') if me else []
        return Response([{'id': e.id, 'name': full_name(e), 'initials': initials(e), 'designation': desig_name(e) or '', 'department': dept_name(e) or ''} for e in people])

    def perform_create(self, serializer):
        serializer.save(sender=my_employee(self.request), acknowledged=False)

    def perform_update(self, serializer):
        user, note, data = self.request.user, serializer.instance, serializer.validated_data
        me = user.employee_profile
        if me and note.receiver_id == me.pk and note.sender_id != me.pk:
            allowed = {'acknowledged'}
        elif is_admin(user) or (me and note.sender_id == me.pk):
            allowed = {'feedback_text', 'category', 'rating', 'visibility', *(['acknowledged'] if is_admin(user) else [])}
        else:
            allowed = set()
        if any(k not in allowed and getattr(note, k) != v for k, v in data.items()):
            raise PermissionDenied('You can acknowledge this feedback, but only its writer can change it.' if 'acknowledged' in allowed and len(allowed) == 1 else 'You can’t change this feedback.')
        serializer.save()

    def perform_destroy(self, instance):
        me = self.request.user.employee_profile
        own = me and instance.sender_id == me.pk
        if not (own or (is_admin(self.request.user) and not (me and instance.receiver_id == me.pk))):
            raise PermissionDenied('Only the person who wrote this feedback can delete it.')
        instance.delete()


class EmployeeKRAViewSet(viewsets.ModelViewSet):
    serializer_class = EmployeeKRASerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        qs = EmployeeKRA.objects.filter(employee__company_id=company_id(user)).select_related(
            'employee__designation', 'employee__department', 'kra_master', 'reviewer', 'evaluation').order_by('id')
        if not is_admin(user):
            me = user.employee_profile
            qs = qs.filter(Q(employee=me) | Q(reviewer=me) | Q(employee__reporting_manager=me)) if me else qs.none()
        for name in ('employee_id', 'reviewer_id'):
            if (params.get(name) or '').isdigit():
                qs = qs.filter(**{name: params[name]})
        return qs

    def perform_create(self, serializer):
        if is_admin(self.request.user):
            serializer.save()
            return
        me = my_employee(self.request)
        if serializer.validated_data['employee'].pk != me.pk:
            raise PermissionDenied('You can only add KRAs for yourself.')
        serializer.save(reviewer=me.reporting_manager, self_mapped=True)

    def perform_update(self, serializer):
        if not is_admin(self.request.user):
            raise PermissionDenied('Only an admin can change an assigned KRA.')
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        kra = self.get_object()
        if not is_admin(request.user):
            if kra.employee.user_id != request.user.pk or not kra.self_mapped:
                raise PermissionDenied('This KRA was assigned to you. Ask your admin to remove it.')
            if getattr(kra, 'evaluation', None):
                return conflict('This KRA has already been scored, so it can’t be removed.')
        return super().destroy(request, *args, **kwargs)


class KRAEvaluationViewSet(viewsets.ModelViewSet):
    serializer_class = KRAEvaluationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        qs = KRAEvaluation.objects.filter(employee_kra__employee__company_id=company_id(user)).select_related(
            'employee_kra__employee', 'employee_kra__kra_master', 'employee_kra__reviewer').order_by('-id')
        if not is_admin(user):
            me = user.employee_profile
            qs = qs.filter(Q(employee_kra__employee=me) | Q(employee_kra__reviewer=me) | Q(employee_kra__employee__reporting_manager=me)) if me else qs.none()
        for name in ('employee_id', 'reviewer_id'):
            if (params.get(name) or '').isdigit():
                qs = qs.filter(**{f'employee_kra__{name}': params[name]})
        return qs

    def check_can_score(self, kra):
        user = self.request.user
        if kra.employee.user_id == user.pk:
            raise PermissionDenied('You can’t score your own KRA. Your reviewer does that.')
        me = user.employee_profile
        if not (is_admin(user) or (me and me.pk in (kra.reviewer_id, kra.employee.reporting_manager_id))):
            raise PermissionDenied('Only the reviewer of this KRA or an admin can score it.')

    def create(self, request, *args, **kwargs):
        # One score per KRA: sending it again updates the score.
        raw = str(request.data.get('employee_kra') or '')
        existing = self.get_queryset().filter(employee_kra_id=raw).first() if raw.isdigit() else None
        serializer = self.get_serializer(existing, data=request.data, partial=bool(existing))
        serializer.is_valid(raise_exception=True)
        self.check_can_score(existing.employee_kra if existing else serializer.validated_data['employee_kra'])
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK if existing else status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        self.check_can_score(serializer.instance.employee_kra)
        serializer.save(employee_kra=serializer.instance.employee_kra)

    def perform_destroy(self, instance):
        self.check_can_score(instance.employee_kra)
        instance.delete()


def active_cycle(request, pk=None):
    qs = AppraisalCycle.objects.filter(owned(request.user))
    if pk:
        return get_object_or_404(qs, pk=pk) if str(pk).isdigit() else None
    return qs.filter(status='active').order_by('-start_date', '-id').first()


def check_open(cycle, role, employee):
    if cycle.status != 'active':
        raise ValidationError({'detail': 'This appraisal cycle is not open.'})
    if role not in DEADLINES:
        return
    field, label = DEADLINES[role]
    deadline, now = getattr(cycle, field), timezone.now()
    if not deadline or now <= deadline:
        return
    if not AppraisalExtension.objects.filter(cycle=cycle, employee=employee, status='approved', original_deadline=deadline, extended_deadline__gt=now).exists():
        when = timezone.localtime(deadline).strftime('%d %b %Y, %I:%M %p')
        raise ValidationError({'detail': f'{label} closed on {when}. Ask HR for an extension.'})


def save_ratings(evaluation, role, reviewer, answers, complete=True):
    """Check and store one person's answers. `complete` means every question of the role must be answered."""
    questions = {q.pk: q for q in AppraisalQuestion.objects.filter(cycle=evaluation.cycle, role_type=role)}
    if not questions:
        raise ValidationError({'detail': 'This cycle has no questions for this review yet.'})
    if not isinstance(answers, list):
        raise ValidationError({'detail': 'Send the answers as a list.'})
    rows = {}
    for a in answers:
        q = questions.get(int(a['question_id'])) if isinstance(a, dict) and str(a.get('question_id')).isdigit() else None
        if not q:
            raise ValidationError({'detail': 'One of the questions does not belong to this review. Reload the page.'})
        rating = a.get('rating_score')
        if rating is not None:
            low, high = (0, 1) if q.question_type == 'yes_no' else (1, q.max_score or 5)
            try:
                rating = Decimal(str(rating))
            except ArithmeticError:
                rating = None
            if rating is None or rating != int(rating) or not low <= rating <= high:
                raise ValidationError({'detail': f'Choose a rating from {low} to {high} for: {q.question_text}'})
            rating = int(rating)
        rows[q] = (rating, str(a.get('comment') or ''))
    if complete and (len(rows) < len(questions) or any(r is None for r, _ in rows.values())):
        raise ValidationError({'detail': 'Answer every question before you submit.'})
    for q, (rating, comment) in rows.items():
        AppraisalAnswer.objects.update_or_create(evaluation=evaluation, question=q, submitted_by=reviewer, defaults={'rating_score': rating, 'comment': comment})


def finish_role(evaluation, role):
    """Recalculate the role's rating (out of 5) and move the status forward, never back."""
    fields = []
    if role in ('self', 'manager', 'hr'):
        setattr(evaluation, f'{role}_overall_rating', role_rating(evaluation.answers.filter(question__role_type=role).select_related('question'), role))
        fields.append(f'{role}_overall_rating')
    new = {'self': 'submitted_self', 'manager': 'submitted_manager', 'hr': 'completed'}.get(role)
    if new and STATUS_ORDER[new] > STATUS_ORDER.get(evaluation.status, 0):
        evaluation.status = new
        fields.append('status')
    if fields:
        evaluation.save(update_fields=fields)


def lock_evaluation(employee, cycle):
    Employee.objects.select_for_update(of=('self',)).get(pk=employee.pk)
    evaluation = AppraisalEvaluation.objects.filter(employee=employee, cycle=cycle).order_by('id').first()
    evaluation = evaluation or AppraisalEvaluation.objects.create(employee=employee, cycle=cycle, manager=employee.reporting_manager)
    if evaluation.hike_applied_at:
        raise ValidationError({'detail': 'The salary change for this appraisal has been applied, so it is closed.'})
    return evaluation


def submitted(evaluation, role, reviewer):
    if role in ('self', 'manager', 'hr'):
        return getattr(evaluation, f'{role}_overall_rating') is not None
    return evaluation.answers.filter(question__role_type=role, submitted_by=reviewer).exists()


class AppraisalExtensionViewSet(viewsets.ModelViewSet):
    serializer_class = AppraisalExtensionSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        qs = AppraisalExtension.objects.filter(employee__company_id=company_id(user)).select_related('cycle', 'employee__designation', 'employee__department', 'requester').order_by('-id')
        if not is_admin(user):
            qs = qs.filter(employee__user=user)
        for name in ('cycle', 'employee'):
            if (params.get(name) or '').isdigit():
                qs = qs.filter(**{f'{name}_id': params[name]})
        return qs.filter(status=params['status']) if params.get('status') else qs

    def perform_create(self, serializer):
        data, admin = serializer.validated_data, is_admin(self.request.user)
        employee = data['employee'] if admin else my_employee(self.request)
        cycle, asked, until = data['cycle'], data['original_deadline'], data['extended_deadline']
        if cycle.status == 'completed' or cycle.status == 'closed':
            raise ValidationError({'detail': 'This cycle has finished, so its deadlines can’t be extended.'})
        # The form sends a day; the extension only works when it names the cycle's exact deadline.
        real = [getattr(cycle, f) for f, _ in DEADLINES.values() if getattr(cycle, f)]
        match = next((d for d in real if d == asked), None) or next((d for d in real if timezone.localdate(d) == timezone.localdate(asked)), None)
        if not match:
            raise ValidationError({'detail': 'Choose one of this cycle’s deadlines.'})
        if until <= match or until <= timezone.now():
            raise ValidationError({'detail': 'The new deadline must be later than the current one, and in the future.'})
        if not admin and timezone.localdate(until) > cycle.end_date:
            raise ValidationError({'detail': f'The new deadline can’t be after the cycle ends on {cycle.end_date:%d %b %Y}.'})
        same = AppraisalExtension.objects.filter(cycle=cycle, employee=employee, original_deadline=match, status='pending')
        if admin:
            same.update(status='rejected')
        elif same.exists():
            raise ValidationError({'detail': 'You already have a request waiting for this deadline.'})
        serializer.save(employee=employee, requester=self.request.user.employee_profile or employee, original_deadline=match, status='approved' if admin else 'pending')

    def partial_update(self, request, *args, **kwargs):
        raise PermissionDenied('Approve or reject the request instead.')

    def perform_destroy(self, instance):
        if not is_admin(self.request.user) and instance.status != 'pending':
            raise PermissionDenied('This request has been decided, so it can’t be withdrawn.')
        instance.delete()

    def decide(self, request, result):
        if not is_admin(request.user):
            raise PermissionDenied('Only an admin can decide extension requests.')
        with transaction.atomic():
            ext = get_object_or_404(self.get_queryset().select_for_update(of=('self',)), pk=self.kwargs['pk'])
            if ext.status != 'pending':
                return conflict(f'This request was already {ext.status}.')
            if result == 'approved' and ext.extended_deadline <= timezone.now():
                raise ValidationError({'detail': 'The requested deadline has already passed. Reject it and give a new extension.'})
            ext.status = result
            ext.save(update_fields=['status'])
        return Response(self.get_serializer(ext).data)

    @action(detail=True, methods=['patch'])
    def approve(self, request, pk=None):
        return self.decide(request, 'approved')

    @action(detail=True, methods=['patch'])
    def reject(self, request, pk=None):
        return self.decide(request, 'rejected')


class SalaryHikeConfigViewSet(viewsets.ModelViewSet):
    serializer_class = SalaryHikeConfigSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        cycles = AppraisalCycle.objects.filter(owned(self.request.user))
        qs = SalaryHikeConfig.objects.filter(cycle__in=cycles).select_related('cycle').order_by('cycle_id', 'min_rating')
        cycle = self.request.query_params.get('cycle')
        return qs.filter(cycle_id=cycle) if cycle and cycle.isdigit() else qs


class AppraisalCycleViewSet(CompanyLibrary):
    serializer_class = AppraisalCycleSerializer

    def get_queryset(self):
        per_role = {f'{r}_count': Count('questions', filter=Q(questions__role_type=r)) for r in ('self', 'manager', 'peer', 'hr')}
        qs = AppraisalCycle.objects.filter(owned(self.request.user)).annotate(question_count=Count('questions'), **per_role).order_by('-id')
        return qs if is_admin(self.request.user) else qs.exclude(status='draft')

    def destroy(self, request, *args, **kwargs):
        n = self.get_object().evaluations.count()
        if n:
            return conflict(f'This cycle holds {n} appraisal{"" if n == 1 else "s"}. Mark it completed instead, so they are kept.')
        return super().destroy(request, *args, **kwargs)


class AppraisalQuestionViewSet(viewsets.ModelViewSet):
    serializer_class = AppraisalQuestionSerializer
    permission_classes = [ReadOnlyOrAdmin]

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        cycles = AppraisalCycle.objects.filter(owned(user))
        qs = AppraisalQuestion.objects.filter(cycle__in=cycles).select_related('cycle').order_by('id')
        if not is_admin(user):
            qs = qs.exclude(role_type='hr').exclude(cycle__status='draft')
        if (params.get('cycle') or '').isdigit():
            qs = qs.filter(cycle_id=params['cycle'])
        return qs.filter(role_type=params['role_type']) if params.get('role_type') else qs

    def perform_create(self, serializer):
        cycle, role = serializer.validated_data['cycle'], serializer.validated_data.get('role_type', 'self')
        if AppraisalAnswer.objects.filter(evaluation__cycle=cycle, question__role_type=role).exists():
            raise ValidationError({'detail': 'People have already answered this set of questions, so it can’t be extended.'})
        serializer.save()

    def perform_update(self, serializer):
        q = serializer.instance
        if q.answers.exists() and any(getattr(q, k) != v for k, v in serializer.validated_data.items()):
            raise ValidationError({'detail': 'This question already has answers, so it can’t be changed.'})
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        if self.get_object().answers.exists():
            return conflict('This question already has answers, so it can’t be deleted.')
        return super().destroy(request, *args, **kwargs)


class AppraisalEvaluationViewSet(viewsets.ModelViewSet):
    serializer_class = AppraisalEvaluationSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        user, params = self.request.user, self.request.query_params
        me = user.employee_profile
        qs = AppraisalEvaluation.objects.filter(employee__company_id=company_id(user)).select_related('employee', 'cycle', 'manager').prefetch_related(
            'answers__question', 'answers__submitted_by', 'cycle__questions', 'cycle__hike_configs').order_by('-id')
        target = params.get('employee') or params.get('employee_id') or ''
        if params.get('mine') == 'true' or not is_admin(user):
            qs = qs.filter(employee=me) if me else qs.none()
        elif target.isdigit():
            qs = qs.filter(employee_id=target)
        elif params.get('all_evaluations') != 'true' and self.action == 'list':
            qs = qs.filter(Q(employee=me) | Q(manager=me)) if me else qs.none()
        cycle = params.get('cycle') or ''
        return qs.filter(cycle_id=cycle) if cycle.isdigit() else qs

    def perform_create(self, serializer):
        me, cycle = my_employee(self.request), serializer.validated_data['cycle']
        check_open(cycle, 'self', me)
        with transaction.atomic():
            Employee.objects.select_for_update(of=('self',)).get(pk=me.pk)
            if AppraisalEvaluation.objects.filter(employee=me, cycle=cycle).exists():
                raise ValidationError({'detail': 'You already have an appraisal in this cycle.'})
            serializer.save(employee=me, manager=me.reporting_manager, status='draft')

    @action(detail=True, methods=['post'])
    def save_answers(self, request, pk=None):
        """The employee saves or submits their own self appraisal."""
        found, me = self.get_object(), my_employee(request)
        if found.employee_id != me.pk:
            raise PermissionDenied('You can only fill in your own appraisal.')
        check_open(found.cycle, 'self', me)
        with transaction.atomic():
            evaluation = lock_evaluation(me, found.cycle)
            if submitted(evaluation, 'self', me):
                return conflict('You have already submitted this self appraisal.')
            done = request.data.get('submit') in (True, 'true', 1)
            save_ratings(evaluation, 'self', me, request.data.get('answers', []), complete=done)
            if done:
                finish_role(evaluation, 'self')
        return Response(self.get_serializer(self.get_queryset().get(pk=evaluation.pk)).data)

    @action(detail=False, methods=['post'])
    def submit_feedback(self, request):
        """Self, peer, manager or HR answers about one employee."""
        me, data = my_employee(request), request.data
        role = data.get('role_type')
        if role not in ('self', 'peer', 'manager', 'hr') or not str(data.get('target_employee_id')).isdigit() or not str(data.get('cycle_id')).isdigit():
            raise ValidationError({'detail': 'target_employee_id, cycle_id and role_type are required.'})
        target = get_object_or_404(Employee, pk=data['target_employee_id'], company_id=company_id(request.user))
        cycle = active_cycle(request, data['cycle_id'])
        mapping = MultiRaterMapping.objects.filter(employee=target, reviewer=me, cycle=cycle)
        allowed = {'self': target.pk == me.pk, 'manager': target.reporting_manager_id == me.pk and target.pk != me.pk,
                   'peer': target.pk != me.pk and mapping.exists(), 'hr': is_admin(request.user) and target.pk != me.pk}[role]
        if not allowed:
            raise PermissionDenied('You are not a reviewer for this person in this cycle.')
        check_open(cycle, role, me)
        with transaction.atomic():
            evaluation = lock_evaluation(target, cycle)
            if submitted(evaluation, role, me):
                raise ValidationError({'detail': 'This review has already been submitted, so it can’t be changed.'})
            save_ratings(evaluation, role, me, data.get('answers', []))
            finish_role(evaluation, role)
            if role == 'peer':
                mapping.update(status='completed')
        return Response({'detail': f'Your review of {full_name(target)} was submitted.', 'evaluation_id': evaluation.id})

    @action(detail=False, methods=['post'], permission_classes=[IsAdminUser])
    def apply_salary_hike(self, request):
        """Raise the basic salary once per appraisal, using the cycle's hike bands. Without evaluation_ids, every appraisal of the cycle."""
        cycle = active_cycle(request, request.data.get('cycle_id'))
        if not cycle:
            raise ValidationError({'detail': 'cycle_id is required.'})
        ids = request.data.get('evaluation_ids')
        if ids is not None and not (isinstance(ids, list) and all(str(i).isdigit() for i in ids)):
            raise ValidationError({'detail': 'evaluation_ids must be a list of numbers.'})
        if not cycle.hike_configs.exists():
            raise ValidationError({'detail': 'Add hike bands to this cycle first.'})
        found = AppraisalEvaluation.objects.filter(cycle=cycle, employee__company_id=company_id(request.user))
        if ids is not None:
            found = found.filter(id__in=ids)
        results = []
        with transaction.atomic():
            people = {e.pk: e for e in Employee.objects.select_for_update(of=('self',)).filter(pk__in=found.values('employee_id'))}
            from payroll_bridge.models import EmployeePayrollInfo
            in_payroll = set(EmployeePayrollInfo.objects.filter(employee_id__in=people, salary_from_payroll=True).values_list('employee_id', flat=True))
            rows = found.select_for_update(of=('self',)).select_related('cycle').prefetch_related('answers__question', 'cycle__questions', 'cycle__hike_configs').order_by('id')
            for ev in rows:
                e = people[ev.employee_id]
                row = {'evaluation_id': ev.id, 'employee_id': e.id, 'employee_name': full_name(e)}
                missing, score = missing_roles(ev), perf_score(ev)
                hike = hike_for(ev.cycle, score)
                old = e.basic_salary or Decimal(0)
                reason = (
                    'You can’t change your own salary.' if e.user_id == request.user.pk else
                    'This hike was already applied.' if ev.hike_applied_at else
                    f'Waiting for: {", ".join(missing)}.' if missing else
                    'No hike band covers this score.' if hike is None else
                    'This salary is managed in Payroll. Change it there.' if e.pk in in_payroll else
                    'This employee has no basic salary.' if not old else None)
                if reason:
                    results.append({**row, 'skipped': True, 'reason': reason})
                    continue
                new = (old * (1 + hike / 100)).quantize(Decimal('0.01'))
                Employee.objects.filter(pk=e.pk).update(basic_salary=new)
                ev.hike_percent, ev.hike_applied_at = hike, timezone.now()
                ev.save(update_fields=['hike_percent', 'hike_applied_at'])
                results.append({**row, 'perf_score': score, 'hike_percent': float(hike), 'old_basic': float(old), 'new_basic': float(new), 'applied': True})
        return Response({'cycle': cycle.name, 'results': results})

    @action(detail=False, methods=['get'])
    def my_feedback_targets(self, request):
        """People the signed-in employee reviews in the open cycle: self, direct reports and the peers HR chose."""
        me, cycle = my_employee(request), active_cycle(request, request.query_params.get('cycle'))
        if not cycle or cycle.status == 'draft':
            return Response({'cycle': None, 'targets': []})
        mine = defaultdict(list)
        for a in AppraisalAnswer.objects.filter(submitted_by=me, evaluation__cycle=cycle).select_related('question', 'evaluation'):
            mine[a.evaluation.employee_id, a.question.role_type].append({
                'question_id': a.question_id, 'question_text': a.question.question_text, 'question_type': a.question.question_type,
                'max_score': a.question.max_score, 'rating_score': a.rating_score, 'comment': a.comment})
        ratings = {ev.employee_id: ev for ev in AppraisalEvaluation.objects.filter(cycle=cycle, employee__company_id=me.company_id)}

        def row(e, role):
            ev, answers = ratings.get(e.pk), mine[e.pk, role]
            done = (ev is not None and getattr(ev, f'{role}_overall_rating') is not None) if role != 'peer' else bool(answers)
            return {'id': e.id, 'name': full_name(e), 'initials': initials(e), 'designation': desig_name(e) or '', 'department': dept_name(e) or '',
                    'relation': role, 'already_submitted': done, 'submitted_answers': answers}

        roles = set(cycle.questions.values_list('role_type', flat=True))
        targets = [row(me, 'self')] if 'self' in roles else []
        if 'manager' in roles:
            targets += [row(e, 'manager') for e in Employee.objects.filter(reporting_manager=me, is_active=True).exclude(pk=me.pk).select_related('designation', 'department')]
        if 'peer' in roles:
            seen = set()
            for m in MultiRaterMapping.objects.filter(cycle=cycle, reviewer=me, employee__is_active=True).select_related('employee__designation', 'employee__department'):
                if m.employee_id not in seen:
                    seen.add(m.employee_id)
                    targets.append(row(m.employee, 'peer'))
        return Response({'cycle_id': cycle.id, 'cycle_name': cycle.name, 'targets': targets, 'role_types': sorted(roles), 'my_employee_id': me.id})


class EmployeeKRATasksAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def employee(self, request, raw, change=False):
        e = get_object_or_404(Employee, pk=raw if str(raw).isdigit() else 0, company_id=company_id(request.user))
        me = request.user.employee_profile
        if not (is_admin(request.user) or (me and (e.reporting_manager_id == me.pk or (e.pk == me.pk and not change)))):
            raise PermissionDenied('Only an admin or the reporting manager can do this.')
        return e

    def get(self, request):
        e = self.employee(request, request.query_params.get('employee_id'))
        return Response([{
            'id': t.id, 'title': t.title, 'description': t.description, 'priority': t.priority, 'status': t.status,
            'deadline': t.deadline.strftime('%Y-%m-%d') if t.deadline else None, 'kra_id': t.kra_id, 'kra_title': t.kra.kra_master.title,
        } for t in Task.objects.filter(assignments__employee=e, kra__isnull=False).select_related('kra__kra_master').distinct()])

    def post(self, request):
        data = request.data
        e, creator = self.employee(request, data.get('employee_id'), change=True), my_employee(request)
        kra = get_object_or_404(EmployeeKRA, pk=data.get('kra_id') if str(data.get('kra_id')).isdigit() else 0, employee=e)
        try:
            deadline = parse_date(str(data.get('deadline') or ''))
        except ValueError:
            deadline = None
        title, priority = str(data.get('title') or '').strip(), data.get('priority') or 'medium'
        if not title or not deadline or priority not in dict(Task.PRIORITY):
            raise ValidationError({'detail': 'Enter a title, a valid deadline and a priority.'})
        with transaction.atomic():
            task = Task.objects.create(title=title, description=data.get('description') or '', created_by=creator, priority=priority, status='todo', deadline=deadline, kra=kra)
            TaskAssignment.objects.create(task=task, employee=e, role='owner', status='todo')
        return Response({'id': task.id, 'title': task.title, 'description': task.description, 'priority': task.priority, 'status': task.status,
                         'deadline': deadline.isoformat(), 'kra_id': task.kra_id}, status=status.HTTP_201_CREATED)


class HRDirectAppraisalAPIView(APIView):
    permission_classes = [IsAdminUser]

    def cycle(self, request):
        cycle = active_cycle(request)
        if not cycle:
            raise ValidationError({'detail': 'There is no open appraisal cycle. Start one in Appraisal cycles.'})
        return cycle

    def get(self, request):
        cycle = self.cycle(request)
        questions = list(AppraisalQuestion.objects.filter(cycle=cycle, role_type='hr').order_by('id'))
        raw = request.query_params.get('employee_id')
        if raw:
            e = get_object_or_404(staff(request), pk=raw if raw.isdigit() else 0)
            evaluation = AppraisalEvaluation.objects.filter(employee=e, cycle=cycle).order_by('id').first()
            answers = {a.question_id: a for a in AppraisalAnswer.objects.filter(evaluation=evaluation, question__role_type='hr')} if evaluation else {}
            return Response({
                'is_completed': bool(evaluation and evaluation.hr_overall_rating is not None), 'cycle_name': cycle.name,
                'questions': [{'id': q.id, 'question_text': q.question_text, 'question_type': q.question_type, 'max_score': q.max_score,
                               'rating_score': answers[q.id].rating_score if q.id in answers else None, 'comment': answers[q.id].comment if q.id in answers else ''} for q in questions],
            })
        done = set(AppraisalEvaluation.objects.filter(cycle=cycle, hr_overall_rating__isnull=False).values_list('employee_id', flat=True))
        return Response([{
            'id': e.id, 'employee_id': e.employee_id or '', 'full_name': full_name(e), 'department_name': dept_name(e), 'designation_name': desig_name(e),
            'initials': initials(e), 'status': 'Completed' if e.id in done else 'Pending',
        } for e in staff(request).order_by('first_name', 'last_name', 'id')])

    def post(self, request):
        cycle, me = self.cycle(request), my_employee(request)
        raw = str(request.data.get('employee_id') or '')
        e = get_object_or_404(Employee, pk=raw if raw.isdigit() else 0, company_id=company_id(request.user))
        if e.pk == me.pk:
            raise PermissionDenied('You can’t appraise yourself.')
        with transaction.atomic():
            evaluation = lock_evaluation(e, cycle)
            if submitted(evaluation, 'hr', me):
                raise ValidationError({'detail': 'The HR appraisal for this employee was already submitted.'})
            save_ratings(evaluation, 'hr', me, request.data.get('answers', []))
            finish_role(evaluation, 'hr')
        return Response({'success': True})
