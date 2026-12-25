import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';

/// Round white button used in every header.
class RoundIconButton extends StatelessWidget {
  const RoundIconButton({super.key, required this.icon, required this.onTap, required this.tooltip, this.color, this.badge = 0});

  final IconData icon;
  final VoidCallback? onTap;
  final String tooltip;
  final Color? color;
  final int badge;

  @override
  Widget build(BuildContext context) => Badge(
        isLabelVisible: badge > 0,
        offset: const Offset(2, -2),
        backgroundColor: AppStitchTheme.danger,
        textStyle: const TextStyle(fontFamily: AppStitchTheme.font, fontSize: 12, fontWeight: FontWeight.w800),
        label: Text(badge > 99 ? '99+' : '$badge'),
        child: IconButton(
          onPressed: onTap,
          tooltip: badge > 0 ? '$tooltip, $badge new' : tooltip,
          style: headerButtonStyle(color),
          icon: Icon(icon, size: 21),
        ),
      );
}

ButtonStyle headerButtonStyle([Color? color]) => IconButton.styleFrom(
      backgroundColor: Colors.white,
      disabledBackgroundColor: Colors.white,
      foregroundColor: color ?? AppStitchTheme.lightOnSurface,
      fixedSize: const Size(44, 44),
      minimumSize: const Size(44, 44),
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      side: const BorderSide(color: Color(0xFFDCE7F5)),
      shape: const CircleBorder(),
    );

/// The one header of the app: back, title, a short line under it and the page's actions.
class AppHeader extends StatelessWidget {
  const AppHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.showBackButton = false,
    this.onBack,
    this.actions,
    this.leading,
    this.titleWidget,
    this.padding = const EdgeInsets.symmetric(vertical: 2),
  });

  final String title;
  final String? subtitle;
  final bool showBackButton;
  final VoidCallback? onBack;
  final List<Widget>? actions;
  final Widget? leading;

  /// Takes the place of the title, e.g. a search field.
  final Widget? titleWidget;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: padding,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: IconButtonTheme(
          data: IconButtonThemeData(style: headerButtonStyle()),
          child: Row(
            children: [
              if (showBackButton) ...[
                RoundIconButton(icon: Icons.arrow_back_rounded, tooltip: 'Back', onTap: onBack ?? () => Navigator.maybePop(context)),
                const SizedBox(width: 12),
              ],
              if (leading != null) ...[leading!, const SizedBox(width: 12)],
              Expanded(
                child: titleWidget ??
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Semantics(header: true, child: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.15), style: t.titleLarge?.copyWith(height: 1.15))),
                        if (subtitle != null)
                          Text(subtitle!, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
                      ],
                    ),
              ),
              for (final a in actions ?? const <Widget>[]) ...[const SizedBox(width: 8), a],
            ],
          ),
        ),
      ),
    );
  }
}
