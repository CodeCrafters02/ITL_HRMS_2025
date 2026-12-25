import 'package:flutter/material.dart';
import '../../widgets/office_map.dart' show plainError;
import '../../widgets/sheet_shell.dart';
import '../../utils/safe_state.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/file_actions.dart';
import '../../widgets/page_states.dart';
import '../../utils/text.dart';
import '../../widgets/app_header.dart';
import 'package:file_picker/file_picker.dart';
import 'dart:io';
import '../../models/employee_reference_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class ReferencesPage extends StatefulWidget {
  const ReferencesPage({super.key});

  @override
  State<ReferencesPage> createState() => _ReferencesPageState();
}

class _ReferencesPageState extends State<ReferencesPage> with SafeState {
  List<EmployeeReference> _references = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchReferences();
  }

  Future<void> _fetchReferences() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final response = await EmployeeService.getEmployeeReferences();

    if (response.success && response.data != null) {
      setState(() {
        _references = response.data!;
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load references';
        _isLoading = false;
      });
    }
  }

  Future<void> _openForm([EmployeeReference? reference]) async {
    final saved = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, backgroundColor: Colors.transparent, builder: (_) => _ReferenceForm(reference: reference));
    if (saved != true || !mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(reference == null ? 'Reference sent' : 'Reference saved')));
    _fetchReferences();
  }

  Future<void> _deleteReference(int referenceId, String name) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this reference?'),
        content: Text('$name will be removed from your list.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: AppStitchTheme.danger),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final response = await EmployeeService.deleteEmployeeReference(
        referenceId,
      );

      if (response.success) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Reference deleted')),
          );
          _fetchReferences();
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(plainError(response.message ?? '', 'It was not deleted. Try again.')),
            ),
          );
        }
      }
    }
  }

  Future<void> _viewResume(EmployeeReference r) => openFile(context, r.resume!, '${r.name} resume');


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
title: 'References',
subtitle: 'People you recommend for a job here',
showBackButton: true,
),
                const SizedBox(height: 12),
                Expanded(
                  child: _isLoading
                      ? const PageSkeleton()
                      : _error != null
                          ? _buildErrorState()
                          : _references.isEmpty
                              ? _buildEmptyState()
                              : _buildReferencesList(),
                ),
              ],
            ),
          ),
        ),
      ),
      floatingActionButton: _isLoading || _references.isEmpty
          ? null
          : FloatingActionButton.extended(onPressed: _openForm, icon: const Icon(Icons.person_add_alt_1_rounded), label: const Text('Recommend someone')),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load your references', message: 'Check your connection and try again.', onAction: _fetchReferences);

  Widget _buildEmptyState() => EmptyState(icon: Icons.person_add_alt_1_rounded, title: 'Know someone great?', message: 'Recommend them for a job here and follow what happens next.', actionLabel: 'Recommend someone', onAction: _openForm);

  Widget _buildReferencesList() {
    return RefreshIndicator(
      onRefresh: _fetchReferences,
      color: AppStitchTheme.primary,
      child: ListView.builder(
        padding: EdgeInsets.zero,
        itemCount: _references.length,
        itemBuilder: (context, index) {
          return _buildReferenceCard(_references[index]);
        },
      ),
    );
  }

  Widget _buildReferenceCard(EmployeeReference reference) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        reference.name,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w800,
                              color: AppStitchTheme.lightOnSurface,
                            ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        reference.designation,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                              color: AppStitchTheme.lightOnSurfaceMuted,
                            ),
                      ),
                    ],
                  ),
                ),
                StatusPill(reference.status),
              ],
            ),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.phone, reference.contactNumber),
            const SizedBox(height: 8),
            _buildInfoRow(Icons.email, reference.email),
            if (reference.resume != null && reference.resume!.isNotEmpty) ...[
              const SizedBox(height: 8),
              InkWell(
                onTap: () => _viewResume(reference),
                child: Row(
                  children: [
                    const Icon(
                      Icons.description_rounded,
                      size: 16,
                      color: AppStitchTheme.primary,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      'Open resume',
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppStitchTheme.primary,
                            decoration: TextDecoration.underline,
                          ),
                    ),
                  ],
                ),
              ),
            ],
            if (reference.adminComment != null &&
                reference.adminComment!.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: AppStitchTheme.lightOutline.withValues(alpha: 0.65),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Reply from HR',
                      style: Theme.of(context).textTheme.labelMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: AppStitchTheme.lightOnSurfaceMuted,
                          ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      reference.adminComment!,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                            color: AppStitchTheme.lightOnSurface,
                          ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            Row(
              children: [
                Text(
                  'Sent ${sayDate(reference.submittedAt)}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: AppStitchTheme.lightOnSurfaceMuted,
                      ),
                ),
                const Spacer(),
                if (reference.status == 'Pending') ...[
                IconButton(
                  tooltip: 'Edit',
                  icon: const Icon(Icons.edit_outlined, size: 22),
                  color: AppStitchTheme.primary,
                  onPressed: () => _openForm(reference),
                ),
                IconButton(
                  tooltip: 'Delete',
                  icon: const Icon(Icons.delete_outline_rounded, size: 22),
                  color: AppStitchTheme.danger,
                  onPressed: () =>
                      _deleteReference(reference.id, reference.name),
                ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, size: 16, color: AppStitchTheme.lightOnSurfaceMuted),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: AppStitchTheme.lightOnSurface,
                ),
          ),
        ),
      ],
    );
  }
}

