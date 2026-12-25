import 'package:flutter/material.dart';

import '../services/biometric_service.dart';
import '../theme/app_stitch_theme.dart';
import 'glass_card.dart';
import 'sheet_shell.dart';
import 'status_pill.dart';
import 'stitch_background.dart';

class BiometricUnlockGate extends StatefulWidget {
  const BiometricUnlockGate({super.key, required this.child, required this.onSignInAgain});

  final Widget child;
  final VoidCallback onSignInAgain;

  @override
  State<BiometricUnlockGate> createState() => _BiometricUnlockGateState();
}

class _BiometricUnlockGateState extends State<BiometricUnlockGate> {
  bool _busy = false;
  bool _open = false;
  UnlockResult? _last;
  String? _ways;

  @override
  void initState() {
    super.initState();
    BiometricService.waysToUnlock().then((w) {
      if (mounted) setState(() => _ways = w);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
  }

  Future<void> _unlock() async {
    if (!mounted || _busy) return;
    setState(() => _busy = true);
    final result = await BiometricService.unlock();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _last = result;
      _open = result == UnlockResult.unlocked;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_open) return widget.child;
    final t = Theme.of(context).textTheme;
    final noLock = _last == UnlockResult.noScreenLock;
    final message = switch (_last) {
      UnlockResult.noScreenLock => 'This phone no longer has a screen lock, so sign in again to continue.',
      UnlockResult.tooManyTries => 'Too many tries. Lock your phone, open it with its password, then try again.',
      _ => _ways == null ? 'Unlock to continue.' : 'Use your $_ways.',
    };
    return Scaffold(
      body: StitchBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 380),
                child: GlassCard(
                  padding: const EdgeInsets.fromLTRB(24, 32, 24, 16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Center(child: IconTile(Icons.lock_rounded, size: 76)),
                      const SizedBox(height: 22),
                      Text('People Suite is locked', textAlign: TextAlign.center, style: t.headlineSmall?.copyWith(fontWeight: FontWeight.w900)),
                      const SizedBox(height: 8),
                      Semantics(
                        liveRegion: true,
                        child: Text(message, textAlign: TextAlign.center, style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, height: 1.45)),
                      ),
                      const SizedBox(height: 26),
                      if (noLock)
                        ElevatedButton(onPressed: widget.onSignInAgain, child: const Text('Sign in again'))
                      else ...[
                        BusyButton(label: 'Unlock', busy: _busy, onPressed: _unlock),
                        const SizedBox(height: 6),
                        TextButton(onPressed: widget.onSignInAgain, child: const Text('Sign in again instead')),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
