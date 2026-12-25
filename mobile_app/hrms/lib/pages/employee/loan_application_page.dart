import 'dart:io';
import 'package:flutter/material.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:file_picker/file_picker.dart';
import '../../models/loan_model.dart';
import '../../services/loan_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class LoanApplicationPage extends StatefulWidget {
  const LoanApplicationPage({super.key});

  @override
  State<LoanApplicationPage> createState() => _LoanApplicationPageState();
}

class _LoanApplicationPageState extends State<LoanApplicationPage>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<LoanCategory> _categories = [];
  List<LoanApplication> _myApplications = [];
  bool _isLoading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    final results = await Future.wait([
      LoanService.getLoanCategories(),
      LoanService.getMyLoanApplications(),
    ]);
    if (mounted) {
      setState(() {
        _isLoading = false;
        _failed = !results.every((r) => r.success);
        if (results[0].success && results[0].data != null) {
          _categories = (results[0].data as List<LoanCategory>)
              .where((c) => c.isActive)
              .toList();
        }
        if (results[1].success && results[1].data != null) {
          _myApplications = results[1].data as List<LoanApplication>;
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

  void _openApplySheet(LoanCategory category) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _LoanApplySheet(
        category: category,
        onSubmitted: () {
          LoanService.getMyLoanApplications().then((resp) {
            if (mounted && resp.success && resp.data != null) {
              setState(() => _myApplications = resp.data!);
            }
          });
          _showSuccess('Loan application sent');
          _tabController.animateTo(1);
        },
              ),
    );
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
title: 'Loans',
subtitle: 'Apply and follow your loans',
showBackButton: true,
actions: [
IconButton(onPressed: _isLoading ? null : _loadData, tooltip: 'Refresh', icon: const Icon(Icons.refresh_rounded)),
],
),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: PillTabs(
                    controller: _tabController,
                    tabs: [
                      const Tab(text: 'Loan types'),
                      const Tab(text: 'My loans'),
                    ],
                ),
              ),
              Expanded(
                child: _isLoading
                    ? const PageSkeleton(padding: EdgeInsets.fromLTRB(16, 12, 16, 16))
                    : _failed
                    ? EmptyState.error(title: 'Could not load your loans', message: 'Check your connection and try again.', onAction: _loadData)
                    : TabBarView(
                        controller: _tabController,
                        children: [
                          _buildCategoriesTab(),
                          _buildApplicationsTab(),
                        ],
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCategoriesTab() {
    if (_categories.isEmpty) {
      return EmptyState(
        icon: Icons.account_balance_rounded,
        title: 'No loans on offer',
        message: 'Loan types show up here when your company adds them.',
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _categories.length,
      itemBuilder: (_, i) => _LoanCategoryCard(
        category: _categories[i],
        onApply: () => _openApplySheet(_categories[i]),
      ),
    );
  }

  Widget _buildApplicationsTab() {
    if (_myApplications.isEmpty) {
      return EmptyState(
        icon: Icons.receipt_long_rounded,
        title: 'No loans yet',
        message: 'Loans you apply for show up here.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _myApplications.length,
        itemBuilder: (_, i) => _LoanApplicationCard(application: _myApplications[i]),
      ),
    );
  }

}

class _LoanCategoryCard extends StatelessWidget {
  final LoanCategory category;
  final VoidCallback onApply;

  const _LoanCategoryCard({required this.category, required this.onApply});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.decimalPattern('en_IN');
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: EdgeInsets.zero,
        child: Container(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppStitchTheme.primary.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(Icons.account_balance_rounded,
                          color: AppStitchTheme.primary, size: 22),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        category.name,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                      ),
                    ),
                  ],
                ),
                if (category.description != null && category.description!.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(
                    category.description!,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppStitchTheme.lightOnSurfaceMuted,
                        ),
                  ),
                ],
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    StatusPill('', label: 'Up to ₹${fmt.format(category.maxLoanLimit)}',
                      color: AppStitchTheme.success,
                    ),
                    StatusPill('', label: 'Repay in ${category.maxRepaymentMonths} months or less',
                      color: AppStitchTheme.primary,
                    ),
                    if (category.minTenureMonths > 0)
                      StatusPill('', label: 'After ${category.minTenureMonths} months in the company',
                        color: AppStitchTheme.warning,
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: onApply,
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Apply'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppStitchTheme.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10)),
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


class _LoanApplicationCard extends StatelessWidget {
  final LoanApplication application;

  const _LoanApplicationCard({required this.application});

  Color get _statusColor {
    switch (application.status) {
      case LoanStatus.approved:
      case LoanStatus.cleared:
        return const Color(0xFF047857);
      case LoanStatus.rejected:
        return const Color(0xFFDC2626);
      case LoanStatus.managerApproved:
        return const Color(0xFF2563EB);
      default:
        return const Color(0xFFB45309);
    }
  }

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.decimalPattern('en_IN');
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: EdgeInsets.zero,
        child: Container(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        application.categoryName,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                      ),
                    ),
                    StatusPill('', label: application.status.displayName, color: _statusColor),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 24,
                  runSpacing: 10,
                  children: [
                    _DetailItem(
                        label: 'Amount',
                        value: '₹${fmt.format(application.requestedAmount)}'),
                    _DetailItem(
                        label: 'Each month',
                        value: '₹${fmt.format(application.emiAmount)}'),
                    _DetailItem(
                        label: 'For',
                        value: '${application.repaymentMonths} months'),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'Applied on ${sayDate(application.createdAt)}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: AppStitchTheme.lightOnSurfaceMuted,
                      ),
                ),
                if (application.adminRemarks != null &&
                    application.adminRemarks!.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.grey.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      'Note from HR: ${application.adminRemarks}',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppStitchTheme.lightOnSurfaceMuted,
                          ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DetailItem extends StatelessWidget {
  final String label;
  final String value;

  const _DetailItem({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: AppStitchTheme.lightOnSurfaceMuted,
                  fontSize: 12,
                )),
        Text(value,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w700,
                )),
      ],
    );
  }
}

