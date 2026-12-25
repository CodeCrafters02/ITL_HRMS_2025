import 'dart:async';

import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../theme/app_stitch_theme.dart';
import '../../utils/text.dart';
import '../../widgets/app_header.dart';
import '../../widgets/page_states.dart';
import '../../services/employee_service.dart';
import '../../services/notification_service.dart';
import '../../services/auth_service.dart';
import '../../services/fcm_service.dart';
import '../../services/storage_service.dart';
import '../../models/profile_model.dart';
import '../../providers/chat_scope.dart';
import '../../widgets/optimized_image.dart';
import '../../widgets/demo_mode_indicator.dart';
import 'employee_dashboard_page.dart';
import 'my_tasks_page.dart';
import 'attendance_history_page.dart';
import 'my_payslips_page.dart';
import 'widgets/employee_drawer.dart';
import 'widgets/employee_bottom_nav.dart';
import 'widgets/outlook_mail_widgets.dart';
import '../../services/net.dart';
import '../../services/outlook_service.dart';
import '../../widgets/stitch_background.dart';

class EmployeeLayout extends StatefulWidget {
  const EmployeeLayout({super.key});

  @override
  State<EmployeeLayout> createState() => _EmployeeLayoutState();
}

class _EmployeeLayoutState extends State<EmployeeLayout> with WidgetsBindingObserver, SafeState {
  // Kept outside, so loading the page again after a lost connection returns to the same tab.
  static int _lastIndex = 0, _lastRound = 0;
  int _currentIndex = 0;
  bool _isReportingManager = false;
  bool _isDemoMode = false;
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  EmployeeProfile? _profile;

  @override
  void initState() {
    super.initState();
    if (_lastRound != Net.reloads.value) _currentIndex = _lastIndex;
    _lastRound = Net.reloads.value;
    WidgetsBinding.instance.addObserver(this);
    _checkDemoMode();
    _checkAuthAndInitialize();
    // Keep chat badge/conversations warm for global unread counts.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      ChatScope.of(context).initialize();
    });
    // Check for pending notifications after a short delay to ensure context is ready
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _handlePendingNotifications();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Check for pending notifications when app resumes
      _handlePendingNotifications();
      if (mounted) {
        ChatScope.of(context).setForeground(true);
      }
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.detached) {
      if (mounted) {
        ChatScope.of(context).setForeground(false);
      }
    }
  }

  Future<void> _checkAuthAndInitialize() async {
    // Check token validity first
    final isValid = await AuthService.ensureValidToken();
    if (!isValid && mounted) {
      Navigator.pushNamedAndRemoveUntil(context, '/login', (route) => false);
      return;
    }

    // If valid, proceed with initialization
    _checkReportingManagerStatus();
    _loadProfile();
    // Start notification polling
    NotificationService.startPolling();
    // Initialize FCM for push notifications
    FCMService.initialize();

    // Check for pending notifications after initialization
    _handlePendingNotifications();
  }

  Future<void> _checkDemoMode() async {
    try {
      final isDemo = await StorageService.isDemoMode();
      if (mounted) {
        setState(() {
          _isDemoMode = isDemo;
        });
      }
    } catch (e) {
      // Silent fail - demo mode disabled by default
    }
  }

  // Handle pending notifications from FCM
  void _handlePendingNotifications() {
    final pendingData = FCMService.getPendingNotificationData();
    if (pendingData != null && mounted) {
      _navigateFromNotification(pendingData);
    }
  }

  // Navigate based on notification type
  void _navigateFromNotification(Map<String, dynamic> data) {
    final type = data['type']?.toString().toLowerCase();

    if (type == 'leave_request') {
      // Navigate to Leave Request page for managers
      Navigator.pushNamed(context, '/employee/leave-request');
    } else if (type == 'leave_status') {
      // Navigate to Leave Application page for employees
      Navigator.pushNamed(context, '/employee/leave-application');
    } else if (type == 'chat') {
      final convIdRaw = data['conversation_id'] ?? data['conversationId'];
      final convId = int.tryParse(convIdRaw?.toString() ?? '') ?? 0;
      if (convId > 0) {
        Navigator.pushNamed(
          context,
          '/employee/chat/thread',
          arguments: {'conversationId': convId},
        );
      } else {
        Navigator.pushNamed(context, '/employee/chat');
      }
    } else if (type == 'task') {
      // Navigate to My Tasks page
      setState(() {
        _currentIndex = 1; // My Tasks tab
      });
    } else if (type == 'loan_status' || type == 'loan_request' || type == 'loan_admin_review') {
      Navigator.pushNamed(context, '/employee/loan-application');
    } else if (type == 'wfh_status' || type == 'wfh_request') {
      Navigator.pushNamed(context, '/employee/wfh-request');
    } else if (type == 'reimbursement_status' || type == 'reimbursement_request') {
      Navigator.pushNamed(context, '/employee/reimbursement');
    } else if (type == 'payslip_new') {
      Navigator.pushNamed(context, '/employee/my-payslips');
    } else if (type == 'asset_request') {
      Navigator.pushNamed(context, '/employee/asset-requests');
    } else {
      // Default: Navigate to notifications page
      Navigator.pushNamed(context, '/employee/notifications');
    }
  }

  Future<void> _loadProfile() async {
    try {
      final response = await EmployeeService.getEmployeeProfile();
      if (mounted) {
        setState(() {
          if (response.success) {
            _profile = response.data;
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
        });
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    NotificationService.stopPolling();
    super.dispose();
  }

  Future<void> _checkReportingManagerStatus() async {
    try {
      final isManager = await EmployeeService.isReportingManager();
      if (mounted) {
        setState(() {
          _isReportingManager = isManager;
        });
      }
    } catch (e) {
      // Handle error silently
    }
  }

  void _onBottomNavTap(int index) {
    setState(() {
      _currentIndex = index;
    });
  }

  void _onDrawerItemTap(String? path) {
    if (path == null) return;

    Navigator.pop(context); // Close drawer

    // If it's a bottom nav item, switch to that index
    if (path == '/employee/dashboard') {
      setState(() {
        _currentIndex = 0;
      });
    } else if (path == '/employee/my-tasks') {
      setState(() {
        _currentIndex = 1;
      });
    } else if (path == '/employee/attendance' || path == '/employee/attendance-history') {
      setState(() {
        _currentIndex = 2;
      });
    } else if (path == '/employee/my-payslips') {
      setState(() {
        _currentIndex = 3;
      });
    } else {
      // Navigate to full-screen page
      Navigator.pushNamed(context, path);
    }
  }

  Widget _getPage(int index) {
    switch (index) {
      case 0:
        return const EmployeeDashboardPage();
      case 1:
        return const MyTasksPage();
      case 2:
        return const AttendanceHistoryPage();
      case 3:
        return const MyPayslipsPage();
      default:
        return const EmployeeDashboardPage();
    }
  }

  Widget _buildProfileAvatar() {
    final name = '${_profile?.firstName ?? ''} ${_profile?.lastName ?? ''}'.trim();
    return Semantics(
      button: true,
      label: 'My profile',
      excludeSemantics: true,
      child: InkResponse(
        radius: 28,
        onTap: () => Navigator.pushNamed(context, '/employee/profile'),
        child: Container(
          decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
          child: OptimizedAvatar(
            radius: 20,
            imageUrl: _profile?.photo,
            initials: name.isEmpty ? '' : initialsOf(name),
            backgroundColor: AppStitchTheme.primary,
          ),
        ),
      ),
    );
  }

  Future<bool> _onWillPop() async {
    if (_scaffoldKey.currentState?.isDrawerOpen ?? false) {
      _scaffoldKey.currentState?.closeDrawer();
      return false;
    }

    // Back from the dashboard returns to the ITL Employee Hub (exit is confirmed there).
    if (Navigator.of(context).canPop()) return true;
    Navigator.of(context).pushReplacementNamed('/employee');
    return false;
  }

  @override
  Widget build(BuildContext context) {
    _lastIndex = _currentIndex;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (!didPop && await _onWillPop() && context.mounted) Navigator.of(context).pop();
      },
      child: Scaffold(
        key: _scaffoldKey,
        drawerEdgeDragWidth: MediaQuery.of(context).size.width * 0.2,
        drawer: EmployeeDrawer(
          isReportingManager: _isReportingManager,
          onItemTap: _onDrawerItemTap,
        ),
        body: StitchBackground(
          living: _currentIndex == 0,
          child: SafeArea(
            child: Column(
              children: [
                // Demo Mode Indicator (shown only when in demo mode)
                if (_isDemoMode) const DemoModeIndicator(),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 6),
                  child: AppHeader(
                    title: const ['People Suite', 'My tasks', 'Attendance', 'Payslips'][_currentIndex],
                    leading: RoundIconButton(icon: Icons.menu_rounded, tooltip: 'Menu', onTap: () => _scaffoldKey.currentState?.openDrawer()),
                    actions: [const _GlassOutlookButton(), const _GlassNotificationButton(), _buildProfileAvatar()],
                  ),
                ),
                Expanded(child: Reveal(key: ValueKey(_currentIndex), child: _getPage(_currentIndex))),
              ],
            ),
          ),
        ),
        bottomNavigationBar: EmployeeBottomNav(currentIndex: _currentIndex, onTap: _onBottomNavTap),
      ),
    );
  }
}

