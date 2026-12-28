import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../services/app_update.dart';
import '../services/net.dart';
import '../theme/app_stitch_theme.dart';
import '../utils/text.dart';
import 'offline_view.dart';
import 'stitch_background.dart';

/// Sits above every page. When the connection goes, the offline page opens over the current one, which stays as it was underneath.
/// After "Go to current page" a small line at the top remains. It also tells about a new version of the app.
class OfflineFrame extends StatefulWidget {
  const OfflineFrame({super.key, required this.child});
  final Widget child;

  /// True while the offline page is open over the app.
  static final covered = ValueNotifier(false);

  @override
  State<OfflineFrame> createState() => _OfflineFrameState();
}

class _OfflineFrameState extends State<OfflineFrame> {
  /// The card becomes one small line after a moment, so the page has its space back.
  bool _small = false, _gone = false;
  Timer? _shrink, _leave;

  @override
  void initState() {
    super.initState();
    Net.link.addListener(_changed);
    OfflineFrame.covered.addListener(_uncovered);
    OfflineView.opened.addListener(_close);
  }

  @override
  void dispose() {
    _shrink?.cancel();
    _leave?.cancel();
    Net.link.removeListener(_changed);
    OfflineFrame.covered.removeListener(_uncovered);
    OfflineFrame.covered.value = false;
    OfflineView.opened.removeListener(_close);
    super.dispose();
  }

  /// Somebody who is typing keeps the page and only sees the card.
  bool get _typing => FocusManager.instance.primaryFocus?.context?.findAncestorWidgetOfExactType<EditableText>() != null;

  void _changed() {
    final gone = Net.link.value != Link.online;
    if (gone == _gone) return;
    _gone = gone;
    _leave?.cancel();
    if (gone && !_typing) {
      OfflineFrame.covered.value = true;
    } else if (!gone && OfflineFrame.covered.value) {
      // Long enough to see the line join.
      _leave = Timer(const Duration(milliseconds: 1500), () => OfflineFrame.covered.value = false);
    }
    _open();
  }

  void _uncovered() {
    if (OfflineFrame.covered.value) return;
    if (_gone) return _close();
    // The offline page has said it already.
    if (Net.returned.value == Back.done) Net.forget();
  }

  void _open() {
    _shrink?.cancel();
    setState(() => _small = false);
    if (Net.link.value != Link.online) _shrink = Timer(const Duration(seconds: 6), _close);
  }

  /// A page that says it itself needs only the small line.
  void _close() {
    _shrink?.cancel();
    setState(() => _small = true);
  }

  static String _when(DateTime at) {
    final now = DateTime.now();
    final today = at.year == now.year && at.month == now.month && at.day == now.day;
    return today ? DateFormat('h:mm a').format(at).toLowerCase().replaceAll(RegExp(r'\s'), '\u00A0') : sayDate(at);
  }

