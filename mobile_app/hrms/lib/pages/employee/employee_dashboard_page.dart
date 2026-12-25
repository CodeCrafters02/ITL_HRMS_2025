import 'dart:async';
import 'widgets/outlook_mail_widgets.dart';

import 'package:flutter/material.dart';
import '../../constants/app_pages.dart';
import '../../services/app_entry.dart';
import '../../services/quick_links.dart';
import '../../widgets/done_tick.dart';
import '../../widgets/quick_links_view.dart';
import 'search_page.dart';
import '../../utils/safe_state.dart';
import 'package:intl/intl.dart';
import '../../models/dashboard_model.dart';
import '../../models/presence_model.dart';
import '../../models/calendar_model.dart';
import '../../models/task_model.dart';
import '../../models/leave_model.dart';
import '../../models/announcement_model.dart';
import '../../models/break_config_model.dart';
import '../../theme/app_stitch_theme.dart';
import '../../services/brand_service.dart';
import '../../services/employee_service.dart';
import '../../services/geofence_service.dart';
import '../../services/break_notification_service.dart';
import '../../services/notification_service.dart';
import '../../widgets/glass_card.dart';
import '../../utils/text.dart';
import '../../widgets/optimized_image.dart';
import '../../widgets/page_states.dart';
import 'widgets/presence_card.dart';
import 'widgets/today_card.dart';
import 'widgets/week_hours_card.dart';

class EmployeeDashboardPage extends StatefulWidget {
  const EmployeeDashboardPage({super.key});

  @override
  State<EmployeeDashboardPage> createState() => _EmployeeDashboardPageState();
}

class _EmployeeDashboardPageState extends State<EmployeeDashboardPage> with SafeState {
  DashboardData? _dashboardData;
  bool _isLoading = false;
  bool _checkInOutLoading = false;

  bool _isLoadingOverview = true;
  List<Announcement> _announcements = [];
  List<CalendarEvent> _events = const [];
  int? _openTasks;
  double? _leaveDaysLeft;
  List<BreakConfig> _breakConfigs = [];

  LocationStatus? _locationStatus;
  bool _locationLoading = false;

  Timer? _badgeRefreshTimer;
  Timer? _presenceTimer;
  PresenceSummary? _presence;
  int _loads = 0;

  final PageController _announcementPager = PageController();

  @override
  void initState() {
    super.initState();
    QuickLinks.load();
    _fetchDashboardData();
    _initGeofence();
    _startBadgeRefresh();
    _refreshPresence();
    _presenceTimer = Timer.periodic(const Duration(seconds: 15), (_) => _refreshPresence());
  }

  Future<void> _refreshPresence() async {
    final p = await EmployeeService.getPresenceSummary();
    if (mounted && p != null) setState(() => _presence = p);
  }

  void _startBadgeRefresh() {
    _refreshBadges();
    // Reduced from 60s to 120s - badges don't need such frequent updates
    _badgeRefreshTimer = Timer.periodic(const Duration(seconds: 120), (_) => _refreshBadges());
  }

  Future<void> _refreshBadges() async {
    await NotificationService.refreshBadges();
    if (mounted) setState(() {});
  }

  Future<void> _initGeofence() async {
    setState(() => _locationLoading = true);
    await GeofenceService.fetchConfig();
    final status = await GeofenceService.getLocationStatus();
    if (mounted) {
      setState(() {
        _locationStatus = status;
        _locationLoading = false;
      });
    }
  }

  @override
  void dispose() {
    _badgeRefreshTimer?.cancel();
    _presenceTimer?.cancel();
    _announcementPager.dispose();
    super.dispose();
  }

