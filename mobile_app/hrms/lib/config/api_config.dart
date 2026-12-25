import 'env.dart';

class ApiConfig {
  /// The readable message in a refused request. The server sends a map or a list, and each value can be a list.
  static String? errorOf(dynamic error) {
    if (error is List) return error.isEmpty ? null : errorOf(error.first);
    if (error is Map) {
      for (final key in ['detail', 'non_field_errors', 'error', 'message']) {
        if (error[key] != null) return errorOf(error[key]);
      }
      return error.isEmpty ? null : errorOf(error.values.first);
    }
    final text = error?.toString().trim() ?? '';
    return text.isEmpty ? null : text;
  }

  /// Backend base URL — `API_BASE_URL` in `.env`.
  static String get baseUrl => Env.require('API_BASE_URL');

  /// Photos and private files are absolute links built by the server, which behind the proxy may say http:// (that
  /// Android/iOS refuse) or an internal host. Anything served by our own API (/files/, /media/ or the API host) is
  /// loaded from [baseUrl]; other images (external sites) are left as they are.
  /// Asks for a whole list: the server sends only 10 items unless told otherwise.
  static String whole(String url) => '$url${url.contains('?') ? '&' : '?'}page_size=100';

  static String fileUrl(String url) => rebaseFileUrl(url, baseUrl);

  static String rebaseFileUrl(String url, String apiBase) {
    final base = apiBase.endsWith('/') ? apiBase.substring(0, apiBase.length - 1) : apiBase;
    final u = Uri.tryParse(url.trim());
    if (u == null || url.trim().isEmpty) return url;
    if (!u.hasScheme) return '$base${url.startsWith('/') ? '' : '/'}${url.trim()}';
    final b = Uri.tryParse(base);
    final ours = u.path.startsWith('/files/') || u.path.startsWith('/media/') || (b != null && u.host == b.host);
    if (!ours) return url;
    return '$base${u.path}${u.hasQuery ? '?${u.query}' : ''}';
  }

  /// Login footer "Contact IT Support" mailto — `IT_SUPPORT_EMAIL` in `.env`.
  static String get itSupportEmail => Env.get('IT_SUPPORT_EMAIL', fallback: 'it-support@company.local');

  static Uri get itSupportMailtoUri => Uri(
    scheme: 'mailto',
    path: itSupportEmail,
    queryParameters: const {'subject': 'HRMS access help'},
  );

  // Alternative for local development:
  // static const String baseUrl = 'http://localhost:8000';
  // For Android emulator use: 'http://10.0.2.2:8000'

  // API Endpoints
  static const String loginEndpoint = '/app/login/';
  static const String googleLoginEndpoint = '/app/google-login/';
  static const String microsoftLoginEndpoint = '/app/microsoft-login/';
  static const String registrationRequestsEndpoint = '/employee/registration-requests/';
  static const String demoLoginEndpoint = '/app/demo-login/';
  static const String demoStatusEndpoint = '/app/demo-status/';
  static const String registerEndpoint = '/app/master-register/';
  static const String tokenRefreshEndpoint = '/api/token/refresh/';
  static const String changePasswordEndpoint = '/app/change-password/';

  // Chat Endpoints (REST + WebSocket)
  static const String chatConversationsEndpoint = '/app/chat-conversations/';
  static const String chatConversationsDmEndpoint =
      '/app/chat-conversations/dm/';
  static const String chatMessagesEndpoint = '/app/chat-messages/';
  static const String chatUsersEndpoint = '/app/chat/users/';

