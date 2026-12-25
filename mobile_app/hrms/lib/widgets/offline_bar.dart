import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../services/net.dart';
import '../utils/text.dart';

/// Sits above every page and tells when there is no connection. The page moves down, so nothing is covered.
class OfflineFrame extends StatelessWidget {
  const OfflineFrame({super.key, required this.child});
  final Widget child;

  static String _when(DateTime at) {
    final now = DateTime.now();
    final today = at.year == now.year && at.month == now.month && at.day == now.day;
    return today ? DateFormat('h:mm a').format(at).toLowerCase() : sayDate(at);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Listenable.merge([Net.link, Net.savedAt, Net.returned]),
        builder: (context, _) {
          final gone = Net.link.value != Link.online, back = !gone && Net.returned.value, at = Net.savedAt.value;
          final shown = gone || back;
          return Column(
            children: [
              AnimatedSize(
                duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 260),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: !shown
                    ? const SizedBox(width: double.infinity)
                    : _Bar(
                        icon: gone ? Icons.cloud_off_rounded : Icons.cloud_done_rounded,
                        title: back ? 'You are back online' : (Net.link.value == Link.offline ? 'You are offline' : 'Cannot reach the server'),
                        line: back
                            ? null
                            : at == null
                                ? 'Pages you opened before still work.'
                                : 'Pages you opened before still work, as of ${_when(at)}.',
                        ground: back ? const Color(0xFFD1FAE5) : const Color(0xFFFEF3C7),
                        ink: back ? const Color(0xFF065F46) : const Color(0xFF78350F),
                        action: back ? 'Reload' : 'Try again',
                        onTap: back ? Net.reload : Net.check,
                      ),
              ),
              Expanded(child: MediaQuery.removePadding(context: context, removeTop: shown, child: child)),
            ],
          );
        },
      );
}

class _Bar extends StatelessWidget {
  const _Bar({required this.icon, required this.title, required this.line, required this.ground, required this.ink, required this.action, required this.onTap});
  final IconData icon;
  final String title, action;
  final String? line;
  final Color ground, ink;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Material(
      color: ground,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 6, 4),
          child: Row(
            children: [
              Icon(icon, size: 22, color: ink),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  liveRegion: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: t.titleSmall?.copyWith(color: ink, fontWeight: FontWeight.w800)),
                      if (line != null) Text(line!, style: t.bodySmall?.copyWith(color: ink, fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
              ),
              TextButton(onPressed: onTap, style: TextButton.styleFrom(foregroundColor: ink, minimumSize: const Size(48, 44)), child: Text(action)),
            ],
          ),
        ),
      ),
    );
  }
}
