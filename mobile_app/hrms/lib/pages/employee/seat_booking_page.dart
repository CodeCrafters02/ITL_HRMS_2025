import 'package:flutter/material.dart';
import '../../widgets/done_tick.dart';
import 'package:intl/intl.dart';

import '../../models/seat_booking_models.dart';
import '../../services/seat_booking_service.dart';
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

const _free = AppStitchTheme.success, _taken = AppStitchTheme.warning, _fixed = AppStitchTheme.violet;

/// Fixed, not the company's colour: with an orange palette "Yours" would look like "Taken".
const _mine = Color(0xFF1D4ED8);
String _day(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

class SeatBookingPage extends StatefulWidget {
  const SeatBookingPage({super.key});

  @override
  State<SeatBookingPage> createState() => _SeatBookingPageState();
}

class _SeatBookingPageState extends State<SeatBookingPage> with SafeState, OfficeFloorChoice {
  bool _loading = false;
  bool _failed = false;
  bool _map = true;
  int _asked = 0;
  Map<String, int> _seatIds = {};
  Map<String, SeatBooking> _booked = {};
  DateTime _date = DateUtils.dateOnly(DateTime.now());
  TimeOfDay _from = const TimeOfDay(hour: 9, minute: 0);
  TimeOfDay _to = const TimeOfDay(hour: 18, minute: 0);
  String _search = '';
  bool _freeOnly = false;

  @override
  void initState() {
    super.initState();
    loadOffices();
  }

  @override
  void onFloor() => _load(newFloor: true);

  Future<void> _load({bool newFloor = false}) async {
    final f = floor;
    if (f == null) return;
    final asked = ++_asked;
    setState(() {
      _loading = true;
      if (newFloor) {
        _seatIds = {};
        _booked = {};
      }
    });
    try {
      final (seats, bookings) = await (
        SeatBookingService.fetchSeats(floorId: f.id),
        SeatBookingService.fetchBookings(date: _day(_date), floorId: f.id, startTime: hhmm(_from), endTime: hhmm(_to)),
      ).wait;
      if (asked != _asked) return; // another floor, day or time was chosen meanwhile
      setState(() {
        _seatIds = {for (final s in seats) s.seatNumber.trim().toLowerCase(): s.id};
        _booked = {for (final b in bookings) b.seatDetails.seatNumber.trim().toLowerCase(): b};
        _failed = _loading = false;
      });
    } catch (_) {
      if (asked != _asked) return;
      setState(() {
        _failed = true; // never show taken seats as free
        _loading = false;
      });
    }
  }

  SeatBooking? _bookingOf(LayoutElement e) => _booked[e.name.trim().toLowerCase()];
  int? _idOf(LayoutElement e) => _seatIds[e.name.trim().toLowerCase()];

  (Color, String) _state(LayoutElement e) {
    final b = _bookingOf(e);
    if (b == null) return _idOf(e) == null ? (AppStitchTheme.lightOnSurfaceVariant, 'Not for booking') : (_free, 'Free');
    if (b.isMine) return (_mine, 'Yours');
    return b.bookingType == 'permanent' ? (_fixed, 'Permanent') : (_taken, 'Taken');
  }

  Future<void> _pickDate() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final d = await showDatePicker(context: context, initialDate: _date, firstDate: today, lastDate: DateTime(today.year + 1, today.month, today.day));
    if (d == null) return;
    setState(() => _date = d);
    _load();
  }

  Future<void> _pickTime() async {
    final r = await pickTimes(context, _from, _to);
    if (r == null || !mounted) return;
    setState(() {
      _from = r.$1;
      _to = r.$2;
    });
    _load();
  }

  Future<void> _openSeat(LayoutElement e) async {
    final id = _idOf(e);
    final booking = _bookingOf(e);
    if (id == null && booking == null) return;
    final said = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _SeatSheet(name: e.name, seatId: id, floorId: floor!.id, booking: booking, date: _date, from: _from, to: _to),
    );
    if (said == null || !mounted) return;
    said.contains('cancelled') ? ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(said))) : showDone(context, said);
    _load();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: StitchBackground(
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: Column(
                children: [
                  AppHeader(title: 'Book a seat', showBackButton: true, actions: [IconButton(onPressed: _loading || floor == null ? null : _load, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded))]),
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
    if (floor == null) return EmptyState(icon: Icons.event_seat_rounded, title: 'No seats to book yet', message: 'Seats show up here when your company adds its floor plan.');
    final seats = floor!.elements.where((e) => e.type == 'seat').toList();
    return Column(
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: Wrap(
            spacing: 8,
            children: [
              ActionChip(avatar: const Icon(Icons.layers_rounded, size: 18), label: Text(floorLabel), onPressed: chooseFloor),
              ActionChip(avatar: const Icon(Icons.calendar_month_rounded, size: 18), label: Text(sayDate(_date)), onPressed: _pickDate),
              ActionChip(avatar: const Icon(Icons.schedule_rounded, size: 18), label: Text('${_from.format(context)} to ${_to.format(context)}'), onPressed: _pickTime),
            ],
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: SegmentedButton<bool>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: true, label: Text('Map'), icon: Icon(Icons.map_rounded)), ButtonSegment(value: false, label: Text('List'), icon: Icon(Icons.list_rounded))],
            selected: {_map},
            onSelectionChanged: (v) => setState(() => _map = v.first),
          ),
        ),
        const SizedBox(height: 10),
        Expanded(
          child: _failed
              ? EmptyState.error(title: 'Could not load the seats', message: 'Check your connection and try again.', onAction: _load)
              : _loading && _seatIds.isEmpty
                  ? const PageSkeleton()
                  : seats.isEmpty
                      ? EmptyState(icon: Icons.event_seat_rounded, title: 'No seats on this floor', message: 'Try another floor.', actionLabel: 'Choose a floor', onAction: chooseFloor)
                      : AnimatedOpacity(duration: const Duration(milliseconds: 160), opacity: _loading ? 0.5 : 1, child: _map ? _mapView() : _list(seats)),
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
                    if (e.type != 'seat') return null;
                    final (color, _) = _state(e);
                    final b = _bookingOf(e);
                    return (color: color, label: e.name, note: b == null ? null : initialsOf(b.employeeDetails.name), onTap: _idOf(e) == null && b == null ? null : () => _openSeat(e));
                  },
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          MapLegend([(_free, 'Free'), (_taken, 'Taken'), (_fixed, 'Permanent'), (_mine, 'Yours')]),
        ],
      );

  Widget _list(List<LayoutElement> seats) {
    final t = Theme.of(context).textTheme;
    final q = _search.trim().toLowerCase();
    final shown = seats.where((e) {
      final b = _bookingOf(e);
      if (_freeOnly && (b != null || _idOf(e) == null)) return false;
      return e.name.toLowerCase().contains(q) || (b?.employeeDetails.name.toLowerCase().contains(q) ?? false);
    }).toList()
      ..sort((a, b) => a.name.compareTo(b.name));
    return ListView.builder(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.only(bottom: 12),
      itemCount: shown.length + 1 + (shown.isEmpty ? 1 : 0),
      itemBuilder: (_, i) {
        if (i == 0) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(onChanged: (v) => setState(() => _search = v), decoration: const InputDecoration(hintText: 'Seat number or person', prefixIcon: Icon(Icons.search_rounded))),
              const SizedBox(height: 6),
              FilterChip(label: const Text('Free seats only'), selected: _freeOnly, onSelected: (v) => setState(() => _freeOnly = v)),
              const SizedBox(height: 6),
            ],
          );
        }
        if (shown.isEmpty) return EmptyState(icon: Icons.search_off_rounded, title: 'No seat found', message: 'Try another word, day or time.');
        final e = shown[i - 1];
        final (color, label) = _state(e);
        final b = _bookingOf(e);
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: GlassCard(
            onTap: _idOf(e) == null && b == null ? null : () => _openSeat(e),
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                IconTile(Icons.event_seat_rounded, color: color, size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [Text('Seat ${e.name}', style: t.titleSmall), if (b != null && !b.isMine) Text(b.employeeDetails.name, style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))],
                  ),
                ),
                StatusPill('', label: label, color: color),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Books a free seat, or shows who has it. Closes with the words to show, or null.
