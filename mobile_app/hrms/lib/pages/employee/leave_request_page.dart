import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/status_pill.dart';
import '../../utils/text.dart';
import '../../widgets/optimized_image.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import '../../models/leave_request_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class LeaveRequestPage extends StatefulWidget {
  const LeaveRequestPage({super.key});

  @override
  State<LeaveRequestPage> createState() => _LeaveRequestPageState();
}

class _LeaveRequestPageState extends State<LeaveRequestPage> with SafeState {
  List<LeaveRequest> _leaveRequests = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchLeaveRequests();
  }

  Future<void> _fetchLeaveRequests() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final response = await EmployeeService.getLeaveRequests();

    if (response.success && response.data != null) {
      setState(() {
        _leaveRequests = response.data!;
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load leave requests';
        _isLoading = false;
      });
    }
  }

  final Set<int> _busy = {};

  Future<void> _handleAction(LeaveRequest leave, String action) async {
    final leaveId = leave.id;
    if (action == 'reject') {
      final sure = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Reject this leave?'),
          content: Text('${leave.employeeName} will be told that their leave for ${sayRange(leave.fromDate, leave.toDate)} was rejected.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Go back')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), style: ElevatedButton.styleFrom(backgroundColor: AppStitchTheme.danger), child: const Text('Reject leave')),
          ],
        ),
      );
      if (sure != true) return;
    }
    if (!mounted || !_busy.add(leaveId)) return;
    setState(() {});
    final response = action == 'approve'
        ? await EmployeeService.approveLeave(leaveId)
        : await EmployeeService.rejectLeave(leaveId);
    setState(() => _busy.remove(leaveId));

    if (response.success) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(action == 'approve' ? 'Leave approved' : 'Leave rejected'),
          ),
        );
        _fetchLeaveRequests();
      }
    } else {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(response.message ?? 'That did not work. Try again.'),
          ),
        );
      }
    }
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
title: 'Leave requests',
subtitle: 'From your team',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _fetchLeaveRequests,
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
                          ? _buildErrorState()
                          : _leaveRequests.isEmpty
                              ? _buildEmptyState()
                              : _buildLeaveRequestsList(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load leave requests', message: 'Check your connection and try again.', onAction: _fetchLeaveRequests);

  Widget _buildEmptyState() => const EmptyState(icon: Icons.event_available_rounded, title: 'No leave requests', message: 'When someone in your team asks for leave, you can answer it here.');

  Widget _buildLeaveRequestsList() {
    return RefreshIndicator(
      onRefresh: _fetchLeaveRequests,
      color: AppStitchTheme.primary,
      child: ListView.builder(
        padding: EdgeInsets.zero,
        itemCount: _leaveRequests.length,
        itemBuilder: (context, index) {
          return _buildLeaveRequestCard(_leaveRequests[index]);
        },
      ),
    );
  }

  Widget _buildLeaveRequestCard(LeaveRequest leave) {
    final t = Theme.of(context).textTheme;
    final busy = _busy.contains(leave.id);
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
                OptimizedAvatar(radius: 22, initials: initialsOf(leave.employeeName), backgroundColor: AppStitchTheme.primary),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(leave.employeeName, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800)),
                      if (leave.leaveTypeName != null) Text(leave.leaveTypeName!, style: t.bodyMedium?.copyWith(color: muted)),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                StatusPill(leave.status),
              ],
            ),
            const SizedBox(height: 14),
            Text(sayRange(leave.fromDate, leave.toDate), style: t.titleMedium),
            if (leave.reason.isNotEmpty) ...[const SizedBox(height: 4), Text(leave.reason, style: t.bodyMedium?.copyWith(height: 1.45))],
            const SizedBox(height: 6),
            Text('Asked on ${sayDate(leave.createdAt)}', style: t.bodySmall?.copyWith(color: muted)),
            if (leave.status.toLowerCase() == 'pending') ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: busy ? null : () => _handleAction(leave, 'reject'),
                      style: OutlinedButton.styleFrom(foregroundColor: AppStitchTheme.danger),
                      child: const Text('Reject'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton(
                      onPressed: busy ? null : () => _handleAction(leave, 'approve'),
                      style: ElevatedButton.styleFrom(backgroundColor: AppStitchTheme.success),
                      child: const Text('Approve'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
