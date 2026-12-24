import os
import logging
from django.apps import AppConfig

logger = logging.getLogger(__name__)

# Module-level flag so the scheduler is only ever started once,
# regardless of how many times Django calls ready() (e.g. on reload).
_scheduler_started = False


class EmployeeConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'employee'

    def ready(self):
        global _scheduler_started
        if _scheduler_started or os.environ.get('HRMS_DISABLE_SCHEDULER') == '1':
            return  # HRMS_DISABLE_SCHEDULER=1: no background jobs (one-off commands, tests)
        _scheduler_started = True

        try:
            from apscheduler.schedulers.background import BackgroundScheduler
            from apscheduler.triggers.interval import IntervalTrigger
            from apscheduler.triggers.cron import CronTrigger
            from datetime import datetime, timedelta
            import pytz

            tz = pytz.timezone('Asia/Kolkata')
            scheduler = BackgroundScheduler(timezone=tz)

            def _missing_checkout_alerts():
                try:
                    from employee.tasks import send_missing_checkout_alerts
                    result = send_missing_checkout_alerts()
                    logger.info('[Scheduler] send_missing_checkout_alerts: %s', result)
                except Exception as exc:
                    logger.error('[Scheduler] send_missing_checkout_alerts failed: %s', exc)

            def _flag_missing_checkouts():
                try:
                    from employee.tasks import flag_missing_checkouts
                    result = flag_missing_checkouts()
                    logger.info('[Scheduler] flag_missing_checkouts: %s', result)
                except Exception as exc:
                    logger.error('[Scheduler] flag_missing_checkouts failed: %s', exc)

            def _teams_job(name, ttl):
                def run():
                    try:
                        from notifications import tasks
                        from notifications.teams import claim
                        if not claim(f'lock:{name}', ttl):
                            return
                        getattr(tasks, name)()
                    except Exception as exc:
                        logger.error('[Scheduler] %s failed: %s', name, exc)
                return run

            scheduler.add_job(_teams_job('teams_outlook_poll', 240), IntervalTrigger(minutes=5),
                              id='teams_outlook_poll', replace_existing=True, max_instances=1, misfire_grace_time=120)
            def _entra_auto_sync():
                try:
                    from notifications.teams import claim
                    if not claim('lock:entra_auto_sync', 240):
                        return
                    from app.entra_sync import run_auto_sync_all
                    result = run_auto_sync_all()
                    if any(v != 'unchanged' for v in result.values()):
                        logger.info('[Scheduler] entra_auto_sync: %s', result)
                except Exception as exc:
                    logger.error('[Scheduler] entra_auto_sync failed: %s', exc)

            def _presence_poll():
                try:
                    from notifications.teams import claim
                    if not claim('lock:presence_poll', 45):
                        return
                    from employee.presence_engine import poll_once
                    acts = poll_once()
                    if acts:
                        logger.info('[Scheduler] presence_poll actions: %s', acts)
                except Exception as exc:
                    logger.error('[Scheduler] presence_poll failed: %s', exc)

            def _close_finished_shifts():
                try:
                    from notifications.teams import claim
                    if not claim('lock:presence_close_shifts', 300):
                        return
                    from employee.presence_engine import close_finished_shifts
                    r = close_finished_shifts()
                    if r:
                        logger.info('[Scheduler] closed after the shift window: %s', r)
                except Exception as exc:
                    logger.error('[Scheduler] close_finished_shifts failed: %s', exc)

            def _apply_relieving():
                try:
                    from app.models import RelievedEmployee, WFHRequest
                    WFHRequest.apply_due()
                    n = RelievedEmployee.apply_due()
                    if n:
                        logger.info('[Scheduler] relieved %s employee(s) whose last day has passed', n)
                except Exception as exc:
                    logger.error('[Scheduler] apply_relieving failed: %s', exc)

            scheduler.add_job(_apply_relieving, IntervalTrigger(minutes=30),
                              id='apply_relieving', replace_existing=True, max_instances=1, misfire_grace_time=300)

            def _promote_shifts():
                try:
                    from app.models import ShiftPolicy
                    n = ShiftPolicy.promote_due()
                    if n:
                        logger.info('[Scheduler] promoted %s scheduled shift change(s)', n)
                except Exception as exc:
                    logger.error('[Scheduler] promote_shifts failed: %s', exc)

            scheduler.add_job(_promote_shifts, IntervalTrigger(minutes=10),
                              id='promote_shifts', replace_existing=True, max_instances=1, misfire_grace_time=300)
            scheduler.add_job(_close_finished_shifts, IntervalTrigger(minutes=10),
                              id='presence_close_shifts', replace_existing=True, max_instances=1, misfire_grace_time=300)
            scheduler.add_job(_presence_poll, IntervalTrigger(minutes=1),
                              id='presence_poll', replace_existing=True, max_instances=1, misfire_grace_time=30)
            scheduler.add_job(_entra_auto_sync, IntervalTrigger(minutes=5),
                              id='entra_auto_sync', replace_existing=True, max_instances=1, misfire_grace_time=120)
            scheduler.add_job(_teams_job('teams_birthday_digest', 3600), CronTrigger(hour=9, minute=0, timezone='Asia/Kolkata'),
                              id='teams_birthday_digest', replace_existing=True, misfire_grace_time=600)
            try:
                scheduler.remove_job('teams_missing_checkout_admin_digest')
            except Exception:
                pass
            scheduler.add_job(_teams_job('teams_pending_approvals_digest', 3600),
                              CronTrigger(day_of_week='mon-fri', hour=10, minute=0, timezone='Asia/Kolkata'),
                              id='teams_pending_approvals_digest', replace_existing=True, misfire_grace_time=600)

            # Checkout reminder disabled (set CHECKOUT_REMINDER_ENABLED=True to re-enable).
            try:
                scheduler.remove_job('missing_checkout_alerts')
            except Exception:
                pass

            # Flag attendance without a check-out once its shift window has ended
            scheduler.add_job(
                _flag_missing_checkouts,
                trigger=IntervalTrigger(minutes=30),
                id='flag_missing_checkouts',
                replace_existing=True,
                max_instances=1,
                misfire_grace_time=300,
            )

            scheduler.start()
            logger.info(
                '[Scheduler] APScheduler started successfully. '
                'Jobs: missing_checkout_alerts (runs immediately + every 30 min), '
                'flag_missing_checkouts (every 30 min).'
            )

        except ImportError as exc:
            logger.error(
                '[Scheduler] APScheduler not installed — automatic checkout reminders will NOT run. '
                'Install with: pip install apscheduler django-apscheduler. Error: %s', exc
            )
        except Exception as exc:
            logger.error('[Scheduler] Failed to start APScheduler: %s', exc, exc_info=True)

