import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// One place in the app: what it is called, where it is and the other words people use for it.
class AppPage {
  const AppPage(this.name, this.icon, this.path, [this.words = '', this.forManagers = false]);
  final String name;
  final IconData icon;
  final String path;
  final String words;
  final bool forManagers;

  static const teams = '!teams';

  static const all = [
    AppPage('Check in', Icons.login_rounded, '/employee/dashboard', 'check out dashboard home my work today break punch'),
    AppPage('Leave', Icons.beach_access_rounded, '/employee/leave-application', 'time off vacation sick day holiday absence apply balance'),
    AppPage('My tasks', Icons.task_alt_rounded, '/employee/my-tasks', 'to do work projects'),
    AppPage('Attendance', Icons.calendar_today_rounded, '/employee/attendance', 'hours late overtime timesheet month'),
    AppPage('Payslips', Icons.payments_rounded, '/employee/my-payslips', 'salary pay slip money pdf'),
    AppPage('Calendar', Icons.calendar_month_rounded, '/employee/personal-calendar', 'events meetings outlook'),
    AppPage('Holidays', Icons.celebration_rounded, '/employee/holidays', 'festival public holiday list'),
    AppPage('Work from home', Icons.home_work_rounded, '/employee/wfh-request', 'wfh remote office location'),
    AppPage('Expense claims', Icons.receipt_long_rounded, '/employee/reimbursement', 'reimbursement bill receipt travel money'),
    AppPage('Loans', Icons.account_balance_rounded, '/employee/loan-application', 'advance emi borrow money'),
    AppPage('Book a seat', Icons.event_seat_rounded, '/employee/seat-booking', 'desk office floor'),
    AppPage('Book a room', Icons.meeting_room_rounded, '/employee/room-booking', 'conference meeting room'),
    AppPage('Assets', Icons.devices_rounded, '/employee/asset-requests', 'laptop supplies equipment stationery device'),
    AppPage('Notifications', Icons.notifications_rounded, '/employee/notifications', 'alerts news announcements'),
    AppPage('Teams chat', Icons.forum_rounded, teams, 'microsoft message call colleagues group'),
    AppPage('Learning', Icons.school_rounded, '/employee/learning-management', 'courses training quiz certificate lms'),
    AppPage('Learning corner', Icons.menu_book_rounded, '/employee/learning-corner', 'videos documents guides'),
    AppPage('Performance', Icons.trending_up_rounded, '/employee/performance', 'goals review appraisal feedback kpi'),
    AppPage('Policies', Icons.policy_rounded, '/employee/company-policy', 'company rules handbook hr documents'),
    AppPage('References', Icons.folder_shared_rounded, '/employee/references', 'refer friend candidate hiring job'),
    AppPage('Profile', Icons.person_rounded, '/employee/profile', 'my details photo phone address bank documents'),
    AppPage('Change password', Icons.key_rounded, '/change-password', 'security sign in login'),
    AppPage('Team members', Icons.people_alt_rounded, '/employee/reportees', 'reportees my team staff', true),
    AppPage('Assign tasks', Icons.assignment_rounded, '/employee/assign-task', 'give work team', true),
    AppPage('Leave requests', Icons.event_available_rounded, '/employee/leave-request', 'approve reject team', true),
  ];

  static AppPage? at(String path) => all.where((p) => p.path == path).firstOrNull;

  /// Pages whose name or other words start with what was typed. Names come first.
  static List<AppPage> find(String typed, {bool manager = false}) {
    final asked = typed.toLowerCase().trim().split(RegExp(r'\s+'));
    bool fits(String text) {
      final have = text.toLowerCase().split(' ');
      return asked.every((a) => have.any((h) => h.startsWith(a)));
    }

    final open = all.where((p) => manager || !p.forManagers);
    final byName = open.where((p) => fits(p.name)).toList();
    return [...byName, ...open.where((p) => !byName.contains(p) && fits('${p.name} ${p.words}'))];
  }

  void open(BuildContext context) => path == teams ? openTeams(context) : Navigator.pushNamed(context, path);
}

/// Where a chat lives in Microsoft Teams: with one person, or the list of chats.
@visibleForTesting
String teamsChat([String email = '']) => 'teams.microsoft.com/l/chat/0/0${email.trim().isEmpty ? '' : '?users=${Uri.encodeQueryComponent(email.trim())}'}';

Future<void> openTeams(BuildContext context, {String email = ''}) async {
  final m = ScaffoldMessenger.of(context);
  for (final link in ['msteams://${teamsChat(email)}', 'https://${teamsChat(email)}']) {
    try {
      if (await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // Teams is not installed: the next link opens it in the browser.
    }
  }
  m.showSnackBar(const SnackBar(content: Text('Could not open Microsoft Teams')));
}