class _ReferenceForm extends StatefulWidget {
  const _ReferenceForm({this.reference});
  final EmployeeReference? reference;

  @override
  State<_ReferenceForm> createState() => _ReferenceFormState();
}

class _ReferenceFormState extends State<_ReferenceForm> with SafeState {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.reference?.name);
  late final _job = TextEditingController(text: widget.reference?.designation);
  late final _phone = TextEditingController(text: widget.reference?.contactNumber);
  late final _email = TextEditingController(text: widget.reference?.email);
  File? _resume;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_name, _job, _phone, _email]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickFile() async {
    try {
      final path = (await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'doc', 'docx']))?.files.single.path;
      if (path != null) setState(() => _resume = File(path));
    } catch (_) {
      setState(() => _error = 'Could not open that file. Try another one.');
    }
  }

  Future<void> _send() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final name = _name.text.trim(), job = _job.text.trim(), phone = _phone.text.trim(), email = _email.text.trim();
    final r = widget.reference == null
        ? await EmployeeService.createEmployeeReference(name: name, designation: job, contactNumber: phone, email: email, resume: _resume)
        : await EmployeeService.updateEmployeeReference(referenceId: widget.reference!.id, name: name, designation: job, contactNumber: phone, email: email, resume: _resume);
    if (!mounted) return;
    if (r.success) return Navigator.pop(context, true);
    setState(() {
      _busy = false;
      _error = plainError(r.message ?? '', 'It was not saved. Check your connection and try again.');
    });
  }

  Widget _field(TextEditingController c, String label, String? Function(String) check, {TextInputType? keyboard, TextCapitalization caps = TextCapitalization.none}) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: TextFormField(controller: c, keyboardType: keyboard, textCapitalization: caps, decoration: InputDecoration(labelText: label), autovalidateMode: AutovalidateMode.onUserInteraction, validator: (v) => check((v ?? '').trim())),
      );

  @override
  Widget build(BuildContext context) => SheetShell(
        title: widget.reference == null ? 'Refer someone' : 'Edit reference',
        subtitle: 'HR sees these details and gets in touch.',
        error: _error,
        action: BusyButton(label: widget.reference == null ? 'Send reference' : 'Save changes', busy: _busy, onPressed: _send),
        children: [
          Form(
            key: _form,
            child: Column(
              children: [
                _field(_name, 'Full name', (v) => v.isEmpty ? 'Enter their name' : null, caps: TextCapitalization.words),
                _field(_job, 'Job they would suit', (v) => v.isEmpty ? 'Enter a job title' : null, caps: TextCapitalization.sentences),
                _field(_phone, 'Phone', (v) => RegExp(r'^\+?[\d\s()-]{7,20}$').hasMatch(v) ? null : 'Enter a phone number', keyboard: TextInputType.phone),
                _field(_email, 'Email', (v) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v) ? null : 'Enter an email address', keyboard: TextInputType.emailAddress),
              ],
            ),
          ),
          OutlinedButton.icon(
            onPressed: _busy ? null : _pickFile,
            icon: const Icon(Icons.attach_file_rounded),
            label: Text(
              _resume != null ? _resume!.path.split(RegExp(r'[/\\]')).last : (widget.reference?.resume != null ? 'Replace resume' : 'Add resume (optional)'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      );
}