  Future<void> _fetchDashboardData() async {
    BrandService.refresh();
    setState(() {
      _isLoading = true;
    });

    try {
      final response = await EmployeeService.getDashboardData();
      if (mounted) {
        setState(() {
          _isLoading = false;
        });

        if (response.success && response.data != null) {
          setState(() {
            _dashboardData = response.data;
            _loads++;
          });
          _refreshPresence().then((_) {
            if (mounted) AppEntry.show(response.data!, byTeams: _presence?.locked ?? false);
          });
          _fetchOverviewData();
          _fetchBreakConfigs();
        } else {
          // Check if session expired
          if (response.message?.contains('Session expired') == true ||
              response.message?.contains('login again') == true) {
            // Navigate to login
            if (mounted) {
              Navigator.pushNamedAndRemoveUntil(
                context,
                '/login',
                (route) => false,
              );
            }
        } else {
          _showNotification(
            response.message ?? 'Could not load your dashboard',
            isError: true,
          );
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
        _showNotification('Could not load your dashboard. Check your connection.', isError: true);
      }
    }
  }

  Future<void> _fetchOverviewData() async {
    setState(() {
      _isLoadingOverview = true;
    });
    try {
      final now = DateTime.now();
      final results = await Future.wait([
        EmployeeService.getAnnouncements(limit: 3),
        EmployeeService.getMyTasks(),
        EmployeeService.getCalendarData(year: now.year, month: now.month, day: now.day),
        EmployeeService.getCustomNotificationsAsAnnouncements(),
        EmployeeService.getLeaveTypes(),
      ]);

      final a = results[0] as ApiResponse<List<Announcement>>;
      final t = results[1] as ApiResponse<List<Task>>;
      final c = results[2] as ApiResponse<CalendarData>;
      final customNotifs = results[3] as ApiResponse<List<Announcement>>;
      final leaveTypes = results[4] as ApiResponse<List<LeaveType>>;

      final upcomingEvents = <CalendarEvent>[];
      if (c.success && c.data != null) {
        for (final week in c.data!.weeks) {
          for (final day in week) {
            final dt = day.date;
            if (dt == null) continue;
            if (dt.isBefore(DateTime(now.year, now.month, now.day))) continue;

            upcomingEvents.addAll(day.allEvents);
          }
        }
        upcomingEvents.sort((x, y) => x.date.compareTo(y.date));
      }

      if (mounted) {
        final mergedAnnouncements = <Announcement>[
          ...a.data ?? const [],
          ...customNotifs.data ?? const [],
        ];
        // Sort: today's announcements first, then by recency
        final today = DateTime.now();
        mergedAnnouncements.sort((a, b) {
          final aDate = DateTime.tryParse(a.createdAt) ?? DateTime(2000);
          final bDate = DateTime.tryParse(b.createdAt) ?? DateTime(2000);
          final aIsToday = aDate.year == today.year &&
              aDate.month == today.month &&
              aDate.day == today.day;
          final bIsToday = bDate.year == today.year &&
              bDate.month == today.month &&
              bDate.day == today.day;
          if (aIsToday && !bIsToday) return -1;
          if (!aIsToday && bIsToday) return 1;
          return bDate.compareTo(aDate);
        });
        setState(() {
          _announcements = mergedAnnouncements;
          _openTasks = t.data?.where((x) => !const ['completed', 'done', 'closed'].contains(x.status.toLowerCase())).length;
          _leaveDaysLeft = leaveTypes.success && leaveTypes.data != null
              ? leaveTypes.data!.fold<double>(0, (sum, t) => sum + t.remainingCount)
              : null;
          _events = upcomingEvents.take(3).toList();
          _isLoadingOverview = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _isLoadingOverview = false;
        });
      }
    }
  }

  Future<void> _dismissAnnouncement(Announcement announcement) async {
    if (announcement.notificationId == null) return;
    final res = await EmployeeService.dismissAnnouncement(announcement.notificationId!);
    if (res.success && mounted) {
      setState(() {
        _announcements.removeWhere(
          (a) => a.notificationId == announcement.notificationId,
        );
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Announcement cleared'),
          duration: Duration(seconds: 2),
        ),
      );
    }
  }

  Future<void> _fetchBreakConfigs() async {
    try {
      final response = await EmployeeService.getBreakConfigs();
      if (mounted && response.success) {
        setState(() {
          _breakConfigs = response.data ?? [];
        });
      }
    } catch (e) {
      debugPrint('Error fetching break configs: $e');
    }
  }

  Future<void> _handleCheckInOut() async {
    if (_dashboardData == null) return;

    // Check if already checked out for the day
    if (_dashboardData!.checkinTime != null &&
        _dashboardData!.checkoutTime != null) {
      _showNotification(
        'You have already checked out for today.',
        isError: false,
      );
      return;
    }

    if (_dashboardData!.isCheckedIn) {
      final sure = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Check out for today?'),
          content: const Text('You cannot check in again until your next working day. For a pause, start a break instead.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep working')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Check out')),
          ],
        ),
      );
      if (sure != true || !mounted) return;
    }

