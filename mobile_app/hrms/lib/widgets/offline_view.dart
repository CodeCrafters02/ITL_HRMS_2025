import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../services/net.dart';
import '../theme/app_stitch_theme.dart';
import '../theme/brand.dart';
import '../utils/performance_helper.dart';
import 'page_states.dart';

/// Says that there is no connection. It fills a page that has nothing saved, or covers the whole app when [onPage] is given.
/// Either way it goes away by itself later.
class OfflineView extends StatefulWidget {
  const OfflineView({super.key, this.onPage});

  /// Returns to the page that was open.
  final VoidCallback? onPage;

  /// Goes up each time one is shown.
  static final opened = ValueNotifier(0);

  @override
  State<OfflineView> createState() => _OfflineViewState();
}

class _OfflineViewState extends State<OfflineView> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && widget.onPage == null) OfflineView.opened.value++;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Reveal(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(28, 12, 28, 28),
          child: ListenableBuilder(
            listenable: Listenable.merge([Net.link, Net.checking]),
            builder: (context, _) {
              final offline = Net.link.value != Link.unreachable, busy = Net.checking.value, cover = widget.onPage != null;
              final back = cover && Net.link.value == Link.online;
              final words = Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    back ? 'You are back online' : (offline ? 'You are offline' : 'Cannot reach the server'),
                    textAlign: TextAlign.center,
                    style: t.headlineSmall?.copyWith(fontSize: 22, fontWeight: FontWeight.w900),
                  ),
                  const SizedBox(height: 8),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 320),
                    child: Text(
                      back
                          ? 'Opening your page again.'
                          : '${offline ? 'Turn on Wi-Fi or mobile data.' : 'Your internet may be slow, or the server is busy.'} '
                                '${cover ? 'You can still see what was saved on your page.' : 'This page opens by itself when you are connected.'}',
                      textAlign: TextAlign.center,
                      style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, height: 1.45),
                    ),
                  ),
                  // Keeps its place, so the picture does not jump when the connection returns.
                  Visibility(
                    visible: !back,
                    maintainSize: true,
                    maintainAnimation: true,
                    maintainState: true,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(height: 16),
                        const _Looking(),
                        const SizedBox(height: 14),
                        if (cover) ...[
                          ElevatedButton(onPressed: widget.onPage, child: const Text('Go to current page')),
                          const SizedBox(height: 4),
                          TextButton(onPressed: busy ? null : Net.check, child: Text(busy ? 'Checking' : 'Try again')),
                        ] else
                          ElevatedButton(onPressed: busy ? null : Net.check, child: Text(busy ? 'Checking' : 'Try again')),
                      ],
                    ),
                  ),
                ],
              );
              final art = ExcludeSemantics(child: OfflineArt(joined: back));
              // A phone on its side has no height to spare.
              final size = MediaQuery.sizeOf(context);
              return size.height < 500 && size.width > 560
                  ? Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        art,
                        const SizedBox(width: 24),
                        Flexible(child: words),
                      ],
                    )
                  : Column(mainAxisSize: MainAxisSize.min, children: [art, const SizedBox(height: 10), words]);
            },
          ),
        ),
      ),
    );
  }
}

/// Three dots that hop in turn while the app keeps asking for the server.
class _Looking extends StatefulWidget {
  const _Looking();

  @override
  State<_Looking> createState() => _LookingState();
}

class _LookingState extends State<_Looking> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_still(context)) {
      _c.value = 0;
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
    decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(AppStitchTheme.radiusPill)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(
          child: Text(
            'Looking for a connection',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(color: AppStitchTheme.primaryDim, fontWeight: FontWeight.w800),
          ),
        ),
        const SizedBox(width: 10),
        AnimatedBuilder(
          animation: _c,
          builder: (_, _) => Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var i = 0; i < 3; i++)
                Transform.translate(
                  offset: Offset(0, -5 * math.sin(((_c.value * 1.8 - i * 0.25).clamp(0.0, 1.0)) * math.pi)),
                  child: Container(
                    width: 6,
                    height: 6,
                    margin: const EdgeInsets.symmetric(horizontal: 2),
                    decoration: BoxDecoration(shape: BoxShape.circle, color: AppStitchTheme.primary),
                  ),
                ),
            ],
          ),
        ),
      ],
    ),
  );
}

bool _still(BuildContext context) => MediaQuery.disableAnimationsOf(context) || !PerformanceHelper.enableAnimations;

