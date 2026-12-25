import 'dart:async';
import 'package:flutter/material.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import 'package:intl/intl.dart';
import '../../models/calendar_model.dart';
import '../../models/calendar_event_model.dart';
import '../../models/chat_user_model.dart';
import '../../services/chat_service.dart';
import '../../services/employee_service.dart';
import '../../services/outlook_calendar_service.dart';
import '../../services/storage_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import '../../widgets/app_header.dart';
import 'widgets/calendar_event_dialog.dart';
import 'package:url_launcher/url_launcher.dart';

String _plain(Object e) {
  final m = e.toString().replaceFirst(RegExp(r'^\w*Exception:\s*'), '');
  return m.contains('SocketException') || m.contains('ClientException') || m.length > 160 ? 'Could not reach Outlook. Check your connection and try again.' : m;
}

class PersonalCalendarPage extends StatefulWidget {
  const PersonalCalendarPage({super.key});

  @override
  State<PersonalCalendarPage> createState() => _PersonalCalendarPageState();
}

class _OutlookCreateEventSheet extends StatefulWidget {
  const _OutlookCreateEventSheet({
    required this.initialDate,
    required this.onCreated,
  });

  final DateTime initialDate;
  final VoidCallback onCreated;

  @override
  State<_OutlookCreateEventSheet> createState() => _OutlookCreateEventSheetState();
}

class _OutlookCreateEventSheetState extends State<_OutlookCreateEventSheet> with SafeState {
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _guestsCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _searchCtrl = TextEditingController();
  final Map<int, ChatUser> _picked = {};
  List<ChatUser> _results = [];
  Timer? _debounce;

  late DateTime _date;
  bool _allDay = false;
  TimeOfDay _start = const TimeOfDay(hour: 10, minute: 0);
  TimeOfDay _end = const TimeOfDay(hour: 11, minute: 0);
  bool _meet = true;
  bool _saving = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _date = DateTime(widget.initialDate.year, widget.initialDate.month,
        widget.initialDate.day);
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _guestsCtrl.dispose();
    _locationCtrl.dispose();
    _searchCtrl.dispose();
    _debounce?.cancel();
    super.dispose();
  }

  void _onSearch(String q) {
    _debounce?.cancel();
    if (q.trim().isEmpty) {
      setState(() => _results = []);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      try {
        final r = await ChatService().searchUsers(q);
        if (mounted) setState(() => _results = r.where((u) => u.email.isNotEmpty && !_picked.containsKey(u.id)).take(6).toList());
      } catch (_) {}
    });
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100),
    );
    if (picked != null) {
      setState(() => _date = picked);
    }
  }

  Future<void> _pickTime({required bool isStart}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: isStart ? _start : _end,
    );
    if (picked != null) {
      setState(() {
        if (isStart) {
          _start = picked;
        } else {
          _end = picked;
        }
      });
    }
  }

  DateTime _combine(DateTime d, TimeOfDay t) =>
      DateTime(d.year, d.month, d.day, t.hour, t.minute);

  List<String> _parseGuests(String raw) {
    return raw
        .split(RegExp(r'[,;\n]'))
        .map((s) => s.trim())
        .where((s) => s.contains('@') && s.contains('.'))
        .toList();
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) return setState(() => _problem = 'Give the event a name');

    final start = _allDay ? _date : _combine(_date, _start);
    final end = _allDay
        ? _date.add(const Duration(days: 1))
        : _combine(_date, _end);
    if (!_allDay && !end.isAfter(start)) return setState(() => _problem = 'The end time must be after the start time');

    setState(() {
      _saving = true;
      _problem = null;
    });
    try {
      final guests = {..._picked.values.map((u) => u.email.toLowerCase()), ..._parseGuests(_guestsCtrl.text).map((e) => e.toLowerCase())}.toList();
      await OutlookCalendarService.createEvent(
        title: title,
        description: _descCtrl.text.trim().isEmpty ? null : _descCtrl.text.trim(),
        start: start,
        end: end,
        allDay: _allDay,
        withMeet: _meet && !_allDay,
        location: _locationCtrl.text,
        guests: guests,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Event added to Outlook')),
      );
      widget.onCreated();
    } catch (e) {
      setState(() => _problem = _plain(e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => SheetShell(
        title: 'New Outlook event',
        error: _problem,
        action: BusyButton(label: 'Add to Outlook', busy: _saving, onPressed: _submit),
        children: [
          TextField(controller: _titleCtrl, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Name')),
          const SizedBox(height: 14),
          PickerField(label: 'Date', value: sayDate(_date), onTap: _pickDate),
          SwitchListTile(value: _allDay, onChanged: (v) => setState(() => _allDay = v), title: const Text('All day'), contentPadding: EdgeInsets.zero),
          if (!_allDay)
            Row(
              children: [
                Expanded(child: PickerField(label: 'Starts', value: _start.format(context), icon: Icons.schedule_rounded, onTap: () => _pickTime(isStart: true))),
                const SizedBox(width: 12),
                Expanded(child: PickerField(label: 'Ends', value: _end.format(context), icon: Icons.schedule_rounded, onTap: () => _pickTime(isStart: false))),
              ],
            ),
          if (!_allDay) SwitchListTile(value: _meet, onChanged: (v) => setState(() => _meet = v), title: const Text('Add a Teams meeting link'), contentPadding: EdgeInsets.zero),
          const SizedBox(height: 6),
          TextField(controller: _searchCtrl, onChanged: _onSearch, decoration: const InputDecoration(labelText: 'Invite a colleague', hintText: 'Name or email', prefixIcon: Icon(Icons.search_rounded))),
          for (final u in _results)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(u.displayName),
              subtitle: Text(u.email),
              onTap: () => setState(() {
                _picked[u.id] = u;
                _results = [];
                _searchCtrl.clear();
              }),
            ),
          if (_picked.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 4, children: [for (final u in _picked.values) InputChip(label: Text(u.displayName), onDeleted: () => setState(() => _picked.remove(u.id)))]),
          ],
          const SizedBox(height: 14),
          TextField(controller: _guestsCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'People outside the company', hintText: 'Emails, with commas between them')),
          const SizedBox(height: 14),
          TextField(controller: _locationCtrl, decoration: const InputDecoration(labelText: 'Place (optional)')),
          const SizedBox(height: 14),
          TextField(controller: _descCtrl, minLines: 2, maxLines: 4, decoration: const InputDecoration(labelText: 'Notes (optional)', alignLabelWithHint: true)),
        ],
      );
}

