import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../models/seat_booking_models.dart';
import '../services/seat_booking_service.dart';
import '../theme/app_stitch_theme.dart';
import 'sheet_shell.dart';

/// "9:00 AM" from the server's "09:00:00".
String clockText(BuildContext context, String? hms, {String empty = ''}) {
  final p = (hms ?? '').split(':');
  final h = int.tryParse(p.first), m = p.length > 1 ? int.tryParse(p[1]) : null;
  return h == null || m == null ? empty : TimeOfDay(hour: h, minute: m).format(context);
}

int minutesOf(TimeOfDay t) => t.hour * 60 + t.minute;
int? minutesIn(String? hms) {
  final p = (hms ?? '').split(':');
  final h = int.tryParse(p.first), m = p.length > 1 ? int.tryParse(p[1]) : null;
  return h == null || m == null ? null : h * 60 + m;
}

String hhmm(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

String plainError(Object e, String otherwise) {
  final m = e.toString().replaceFirst('Exception: ', '').trim();
  return m.isEmpty || m.length > 160 || m.startsWith('Request failed') || RegExp(r'Exception|Error|Failed host').hasMatch(m) ? otherwise : m;
}

/// Offices and floors, shared by seat and room booking.
mixin OfficeFloorChoice<T extends StatefulWidget> on State<T> {
  List<OfficeLocation> offices = [];
  List<OfficeFloor> floors = [];
  OfficeLocation? office;
  OfficeFloor? floor;
  bool officeLoading = true;
  bool officeFailed = false;

  /// Called each time another floor is chosen.
  void onFloor();

  Future<void> loadOffices() async {
    setState(() {
      officeLoading = true;
      officeFailed = false;
    });
    try {
      offices = await SeatBookingService.fetchLocations();
      // Open the first office that has a floor plan.
      for (final o in offices) {
        final found = await SeatBookingService.fetchFloors(locationId: o.id);
        if (!mounted) return;
        office = o;
        floors = found;
        if (found.isNotEmpty) break;
      }
      floor = floors.firstOrNull;
    } catch (_) {
      officeFailed = true;
    }
    if (!mounted) return;
    setState(() => officeLoading = false);
    if (floor != null) onFloor();
  }

  String get floorLabel => floor == null ? 'Choose a floor' : (offices.length > 1 ? '${office?.name}, ${floor!.name}' : floor!.name);

  Future<void> chooseFloor() async {
    final picked = await showModalBottomSheet<(OfficeLocation, List<OfficeFloor>, OfficeFloor)>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _FloorSheet(offices: offices, office: office, floors: floors, floor: floor),
    );
    if (picked == null || !mounted || picked.$3.id == floor?.id) return;
    setState(() {
      office = picked.$1;
      floors = picked.$2;
      floor = picked.$3;
    });
    onFloor();
  }
}

class _FloorSheet extends StatefulWidget {
  const _FloorSheet({required this.offices, required this.office, required this.floors, required this.floor});
  final List<OfficeLocation> offices;
  final OfficeLocation? office;
  final List<OfficeFloor> floors;
  final OfficeFloor? floor;

  @override
  State<_FloorSheet> createState() => _FloorSheetState();
}

class _FloorSheetState extends State<_FloorSheet> {
  late OfficeLocation? _office = widget.office;
  late List<OfficeFloor>? _floors = widget.floors;
  String? _error;

  Future<void> _open(OfficeLocation o) async {
    setState(() {
      _office = o;
      _floors = null;
      _error = null;
    });
    try {
      final f = await SeatBookingService.fetchFloors(locationId: o.id);
      if (mounted && _office?.id == o.id) setState(() => _floors = f);
    } catch (_) {
      if (!mounted || _office?.id != o.id) return;
      setState(() {
        _floors = [];
        _error = 'Could not load the floors. Tap the office to try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => SheetShell(
        title: 'Where to?',
        error: _error,
        children: [
          if (widget.offices.length > 1) ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final o in widget.offices) ChoiceChip(label: Text(o.name), selected: _office?.id == o.id, showCheckmark: false, onSelected: (_) => _open(o))],
            ),
            const SizedBox(height: 14),
          ],
          if (_floors == null)
            const Padding(padding: EdgeInsets.all(20), child: Center(child: CircularProgressIndicator()))
          else if (_floors!.isEmpty && _error == null)
            const Text('This office has no floors to book yet.')
          else
            for (final f in _floors!)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.layers_rounded, color: AppStitchTheme.primary),
                title: Text(f.name),
                trailing: f.id == widget.floor?.id ? const Icon(Icons.check_rounded, color: AppStitchTheme.primary) : null,
                onTap: () => Navigator.pop(context, (_office!, _floors!, f)),
              ),
        ],
      );
}

