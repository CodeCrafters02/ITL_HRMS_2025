import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../utils/safe_state.dart';

import '../../../models/dashboard_model.dart';
import '../../../models/presence_model.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../theme/brand.dart';
import '../../../widgets/glass_card.dart';
import 'day_type_banner.dart';
import 'working_time_info.dart';

/// "9:05 am" from the server's "09:05" or "09:05:00".
String sayTime(String? v) {
  final p = (v ?? '').split(':').map(int.tryParse).toList();
  if (p.length < 2 || p[0] == null || p[1] == null) return '';
  final h = p[0]!;
  return '${h % 12 == 0 ? 12 : h % 12}:${'${p[1]}'.padLeft(2, '0')} ${h < 12 ? 'am' : 'pm'}';
}

/// Seconds since a clock time. A time later than now belongs to yesterday (a shift that runs past midnight).
int secondsSince(String? clock, DateTime now) {
  final p = (clock ?? '').split(':').map(int.tryParse).toList();
  if (p.length < 2 || p[0] == null || p[1] == null) return 0;
  var start = DateTime(now.year, now.month, now.day, p[0]!, p[1]!, p.length > 2 ? p[2] ?? 0 : 0);
  if (start.isAfter(now.add(const Duration(minutes: 5)))) start = start.subtract(const Duration(days: 1));
  return math.max(0, now.difference(start).inSeconds);
}

String sayHours(int seconds) {
  final m = math.max(0, seconds) ~/ 60;
  return m < 60 ? '${m}m' : '${m ~/ 60}h ${(m % 60).toString().padLeft(2, '0')}m';
}

/// Today at a glance: hours worked against the full day, and the check in or check out button.
class TodayCard extends StatefulWidget {
  const TodayCard({super.key, required this.data, required this.busy, required this.onCheckInOut, required this.onRefresh, this.presence});

  final DashboardData data;
  final PresenceSummary? presence;
  final bool busy;
  final VoidCallback onCheckInOut;
  final VoidCallback onRefresh;

  @override
  State<TodayCard> createState() => _TodayCardState();
}

class _TodayCardState extends State<TodayCard> with SafeState {
  Timer? _ticker;

  bool get _onBreak => widget.data.hasActiveBreak;
  bool get _checkedIn => widget.data.isCheckedIn;
  bool get _done => widget.data.checkinTime != null && widget.data.checkoutTime != null;