/// Notification button with the unread count.
class _GlassNotificationButton extends StatefulWidget {
  const _GlassNotificationButton();

  @override
  State<_GlassNotificationButton> createState() => _GlassNotificationButtonState();
}

class _GlassNotificationButtonState extends State<_GlassNotificationButton> with SafeState {
  int _badgeCount = 0;

  @override
  void initState() {
    super.initState();
    _updateBadge();
    _poll();
  }

  void _poll() {
    Future.delayed(const Duration(seconds: 5), () {
      if (mounted) {
        _updateBadge();
        _poll();
      }
    });
  }

  void _updateBadge() {
    if (mounted) {
      setState(() {
        _badgeCount = NotificationService.notificationsBadge;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return RoundIconButton(
      icon: Icons.notifications_outlined,
      tooltip: 'Notifications',
      badge: _badgeCount,
      onTap: () {
        Navigator.pushNamed(context, '/employee/notifications');
        NotificationService.updateLastSeen('notifications');
        _updateBadge();
      },
    );
  }
}

/// Outlook inbox shortcut with unread badge.
class _GlassOutlookButton extends StatefulWidget {
  const _GlassOutlookButton();

  @override
  State<_GlassOutlookButton> createState() => _GlassOutlookButtonState();
}

class _GlassOutlookButtonState extends State<_GlassOutlookButton> with SafeState {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    OutlookService.refresh();
    _timer = Timer.periodic(const Duration(minutes: 2), (_) => OutlookService.refresh(force: true));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<OutlookInbox?>(
      valueListenable: OutlookService.inbox,
      builder: (context, inbox, _) => RoundIconButton(
        icon: Icons.mail_outline_rounded,
        tooltip: 'Outlook inbox',
        color: outlookBlue,
        badge: inbox?.connected == true ? inbox!.unreadCount : 0,
        onTap: () => openOutlookInbox(context),
      ),
    );
  }
}
