import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config/api_config.dart';
import '../theme/brand.dart';
import 'auth_service.dart';
import 'storage_service.dart';

/// Loads the colours, name and logo the company's admin chose.
class BrandService {
  BrandService._();
  static Future<void>? _busy;

  static Future<void> refresh() => _busy ??= _load().whenComplete(() => _busy = null);

  static Future<void> _load() async {
    try {
      if (await StorageService.isDemoMode()) return;
      Future<http.Response> ask() async =>
          http.get(Uri.parse('${ApiConfig.baseUrl}/app/company-branding/'), headers: ApiConfig.getAuthHeaders(await StorageService.getAccessToken() ?? '')).timeout(const Duration(seconds: 12));
      if (!await StorageService.isLoggedIn()) return;
      var r = await ask();
      if (r.statusCode == 401 && (await AuthService.refreshToken()).success) r = await ask();
      // Signed out while it was loading: keep the Innovyx look.
      if (r.statusCode != 200 || !await StorageService.isLoggedIn()) return;
      final data = jsonDecode(utf8.decode(r.bodyBytes));
      if (data is Map<String, dynamic>) await Brand.save(data);
    } catch (_) {
      // Offline: the look from last time stays.
    }
  }

  /// Right after signing in: wait a moment so the first page opens in the company's colours.
  static Future<void> beforeFirstPage() => refresh().timeout(const Duration(seconds: 3), onTimeout: () {});
}
