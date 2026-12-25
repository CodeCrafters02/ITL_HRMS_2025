import 'dart:io';
import 'package:flutter/material.dart';
import '../../widgets/done_tick.dart';
import '../../widgets/page_states.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/file_actions.dart';
import '../../utils/safe_state.dart';
import '../../utils/text.dart';
import '../../widgets/app_header.dart';
import 'package:image_picker/image_picker.dart';
import '../../models/asset_request_model.dart';
import '../../services/asset_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import '../../widgets/optimized_image.dart';

// Filter chip configuration
class FilterOption {
  final String label;
  final dynamic value;
  final bool isActive;
  FilterOption({required this.label, this.value, required this.isActive});
}

class AssetRequestsPage extends StatefulWidget {
  const AssetRequestsPage({super.key});

  @override
  State<AssetRequestsPage> createState() => _AssetRequestsPageState();
}

class _AssetRequestsPageState extends State<AssetRequestsPage>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  int _selectedTab = 0;

  // My Requests tab
  List<AssetRequest> _requests = [];
  bool _isLoadingRequests = true;
  bool _failed = false;
  AssetRequestType? _filterType;
  AssetRequestStatus? _filterStatus;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(() {
      setState(() {
        _selectedTab = _tabController.index;
      });
      if (_tabController.index == 0 && _requests.isEmpty) {
        _fetchRequests();
      }
    });
    _fetchRequests();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _fetchRequests() async {
    setState(() => _isLoadingRequests = true);

    try {
      final response = await AssetService.getMyAssetRequests(
        pageSize: 100,
      );

      if (mounted) {
        setState(() {
          _isLoadingRequests = false;
          if (response.success && response.data != null) {
            _requests = response.data!;
            _failed = false;
          } else {
            _failed = _requests.isEmpty;
            if (!_failed) _showError('Could not refresh. Check your connection.');
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoadingRequests = false;
          _failed = _requests.isEmpty;
        });
      }
    }
  }

  List<AssetRequest> get _filteredRequests {
    return _requests.where((request) {
      // Apply type filter
      if (_filterType != null && request.requestType != _filterType) {
        return false;
      }
      // Apply status filter
      if (_filterStatus != null && request.status != _filterStatus) {
        return false;
      }
      return true;
    }).toList();
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: const Color(0xFFDC2626),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _showSuccess(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: const Color(0xFF047857),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  // Filter chip selection handlers
  void _onTypeFilterChanged(AssetRequestType? type) {
    setState(() {
      _filterType = _filterType == type ? null : type;
    });
  }

  void _onStatusFilterChanged(AssetRequestStatus? status) {
    setState(() {
      _filterStatus = _filterStatus == status ? null : status;
    });
  }

  void _clearFilters() {
    setState(() {
      _filterType = null;
      _filterStatus = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: StitchBackground(
        child: SafeArea(
          child: Column(
            children: [
              // Enhanced Header
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
                child: AppHeader(
title: 'Assets and supplies',
subtitle: 'Laptops, stationery and more',
showBackButton: true,
actions: [if (_selectedTab == 0) IconButton(onPressed: _isLoadingRequests ? null : _fetchRequests, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded))],
),
              ),

              // Tab Bar - Now 2 tabs
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: PillTabs(controller: _tabController, tabs: const [Tab(text: 'My requests'), Tab(text: 'New request')]),
              ),
              const SizedBox(height: 12),

              // Tab Content
              Expanded(
                child: TabBarView(
                  controller: _tabController,
                  children: [
                    _buildMyRequestsTab(),
                    _buildNewRequestTab(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      floatingActionButton: _selectedTab == 0
          ? FloatingActionButton.extended(
              onPressed: () => _tabController.animateTo(1),
              backgroundColor: AppStitchTheme.primary,
              icon: const Icon(Icons.add),
              label: const Text('New request'),
            )
          : null,
    );
  }

  Widget _buildMyRequestsTab() {
    if (_isLoadingRequests) return const PageSkeleton(padding: EdgeInsets.fromLTRB(16, 4, 16, 16));
    if (_failed) return EmptyState.error(title: 'Could not load your requests', message: 'Check your connection and try again.', onAction: _fetchRequests);
    if (_requests.isEmpty) {
      return EmptyState(icon: Icons.devices_rounded, title: 'No requests yet', message: 'Need a laptop, a chair or stationery? Ask for it here.', actionLabel: 'Ask for something', onAction: () => _tabController.animateTo(1));
    }
    final shown = _filteredRequests;
    Widget chip(String label, bool on, VoidCallback tap) => Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(label), selected: on, showCheckmark: false, onSelected: (_) => tap()));
    return RefreshIndicator(
      onRefresh: _fetchRequests,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            clipBehavior: Clip.none,
            child: Row(
              children: [
                chip('All', _filterStatus == null && _filterType == null, _clearFilters),
                for (final st in AssetRequestStatus.values)
                  if (_requests.any((r) => r.status == st)) chip(st.displayName, _filterStatus == st, () => _onStatusFilterChanged(st)),
                chip('Equipment', _filterType == AssetRequestType.core, () => _onTypeFilterChanged(AssetRequestType.core)),
                chip('Supplies', _filterType == AssetRequestType.supply, () => _onTypeFilterChanged(AssetRequestType.supply)),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (shown.isEmpty)
            EmptyState(icon: Icons.filter_alt_off_rounded, title: 'Nothing matches', message: 'No request fits these filters.', actionLabel: 'Show all', onAction: _clearFilters)
          else
            for (final r in shown) _RequestCard(request: r, onTap: () => _showRequestDetail(r)),
        ],
      ),
    );
  }
  void _showRequestDetail(AssetRequest r) {
    final waiting = r.status == AssetRequestStatus.pending;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) {
        final t = Theme.of(ctx).textTheme;
        Widget row(String label, String value) => Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [Text(label, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)), Text(value, style: t.bodyLarge?.copyWith(fontWeight: FontWeight.w700))],
              ),
            );
        return SheetShell(
          title: _titleOf(r),
          subtitle: 'Request ${r.requestNumber}',
          action: waiting
              ? OutlinedButton(
                  onPressed: () {
                    Navigator.pop(ctx);
                    _cancelRequest(r);
                  },
                  style: OutlinedButton.styleFrom(foregroundColor: AppStitchTheme.danger),
                  child: const Text('Cancel request'),
                )
              : null,
          children: [
            Align(alignment: Alignment.centerLeft, child: StatusPill('', label: r.status.displayName, color: r.status.color)),
            const SizedBox(height: 16),
            row('Asked on', sayDate(r.createdAt)),
            if (r.requestType == AssetRequestType.supply) row('How many', '${r.requestedQuantity}'),
            if ((r.requestedItemName ?? '').isNotEmpty && (r.remarks ?? '').isNotEmpty) row('Note', r.remarks!),
            if ((r.image ?? '').isNotEmpty) OutlinedButton.icon(onPressed: () => openFile(ctx, r.image!, _titleOf(r)), icon: const Icon(Icons.image_rounded), label: const Text('See the picture')),
          ],
        );
      },
    );
  }

  Future<void> _cancelRequest(AssetRequest request) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel this request?'),
        content: Text(
            '${_titleOf(request)} will not be ordered.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep it'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFDC2626),
              foregroundColor: Colors.white,
            ),
            child: const Text('Cancel request'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final response = await AssetService.cancelRequest(request.id);
      if (response.success) {
        _showSuccess('Request cancelled');
        _fetchRequests();
      } else {
        _showError(response.message ?? 'Failed to cancel');
      }
    }
  }

  Widget _buildNewRequestTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: _NewRequestForm(
        onSuccess: () {
          if (mounted) showDone(this.context, 'Request sent');
          _tabController.animateTo(0);
          _fetchRequests();
        },
      ),
    );
  }

}

