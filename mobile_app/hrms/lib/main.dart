import 'package:hrms/services/brand_service.dart';
import 'package:hrms/services/storage_service.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'config/env.dart';
import 'pages/employee/search_page.dart';
import 'services/app_entry.dart';
import 'services/app_update.dart';
import 'services/net.dart';
import 'widgets/offline_bar.dart';
import 'widgets/page_reload.dart';
import 'pages/auth/register_page.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'firebase_options.dart';
import 'utils/performance_helper.dart';
import 'pages/auth/login_page.dart';
import 'pages/auth/signup_page.dart';
import 'pages/employee/employee_layout.dart';
import 'pages/employee/employee_hub_page.dart';
import 'pages/employee/pms/pms_home_page.dart';
import 'pages/employee/my_tasks_page.dart';
import 'pages/employee/attendance_history_page.dart';
import 'pages/employee/leave_application_page.dart';
import 'pages/employee/notifications_page.dart';
import 'pages/employee/learning_corner_page.dart';
import 'pages/employee/lms/lms_home_page.dart';
import 'pages/employee/personal_calendar_page.dart';
import 'pages/employee/company_policy_page.dart';
import 'pages/employee/references_page.dart';
import 'pages/employee/reportees_page.dart';
import 'pages/employee/assign_task_page.dart';
import 'pages/employee/leave_request_page.dart';
import 'pages/employee/profile_page.dart';
import 'pages/employee/seat_booking_page.dart';
import 'pages/employee/conf_room_booking_page.dart';
import 'pages/employee/holidays_list_page.dart';
import 'pages/employee/my_payslips_page.dart';
import 'pages/employee/asset_requests_page.dart';
import 'pages/employee/loan_application_page.dart';
import 'pages/employee/wfh_request_page.dart';
import 'pages/employee/reimbursement_page.dart';
import 'pages/auth/change_password_page.dart';
import 'pages/employee/chat/chat_conversations_page.dart';
import 'pages/employee/chat/chat_thread_page.dart';
import 'pages/employee/chat/manage_group_page.dart';
import 'providers/chat_provider.dart';
import 'providers/chat_scope.dart';
import 'widgets/auth_wrapper.dart';
import 'widgets/auth_guard.dart';
import 'theme/app_stitch_theme.dart';

// Background message handler (must be top-level function)
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  // Badge updates will happen when app comes to foreground
}

// Every request of the app goes through SavingClient, so pages loaded before still open without a connection.
void main() => http.runWithClient(_start, () => SavingClient(http.Client()));

Future<void> _start() async {
  WidgetsFlutterBinding.ensureInitialized();
  await StorageService.warmUp();

  // All runtime config (API URL, SSO IDs) comes from the bundled .env
  await Env.load();

  // Initialize performance detection early
  await PerformanceHelper.initialize();

  // Initialize Firebase
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  // Register background message handler
  FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

  SavedAnswers.tidy();
  AppEntry.start();

  runApp(const MyApp());
}

/// Main application widget.
/// Configures routing and theme for the HRMS mobile app.
class MyApp extends StatefulWidget {
  const MyApp({super.key});

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> with WidgetsBindingObserver {
  late final ChatProvider _chatProvider;

  @override
  void initState() {
    super.initState();
    _chatProvider = ChatProvider();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => AppUpdate.check());
  }

  /// Back closes the offline page, not the page under it.
  @override
  Future<bool> didPopRoute() async {
    final covered = OfflineFrame.covered.value;
    OfflineFrame.covered.value = false;
    return covered;
  }

