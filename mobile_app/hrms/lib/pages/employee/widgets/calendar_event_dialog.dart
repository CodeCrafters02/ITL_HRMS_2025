import 'package:flutter/material.dart';
import '../../../widgets/sheet_shell.dart';
import '../../../utils/text.dart';
import '../../../utils/safe_state.dart';

class CalendarEventDialog extends StatefulWidget {
  final DateTime initialDate;
  final String? initialName;
  final String? initialDescription;
  final bool isEdit;

  const CalendarEventDialog({
    super.key,
    required this.initialDate,
    this.initialName,
    this.initialDescription,
    this.isEdit = false,
  });

  @override
  State<CalendarEventDialog> createState() => _CalendarEventDialogState();
}

class _CalendarEventDialogState extends State<CalendarEventDialog> with SafeState {
  final _formKey = GlobalKey<FormState>();
  late TextEditingController _nameController;
  late TextEditingController _descriptionController;
  late DateTime _selectedDate;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController(text: widget.initialName ?? '');
    _descriptionController =
        TextEditingController(text: widget.initialDescription ?? '');
    _selectedDate = widget.initialDate;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _descriptionController.dispose();
    super.dispose();
  }

  Future<void> _selectDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100),
    );

    if (picked != null) {
      setState(() {
        _selectedDate = picked;
      });
    }
  }

  void _submit() {
    if (_formKey.currentState!.validate()) {
      Navigator.pop(context, {
        'name': _nameController.text.trim(),
        'date': _selectedDate,
        'description': _descriptionController.text.trim().isEmpty
            ? null
            : _descriptionController.text.trim(),
      });
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(widget.isEdit ? 'Edit event' : 'New event'),
        content: SizedBox(
          width: 420,
          child: Form(
            key: _formKey,
            child: SingleChildScrollView(
              padding: const EdgeInsets.only(top: 6),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    controller: _nameController,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(labelText: 'Name'),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Give the event a name' : null,
                  ),
                  const SizedBox(height: 14),
                  PickerField(label: 'Date', value: sayDate(_selectedDate), onTap: _selectDate),
                  const SizedBox(height: 14),
                  TextFormField(controller: _descriptionController, minLines: 2, maxLines: 4, decoration: const InputDecoration(labelText: 'Notes (optional)', alignLabelWithHint: true)),
                ],
              ),
            ),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          ElevatedButton(onPressed: _submit, child: Text(widget.isEdit ? 'Save event' : 'Add event')),
        ],
      );
}