  // Employee Endpoints
  static const String employeeDashboardEndpoint = '/employee/dashboard/';
  static const String presenceSummaryEndpoint = '/employee/presence-summary/';
  static const String employeeCheckInEndpoint = '/employee/checkin/';
  static const String employeeCheckOutEndpoint = '/employee/checkout/';
  static const String employeeBreakEndpoint = '/employee/employee-breaks/';
  static const String employeeStatusEndpoint = '/app/employeestatus/';
  static const String employeeIdEndpoint = '/employee/employee-id/';
  static const String reportingManagersEndpoint =
      '/employee/reporting-managers/';
  static const String companyInfoEndpoint = '/employee/company-info/';
  static const String myTasksEndpoint = '/employee/my-tasks/';
  static const String taskAssignmentStatusEndpoint =
      '/employee/tasks-assignment/';
  static const String attendanceHistoryEndpoint =
      '/employee/attendance-history/';
  static const String leavesListEndpoint = '/employee/leaves-list/';
  static const String employeeLeaveCreateEndpoint =
      '/employee/employee-leave-create/';
  static const String empLeavesEndpoint = '/employee/emp-leaves/';
  static const String allNotificationsEndpoint = '/employee/all-notifications/';
  static const String employeeCalendarEndpoint = '/employee/employee-calendar/';
  static const String calendarEventsEndpoint = '/app/calendar-events/';
  static const String employeeCompanyPoliciesEndpoint =
      '/employee/employee-companypolicies/';
  static const String reporteesEndpoint = '/app/getreportees/';
  static const String tasksEndpoint = '/employee/tasks/';
  static const String taskAssignEndpoint = '/employee/task-assign/';
  static const String leaveRequestsEndpoint = '/employee/emp-leaves/';
  static const String employeeReferenceEndpoint =
      '/employee/employeereference/';
  static const String employeeProfileEndpoint = '/employee/employee-profile/';
  static const String employeeHierarchyEndpoint =
      '/employee/employee-hierarchy/';
  static const String organizationHierarchyEndpoint =
      '/app/organization-hierarchy/';
  static const String personalReportingLineEndpoint =
      '/app/personal-reporting-line/';
  static const String deviceTokenEndpoint = '/notifications/devices/';
  static const String dismissAnnouncementEndpoint = '/notifications/dismiss-announcement/';
  static const String dismissedAnnouncementsEndpoint = '/notifications/dismissed-announcements/';
  static const String learningCornerEndpoint = '/employee/emp-learning-corner/';
  static const String myPerformanceDashboardEndpoint = '/employee/performance-dashboard/my/';
  static const String announcementsEndpoint = '/employee/announcements/';
  static const String timeLogMetaEndpoint = '/employee/time-log/meta/';
  static const String timeLogEndpoint = '/employee/time-log/';

  // Geofence Endpoint
  static const String geofenceConfigEndpoint = '/employee/geofence-config/';

  // Office / Seat Booking Endpoints
  static const String officeLocationsEndpoint = '/app/office-locations/';
  static const String officeFloorsEndpoint = '/app/office-floors/';
  static const String officeSeatsEndpoint = '/app/office-seats/';
  static const String seatBookingsEndpoint = '/app/seat-bookings/';

  // Conference Room Endpoints
  static const String conferenceRoomConfigEndpoint =
      '/app/conference-room-config/';
  static const String conferenceRoomsEndpoint = '/app/conference-rooms/';
  static const String conferenceRoomBookingsEndpoint =
      '/app/conference-room-bookings/';

  // Payroll Endpoints
  static const String payslipsEndpoint = '/app/payslips/';

  // Asset Endpoints
  static const String assetRequestsEndpoint = '/app/asset-requests/';
  static const String myAssetsEndpoint = '/app/my-assets/';
  static const String supplyItemsEndpoint = '/app/supply-items/';

  // Loan Endpoints
  static const String loanCategoriesEndpoint = '/app/loan-categories/';
  static const String loanInterestSlabsEndpoint = '/app/loan-interest-slabs/';
  static const String loanApplicationsEndpoint = '/app/loan-applications/';

  // WFH Endpoints
  static const String wfhRequestsEndpoint = '/app/wfh-requests/';

  // Reimbursement Endpoints
  static const String reimbursementCategoriesEndpoint = '/app/reimbursement-categories/';
  static const String reimbursementRequestsEndpoint = '/app/reimbursement-requests/';

  // Full URLs
  static String get loginUrl => '$baseUrl$loginEndpoint';
  static String get googleLoginUrl => '$baseUrl$googleLoginEndpoint';
  static String get microsoftLoginUrl => '$baseUrl$microsoftLoginEndpoint';
  static String get registrationRequestsUrl => '$baseUrl$registrationRequestsEndpoint';
  static String get demoLoginUrl => '$baseUrl$demoLoginEndpoint'; // Backend demo login
  static String get demoStatusUrl => '$baseUrl$demoStatusEndpoint'; // Backend demo status check
  static String get registerUrl => '$baseUrl$registerEndpoint';
  static String get tokenRefreshUrl => '$baseUrl$tokenRefreshEndpoint';
  static String get changePasswordUrl => '$baseUrl$changePasswordEndpoint';

  // Chat URLs
  static String get chatConversationsUrl =>
      '$baseUrl$chatConversationsEndpoint';
  static String get chatConversationsDmUrl =>
      '$baseUrl$chatConversationsDmEndpoint';
  static String get chatMessagesUrl => '$baseUrl$chatMessagesEndpoint';
  static String get chatUsersUrl => '$baseUrl$chatUsersEndpoint';

  /// WebSocket URL for chat. Backend expects query param: `?token=<access_token>`.
  /// Backend route: `/ws/chat/` (see Django Channels routing).
  static Uri chatWsUri({required String token}) {
    final base = Uri.parse(baseUrl);
    final wsScheme = base.scheme == 'https' ? 'wss' : 'ws';
    // Ensure we always hit `/ws/chat/` at the backend root (not under /app).
    return Uri(
      scheme: wsScheme,
      host: base.host,
      port: base.hasPort ? base.port : null,
      path: '/ws/chat/',
      queryParameters: {'token': token},
    );
  }

