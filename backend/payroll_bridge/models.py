"""Payroll integration tables.

They link to HRMS records by id (no ForeignKey) so the HRMS's own tables and migrations are untouched.
"""
import hashlib
import secrets

from django.db import models
from django.utils import timezone

KEY_PREFIX = 'itlpay_'


def hash_key(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


class ApiClient(models.Model):
    """An API key the Payroll system uses to read this company's data. Only the hash is stored."""

    company_id = models.IntegerField(db_index=True)
    name = models.CharField(max_length=100)
    key_prefix = models.CharField(max_length=16)
    key_hash = models.CharField(max_length=64, unique=True)
    is_active = models.BooleanField(default=True)
    created_by_id = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    @classmethod
    def issue(cls, company_id, name, user_id=None):
        """Create a key. Returns (client, raw_key); the raw key is never stored and cannot be shown again."""
        raw = KEY_PREFIX + secrets.token_urlsafe(32)
        client = cls.objects.create(company_id=company_id, name=name, key_prefix=raw[:len(KEY_PREFIX) + 4],
                                    key_hash=hash_key(raw), created_by_id=user_id)
        return client, raw

    def revoke(self):
        self.is_active, self.revoked_at = False, timezone.now()
        self.save(update_fields=['is_active', 'revoked_at'])


class EmployeePayrollInfo(models.Model):
    """Payroll-side details for an HRMS employee that the Employee table has no column for."""

    employee_id = models.IntegerField(unique=True)
    bank_branch = models.CharField(max_length=100, blank=True)
    account_holder_name = models.CharField(max_length=150, blank=True)
    salary_from_payroll = models.BooleanField(default=False)  # once true, Payroll owns the salary
    monthly_gross = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    monthly_net = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    salary_effective_from = models.DateField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class ReimbursementPayrollStatus(models.Model):
    """Decision and payment status of a reimbursement request, set by Payroll."""

    STATUS = [('submitted', 'Submitted'), ('approved', 'Approved'), ('rejected', 'Rejected'), ('paid', 'Paid')]
    request_id = models.IntegerField(unique=True)
    payroll_status = models.CharField(max_length=12, choices=STATUS, default='submitted')
    approved_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    decision_reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    payroll_month = models.PositiveSmallIntegerField(null=True, blank=True)
    payroll_year = models.PositiveSmallIntegerField(null=True, blank=True)
    paid_at = models.DateField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class LoanPayrollStatus(models.Model):
    """Decision, disbursement and repayment of a loan application, set by Payroll."""

    STATUS = [('submitted', 'Submitted'), ('approved', 'Approved'), ('rejected', 'Rejected'),
              ('disbursed', 'Disbursed'), ('cleared', 'Cleared')]
    loan_id = models.IntegerField(unique=True)
    payroll_status = models.CharField(max_length=12, choices=STATUS, default='submitted')
    approved_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    emi_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    emi_count = models.PositiveSmallIntegerField(null=True, blank=True)
    start_month = models.PositiveSmallIntegerField(null=True, blank=True)
    start_year = models.PositiveSmallIntegerField(null=True, blank=True)
    disbursed_at = models.DateField(null=True, blank=True)
    balance = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    decision_reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class PayrollEmployeeDocument(models.Model):
    """A document uploaded for an employee in Payroll (by HR, or by the employee through a detail link),
    copied here so the HRMS employee profile lists it next to the Aadhaar and PAN card."""
    company_id = models.IntegerField(db_index=True)
    employee_id = models.IntegerField(db_index=True)
    payroll_document_id = models.IntegerField()
    doc_type = models.CharField(max_length=60)
    file = models.FileField(upload_to='payroll_documents/%Y/%m/')
    original_name = models.CharField(max_length=200, blank=True)
    uploaded_at = models.DateTimeField(null=True, blank=True)  # when it was uploaded in Payroll
    received_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [('company_id', 'payroll_document_id')]
        ordering = ['-uploaded_at', '-pk']
