import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';
import '../theme/brand.dart';
import 'app_header.dart';
import 'session_dialogs.dart';

/// Round header button.
class GlassIconButton extends StatelessWidget {
  const GlassIconButton({super.key, required this.icon, required this.onTap, required this.tooltip, this.color, this.badge});
  final IconData icon;
  final VoidCallback? onTap;
  final String tooltip;
  final Color? color;
  final int? badge;

  @override
  Widget build(BuildContext context) => RoundIconButton(icon: icon, onTap: onTap, tooltip: tooltip, color: color, badge: badge ?? 0);
}

/// [AppHeader] with its own margins, for the workspaces that have a bottom bar.
class GlassHeader extends StatelessWidget {
  const GlassHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.actions = const [],
    this.showBack = true,
    this.showHome = true,
    this.onBack,
    this.bottom,
  });

  final String title;
  final String? subtitle;
  final IconData? icon;
  final List<Widget> actions;
  final bool showBack, showHome;
  final VoidCallback? onBack;

  /// Optional strip under the header (e.g. a progress line).
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final back = showBack && (Navigator.of(context).canPop() || onBack != null);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 6),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppHeader(
            title: title,
            subtitle: subtitle,
            showBackButton: back,
            onBack: onBack,
            leading: !back && showHome ? GlassIconButton(icon: Icons.grid_view_rounded, tooltip: 'All workspaces', onTap: () => goHome(context)) : null,
            actions: actions,
          ),
          if (bottom != null) Padding(padding: const EdgeInsets.only(top: 8), child: bottom!),
        ],
      ),
    );
  }
}

class GlassNavItem {
  const GlassNavItem(this.icon, this.label, {this.activeIcon, this.badge = 0});
  final IconData icon;
  final IconData? activeIcon;
  final String label;
  final int badge;
}

/// The bottom bar of every workspace.
class GlassBottomNav extends StatelessWidget {
  const GlassBottomNav({super.key, required this.items, required this.currentIndex, required this.onTap});
  final List<GlassNavItem> items;
  final int currentIndex;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
        boxShadow: [BoxShadow(color: Brand.now.shadow.withValues(alpha: 0.12), blurRadius: 24, offset: const Offset(0, -4))],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 6),
          child: MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.25,
            child: Row(
              children: List.generate(items.length, (i) {
                final item = items[i];
                final on = i == currentIndex;
                return Expanded(
                  child: Semantics(
                    selected: on,
                    button: true,
                    child: InkResponse(
                      onTap: () => onTap(i),
                      radius: 44,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          AnimatedContainer(
                            duration: Duration(milliseconds: still ? 0 : 240),
                            curve: Curves.easeOutCubic,
                            width: on ? 60 : 44,
                            height: 32,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: on ? AppStitchTheme.primary : AppStitchTheme.primary.withValues(alpha: 0), borderRadius: BorderRadius.circular(16)),
                            child: Badge(
                              isLabelVisible: item.badge > 0,
                              label: Text('${item.badge}'),
                              child: Icon(on ? (item.activeIcon ?? item.icon) : item.icon, size: 22, color: on ? Colors.white : AppStitchTheme.lightOnSurfaceVariant),
                            ),
                          ),
                          const SizedBox(height: 4),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              item.label,
                              maxLines: 1,
                              style: TextStyle(fontSize: 12.5, fontWeight: on ? FontWeight.w800 : FontWeight.w600, color: on ? AppStitchTheme.primary : AppStitchTheme.lightOnSurfaceVariant),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }
}
