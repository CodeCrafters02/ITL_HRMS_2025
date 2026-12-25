import 'package:flutter/material.dart';

import '../constants/app_pages.dart';
import '../services/employee_service.dart';
import '../services/quick_links.dart';
import '../theme/app_stitch_theme.dart';
import '../utils/safe_state.dart';
import 'sheet_shell.dart';

/// Title of the quick links with the button to change them.
class QuickLinksTitle extends StatelessWidget {
  const QuickLinksTitle({super.key, required this.usual});
  final List<String> usual;

  @override
  Widget build(BuildContext context) => Row(
        children: [
          Expanded(child: Semantics(header: true, child: Text('Quick links', style: Theme.of(context).textTheme.titleLarge))),
          TextButton.icon(onPressed: () => QuickLinksSheet.show(context, usual), icon: const Icon(Icons.edit_rounded, size: 18), label: const Text('Change')),
        ],
      );
}

/// Pick the pages for quick access and drag them into order.
class QuickLinksSheet extends StatefulWidget {
  const QuickLinksSheet({super.key, required this.usual});
  final List<String> usual;

  static Future<void> show(BuildContext context, List<String> usual) =>
      showModalBottomSheet(context: context, isScrollControlled: true, backgroundColor: Colors.transparent, builder: (_) => QuickLinksSheet(usual: usual));

  @override
  State<QuickLinksSheet> createState() => _QuickLinksSheetState();
}

class _QuickLinksSheetState extends State<QuickLinksSheet> with SafeState {
  late final List<String> _picked = [...QuickLinks.chosen.value ?? widget.usual];
  bool _manager = false;

  @override
  void initState() {
    super.initState();
    EmployeeService.isReportingManager().then((v) => setState(() => _manager = v), onError: (_) {});
  }

  Widget _row(AppPage p, {required Widget end, Key? key}) => Padding(
        key: key,
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(12)),
              child: Icon(p.icon, size: 21, color: AppStitchTheme.primary),
            ),
            const SizedBox(width: 14),
            Expanded(child: Text(p.name, style: Theme.of(context).textTheme.titleSmall)),
            end,
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final full = _picked.length >= QuickLinks.most;
    final rest = AppPage.all.where((p) => !_picked.contains(p.path) && (_manager || !p.forManagers));
    return SheetShell(
      title: 'Your quick links',
      subtitle: 'Choose up to ${QuickLinks.most}. Drag to change the order.',
      action: BusyButton(
        label: 'Save',
        busy: false,
        onPressed: _picked.isEmpty
            ? null
            : () {
                QuickLinks.save(_picked);
                Navigator.pop(context);
              },
      ),
      children: [
        ReorderableListView(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          buildDefaultDragHandles: false,
          onReorderItem: (from, to) => setState(() => _picked.insert(to, _picked.removeAt(from))),
          children: [
            for (final (i, path) in _picked.indexed)
              if (AppPage.at(path) case final p?)
                Material(
                  key: ValueKey(path),
                  color: Colors.white,
                  child: _row(
                    p,
                    end: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(onPressed: () => setState(() => _picked.remove(path)), tooltip: 'Remove ${p.name}', color: AppStitchTheme.danger, icon: const Icon(Icons.remove_circle_rounded)),
                        ReorderableDragStartListener(index: i, child: const SizedBox(width: 44, height: 48, child: Icon(Icons.drag_handle_rounded, color: AppStitchTheme.lightOnSurfaceVariant, semanticLabel: 'Drag to move'))),
                      ],
                    ),
                  ),
                ),
          ],
        ),
        if (_picked.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text('Add at least one page.', style: t.bodyMedium)),
        const SizedBox(height: 14),
        Text(full ? 'Remove one to add another' : 'More pages', style: t.titleSmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
        const SizedBox(height: 6),
        for (final p in rest)
          _row(p, end: IconButton(onPressed: full ? null : () => setState(() => _picked.add(p.path)), tooltip: 'Add ${p.name}', color: AppStitchTheme.primary, icon: const Icon(Icons.add_circle_rounded))),
      ],
    );
  }
}
