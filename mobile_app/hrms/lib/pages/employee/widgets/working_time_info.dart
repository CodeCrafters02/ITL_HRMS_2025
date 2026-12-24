import 'package:flutter/material.dart';

import '../../../models/dashboard_model.dart';
import '../../../theme/app_stitch_theme.dart';

String _span(int seconds) {
  final h = seconds ~/ 3600, m = seconds % 3600 ~/ 60;
  return h == 0 ? '${m}m' : (m == 0 ? '${h}h' : '${h}h ${m}m');
}

/// Opens the shift times, which hours count and how many are needed.
class WorkingTimeButton extends StatelessWidget {
  const WorkingTimeButton({super.key, required this.time, required this.progress});

  final WorkingTime time;
  final DayProgress progress;

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.centerLeft,
        child: TextButton.icon(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48), foregroundColor: AppStitchTheme.primary),
          onPressed: () => showModalBottomSheet<void>(
            context: context,
            isScrollControlled: true,
            useSafeArea: true,
            showDragHandle: true,
            backgroundColor: Colors.white,
            builder: (_) => _WorkingTimeSheet(time: time, progress: progress),
          ),
          icon: const Icon(Icons.info_outline_rounded, size: 20),
          label: const Text('My working hours', style: TextStyle(fontWeight: FontWeight.w700)),
        ),
      );
}

class _WorkingTimeSheet extends StatelessWidget {
  const _WorkingTimeSheet({required this.time, required this.progress});

  final WorkingTime time;
  final DayProgress progress;

  @override
  Widget build(BuildContext context) {
    final off = progress.state == 'off_day';
    final counted = time.countedFrom.isNotEmpty && time.countedUntil.isNotEmpty;
    final rows = [
      ('Shift', time.start.isEmpty ? 'Not assigned' : '${time.start} to ${time.end}'),
      ('Time counts', counted ? 'From ${time.countedFrom} to ${time.countedUntil}' : 'Your first activity decides'),
      ('Full day', _span(progress.fullDaySeconds)),
      ('Half day', _span(progress.halfDaySeconds)),
      ('Worked so far', _span(progress.liveSeconds())),
      ('Breaks so far', _span(time.breakMinutes * 60)),
    ];
    final rules = [
      if (counted) 'Work before ${time.countedFrom} or after ${time.countedUntil} is not counted.',
      '${time.teams ? 'Time counts while Teams shows you as Available, Busy or Do not disturb. Away and Offline do not count.' : 'Time counts from check in to check out.'} Breaks are taken off.',
      off ? 'Today is a day off, so all the time you work is overtime.' : 'Work beyond ${_span(progress.fullDaySeconds)} is overtime.',
      if (time.start.isNotEmpty && !off && time.graceMinutes != null) 'You are marked late if you start more than ${time.graceMinutes} minutes after ${time.start}.',
    ];
    const muted = TextStyle(fontSize: 14, color: Color(0xFF475569), height: 1.45);
    const strong = TextStyle(fontSize: 15, color: Color(0xFF0F172A), fontWeight: FontWeight.w700);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('My working hours', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
          const SizedBox(height: 2),
          Text(time.shift == null ? 'You have no shift yet' : '${time.shift} shift', style: muted),
          const SizedBox(height: 14),
          for (final (label, value) in rows)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 7),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: 112, child: Text(label, style: muted)),
                  Expanded(child: Text(value, style: strong)),
                ],
              ),
            ),
          const Divider(height: 28),
          for (final rule in rules)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [const Text('•  ', style: muted), Expanded(child: Text(rule, style: muted))],
              ),
            ),
        ],
      ),
    );
  }
}
