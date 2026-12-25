import 'dart:async';

import 'app_entry.dart';
import 'net.dart';
import 'quick_links.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../theme/brand.dart';

class StorageService {
  static const String _accessTokenKey = 'access_token';
  static const String _refreshTokenKey = 'refresh_token';
  static const String _userRoleKey = 'user_role';
  static const String _usernameKey = 'username';
  static const String _userEmailKey = 'user_email';
  static const String _firstNameKey = 'first_name';
  static const String _lastNameKey = 'last_name';
  static const String _biometricEnabledKey = 'biometric_enabled';
  static const String _isDemoModeKey = 'is_demo_mode';

  // The signed-in token, kept in memory so images can send it: private files (photos, chat images...)
  // open only for a signed-in user.
  static String? _cachedAccessToken;

  /// Headers for loading a private file (photo, attachment) from the HRMS.
  static Map<String, String>? get fileHeaders {
    final token = _cachedAccessToken;
    return token == null || token.isEmpty ? null : {'Authorization': 'Bearer $token'};
  }

  /// Load the stored token into memory - call once at startup.
  static Future<void> warmUp() async {
    if ((await getAccessToken() ?? '').isNotEmpty) await Brand.restore();
  }

  // Save tokens after login
  static Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
    required String role,
    String? username,
    String? userEmail,
    String? firstName,
    String? lastName,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_accessTokenKey, accessToken);
    _cachedAccessToken = accessToken;
    await prefs.setString(_refreshTokenKey, refreshToken);
    await prefs.setString(_userRoleKey, role);
    if (username != null) {
      await prefs.setString(_usernameKey, username);
    }
    if (userEmail != null) {
      await prefs.setString(_userEmailKey, userEmail);
    }
    if (firstName != null) {
      await prefs.setString(_firstNameKey, firstName);
    }
    if (lastName != null) {
      await prefs.setString(_lastNameKey, lastName);
    }
  }

  // Get access token
  static Future<String?> getAccessToken() async {
    final prefs = await SharedPreferences.getInstance();
    _cachedAccessToken = prefs.getString(_accessTokenKey);
    return _cachedAccessToken;
  }

  // Get refresh token
  static Future<String?> getRefreshToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_refreshTokenKey);
  }

  // Get user role
  static Future<String?> getUserRole() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_userRoleKey);
  }

  // Get username
  static Future<String?> getUsername() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_usernameKey);
  }

  static Future<String?> getUserEmail() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_userEmailKey);
  }

  static Future<String?> getFirstName() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_firstNameKey);
  }

  static Future<String?> getLastName() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_lastNameKey);
  }

  static Future<void> setBiometricEnabled(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    if (enabled) {
      await prefs.setBool(_biometricEnabledKey, true);
    } else {
      await prefs.remove(_biometricEnabledKey);
    }
  }

  static Future<bool> isBiometricEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_biometricEnabledKey) ?? false;
  }

  // Demo mode methods
  static Future<void> setDemoMode(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_isDemoModeKey, enabled);
  }

  static Future<bool> isDemoMode() async {
    // Returns true if the app is currently in Demo Mode
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_isDemoModeKey) ?? false;
  }

  // Check if user is logged in
  static Future<bool> isLoggedIn() async {
    final token = await getAccessToken();
    return token != null && token.isNotEmpty;
  }

  // Clear all stored data (logout)
  static Future<void> clearAll() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_accessTokenKey);
    _cachedAccessToken = null;
    await prefs.remove(_refreshTokenKey);
    await prefs.remove(_userRoleKey);
    await prefs.remove(_usernameKey);
    await prefs.remove(_userEmailKey);
    await prefs.remove(_firstNameKey);
    await prefs.remove(_lastNameKey);
    await prefs.remove(_biometricEnabledKey);
    await prefs.remove(_isDemoModeKey);
    await Brand.clear();
    await SavedAnswers.clear();
    QuickLinks.chosen.value = null;
    unawaited(AppEntry.signedOut());
  }
}
