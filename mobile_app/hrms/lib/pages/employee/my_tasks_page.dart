import 'package:flutter/material.dart';
import '../../utils/tasks.dart';
import '../../widgets/page_states.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/optimized_image.dart';
import '../../utils/safe_state.dart';
import '../../utils/text.dart';
import 'package:flutter/services.dart';
import '../../models/task_model.dart';
import '../../services/employee_service.dart';
import '../../services/notification_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import '../../widgets/app_header.dart';

class MyTasksPage extends StatefulWidget {
  const MyTasksPage({super.key});

  @override
  State<MyTasksPage> createState() => _MyTasksPageState();
}

class _MyTasksPageState extends State<MyTasksPage> with SafeState {
  List<Task> _tasks = [];
  bool _isLoading = true;
  bool _failed = false;
  int? _expandedTaskId;
  int? _myId;
  final Set<int> _updating = {};

  @override
  void initState() {
    super.initState();
    _fetchTasks();
    NotificationService.updateLastSeen('my_tasks');
  }

  Future<void> _fetchTasks({bool quiet = false}) async {
    if (!quiet) setState(() => _isLoading = _tasks.isEmpty);
    final results = await Future.wait([EmployeeService.getMyTasks(), if (_myId == null) EmployeeService.getCurrentEmployeeId()]);
    final response = results.first as ApiResponse<List<Task>>;
    setState(() {
      if (results.length > 1) _myId = results[1] as int?;
      _isLoading = false;
      _failed = !response.success && _tasks.isEmpty;
      if (response.success) _tasks = response.data ?? [];
    });
  }

  /// A task can be shared: only the part given to me can be changed here.
  Assignment? _mine(List<Assignment> all) => _myId == null ? (all.length == 1 ? all.first : null) : all.where((a) => a.employee == _myId).firstOrNull;

  bool _isDone(Task t) => (_mine(t.assignments)?.status ?? t.status) == 'done';
  String _groupOf(Task t) => taskGroup(t.deadline, done: _isDone(t));

