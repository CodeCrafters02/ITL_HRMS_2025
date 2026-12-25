import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';
import 'glass_card.dart';

/// The white panel used for every form that slides up: title, close button, content and an error line above the last button.
class SheetShell extends StatelessWidget {
  const SheetShell({super.key, required this.title, required this.children, this.subtitle, this.error, this.action});
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final String? error;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final media = MediaQuery.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: Align(
        alignment: Alignment.bottomCenter,
        heightFactor: 1,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 640, maxHeight: (media.size.height - media.viewInsets.bottom) * 0.92),
          child: Material(
            color: Colors.white,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
            clipBehavior: Clip.antiAlias,
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(child: Container(width: 40, height: 5, margin: const EdgeInsets.only(top: 10), decoration: BoxDecoration(color: const Color(0xFFCBD9EA), borderRadius: BorderRadius.circular(9)))),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 8, 10, 6),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(title, style: t.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                              if (subtitle != null) Text(subtitle!, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                            ],
                          ),
                        ),
                        IconButton(onPressed: () => Navigator.pop(context), tooltip: 'Close', icon: const Icon(Icons.close_rounded)),
                      ],
                    ),
                  ),
                  Flexible(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: children),
                    ),
                  ),
                  if (error != null)
                    Container(
                      margin: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: AppStitchTheme.danger.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(14)),
                      child: Semantics(liveRegion: true, child: Text(error!, style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w700))),
                    ),
                  if (action != null) Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 16), child: action),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A button that shows it is working and cannot be pressed twice.
class BusyButton extends StatelessWidget {
  const BusyButton({super.key, required this.label, required this.busy, required this.onPressed});
  final String label;
  final bool busy;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => ElevatedButton(
        onPressed: busy ? null : onPressed,
        clipBehavior: Clip.antiAlias,
        style: const ButtonStyle(backgroundBuilder: AppStitchTheme.buttonDepth),
        child: busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
      );
}

/// A form field that opens a picker (date, time).
class PickerField extends StatelessWidget {
  const PickerField({super.key, required this.label, required this.value, required this.onTap, this.icon = Icons.calendar_month_rounded});
  final String label;
  final String? value;
  final VoidCallback? onTap;
  final IconData icon;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppStitchTheme.radiusControl),
        child: InputDecorator(
          isEmpty: value == null,
          decoration: InputDecoration(labelText: label, suffixIcon: Icon(icon, size: 20, color: AppStitchTheme.primary)),
          child: Text(value ?? '', maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      );
}

/// Tabs in a white rounded bar.
class PillTabs extends StatelessWidget {
  const PillTabs({super.key, required this.controller, required this.tabs});
  final TabController controller;
  final List<Widget> tabs;

  @override
  Widget build(BuildContext context) => GlassCard(
        padding: const EdgeInsets.all(5),
        borderRadius: 17,
        child: TabBar(
          controller: controller,
          // Long words shrink a little instead of being cut on small phones.
          tabs: [for (final w in tabs) w is Tab && w.text != null && w.icon == null ? Tab(child: FittedBox(fit: BoxFit.scaleDown, child: Text(w.text!))) : w], labelPadding: const EdgeInsets.symmetric(horizontal: 6)),
      );
}
