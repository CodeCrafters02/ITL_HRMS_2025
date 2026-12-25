import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../constants/app_pages.dart';
import 'storage_service.dart';

/// The pages an employee picked for quick access. Kept on the phone, for each person who signs in on it.
class QuickLinks {
  QuickLinks._();

  static const most = 8;

  /// Null until the person has chosen; each screen then shows its usual links.
  static final chosen = ValueNotifier<List<String>?>(null);

  static Future<String> _key() async => 'quick_links_${(await StorageService.getUsername())?.toLowerCase() ?? ''}';

  static Future<void> load() async {
    final saved = (await SharedPreferences.getInstance()).getStringList(await _key());
    final known = saved?.where((p) => AppPage.at(p) != null).toList();
    chosen.value = known == null || known.isEmpty ? null : known;
  }

  static Future<void> save(List<String> paths) async {
    chosen.value = [...paths];
    await (await SharedPreferences.getInstance()).setStringList(await _key(), paths);
  }

  static List<AppPage> pages(List<String> usual) => [for (final p in chosen.value ?? usual) ?AppPage.at(p)];
}
