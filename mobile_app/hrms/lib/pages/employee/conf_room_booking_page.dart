import 'package:flutter/material.dart';
import '../../widgets/done_tick.dart';
import 'package:intl/intl.dart';

import '../../models/conference_room_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../utils/safe_state.dart';
import '../../utils/text.dart';
import '../../widgets/app_header.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/office_map.dart';
import '../../widgets/page_states.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/stitch_background.dart';

class ConfRoomBookingPage extends StatefulWidget {
  const ConfRoomBookingPage({super.key});

  @override
  State<ConfRoomBookingPage> createState() => _ConfRoomBookingPageState();
}

class _ConfRoomBookingPageState extends State<ConfRoomBookingPage> with SafeState, OfficeFloorChoice {
  bool _loading = false;
  bool _failed = false;
  bool _map = false;
  int _asked = 0;
  List<ConferenceRoom> _rooms = [];
  List<ConferenceBooking> _bookings = [];
  int? _limit;
  DateTime _date = DateUtils.dateOnly(DateTime.now());
  int _people = 0;

  @override
  void initState() {
    super.initState();
    loadOffices();
    EmployeeService.getConferenceRoomConfig().then((r) => setState(() => _limit = r.data?.approvalLimitMinutes));
  }

  @override
  void onFloor() => _load(newFloor: true);

  Future<void> _load({bool newFloor = false}) async {
    final f = floor;
    if (f == null) return;
    final asked = ++_asked;
    setState(() {
      _loading = true;
      if (newFloor) _rooms = [];
    });
    final (rooms, bookings) = await (EmployeeService.getConferenceRooms(floorId: f.id), EmployeeService.getConferenceRoomBookings(floorId: f.id, date: DateFormat('yyyy-MM-dd').format(_date))).wait;
    if (asked != _asked) return; // another floor or day was chosen meanwhile
    setState(() {
      _loading = false;
      _failed = !rooms.success || !bookings.success; // never show taken rooms as free
      _rooms = rooms.data ?? [];
      _bookings = (bookings.data ?? []).where((b) => b.status == 'approved' || b.status == 'pending').toList()..sort((a, b) => a.startTime.compareTo(b.startTime));
    });
  }

  List<ConferenceBooking> _of(ConferenceRoom r) => _bookings.where((b) => b.roomDetails.layoutElementId == r.layoutElementId).toList();

  bool _busyNow(ConferenceRoom r) {
    if (!DateUtils.isSameDay(_date, DateTime.now())) return false;
    final now = minutesOf(TimeOfDay.now());
    return _of(r).any((b) => (minutesIn(b.startTime) ?? 0) <= now && now < (minutesIn(b.endTime) ?? 0));
  }

  (Color, String) _state(ConferenceRoom r) => _busyNow(r) ? (AppStitchTheme.danger, 'In use now') : (_of(r).isEmpty ? (AppStitchTheme.success, 'Free all day') : (AppStitchTheme.warning, 'Partly booked'));