class _SeatSheet extends StatefulWidget {
  const _SeatSheet({required this.name, required this.seatId, required this.floorId, required this.booking, required this.date, required this.from, required this.to});
  final String name;
  final int? seatId;
  final int floorId;
  final SeatBooking? booking;
  final DateTime date;
  final TimeOfDay from, to;

  @override
  State<_SeatSheet> createState() => _SeatSheetState();
}

class _SeatSheetState extends State<_SeatSheet> {
  static const _kinds = {'daily': 'One day', 'weekly': 'Several days', 'permanent': 'Permanent'};
  String _kind = 'daily';
  late DateTime _until = DateTime(widget.date.year, widget.date.month, widget.date.day + 6);
  bool _busy = false;
  String? _error;
  List<SeatBooking> _next = [];

  @override
  void initState() {
    super.initState();
    SeatBookingService.fetchSeatSchedule(floorId: widget.floorId, seatNumber: widget.name).then((all) {
      if (!mounted) return;
      final today = _day(DateTime.now());
      setState(() => _next = all.where((b) => b.id != widget.booking?.id && ((b.endDate ?? '').isEmpty || b.endDate!.compareTo(today) >= 0)).toList()..sort((a, b) => a.startDate.compareTo(b.startDate)));
    }).catchError((_) {}); // extra information only
  }

