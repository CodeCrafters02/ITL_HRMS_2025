"""Give records saved before they were split by company their owner: candidates, appraisal cycles, KRAs, KPIs and courses.

python manage.py backfill_company [--company ID]   (add --dry-run to only see the counts)
"""
from django.core.management.base import BaseCommand, CommandError

from app.models import Company, GeneratedLetter, Recruitment
from employee.models import AppraisalCycle, Course, KPIMaster, KRAMaster


def one(values):
    """The company when every linked record agrees on it, else None."""
    found = {v for v in values if v}
    return found.pop() if len(found) == 1 else None


def letter_company(r):
    letter = GeneratedLetter.objects.filter(candidate=r).select_related('template').first()
    return letter.template.company_id if letter else None


SOURCES = [
    ('candidate(s)', Recruitment, letter_company),
    ('appraisal cycle(s)', AppraisalCycle, lambda c: one(c.evaluations.values_list('employee__company', flat=True)) or one(c.multirater_mappings.values_list('employee__company', flat=True))),
    ('KRA(s)', KRAMaster, lambda k: one(k.departments.values_list('company', flat=True)) or one(k.employee_linkages.values_list('employee__company', flat=True))),
    ('KPI(s)', KPIMaster, lambda k: one(k.departments.values_list('company', flat=True)) or (k.kra_master.company_id if k.kra_master else None)),
    ('course(s)', Course, lambda c: (c.created_by.company_id if c.created_by else None) or one(c.enrollments.values_list('employee__company', flat=True))),
]


class Command(BaseCommand):
    help = 'Set the company on records that have none.'

    def add_arguments(self, parser):
        parser.add_argument('--company', type=int, help='Company for records whose owner cannot be worked out')
        parser.add_argument('--dry-run', action='store_true')

    def handle(self, *args, **opts):
        if opts['company'] and not Company.objects.filter(pk=opts['company']).exists():
            raise CommandError('No company with that ID.')
        only = Company.objects.values_list('pk', flat=True)[:2]
        fallback = opts['company'] or (only[0] if len(only) == 1 else None)
        for label, model, owner_of in SOURCES:
            done = left = 0
            for row in model.objects.filter(company__isnull=True):
                owner = owner_of(row) or fallback
                if not owner:
                    left += 1
                    continue
                if not opts['dry_run']:
                    model.objects.filter(pk=row.pk).update(company_id=owner)
                done += 1
            self.stdout.write(f'{done} {label} assigned, {left} left without a company' + (' (run again with --company ID)' if left else ''))