  Future<void> _pickDate() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final d = await showDatePicker(context: context, initialDate: _date, firstDate: today, lastDate: DateTime(today.year + 1, today.month, today.day));
    if (d == null) return;
    setState(() => _date = d);
    _load();
  }

  Future<void> _open(ConferenceRoom r) async {
    final said = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _RoomSheet(room: r, date: _date, bookings: _of(r), limit: _limit),
    );
    if (said != null && mounted) said.contains('cancelled') ? ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(said))) : showDone(context, said);
    if (said != null) _load();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: StitchBackground(
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: Column(
                children: [
                  AppHeader(title: 'Book a room', showBackButton: true, actions: [IconButton(onPressed: _loading || floor == null ? null : _load, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded))]),
                  const SizedBox(height: 10),
                  Expanded(child: _body(context)),
                ],
              ),
            ),
          ),
        ),
      );

  Widget _body(BuildContext context) {
    if (officeLoading) return const PageSkeleton();
    if (officeFailed) return EmptyState.error(title: 'Could not load the office', message: 'Check your connection and try again.', onAction: loadOffices);
    if (floor == null) return EmptyState(icon: Icons.meeting_room_rounded, title: 'No rooms to book yet', message: 'Rooms show up here when your company adds its floor plan.');
    return Column(
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: Wrap(
            spacing: 8,
            children: [
              ActionChip(avatar: const Icon(Icons.layers_rounded, size: 18), label: Text(floorLabel), onPressed: chooseFloor),
              ActionChip(avatar: const Icon(Icons.calendar_month_rounded, size: 18), label: Text(sayDate(_date)), onPressed: _pickDate),
            ],
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: SegmentedButton<bool>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: false, label: Text('Rooms'), icon: Icon(Icons.meeting_room_rounded)), ButtonSegment(value: true, label: Text('Map'), icon: Icon(Icons.map_rounded))],
            selected: {_map},
            onSelectionChanged: (v) => setState(() => _map = v.first),
          ),
        ),
        const SizedBox(height: 10),
        Expanded(
          child: _failed
              ? EmptyState.error(title: 'Could not load the rooms', message: 'Check your connection and try again.', onAction: _load)
              : _loading && _rooms.isEmpty
                  ? const PageSkeleton()
                  : _rooms.isEmpty
                      ? EmptyState(icon: Icons.meeting_room_rounded, title: 'No rooms on this floor', message: 'Try another floor.', actionLabel: 'Choose a floor', onAction: chooseFloor)
                      : AnimatedOpacity(duration: const Duration(milliseconds: 160), opacity: _loading ? 0.5 : 1, child: _map ? _mapView() : _list()),
        ),
      ],
    );
  }

  Widget _mapView() => Column(
        children: [
          Expanded(
            child: GlassCard(
              padding: EdgeInsets.zero,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(AppStitchTheme.radiusCard),
                child: OfficeMap(
                  floor: floor!,
                  spot: (e) {
                    final r = e.type == 'room' ? _rooms.where((r) => r.layoutElementId == e.id).firstOrNull : null;
                    if (r == null) return null;
                    final (color, label) = _state(r);
                    return (color: color, label: r.name, note: label, onTap: () => _open(r));
                  },
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          const MapLegend([(AppStitchTheme.success, 'Free all day'), (AppStitchTheme.warning, 'Partly booked'), (AppStitchTheme.danger, 'In use now')]),
        ],
      );

  Widget _list() {
    final t = Theme.of(context).textTheme;
    final shown = _rooms.where((r) => _people == 0 || (r.capacity ?? 0) >= _people).toList()..sort((a, b) => a.name.compareTo(b.name));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 12),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            clipBehavior: Clip.none,
            child: Row(children: [for (final n in const [0, 5, 10, 20]) Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(n == 0 ? 'Any size' : '$n or more people'), selected: _people == n, showCheckmark: false, onSelected: (_) => setState(() => _people = n)))]),
          ),
          const SizedBox(height: 10),
          if (shown.isEmpty) EmptyState(icon: Icons.groups_rounded, title: 'No room that big here', message: 'Try a smaller size or another floor.'),
          for (final r in shown)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: GlassCard(
                onTap: () => _open(r),
                padding: const EdgeInsets.all(14),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    IconTile(Icons.meeting_room_rounded, color: _state(r).$1),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(r.name, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800)),
                          if (r.capacity != null) Text('Fits ${r.capacity} ${r.capacity == 1 ? 'person' : 'people'}', style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                          for (final b in _of(r).take(3)) Text('${b.isMine ? 'You have it' : 'Booked'} ${clockText(context, b.startTime)} to ${clockText(context, b.endTime)}', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                          if (_of(r).length > 3) Text('and ${_of(r).length - 3} more', style: t.bodySmall),
                          Padding(padding: const EdgeInsets.only(top: 6), child: StatusPill('', label: _state(r).$2, color: _state(r).$1)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The first hour that is still free, starting from the next half hour today or 9:00 on other days.
TimeOfDay firstFreeHour(DateTime date, List<ConferenceBooking> bookings, {DateTime? now}) {
  final n = now ?? DateTime.now();
  var start = DateUtils.isSameDay(date, n) ? ((n.hour * 60 + n.minute) ~/ 30 + 1) * 30 : 9 * 60;
  for (final b in [...bookings]..sort((a, b) => a.startTime.compareTo(b.startTime))) {
    final from = minutesIn(b.startTime), to = minutesIn(b.endTime);
    if (from != null && to != null && start < to && start + 60 > from) start = to;
  }
  start = start.clamp(0, 22 * 60 + 59);
  return TimeOfDay(hour: start ~/ 60, minute: start % 60);
}

class _RoomSheet extends StatefulWidget {
  const _RoomSheet({required this.room, required this.date, required this.bookings, required this.limit});
  final ConferenceRoom room;
  final DateTime date;
  final List<ConferenceBooking> bookings;
  final int? limit;

  @override
  State<_RoomSheet> createState() => _RoomSheetState();
}

class _RoomSheetState extends State<_RoomSheet> {
  final _purpose = TextEditingController();
  late TimeOfDay _from = firstFreeHour(widget.date, widget.bookings);
  late TimeOfDay _to = TimeOfDay(hour: _from.hour + 1, minute: _from.minute);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _purpose.dispose();
    super.dispose();
  }

  bool get _needsApproval => widget.limit != null && minutesOf(_to) - minutesOf(_from) > widget.limit!;

  Future<void> _book() async {
    final a = minutesOf(_from), b = minutesOf(_to);
    final clash = widget.bookings.where((x) => a < (minutesIn(x.endTime) ?? 0) && b > (minutesIn(x.startTime) ?? 1440)).firstOrNull;
    final problem = b <= a
        ? 'The end time must be after the start time'
        : clash != null
            ? 'This room is taken ${clockText(context, clash.startTime)} to ${clockText(context, clash.endTime)}'
            : _purpose.text.trim().isEmpty
                ? 'Say what the meeting is about'
                : null;
    if (problem != null) return setState(() => _error = problem);
    setState(() {
      _busy = true;
      _error = null;
    });
    final wait = _needsApproval;
    final r = await EmployeeService.bookConferenceRoom(roomId: widget.room.id, date: DateFormat('yyyy-MM-dd').format(widget.date), startTime: hhmm(_from), endTime: hhmm(_to), purpose: _purpose.text.trim());
    if (!mounted) return;
    if (r.success) return Navigator.pop(context, wait ? 'Request sent. HR will confirm ${widget.room.name}.' : '${widget.room.name} is booked');
    setState(() {
      _busy = false;
      _error = plainError(r.message ?? '', 'Could not book this room. Check your connection and try again.');
    });
  }

  Future<void> _cancel(ConferenceBooking b) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel this booking?'),
        content: Text('${widget.room.name} will be free ${clockText(context, b.startTime)} to ${clockText(context, b.endTime)}.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Cancel booking')),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() => _busy = true);
    final r = await EmployeeService.cancelConferenceRoomBooking(b.id);
    if (!mounted) return;
    if (r.success) return Navigator.pop(context, 'Booking cancelled');
    setState(() {
      _busy = false;
      _error = 'Could not cancel this. Check your connection and try again.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final size = widget.room.capacity;
    return SheetShell(
      title: widget.room.name,
      subtitle: '${sayDate(widget.date)}${size == null ? '' : ', fits $size ${size == 1 ? 'person' : 'people'}'}',
      error: _error,
      action: BusyButton(label: _needsApproval ? 'Ask for this room' : 'Book this room', busy: _busy, onPressed: _book),
      children: [
        TimePair(start: _from, end: _to, onStart: (v) => setState(() => _from = v), onEnd: (v) => setState(() => _to = v)),
        const SizedBox(height: 14),
        TextField(controller: _purpose, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'What is it for?', hintText: 'Weekly planning')),
        if (_needsApproval) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Meetings this long need approval from HR.', style: t.bodyMedium?.copyWith(color: AppStitchTheme.warning, fontWeight: FontWeight.w700))),
        const SizedBox(height: 20),
        Text(widget.bookings.isEmpty ? 'Free all day' : 'Already booked', style: t.labelLarge),
        for (final b in widget.bookings)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${clockText(context, b.startTime)} to ${clockText(context, b.endTime)}', style: t.titleSmall),
                      Text([b.isMine ? 'You' : b.employeeName, if (b.purpose.trim().isNotEmpty) b.purpose.trim()].where((x) => x.isNotEmpty).join(', '), style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                      if (b.status == 'pending') Text('Waiting for approval', style: t.bodySmall?.copyWith(color: AppStitchTheme.warning)),
                    ],
                  ),
                ),
                if (b.isMine) TextButton(onPressed: _busy ? null : () => _cancel(b), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Cancel')),
              ],
            ),
          ),
      ],
    );
  }
}