  Future<void> _run(Future<void> Function() work, String said) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await work();
      if (mounted) Navigator.pop(context, said);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = plainError(e, 'That did not work. Check your connection and try again.');
      });
    }
  }

  void _book() => _run(
        () => SeatBookingService.createBooking(
          seatId: widget.seatId!,
          bookingType: _kind,
          startDate: _day(widget.date),
          endDate: _kind == 'permanent' ? null : _day(_kind == 'daily' ? widget.date : _until),
          startTime: hhmm(widget.from),
          endTime: hhmm(widget.to),
        ),
        _kind == 'daily' ? 'Seat ${widget.name} is yours' : 'Request sent. HR will confirm seat ${widget.name}.',
      );

  Future<void> _cancel() async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Give up this seat?'),
        content: Text('Someone else will be able to book seat ${widget.name}.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Cancel booking')),
        ],
      ),
    );
    if (sure == true) await _run(() => SeatBookingService.cancelBooking(bookingId: widget.booking!.id), 'Booking cancelled');
  }

  String _dates(SeatBooking b) => (b.endDate ?? '').isEmpty ? 'From ${sayDate(b.startDate)}' : sayRange(b.startDate, b.endDate!);
  String _times(SeatBooking b) => b.startTime == null || b.endTime == null ? 'All day' : '${clockText(context, b.startTime)} to ${clockText(context, b.endTime)}';

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final b = widget.booking;
    return SheetShell(
      title: 'Seat ${widget.name}',
      subtitle: b == null ? '${sayDate(widget.date)}, ${widget.from.format(context)} to ${widget.to.format(context)}' : (b.isMine ? 'Booked by you' : 'Booked by ${b.employeeDetails.name}'),
      error: _error,
      action: b == null
          ? BusyButton(label: _kind == 'daily' ? 'Book this seat' : 'Ask for this seat', busy: _busy, onPressed: _book)
          : b.isMine
              ? OutlinedButton(onPressed: _busy ? null : _cancel, style: OutlinedButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: Text(_busy ? 'Cancelling' : 'Cancel booking'))
              : null,
      children: [
        if (b == null) ...[
          Text('For how long?', style: t.labelLarge),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [for (final k in _kinds.entries) ChoiceChip(label: Text(k.value), selected: _kind == k.key, showCheckmark: false, onSelected: (_) => setState(() => _kind = k.key))]),
          if (_kind == 'weekly') ...[
            const SizedBox(height: 14),
            PickerField(
              label: 'Last day',
              value: sayDate(_until),
              onTap: () async {
                final d = await showDatePicker(context: context, initialDate: _until, firstDate: widget.date, lastDate: DateTime(widget.date.year + 1, widget.date.month, widget.date.day));
                if (d != null && mounted) setState(() => _until = d);
              },
            ),
          ],
          if (_kind != 'daily') Padding(padding: const EdgeInsets.only(top: 12), child: Text('HR needs to approve this.', style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
        ] else ...[
          Align(alignment: Alignment.centerLeft, child: StatusPill(b.status, label: b.status == 'pending' ? 'Waiting for approval' : 'Confirmed')),
          const SizedBox(height: 12),
          Text(_dates(b), style: t.titleSmall),
          Text(_times(b), style: t.bodyMedium),
        ],
        if (_next.isNotEmpty) ...[
          const SizedBox(height: 20),
          Text('Other bookings for this seat', style: t.labelLarge),
          for (final n in _next.take(5))
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(n.isMine ? 'You' : n.employeeDetails.name, style: t.titleSmall), Text('${_dates(n)}, ${_times(n)}', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))]),
            ),
        ],
      ],
    );
  }
}