    setState(() {
      _checkInOutLoading = true;
    });

    try {
      final isCheckedIn = _dashboardData!.isCheckedIn;

      // For check-in: get fresh location and validate geofence
      if (!isCheckedIn) {
        final config = GeofenceService.cachedConfig;
        if (config != null && config.geofenceRequired && !config.isWfh) {
          setState(() => _locationLoading = true);
          final position = await GeofenceService.getCurrentPosition();
          if (!mounted) return;
          setState(() => _locationLoading = false);
          if (position == null) {
            setState(() => _checkInOutLoading = false);
            _showNotification(
              'Could not find your location. Turn on location and try again.',
              isError: true,
            );
            return;
          }
          if (GeofenceService.isReducedAccuracy) {
            setState(() => _checkInOutLoading = false);
            if (!mounted) return;
            final open = await showDialog<bool>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('Turn on precise location'),
                content: const Text(
                  'Your phone only shares a rough location. Turn on "Use precise location" for this app, then check in again.',
                ),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                  FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Open settings')),
                ],
              ),
            );
            if (open == true) await GeofenceService.openAppSettings();
            return;
          }
          final locStatus = GeofenceService.checkStatus(position, config);
          if (mounted) setState(() => _locationStatus = locStatus);
          if (!locStatus.isAtOffice) {
            setState(() => _checkInOutLoading = false);
            final away = locStatus.distanceMeters;
            _showNotification(
              away == null
                  ? 'You need to be at the office to check in.'
                  : 'You need to be at the office to check in. You are ${away >= 1000 ? '${(away / 1000).toStringAsFixed(1)} km' : '${away.round()} m'} away.',
              isError: true,
            );
            return;
          }
        }
      }

      final response = isCheckedIn
          ? await EmployeeService.checkOut()
          : await EmployeeService.checkIn(
              lat: _locationStatus?.lat,
              lon: _locationStatus?.lon,
            );

      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });

        if (response.success) {
          isCheckedIn ? _showNotification(response.message ?? 'Saved', isError: false) : showDone(context, 'You are checked in');
          await _fetchDashboardData();
        } else {
          _showNotification(
            response.message ?? 'That did not work. Try again.',
            isError: true,
          );
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });
        _showNotification('No connection. Check your internet and try again.', isError: true);
      }
    }
  }

  Future<void> _handleStartBreak(BreakConfig config) async {
    setState(() {
      _checkInOutLoading = true;
    });

    try {
      final response = await EmployeeService.startBreak(config.id);

      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });

        if (response.success) {
          _showNotification('Started ${config.displayName}', isError: false);
          // Schedule break-end notifications if duration is known
          final dur = config.durationMinutes;
          if (dur != null && dur > 0) {
            BreakNotificationService.scheduleBreakEnd(
              breakDurationMinutes: dur,
              breakName: config.displayName,
            );
          }
          await _fetchDashboardData();
        } else {
          _showNotification(response.message ?? 'Failed to start break', isError: true);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });
        _showNotification('No connection. Check your internet and try again.', isError: true);
      }
    }
  }

  Future<void> _handleEndBreak() async {
    if (_dashboardData?.activeBreak == null) return;
    
    setState(() {
      _checkInOutLoading = true;
    });

    try {
      // The backend expects 'action': 'end'. The service endBreak method is called.
      // We pass 0 or active break ID, the backend usually just ends the current active session anyway.
      final breakId = _dashboardData!.activeBreak!.breakConfigId ?? 0;
      final response = await EmployeeService.endBreak(breakId);

      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });

        if (response.success) {
          BreakNotificationService.cancel();
          _showNotification('Break ended', isError: false);
          await _fetchDashboardData();
        } else {
          _showNotification(response.message ?? 'Failed to end break', isError: true);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _checkInOutLoading = false;
        });
        _showNotification('No connection. Check your internet and try again.', isError: true);
      }
    }
  }

  void _showNotification(String message, {required bool isError}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? const Color(0xFFDC2626) : const Color(0xFF047857),
        duration: const Duration(seconds: 5),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  static const _usualLinks = ['/employee/leave-application', '/employee/my-tasks', '/employee/holidays', '/employee/personal-calendar', '/employee/seat-booking', AppPage.teams];

  /// The one number worth knowing before opening a page.
  String? _noteOf(String path) {
    final left = _leaveDaysLeft;
    return switch (path) {
      '/employee/leave-application' when left != null => '${left % 1 == 0 ? left.toInt() : left} left',
      '/employee/my-tasks' when _openTasks != null => '$_openTasks open',
      _ => null,
    };
  }

  @override
  Widget build(BuildContext context) {
    final d = _dashboardData;
    if (d == null) {
      return _isLoading
          ? const PageSkeleton(padding: EdgeInsets.fromLTRB(16, 12, 16, 16))
          : EmptyState.error(title: 'Could not load your dashboard', message: 'Check your connection and try again.', onAction: _fetchDashboardData);
    }
    final pr = _presence;
    void go(String route) => Navigator.pushNamed(context, route);

    final today = <Widget>[
      _GreetingHeader(name: d.employeeName ?? ''),
      const SizedBox(height: 12),
      const SearchBox(),
      _LocationStatusBadge(
        locationStatus: _locationStatus,
        isLoading: _locationLoading,
        geofenceRequired: GeofenceService.cachedConfig?.geofenceRequired ?? false,
        onRefresh: _initGeofence,
      ),
      const SizedBox(height: 12),
      TodayCard(data: d, presence: pr, busy: _checkInOutLoading, onCheckInOut: _handleCheckInOut, onRefresh: _fetchDashboardData),
      if (d.isCheckedIn)
        _BreakButtons(
          hasActiveBreak: d.hasActiveBreak,
          activeBreakName: d.activeBreak?.breakChoice ?? 'break',
          configs: _breakConfigs,
          isLoading: _checkInOutLoading,
          onStart: _handleStartBreak,
          onEnd: _handleEndBreak,
        ),
      if (pr != null && pr.isVisible) ...[const SizedBox(height: 12), PresenceCard(presence: pr)],
      WeekHoursCard(fullDaySeconds: d.dayProgress?.fullDaySeconds ?? 0, todaySeconds: d.dayProgress?.liveSeconds(), version: _loads),
    ];
    final more = <Widget>[
      const QuickLinksTitle(usual: _usualLinks),
      const SizedBox(height: 4),
      ValueListenableBuilder(
        valueListenable: QuickLinks.chosen,
        builder: (_, _, _) => _Shortcuts([
          for (final (i, p) in QuickLinks.pages(_usualLinks).indexed)
            _Shortcut(p.icon, p.name, _noteOf(p.path), p.path == AppPage.teams ? const Color(0xFF4F52B2) : [AppStitchTheme.primary, AppStitchTheme.second, AppStitchTheme.third][i % 3], () => p.open(context)),
        ]),
      ),
      _PendingRequestsSection(onNavigate: go),
      _EventsList(isLoading: _isLoadingOverview, events: _events, onViewAll: () => go('/employee/personal-calendar')),
      if (_announcements.isNotEmpty) _AnnouncementsCarousel(items: _announcements, controller: _announcementPager, onDismiss: _dismissAnnouncement),
      const SizedBox(height: 20),
      const OutlookMailCard(),
    ];
    // Side by side on tablets, one column on phones.
    final wide = MediaQuery.sizeOf(context).width >= 840;

    return RefreshIndicator(
      onRefresh: _fetchDashboardData,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: wide ? 1080 : 620),
              child: wide
                  ? Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: today)),
                        const SizedBox(width: 20),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: more)),
                      ],
                    )
                  : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [...today, const SizedBox(height: 14), ...more]),
            ),
          ),
        ],
      ),
    );
  }
}