/// A phone that tries to reach the cloud. The line between them is broken, so its signals fall down.
/// When [joined], the line closes, the cloud smiles and the signals arrive.
class OfflineArt extends StatefulWidget {
  const OfflineArt({super.key, this.joined = false});
  final bool joined;

  @override
  State<OfflineArt> createState() => _OfflineArtState();
}

class _OfflineArtState extends State<OfflineArt> with TickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 4200));
  late final AnimationController _join = AnimationController(vsync: this, duration: const Duration(milliseconds: 520), value: widget.joined ? 1 : 0);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_still(context)) {
      _c.value = 0.12;
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void didUpdateWidget(OfflineArt old) {
    super.didUpdateWidget(old);
    if (widget.joined == old.joined) return;
    if (_still(context)) {
      _join.value = widget.joined ? 1 : 0;
    } else {
      widget.joined ? _join.forward() : _join.reverse();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    _join.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
    child: CustomPaint(size: const Size(260, 196), painter: _Scene(_c, _join, Brand.now)),
  );
}

class _Scene extends CustomPainter {
  _Scene(this.time, this.join, this.brand) : super(repaint: Listenable.merge([time, join]));
  final Animation<double> time, join;
  final Brand brand;

  static const _ink = Color(0xFF334155);

  /// From the top of the phone to the side of the cloud.
  static final _way =
      (Path()
            ..moveTo(62, 78)
            ..cubicTo(66, 18, 112, 22, 122, 58)
            ..cubicTo(130, 92, 148, 98, 166, 88))
          .computeMetrics()
          .first;

  static double _wave(double t) => math.sin(t * math.pi * 2);

  @override
  void paint(Canvas canvas, Size size) {
    final t = time.value, j = Curves.easeOutCubic.transform(join.value);
    final line = Color.lerp(brand.primary, AppStitchTheme.success, j)!;

    canvas.drawCircle(const Offset(130, 100), 92, Paint()..color = brand.primary.withValues(alpha: 0.07));
    canvas.drawCircle(const Offset(130, 100), 66, Paint()..color = brand.primary.withValues(alpha: 0.06));
    // Small lights that come and go.
    for (final (i, (x, y)) in const [(26.0, 40.0), (232.0, 34.0), (150.0, 176.0), (242.0, 150.0), (20.0, 160.0)].indexed) {
      final glow = 0.5 + 0.5 * _wave(t + i * 0.21);
      canvas.drawCircle(Offset(x, y), 2.4 + 1.4 * glow, Paint()..color = brand.accent.withValues(alpha: 0.25 + 0.55 * glow));
    }

    _drawWay(canvas, t, j, line);
    _drawPhone(canvas, t, j, line);
    _drawCloud(canvas, t, j);
  }

  void _drawWay(Canvas canvas, double t, double j, Color line) {
    final all = _way.length, gap = 0.10 * (1 - j);
    final dash = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 3.5
      ..color = line.withValues(alpha: 0.38 + 0.4 * j);
    for (var d = 0.0; d < all; d += 11) {
      final at = (d + 3) / all;
      if ((at - 0.5).abs() < gap) continue;
      canvas.drawPath(_way.extractPath(d, d + 5 + 6 * j), dash);
    }
    // The signals: they fall at the gap, or arrive.
    for (var i = 0; i < 3; i++) {
      final p = (t * 2 + i / 3) % 1;
      final reach = (p * 0.40 / 0.62).clamp(0.0, 0.40);
      final fall = ((p - 0.62) / 0.38).clamp(0.0, 1.0);
      final broken = _way.getTangentForOffset(all * reach)!.position + Offset(9 * fall, 62 * fall * fall);
      final whole = _way.getTangentForOffset(all * p)!.position;
      canvas.drawCircle(Offset.lerp(broken, whole, j)!, 5.2 - 2 * fall * (1 - j), Paint()..color = line.withValues(alpha: 1 - fall * (1 - j)));
    }
    final middle = _way.getTangentForOffset(all * 0.5)!.position;
    final beat = 1 + 0.10 * _wave(t * 3) * (1 - j);
    canvas.drawCircle(middle, 13 * beat, Paint()..color = Colors.white);
    canvas.drawCircle(middle, 10.5 * beat, Paint()..color = Color.lerp(AppStitchTheme.warning, AppStitchTheme.success, j)!);
    final mark = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = 2.6
      ..color = Colors.white;
    if (j < 0.5) {
      const r = 3.6;
      canvas.drawLine(middle + const Offset(-r, -r), middle + const Offset(r, r), mark);
      canvas.drawLine(middle + const Offset(r, -r), middle + const Offset(-r, r), mark);
    } else {
      canvas.drawPath(
        Path()
          ..moveTo(middle.dx - 4.6, middle.dy + 0.4)
          ..lineTo(middle.dx - 1.2, middle.dy + 3.8)
          ..lineTo(middle.dx + 4.8, middle.dy - 3.4),
        mark,
      );
    }
  }

  void _drawPhone(Canvas canvas, double t, double j, Color line) {
    canvas.save();
    canvas.translate(62, 128);
    // A little shake each time it tries.
    canvas.rotate(-0.06 + 0.035 * math.sin(t * math.pi * 12) * (1 - j) * (t % 0.5 < 0.16 ? 1 : 0));
    final body = RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: 58, height: 98), const Radius.circular(15));
    canvas.drawRRect(
      body.shift(const Offset(0, 8)),
      Paint()
        ..color = brand.shadow.withValues(alpha: 0.22)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9),
    );
    canvas.drawRRect(body, Paint()..shader = brand.gradient.createShader(body.outerRect));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: 48, height: 86), const Radius.circular(10)), Paint()..color = Colors.white);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: const Offset(0, -37), width: 16, height: 4), const Radius.circular(2)), Paint()..color = brand.track);
    // Wi-Fi bars fill one after another and never finish until the line is joined.
    final step = (t * 2 % 1) * 4;
    canvas.drawCircle(const Offset(0, 9), 3.4, Paint()..color = line);
    for (var i = 1; i <= 3; i++) {
      final on = math.max(j, i < 3 && step > i ? 1.0 : 0.0);
      canvas.drawArc(
        Rect.fromCircle(center: const Offset(0, 9), radius: 7.0 * i),
        -math.pi * 0.75,
        math.pi * 0.5,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeCap = StrokeCap.round
          ..strokeWidth = 3.6
          ..color = Color.lerp(brand.track, line, on)!,
      );
    }
    for (final (y, w) in const [(24.0, 28.0), (32.0, 18.0)]) {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(0, y), width: w, height: 4), const Radius.circular(2)), Paint()..color = brand.track);
    }
    canvas.restore();
  }

  void _drawCloud(Canvas canvas, double t, double j) {
    canvas.save();
    canvas.translate(198 + 3 * _wave(t), 92 + 4 * _wave(t + 0.25) - 5 * math.sin(j * math.pi));
    final cloud = Path()..addRRect(RRect.fromRectAndRadius(const Rect.fromLTRB(-46, -4, 46, 32), const Radius.circular(18)));
    var shape = cloud;
    for (final (x, y, r) in const [(-20.0, -6.0, 21.0), (10.0, -14.0, 28.0), (32.0, 6.0, 16.0)]) {
      shape = Path.combine(PathOperation.union, shape, Path()..addOval(Rect.fromCircle(center: Offset(x, y), radius: r)));
    }
    canvas.drawPath(
      shape.shift(const Offset(0, 9)),
      Paint()
        ..color = brand.shadow.withValues(alpha: 0.18)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 10),
    );
    canvas.drawPath(
      shape,
      Paint()
        ..shader = LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.white, brand.tint]).createShader(const Rect.fromLTRB(-46, -42, 46, 32)),
    );
    canvas.drawPath(
      shape,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = brand.line,
    );
    final face = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 2.6
      ..color = _ink;
    final blink = (t * 2 % 1) > 0.94 ? 0.15 : 1.0;
    for (final x in const [-11.0, 13.0]) {
      canvas.drawOval(Rect.fromCenter(center: Offset(x, 3), width: 5.4, height: 6.6 * blink), Paint()..color = _ink);
      canvas.drawOval(Rect.fromCenter(center: Offset(x * 1.75 - 0.6, 11), width: 9, height: 5), Paint()..color = brand.accent.withValues(alpha: 0.35));
    }
    // The mouth turns from sad to happy.
    final bend = -4.0 + 9 * j;
    canvas.drawPath(
      Path()
        ..moveTo(-5, 14 - bend / 3)
        ..quadraticBezierTo(1, 14 + bend, 7, 14 - bend / 3),
      face,
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_Scene old) => old.brand != brand;
}
