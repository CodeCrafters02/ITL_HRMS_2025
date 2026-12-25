import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';

const taskStatuses = {'todo': 'To do', 'inprogress': 'In progress', 'inreview': 'In review', 'done': 'Done'};
const taskGroups = ['Overdue', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'No due date', 'Done'];

Color taskStatusColor(String s) => switch (s) {
      'done' => AppStitchTheme.success,
      'inprogress' => AppStitchTheme.primary,
      'inreview' => AppStitchTheme.violet,
      _ => AppStitchTheme.lightOnSurfaceVariant,
    };

/// The heading a task goes under, from its due date.
String taskGroup(String deadline, {required bool done, DateTime? now}) {
  if (done) return 'Done';
  final due = DateTime.tryParse(deadline);
  if (due == null) return 'No due date';
  final n = now ?? DateTime.now();
  final days = DateTime.utc(due.year, due.month, due.day).difference(DateTime.utc(n.year, n.month, n.day)).inDays;
  if (days < 0) return 'Overdue';
  return switch (days) { 0 => 'Today', 1 => 'Tomorrow', <= 7 => 'Next 7 days', _ => 'Later' };
}
