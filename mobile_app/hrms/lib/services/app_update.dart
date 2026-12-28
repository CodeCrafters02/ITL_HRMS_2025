import 'package:flutter/foundation.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

enum UpdateStep { none, offered, downloading, ready }

/// Tells when the Play Store has a newer version that has not been installed by itself yet.
/// Works only for an app installed from the Play Store; anywhere else it stays silent.
class AppUpdate {
  static const _laterKey = 'update_later', _package = 'com.innovyx.peoplesuite';
  static const _pause = Duration(hours: 24), _between = Duration(hours: 6);

  static final step = ValueNotifier(UpdateStep.none);
  static DateTime? _checked;
  static bool _checking = false;
  static int? _version;

  static Future<void> check() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android || _checking || step.value == UpdateStep.ready) return;
    final last = _checked;
    if (step.value != UpdateStep.downloading && last != null && DateTime.now().difference(last) < _between) return;
    _checking = true;
    try {
      final info = await InAppUpdate.checkForUpdate();
      _checked = DateTime.now();
      _version = info.availableVersionCode;
      if (info.installStatus == InstallStatus.downloaded) {
        step.value = UpdateStep.ready;
      } else if (info.installStatus == InstallStatus.downloading || info.installStatus == InstallStatus.pending) {
        step.value = UpdateStep.downloading;
      } else {
        final open = info.updateAvailability == UpdateAvailability.updateAvailable && !await _postponed();
        step.value = open ? UpdateStep.offered : UpdateStep.none;
      }
    } catch (e) {
      debugPrint('No update check: $e');
    } finally {
      _checking = false;
    }
  }

  static Future<bool> _postponed() async {
    final parts = ((await SharedPreferences.getInstance()).getString(_laterKey) ?? '').split('|');
    final at = parts.length == 2 ? DateTime.tryParse(parts[1]) : null;
    return at != null && parts[0] == '$_version' && DateTime.now().difference(at) < _pause;
  }

  /// Google asks once more, downloads while the app stays open, and then the app offers a restart.
  static Future<void> update() async {
    step.value = UpdateStep.downloading;
    try {
      final result = await InAppUpdate.startFlexibleUpdate();
      if (result == AppUpdateResult.success) {
        step.value = UpdateStep.ready;
      } else if (result == AppUpdateResult.userDeniedUpdate) {
        await later();
      } else {
        await _openStore();
      }
    } catch (_) {
      await _openStore();
    }
  }

  static Future<void> _openStore() async {
    step.value = UpdateStep.offered;
    for (final link in ['market://details?id=$_package', 'https://play.google.com/store/apps/details?id=$_package']) {
      try {
        if (await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication)) return;
      } catch (_) {}
    }
  }

  static Future<void> restart() async {
    try {
      await InAppUpdate.completeFlexibleUpdate();
    } catch (_) {
      await _openStore();
    }
  }

  /// Asks again after a day, or as soon as there is an even newer version.
  static Future<void> later() async {
    step.value = UpdateStep.none;
    await (await SharedPreferences.getInstance()).setString(_laterKey, '$_version|${DateTime.now().toIso8601String()}');
  }

  @visibleForTesting
  static void reset() {
    step.value = UpdateStep.none;
    _checked = null;
    _version = null;
    _checking = false;
  }
}
