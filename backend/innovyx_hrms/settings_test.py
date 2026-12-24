"""Test settings: python manage.py test --settings=innovyx_hrms.settings_test

The `app` migrations are not in the repository, so tests build their tables straight from the models.
"""
import os

os.environ.setdefault('HRMS_DISABLE_SCHEDULER', '1')

from .settings import *  # noqa: E402,F401,F403


class _NoMigrations(dict):
    def __contains__(self, item):
        return True

    def __getitem__(self, item):
        return None


MIGRATION_MODULES = _NoMigrations()
