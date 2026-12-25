import 'package:flutter/material.dart';

import '../services/biometric_service.dart';
import '../theme/app_stitch_theme.dart';
import 'glass_card.dart';

/// Switch for locking the app. Turning it on or off needs the phone to be unlocked first.
class AppLockTile extends StatefulWidget {
  const AppLockTile({super.key});

  @override
  State<AppLockTile> createState() => _AppLockTileState();
}

class _AppLockTileState extends State<AppLockTile> {
  bool? _on;
  bool _can = false;
  bool _busy = false;
  String _ways = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final on = await BiometricService.isEnabled();
    final can = await BiometricService.canLock();
    final ways = await BiometricService.waysToUnlock();
    if (!mounted) return;
    setState(() {
      _on = on;
      _can = can;
      _ways = ways;
    });
  }

  Future<void> _set(bool on) async {
    setState(() => _busy = true);
    final ok = await BiometricService.unlock(reason: on ? 'Turn on the app lock' : 'Turn off the app lock') == UnlockResult.unlocked;
    if (ok) await BiometricService.setEnabled(on);
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (ok) _on = on;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return GlassCard(
      padding: const EdgeInsets.fromLTRB(16, 6, 8, 10),
      child: SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: _on ?? false,
        onChanged: _on == null || _busy || !_can ? null : _set,
        title: Text('Lock this app', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
        subtitle: Text(
          _on == null ? '' : (_can ? 'Open it with your $_ways.' : 'Set a screen lock on your phone first.'),
          style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant),
        ),
      ),
    );
  }
}