class _LoanApplySheet extends StatefulWidget {
  final LoanCategory category;
  final VoidCallback onSubmitted;

  const _LoanApplySheet({
    required this.category,
    required this.onSubmitted,
  });

  @override
  State<_LoanApplySheet> createState() => _LoanApplySheetState();
}

class _LoanApplySheetState extends State<_LoanApplySheet> with SafeState {
  final _formKey = GlobalKey<FormState>();
  final _amountController = TextEditingController();
  final _reasonController = TextEditingController();
  int _repaymentMonths = 12;
  double _emiAmount = 0;
  double _interestRate = 0;
  List<LoanInterestSlab> _slabs = [];
  bool _isCheckingEligibility = false;
  bool _isSubmitting = false;
  Map<String, dynamic>? _eligibilityResult;
  String _checkedAmount = '';
  File? _document;
  String? _failure;

  @override
  void initState() {
    super.initState();
    _repaymentMonths = widget.category.maxRepaymentMonths.clamp(1, widget.category.maxRepaymentMonths);
    _loadSlabs();
    _amountController.addListener(() {
      if (_amountController.text != _checkedAmount) _eligibilityResult = null; // a new amount needs a new check
      _recalculateEmi();
    });
  }

  @override
  void dispose() {
    _amountController.dispose();
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadSlabs() async {
    final resp = await LoanService.getInterestSlabs(widget.category.id);
    if (mounted && resp.success && resp.data != null) {
      setState(() => _slabs = resp.data!);
      _recalculateEmi();
    }
  }

  /// The same sum the server uses, so the amount shown is the amount deducted.
  void _recalculateEmi() {
    final amount = double.tryParse(_amountController.text) ?? 0;
    final slab = _slabs.where((x) => amount >= x.minAmount && amount <= x.maxAmount).firstOrNull ??
        (_slabs.isEmpty ? null : _slabs.reduce((a, b) => b.maxAmount > a.maxAmount ? b : a));
    setState(() {
      _interestRate = slab?.interestRate ?? 0;
      _emiAmount = amount <= 0 ? 0 : loanEmi(amount, _interestRate, _repaymentMonths);
    });
  }

  Future<void> _checkEligibility() async {
    if (!_formKey.currentState!.validate()) return;
    final typed = _amountController.text;
    setState(() {
      _isCheckingEligibility = true;
      _failure = null;
    });
    final resp = await LoanService.checkEligibility(categoryId: widget.category.id, amount: double.parse(typed));
    setState(() {
      _isCheckingEligibility = false;
      if (typed != _amountController.text) return;
      _checkedAmount = typed;
      _eligibilityResult = resp.data;
      if (resp.data == null) _failure = 'Could not check this. Try again.';
    });
  }

  Future<void> _pickDocument() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png'],
    );
    if (result != null && result.files.single.path != null) {
      setState(() => _document = File(result.files.single.path!));
    }
  }
  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isSubmitting = true;
      _failure = null;
    });
    final resp = await LoanService.applyForLoan(
      categoryId: widget.category.id,
      requestedAmount: double.parse(_amountController.text),
      repaymentMonths: _repaymentMonths,
      interestRate: _interestRate,
      emiAmount: _emiAmount,
      reason: _reasonController.text.trim(),
      supportingDocument: _document,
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
    final t = Theme.of(context).textTheme;
    final fmt = NumberFormat.decimalPattern('en_IN');
    final eligible = _eligibilityResult?['eligible'] == true;
    final maxMonths = widget.category.maxRepaymentMonths < 1 ? 1 : widget.category.maxRepaymentMonths;
    return Form(
      key: _formKey,
      child: SheetShell(
        title: widget.category.name,
        subtitle: eligible ? 'You can apply for this loan' : 'First we check if you can get this loan',
        error: _failure ?? (_eligibilityResult != null && !eligible ? '${_eligibilityResult!['reason'] ?? 'You cannot get this loan right now.'}' : null),
        action: eligible
            ? BusyButton(label: 'Send application', busy: _isSubmitting, onPressed: _submit)
            : BusyButton(label: 'Check if I can apply', busy: _isCheckingEligibility, onPressed: _checkEligibility),
        children: [
          TextFormField(
            controller: _amountController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'^\d+\.?\d{0,2}'))],
            decoration: InputDecoration(labelText: 'How much do you need?', prefixText: '₹ ', helperText: 'Up to ₹${fmt.format(widget.category.maxLoanLimit)}'),
            validator: (v) {
              final val = double.tryParse(v ?? '');
              if (val == null || val <= 0) return 'Enter an amount';
              if (val > widget.category.maxLoanLimit) return 'The most you can ask for is ₹${fmt.format(widget.category.maxLoanLimit)}';
              return null;
            },
          ),
          const SizedBox(height: 18),
          Text(_repaymentMonths == 1 ? 'Pay back in 1 month' : 'Pay back in $_repaymentMonths months', style: t.titleSmall),
          if (maxMonths > 1)
            Slider(
              value: _repaymentMonths.toDouble().clamp(1, maxMonths.toDouble()),
              min: 1,
              max: maxMonths.toDouble(),
              divisions: maxMonths - 1,
              label: '$_repaymentMonths months',
              onChanged: (v) {
                setState(() => _repaymentMonths = v.round());
                _recalculateEmi();
              },
            ),
          if (_emiAmount > 0)
            Container(
              margin: const EdgeInsets.only(top: 6),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(16)),
              child: Wrap(
                spacing: 24,
                runSpacing: 10,
                children: [
                  _DetailItem(label: 'Each month', value: '₹${fmt.format(double.parse(_emiAmount.toStringAsFixed(2)))}'),
                  _DetailItem(label: 'Interest a year', value: '${_interestRate.toStringAsFixed(1)}%'),
                  _DetailItem(label: 'You pay in total', value: '₹${fmt.format((_emiAmount * _repaymentMonths).round())}'),
                ],
              ),
            ),
          const SizedBox(height: 18),
          TextFormField(controller: _reasonController, minLines: 2, maxLines: 4, decoration: const InputDecoration(labelText: 'What is it for? (optional)', alignLabelWithHint: true)),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _pickDocument,
            icon: const Icon(Icons.attach_file_rounded, size: 20),
            label: Text(_document == null ? 'Add a document (optional)' : _document!.path.split(RegExp(r'[\\/]')).last, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
        ],
      ),
    );
  }
}

/// Flat interest for the whole period, split into equal months.
double loanEmi(double amount, double yearlyRate, int months) => months < 1 ? 0 : (amount + amount * yearlyRate * months / 1200) / months;