  int get _worked {
    final p = widget.data.dayProgress;
    if (p != null && (_checkedIn || p.workedSeconds > 0)) return p.liveSeconds();
    final teams = widget.presence?.liveWorkingSeconds;
    if (teams != null) return teams;
    return _checkedIn && !_onBreak ? secondsSince(widget.data.checkinTime, DateTime.now()) : 0;
  }

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && (_checkedIn || _onBreak || widget.presence?.punchLive == true)) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final d = widget.data, p = d.dayProgress, pr = widget.presence;
    final off = p?.state == 'off_day';
    final worked = _worked;
    final full = p?.fullDaySeconds ?? 8 * 3600, half = p?.halfDaySeconds ?? 4 * 3600;
    final locked = pr?.locked ?? false;
    final live = _checkedIn || pr?.punchLive == true;

    final (String title, Color color) = _onBreak
        ? ('On a break', AppStitchTheme.warning)
        : live
            ? ('Working', AppStitchTheme.success)
            : _done || (worked > 0)
                ? ('Done for today', AppStitchTheme.primary)
                : (off ? 'Day off' : 'Not started yet', AppStitchTheme.lightOnSurfaceVariant);
    final String next = off
        ? (worked > 0 ? 'All of it counts as overtime' : 'Enjoy your day')
        : worked >= full
            ? 'Full day reached'
            : worked == 0 && !live
                ? 'A full day is ${sayHours(full)}'
                : worked >= half
                    ? '${sayHours(full - worked)} to a full day'
                    : '${sayHours(half - worked)} to a half day';

    final inAt = sayTime(d.checkinTime ?? pr?.punchIn);
    final outAt = live ? '' : sayTime(d.checkoutTime ?? pr?.punchOut);
    final w = d.workingTime;
    final shift = w != null && w.start.isNotEmpty ? '${w.start} to ${w.end}' : '';

    return GlassCard(
      borderRadius: 28,
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: d.dayInfo == null ? const SizedBox.shrink() : Align(alignment: Alignment.centerLeft, child: DayTypePill(info: d.dayInfo!))),
              IconButton(onPressed: widget.onRefresh, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded, color: AppStitchTheme.lightOnSurfaceVariant)),
            ],
          ),
          Center(child: _ring(t, worked, full, half, off, title, color)),
          const SizedBox(height: 10),
          Text(next, textAlign: TextAlign.center, style: t.titleMedium),
          if (_onBreak)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                'Break time ${PresenceSummary.hms(secondsSince(d.activeBreak?.startTime, DateTime.now()))}',
                textAlign: TextAlign.center,
                style: t.bodyMedium?.copyWith(color: AppStitchTheme.warning, fontWeight: FontWeight.w700, fontFeatures: const [FontFeature.tabularFigures()]),
              ),
            ),
          const SizedBox(height: 14),
          if (inAt.isNotEmpty || shift.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(color: AppStitchTheme.lightSurface, borderRadius: BorderRadius.circular(16)),
              child: Column(
                children: [
                  if (shift.isNotEmpty) _fact(t, 'Shift', shift),
                  if (inAt.isNotEmpty) _fact(t, 'Started', inAt),
                  if (outAt.isNotEmpty) _fact(t, 'Finished', outAt),
                ],
              ),
            ),
          const SizedBox(height: 14),
          if (locked)
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.groups_rounded, size: 20, color: AppStitchTheme.primary),
                const SizedBox(width: 8),
                Flexible(child: Text('Microsoft Teams records your time', style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w700))),
              ],
            )
          else if (_done)
            Text('You have checked out. See you next time.', textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))
          else
            ElevatedButton.icon(
              onPressed: widget.busy ? null : widget.onCheckInOut,
              clipBehavior: Clip.antiAlias,
              style: ElevatedButton.styleFrom(
                backgroundBuilder: AppStitchTheme.buttonDepth,
                backgroundColor: _checkedIn ? AppStitchTheme.danger : AppStitchTheme.primary,
                minimumSize: const Size.fromHeight(56),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                textStyle: const TextStyle(fontFamily: AppStitchTheme.font, fontSize: 17, fontWeight: FontWeight.w800),
              ),
              icon: widget.busy
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4))
                  : Icon(_checkedIn ? Icons.logout_rounded : Icons.login_rounded, size: 22),
              label: Text(_checkedIn ? 'Check out' : 'Check in'),
            ),
          if (w != null && p != null) Center(child: WorkingTimeButton(time: w, progress: p)),
        ],
      ),
    );
  }

  Widget _fact(TextTheme t, String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(
          children: [
            Text(label, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            const SizedBox(width: 12),
            Expanded(child: Text(value, textAlign: TextAlign.end, style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w800))),
          ],
        ),
      );

  Widget _ring(TextTheme t, int worked, int full, int half, bool off, String title, Color color) {
    final share = full > 0 ? (worked / full).clamp(0.0, 1.0) : 0.0;
    final still = MediaQuery.disableAnimationsOf(context);
    return Semantics(
      label: '$title, ${sayHours(worked)} worked',
      excludeSemantics: true,
      child: SizedBox(
        width: 208,
        height: 208,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: share),
          duration: Duration(milliseconds: still ? 0 : 900),
          curve: Curves.easeOutCubic,
          builder: (_, v, child) => CustomPaint(painter: _RingPainter(v, off || full <= 0 ? null : half / full, _onBreak ? AppStitchTheme.warning : null), child: child),
          child: Padding(
            padding: const EdgeInsets.all(30),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(width: 9, height: 9, decoration: BoxDecoration(shape: BoxShape.circle, color: color)),
                      const SizedBox(width: 6),
                      Text(title, style: t.labelLarge?.copyWith(color: color)),
                    ],
                  ),
                  Text(
                    sayHours(worked),
                    style: t.headlineMedium?.copyWith(fontSize: 38, fontWeight: FontWeight.w900, height: 1.2, letterSpacing: -1, fontFeatures: const [FontFeature.tabularFigures()]),
                  ),
                  if (!off) Text('of ${sayHours(full)}', style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter(this.share, this.halfAt, this.flat);

  final double share;

  /// Where the half-day mark sits on the ring.
  final double? halfAt;
  final Color? flat;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 17.0;
    final c = size.center(Offset.zero);
    final r = size.width / 2 - stroke / 2 - 2;
    final rect = Rect.fromCircle(center: c, radius: r);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(c, r, line..color = Brand.now.track);
    if (share > 0) {
      line.shader = flat != null
          ? null
          : SweepGradient(colors: [Brand.now.accent, Brand.now.primary, Brand.now.deep, Brand.now.accent], stops: const [0, 0.5, 0.92, 1], transform: const GradientRotation(-math.pi / 2 - 0.1))
              .createShader(rect);
      if (flat != null) line.color = flat!;
      canvas.drawArc(rect, -math.pi / 2, math.pi * 2 * share, false, line);
    }
    if (halfAt != null) {
      final a = -math.pi / 2 + math.pi * 2 * halfAt!;
      canvas.drawCircle(c + Offset(math.cos(a), math.sin(a)) * r, 3.5, Paint()..color = share >= halfAt! ? Colors.white : const Color(0xFF7C8CA3));
    }
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.share != share || old.halfAt != halfAt || old.flat != flat;
}
