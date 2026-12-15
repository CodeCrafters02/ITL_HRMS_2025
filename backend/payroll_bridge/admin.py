from django.contrib import admin

from .models import ApiClient


@admin.register(ApiClient)
class ApiClientAdmin(admin.ModelAdmin):
    list_display = ('name', 'company_id', 'key_prefix', 'is_active', 'created_at', 'last_used_at')
    readonly_fields = ('key_prefix', 'key_hash', 'created_at', 'last_used_at', 'revoked_at')
