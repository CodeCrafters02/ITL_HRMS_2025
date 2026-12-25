import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/error_codes.dart' as codes;
import 'package:local_auth/local_auth.dart';

import 'storage_service.dart';

enum UnlockResult { unlocked, cancelled, tooManyTries, noScreenLock }

/// Opens the app with whatever unlocks the phone: fingerprint, face, or its PIN, pattern or password.
class BiometricService {
  BiometricService._();

  @visibleForTesting
  static LocalAuthentication auth = LocalAuthentication();

  /// True when the phone has a screen lock of any kind.
  static Future<bool> canLock() async {
    if (kIsWeb) return false;
    try {
      return await auth.isDeviceSupported();
    } catch (_) {
      return false;
    }
  }

  /// "fingerprint, face or phone password", in the words of this phone.
  static Future<String> waysToUnlock() async {
    final apple = defaultTargetPlatform == TargetPlatform.iOS;
    final password = apple ? 'phone passcode' : 'phone PIN, pattern or password';
    try {
      final found = await auth.getAvailableBiometrics();
      if (found.isEmpty) return password;
      if (apple) return found.contains(BiometricType.face) ? 'Face ID or $password' : 'Touch ID or $password';
      return 'fingerprint, face, or $password';
    } catch (_) {
      return password;
    }
  }

  static Future<UnlockResult> unlock({String reason = 'Open People Suite'}) async {
    try {
      final ok = await auth.authenticate(
        localizedReason: reason,
        options: const AuthenticationOptions(biometricOnly: false, stickyAuth: true),
      );
      return ok ? UnlockResult.unlocked : UnlockResult.cancelled;
    } on PlatformException catch (e) {
      if (e.code == codes.lockedOut || e.code == codes.permanentlyLockedOut) return UnlockResult.tooManyTries;
      return await canLock() ? UnlockResult.cancelled : UnlockResult.noScreenLock;
    } catch (_) {
      return UnlockResult.cancelled;
    }
  }

  static Future<bool> isEnabled() => StorageService.isBiometricEnabled();
  static Future<void> setEnabled(bool on) => StorageService.setBiometricEnabled(on);
}
