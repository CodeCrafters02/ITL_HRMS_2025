import 'package:flutter/material.dart';

import '../theme/app_stitch_theme.dart';
import '../utils/text.dart';

/// The colour of a request's status, the same on every page.
Color statusColor(String? status) => switch ((status ?? '').toLowerCase().replaceAll('_', ' ').trim()) {
      'approved' || 'completed' || 'done' || 'disbursed' || 'paid' || 'fulfilled' || 'present' || 'active' => AppStitchTheme.success,
      'rejected' || 'denied' || 'overdue' || 'absent' => AppStitchTheme.danger,
      'pending' || 'submitted' || 'under review' || 'on hold' || 'half day' => AppStitchTheme.warning,
      'in progress' || 'processing' => AppStitchTheme.primary,
      _ => AppStitchTheme.lightOnSurfaceVariant,
    };

/// Whether a card is too narrow for the status beside the text (small phone or large text): it goes under it then.
bool isTight(BuildContext context) => MediaQuery.sizeOf(context).width / MediaQuery.textScalerOf(context).scale(1) < 330;

class StatusPill extends StatelessWidget {
  const StatusPill(this.status, {super.key, this.label, this.color, this.icon});
  final String status;
  final String? label;
  final Color? color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final c = color ?? statusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 15, color: c), const SizedBox(width: 5)],
          Flexible(child: Text(label ?? sentence(status), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: c))),
        ],
      ),
    );
  }
}

/// A rounded square holding an icon, at the start of a list card.
class IconTile extends StatelessWidget {
  const IconTile(this.icon, {super.key, Color? color, this.size = 46}) : _color = color;
  final IconData icon;
  final Color? _color;
  Color get color => _color ?? AppStitchTheme.primary;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: color.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(size * 0.32)),
        child: Icon(icon, color: color, size: size * 0.52),
      );
}
