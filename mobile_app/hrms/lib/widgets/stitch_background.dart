import 'package:flutter/material.dart';

import '../theme/brand.dart';
import '../utils/performance_helper.dart';

/// Which light the sky has. It follows the clock: warm in the morning, clear by day, violet in the evening.
enum DayPart { morning, day, evening }

DayPart dayPartAt(DateTime t) => t.hour < 11 ? DayPart.morning : (t.hour < 17 ? DayPart.day : DayPart.evening);

/// The bright sky behind every screen. The clouds drift only where [living] is set (sign in, home and dashboard),
/// so ordinary screens draw it once and cost nothing while scrolling.
class StitchBackground extends StatelessWidget {
  const StitchBackground({
    super.key,
    required this.child,
    this.living = false,
    this.showParticles = true,
    this.enableAnimations = true,
    this.at,
  });

  final Widget child;
  final bool living;

  /// Kept for screens that switch the movement off.
  final bool showParticles;
  final bool enableAnimations;

  /// For tests; the current time otherwise.
  final DateTime? at;

  /// Tinted with the company's colours, always light enough for dark text.
  static List<Color> _sky(DayPart part) {
    final b = Brand.now;
    return switch (part) {
      DayPart.morning => [b.air(0.70), b.air(0.86), const Color(0xFFFFF8EE), b.air(0.97)],
      DayPart.day => [b.air(0.66), b.air(0.82), b.air(0.93), b.air(0.97)],
      DayPart.evening => [Color.lerp(b.air(0.64), const Color(0xFFC4B5FD), 0.14)!, b.air(0.82), b.air(0.94), b.air(0.97)],
    };
  }

  /// What sits above a page uses this, so it looks like one sky.
  static Color get top => _sky(dayPartAt(DateTime.now())).first;

  static const _glows = {DayPart.morning: Color(0xFFFFF2D8), DayPart.day: Color(0xFFFFFFFF), DayPart.evening: Color(0xFFFFF1E6)};

  @override
  Widget build(BuildContext context) {
    final part = dayPartAt(at ?? DateTime.now());
    final moves = living && showParticles && enableAnimations && PerformanceHelper.enableAnimations && !MediaQuery.disableAnimationsOf(context);
    return Stack(
      fit: StackFit.expand,
      children: [
        RepaintBoundary(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: _sky(part), stops: const [0, 0.24, 0.52, 1]),
            ),
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(center: const Alignment(0.95, -1.05), radius: 0.95, colors: [_glows[part]!.withValues(alpha: 0.7), _glows[part]!.withValues(alpha: 0)]),
              ),
            ),
          ),
        ),
        ExcludeSemantics(child: IgnorePointer(child: _Clouds(moves: moves))),
        child,
      ],
    );
  }
}

class _Clouds extends StatefulWidget {
  const _Clouds({required this.moves});
  final bool moves;

  @override
  State<_Clouds> createState() => _CloudsState();
}

class _CloudsState extends State<_Clouds> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(seconds: 26));

  @override
  void initState() {
    super.initState();
    if (widget.moves) _c.repeat(reverse: true);
  }

  @override
  void didUpdateWidget(_Clouds old) {
    super.didUpdateWidget(old);
    if (widget.moves == old.moves) return;
    widget.moves ? _c.repeat(reverse: true) : _c.stop();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  // Each layer is painted once and then only moved.
  Widget _layer(double travel, List<(double, double, double)> clouds) => AnimatedBuilder(
        animation: _c,
        builder: (_, child) => Transform.translate(offset: Offset(travel * (Curves.easeInOut.transform(_c.value) - 0.5), 0), child: child),
        child: RepaintBoundary(child: CustomPaint(painter: _CloudPainter(clouds), size: Size.infinite)),
      );

  @override
  Widget build(BuildContext context) => Stack(
        fit: StackFit.expand,
        children: [
          _layer(46, const [(0.86, 0.075, 0.72), (0.10, 0.185, 0.60)]),
          _layer(-74, const [(0.20, 0.045, 0.95), (0.80, 0.235, 0.85)]),
        ],
      );
}

class _CloudPainter extends CustomPainter {
  const _CloudPainter(this.clouds);

  /// Centre x and y as a share of the screen, and size.
  final List<(double, double, double)> clouds;

  static const _puffs = [(-0.95, 0.12, 0.62), (-0.42, -0.16, 0.86), (0.22, -0.30, 1.0), (0.78, -0.02, 0.74), (1.24, 0.16, 0.50), (0.05, 0.20, 0.95)];

  @override
  void paint(Canvas canvas, Size size) {
    for (final (x, y, scale) in clouds) {
      final unit = 58.0 * scale;
      final c = Offset(size.width * x, size.height * y);
      for (final (px, py, r) in _puffs) {
        final centre = c + Offset(px * unit, py * unit);
        final radius = r * unit;
        canvas.drawCircle(
          centre,
          radius,
          Paint()
            ..shader = RadialGradient(colors: [Colors.white.withValues(alpha: 0.62), Colors.white.withValues(alpha: 0.34), Colors.white.withValues(alpha: 0)], stops: const [0, 0.55, 1])
                .createShader(Rect.fromCircle(center: centre, radius: radius)),
        );
      }
    }
  }

  @override
  bool shouldRepaint(_CloudPainter old) => old.clouds != clouds;
}
