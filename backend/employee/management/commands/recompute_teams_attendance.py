from datetime import date, timedelta

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone


class Command(BaseCommand):
    help = 'Rebuild Teams-based attendance rows for a date range (fixes rows written before the attendance fixes).'

    def add_arguments(self, parser):
        parser.add_argument('--from', dest='date_from', required=True, help='YYYY-MM-DD')
        parser.add_argument('--to', dest='date_to', help='YYYY-MM-DD (default: yesterday)')
        parser.add_argument('--company', type=int, help='Only this company id')
        parser.add_argument('--dry-run', action='store_true', help='Show what would be recomputed, change nothing')

    def handle(self, *args, **o):
        from employee.models import PresenceSession, TeamsAttendanceConfig
        from employee.presence_engine import TZ, close_stale_sessions, sync_attendance_rows
        try:
            d0 = date.fromisoformat(o['date_from'])
            d1 = date.fromisoformat(o['date_to']) if o.get('date_to') else timezone.now().astimezone(TZ).date() - timedelta(days=1)
        except ValueError:
            raise CommandError('Dates must be YYYY-MM-DD.')
        if d1 < d0:
            raise CommandError('--to is before --from.')
        cfgs = TeamsAttendanceConfig.objects.filter(enabled=True, dry_run=False)
        if o.get('company'):
            cfgs = cfgs.filter(company_id=o['company'])
        now = timezone.now()
        for cfg in cfgs:
            if o['dry_run']:
                n = PresenceSession.objects.filter(employee__company_id=cfg.company_id,
                                                   start__date__lte=d1, start__date__gte=d0).count()
                self.stdout.write(f'company {cfg.company_id}: {n} presence sessions between {d0} and {d1}')
                continue
            close_stale_sessions(cfg.company_id, now)
            total, d = 0, d0
            while d <= d1:
                total += sync_attendance_rows(cfg.company_id, d, now, cfg)
                d += timedelta(days=1)
            self.stdout.write(self.style.SUCCESS(f'company {cfg.company_id}: {total} attendance rows recomputed ({d0} to {d1})'))
