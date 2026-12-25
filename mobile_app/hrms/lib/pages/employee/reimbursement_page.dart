import 'dart:io';
import 'package:flutter/material.dart';
import '../../widgets/file_actions.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:image_picker/image_picker.dart';
import '../../models/reimbursement_model.dart';
import '../../services/reimbursement_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class ReimbursementPage extends StatefulWidget {
  const ReimbursementPage({super.key});

  @override
  State<ReimbursementPage> createState() => _ReimbursementPageState();
}

class _ReimbursementPageState extends State<ReimbursementPage>
    with SingleTickerProviderStateMixin {
  List<ReimbursementRequest> _myRequests = [];
  List<ReimbursementCategory> _categories = [];
  bool _isLoading = true;
  bool _failed = false;
  String _filterStatus = 'all';

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    final results = await Future.wait([
      ReimbursementService.getCategories(),
      ReimbursementService.getMyReimbursements(),
    ]);
    if (mounted) {
      setState(() {
        _isLoading = false;
        _failed = !results.every((r) => r.success);
        if (results[0].success && results[0].data != null) {
          _categories = results[0].data as List<ReimbursementCategory>;
        }
        if (results[1].success && results[1].data != null) {
          final all = results[1].data as List<ReimbursementRequest>;
          _myRequests = all;
        }
      });
    }
  }

  void _showSuccess(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: const Color(0xFF047857),
      behavior: SnackBarBehavior.floating,
    ));
  }

  void _openNewRequestSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _ReimbursementForm(
        categories: _categories,
        onSubmitted: () {
          _loadData();
          _showSuccess('Claim sent');
        },
              ),
    );
  }

  List<ReimbursementRequest> get _filteredMyRequests {
    if (_filterStatus == 'all') return _myRequests;
    return _myRequests
        .where((r) => r.status.apiValue == _filterStatus)
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: StitchBackground(
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: AppHeader(
title: 'Expense claims',
subtitle: 'Get back what you spent for work',
showBackButton: true,
actions: [
IconButton(onPressed: _isLoading ? null : _loadData, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded)),
],
),
              ),
              Expanded(
                child: _isLoading
                    ? const PageSkeleton(padding: EdgeInsets.fromLTRB(16, 12, 16, 16))
                    : _failed
                    ? EmptyState.error(title: 'Could not load your claims', message: 'Check your connection and try again.', onAction: _loadData)
                    : _buildMyClaimsTab(),
              ),
            ],
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openNewRequestSheet,
        backgroundColor: AppStitchTheme.primary,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New claim'),
      ),
    );
  }

  Widget _buildMyClaimsTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final entry in {
                  'all': 'All',
                  'pending': 'Pending',
                  'approved': 'Approved',
                  'rejected': 'Rejected',
                }.entries)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      showCheckmark: false,
                      selected: _filterStatus == entry.key,
                      label: Text(entry.value),
                      onSelected: (_) =>
                          setState(() => _filterStatus = entry.key),
                    ),
                  ),
              ],
            ),
          ),
        ),
        Expanded(
          child: _filteredMyRequests.isEmpty
              ? EmptyState(
                  icon: Icons.receipt_long_rounded,
                  title: _filterStatus == 'all' ? 'No claims yet' : 'No $_filterStatus claims',
                  message: 'Spent your own money for work? Claim it back here.',
                )
              : RefreshIndicator(
                  onRefresh: _loadData,
                  child: ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 80),
                    itemCount: _filteredMyRequests.length,
                    itemBuilder: (_, i) => _ReimbursementCard(
                      request: _filteredMyRequests[i],
                    ),
                  ),
                ),
        ),
      ],
    );
  }

}

class _ReimbursementCard extends StatelessWidget {
  final ReimbursementRequest request;

