import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/status_pill.dart';
import '../../utils/text.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import '../../models/leave_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import 'widgets/leave_application_form_dialog.dart';

class LeaveApplicationPage extends StatefulWidget {
  const LeaveApplicationPage({super.key});

  @override
  State<LeaveApplicationPage> createState() => _LeaveApplicationPageState();
}

class _LeaveApplicationPageState extends State<LeaveApplicationPage> with SafeState {
  List<LeaveType> _leaveTypes = [];
  List<AppliedLeave> _appliedLeaves = [];
  bool _isLoading = true;
  bool _isRefreshing = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchData();
    // Auto-refresh every 30 seconds
    _startAutoRefresh();
  }

  void _startAutoRefresh() {
    Future.delayed(const Duration(seconds: 30), () {
      if (mounted) {
        _refreshAppliedLeaves();
        _startAutoRefresh();
      }
    });
  }

  Future<void> _fetchData() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    await Future.wait([
      _fetchLeaveTypes(),
      _fetchAppliedLeaves(),
    ]);

    if (mounted) {
      setState(() {
        _isLoading = false;
      });
    }
  }

  Future<void> _fetchLeaveTypes() async {
    try {
      final response = await EmployeeService.getLeaveTypes();
      if (mounted) {
        if (response.success && response.data != null) {
          setState(() {
            _leaveTypes = response.data!;
          });
        } else if (!response.success) {
          setState(() {
            _error = response.message ?? 'Failed to load leave types';
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Failed to load leave types: ${e.toString()}';
        });
      }
    }
  }

  Future<void> _fetchAppliedLeaves() async {
    try {
      final response = await EmployeeService.getAppliedLeaves();
      if (mounted) {
        if (response.success && response.data != null) {
          setState(() {
            _appliedLeaves = response.data!;
          });
        } else if (!response.success) {
          setState(() {
            _error = response.message;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Failed to load applied leaves: ${e.toString()}';
        });
      }
    }
  }

  Future<void> _refreshAppliedLeaves() async {
    setState(() {
      _isRefreshing = true;
    });

    await Future.wait([_fetchLeaveTypes(), _fetchAppliedLeaves()]);

    if (mounted) {
      setState(() {
        _isRefreshing = false;
      });
    }
  }

  Future<void> _handleApplyLeave() async {
    // Types may still be loading or have failed earlier; retry before opening the form.
    if (_leaveTypes.isEmpty) await _fetchLeaveTypes();
    if (!mounted) return;
    final result = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => LeaveApplicationFormDialog(
        leaveTypes: _leaveTypes,
      ),
    );

    if (result == true && mounted) {
      await Future.wait([_fetchLeaveTypes(), _fetchAppliedLeaves()]);
    }
  }

  Future<void> _handleCancelLeave(int leaveId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel this leave?'),
        content: const Text(
          'Your manager will no longer see this request.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep it'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(
              foregroundColor: Colors.red,
            ),
            child: const Text('Cancel leave'),
          ),
        ],
      ),
    );

    if (confirmed == true && mounted) {
      try {
        final response = await EmployeeService.cancelLeave(leaveId);
        if (mounted) {
          if (response.success) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(response.message ?? 'Leave cancelled'),
              ),
            );
            await Future.wait([_fetchLeaveTypes(), _fetchAppliedLeaves()]);
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(response.message ?? 'Failed to cancel leave'),
              ),
            );
          }
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('No connection. Check your internet and try again.'),
            ),
          );
        }
      }
    }
  }

  String _formatDays(double value) {
    return value == value.truncateToDouble() ? value.toInt().toString() : value.toString();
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
title: 'Leave',
subtitle: 'Your balance and requests',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _isRefreshing ? null : _refreshAppliedLeaves,
                        icon: _isRefreshing
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.refresh_rounded),
                      ),
],
),
                const SizedBox(height: 12),
                Expanded(
                  child: _isLoading
                      ? const PageSkeleton()
                      : _error != null && _appliedLeaves.isEmpty
                          ? _buildErrorState()
                          : RefreshIndicator(
                              onRefresh: _fetchData,
                              color: AppStitchTheme.primary,
                              child: ListView(
                                padding: EdgeInsets.zero,
                                children: [
                                  _buildLeaveTypesSection(),
                                  const SizedBox(height: 16),
                                  _buildAppliedLeavesSection(),
                                  const SizedBox(height: 90),
                                ],
                              ),
                            ),
                ),
              ],
            ),
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _handleApplyLeave,
        backgroundColor: AppStitchTheme.primary,
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text(
          'Ask for leave',
          style: TextStyle(color: Colors.white),
        ),
      ),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load your leave', message: 'Check your connection and try again.', onAction: _fetchData);

  Widget _buildLeaveTypesSection() {
    if (_leaveTypes.isEmpty) {
      return GlassCard(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            const Icon(Icons.info_outline_rounded, color: AppStitchTheme.lightOnSurfaceMuted),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'No leave types are available for you yet. Please contact your admin.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: AppStitchTheme.lightOnSurfaceMuted,
                    ),
              ),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Days you have left', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 18)),
        const SizedBox(height: 10),
        LayoutBuilder(
          builder: (context, box) {
            final perRow = MediaQuery.textScalerOf(context).scale(10) > 13 || box.maxWidth < 300 ? 1 : (box.maxWidth > 560 ? 3 : 2);
            final width = (box.maxWidth - 12 * (perRow - 1)) / perRow;
            return Wrap(spacing: 12, runSpacing: 12, children: [for (final l in _leaveTypes) SizedBox(width: width, child: _buildLeaveTypeCard(l))]);
          },
        ),
      ],
    );
  }

  Widget _buildLeaveTypeCard(LeaveType l) {
    final t = Theme.of(context).textTheme;
    final total = (l.periodTotal ?? l.count.toDouble()) + l.carriedIn;
    final color = l.isPaid ? AppStitchTheme.primary : AppStitchTheme.lightOnSurfaceVariant;
    return GlassCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l.leaveName, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall),
          const SizedBox(height: 4),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(_formatDays(l.remainingCount), style: t.headlineMedium?.copyWith(fontSize: 32, height: 1.1, fontWeight: FontWeight.w900, color: color)),
              const SizedBox(width: 6),
              Flexible(child: Text('of ${_formatDays(total)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(borderRadius: BorderRadius.circular(9), child: LinearProgressIndicator(value: total > 0 ? (l.remainingCount / total).clamp(0.0, 1.0) : 0, minHeight: 7, color: color)),
          const SizedBox(height: 8),
          Text(
            [
              '${_formatDays(l.usedCount)} used',
              if (l.carriedIn > 0) '${_formatDays(l.carriedIn)} carried over',
              if (!l.isPaid) 'unpaid',
              if (l.periodLabel.isNotEmpty) 'for ${l.periodLabel}',
            ].join(', '),
            style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant),
          ),
        ],
      ),
    );
  }

  Widget _buildAppliedLeavesSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 6),
        Text('Your requests', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 18)),
        const SizedBox(height: 10),
        if (_appliedLeaves.isEmpty)
          const GlassCard(child: EmptyState(icon: Icons.beach_access_rounded, title: 'No requests yet', message: 'Ask for leave and see the answer here.', color: AppStitchTheme.kpiLeaves))
        else
          for (final l in _appliedLeaves) _buildAppliedLeaveCard(l),
      ],
    );
  }

  Widget _buildAppliedLeaveCard(AppliedLeave leave) {
    final t = Theme.of(context).textTheme;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    final rejected = leave.status == 'Rejected' && (leave.rejectionReason ?? '').isNotEmpty;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 14, 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(sayRange(leave.fromDate, leave.toDate), style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                      Text('${leave.leaveTypeName ?? 'Leave'}${leave.leaveDuration == 'half_day' ? ', half day' : ''}', style: t.bodyMedium?.copyWith(color: muted)),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                StatusPill(leave.status),
              ],
            ),
            if (leave.reason.isNotEmpty) ...[const SizedBox(height: 10), Text(leave.reason, style: t.bodyMedium?.copyWith(height: 1.45))],
            if (rejected) ...[const SizedBox(height: 6), Text('Why it was rejected: ${leave.rejectionReason}', style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w600))],
            const SizedBox(height: 4),
            Row(
              children: [
                Expanded(child: Text('Asked on ${sayDate(leave.createdAt)}', style: t.bodySmall?.copyWith(color: muted))),
                if (leave.status == 'Pending' || leave.status == 'Approved')
                  TextButton(onPressed: () => _handleCancelLeave(leave.id), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Cancel leave'))
                else
                  const SizedBox(height: 32),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