/// Title of a dashboard section, with an optional link on the right.
class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.title, {this.action, this.onAction});
  final String title;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 6, left: 2),
        child: Row(
          children: [
            Expanded(child: Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 18)))),
            if (action != null) TextButton(onPressed: onAction, child: Text(action!)) else const SizedBox(height: 44),
          ],
        ),
      );
}

class _PendingRequestsSection extends StatelessWidget {
  const _PendingRequestsSection({required this.onNavigate});

  final ValueChanged<String> onNavigate;

  @override
  Widget build(BuildContext context) {
    final items = _pendingItems();
    if (items.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _SectionTitle('My pending requests'),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            for (final i in items)
              GlassCard(
                borderRadius: 16,
                padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
                onTap: () => onNavigate(i.route),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(i.icon, size: 20, color: i.color),
                    const SizedBox(width: 8),
                    Text(i.label, style: Theme.of(context).textTheme.labelLarge),
                    const SizedBox(width: 10),
                    Badge(backgroundColor: i.color, largeSize: 22, padding: const EdgeInsets.symmetric(horizontal: 7), textStyle: const TextStyle(fontFamily: AppStitchTheme.font, fontSize: 12.5, fontWeight: FontWeight.w800), label: Text('${i.count}')),
                  ],
                ),
              ),
          ],
        ),
      ],
    );
  }

  List<_PendingItem> _pendingItems() {
    final all = [
      _PendingItem(
        icon: Icons.beach_access_rounded,
        label: 'Leave',
        count: NotificationService.leaveApplicationBadge,
        color: const Color(0xFF7C3AED),
        route: '/employee/leave-application',
      ),
      _PendingItem(
        icon: Icons.home_work_rounded,
        label: 'Work from home',
        count: NotificationService.wfhRequestsBadge,
        color: const Color(0xFF0E7490),
        route: '/employee/wfh-request',
      ),
      _PendingItem(
        icon: Icons.receipt_long_rounded,
        label: 'Expenses',
        count: NotificationService.reimbursementsBadge,
        color: const Color(0xFF047857),
        route: '/employee/reimbursement',
      ),
      _PendingItem(
        icon: Icons.account_balance_rounded,
        label: 'Loan',
        count: NotificationService.loanApplicationsBadge,
        color: const Color(0xFFB45309),
        route: '/employee/loan-application',
      ),
      _PendingItem(
        icon: Icons.devices_rounded,
        label: 'Assets',
        count: NotificationService.assetRequestsBadge,
        color: AppStitchTheme.violet,
        route: '/employee/asset-requests',
      ),
      _PendingItem(
        icon: Icons.picture_as_pdf_rounded,
        label: 'Payslips',
        count: NotificationService.payslipsBadge,
        color: AppStitchTheme.primary,
        route: '/employee/my-payslips',
      ),
    ];
    return all.where((e) => e.count > 0).toList();
  }
}

