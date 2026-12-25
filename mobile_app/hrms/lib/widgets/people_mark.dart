import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';
import '../theme/brand.dart';
import '../utils/performance_helper.dart';
import 'stitch_background.dart';

bool _still(BuildContext context) => MediaQuery.disableAnimationsOf(context) || !PerformanceHelper.enableAnimations;

/// The People Suite mark, drawn rather than loaded: three people with their arms up, in the company's colours.
/// [arrive] brings them in one after another (0 to 1) and [cheer] makes them hop in turn (0 to 1, repeating).
class PeopleMark extends StatelessWidget {
  const PeopleMark({super.key, this.width = 160, this.arrive = 1, this.cheer, this.light = false, this.brand});

  final double width;
  final double arrive;
  final double? cheer;

  /// White figures, for use on a coloured background.
  final bool light;

  /// The company's colours when null.
  final Brand? brand;

  @override
  Widget build(BuildContext context) => CustomPaint(size: Size(width, width * 400 / 730), painter: _MarkPainter(arrive, cheer, light, brand ?? Brand.now));
}

class _MarkPainter extends CustomPainter {
  const _MarkPainter(this.arrive, this.cheer, this.light, this.brand);
  final double arrive;
  final double? cheer;
  final bool light;
  final Brand brand;

  static final Path _side = Path()
    ..moveTo(278, 326)
    ..cubicTo(310, 352, 350, 382, 378, 381)
    ..cubicTo(405, 380, 430, 352, 446, 342)
    ..lineTo(458, 365)
    ..cubicTo(425, 400, 412, 440, 412, 490)
    ..cubicTo(413, 540, 425, 580, 446, 627)
    ..quadraticBezierTo(445, 633, 441, 627)
    ..cubicTo(420, 560, 370, 440, 292, 383)
    ..cubicTo(270, 366, 255, 355, 245, 344)
    ..cubicTo(228, 322, 250, 306, 278, 326)
    ..close();
  static final Path _middle = Path()
    ..moveTo(385, 363)
    ..lineTo(410, 350)
    ..lineTo(448, 377)
    ..cubicTo(470, 400, 530, 400, 552, 377)
    ..lineTo(590, 350)
    ..lineTo(615, 363)
    ..lineTo(571, 408)
    ..cubicTo(520, 470, 508, 540, 504, 625)
    ..quadraticBezierTo(500, 636, 496, 625)
    ..cubicTo(492, 540, 480, 470, 429, 408)
    ..close();

  /// Centre x, y, size and which shade.
  static const _dots = [(204.0, 440.0, 19.0, 2), (256.0, 588.0, 53.0, 1), (822.0, 473.0, 46.0, 0), (703.0, 609.0, 32.0, 0), (887.0, 554.0, 19.0, 2)];

  double _part(double from, double to, [Curve curve = Curves.easeOutBack]) => curve.transform(((arrive - from) / (to - from)).clamp(0.0, 1.0));

  double _hop(int turn) {
    if (cheer == null) return 0;
    final t = (cheer! * 1.6 - turn * 0.22).clamp(0.0, 1.0);
    return math.sin(t * math.pi) * 34;
  }

  @override
  void paint(Canvas canvas, Size size) {
    final own = brand.primary == Brand.innovyx.primary;
    final shades = light
        ? [Colors.white, Colors.white.withValues(alpha: 0.86), Colors.white.withValues(alpha: 0.55)]
        : own
            ? const [Color(0xFF1A00AB), Color(0xFF004AAD), Color(0xFF5BC5F2)]
            : [Color.lerp(brand.primary, Colors.black, 0.34)!, brand.primary, brand.air(0.35)];
    final centre = light ? Colors.white.withValues(alpha: 0.72) : (own ? const Color(0xFF5271FF) : Color.lerp(brand.primary, brand.accent, 0.55)!);

    canvas.save();
    canvas.scale(size.width / 730);
    canvas.translate(-180, -242);

    void person(Path body, Offset head, Color color, double shown, double hop) {
      if (shown <= 0) return;
      canvas.save();
      // Grows from the feet, so each one seems to stand up.
      canvas.translate(500, 630 - hop);
      canvas.scale(1, shown);
      canvas.translate(-500, -630);
      final paint = Paint()
        ..color = color.withValues(alpha: color.a * shown.clamp(0.0, 1.0))
        ..isAntiAlias = true;
      canvas.drawPath(body, paint);
      canvas.drawCircle(head, 60, paint);
      canvas.restore();
    }

    person(_middle, const Offset(500, 323), centre, _part(0.0, 0.45), _hop(1));
    person(_side, const Offset(372, 305), shades[0], _part(0.14, 0.60), _hop(0));
    canvas.save();
    canvas.translate(1000, 0);
    canvas.scale(-1, 1);
    person(_side, const Offset(372, 305), shades[1], _part(0.26, 0.72), _hop(2));
    canvas.restore();

    for (final (i, (x, y, r, shade)) in _dots.indexed) {
      final shown = _part(0.5 + i * 0.07, 0.72 + i * 0.07);
      final drift = cheer == null ? 0.0 : math.sin((cheer! + i * 0.2) * math.pi * 2) * 9;
      if (shown > 0) canvas.drawCircle(Offset(x, y + drift), r * shown, Paint()..color = shades[shade]);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_MarkPainter old) => old.arrive != arrive || old.cheer != cheer || old.light != light || old.brand != brand;
}

/// Waiting for a whole page: the three people hop in turn. It appears only when the wait is long enough to notice.
class LogoLoader extends StatefulWidget {
  const LogoLoader({super.key, this.label, this.width = 104});
  final String? label;
  final double width;

