import 'package:flutter/material.dart';
import '../../widgets/done_tick.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/sheet_shell.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import '../../models/wfh_model.dart';
import '../../services/wfh_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class WFHRequestPage extends StatefulWidget {
  const WFHRequestPage({super.key});

  @override
  State<WFHRequestPage> createState() => _WFHRequestPageState();
}

class _WFHRequestPageState extends State<WFHRequestPage>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<WFHRequest> _myRequests = [];
  List<WFHRequest> _pendingApprovals = [];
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
      WFHService.getMyWFHRequests(),
      WFHService.getPendingWFHRequests(),
    ]);
    if (mounted) {
      setState(() {
        _isLoading = false;
        _failed = !results.every((r) => r.success);
        if (results[0].success && results[0].data != null) {
          _myRequests = results[0].data as List<WFHRequest>;
        }
        if (results[1].success && results[1].data != null) {
          _pendingApprovals = results[1].data as List<WFHRequest>;
        }
      });
    }
  }

  void _showError(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: const Color(0xFFDC2626),
      behavior: SnackBarBehavior.floating,
    ));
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
      builder: (context) => _WFHRequestForm(
        onSubmitted: () {
          _loadData();
          if (mounted) showDone(this.context, 'Request sent');
        },
              ),
    );
  }

  Future<void> _approve(WFHRequest request) async {
    final resp = await WFHService.approveWFHRequest(request.id);
    if (resp.success) {
      _showSuccess('Request approved');
      _loadData();
    } else {
      _showError(resp.message ?? 'Failed to approve');
    }
  }

  Future<void> _reject(WFHRequest request) async {
    final reasonController = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reject this request?'),
        content: TextField(
          controller: reasonController,
          decoration: const InputDecoration(
            labelText: 'Reason (your teammate will see it)',
          ),
          maxLines: 3,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFDC2626),
                foregroundColor: Colors.white),
            child: const Text('Reject request'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      final resp = await WFHService.rejectWFHRequest(request.id, reasonController.text);
      if (resp.success) {
        _showSuccess('Request rejected');
        _loadData();
      } else {
        _showError(resp.message ?? 'Failed to reject');
      }
    }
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
title: 'Work from home',
subtitle: 'Your requests and approvals',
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
                      const Tab(text: 'My requests'),
                      Tab(
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Text('To approve'),
                            if (_pendingApprovals.isNotEmpty) ...[
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFDC2626),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  _pendingApprovals.length.toString(),
                                  style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                ),
              ),
              Expanded(
                child: _isLoading
                    ? const PageSkeleton(padding: EdgeInsets.fromLTRB(16, 12, 16, 16))
                    : _failed
                    ? EmptyState.error(title: 'Could not load your requests', message: 'Check your connection and try again.', onAction: _loadData)
                    : TabBarView(
                        controller: _tabController,
                        children: [
                          _buildMyRequestsTab(),
                          _buildPendingApprovalsTab(),
                        ],
                      ),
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
        label: const Text('New request'),
      ),
    );
  }

  Widget _buildMyRequestsTab() {
    if (_myRequests.isEmpty) {
      return EmptyState(
        icon: Icons.home_work_rounded,
        title: 'No requests yet',
        message: 'Ask to work from home, or from the office, and see the answer here.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 80),
        itemCount: _myRequests.length,
        itemBuilder: (_, i) => _WFHRequestCard(
          request: _myRequests[i],
          showActions: false,
        ),
      ),
    );
  }

  Widget _buildPendingApprovalsTab() {
    if (_pendingApprovals.isEmpty) {
      return EmptyState(
        icon: Icons.check_circle_outline_rounded,
        title: 'Nothing to approve',
        message: 'New requests from your team show up here.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
        itemCount: _pendingApprovals.length,
        itemBuilder: (_, i) => _WFHRequestCard(
          request: _pendingApprovals[i],
          showActions: true,
          onApprove: () => _approve(_pendingApprovals[i]),
          onReject: () => _reject(_pendingApprovals[i]),
        ),
      ),
    );
  }

}