  static String get employeeDashboardUrl =>
      '$baseUrl$employeeDashboardEndpoint';
  static String presenceSummaryUrl([String? date, int? target]) {
    final q = [if (date != null) 'date=$date', if (target != null) 'target=$target'].join('&');
    return '$baseUrl$presenceSummaryEndpoint${q.isEmpty ? '' : '?$q'}';
  }
  static String get employeeCheckInUrl => '$baseUrl$employeeCheckInEndpoint';
  static String get employeeCheckOutUrl => '$baseUrl$employeeCheckOutEndpoint';
  static String get employeeBreakUrl => '$baseUrl$employeeBreakEndpoint';
  static String get geofenceConfigUrl => '$baseUrl$geofenceConfigEndpoint';
  static String get employeeStatusUrl => '$baseUrl$employeeStatusEndpoint';
  static String get employeeIdUrl => '$baseUrl$employeeIdEndpoint';
  static String get reportingManagersUrl =>
      '$baseUrl$reportingManagersEndpoint';
  static String get companyInfoUrl => '$baseUrl$companyInfoEndpoint';
  static String get myTasksUrl => '$baseUrl$myTasksEndpoint';
  static String taskAssignmentStatusUrl(int assignmentId) =>
      '$baseUrl$taskAssignmentStatusEndpoint$assignmentId/status/';
  static String attendanceHistoryUrl(int month, int year, {int? pageSize}) {
    final url = '$baseUrl$attendanceHistoryEndpoint?month=$month&year=$year';
    return pageSize != null ? '$url&page_size=$pageSize' : url;
  }

  static String get leavesListUrl => '$baseUrl$leavesListEndpoint';
  static String get employeeLeaveCreateUrl =>
      '$baseUrl$employeeLeaveCreateEndpoint';
  static String get empLeavesUrl => '$baseUrl$empLeavesEndpoint';
  static String cancelLeaveUrl(int leaveId) =>
      '$baseUrl/employee/emp-leaves/$leaveId/cancel/';
  static String get allNotificationsUrl => '$baseUrl$allNotificationsEndpoint';
  static String get calendarEventsUrl => '$baseUrl$calendarEventsEndpoint';
  static String employeeCalendarUrl(int year, int month, int day) =>
      '$baseUrl$employeeCalendarEndpoint?year=$year&month=$month&day=$day';
  static String get employeeCalendarBaseUrl =>
      '$baseUrl$employeeCalendarEndpoint';
  static String employeeCalendarEventUrl(int eventId) =>
      '$baseUrl$employeeCalendarEndpoint$eventId/';
  static String get employeeCompanyPoliciesUrl =>
      '$baseUrl$employeeCompanyPoliciesEndpoint';
  static String get reporteesUrl => '$baseUrl$reporteesEndpoint';
  static String get tasksUrl => '$baseUrl$tasksEndpoint';
  static String taskUrl(int taskId) => '$baseUrl$tasksEndpoint$taskId/';
  static String taskAssignUrl(int taskId) =>
      '$baseUrl$taskAssignEndpoint$taskId/';
  static String get leaveRequestsUrl => '$baseUrl$leaveRequestsEndpoint';
  static String approveLeaveUrl(int leaveId) =>
      '$baseUrl$leaveRequestsEndpoint$leaveId/approve/';
  static String rejectLeaveUrl(int leaveId) =>
      '$baseUrl$leaveRequestsEndpoint$leaveId/reject/';
  static String get employeeReferenceUrl =>
      '$baseUrl$employeeReferenceEndpoint';
  static String employeeReferenceDetailUrl(int referenceId) =>
      '$baseUrl$employeeReferenceEndpoint$referenceId/';
  static String get employeeProfileUrl => '$baseUrl$employeeProfileEndpoint';
  static String get employeeHierarchyUrl =>
      '$baseUrl$employeeHierarchyEndpoint';
  static String get organizationHierarchyUrl =>
      '$baseUrl$organizationHierarchyEndpoint';
  static String get personalReportingLineUrl =>
      '$baseUrl$personalReportingLineEndpoint';
  static String get deviceTokenUrl => '$baseUrl$deviceTokenEndpoint';
  static String get dismissAnnouncementUrl => '$baseUrl$dismissAnnouncementEndpoint';
  static String get dismissedAnnouncementsUrl => '$baseUrl$dismissedAnnouncementsEndpoint';
  static String get learningCornerUrl => '$baseUrl$learningCornerEndpoint';
  static String get myPerformanceDashboardUrl => '$baseUrl$myPerformanceDashboardEndpoint';
  static String get announcementsUrl => '$baseUrl$announcementsEndpoint';
  static String get timeLogMetaUrl => '$baseUrl$timeLogMetaEndpoint';
  static String get timeLogUrl => '$baseUrl$timeLogEndpoint';