/// Asks for a start and an end time; answers null when closed.
Future<(TimeOfDay, TimeOfDay)?> pickTimes(BuildContext context, TimeOfDay start, TimeOfDay end) => showModalBottomSheet<(TimeOfDay, TimeOfDay)>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) {
        var a = start, b = end;
        String? error;
        return StatefulBuilder(
          builder: (ctx, set) => SheetShell(
            title: 'What time?',
            error: error,
            action: ElevatedButton(
              onPressed: () => minutesOf(b) <= minutesOf(a) ? set(() => error = 'The end time must be after the start time') : Navigator.pop(ctx, (a, b)),
              child: const Text('Use these times'),
            ),
            children: [
              TimePair(start: a, end: b, onStart: (t) => set(() => a = t), onEnd: (t) => set(() => b = t)),
            ],
          ),
        );
      },
    );

class TimePair extends StatelessWidget {
  const TimePair({super.key, required this.start, required this.end, required this.onStart, required this.onEnd});
  final TimeOfDay start, end;
  final ValueChanged<TimeOfDay> onStart, onEnd;

  @override
  Widget build(BuildContext context) {
    Widget field(String label, TimeOfDay v, ValueChanged<TimeOfDay> set) => Expanded(
          child: PickerField(
            label: label,
            value: v.format(context),
            icon: Icons.schedule_rounded,
            onTap: () async {
              final t = await showTimePicker(context: context, initialTime: v);
              if (t != null) set(t);
            },
          ),
        );
    return Row(children: [field('From', start, onStart), const SizedBox(width: 12), field('To', end, onEnd)]);
  }
}

typedef MapSpot = ({Color color, String label, String? note, VoidCallback? onTap});

/// A floor plan that fits the screen, with pinch to zoom. [spot] says how a seat or room is drawn.
class OfficeMap extends StatefulWidget {
  const OfficeMap({super.key, required this.floor, required this.spot});
  final OfficeFloor floor;
  final MapSpot? Function(LayoutElement el) spot;

  @override
  State<OfficeMap> createState() => _OfficeMapState();
}

class _OfficeMapState extends State<OfficeMap> {
  final _view = TransformationController();
  late List<LayoutElement> _all;
  late Rect _bounds;
  Size? _size;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void didUpdateWidget(OfficeMap old) {
    super.didUpdateWidget(old);
    if (old.floor.id != widget.floor.id) {
      _read();
      _size = null;
    }
  }

  @override
  void dispose() {
    _view.dispose();
    super.dispose();
  }

  void _read() {
    _all = widget.floor.elements;
    if (_all.isEmpty) {
      _bounds = Rect.zero;
      return;
    }
    // Turned items can reach outside their box, so measure the turned corners.
    var r = Rect.fromLTWH(_all.first.x, _all.first.y, 1, 1);
    for (final e in _all) {
      final a = e.rotation * math.pi / 180;
      for (final (dx, dy) in [(0.0, 0.0), (e.width, 0.0), (0.0, e.height), (e.width, e.height)]) {
        final p = Offset(e.x + dx * math.cos(a) - dy * math.sin(a), e.y + dx * math.sin(a) + dy * math.cos(a));
        r = r.expandToInclude(Rect.fromCenter(center: p, width: 1, height: 1));
      }
    }
    _bounds = r.inflate(28);
  }

  void _fit() {
    final size = _size;
    if (size == null || _bounds.isEmpty) return;
    final scale = math.min(size.width / _bounds.width, size.height / _bounds.height).clamp(0.1, 1.6);
    _view.value = Matrix4.identity()
      ..translateByDouble((size.width - _bounds.width * scale) / 2, (size.height - _bounds.height * scale) / 2, 0, 1)
      ..scaleByDouble(scale, scale, 1, 1);
  }

  void _zoom(double by) {
    final size = _size!;
    final scale = _view.value.getMaxScaleOnAxis();
    final k = (scale * by).clamp(0.1, 5.0) / scale;
    final c = size.center(Offset.zero);
    _view.value = (Matrix4.identity()
          ..translateByDouble(c.dx, c.dy, 0, 1)
          ..scaleByDouble(k, k, 1, 1)
          ..translateByDouble(-c.dx, -c.dy, 0, 1))
        .multiplied(_view.value);
  }