class _WFHRequestCard extends StatelessWidget {
  const _WFHRequestCard({required this.request, required this.showActions, this.onApprove, this.onReject});
  final WFHRequest request;
  final bool showActions;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final home = request.requestType == WFHRequestType.wfh;
    final days = request.durationDays;
    final who = request.employeeName;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                IconTile(home ? Icons.home_work_rounded : Icons.apartment_rounded, color: home ? AppStitchTheme.primary : AppStitchTheme.violet),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(showActions && who.isNotEmpty ? who : (home ? 'Work from home' : 'Work from office'), style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800)),
                      if (showActions) Text(home ? 'Work from home' : 'Work from office', style: t.bodyMedium?.copyWith(color: muted)),
                      if (request.fromDate != null) Text('${sayRange(request.fromDate, request.toDate)}${days > 1 ? ', $days days' : ''}', style: t.bodyMedium?.copyWith(color: muted)),
                      if (isTight(context)) Padding(padding: const EdgeInsets.only(top: 6), child: StatusPill(request.status.displayName)),
                    ],
                  ),
                ),
                if (!isTight(context)) ...[const SizedBox(width: 8), StatusPill(request.status.displayName)],
              ],
            ),
            if (request.reason.isNotEmpty) ...[const SizedBox(height: 10), Text(request.reason, style: t.bodyMedium?.copyWith(height: 1.45))],
            if ((request.rejectionReason ?? '').isNotEmpty) ...[
              const SizedBox(height: 6),
              Text('Why it was rejected: ${request.rejectionReason}', style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w600)),
            ],
            if (showActions) ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(child: OutlinedButton(onPressed: onReject, style: OutlinedButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Reject'))),
                  const SizedBox(width: 12),
                  Expanded(child: ElevatedButton(onPressed: onApprove, style: ElevatedButton.styleFrom(backgroundColor: AppStitchTheme.success), child: const Text('Approve'))),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _WFHRequestForm extends StatefulWidget {
  final VoidCallback onSubmitted;

  const _WFHRequestForm({required this.onSubmitted});

  @override
  State<_WFHRequestForm> createState() => _WFHRequestFormState();
}

class _WFHRequestFormState extends State<_WFHRequestForm> with SafeState {
  final _formKey = GlobalKey<FormState>();
  final _reasonController = TextEditingController();
  String? _failure;
  WFHRequestType _requestType = WFHRequestType.wfh;
  DateTime _fromDate = DateUtils.dateOnly(DateTime.now());
  DateTime _toDate = DateUtils.dateOnly(DateTime.now());
  bool _isSubmitting = false;

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _pickDate({required bool isFrom}) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: isFrom ? _fromDate : _toDate,
      firstDate: DateTime.now().subtract(const Duration(days: 7)),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (picked != null) {
      setState(() {
        if (isFrom) {
          _fromDate = picked;
          if (_toDate.isBefore(_fromDate)) _toDate = _fromDate;
        } else {
          _toDate = picked;
          if (_toDate.isBefore(_fromDate)) _fromDate = _toDate;
        }
      });
    }
  }
  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isSubmitting = true;
      _failure = null;
    });
    final resp = await WFHService.submitWFHRequest(
      requestType: _requestType,
      reason: _reasonController.text.trim(),
      fromDate: _fromDate,
      toDate: _toDate,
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
    final days = (_toDate.difference(_fromDate).inHours / 24).round() + 1;
    return Form(
      key: _formKey,
      child: SheetShell(
        title: 'New request',
        subtitle: 'Your manager will approve or reject it',
        error: _failure,
        action: BusyButton(label: 'Send request', busy: _isSubmitting, onPressed: _submit),
        children: [
          SegmentedButton<WFHRequestType>(
            segments: const [
              ButtonSegment(value: WFHRequestType.wfh, label: Text('From home'), icon: Icon(Icons.home_work_rounded)),
              ButtonSegment(value: WFHRequestType.wfo, label: Text('From office'), icon: Icon(Icons.apartment_rounded)),
            ],
            selected: {_requestType},
            showSelectedIcon: false,
            onSelectionChanged: (v) => setState(() => _requestType = v.first),
          ),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(child: PickerField(label: 'From', value: sayDate(_fromDate), onTap: () => _pickDate(isFrom: true))),
              const SizedBox(width: 12),
              Expanded(child: PickerField(label: 'To', value: sayDate(_toDate), onTap: () => _pickDate(isFrom: false))),
            ],
          ),
          const SizedBox(height: 8),
          Text(days == 1 ? '1 day' : '$days days', style: Theme.of(context).textTheme.labelLarge?.copyWith(color: AppStitchTheme.primary)),
          const SizedBox(height: 14),
          TextFormField(
            controller: _reasonController,
            maxLines: 4,
            minLines: 3,
            decoration: const InputDecoration(labelText: 'Reason', alignLabelWithHint: true),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'Tell your manager why' : null,
          ),
        ],
      ),
    );
  }
}
