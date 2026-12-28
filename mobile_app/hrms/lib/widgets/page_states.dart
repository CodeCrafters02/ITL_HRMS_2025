import 'package:flutter/material.dart';

import '../services/net.dart';
import '../theme/app_stitch_theme.dart';
import '../theme/brand.dart';
import '../utils/performance_helper.dart';
import 'offline_view.dart';

bool _still(BuildContext context) => MediaQuery.disableAnimationsOf(context) || !PerformanceHelper.enableAnimations;

/// Shown when a list is empty or could not load: what it means and what to do next.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.message, this.actionLabel, this.onAction, Color? color}) : _color = color, _failed = false;

  const EmptyState.error({super.key, this.message, this.onAction, this.title = 'Could not load this'})
      : icon = Icons.cloud_off_rounded,
        actionLabel = 'Try again',
        _color = AppStitchTheme.danger,
        _failed = true;

  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Color? _color;
  final bool _failed;
  Color get color => _color ?? AppStitchTheme.primary;

  @override
  Widget build(BuildContext context) => _failed && onAction != null ? _LoadsAgain(onAction!, _say(context)) : _say(context);

  Widget _say(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(28, 20, 28, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ExcludeSemantics(
              child: SizedBox(
                width: 132,
                height: 116,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Container(width: 112, height: 112, decoration: BoxDecoration(shape: BoxShape.circle, color: color.withValues(alpha: 0.07))),
                    Container(width: 84, height: 84, decoration: BoxDecoration(shape: BoxShape.circle, color: color.withValues(alpha: 0.10))),
                    Container(
                      width: 58,
                      height: 58,
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), boxShadow: AppStitchTheme.cardShadow),
                      child: Icon(icon, size: 30, color: color),
                    ),
                    Positioned(left: 4, top: 16, child: _dot(9, AppStitchTheme.accentBlue)),
                    Positioned(right: 6, bottom: 18, child: _dot(12, color.withValues(alpha: 0.35))),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(title, textAlign: TextAlign.center, style: t.titleLarge?.copyWith(fontSize: 19)),
            if (message != null) ...[
              const SizedBox(height: 6),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 320),
                child: Text(message!, textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, height: 1.45)),
              ),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 18),
              ElevatedButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _dot(double s, Color c) => Container(width: s, height: s, decoration: BoxDecoration(shape: BoxShape.circle, color: c));
}

/// Tries again by itself when the connection returns, and says so while there is none.
class _LoadsAgain extends StatefulWidget {
  const _LoadsAgain(this.load, this.problem);
  final VoidCallback load;
  final Widget problem;

  @override
  State<_LoadsAgain> createState() => _LoadsAgainState();
}

class _LoadsAgainState extends State<_LoadsAgain> {
  @override
  void initState() {
    super.initState();
    Net.retries.addListener(_again);
  }

  @override
  void dispose() {
    Net.retries.removeListener(_again);
    super.dispose();
  }

  // After the next frame, because the whole page may be starting again already.
  void _again() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.load();
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  @override
  Widget build(BuildContext context) =>
      ValueListenableBuilder(valueListenable: Net.link, builder: (_, link, _) => link == Link.online ? widget.problem : const OfflineView());
}

/// Grey card shapes that breathe while a page loads.
class PageSkeleton extends StatefulWidget {
  const PageSkeleton({super.key, this.cards = 5, this.padding = EdgeInsets.zero});
  final int cards;
  final EdgeInsetsGeometry padding;

  @override
  State<PageSkeleton> createState() => _PageSkeletonState();
}

class _PageSkeletonState extends State<PageSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_still(context)) {
      _c.value = 1;
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    Widget bar(double width, double height) => FractionallySizedBox(
          widthFactor: width,
          alignment: Alignment.centerLeft,
          child: Container(height: height, decoration: BoxDecoration(color: Brand.now.track, borderRadius: BorderRadius.circular(8))),
        );
    return Semantics(
      label: 'Loading',
      child: FadeTransition(
        opacity: Tween(begin: 0.55, end: 1.0).animate(_c),
        child: ListView.separated(
          physics: const NeverScrollableScrollPhysics(),
          padding: widget.padding,
          itemCount: widget.cards,
          separatorBuilder: (_, _) => const SizedBox(height: 12),
          itemBuilder: (_, i) => Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.85), borderRadius: BorderRadius.circular(AppStitchTheme.radiusCard)),
            child: Row(
              children: [
                Container(width: 46, height: 46, decoration: BoxDecoration(color: Brand.now.track, borderRadius: BorderRadius.circular(14))),
                const SizedBox(width: 14),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [bar(i.isEven ? 0.6 : 0.45, 14), const SizedBox(height: 10), bar(0.88, 11)])),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Fades and lifts its child in once, a little later for each [order].
class Reveal extends StatefulWidget {
  const Reveal({super.key, required this.child, this.order = 0});
  final Widget child;
  final int order;

  @override
  State<Reveal> createState() => _RevealState();
}

class _RevealState extends State<Reveal> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: Duration(milliseconds: 420 + 70 * widget.order));
  late final Animation<double> _a = CurvedAnimation(parent: _c, curve: Interval(70 * widget.order / (420 + 70 * widget.order), 1, curve: Curves.easeOutCubic));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_c.isCompleted) return;
    _still(context) ? _c.value = 1 : _c.forward();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: _a,
        child: AnimatedBuilder(animation: _a, builder: (_, child) => Transform.translate(offset: Offset(0, 18 * (1 - _a.value)), child: child), child: widget.child),
      );
}
