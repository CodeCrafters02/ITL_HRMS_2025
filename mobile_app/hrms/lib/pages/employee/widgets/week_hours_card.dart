import 'package:flutter/material.dart';

import '../../../services/employee_service.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../theme/brand.dart';
import '../../../utils/safe_state.dart';
import '../../../widgets/glass_card.dart';
import 'today_card.dart' show sayHours;

/// Hours worked on each of the last seven days, against a full day. Tap a day to read it.
class WeekHoursCard extends StatefulWidget {
  const WeekHoursCard({super.key, required this.fullDaySeconds, this.todaySeconds, this.version = 0, @visibleForTesting this.preload});

  /// Days to show without asking the server.
  final List<WorkDay>? preload;
  final int fullDaySeconds;

  /// Hours counted so far today, so this agrees with the ring above it.
  final int? todaySeconds;

  /// A new number loads the week again, e.g. after checking out.
  final int version;

  @override
  State<WeekHoursCard> createState() => _WeekHoursCardState();
}

class _WeekHoursCardState extends State<WeekHoursCard> with SafeState {
  late List<WorkDay>? _days = widget.preload;
  int? _picked;
  bool _tried = false;

  @override
  void initState() {
    super.initState();
    if (widget.preload == null) _load();
  }

  @override
  void didUpdateWidget(WeekHoursCard old) {
    super.didUpdateWidget(old);
    if (old.version != widget.version) _load();
  }

  Future<void> _load() async {
    final d = await EmployeeService.getWeekHours();
    if (!mounted) return;
    setState(() {
      _tried = true;
      _days = d ?? _days;
    });
  }

  @override
  Widget build(BuildContext context) {
    final now = widget.todaySeconds, loaded = _days;
    final days = loaded == null || loaded.isEmpty || now == null ? loaded : [...loaded.take(loaded.length - 1), WorkDay(loaded.last.label, now, loaded.last.off)];
    // The space is kept while it loads, so nothing below jumps.
    if (days == null && !_tried) return const Padding(padding: EdgeInsets.only(top: 12), child: GlassCard(child: SizedBox(height: 206, width: double.infinity)));
    if (days == null || days.isEmpty) return const SizedBox.shrink();
    final t = Theme.of(context).textTheme;
    final total = days.fold(0, (sum, d) => sum + d.seconds);
    final on = (_picked ?? days.length - 1).clamp(0, days.length - 1);
    final full = widget.fullDaySeconds <= 0 ? 8 * 3600 : widget.fullDaySeconds;
    final top = days.fold(full * 1.12, (m, d) => d.seconds * 1.05 > m ? d.seconds * 1.05 : m);
    const height = 104.0;
    final still = MediaQuery.disableAnimationsOf(context);

    String about(int i) {
      final d = days[i];
      final day = i == days.length - 1 ? 'Today' : d.label;
      if (d.seconds == 0) return '$day: ${d.off ? 'day off' : 'no hours'}';
      return '$day: ${sayHours(d.seconds)}${d.off ? ' on a day off' : ''}';
    }

    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              children: [
                Text('Last 7 days', style: t.titleMedium),
                Text(sayHours(total), style: t.titleMedium?.copyWith(color: AppStitchTheme.primary, fontWeight: FontWeight.w900, fontFeatures: const [FontFeature.tabularFigures()])),
              ],
            ),
            Text(total == 0 ? 'No hours yet. They show here once you start.' : about(on), style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            if (total > 0) ...[
            const SizedBox(height: 10),
            SizedBox(
              height: height,
              child: Stack(
                children: [
                  Positioned(left: 0, right: 0, bottom: height * full / top, child: CustomPaint(size: const Size(double.infinity, 1), painter: _DashPainter(Brand.now.line))),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final (i, d) in days.indexed)
                        Expanded(
                          child: Semantics(
                            button: true,
                            selected: i == on,
                            label: about(i),
                            child: GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => setState(() => _picked = i),
                              child: Align(
                                alignment: Alignment.bottomCenter,
                                child: TweenAnimationBuilder<double>(
                                  tween: Tween(begin: 0, end: d.seconds / top),
                                  duration: Duration(milliseconds: still ? 0 : 520 + i * 70),
                                  curve: Curves.easeOutCubic,
                                  builder: (_, v, _) => AnimatedContainer(
                                    duration: Duration(milliseconds: still ? 0 : 200),
                                    width: 26,
                                    height: (height * v).clamp(6, height),
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(9),
                                      color: d.seconds == 0 ? Brand.now.track : (i == on ? null : Brand.now.air(0.42)),
                                      gradient: d.seconds > 0 && i == on ? LinearGradient(begin: Alignment.bottomCenter, end: Alignment.topCenter, colors: [Brand.now.deep, Brand.now.gradient.colors.last]) : null,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            ExcludeSemantics(
              child: Row(
                children: [
                  for (final (i, d) in days.indexed)
                    Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(d.label, style: t.labelSmall?.copyWith(fontWeight: i == on ? FontWeight.w900 : FontWeight.w600, color: i == on ? AppStitchTheme.primary : AppStitchTheme.lightOnSurfaceVariant)),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            Text('The dashed line is a full day, ${sayHours(full).replaceAll(' 00m', '')}', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            ],
          ],
        ),
      ),
    );
  }
}

class _DashPainter extends CustomPainter {
  const _DashPainter(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = color
      ..strokeWidth = 1.6
      ..strokeCap = StrokeCap.round;
    for (var x = 0.0; x < size.width; x += 10) {
      canvas.drawLine(Offset(x, 0), Offset((x + 5).clamp(0, size.width), 0), p);
    }
  }

  @override
  bool shouldRepaint(_DashPainter old) => old.color != color;
}
