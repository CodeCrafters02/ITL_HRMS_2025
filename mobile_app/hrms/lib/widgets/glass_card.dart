import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';

/// The white card used across the app. With [onTap] the whole card is a button.
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.borderRadius = AppStitchTheme.radiusCard,
    this.onTap,
    this.color = Colors.white,
    this.semanticLabel,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double borderRadius;
  final VoidCallback? onTap;
  final Color color;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(borderRadius);
    final body = Padding(padding: padding, child: child);
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: r, boxShadow: AppStitchTheme.cardShadow),
      child: Material(
        color: color,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(borderRadius: r, side: const BorderSide(color: Color(0xFFE1EAF5))),
        child: onTap == null ? body : Semantics(button: true, label: semanticLabel, child: InkWell(onTap: onTap, child: body)),
      ),
    );
  }
}