class _PendingItem {
  final IconData icon;
  final String label;
  final int count;
  final Color color;
  final String route;
  const _PendingItem({
    required this.icon,
    required this.label,
    required this.count,
    required this.color,
    required this.route,
  });
}

class _LocationStatusBadge extends StatelessWidget {
  const _LocationStatusBadge({
    required this.locationStatus,
    required this.isLoading,
    required this.geofenceRequired,
    required this.onRefresh,
  });

  final LocationStatus? locationStatus;
  final bool isLoading;
  final bool geofenceRequired;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    if (!geofenceRequired) return const SizedBox.shrink();
    final l = locationStatus;
    final away = l?.distanceMeters;
    final (IconData icon, Color color, String text) = isLoading
        ? (Icons.my_location_rounded, AppStitchTheme.lightOnSurfaceVariant, 'Finding your location')
        : l == null
            ? (Icons.location_off_rounded, AppStitchTheme.warning, 'Location is off. Tap to try again')
            : l.isAtOffice
                ? (Icons.location_on_rounded, AppStitchTheme.success, l.nearestOfficeName == null ? 'You are at the office' : 'You are at ${l.nearestOfficeName}')
                : (
                    Icons.location_on_rounded,
                    AppStitchTheme.danger,
                    away == null ? 'You are away from the office' : '${away >= 1000 ? '${(away / 1000).toStringAsFixed(1)} km' : '${away.round()} m'} from ${l.nearestOfficeName ?? 'the office'}',
                  );
    return Align(
      alignment: Alignment.centerLeft,
      child: TextButton.icon(
        onPressed: isLoading ? null : onRefresh,
        style: TextButton.styleFrom(foregroundColor: color, disabledForegroundColor: color, padding: const EdgeInsets.only(right: 12)),
        icon: Icon(icon, size: 19),
        label: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis),
      ),
    );
  }
}

