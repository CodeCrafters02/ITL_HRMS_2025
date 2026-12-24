from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Copy Microsoft 365 (Entra) profile photos into the HRMS for employees with a sign-in account.'

    def add_arguments(self, parser):
        parser.add_argument('--company', type=int, help='Only this company id')
        parser.add_argument('--only-missing', action='store_true', help='Skip employees who already have a photo')

    def handle(self, *args, **o):
        from app.models import Employee
        from app.outlook import sync_ms_profile_photo
        qs = Employee.objects.filter(user__isnull=False, is_active=True).exclude(email__isnull=True).exclude(email='')
        if o.get('company'):
            qs = qs.filter(company_id=o['company'])
        if o.get('only_missing'):
            qs = qs.filter(photo='') | qs.filter(photo__isnull=True)
        updated = 0
        for user_id in qs.values_list('user_id', flat=True).distinct():
            updated += bool(sync_ms_profile_photo(user_id))
        self.stdout.write(self.style.SUCCESS(f'{updated} photo(s) updated'))