  /// The admin may have changed the colours while the app was in the background.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.hidden || state == AppLifecycleState.paused) Net.away();
    if (state != AppLifecycleState.resumed) return;
    Net.here();
    BrandService.refresh();
    AppUpdate.check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _chatProvider.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ChatScope(
      notifier: _chatProvider,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: AppStitchTheme.lightTheme(),
        themeMode: ThemeMode.light,
        builder: (_, child) => OfflineFrame(child: child!),
        home: AuthWrapper(
          authenticatedChild: const PageReload(child: EmployeeHubPage()),
          unauthenticatedChild: const LoginPage(),
        ),
        routes: {
          '/login': (context) => const LoginPage(),
          '/signup': (context) => const SignupPage(),
          '/register': (context) => const RegisterPage(),
          '/employee': (context) => const AuthGuard(child: EmployeeHubPage()),
          '/employee/hub': (context) => const AuthGuard(child: EmployeeHubPage()),
          '/employee/performance': (context) => const AuthGuard(child: PmsHomePage()),
          '/employee/dashboard': (context) =>
              const AuthGuard(child: EmployeeLayout()),
          '/employee/my-tasks': (context) =>
              const AuthGuard(child: MyTasksPage()),
          '/employee/attendance': (context) =>
              const AuthGuard(child: AttendanceHistoryPage()),
          '/employee/attendance-history': (context) =>
              const AuthGuard(child: AttendanceHistoryPage()),
          '/employee/leave-application': (context) =>
              const AuthGuard(child: LeaveApplicationPage()),
          '/employee/search': (context) => const AuthGuard(child: SearchPage()),
          '/employee/notifications': (context) =>
              const AuthGuard(child: NotificationsPage()),
          '/employee/chat': (context) =>
              const AuthGuard(child: ChatConversationsPage()),
          '/employee/chat/thread': (context) {
            final args =
                (ModalRoute.of(context)?.settings.arguments as Map?)?.cast<String, dynamic>() ??
                    const <String, dynamic>{};
            final id = (args['conversationId'] as num?)?.toInt() ?? 0;
            return AuthGuard(child: ChatThreadPage(conversationId: id));
          },
          '/employee/chat/manage-group': (context) {
            final args =
                (ModalRoute.of(context)?.settings.arguments as Map?)?.cast<String, dynamic>() ??
                    const <String, dynamic>{};
            final id = (args['conversationId'] as num?)?.toInt() ?? 0;
            return AuthGuard(child: ManageGroupPage(conversationId: id));
          },
          '/employee/learning-management': (context) =>
              const AuthGuard(child: LmsHomePage()),
          '/employee/learning-corner': (context) =>
              const AuthGuard(child: LearningCornerPage()),
          '/employee/personal-calendar': (context) =>
              const AuthGuard(child: PersonalCalendarPage()),
          '/employee/company-policy': (context) =>
              const AuthGuard(child: CompanyPolicyPage()),
          '/employee/references': (context) =>
              const AuthGuard(child: ReferencesPage()),
          '/employee/reportees': (context) =>
              const AuthGuard(child: ReporteesPage()),
          '/employee/assign-task': (context) =>
              const AuthGuard(child: AssignTaskPage()),
          '/employee/leave-request': (context) =>
              const AuthGuard(child: LeaveRequestPage()),
          '/employee/profile': (context) =>
              const AuthGuard(child: ProfilePage()),
          '/employee/seat-booking': (context) =>
              const AuthGuard(child: SeatBookingPage()),
          '/employee/room-booking': (context) =>
              const AuthGuard(child: ConfRoomBookingPage()),
          '/employee/holidays': (context) =>
              const AuthGuard(child: HolidaysListPage()),
          '/employee/my-payslips': (context) =>
              const AuthGuard(child: MyPayslipsPage()),
          '/employee/asset-requests': (context) =>
              const AuthGuard(child: AssetRequestsPage()),
          '/employee/loan-application': (context) =>
              const AuthGuard(child: LoanApplicationPage()),
          '/employee/wfh-request': (context) =>
              const AuthGuard(child: WFHRequestPage()),
          '/employee/reimbursement': (context) =>
              const AuthGuard(child: ReimbursementPage()),
          '/change-password': (context) =>
              const AuthGuard(child: ChangePasswordPage()),
        },
      ),
    );
  }
}