class _GreetingHeader extends StatelessWidget {
  const _GreetingHeader({required this.name});
  final String name;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final now = DateTime.now();
    final greeting = now.hour < 12 ? 'Good morning' : (now.hour < 17 ? 'Good afternoon' : 'Good evening');
    final first = name.trim().split(' ').first;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(first.isEmpty ? greeting : '$greeting, $first', style: t.headlineSmall?.copyWith(fontSize: 25)),
        Text(DateFormat('EEEE, d MMMM').format(now), style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
      ],
    );
  }
}

class _Shortcut {
  const _Shortcut(this.icon, this.label, this.note, this.color, this.onTap);
  final IconData icon;
  final String label;
  final String? note;
  final Color color;
  final VoidCallback onTap;
}

/// The places people open most, three in a row.
class _Shortcuts extends StatelessWidget {
  const _Shortcuts(this.items);
  final List<_Shortcut> items;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final perRow = MediaQuery.textScalerOf(context).scale(10) > 13 ? 2 : 3;
    return Column(
      children: [
        for (var r = 0; r < items.length; r += perRow)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = r; i < r + perRow; i++) ...[
                    if (i > r) const SizedBox(width: 10),
                    if (i >= items.length)
                      const Spacer()
                    else
                      Expanded(
                        child: GlassCard(
                        borderRadius: 20,
                        padding: const EdgeInsets.fromLTRB(12, 14, 8, 12),
                        onTap: items[i].onTap,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(items[i].icon, color: items[i].color, size: 27),
                            const SizedBox(height: 10),
                            FittedBox(fit: BoxFit.scaleDown, child: Text(items[i].label, style: t.labelLarge)),
                            if (items[i].note != null) Text(items[i].note!, style: t.bodySmall?.copyWith(color: items[i].color, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _AnnouncementsCarousel extends StatelessWidget {
  const _AnnouncementsCarousel({required this.items, required this.controller, required this.onDismiss});
  final List<Announcement> items;
  final PageController controller;
  final ValueChanged<Announcement> onDismiss;

  void _read(BuildContext context, Announcement a) {
    final t = Theme.of(context).textTheme;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(22, 0, 22, 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (a.imageUrl?.isNotEmpty == true)
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: OptimizedImage(imageUrl: a.imageUrl!, memCacheWidth: 1000, fit: BoxFit.contain, borderRadius: BorderRadius.circular(18), errorWidget: const SizedBox.shrink()),
              ),
            Text(tidyMessage(a.title), style: t.headlineSmall),
            const SizedBox(height: 4),
            Text(_formatAnnouncementDate(a.createdAt), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            const SizedBox(height: 14),
            Text(tidyMessage(a.body), style: t.bodyLarge?.copyWith(height: 1.5)),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(
      children: [
        const _SectionTitle('Announcements'),
        SizedBox(
          height: 124 * MediaQuery.textScalerOf(context).scale(10) / 10 + 16,
          child: PageView.builder(
            controller: controller,
            clipBehavior: Clip.none,
            itemCount: items.length,
            itemBuilder: (context, index) {
              final a = items[index];
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
                child: GlassCard(
                  padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
                  onTap: () => _read(context, a),
                  child: Row(
                    children: [
                      if (a.imageUrl?.isNotEmpty == true)
                        OptimizedImage(imageUrl: a.imageUrl!, width: 84, height: 92, memCacheWidth: 260, memCacheHeight: 280, borderRadius: BorderRadius.circular(14), errorWidget: Icon(Icons.campaign_rounded, color: AppStitchTheme.primary))
                      else
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(15)),
                          child: Icon(Icons.campaign_rounded, color: AppStitchTheme.primary),
                        ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(tidyMessage(a.title), maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleMedium),
                            Flexible(child: Text(tidyMessage(a.body), maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
                            Text(_formatAnnouncementDate(a.createdAt), style: t.bodySmall?.copyWith(color: AppStitchTheme.primary, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                      if (a.isDismissible) IconButton(onPressed: () => onDismiss(a), tooltip: 'Remove this announcement', icon: const Icon(Icons.close_rounded, size: 20)),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        if (items.length > 1)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: AnimatedBuilder(
              animation: controller,
              builder: (context, _) {
                final page = controller.positions.length == 1 && controller.position.haveDimensions ? controller.page ?? 0 : 0.0;
                return Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (var i = 0; i < items.length && i < 8; i++)
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        width: (page - i).abs() < 0.5 ? 20 : 7,
                        height: 7,
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(9), color: (page - i).abs() < 0.5 ? AppStitchTheme.primary : const Color(0xFFB9CBE2)),
                      ),
                  ],
                );
              },
            ),
          ),
      ],
    );
  }

  String _formatAnnouncementDate(String dateStr) {
    if (dateStr.isEmpty) return '';
    try {
      final date = DateTime.parse(dateStr);
      final now = DateTime.now();
      final diff = DateTime(now.year, now.month, now.day).difference(DateTime(date.year, date.month, date.day)).inDays;
      if (diff == 0) return 'Today';
      if (diff == 1) return 'Yesterday';
      if (diff < 7) return '$diff days ago';
      return DateFormat('d MMM yyyy').format(date);
    } catch (_) {
      return dateStr.length > 10 ? dateStr.substring(0, 10) : dateStr;
    }
  }
}

class _EventsList extends StatelessWidget {
  const _EventsList({required this.isLoading, required this.events, required this.onViewAll});
  final bool isLoading;
  final List<CalendarEvent> events;
  final VoidCallback onViewAll;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SectionTitle('Coming up', action: 'Open calendar', onAction: onViewAll),
        GlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: isLoading
              ? const Padding(padding: EdgeInsets.all(18), child: Center(child: CircularProgressIndicator()))
              : events.isEmpty
                  ? Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Text('Nothing else planned this month', textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)))
                  : Column(
                      children: [
                        for (final e in events)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 7),
                            child: Row(
                              children: [
                                Container(
                                  width: 48,
                                  padding: const EdgeInsets.symmetric(vertical: 5),
                                  decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(13)),
                                  child: Column(
                                    children: [
                                      Text('${e.date.day}', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800, color: AppStitchTheme.primary, height: 1.15)),
                                      Text(DateFormat('MMM').format(e.date), style: t.labelSmall?.copyWith(color: AppStitchTheme.primaryDim)),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(e.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleSmall),
                                      Text(e.type == 'personal' ? 'Your event' : 'Company calendar', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
        ),
      ],
    );
  }
}

class _BreakButtons extends StatelessWidget {
  const _BreakButtons({required this.hasActiveBreak, required this.activeBreakName, required this.configs, required this.isLoading, required this.onStart, required this.onEnd});

  final bool hasActiveBreak;
  final String activeBreakName;
  final List<BreakConfig> configs;
  final bool isLoading;
  final ValueChanged<BreakConfig> onStart;
  final VoidCallback onEnd;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    if (!hasActiveBreak && configs.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
        child: hasActiveBreak
            ? Row(
                children: [
                  const Icon(Icons.coffee_rounded, color: AppStitchTheme.warning),
                  const SizedBox(width: 12),
                  Expanded(child: Text(sentence(activeBreakName), style: t.titleSmall)),
                  ElevatedButton(onPressed: isLoading ? null : onEnd, child: const Text('End break')),
                ],
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Need a break?', style: t.titleSmall),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final c in configs)
                        ActionChip(
                          onPressed: isLoading ? null : () => onStart(c),
                          avatar: Icon(c.breakChoice == 'meal_break' ? Icons.restaurant_rounded : (c.breakChoice == 'dont_disturb' ? Icons.do_not_disturb_on_rounded : Icons.coffee_rounded), size: 18, color: AppStitchTheme.primary),
                          label: Text((c.durationMinutes ?? 0) > 0 ? '${c.displayName}, ${c.durationMinutes} min' : c.displayName),
                        ),
                    ],
                  ),
                ],
              ),
      ),
    );
  }
}
