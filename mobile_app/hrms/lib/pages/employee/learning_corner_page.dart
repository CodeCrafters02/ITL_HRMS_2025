import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/file_actions.dart';
import '../../widgets/optimized_image.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../models/learning_corner_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class LearningCornerPage extends StatefulWidget {
  const LearningCornerPage({super.key});

  @override
  State<LearningCornerPage> createState() => _LearningCornerPageState();
}

class _LearningCornerPageState extends State<LearningCornerPage> with SafeState {
  List<LearningCornerItem> _items = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchLearningCornerItems();
  }

  Future<void> _fetchLearningCornerItems() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final response = await EmployeeService.getLearningCornerItems();
    if (!mounted) return;

    if (response.success && response.data != null) {
      setState(() {
        _items = response.data!;
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load learning resources';
        _isLoading = false;
      });
    }
  }

  Future<void> _playVideo(String url) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      if (await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // Shown below.
    }
    messenger.showSnackBar(const SnackBar(content: Text('Could not open this video')));
  }

  Widget _card(LearningCornerItem item) {
    final t = Theme.of(context).textTheme;
    bool has(String? v) => v != null && v.trim().isNotEmpty;
    return GlassCard(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (has(item.image))
            InkWell(
              onTap: () => openFile(context, item.image!, item.title),
              child: OptimizedImage(
                imageUrl: item.image!,
                height: 160,
                width: double.infinity,
                memCacheWidth: 900,
                memCacheHeight: 420,
                errorWidget: const ColoredBox(color: AppStitchTheme.brandTint, child: Center(child: Icon(Icons.school_rounded, size: 46, color: AppStitchTheme.primary))),
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    if (!has(item.image)) ...[IconTile(has(item.video) ? Icons.play_circle_rounded : Icons.menu_book_rounded), const SizedBox(width: 14)],
                    Expanded(child: Text(item.title, style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
                  ],
                ),
                if (has(item.description)) ...[
                  const SizedBox(height: 8),
                  Text(item.description!, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, height: 1.45)),
                ],
                if (has(item.document) || has(item.video)) ...[
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      if (has(item.video)) ElevatedButton.icon(onPressed: () => _playVideo(item.video!), icon: const Icon(Icons.play_arrow_rounded), label: const Text('Watch video')),
                      if (has(item.document)) OutlinedButton.icon(onPressed: () => openFile(context, item.document!, item.title), icon: const Icon(Icons.description_rounded, size: 20), label: const Text('Open document')),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: Column(
              children: [
                AppHeader(
title: 'Learning corner',
subtitle: 'Guides and videos from your company',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _fetchLearningCornerItems,
                        tooltip: 'Refresh',
                        icon: const Icon(Icons.refresh_rounded),
                      ),
],
),
                const SizedBox(height: 12),
                Expanded(
                  child: _isLoading
                      ? const PageSkeleton()
                      : _error != null
                          ? EmptyState.error(title: 'Could not load the learning corner', message: 'Check your connection and try again.', onAction: _fetchLearningCornerItems)
                          : _items.isEmpty
                              ? const EmptyState(icon: Icons.school_rounded, title: 'Nothing here yet', message: 'Guides and videos show up here when your company adds them.')
                              : RefreshIndicator(
                                  onRefresh: _fetchLearningCornerItems,
                                  child: ListView.separated(
                                    physics: const AlwaysScrollableScrollPhysics(),
                                    padding: const EdgeInsets.only(bottom: 24),
                                    itemCount: _items.length,
                                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                                    itemBuilder: (_, i) => _card(_items[i]),
                                  ),
                                ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