  // Office / Seat Booking URLs
  static String get officeLocationsUrl => '$baseUrl$officeLocationsEndpoint';
  static String officeFloorsUrl({required int locationId}) =>
      '$baseUrl$officeFloorsEndpoint?location=$locationId';
  static String officeSeatsUrl({required int floorId}) =>
      '$baseUrl$officeSeatsEndpoint?floor=$floorId';

  /// Seat bookings query helper.
  ///
  /// Backend supports filters:
  /// - `date=YYYY-MM-DD`
  /// - `floor=<id>`
  /// - `start_time=HH:MM` and `end_time=HH:MM`
  /// - `seat_number=<label>`
  /// - `status=<pending|approved|rejected|cancelled>`
  /// - `history=true`
  static String seatBookingsUrl({
    String? date,
    int? floorId,
    String? startTime,
    String? endTime,
    String? seatNumber,
    String? status,
    bool? history,
  }) {
    final qp = <String, String>{};
    if (date != null && date.isNotEmpty) qp['date'] = date;
    if (floorId != null) qp['floor'] = floorId.toString();
    if (startTime != null && startTime.isNotEmpty) qp['start_time'] = startTime;
    if (endTime != null && endTime.isNotEmpty) qp['end_time'] = endTime;
    if (seatNumber != null && seatNumber.isNotEmpty) {
      qp['seat_number'] = seatNumber;
    }
    if (status != null && status.isNotEmpty) qp['status'] = status;
    if (history != null) qp['history'] = history ? 'true' : 'false';
    qp['page_size'] = '1000';

    final base = Uri.parse('$baseUrl$seatBookingsEndpoint');
    final uri = base.replace(queryParameters: qp);
    return uri.toString();
  }

  static String get seatBookingCreateUrl => '$baseUrl$seatBookingsEndpoint';
  static String seatBookingCancelUrl(int bookingId) =>
      '$baseUrl$seatBookingsEndpoint$bookingId/cancel/';

  // Conference Room URLs
  static String get conferenceRoomConfigUrl =>
      '$baseUrl$conferenceRoomConfigEndpoint';
  static String conferenceRoomsUrl({required int floorId}) =>
      '$baseUrl$conferenceRoomsEndpoint?floor=$floorId';
  static String conferenceRoomBookingsUrl({String? date, int? floorId}) {
    final qp = <String, String>{'page_size': '1000'};
    if (date != null && date.isNotEmpty) qp['date'] = date;
    if (floorId != null) qp['floor'] = floorId.toString();
    final base = Uri.parse('$baseUrl$conferenceRoomBookingsEndpoint');
    return base.replace(queryParameters: qp.isEmpty ? null : qp).toString();
  }

  static String get conferenceRoomBookingCreateUrl =>
      '$baseUrl$conferenceRoomBookingsEndpoint';
  static String conferenceRoomBookingCancelUrl(int bookingId) =>
      '$baseUrl$conferenceRoomBookingsEndpoint$bookingId/cancel/';

  // Payroll URLs
  static String payslipsUrl({int? pageSize, int? year}) {
    final qp = <String, String>{};
    if (pageSize != null) qp['page_size'] = pageSize.toString();
    if (year != null) qp['year'] = year.toString();
    final base = Uri.parse('$baseUrl$payslipsEndpoint');
    return base.replace(queryParameters: qp.isEmpty ? null : qp).toString();
  }

  /// Payslip download URL helper
  static String payslipDownloadUrl(String filePath) {
    if (filePath.startsWith('http')) return filePath;
    return '$baseUrl$filePath';
  }

  // Asset URLs
  static String get assetRequestsUrl => '$baseUrl$assetRequestsEndpoint';
  static String get myAssetsUrl => '$baseUrl$myAssetsEndpoint';
  static String get supplyItemsUrl => '$baseUrl$supplyItemsEndpoint';

  // Loan URLs
  static String get loanCategoriesUrl => '$baseUrl$loanCategoriesEndpoint';
  static String get loanInterestSlabsUrl => '$baseUrl$loanInterestSlabsEndpoint';
  static String get loanApplicationsUrl => '$baseUrl$loanApplicationsEndpoint';

  // WFH URLs
  static String get wfhRequestsUrl => '$baseUrl$wfhRequestsEndpoint';

  // Reimbursement URLs
  static String get reimbursementCategoriesUrl => '$baseUrl$reimbursementCategoriesEndpoint';
  static String get reimbursementRequestsUrl => '$baseUrl$reimbursementRequestsEndpoint';

  // API Headers
  static Map<String, String> get headers => {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  static Map<String, String> getAuthHeaders(String token) => {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Authorization': 'Bearer $token',
  };
}