  static Color? _hex(String? s) => RegExp(r'^#?[0-9a-fA-F]{6}$').hasMatch(s ?? '') ? Color(0xFF000000 | int.parse(s!.replaceFirst('#', ''), radix: 16)) : null;

  Widget _item(LayoutElement e) {
    final spot = widget.spot(e);
    final tint = _hex(e.color) ?? AppStitchTheme.lightOnSurfaceVariant;
    final Widget body;
    if (spot != null) {
      body = Semantics(
        button: spot.onTap != null,
        label: spot.note == null ? spot.label : '${spot.label}, ${spot.note}',
        excludeSemantics: true,
        child: Material(
          color: spot.color,
          borderRadius: BorderRadius.circular(9),
          child: InkWell(
            onTap: spot.onTap,
            borderRadius: BorderRadius.circular(9),
            child: Padding(
              padding: const EdgeInsets.all(3),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Column(
                  children: [
                    Text(spot.label, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w800)),
                    if (spot.note != null) Text(spot.note!, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    } else if (e.type == 'label') {
      body = Text(e.name, textAlign: TextAlign.center, overflow: TextOverflow.visible, softWrap: false, style: TextStyle(color: tint, fontSize: 18, fontWeight: FontWeight.w800));
    } else {
      final area = e.type == 'zone' || e.type == 'room';
      body = DecoratedBox(
        decoration: BoxDecoration(color: tint.withValues(alpha: area ? 0.07 : 0.12), borderRadius: BorderRadius.circular(e.type == 'zone' ? 16 : 6), border: Border.all(color: tint.withValues(alpha: 0.35), width: area ? 1.5 : 1)),
        child: area ? Padding(padding: const EdgeInsets.fromLTRB(10, 7, 6, 4), child: Text(e.name, overflow: TextOverflow.ellipsis, style: TextStyle(color: tint, fontSize: 15, fontWeight: FontWeight.w800))) : null,
      );
    }
    return Positioned(
      left: e.x - _bounds.left,
      top: e.y - _bounds.top,
      width: e.width,
      height: e.type == 'label' ? null : e.height,
      child: Transform.rotate(angle: e.rotation * math.pi / 180, alignment: Alignment.topLeft, child: body),
    );
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, box) {
          if (_size != box.biggest) {
            _size = box.biggest;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) _fit();
            });
          }
          int layer(LayoutElement e) => switch (e.type) { 'zone' => 0, 'room' => 1, 'label' => 3, _ => 2 };
          final items = [..._all]..sort((a, b) => layer(a).compareTo(layer(b)));
          Widget tool(IconData icon, String tip, VoidCallback tap) => IconButton(onPressed: tap, tooltip: tip, icon: Icon(icon));
          return Stack(
            children: [
              Positioned.fill(
                child: InteractiveViewer(
                  transformationController: _view,
                  constrained: false,
                  minScale: 0.1,
                  maxScale: 5,
                  boundaryMargin: const EdgeInsets.all(400),
                  child: SizedBox(width: _bounds.width, height: _bounds.height, child: Stack(clipBehavior: Clip.none, children: [for (final e in items) _item(e)])),
                ),
              ),
              Positioned(
                right: 8,
                bottom: 8,
                child: Material(
                  color: Colors.white,
                  elevation: 3,
                  shadowColor: Colors.black26,
                  borderRadius: BorderRadius.circular(16),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [tool(Icons.remove_rounded, 'Zoom out', () => _zoom(1 / 1.4)), tool(Icons.fit_screen_rounded, 'See the whole floor', _fit), tool(Icons.add_rounded, 'Zoom in', () => _zoom(1.4))],
                  ),
                ),
              ),
            ],
          );
        },
      );
}

class MapLegend extends StatelessWidget {
  const MapLegend(this.items, {super.key});
  final List<(Color, String)> items;

  @override
  Widget build(BuildContext context) => Wrap(
        spacing: 16,
        runSpacing: 6,
        alignment: WrapAlignment.center,
        children: [
          for (final (c, label) in items)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [Container(width: 12, height: 12, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(4))), const SizedBox(width: 6), Text(label, style: Theme.of(context).textTheme.labelMedium)],
            ),
        ],
      );
}
