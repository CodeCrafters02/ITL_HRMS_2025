"""Counts failed sign-ins and code guesses. The file cache is shared by all worker processes."""
import hashlib

from django.core.cache import caches
from rest_framework.response import Response

WINDOW = 15 * 60


def _name(key):
    return 'guard-' + hashlib.sha256(key.encode()).hexdigest()


def client_ip(request):
    # The last entry is the one our own proxy added
    return request.META.get('HTTP_X_FORWARDED_FOR', '').split(',')[-1].strip() or request.META.get('REMOTE_ADDR', '')


def blocked(key, limit):
    return caches['teams_state'].get(_name(key), 0) >= limit


def count(key):
    cache = caches['teams_state']
    cache.set(_name(key), cache.get(_name(key), 0) + 1, WINDOW)


def clear(key):
    caches['teams_state'].delete(_name(key))


def wait_response():
    return Response({'detail': 'Too many tries. Wait 15 minutes and try again.', 'error': 'Too many tries. Wait 15 minutes and try again.'}, status=429)
