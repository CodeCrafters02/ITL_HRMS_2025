import 'dart:io';
import 'package:flutter/material.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/status_pill.dart';
import '../../utils/text.dart';
import '../../utils/safe_state.dart';
import '../../widgets/app_header.dart';
import 'package:file_picker/file_picker.dart';
import '../../models/profile_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class ProfileEditPage extends StatefulWidget {
  final EmployeeProfile profile;

  const ProfileEditPage({super.key, required this.profile});

  @override
  State<ProfileEditPage> createState() => _ProfileEditPageState();
}

class _ProfileEditPageState extends State<ProfileEditPage> with SafeState {
  final _formKey = GlobalKey<FormState>();
  bool _isSaving = false;

  late final TextEditingController _firstNameCtrl;
  late final TextEditingController _middleNameCtrl;
  late final TextEditingController _lastNameCtrl;
  late final TextEditingController _mobileCtrl;
  late final TextEditingController _dobCtrl;
  late final TextEditingController _tempAddressCtrl;
  late final TextEditingController _permAddressCtrl;
  late final TextEditingController _aadharNoCtrl;
  late final TextEditingController _panNoCtrl;

  File? _aadharCardFile;
  File? _panCardFile;

  @override
  void initState() {
    super.initState();
    final p = widget.profile;
    _firstNameCtrl = TextEditingController(text: p.firstName ?? '');
    _middleNameCtrl = TextEditingController(text: p.middleName ?? '');
    _lastNameCtrl = TextEditingController(text: p.lastName ?? '');
    _mobileCtrl = TextEditingController(text: p.mobile ?? '');
    _dobCtrl = TextEditingController(text: p.dateOfBirth ?? '');
    _tempAddressCtrl = TextEditingController(text: p.temporaryAddress ?? '');
    _permAddressCtrl = TextEditingController(text: p.permanentAddress ?? '');
    _aadharNoCtrl = TextEditingController(text: p.aadharNo ?? '');
    _panNoCtrl = TextEditingController(text: p.panNo ?? '');
  }

  @override
  void dispose() {
    _firstNameCtrl.dispose();
    _middleNameCtrl.dispose();
    _lastNameCtrl.dispose();
    _mobileCtrl.dispose();
    _dobCtrl.dispose();
    _tempAddressCtrl.dispose();
    _permAddressCtrl.dispose();
    _aadharNoCtrl.dispose();
    _panNoCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final initial = DateTime.tryParse(_dobCtrl.text) ?? DateTime(1995);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(1950),
      lastDate: DateTime.now(),
    );
    if (picked != null) {
      setState(() => _dobCtrl.text =
          '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
    }
  }