  Future<void> _setStatus(Assignment mine, String status) async {
    if (status == mine.status || !_updating.add(mine.id)) return;
    setState(() {});
    HapticFeedback.selectionClick();
    final response = await EmployeeService.updateAssignmentStatus(mine.id, status);
    if (response.success) await _fetchTasks(quiet: true); // progress is worked out by the server
    if (!mounted) return;
    setState(() => _updating.remove(mine.id));
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(response.success ? 'Moved to ${taskStatuses[status]!.toLowerCase()}' : 'Could not change this. Try again.')));
  }

  @override
  Widget build(BuildContext context) {
    final canPop = ModalRoute.of(context)?.canPop ?? false;
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              children: [
                if (canPop) ...[const AppHeader(title: 'My tasks', showBackButton: true), const SizedBox(height: 12)],
                Expanded(child: _body(context)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context) {
    if (_isLoading) return const PageSkeleton();
    if (_failed) return EmptyState.error(title: 'Could not load your tasks', message: 'Check your connection and try again.', onAction: _fetchTasks);
    if (_tasks.isEmpty) return const EmptyState(icon: Icons.task_alt_rounded, title: 'No tasks right now', message: 'Tasks your manager gives you show up here.');
    final t = Theme.of(context).textTheme;
    final byGroup = <String, List<Task>>{};
    for (final task in [..._tasks]..sort((a, b) => a.deadline.compareTo(b.deadline))) {
      byGroup.putIfAbsent(_groupOf(task), () => []).add(task);
    }
    return RefreshIndicator(
      onRefresh: () => _fetchTasks(quiet: true),
      child: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          for (final g in taskGroups)
            if (byGroup[g] != null) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
                child: Text('$g (${byGroup[g]!.length})', style: t.titleSmall?.copyWith(color: g == 'Overdue' ? AppStitchTheme.danger : null)),
              ),
              for (final task in byGroup[g]!) Padding(padding: const EdgeInsets.only(bottom: 10), child: _card(context, task)),
            ],
        ],
      ),
    );
  }

  Widget _card(BuildContext context, Task task) {
    final t = Theme.of(context).textTheme;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    final open = _expandedTaskId == task.id;
    final mine = _mine(task.assignments);
    final done = _isDone(task);
    final late = _groupOf(task) == 'Overdue';
    final others = task.assignments.where((a) => a.id != mine?.id).toList();
    final high = task.priority.toLowerCase() == 'high';
    return GlassCard(
      padding: const EdgeInsets.fromLTRB(6, 8, 14, 12),
      onTap: () => setState(() => _expandedTaskId = open ? null : task.id),
      child: AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        alignment: Alignment.topCenter,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 48,
              height: 48,
              child: mine != null && _updating.contains(mine.id)
                  ? const Padding(padding: EdgeInsets.all(13), child: CircularProgressIndicator(strokeWidth: 2.5))
                  : IconButton(
                      onPressed: mine == null ? null : () => _setStatus(mine, done ? 'todo' : 'done'),
                      tooltip: mine == null ? 'Not given to you' : (done ? 'Mark as not done' : 'Mark as done'),
                      icon: Icon(done ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, size: 27, color: done ? AppStitchTheme.success : muted),
                    ),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: 4),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: Text(task.title, maxLines: open ? null : 2, overflow: open ? null : TextOverflow.ellipsis, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800, color: done ? muted : null, decoration: done ? TextDecoration.lineThrough : null))),
                      Icon(open ? Icons.expand_less_rounded : Icons.expand_more_rounded, color: muted),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 10,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (task.deadline.isNotEmpty) Text('Due ${sayDate(task.deadline)}', style: t.bodyMedium?.copyWith(color: late ? AppStitchTheme.danger : muted, fontWeight: late ? FontWeight.w700 : null)),
                      if (high && !done) const StatusPill('', label: 'High priority', color: AppStitchTheme.danger),
                      if (mine != null && !done && mine.status != 'todo') StatusPill('', label: taskStatuses[mine.status] ?? sentence(mine.status), color: taskStatusColor(mine.status)),
                    ],
                  ),
                  if (task.progress > 0 && !done) ...[
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(9), child: LinearProgressIndicator(value: (task.progress / 100).clamp(0.0, 1.0), minHeight: 7))),
                        const SizedBox(width: 10),
                        Text('${task.progress}% done', style: t.labelMedium),
                      ],
                    ),
                  ],
                  if (open) ...[
                    if (task.description.isNotEmpty) ...[const SizedBox(height: 12), Text(task.description, style: t.bodyMedium?.copyWith(height: 1.5))],
                    if (mine != null) ...[const SizedBox(height: 14), _statusPicker(mine)],
                    if (others.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Text('Working with you', style: t.labelLarge),
                      const SizedBox(height: 8),
                      Wrap(spacing: 8, runSpacing: 8, children: [for (final a in others) _person(a)]),
                    ],
                    if (task.subtaskDetails.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      Text('Smaller steps', style: t.labelLarge),
                      for (final sub in task.subtaskDetails) _step(context, sub),
                    ],
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _statusPicker(Assignment mine) => Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final e in taskStatuses.entries)
            ChoiceChip(label: Text(e.value), selected: mine.status == e.key, showCheckmark: false, onSelected: _updating.contains(mine.id) ? null : (_) => _setStatus(mine, e.key)),
        ],
      );

  Widget _person(Assignment a) => Container(
        padding: const EdgeInsets.fromLTRB(4, 4, 12, 4),
        decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(99)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            OptimizedAvatar(radius: 13, imageUrl: a.avatarUrl, initials: initialsOf(a.employeeName), backgroundColor: AppStitchTheme.primary),
            const SizedBox(width: 8),
            Flexible(child: Text(a.employeeName, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.labelMedium)),
          ],
        ),
      );

  Widget _step(BuildContext context, Subtask sub) {
    final t = Theme.of(context).textTheme;
    final mine = _mine(sub.assignments);
    final done = (mine?.status ?? sub.status) == 'done';
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppStitchTheme.lightSurface, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(sub.title, style: t.titleSmall?.copyWith(decoration: done ? TextDecoration.lineThrough : null)),
          if (sub.deadline.isNotEmpty) Text('Due ${sayDate(sub.deadline)}', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
          if (sub.description.isNotEmpty) ...[const SizedBox(height: 4), Text(sub.description, style: t.bodyMedium)],
          if (mine != null) ...[const SizedBox(height: 10), _statusPicker(mine)],
        ],
      ),
    );
  }
}