  const _ReimbursementCard({
    required this.request,
  });

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    final bill = request.billAttachment;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text('₹${NumberFormat(request.amount % 1 == 0 ? '#,##,##0' : '#,##,##0.00', 'en_IN').format(request.amount)}', style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w900))),
                const SizedBox(width: 8),
                StatusPill(request.status.displayName),
              ],
            ),
            Text(request.displayCategory, style: t.titleSmall),
            if (request.description.isNotEmpty) ...[const SizedBox(height: 6), Text(request.description, style: t.bodyMedium?.copyWith(height: 1.45))],
            if ((request.rejectionReason ?? '').isNotEmpty) ...[
              const SizedBox(height: 6),
              Text('Why it was rejected: ${request.rejectionReason}', style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w600)),
            ],
            const SizedBox(height: 4),
            Row(
              children: [
                Expanded(child: Text('Sent ${sayDate(request.createdAt)}', style: t.bodySmall?.copyWith(color: muted))),
                if (bill != null && bill.isNotEmpty) TextButton.icon(onPressed: () => openFile(context, bill, 'Receipt'), icon: const Icon(Icons.receipt_long_rounded, size: 19), label: const Text('See receipt')) else const SizedBox(height: 32),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ReimbursementForm extends StatefulWidget {
  final List<ReimbursementCategory> categories;
  final VoidCallback onSubmitted;

  const _ReimbursementForm({
    required this.categories,
    required this.onSubmitted,
  });

  @override
  State<_ReimbursementForm> createState() => _ReimbursementFormState();
}

class _ReimbursementFormState extends State<_ReimbursementForm> with SafeState {
  final _formKey = GlobalKey<FormState>();
  final _amountController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _customCategoryController = TextEditingController();
  ReimbursementCategory? _selectedCategory;
  late bool _useCustomCategory = widget.categories.isEmpty;
  File? _receiptFile;
  String? _failure;
  bool _isSubmitting = false;

  @override
  void dispose() {
    _amountController.dispose();
    _descriptionController.dispose();
    _customCategoryController.dispose();
    super.dispose();
  }

  Future<void> _pickReceipt() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => GlassCard(
        borderRadius: 16,
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt_rounded),
              title: const Text('Take a photo'),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_rounded),
              title: const Text('Choose from gallery'),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source != null) {
      final picked = await ImagePicker().pickImage(source: source, imageQuality: 80);
      if (picked != null) {
        setState(() => _receiptFile = File(picked.path));
      }
    }
  }
  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isSubmitting = true;
      _failure = null;
    });
    final resp = await ReimbursementService.submitReimbursement(
      categoryId: _useCustomCategory ? null : _selectedCategory?.id,
      customCategory: _useCustomCategory ? _customCategoryController.text.trim() : null,
      amount: double.parse(_amountController.text),
      description: _descriptionController.text.trim(),
      billAttachment: _receiptFile,
    );
    if (!mounted) return;
    if (resp.success) {
      Navigator.pop(context);
      widget.onSubmitted();
    } else {
      setState(() {
        _isSubmitting = false;
        _failure = resp.message ?? 'That did not go through. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: _formKey,
      child: SheetShell(
        title: 'New claim',
        subtitle: 'Get back money you spent for work',
        error: _failure,
        action: BusyButton(label: 'Send claim', busy: _isSubmitting, onPressed: _submit),
        children: [
          if (_useCustomCategory)
            TextFormField(
              controller: _customCategoryController,
              decoration: const InputDecoration(labelText: 'What kind of expense?'),
              validator: (v) => (v == null || v.trim().isEmpty) ? 'Name the kind of expense' : null,
            )
          else
            DropdownButtonFormField<ReimbursementCategory>(
              initialValue: _selectedCategory,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Category'),
              items: [for (final c in widget.categories) DropdownMenuItem(value: c, child: Text(c.name, overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() => _selectedCategory = v),
              validator: (v) => v == null ? 'Choose a category' : null,
            ),
          if (widget.categories.isNotEmpty)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: () => setState(() {
                  _useCustomCategory = !_useCustomCategory;
                  _selectedCategory = null;
                  _customCategoryController.clear();
                }),
                child: Text(_useCustomCategory ? 'Choose from the list' : 'Not in the list?'),
              ),
            )
          else
            const SizedBox(height: 14),
          TextFormField(
            controller: _amountController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'^\d+\.?\d{0,2}'))],
            decoration: const InputDecoration(labelText: 'Amount', prefixText: '₹ '),
            validator: (v) => (double.tryParse(v ?? '') ?? 0) <= 0 ? 'Enter an amount' : null,
          ),
          const SizedBox(height: 14),
          TextFormField(
            controller: _descriptionController,
            minLines: 2,
            maxLines: 4,
            decoration: const InputDecoration(labelText: 'What was it for?', alignLabelWithHint: true),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'Say what the money was for' : null,
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _pickReceipt,
            icon: Icon(_receiptFile == null ? Icons.add_a_photo_rounded : Icons.check_circle_rounded, size: 20),
            label: Text(_receiptFile == null ? 'Add a receipt' : 'Receipt added, tap to change'),
          ),
        ],
      ),
    );
  }
}
