import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:quick_actions/quick_actions.dart';

import '../models/dashboard_model.dart';
import '../pages/employee/widgets/today_card.dart' show sayTime;
import '../theme/brand.dart';

/// Ways into the app from the phone's home screen: the check-in widget (Android) and the list under the app icon.
class AppEntry {
  AppEntry._();

  static const _home = MethodChannel('people_suite/home');
  static const _links = [
    ShortcutItem(type: '/employee/dashboard', localizedTitle: 'Check in', icon: 'short_check'),
    ShortcutItem(type: '/employee/leave-application', localizedTitle: 'Leave', icon: 'short_leave'),
    ShortcutItem(type: '/employee/attendance', localizedTitle: 'Attendance', icon: 'short_time'),
    ShortcutItem(type: '/employee/my-payslips', localizedTitle: 'Payslips', icon: 'short_payslip'),
  ];

  /// The page asked for. The home page opens it, so signing in and unlocking always come first.
  static final wanted = ValueNotifier<String?>(null);

  static bool get _android => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
  static bool get _phone => _android || (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS);

  @visibleForTesting
  static void ask(String? path) {
    if (_links.any((l) => l.type == path)) wanted.value = path;
  }

  static Future<void> start() async {
    if (!_phone) return;
    try {
      await const QuickActions().initialize(ask);
      if (!_android) return;
      _home.setMethodCallHandler((call) async {
        if (call.method == 'open') ask(call.arguments as String?);
      });
      ask(await _home.invokeMethod<String>('takeOpen'));
    } catch (_) {}
  }

  static Future<void> signedIn() async {
    if (!_phone) return;
    try {
      await const QuickActions().setShortcutItems(_links);
    } catch (_) {}
  }

  static Future<void> signedOut() async {
    wanted.value = null;
    if (!_phone) return;
    try {
      await const QuickActions().clearShortcutItems();
      if (_android) await _home.invokeMethod('widget', const {});
    } catch (_) {}
  }

  /// What the widget says, and until when that stays true.
  @visibleForTesting
  static ({String title, String line, String button, DateTime until}) words(DashboardData d, bool byTeams, DateTime now) {
    final midnight = DateTime(now.year, now.month, now.day + 1);
    if (d.isCheckedIn) return (title: 'Checked in at ${sayTime(d.checkinTime)}', line: d.hasActiveBreak ? 'You are on a break' : 'Have a good day', button: 'Open', until: now.add(const Duration(hours: 14)));
    if (d.checkoutTime != null) return (title: 'Checked out at ${sayTime(d.checkoutTime)}', line: 'See you next time', button: 'Open', until: midnight);
    if (byTeams) return (title: 'Teams records your time', line: 'Open the app to see today', button: 'Open', until: now.add(const Duration(days: 7)));
    return (title: 'Not checked in yet', line: 'Open the app to check in', button: 'Check in', until: midnight);
  }

  static Future<void> show(DashboardData d, {bool byTeams = false}) async {
    if (!_android) return;
    final w = words(d, byTeams, DateTime.now());
    try {
      await _home.invokeMethod('widget', {'title': w.title, 'line': w.line, 'button': w.button, 'until': w.until.millisecondsSinceEpoch, 'color': Brand.now.primary.toARGB32()});
    } catch (_) {}
  }
}