  Widget? _bar() {
    final at = Net.savedAt.value, busy = Net.checking.value;
    if (Net.link.value != Link.online) {
      final title = Net.link.value == Link.offline ? 'You are offline' : 'Cannot reach the server';
      if (_small) return _Pill(text: at == null ? title : '$title. Saved ${_when(at)}', onTap: _open);
      return _Bar(
        icon: Icons.wifi_off_rounded,
        title: title,
        line: at == null ? 'Pages you opened before still work.' : 'Showing pages saved ${_when(at)}.',
        color: AppStitchTheme.warning,
        action: busy ? 'Checking' : 'Try again',
        onTap: busy ? null : Net.check,
      );
    }
    return switch (Net.returned.value) {
      Back.done => const _Bar(icon: Icons.wifi_rounded, title: 'You are back online', color: AppStitchTheme.success),
      Back.waiting => const _Bar(
        icon: Icons.wifi_rounded,
        title: 'You are back online',
        line: 'Reload for the latest. Text typed here will be cleared.',
        color: AppStitchTheme.success,
        action: 'Reload',
        onTap: Net.reload,
      ),
      Back.old => const _Bar(
        icon: Icons.history_rounded,
        title: 'This page may be out of date',
        line: 'Reload for the latest. Text typed here will be cleared.',
        color: AppStitchTheme.warning,
        action: 'Reload',
        onTap: Net.reload,
      ),
      Back.no => AppUpdate.step.value == UpdateStep.none ? null : _updateBar(AppUpdate.step.value),
    };
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([Net.link, Net.savedAt, Net.returned, Net.checking, AppUpdate.step, OfflineFrame.covered]),
    builder: (context, _) {
      final covered = OfflineFrame.covered.value, bar = covered ? null : _bar();
      final app = Column(
        children: [
          // The same colour as the top of the sky behind the pages.
          ColoredBox(
            color: StitchBackground.top,
            child: AnimatedSize(
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 260),
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: bar ?? const SizedBox(width: double.infinity),
            ),
          ),
          Expanded(
            child: MediaQuery.removePadding(context: context, removeTop: bar != null, child: widget.child),
          ),
        ],
      );
      return Stack(
        fit: StackFit.expand,
        children: [
          ExcludeFocus(
            excluding: covered,
            child: ExcludeSemantics(excluding: covered, child: app),
          ),
          AnimatedSwitcher(
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 340),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            transitionBuilder: (child, a) => FadeTransition(
              opacity: a,
              child: SlideTransition(
                position: Tween(begin: const Offset(0, 0.05), end: Offset.zero).animate(a),
                child: child,
              ),
            ),
            child: covered
                ? Material(
                    child: StitchBackground(
                      living: true,
                      child: SafeArea(child: OfflineView(onPage: () => OfflineFrame.covered.value = false)),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ],
      );
    },
  );
}

Widget _updateBar(UpdateStep step) => _Bar(
  icon: Icons.system_update_rounded,
  title: switch (step) {
    UpdateStep.downloading => 'Downloading the update',
    UpdateStep.ready => 'The update is ready',
    _ => 'A new version is available',
  },
  line: switch (step) {
    UpdateStep.downloading => 'You can keep using the app.',
    UpdateStep.ready => 'Restart the app to finish.',
    _ => 'Update to get the latest changes.',
  },
  color: AppStitchTheme.primary,
  action: switch (step) {
    UpdateStep.downloading => null,
    UpdateStep.ready => 'Restart',
    _ => 'Update',
  },
  onTap: step == UpdateStep.ready ? AppUpdate.restart : AppUpdate.update,
  onLater: step == UpdateStep.offered ? AppUpdate.later : null,
);

class _Pill extends StatelessWidget {
  const _Pill({required this.text, required this.onTap});
  final String text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => SafeArea(
    bottom: false,
    child: Center(
      heightFactor: 1,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppStitchTheme.radiusPill),
          child: Container(
            constraints: const BoxConstraints(minHeight: 44),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
            alignment: Alignment.center,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppStitchTheme.radiusPill), boxShadow: AppStitchTheme.cardShadow),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.wifi_off_rounded, size: 16, color: AppStitchTheme.warning),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      text,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurface, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _Bar extends StatelessWidget {
  const _Bar({required this.icon, required this.title, required this.color, this.line, this.action, this.onTap, this.onLater});
  final IconData icon;
  final String title;
  final String? line, action;
  final Color color;
  final VoidCallback? onTap;
  final VoidCallback? onLater;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final button = action == null
        ? null
        : TextButton(
            onPressed: onTap,
            style: TextButton.styleFrom(foregroundColor: AppStitchTheme.primary, minimumSize: const Size(48, 44), padding: const EdgeInsets.symmetric(horizontal: 10)),
            child: Text(action!),
          );
    // Large text needs the whole width, so the button goes under it.
    final under = MediaQuery.textScalerOf(context).scale(10) > 12;
    return SafeArea(
      bottom: false,
      child: Center(
        heightFactor: 1,
        child: Container(
          constraints: const BoxConstraints(maxWidth: 600),
          margin: const EdgeInsets.fromLTRB(12, 6, 12, 10),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppStitchTheme.radiusCard), boxShadow: AppStitchTheme.cardShadow),
          child: Material(
            type: MaterialType.transparency,
            child: Padding(
              padding: EdgeInsets.fromLTRB(12, 10, onLater == null ? 10 : 2, 10),
              child: Row(
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(14)),
                    child: Icon(icon, size: 22, color: color),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Semantics(
                      liveRegion: true,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: t.titleSmall?.copyWith(color: AppStitchTheme.lightOnSurface, fontWeight: FontWeight.w800),
                          ),
                          if (line != null)
                            Text(
                              line!,
                              style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600),
                            ),
                          if (button != null && under) Transform.translate(offset: const Offset(-10, 0), child: button),
                        ],
                      ),
                    ),
                  ),
                  if (button != null && !under) button,
                  // The bar is above the pages, where a tooltip has nowhere to open.
                  if (onLater != null)
                    IconButton(
                      onPressed: onLater,
                      constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
                      icon: const Icon(Icons.close_rounded, size: 20, color: AppStitchTheme.lightOnSurfaceVariant, semanticLabel: 'Remind me later'),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