String _titleOf(AssetRequest r) => (r.requestedItemName ?? '').isNotEmpty ? r.requestedItemName! : ((r.remarks ?? '').isNotEmpty ? r.remarks! : (r.requestType == AssetRequestType.core ? 'Equipment' : 'Supplies'));

class _RequestCard extends StatelessWidget {
  const _RequestCard({required this.request, required this.onTap});
  final AssetRequest request;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final core = request.requestType == AssetRequestType.core;
    final qty = !core && request.requestedQuantity > 1 ? '${request.requestedQuantity} items, ' : '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        onTap: onTap,
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            IconTile(core ? Icons.devices_rounded : Icons.inventory_2_rounded, color: core ? AppStitchTheme.primary : AppStitchTheme.success),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(_titleOf(request), maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleSmall?.copyWith(fontSize: 16)),
                  Text('${qty}asked on ${sayDate(request.createdAt)}'.replaceFirstMapped(RegExp('^a'), (_) => 'A'), style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                  if (isTight(context)) Padding(padding: const EdgeInsets.only(top: 6), child: StatusPill('', label: request.status.displayName, color: request.status.color)),
                ],
              ),
            ),
            if (!isTight(context)) ...[const SizedBox(width: 8), StatusPill('', label: request.status.displayName, color: request.status.color)],
          ],
        ),
      ),
    );
  }
}

