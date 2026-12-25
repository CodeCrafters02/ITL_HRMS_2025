import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:device_info_plus/device_info_plus.dart';

/// Performance helper to detect low-end devices and optimize UI accordingly
class PerformanceHelper {
  static bool? _isLowEndDevice;
  static bool? _shouldEnableAnimations;
  
  /// Initialize performance detection (call once at app startup)
  static Future<void> initialize() async {
    if (_isLowEndDevice != null) return;
    
    _isLowEndDevice = await _detectLowEndDevice();
    _shouldEnableAnimations = !_isLowEndDevice!;
  }
  
  /// Detect if the current device is low-end based on various factors
  static Future<bool> _detectLowEndDevice() async {
    try {
      // Web is generally not considered low-end for this context
      if (kIsWeb) return false;
      
      final deviceInfo = DeviceInfoPlugin();
      
      if (Platform.isAndroid) {
        final androidInfo = await deviceInfo.androidInfo;
        return androidInfo.isLowRamDevice || androidInfo.version.sdkInt < 26;
      }
      if (Platform.isIOS) {
        // e.g. "iPhone10,3" (iPhone X); the plain model name is only ever "iPhone".
        final iosInfo = await deviceInfo.iosInfo;
        final match = RegExp(r'iphone(\d+),').firstMatch(iosInfo.utsname.machine.toLowerCase());
        final generation = int.tryParse(match?.group(1) ?? '');
        return generation != null && generation < 10;
      }

      return false;
    } catch (e) {
      // Default to enabling everything if detection fails
      return false;
    }
  }
  
  /// Returns true if the device is considered low-end
  static bool get isLowEndDevice => _isLowEndDevice ?? false;
  
  /// Returns true if animations should be enabled
  static bool get enableAnimations => _shouldEnableAnimations ?? true;
  
  /// Returns true if blur effects should be enabled
  static bool get enableBlurEffects => _shouldEnableAnimations ?? true;
  
  /// Returns true if particle animations should be enabled
  static bool get enableParticles => !(_isLowEndDevice ?? false);
  
  /// Get recommended blur sigma (lower for low-end devices)
  static double get recommendedBlurSigma => isLowEndDevice ? 5.0 : 10.0;
  
  /// Get recommended particle count (lower for low-end devices)
  static int get recommendedParticleCount => isLowEndDevice ? 0 : 20;
  
  /// Get recommended polling interval multiplier
  static double get pollingIntervalMultiplier => isLowEndDevice ? 2.0 : 1.0;
}
