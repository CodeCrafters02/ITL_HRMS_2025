from django.urls import path

from . import views

urlpatterns = [
    path('keys/', views.KeysView.as_view()),
    path('keys/<int:pk>/revoke/', views.KeyRevokeView.as_view()),
    path('v1/health/', views.HealthView.as_view()),
    path('v1/employees/', views.EmployeesView.as_view()),
    path('v1/employees/<int:pk>/', views.EmployeeDetailView.as_view()),
    path('v1/attendance-summary/', views.AttendanceSummaryView.as_view()),
    path('v1/reimbursements/', views.ReimbursementsView.as_view()),
    path('v1/reimbursements/<int:pk>/bill/', views.ReimbursementBillView.as_view()),
    path('v1/reimbursements/<int:pk>/decision/', views.ReimbursementDecisionView.as_view()),
    path('v1/loans/', views.LoansView.as_view()),
    path('v1/loans/<int:pk>/decision/', views.LoanDecisionView.as_view()),
    path('v1/asset-charges/', views.AssetChargesView.as_view()),
    path('v1/payslips/', views.PayslipsView.as_view()),
    path('v1/designations/', views.DesignationsView.as_view()),
    path('v1/org-options/', views.OrgOptionsView.as_view()),
]
