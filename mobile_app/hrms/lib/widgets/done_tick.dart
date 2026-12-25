import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_stitch_theme.dart';
import '../utils/performance_helper.dart';

/// A short tick in the middle of the screen when something was sent or finished. It never blocks a tap.
void showDone(BuildContext context, String message) {
  final overlay = Navigator.of(context, rootNavigator: true).overlay;
  if (overlay == null) return;
  HapticFeedback.mediumImpact();
  late final OverlayEntry entry;
  entry = OverlayEntry(builder: (_) => _DoneTick(message, () => entry.remove()));
  overlay.insert(entry);
}

class _DoneTick extends StatefulWidget {
  const _DoneTick(this.message, this.onEnd);
  final String message;
  final VoidCallback onEnd;

  @override
  State<_DoneTick> createState() => _DoneTickState();
}

class _DoneTickState extends State<_DoneTick> with SingleTickerProviderStateMixin {
  // Reading time counts too, so it stays 2.2 seconds with or without movement.
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2200), animationBehavior: AnimationBehavior.preserve);

  @override
  void initState() {
    super.initState();
    _c.forward().whenComplete(widget.onEnd);
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  double _part(double from, double to, [Curve c = Curves.easeOutCubic]) => c.transform(((_c.value - from) / (to - from)).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context) || !PerformanceHelper.enableAnimations;
    return IgnorePointer(
      child: Center(
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, child) => Opacity(
            opacity: _part(0, 0.08) * (1 - _part(0.88, 1)),
            child: Transform.scale(
              scale: still ? 1 : 0.86 + 0.14 * _part(0, 0.18, Curves.easeOutBack),
              child: Container(
                constraints: const BoxConstraints(maxWidth: 260, minWidth: 180),
                margin: const EdgeInsets.all(32),
                padding: const EdgeInsets.fromLTRB(24, 26, 24, 22),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(28), boxShadow: AppStitchTheme.heroShadow),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CustomPaint(size: const Size(84, 84), painter: _TickPainter(still ? 1 : _part(0.04, 0.24), still ? 1 : _part(0.18, 0.36), still ? 1 : _part(0.24, 0.5))),
                    const SizedBox(height: 16),
                    child!,
                  ],
                ),
              ),
            ),
          ),
          child: Semantics(liveRegion: true, child: Text(widget.message, textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800, decoration: TextDecoration.none))),
        ),
      ),
    );
  }
}

class _TickPainter extends CustomPainter {
  const _TickPainter(this.disc, this.tick, this.ring);
  final double disc, tick, ring;

  @override
  void paint(Canvas canvas, Size size) {
    const green = AppStitchTheme.success;
    final c = size.center(Offset.zero), r = size.width * 0.40;
    if (ring < 1) canvas.drawCircle(c, r * (1 + 0.45 * ring), Paint()..color = green.withValues(alpha: 0.28 * (1 - ring)));
    canvas.drawCircle(c, r * disc, Paint()..color = green);
    if (tick <= 0) return;
    final path = Path()
      ..moveTo(c.dx - r * 0.44, c.dy + r * 0.04)
      ..lineTo(c.dx - r * 0.10, c.dy + r * 0.36)
      ..lineTo(c.dx + r * 0.46, c.dy - r * 0.32);
    final m = path.computeMetrics().first;
    canvas.drawPath(
      m.extractPath(0, m.length * tick),
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.17
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_TickPainter old) => old.disc != disc || old.tick != tick || old.ring != ring;
}