  Future<void> _pickFile(String label, void Function(File) onPicked) async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png'],
        allowMultiple: false,
      );
      if (result != null && result.files.single.path != null) {
        onPicked(File(result.files.single.path!));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open that file. Try another one.')),
        );
      }
    }
  }

  Future<void> _save() async {
    if (_isSaving || !_formKey.currentState!.validate()) return;

    setState(() => _isSaving = true);

    final fields = <String, String>{
      'first_name': _firstNameCtrl.text.trim(),
      'middle_name': _middleNameCtrl.text.trim(),
      'last_name': _lastNameCtrl.text.trim(),
      'mobile': _mobileCtrl.text.trim(),
      'date_of_birth': _dobCtrl.text.trim(),
      'temporary_address': _tempAddressCtrl.text.trim(),
      'permanent_address': _permAddressCtrl.text.trim(),
      'aadhar_no': _aadharNoCtrl.text.trim(),
      'pan_no': _panNoCtrl.text.trim(),
    };

    final response = await EmployeeService.updateEmployeeProfile(
      fields,
      aadharCard: _aadharCardFile,
      panCard: _panCardFile,
    );

    if (!mounted) return;
    setState(() => _isSaving = false);

    if (response.success && response.data != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Details saved')),
      );
      Navigator.pop(context, response.data);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text((response.message ?? '').isEmpty || response.message!.startsWith('Network') || response.message!.contains('Exception') ? 'Could not save. Check your connection and try again.' : response.message!)),
      );
    }
  }

  bool get _changed {
    final p = widget.profile;
    bool diff(TextEditingController c, String? was) => c.text.trim() != (was ?? '').trim();
    return _aadharCardFile != null ||
        _panCardFile != null ||
        diff(_firstNameCtrl, p.firstName) ||
        diff(_middleNameCtrl, p.middleName) ||
        diff(_lastNameCtrl, p.lastName) ||
        diff(_mobileCtrl, p.mobile) ||
        diff(_dobCtrl, p.dateOfBirth) ||
        diff(_tempAddressCtrl, p.temporaryAddress) ||
        diff(_permAddressCtrl, p.permanentAddress) ||
        diff(_aadharNoCtrl, p.aadharNo) ||
        diff(_panNoCtrl, p.panNo);
  }

  Future<void> _leave() async {
    final nav = Navigator.of(context);
    if (!_isSaving && !_changed) return nav.pop();
    if (_isSaving) return;
    final drop = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Leave without saving?'),
        content: const Text('Your changes will be lost.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep editing')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger), child: const Text('Leave')),
        ],
      ),
    );
    if (drop == true && mounted) nav.pop();
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: false,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) _leave();
        },
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: StitchBackground(
            child: SafeArea(
              child: Form(
                key: _formKey,
                child: Column(
                  children: [
                    const Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 0), child: AppHeader(title: 'Edit my details', showBackButton: true)),
                    Expanded(
                      child: ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          _group('About you', [
                            _field('First name', _firstNameCtrl, needed: true),
                            _field('Middle name', _middleNameCtrl),
                            _field('Last name', _lastNameCtrl, needed: true),
                            _field('Phone', _mobileCtrl, keyboard: TextInputType.phone),
                            PickerField(label: 'Date of birth', value: _dobCtrl.text.isEmpty ? null : sayDate(_dobCtrl.text), onTap: _pickDate),
                            const SizedBox(height: 6),
                            Text(_payslipPasswordHint(_dobCtrl.text), style: Theme.of(context).textTheme.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                          ]),
                          _group('Address', [_field('Current address', _tempAddressCtrl, lines: 3), _field('Permanent address', _permAddressCtrl, lines: 3)]),
                          _group('Identity documents', [
                            _field('Aadhaar number', _aadharNoCtrl, keyboard: TextInputType.number),
                            _file('Aadhaar card', widget.profile.aadharCard, _aadharCardFile, (f) => _aadharCardFile = f),
                            const SizedBox(height: 16),
                            _field('PAN', _panNoCtrl, caps: TextCapitalization.characters),
                            _file('PAN card', widget.profile.panCard, _panCardFile, (f) => _panCardFile = f),
                          ]),
                        ],
                      ),
                    ),
                    Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: SizedBox(width: double.infinity, child: BusyButton(label: 'Save details', busy: _isSaving, onPressed: _save))),
                  ],
                ),
              ),
            ),
          ),
        ),
      );

  Widget _group(String title, List<Widget> children) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: GlassCard(
          padding: const EdgeInsets.all(18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 16), ...children]),
        ),
      );

  Widget _field(String label, TextEditingController c, {bool needed = false, int lines = 1, TextInputType? keyboard, TextCapitalization caps = TextCapitalization.words}) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: TextFormField(
          controller: c,
          minLines: 1,
          maxLines: lines,
          keyboardType: keyboard ?? (lines > 1 ? TextInputType.multiline : null),
          textCapitalization: caps,
          decoration: InputDecoration(labelText: label),
          validator: needed ? (v) => (v ?? '').trim().isEmpty ? 'Enter your ${label.toLowerCase()}' : null : null,
        ),
      );

  /// The date of birth is also the payslip password.
  String _payslipPasswordHint(String dob) {
    final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(dob);
    return m == null ? 'This also becomes the password for your payslips. Without it, they have no password.' : 'This is also your payslip password: ${m.group(3)}${m.group(2)}${m.group(1)}';
  }

  Widget _file(String label, String? existing, File? chosen, void Function(File) keep) {
    final has = (existing ?? '').isNotEmpty && existing != '-';
    final t = Theme.of(context).textTheme;
    return Row(
      children: [
        IconTile(Icons.description_rounded, color: chosen != null || has ? AppStitchTheme.success : AppStitchTheme.lightOnSurfaceVariant, size: 42),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: t.titleSmall),
              Text(chosen != null ? chosen.path.split(Platform.pathSeparator).last : (has ? 'Uploaded' : 'PDF or picture'), maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            ],
          ),
        ),
        TextButton(onPressed: () => _pickFile(label, (f) => setState(() => keep(f))), child: Text(chosen != null || has ? 'Replace' : 'Upload')),
      ],
    );
  }
}
