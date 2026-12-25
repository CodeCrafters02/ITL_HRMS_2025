import 'package:flutter/material.dart';

import '../models/leave_model.dart';
import '../models/loan_model.dart';
import '../models/reimbursement_model.dart';
import '../theme/app_stitch_theme.dart';
import '../utils/text.dart';

enum StepState { done, now, stopped, later }

class RequestStep {
  const RequestStep(this.label, this.state, [this.note]);
  final String label;
  final StepState state;
  final String? note;
}

/// Leave is decided once, by the manager or by HR.
List<RequestStep> leaveSteps(AppliedLeave l) {
  final sent = RequestStep('Sent', StepState.done, sayDate(l.createdAt));
  return switch (l.status.toLowerCase()) {
    'approved' => [sent, const RequestStep('Approved', StepState.done)],
    'rejected' => [sent, const RequestStep('Rejected', StepState.stopped)],
    'cancelled' => [sent, const RequestStep('Cancelled', StepState.stopped)],
    _ => [sent, RequestStep('Waiting for approval', StepState.now, l.managerName == null ? 'With HR' : 'With ${l.managerName}')],
  };
}

/// Loans and expense claims are decided and paid in Payroll.
List<RequestStep> loanSteps(LoanApplication a) {
  final sent = RequestStep('Sent', StepState.done, sayDate(a.createdAt)), p = a.progress;
  return switch (a.status) {
    LoanStatus.pending => [sent, const RequestStep('Waiting for approval', StepState.now), const RequestStep('Paid out', StepState.later)],
    LoanStatus.managerApproved => [sent, const RequestStep('Manager approved', StepState.done), const RequestStep('Waiting for HR', StepState.now), const RequestStep('Paid out', StepState.later)],
    LoanStatus.rejected => [sent, RequestStep('Rejected', StepState.stopped, p.decided)],
    LoanStatus.approved => [sent, RequestStep('Approved', StepState.done, p.decided), p.paid ? RequestStep('Paid out', StepState.done, p.paidOn) : const RequestStep('Waiting for payment', StepState.now)],
    LoanStatus.cleared => [sent, RequestStep('Approved', StepState.done, p.decided), const RequestStep('Paid back', StepState.done)],
  };
}

List<RequestStep> claimSteps(ReimbursementRequest r) {
  final sent = RequestStep('Sent', StepState.done, sayDate(r.createdAt)), p = r.progress;
  return switch (r.status) {
    ReimbursementStatus.pending => [sent, const RequestStep('Waiting for approval', StepState.now), const RequestStep('Paid', StepState.later)],
    ReimbursementStatus.rejected => [sent, RequestStep('Rejected', StepState.stopped, p.decided)],
    ReimbursementStatus.approved => [sent, RequestStep('Approved', StepState.done, p.decided), p.paid ? RequestStep('Paid', StepState.done, p.paidOn) : const RequestStep('Waiting for payment', StepState.now)],
  };
}

/// How far a request has come: a dot for each step, joined by a line.
class RequestSteps extends StatelessWidget {
  const RequestSteps(this.steps, {super.key});
  final List<RequestStep> steps;

  static Color _color(StepState s) => switch (s) {
        StepState.done => AppStitchTheme.success,
        StepState.now => AppStitchTheme.warning,
        StepState.stopped => AppStitchTheme.danger,
        StepState.later => const Color(0xFF64748B),
      };

  static String _say(StepState s) => switch (s) { StepState.done => 'done', StepState.now => 'now', StepState.stopped => 'stopped', StepState.later => 'later' };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    // Large text needs the width, so the steps go under each other.
    final tall = MediaQuery.textScalerOf(context).scale(10) > 12 || (steps.length > 3 && MediaQuery.sizeOf(context).width < 480);
    Widget dot(RequestStep s) => Container(
          width: 24,
          height: 24,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: s.state == StepState.later ? Colors.white : _color(s.state),
            border: s.state == StepState.later ? Border.all(color: const Color(0xFFB6C5D9), width: 2) : null,
          ),
          child: s.state == StepState.later ? null : Icon(switch (s.state) { StepState.done => Icons.check_rounded, StepState.now => Icons.more_horiz_rounded, _ => Icons.close_rounded }, size: 16, color: Colors.white),
        );
    Color line(int i) => steps[i].state == StepState.done && steps[i + 1].state != StepState.later ? AppStitchTheme.success.withValues(alpha: 0.45) : const Color(0xFFD5E0EE);
    Widget words(RequestStep s) => Semantics(
          label: '${s.label}${s.note == null ? '' : ', ${s.note}'}, ${_say(s.state)}',
          excludeSemantics: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(s.label, style: t.bodySmall?.copyWith(fontWeight: FontWeight.w800, height: 1.25, color: s.state == StepState.later ? AppStitchTheme.lightOnSurfaceVariant : _color(s.state))),
              if ((s.note ?? '').isNotEmpty) Text(s.note!, style: t.bodySmall?.copyWith(height: 1.3, color: AppStitchTheme.lightOnSurfaceVariant)),
            ],
          ),
        );
    return Padding(
      padding: const EdgeInsets.only(top: 14, bottom: 4),
      child: tall
          ? Column(
              children: [
                for (final (i, s) in steps.indexed)
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Column(children: [dot(s), if (i < steps.length - 1) Expanded(child: Container(width: 3, color: line(i)))]),
                        const SizedBox(width: 12),
                        Expanded(child: Padding(padding: EdgeInsets.only(top: 2, bottom: i < steps.length - 1 ? 12 : 0), child: words(s))),
                      ],
                    ),
                  ),
              ],
            )
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final (i, s) in steps.indexed)
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [dot(s), if (i < steps.length - 1) Expanded(child: Container(height: 3, color: line(i)))]),
                        const SizedBox(height: 6),
                        Padding(padding: const EdgeInsets.only(right: 8), child: words(s)),
                      ],
                    ),
                  ),
              ],
            ),
    );
  }
}
