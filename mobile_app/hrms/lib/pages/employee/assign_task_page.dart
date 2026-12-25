import 'package:flutter/material.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/optimized_image.dart';
import '../../utils/tasks.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../utils/text.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../../models/task_model.dart';
import '../../models/reportee_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import '../../widgets/app_header.dart';

class AssignTaskPage extends StatefulWidget {
  const AssignTaskPage({super.key});

  @override
  State<AssignTaskPage> createState() => _AssignTaskPageState();
}

class _Step {
  final title = TextEditingController();
}

class _AssignTaskPageState extends State<AssignTaskPage> with SafeState {
  bool _loading = true;
  bool _failed = false;
  bool _teamFailed = false;
  bool _saving = false;
  bool _creating = false;
  List<Task> _tasks = [];
  List<Reportee> _team = [];
  String _search = '';
  int? _openId;

  final _title = TextEditingController();
  final _details = TextEditingController();
  DateTime? _due;
  String _priority = 'medium';
  final _people = <int>{};
  int? _ownerId;
  final _steps = <_Step>[];
  String? _problem;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _title.dispose();
    _details.dispose();
    for (final s in _steps) {
      s.title.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = _tasks.isEmpty);
    await Future.wait([_loadTasks(), _loadTeam()]);
    setState(() => _loading = false);
  }

  Future<void> _loadTasks() async {
    final r = await EmployeeService.getAllTasks();
    setState(() {
      _failed = !r.success && _tasks.isEmpty;
      if (r.success) _tasks = r.data ?? [];
    });
  }

  Future<void> _loadTeam() async {
    final id = await EmployeeService.getCurrentEmployeeId();
    final r = id == null ? null : await EmployeeService.getReportees(id);
    setState(() {
      _teamFailed = r == null || !r.success;
      if (!_teamFailed) _team = r!.data ?? [];
    });
  }

  void _clear() {
    _title.clear();
    _details.clear();
    for (final s in _steps) {
      s.title.dispose();
    }
    _steps.clear();
    _people.clear();
    _due = _ownerId = _problem = null;
    _priority = 'medium';
  }

  bool get _started => _title.text.trim().isNotEmpty || _details.text.trim().isNotEmpty || _people.isNotEmpty || _steps.isNotEmpty;

  Future<void> _close() async {
    if (_saving) return;
    if (_started) {
      final drop = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Leave without assigning?'),
          content: const Text('What you typed will be lost.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep writing')),
            TextButton(onPressed: () => Navigator.pop(ctx, true), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Leave')),
          ],
        ),
      );
      if (drop != true || !mounted) return;
    }
    setState(() {
      _creating = false;
      _clear();
    });
  }

  Future<void> _save() async {
    if (_saving) return;
    final problem = _title.text.trim().isEmpty
        ? 'Give the task a name'
        : _due == null
            ? 'Choose a due date'
            : _people.isEmpty
                ? 'Choose who will do it'
                : _steps.any((s) => s.title.text.trim().isEmpty)
                    ? 'Name every step, or remove the empty one'
                    : null;
    if (problem != null) return setState(() => _problem = problem);
    final people = _people.toList();
    final owner = _people.contains(_ownerId) ? _ownerId! : people.first;
    final due = DateFormat('yyyy-MM-dd').format(_due!);
    setState(() {
      _saving = true;
      _problem = null;
    });
    final r = await EmployeeService.createTask(
      title: _title.text.trim(),
      description: _details.text.trim(),
      deadline: due,
      priority: _priority,
      status: 'todo',
      assignedEmployees: people,
      taskOwner: owner,
      subtasks: _steps.isEmpty
          ? null
          : [for (final s in _steps) {'title': s.title.text.trim(), 'description': '', 'deadline': due, 'priority': 'medium', 'assignedEmployees': people, 'taskOwner': owner}],
    );
    if (!mounted) return;
    setState(() {
      _saving = false;
      if (r.success) {
        _creating = false;
        _clear();
      } else {
        _problem = 'Could not assign this task. Check your connection and try again.';
      }
    });
    if (!r.success) return;
    HapticFeedback.mediumImpact();
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Task assigned')));
    _loadTasks();
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: !_creating,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) _close();
        },
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: StitchBackground(
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                child: Column(
                  children: [
                    AppHeader(title: _creating ? 'New task' : 'Team tasks', showBackButton: true),
                    const SizedBox(height: 12),
                    Expanded(child: _creating ? _form() : _list()),
                  ],
                ),
              ),
            ),
          ),
          floatingActionButton: _creating || _loading || _failed
              ? null
              : FloatingActionButton.extended(onPressed: () => setState(() => _creating = true), icon: const Icon(Icons.add_rounded), label: const Text('New task')),
        ),
      );

  Widget _list() {
    if (_loading) return const PageSkeleton();
    if (_failed) return EmptyState.error(title: 'Could not load the tasks', message: 'Check your connection and try again.', onAction: _load);
    if (_tasks.isEmpty) return const EmptyState(icon: Icons.assignment_rounded, title: 'No team tasks yet', message: 'Tasks you give your team show up here.');
    final t = Theme.of(context).textTheme;
    final q = _search.trim().toLowerCase();
    final groups = <String, List<Task>>{};
    for (final task in [..._tasks]..sort((a, b) => a.deadline.compareTo(b.deadline))) {
      if (task.title.toLowerCase().contains(q) || task.assignments.any((a) => a.employeeName.toLowerCase().contains(q))) {
        groups.putIfAbsent(taskGroup(task.deadline, done: task.status == 'done'), () => []).add(task);
      }
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 96),
        children: [
          TextField(onChanged: (v) => setState(() => _search = v), decoration: const InputDecoration(hintText: 'Search by task or person', prefixIcon: Icon(Icons.search_rounded))),
          const SizedBox(height: 12),
          if (groups.isEmpty) const EmptyState(icon: Icons.search_off_rounded, title: 'Nothing found', message: 'Try another word.'),
          for (final g in taskGroups)
            if (groups[g] != null) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
                child: Text('$g (${groups[g]!.length})', style: t.titleSmall?.copyWith(color: g == 'Overdue' ? AppStitchTheme.danger : null)),
              ),
              for (final task in groups[g]!) Padding(padding: const EdgeInsets.only(bottom: 10), child: _card(task, g == 'Overdue')),
            ],
        ],
      ),
    );
  }

  Widget _card(Task task, bool late) {
    final t = Theme.of(context).textTheme;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    final open = _openId == task.id;
    return GlassCard(
      onTap: () => setState(() => _openId = open ? null : task.id),
      padding: const EdgeInsets.all(16),
      child: AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        alignment: Alignment.topCenter,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: Text(task.title, maxLines: open ? null : 2, overflow: open ? null : TextOverflow.ellipsis, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800))),
                const SizedBox(width: 8),
                Icon(open ? Icons.expand_less_rounded : Icons.expand_more_rounded, color: muted),
              ],
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 10,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (task.deadline.isNotEmpty) Text('Due ${sayDate(task.deadline)}', style: t.bodyMedium?.copyWith(color: late ? AppStitchTheme.danger : muted, fontWeight: late ? FontWeight.w700 : null)),
                StatusPill('', label: taskStatuses[task.status] ?? sentence(task.status), color: taskStatusColor(task.status)),
                if (task.priority.toLowerCase() == 'high') const StatusPill('', label: 'High priority', color: AppStitchTheme.danger),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(9), child: LinearProgressIndicator(value: (task.progress / 100).clamp(0.0, 1.0), minHeight: 7))),
                const SizedBox(width: 10),
                Text('${task.progress}% done', style: t.labelMedium),
              ],
            ),
            if (open) ...[
              if (task.description.isNotEmpty) ...[const SizedBox(height: 14), Text(task.description, style: t.bodyMedium?.copyWith(height: 1.5))],
              for (final a in task.assignments)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Row(
                    children: [
                      OptimizedAvatar(radius: 16, imageUrl: a.avatarUrl, initials: initialsOf(a.employeeName), backgroundColor: AppStitchTheme.primary),
                      const SizedBox(width: 10),
                      Expanded(child: Text(a.employeeName, style: t.titleSmall)),
                      const SizedBox(width: 8),
                      StatusPill('', label: taskStatuses[a.status] ?? sentence(a.status), color: taskStatusColor(a.status)),
                    ],
                  ),
                ),
              if (task.subtaskDetails.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text('Smaller steps', style: t.labelLarge),
                for (final s in task.subtaskDetails)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Row(
                      children: [
                        Icon(s.status == 'done' ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, size: 20, color: s.status == 'done' ? AppStitchTheme.success : muted),
                        const SizedBox(width: 10),
                        Expanded(child: Text(s.title, style: t.bodyMedium)),
                      ],
                    ),
                  ),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _form() {
    final t = Theme.of(context).textTheme;
    Widget part(String title, List<Widget> children) => Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: GlassCard(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 14), ...children]),
          ),
        );
    final chosen = _team.where((r) => _people.contains(r.id)).toList();
    return ListView(
      padding: const EdgeInsets.only(bottom: 24),
      children: [
        part('What needs doing', [
          TextField(controller: _title, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Task')),
          const SizedBox(height: 14),
          TextField(controller: _details, minLines: 2, maxLines: 5, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Details (optional)', alignLabelWithHint: true)),
          const SizedBox(height: 14),
          PickerField(
            label: 'Due date',
            value: _due == null ? null : sayDate(_due),
            onTap: () async {
              final now = DateUtils.dateOnly(DateTime.now());
              final d = await showDatePicker(context: context, initialDate: _due ?? now.add(const Duration(days: 1)), firstDate: now, lastDate: DateTime(now.year + 2, now.month, now.day));
              if (d != null) setState(() => _due = d);
            },
          ),
          const SizedBox(height: 14),
          Text('Priority', style: t.labelLarge),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [for (final p in const ['low', 'medium', 'high']) ChoiceChip(label: Text(sentence(p)), selected: _priority == p, showCheckmark: false, onSelected: (_) => setState(() => _priority = p))]),
        ]),
        part('Who will do it', [
          if (_teamFailed)
            Row(children: [Expanded(child: Text('Could not load your team.', style: t.bodyMedium)), TextButton(onPressed: _loadTeam, child: const Text('Try again'))])
          else if (_team.isEmpty)
            Text('Nobody reports to you yet, so there is no one to give a task to.', style: t.bodyMedium)
          else
            for (final r in _team)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _people.contains(r.id),
                onChanged: (on) => setState(() => on == true ? _people.add(r.id) : _people.remove(r.id)),
                secondary: OptimizedAvatar(radius: 19, imageUrl: r.photo, initials: initialsOf(r.fullName), backgroundColor: AppStitchTheme.primary),
                title: Text(r.fullName, style: t.titleSmall),
                subtitle: (r.designationName ?? '').isEmpty ? null : Text(r.designationName!),
              ),
          if (chosen.length > 1) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<int>(
              key: ValueKey(_people.join(',')),
              initialValue: _people.contains(_ownerId) ? _ownerId : chosen.first.id,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Who is in charge'),
              items: [for (final r in chosen) DropdownMenuItem(value: r.id, child: Text(r.fullName, overflow: TextOverflow.ellipsis))],
              onChanged: (v) => _ownerId = v,
            ),
          ],
        ]),
        part('Smaller steps (optional)', [
          for (final (i, s) in _steps.indexed)
            Padding(
              key: ObjectKey(s),
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                children: [
                  Expanded(child: TextField(controller: s.title, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: 'Step ${i + 1}'))),
                  IconButton(
                    onPressed: () {
                      setState(() => _steps.remove(s));
                      WidgetsBinding.instance.addPostFrameCallback((_) => s.title.dispose());
                    },
                    tooltip: 'Remove step ${i + 1}',
                    color: AppStitchTheme.danger,
                    icon: const Icon(Icons.delete_outline_rounded),
                  ),
                ],
              ),
            ),
          Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: () => setState(() => _steps.add(_Step())), icon: const Icon(Icons.add_rounded), label: const Text('Add a step'))),
        ]),
        if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Semantics(liveRegion: true, child: Text(_problem!, style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w700)))),
        BusyButton(label: 'Assign task', busy: _saving, onPressed: _save),
        TextButton(onPressed: _close, child: const Text('Cancel')),
      ],
    );
  }
}
