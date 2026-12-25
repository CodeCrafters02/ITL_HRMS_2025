import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import 'package:intl/intl.dart';
import '../../models/calendar_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class HolidaysListPage extends StatefulWidget {
  const HolidaysListPage({super.key});

  @override
  State<HolidaysListPage> createState() => _HolidaysListPageState();
}

class _HolidaysListPageState extends State<HolidaysListPage> with SafeState {
  List<CalendarEvent> _holidays = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchHolidays();
  }

  Future<void> _fetchHolidays() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final response = await EmployeeService.getCalendarEvents();

      if (response.success && response.data != null) {
        final now = DateTime.now();
        final today = DateTime(now.year, now.month, now.day);

        // Filter to only upcoming holidays (date >= today)
        final upcomingHolidays = response.data!
            .where((event) => !event.date.isBefore(today))
            .toList();

        upcomingHolidays.sort((x, y) => x.date.compareTo(y.date));

        setState(() {
          _holidays = upcomingHolidays;
          _isLoading = false;
        });
      } else {
        setState(() {
          _error = response.message ?? 'Failed to load holidays';
          _isLoading = false;
        });
      }
    } catch (e) {
      setState(() {
        _error = 'Error: ${e.toString()}';
        _isLoading = false;
      });
    }
  }

  String _getDaysUntil(DateTime eventDate) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final target = DateTime(eventDate.year, eventDate.month, eventDate.day);

    final diff = target.difference(today).inDays;

    if (diff == 0) return 'Today';
    if (diff == 1) return 'Tomorrow';
    return 'In $diff days';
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
                _buildHeader(),
                const SizedBox(height: 16),
                Expanded(child: _buildBody()),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return AppHeader(
title: 'Holidays',
subtitle: _holidays.isEmpty ? null : '${_holidays.length} coming up',
showBackButton: true,
);
  }

  Widget _buildBody() {
    if (_isLoading) return const PageSkeleton();
    if (_error != null) return EmptyState.error(title: 'Could not load holidays', message: 'Check your connection and try again.', onAction: _fetchHolidays);
    if (_holidays.isEmpty) {
      return const EmptyState(icon: Icons.celebration_rounded, title: 'No holidays coming up', message: 'New holidays show up here when HR adds them.', color: AppStitchTheme.kpiHolidays);
    }
    return RefreshIndicator(
      onRefresh: _fetchHolidays,
      child: ListView.separated(
        padding: const EdgeInsets.only(bottom: 24),
        itemCount: _holidays.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (_, i) => _buildHolidayCard(_holidays[i]),
      ),
    );
  }

  Widget _buildHolidayCard(CalendarEvent holiday) {
    final t = Theme.of(context).textTheme;
    return GlassCard(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          Container(
            width: 58,
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(
              gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFFD9580A), Color(0xFFB45309)]),
              borderRadius: BorderRadius.circular(17),
            ),
            child: Column(
              children: [
                Text('${holiday.date.day}', style: const TextStyle(fontSize: 22, height: 1.1, fontWeight: FontWeight.w900, color: Colors.white)),
                Text(DateFormat('MMM').format(holiday.date), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Colors.white)),
              ],
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(holiday.title, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800)),
                Text(DateFormat(holiday.date.year == DateTime.now().year ? 'EEEE' : 'EEEE, yyyy').format(holiday.date), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(_getDaysUntil(holiday.date), style: t.labelLarge?.copyWith(color: AppStitchTheme.kpiHolidays)),
        ],
      ),
    );
  }
}