class _PersonalCalendarPageState extends State<PersonalCalendarPage> with SafeState {
  CalendarData? _calendarData;
  bool _isLoading = false;
  String? _error;
  DateTime _currentMonth = DateTime.now();
  DateTime? _selectedDate = DateUtils.dateOnly(DateTime.now());
  List<CalendarEvent> _selectedDateEvents = [];

  int _tabIndex = 0; // 0 = HRMS, 1 = Outlook
  bool _outlookLoading = true;
  String? _outlookError;
  bool _outlookConnected = false;
  List<OutlookCalendarEvent> _outlookEvents = [];

  @override
  void initState() {
    super.initState();
    _fetchCalendarData();
    _initOutlook();
  }

  Future<void> _initOutlook() async {
    await _fetchOutlookEvents();
  }

  Future<void> _fetchCalendarData() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final asked = _currentMonth;
    final response = await EmployeeService.getCalendarData(year: asked.year, month: asked.month, day: asked.day);
    if (!mounted || asked != _currentMonth) return; // another month was chosen meanwhile

    if (response.success && response.data != null) {
      setState(() {
        _calendarData = response.data!;
        _isLoading = false;
        _updateSelectedDateEvents();
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load calendar';
        _isLoading = false;
      });
    }
  }

  DateTime _monthStart(DateTime d) => DateTime(d.year, d.month, 1);
  DateTime _monthEndExclusive(DateTime d) => DateTime(d.year, d.month + 1, 1);

  Future<void> _fetchOutlookEvents() async {
    setState(() {
      _outlookLoading = true;
      _outlookError = null;
    });
    try {
      final asked = _currentMonth;
      final items = await OutlookCalendarService.listEvents(timeMin: _monthStart(asked), timeMax: _monthEndExclusive(asked));
      if (!mounted || asked != _currentMonth) return;
      setState(() {
        _outlookConnected = items != null;
        _outlookEvents = items ?? [];
        _outlookLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _outlookEvents = [];
        _outlookLoading = false;
        _outlookError = _plain(e);
      });
    }
  }

  Future<void> _connectOutlook() async {
    setState(() {
      _outlookLoading = true;
      _outlookError = null;
    });
    try {
      final ok = await OutlookCalendarService.connect();
      if (!mounted) return;
      setState(() => _outlookLoading = false);
      if (ok) await _fetchOutlookEvents();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _outlookLoading = false;
        _outlookError = _plain(e);
      });
    }
  }

  List<OutlookCalendarEvent> _outlookOn(DateTime d) {
    final s = DateTime(d.year, d.month, d.day);
    final n = DateTime(d.year, d.month, d.day + 1);
    return _outlookEvents.where((e) => e.start.isBefore(n) && (e.end.isAfter(s) || e.start == s)).toList();
  }

  void _updateSelectedDateEvents() {
    if (_selectedDate == null || _calendarData == null) {
      _selectedDateEvents = [];
      return;
    }

    final selectedDateStr = DateFormat('yyyy-MM-dd').format(_selectedDate!);
    _selectedDateEvents = [];

    for (final week in _calendarData!.weeks) {
      for (final day in week) {
        if (day.date != null &&
            DateFormat('yyyy-MM-dd').format(day.date!) == selectedDateStr) {
          _selectedDateEvents = day.allEvents;
          return;
        }
      }
    }
  }
  void _navigateMonth(int direction) => _goToMonth(DateTime(_currentMonth.year, _currentMonth.month + direction));

  void _goToMonth(DateTime month) {
    final today = DateUtils.dateOnly(DateTime.now());
    setState(() {
      _currentMonth = DateTime(month.year, month.month);
      _selectedDate = DateUtils.isSameMonth(today, month) ? today : _currentMonth;
    });
    _fetchCalendarData();
    if (_outlookConnected || _outlookError != null) _fetchOutlookEvents();
  }

  void _selectDate(DateTime date) {
    setState(() {
      _selectedDate = date;
      _updateSelectedDateEvents();
    });
  }

  Future<void> _addEvent(DateTime? date) async {
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) => CalendarEventDialog(
        initialDate: date ?? _selectedDate ?? DateTime.now(),
      ),
    );

    if (result != null) {
      final response = await EmployeeService.createCalendarEvent(
        name: result['name'] as String,
        date: result['date'] as DateTime,
        description: result['description'] as String?,
      );

      if (response.success) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Event added')),
          );
          _fetchCalendarData();
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(response.message ?? 'That did not work. Try again.')),
          );
        }
      }
    }
  }

  Future<void> _editEvent(CalendarEvent event) async {
    if (event.type != 'personal') return; // Only edit personal events

    final eventId = int.tryParse(event.id);
    if (eventId == null) return;

    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) => CalendarEventDialog(
        initialDate: event.date,
        initialName: event.title,
        initialDescription: event.description,
        isEdit: true,
      ),
    );

    if (result != null) {
      final response = await EmployeeService.updateCalendarEvent(
        eventId: eventId,
        name: result['name'] as String,
        date: result['date'] as DateTime,
        description: result['description'] as String?,
      );

      if (response.success) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Event saved')),
          );
          _fetchCalendarData();
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(response.message ?? 'That did not work. Try again.')),
          );
        }
      }
    }
  }

  Future<void> _deleteEvent(CalendarEvent event) async {
    if (event.type != 'personal') return; // Only delete personal events

    final eventId = int.tryParse(event.id);
    if (eventId == null) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this event?'),
        content: Text('"${event.title}" will be removed from your calendar.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final response = await EmployeeService.deleteCalendarEvent(eventId);

      if (response.success) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Event deleted')),
          );
          _fetchCalendarData();
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(response.message ?? 'That did not work. Try again.')),
          );
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              children: [
                AppHeader(title: 'Calendar', showBackButton: ModalRoute.of(context)?.canPop ?? false),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: SegmentedButton<int>(
                    showSelectedIcon: false,
                    segments: const [ButtonSegment(value: 0, label: Text('Month')), ButtonSegment(value: 1, label: Text('Outlook'))],
                    selected: {_tabIndex},
                    onSelectionChanged: (v) {
                      setState(() => _tabIndex = v.first);
                      if (_tabIndex == 1 && _outlookConnected) _fetchOutlookEvents();
                    },
                  ),
                ),
                const SizedBox(height: 10),
                Expanded(child: _tabIndex == 0 ? _monthTab() : _buildOutlookBody()),
              ],
            ),
          ),
        ),
      ),
      floatingActionButton: _tabIndex == 0 || _outlookConnected
          ? FloatingActionButton.extended(onPressed: _tabIndex == 0 ? _showAddChooser : _openCreateOutlookEventSheet, icon: const Icon(Icons.add_rounded), label: const Text('Add event'))
          : null,
    );
  }

  Widget _monthBar() => Row(
        children: [
          IconButton(onPressed: () => _navigateMonth(-1), tooltip: 'Previous month', icon: const Icon(Icons.chevron_left_rounded, size: 28)),
          Expanded(child: Text(DateFormat('MMMM yyyy').format(_currentMonth), textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 19, fontWeight: FontWeight.w800))),
          if (!DateUtils.isSameMonth(_currentMonth, DateTime.now())) TextButton(onPressed: () => _goToMonth(DateTime.now()), child: const Text('Today')),
          IconButton(onPressed: () => _navigateMonth(1), tooltip: 'Next month', icon: const Icon(Icons.chevron_right_rounded, size: 28)),
        ],
      );

  Widget _monthTab() {
    if (_error != null) return EmptyState.error(title: 'Could not load the calendar', message: 'Check your connection and try again.', onAction: _fetchCalendarData);
    if (_calendarData == null) return const PageSkeleton();
    final month = GlassCard(
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 12),
      child: AnimatedOpacity(
        duration: const Duration(milliseconds: 180),
        opacity: _isLoading ? 0.45 : 1,
        child: Column(children: [_monthBar(), const SizedBox(height: 4), _weekNames(), for (final week in _calendarData!.weeks) Row(children: [for (final day in week) Expanded(child: _dayCell(day))]), const SizedBox(height: 10), _legend()]),
      ),
    );
    final wide = MediaQuery.sizeOf(context).width > 800;
    Future<void> refresh() => Future.wait([_fetchCalendarData(), _fetchOutlookEvents()]);
    if (wide) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: 3, child: SingleChildScrollView(padding: const EdgeInsets.only(bottom: 24), child: month)),
          const SizedBox(width: 20),
          Expanded(flex: 2, child: ListView(padding: const EdgeInsets.only(bottom: 96), children: _dayEvents())),
        ],
      );
    }
    return RefreshIndicator(onRefresh: refresh, child: ListView(padding: const EdgeInsets.only(bottom: 96), children: [month, const SizedBox(height: 14), ..._dayEvents()]));
  }

  Widget _weekNames() => Row(
        children: [
          for (final d in const ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
            Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(d, textAlign: TextAlign.center, maxLines: 1, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)))),
        ],
      );

  static const _companyColor = AppStitchTheme.success, _mineColor = AppStitchTheme.warning, _outlookColor = AppStitchTheme.primary;

  Widget _legend() {
    Widget item(Color c, String label) => Row(mainAxisSize: MainAxisSize.min, children: [_dot(c), const SizedBox(width: 6), Text(label, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))]);
    return Wrap(spacing: 16, runSpacing: 6, alignment: WrapAlignment.center, children: [item(_companyColor, 'Company'), item(_mineColor, 'Yours'), if (_outlookConnected) item(_outlookColor, 'Outlook')]);
  }

  Widget _dot(Color c) => Container(width: 7, height: 7, decoration: BoxDecoration(color: c, shape: BoxShape.circle));

  Widget _dayCell(CalendarDay day) {
    final date = day.date;
    if (date == null) return const SizedBox(height: 50);
    final on = DateUtils.isSameDay(date, _selectedDate);
    final today = DateUtils.isSameDay(date, DateTime.now());
    final dots = [if (day.adminEvents.isNotEmpty) _companyColor, if (day.personalEvents.isNotEmpty) _mineColor, if (_outlookOn(date).isNotEmpty) _outlookColor];
    final weekend = date.weekday > 5;
    return Semantics(
      button: true,
      selected: on,
      label: '${DateFormat('EEEE d MMMM').format(date)}${dots.isEmpty ? '' : ', has events'}',
      excludeSemantics: true,
      child: InkWell(
        onTap: () => _selectDate(date),
        borderRadius: BorderRadius.circular(14),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          height: 46,
          margin: const EdgeInsets.all(2),
          decoration: BoxDecoration(color: on ? AppStitchTheme.primary : (today ? AppStitchTheme.brandTint : null), borderRadius: BorderRadius.circular(14)),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text('${date.day}', textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3), style: TextStyle(fontSize: 15.5, height: 1.2, fontWeight: on || today ? FontWeight.w900 : FontWeight.w700, color: on ? Colors.white : (today ? AppStitchTheme.primary : (weekend ? AppStitchTheme.lightOnSurfaceVariant : AppStitchTheme.lightOnSurface)))),
              const SizedBox(height: 3),
              SizedBox(height: 7, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [for (final c in dots) Padding(padding: const EdgeInsets.symmetric(horizontal: 1), child: _dot(on ? Colors.white : c))])),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _dayEvents() {
    final t = Theme.of(context).textTheme;
    final date = _selectedDate ?? DateTime.now();
    final outlook = _outlookOn(date);
    return [
      Text(DateUtils.isSameDay(date, DateTime.now()) ? 'Today' : DateFormat('EEEE, d MMMM').format(date), style: t.titleLarge?.copyWith(fontSize: 18)),
      const SizedBox(height: 10),
      if (_selectedDateEvents.isEmpty && outlook.isEmpty) GlassCard(child: Text('Nothing planned', style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
      for (final e in _selectedDateEvents) _eventCard(e),
      for (final e in outlook) _buildOutlookEventTile(e, withDate: false),
    ];
  }

  Widget _eventCard(CalendarEvent e) {
    final t = Theme.of(context).textTheme;
    final mine = e.type == 'personal';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
        child: Row(
          children: [
            IconTile(mine ? Icons.event_note_rounded : Icons.celebration_rounded, color: mine ? _mineColor : _companyColor, size: 42),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(e.title, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
                  if ((e.description ?? '').trim().isNotEmpty) Text(e.description!.trim(), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
            if (mine) ...[
              IconButton(onPressed: () => _editEvent(e), tooltip: 'Edit', icon: const Icon(Icons.edit_rounded, size: 21)),
              IconButton(onPressed: () => _deleteEvent(e), tooltip: 'Delete', color: AppStitchTheme.danger, icon: const Icon(Icons.delete_outline_rounded, size: 22)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildOutlookBody() {
    if (_outlookLoading) return const PageSkeleton();
    if (_outlookError != null) return EmptyState.error(title: 'Could not load Outlook', message: _outlookError, onAction: _fetchOutlookEvents);
    if (!_outlookConnected) {
      return EmptyState(icon: Icons.event_available_rounded, title: 'See your meetings here', message: 'Connect your Microsoft account to see and add Outlook events.', actionLabel: 'Connect Outlook', onAction: _connectOutlook);
    }
    return Column(
      children: [
        _monthBar(),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _fetchOutlookEvents,
            child: ListView(
              padding: const EdgeInsets.only(bottom: 96),
              children: [
                if (_outlookEvents.isEmpty) const EmptyState(icon: Icons.event_available_rounded, title: 'A free month', message: 'You have no Outlook events this month.'),
                for (final e in _outlookEvents) _buildOutlookEventTile(e),
                const SizedBox(height: 6),
                TextButton.icon(onPressed: _syncCompanyHolidaysToOutlook, icon: const Icon(Icons.sync_rounded), label: const Text('Copy company holidays to Outlook')),
              ],
            ),
          ),
        ),
      ],
    );
  }

  String _when(OutlookCalendarEvent e, {bool withDate = true}) {
    final a = e.start.toLocal(), b = e.end.toLocal();
    final time = e.allDay ? 'All day' : '${DateFormat('h:mm a').format(a).toLowerCase()} to ${DateFormat('h:mm a').format(b).toLowerCase()}';
    return withDate ? '${DateFormat('EEE, d MMM').format(a)}, ${e.allDay ? 'all day' : time}' : time;
  }

  Widget _buildOutlookEventTile(OutlookCalendarEvent e, {bool withDate = true}) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        onTap: () => _openOutlookEventDetails(e),
        padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
        child: Row(
          children: [
            IconTile(e.meetingLink == null ? Icons.event_rounded : Icons.videocam_rounded, color: _outlookColor, size: 42),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(e.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
                  Text(_when(e, withDate: withDate), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, color: AppStitchTheme.lightOnSurfaceVariant),
          ],
        ),
      ),
    );
  }

  Future<void> _confirmDeleteOutlookEvent(OutlookCalendarEvent e) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this event?'),
        content: Text('"${e.title}" will be removed from your Outlook calendar.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: const Color(0xFFDC2626)),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await OutlookCalendarService.deleteEvent(e.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Event deleted')));
      await _fetchOutlookEvents();
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_plain(err))));
    }
  }

  Future<void> _showAddChooser() async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: GlassCard(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ListTile(
                  leading: const Icon(Icons.videocam_rounded, color: Color(0xFF0078D4)),
                  title: const Text('Meeting'),
                  subtitle: const Text('In Outlook, with a Teams link'),
                  onTap: () => Navigator.pop(ctx, 'meeting'),
                ),
                ListTile(
                  leading: const Icon(Icons.event_note_rounded, color: AppStitchTheme.primary),
                  title: const Text('Personal event'),
                  subtitle: const Text('Only you can see it'),
                  onTap: () => Navigator.pop(ctx, 'event'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'event') return _addEvent(null);
    if (!_outlookConnected) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Connect Outlook first, in the Outlook tab.')));
      return;
    }
    await _openCreateOutlookEventSheet();
  }

  Future<void> _openCreateOutlookEventSheet() async {
    if (!_outlookConnected) return;
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _OutlookCreateEventSheet(
        initialDate: _selectedDate ?? DateTime.now(),
        onCreated: () async {
          Navigator.pop(context);
          await _fetchOutlookEvents();
        },
      ),
    );
  }

  List<CalendarEvent> _companyHolidayList() {
    final out = <CalendarEvent>[];
    final cd = _calendarData;
    if (cd == null) return out;
    for (final week in cd.weeks) {
      for (final day in week) {
        for (final ev in day.adminEvents) {
          out.add(ev);
        }
      }
    }
    // Dedupe by id
    final seen = <String>{};
    return out.where((e) => seen.add(e.id)).toList();
  }

  Future<void> _syncCompanyHolidaysToOutlook() async {
    if (!_outlookConnected) return;
    final username = await StorageService.getUsername() ?? 'anon';
    final holidays = _companyHolidayList();
    if (holidays.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('There are no company events this month')),
      );
      return;
    }

    setState(() => _outlookLoading = true);
    try {
      final map = await OutlookCalendarService.readHolidayMap(username);
      final nextMap = Map<String, String>.from(map);

      for (final h in holidays) {
        final start = DateTime(h.date.year, h.date.month, h.date.day);
        final end = start.add(const Duration(days: 1));
        final existingId = map[h.id];

        if (existingId == null || existingId.isEmpty) {
          final created = await OutlookCalendarService.createEvent(
            title: '[Company] ${h.title}',
            description: (h.description ?? '').trim().isEmpty
                ? 'Synced from HRMS company calendar.'
                : '${h.description}\n\nSynced from HRMS company calendar.',
            start: start,
            end: end,
            allDay: true,
          );
          nextMap[h.id] = created.id;
        } else {
          // Best-effort: ensure title/description match (ignore failures silently).
          try {
            await OutlookCalendarService.patchEvent(
              existingId,
              title: '[Company] ${h.title}',
              description: (h.description ?? '').trim().isEmpty
                  ? 'Synced from HRMS company calendar.'
                  : '${h.description}\n\nSynced from HRMS company calendar.',
            );
          } catch (_) {
            // If patch fails (deleted/permission), recreate.
            final created = await OutlookCalendarService.createEvent(
              title: '[Company] ${h.title}',
              description: (h.description ?? '').trim().isEmpty
                  ? 'Synced from HRMS company calendar.'
                  : '${h.description}\n\nSynced from HRMS company calendar.',
              start: start,
              end: end,
              allDay: true,
            );
            nextMap[h.id] = created.id;
          }
        }
      }

      await OutlookCalendarService.writeHolidayMap(username, nextMap);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Copied ${holidays.length} company events to Outlook')),
      );
      await _fetchOutlookEvents();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_plain(e))));
    } finally {
      if (mounted) setState(() => _outlookLoading = false);
    }
  }

  Future<void> _openUrl(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _openOutlookEventDetails(OutlookCalendarEvent e) => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        backgroundColor: Colors.transparent,
        builder: (ctx) => SheetShell(
          title: e.title,
          subtitle: _when(e),
          children: [
            if ((e.description ?? '').trim().isNotEmpty) ...[Text(e.description!.trim(), style: Theme.of(ctx).textTheme.bodyLarge), const SizedBox(height: 18)],
            if (e.meetingLink != null) ElevatedButton.icon(onPressed: () => _openUrl(e.meetingLink!), icon: const Icon(Icons.videocam_rounded), label: const Text('Join in Teams')),
            if (e.webLink != null) ...[const SizedBox(height: 10), OutlinedButton.icon(onPressed: () => _openUrl(e.webLink!), icon: const Icon(Icons.open_in_new_rounded, size: 20), label: const Text('Open in Outlook'))],
            const SizedBox(height: 6),
            TextButton(
              onPressed: () {
                Navigator.pop(ctx);
                _confirmDeleteOutlookEvent(e);
              },
              style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger),
              child: const Text('Delete event'),
            ),
          ],
        ),
      );
}
