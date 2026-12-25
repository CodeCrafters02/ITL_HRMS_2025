import 'package:flutter/material.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/app_header.dart';
import 'package:intl/intl.dart';
import '../../models/notification_model.dart';
import '../../services/employee_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key});

  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> with SafeState {
  List<NotificationModel> _notifications = [];
  bool _loading = false;
  String? _error;
  final String _readIdsKey = 'readNotificationIds';

  @override
  void initState() {
    super.initState();
    _fetchNotifications();
  }

  Future<void> _fetchNotifications() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    final response = await EmployeeService.getAllNotifications();

    if (response.success && response.data != null) {
      setState(() {
        _notifications = response.data!;
        _loading = false;
      });
      if (_notifications.isNotEmpty) {
        _markAllAsRead();
      }
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load notifications';
        _loading = false;
      });
    }
  }

  Future<void> _markAllAsRead() async {
    final prefs = await SharedPreferences.getInstance();
    final allIds = _notifications.map((n) => n.id).toList();
    await prefs.setStringList(_readIdsKey, allIds);
  }


  List<Map<String, dynamic>> _groupByDate(
    List<NotificationModel> notifications,
  ) {
    final Map<String, List<NotificationModel>> groups = {};
    final today = DateTime.now();
    final yesterday = DateTime(today.year, today.month, today.day - 1);

    for (final notification in notifications) {
      final nDate = DateTime(
        notification.date.year,
        notification.date.month,
        notification.date.day,
      );
      String label;

      if (nDate.year == today.year &&
          nDate.month == today.month &&
          nDate.day == today.day) {
        label = 'Today';
      } else if (nDate.year == yesterday.year &&
          nDate.month == yesterday.month &&
          nDate.day == yesterday.day) {
        label = 'Yesterday';
      } else {
        label = DateFormat('d MMM yyyy').format(notification.date);
      }

      if (!groups.containsKey(label)) {
        groups[label] = [];
      }
      groups[label]!.add(notification);
    }

    final sortedLabels = groups.keys.toList()
      ..sort((a, b) {
        if (a == 'Today') return -1;
        if (b == 'Today') return 1;
        if (a == 'Yesterday') return -1;
        if (b == 'Yesterday') return 1;
        try {
          return DateFormat(
            'd MMM yyyy',
          ).parse(b).compareTo(DateFormat('d MMM yyyy').parse(a));
        } catch (e) {
          return b.compareTo(a);
        }
      });

    return sortedLabels.map((label) {
      final items = groups[label]!;
      items.sort((a, b) => b.date.compareTo(a.date));
      return {'label': label, 'items': items};
    }).toList();
  }


  Widget _buildNotificationCard(NotificationModel n) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        padding: const EdgeInsets.all(14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            IconTile(n.isReminder ? Icons.alarm_rounded : Icons.notifications_rounded, color: n.isReminder ? AppStitchTheme.warning : AppStitchTheme.primary, size: 42),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(tidyMessage(n.title), style: t.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
                  if (n.description.isNotEmpty) Text(tidyMessage(n.description), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, height: 1.4)),
                  if (n.isReminder) Text('Reminder', style: t.bodySmall?.copyWith(color: AppStitchTheme.warning, fontWeight: FontWeight.w700)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: Column(
              children: [
                AppHeader(
title: 'Notifications',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _fetchNotifications,
                        tooltip: 'Refresh',
                        icon: const Icon(Icons.refresh_rounded),
                      ),
],
),
                const SizedBox(height: 12),
                Expanded(
                  child: _loading
                      ? const PageSkeleton()
                      : _error != null
                          ? _buildErrorState()
                          : _notifications.isEmpty
                              ? _buildEmptyState()
                              : _buildNotificationsList(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load your notifications', message: 'Check your connection and try again.', onAction: _fetchNotifications);

  Widget _buildEmptyState() => EmptyState(icon: Icons.notifications_none_rounded, title: 'You are all caught up', message: 'News about your leave, tasks and pay shows up here.');

  Widget _buildNotificationsList() => RefreshIndicator(
        onRefresh: _fetchNotifications,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            for (final group in _groupByDate(_notifications)) ...[
              Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 8), child: Text(group['label'] as String, style: Theme.of(context).textTheme.titleSmall)),
              for (final n in group['items'] as List<NotificationModel>) _buildNotificationCard(n),
            ],
          ],
        ),
      );
}
