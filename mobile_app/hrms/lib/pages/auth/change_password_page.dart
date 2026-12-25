import 'package:flutter/material.dart';

import '../../services/auth_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../utils/safe_state.dart';
import '../../widgets/app_header.dart';
import '../../widgets/app_lock_tile.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/stitch_background.dart';

/// Security: the app lock and the account password.
class ChangePasswordPage extends StatefulWidget {
  const ChangePasswordPage({super.key});

  @override
  State<ChangePasswordPage> createState() => _ChangePasswordPageState();
}

class _ChangePasswordPageState extends State<ChangePasswordPage> with SafeState {
  final _form = GlobalKey<FormState>();
  final _old = TextEditingController();
  final _new = TextEditingController();
  final _again = TextEditingController();
  bool _busy = false;
  bool _show = false;
  String? _error;

  @override
  void dispose() {
    _old.dispose();
    _new.dispose();
    _again.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    final r = await AuthService.changePassword(oldPassword: _old.text, newPassword: _new.text, confirmPassword: _again.text);
    if (!mounted) return;
    if (r.success) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Password changed')));
      Navigator.pop(context);
      return;
    }
    final m = r.message ?? '';
    setState(() {
      _busy = false;
      _error = m.isEmpty || m.startsWith('Network error') ? 'Could not change your password. Check your connection and try again.' : m;
    });
  }

  Widget _field(TextEditingController c, String label, String? Function(String v) check, {String? help, bool last = false}) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: TextFormField(
          controller: c,
          obscureText: !_show,
          autocorrect: false,
          enableSuggestions: false,
          textInputAction: last ? TextInputAction.done : TextInputAction.next,
          autofillHints: [c == _old ? AutofillHints.password : AutofillHints.newPassword],
          onFieldSubmitted: last ? (_) => _save() : null,
          decoration: InputDecoration(labelText: label, helperText: help, errorMaxLines: 2),
          validator: (v) => check(v ?? ''),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                children: [
                  const AppHeader(title: 'Security', showBackButton: true),
                  const SizedBox(height: 14),
                  const AppLockTile(),
                  const SizedBox(height: 14),
                  GlassCard(
                    padding: const EdgeInsets.all(18),
                    child: Form(
                      key: _form,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text('Change password', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 16),
                          _field(_old, 'Current password', (v) => v.isEmpty ? 'Enter your current password' : null),
                          _field(_new, 'New password', (v) => v.length < 8 ? 'Use at least 8 characters' : (v == _old.text ? 'Choose a password you are not using now' : null), help: 'At least 8 characters'),
                          _field(_again, 'New password again', (v) => v != _new.text ? 'The two new passwords are different' : null, last: true),
                          SwitchListTile(value: _show, onChanged: (v) => setState(() => _show = v), title: const Text('Show passwords'), contentPadding: EdgeInsets.zero),
                          if (_error != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 4, bottom: 4),
                              child: Semantics(liveRegion: true, child: Text(_error!, style: t.bodyMedium?.copyWith(color: AppStitchTheme.danger, fontWeight: FontWeight.w700))),
                            ),
                          const SizedBox(height: 10),
                          BusyButton(label: 'Change password', busy: _busy, onPressed: _save),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