class _NewRequestForm extends StatefulWidget {
  final VoidCallback onSuccess;

  const _NewRequestForm({required this.onSuccess});

  @override
  State<_NewRequestForm> createState() => _NewRequestFormState();
}

class _NewRequestFormState extends State<_NewRequestForm> with SafeState {
  AssetRequestType _requestType = AssetRequestType.core;
  final _remarksController = TextEditingController();
  File? _selectedImage;
  bool _isSubmitting = false;

  // Supply items
  List<SupplyItem> _supplyItems = [];
  Map<int, int> _cart = {}; // itemId -> quantity
  bool _isLoadingSupplyItems = false;

  @override
  void initState() {
    super.initState();
    if (_requestType == AssetRequestType.supply) {
      _fetchSupplyItems();
    }
  }

  @override
  void dispose() {
    _remarksController.dispose();
    super.dispose();
  }

  Future<void> _fetchSupplyItems() async {
    setState(() => _isLoadingSupplyItems = true);

    try {
      final response = await AssetService.getSupplyItems();
      if (mounted) {
        setState(() {
          _isLoadingSupplyItems = false;
          if (response.success && response.data != null) {
            _supplyItems = response.data!;
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoadingSupplyItems = false);
      }
    }
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1024,
      maxHeight: 1024,
      imageQuality: 85,
    );

    if (picked != null) {
      setState(() {
        _selectedImage = File(picked.path);
      });
    }
  }

  Future<void> _submit() async {
    if (_requestType == AssetRequestType.core) {
      if (_remarksController.text.trim().isEmpty) {
        _showError('Say what you need first');
        return;
      }

      setState(() => _isSubmitting = true);

      final response = await AssetService.createCoreAssetRequest(
        remarks: _remarksController.text.trim(),
        image: _selectedImage,
      );

      if (mounted) {
        setState(() => _isSubmitting = false);
        if (response.success) {
          widget.onSuccess();
        } else {
          _showError(response.message ?? 'Could not send this. Try again.');
        }
      }
    } else {
      // Supply request
      if (_cart.isEmpty) {
        _showError('Choose at least one item first');
        return;
      }

      setState(() => _isSubmitting = true);

      final items = _cart.entries.map((entry) {
        return {
          'supply_item_id': entry.key,
          'quantity': entry.value,
        };
      }).toList();

      final response = await AssetService.createSupplyRequest(
        items: items,
        remarks: _remarksController.text.trim().isNotEmpty
            ? _remarksController.text.trim()
            : null,
      );

      if (mounted) {
        setState(() => _isSubmitting = false);
        if (response.success) {
          widget.onSuccess();
        } else {
          _showError(response.message ?? 'Could not send this. Try again.');
        }
      }
    }
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: const Color(0xFFDC2626),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _addToCart(SupplyItem item) {
    final currentQty = _cart[item.id] ?? 0;
    if (currentQty < item.maxPerOrder && currentQty < item.availableQuantity) {
      setState(() {
        _cart[item.id] = currentQty + 1;
      });
    }
  }

  void _removeFromCart(SupplyItem item) {
    final currentQty = _cart[item.id] ?? 0;
    if (currentQty > 0) {
      setState(() {
        if (currentQty == 1) {
          _cart.remove(item.id);
        } else {
          _cart[item.id] = currentQty - 1;
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final core = _requestType == AssetRequestType.core;
    final count = _cart.values.fold<int>(0, (a, b) => a + b);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SegmentedButton<AssetRequestType>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: AssetRequestType.core, label: Text('Equipment'), icon: Icon(Icons.devices_rounded)),
            ButtonSegment(value: AssetRequestType.supply, label: Text('Supplies'), icon: Icon(Icons.inventory_2_rounded)),
          ],
          selected: {_requestType},
          onSelectionChanged: (v) {
            setState(() => _requestType = v.first);
            if (_requestType == AssetRequestType.supply) _fetchSupplyItems();
          },
        ),
        const SizedBox(height: 14),
        if (core)
          GlassCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(controller: _remarksController, minLines: 3, maxLines: 6, decoration: const InputDecoration(labelText: 'What do you need, and why?', hintText: 'A second monitor for design work', alignLabelWithHint: true)),
                const SizedBox(height: 14),
                if (_selectedImage != null) ...[
                  ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.file(_selectedImage!, height: 170, fit: BoxFit.cover)),
                  TextButton(onPressed: () => setState(() => _selectedImage = null), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Remove picture')),
                ] else
                  OutlinedButton.icon(onPressed: _pickImage, icon: const Icon(Icons.add_photo_alternate_rounded), label: const Text('Add a picture (optional)')),
              ],
            ),
          )
        else if (_isLoadingSupplyItems && _supplyItems.isEmpty)
          const SizedBox(height: 300, child: PageSkeleton(cards: 3))
        else if (_supplyItems.isEmpty)
          EmptyState(icon: Icons.inventory_2_rounded, title: 'No supplies to show', message: 'Supplies appear here when your company adds them.', actionLabel: 'Look again', onAction: _fetchSupplyItems)
        else ...[
          for (final item in _supplyItems) _SupplyItemCard(item: item, quantity: _cart[item.id] ?? 0, onAdd: () => _addToCart(item), onRemove: () => _removeFromCart(item)),
          const SizedBox(height: 4),
          TextField(controller: _remarksController, minLines: 1, maxLines: 4, decoration: const InputDecoration(labelText: 'Note (optional)')),
        ],
        if (core || _supplyItems.isNotEmpty) ...[
          const SizedBox(height: 16),
          BusyButton(label: core || count == 0 ? 'Send request' : 'Request $count ${count == 1 ? 'item' : 'items'}', busy: _isSubmitting, onPressed: _submit),
          if (!core && count > 0) TextButton(onPressed: () => setState(_cart.clear), child: Text('Clear', style: t.labelLarge)),
        ],
      ],
    );
  }
}

