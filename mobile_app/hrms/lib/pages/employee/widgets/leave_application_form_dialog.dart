import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../models/leave_model.dart';
import '../../../services/employee_service.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/safe_state.dart';
import '../../../utils/text.dart';
import '../../../widgets/office_map.dart' show plainError;
import '../../../widgets/sheet_shell.dart';

class LeaveApplicationFormDialog extends StatefulWidget {
  const LeaveApplicationFormDialog({super.key, required this.leaveTypes});
  final List<LeaveType> leaveTypes;

  @override
  State<LeaveApplicationFormDialog> createState() => _LeaveApplicationFormDialogState();
}

class _LeaveApplicationFormDialogState extends State<LeaveApplicationFormDialog> with SafeState {
  final _reason = TextEditingController();
  int? _type;
  DateTime? _from, _to;
  bool _half = false, _busy = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pick({required bool from}) async {
    final today = DateUtils.dateOnly(DateTime.now());
    final first = from ? today : (_from ?? today);
    final d = await showDatePicker(context: context, initialDate: (from ? _from : _to) ?? first, firstDate: first, lastDate: DateTime(today.year + 1, 12, 31), helpText: from ? 'First day' : 'Last day');
    if (d == null) return;
    setState(() {
      _error = null;
      if (from) {
        _from = d;
        if (_half || _to == null || _to!.isBefore(d)) _to = d;
      } else {
        _to = d;
        _from ??= d;
      }
    });
  }

  Future<void> _send() async {
    final problem = _type == null
        ? 'Choose a leave type.'
        : _from == null || _to == null
        ? 'Choose the days.'
        : _reason.text.trim().isEmpty
        ? 'Write a reason.'
        : null;
    if (problem != null) return setState(() => _error = problem);
    setState(() {
      _busy = true;
      _error = null;
    });
    final day = DateFormat('yyyy-MM-dd');
    final r = await EmployeeService.createLeave(leaveType: _type!, fromDate: day.format(_from!), toDate: day.format(_half ? _from! : _to!), reason: _reason.text.trim(), leaveDuration: _half ? 'half_day' : 'full_day');
    if (!mounted) return;
    if (!r.success) {
      return setState(() {
        _busy = false;
        _error = plainError(r.message ?? '', 'The request was not sent. Check your connection and try again.');
      });
    }
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Leave request sent')));
    Navigator.pop(context, true);
  }

  String _left(LeaveType l) => '${l.leaveName}, ${NumberFormat('0.##').format(l.remainingCount)} left';

  @override
  Widget build(BuildContext context) => SheetShell(
        title: 'Ask for leave',
        subtitle: 'Your manager is told as soon as you send it.',
        error: _error,
        action: BusyButton(label: 'Send request', busy: _busy, onPressed: widget.leaveTypes.isEmpty ? null : _send),
        children: [
          if (widget.leaveTypes.isEmpty)
            Text('No leave types are set up for you yet. Ask HR to add them.', style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))
          else ...[
            DropdownButtonFormField<int>(
              initialValue: _type,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Leave type'),
              items: [for (final l in widget.leaveTypes) DropdownMenuItem(value: l.id, child: Text(_left(l), overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() {
                _type = v;
                _error = null;
              }),
            ),
            const SizedBox(height: 14),
            SegmentedButton<bool>(
              showSelectedIcon: false,
              segments: const [ButtonSegment(value: false, label: Text('Full days')), ButtonSegment(value: true, label: Text('Half a day'))],
              selected: {_half},
              onSelectionChanged: (v) => setState(() {
                _half = v.first;
                if (_half) _to = _from;
              }),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(child: PickerField(label: _half ? 'Day' : 'First day', value: _from == null ? null : sayDate(_from), onTap: () => _pick(from: true))),
                if (!_half) ...[
                  const SizedBox(width: 12),
                  Expanded(child: PickerField(label: 'Last day', value: _to == null ? null : sayDate(_to), onTap: () => _pick(from: false))),
                ],
              ],
            ),
            const SizedBox(height: 14),
            TextField(controller: _reason, minLines: 3, maxLines: 5, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Reason', alignLabelWithHint: true)),
          ],
        ],
      );
}