  @override
  State<LogoLoader> createState() => _LogoLoaderState();
}

class _LogoLoaderState extends State<LogoLoader> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_still(context) && !_c.isAnimating) _c.repeat();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
        label: widget.label ?? 'Loading',
        child: Center(
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: const Duration(milliseconds: 700),
            curve: const Interval(0.45, 1),
            builder: (_, v, child) => Opacity(opacity: v, child: child),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AnimatedBuilder(animation: _c, builder: (_, _) => PeopleMark(width: widget.width, cheer: _c.isAnimating ? _c.value : null)),
                if (widget.label != null) ...[
                  const SizedBox(height: 16),
                  Text(widget.label!, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
                ],
              ],
            ),
          ),
        ),
      );
}

/// The full-page version of [LogoLoader], on the sky.
class LoadingPage extends StatelessWidget {
  const LoadingPage({super.key, this.label});
  final String? label;

  @override
  Widget build(BuildContext context) => Scaffold(body: StitchBackground(child: LogoLoader(label: label)));
}

/// The opening of the app. It starts as the exact picture the phone shows while the app loads (one colour, the mark in the
/// middle), then the sky opens, the three people hop and rise, and the name appears. About two seconds, once.
class SplashPage extends StatefulWidget {
  const SplashPage({super.key, required this.onFinished});
  final VoidCallback onFinished;

  /// Keep equal to `launch_sky` in Android's colors.xml and to LaunchScreen.storyboard. The mark there is 160 wide.
  static const sky = Color(0xFFE3EFFF);

  @override
  State<SplashPage> createState() => _SplashPageState();
}

class _SplashPageState extends State<SplashPage> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1900));
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (_still(context)) {
      _c.value = 1;
      Future.delayed(const Duration(milliseconds: 700), _finish);
    } else {
      _c.forward().whenComplete(() => Future.delayed(const Duration(milliseconds: 250), _finish));
    }
  }

  void _finish() {
    if (mounted) widget.onFinished();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final words = CurvedAnimation(parent: _c, curve: const Interval(0.52, 0.86, curve: Curves.easeOutCubic));
    final company = Brand.now.name;
    double part(double from, double to, [Curve c = Curves.easeInOutCubic]) => c.transform(((_c.value - from) / (to - from)).clamp(0.0, 1.0));
    return Scaffold(
      body: LayoutBuilder(
        builder: (context, box) {
          final full = math.min(box.biggest.shortestSide * 0.56, 300.0);
          final rise = math.min(box.maxHeight * 0.09, 74.0);
          return Stack(
            fit: StackFit.expand,
            children: [
              const StitchBackground(living: true, child: SizedBox.expand()),
              AnimatedBuilder(animation: _c, builder: (_, _) => part(0, 0.3) >= 1 ? const SizedBox.shrink() : ColoredBox(color: SplashPage.sky.withValues(alpha: 1 - part(0, 0.3)))),
              Center(
                child: AnimatedBuilder(
                  animation: _c,
                  builder: (_, _) {
                    final up = part(0.3, 0.68), own = part(0.06, 0.34), width = 160 + (full - 160) * up;
                    final hop = _c.value > 0.1 && _c.value < 0.72 ? (_c.value - 0.1) / 0.62 : null;
                    return Transform.translate(
                      offset: Offset(0, -rise * up),
                      child: Stack(
                        children: [
                          // From the app's own colours to the company's.
                          if (own < 1) PeopleMark(width: width, cheer: hop, brand: Brand.innovyx),
                          Opacity(opacity: own, child: PeopleMark(width: width, cheer: hop)),
                        ],
                      ),
                    );
                  },
                ),
              ),
              Positioned(
                left: 24,
                right: 24,
                top: box.maxHeight / 2 - rise + full * 200 / 730 + 24,
                child: FadeTransition(
                  opacity: words,
                  child: SlideTransition(
                    position: Tween(begin: const Offset(0, 0.35), end: Offset.zero).animate(words),
                    child: Column(
                      children: [
                        Text('People Suite', textAlign: TextAlign.center, style: t.headlineMedium?.copyWith(fontSize: 34, fontWeight: FontWeight.w900)),
                        const SizedBox(height: 2),
                        Text(company.isEmpty ? 'Powered by Innovyx' : company, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