class _SupplyItemCard extends StatelessWidget {
  const _SupplyItemCard({required this.item, required this.quantity, required this.onAdd, required this.onRemove});
  final SupplyItem item;
  final int quantity;
  final VoidCallback onAdd;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final left = item.availableQuantity;
    final canAdd = quantity < item.maxPerOrder && quantity < left;
    final fallback = IconTile(Icons.inventory_2_rounded, color: AppStitchTheme.success, size: 50);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(12, 10, 6, 10),
        child: Row(
          children: [
            if (item.image == null)
              fallback
            else
              ClipRRect(borderRadius: BorderRadius.circular(14), child: OptimizedImage(imageUrl: item.image!, width: 50, height: 50, fit: BoxFit.cover, memCacheWidth: 150, memCacheHeight: 150, errorWidget: fallback)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.itemName, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleSmall),
                  Text(left <= 0 ? 'Out of stock' : '$left left, up to ${item.maxPerOrder} each time', style: t.bodySmall?.copyWith(color: left <= 0 ? AppStitchTheme.danger : AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
            IconButton(onPressed: quantity > 0 ? onRemove : null, tooltip: 'One less', icon: const Icon(Icons.remove_circle_outline_rounded)),
            SizedBox(width: 24, child: Text('$quantity', textAlign: TextAlign.center, style: t.titleSmall)),
            IconButton(onPressed: canAdd ? onAdd : null, tooltip: 'One more', color: AppStitchTheme.primary, icon: const Icon(Icons.add_circle_rounded)),
          ],
        ),
      ),
    );
  }
}
