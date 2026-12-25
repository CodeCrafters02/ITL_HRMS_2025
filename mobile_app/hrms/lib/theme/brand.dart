import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The company's look, chosen by its admin on the website under "Branding and theme": three colours, a name and a logo.
/// Every other shade in the app is worked out from the three colours, so any palette stays readable.
class Brand {
  Brand({required Color primary, Color? mid, Color? accent, this.name = '', this.logoUrl})
      : primary = readable(primary),
        mid = mid ?? primary,
        accent = accent ?? Color.lerp(primary, _white, 0.5)!;

  /// What the server sends. A missing or broken colour gives the Innovyx look.
  factory Brand.fromJson(Map<String, dynamic> j) {
    final p = parse(j['theme_primary']);
    final name = '${j['name'] ?? ''}'.trim(), logo = '${j['logo_url'] ?? ''}'.trim();
    return Brand(
      primary: p ?? innovyx.primary,
      mid: p == null ? innovyx.mid : parse(j['theme_mid']),
      accent: p == null ? innovyx.accent : parse(j['theme_accent']),
      name: name,
      logoUrl: logo.isEmpty ? null : logo,
    );
  }

  static const _white = Color(0xFFFFFFFF), _black = Color(0xFF000000);
  static final Brand innovyx = Brand(primary: const Color(0xFF0062E0), mid: const Color(0xFF2563EB), accent: const Color(0xFF38BDF8));

  final Color primary, mid, accent;
  final String name;
  final String? logoUrl;

  static Color _mix(Color a, Color b, double t) => Color.lerp(a, b, t)!;

  /// Darker shade for text on [tint] and the start of gradients.
  late final Color deep = _mix(primary, _black, 0.18);
  late final Color tint = _mix(primary, _white, 0.91);
  late final Color line = _mix(primary, _white, 0.80);
  late final Color page = _mix(primary, _white, 0.955);
  late final Color track = _mix(primary, _white, 0.86);

  /// Companions of [primary] that white text can sit on.
  late final Color second = readable(_mix(mid, accent, 0.35));
  late final Color third = readable(accent);

  late final LinearGradient gradient = LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [deep, primary, readable(_mix(primary, accent, 0.5))]);
  late final Color shadow = _mix(primary, _black, 0.45);

  late final Color _air = _lift(_mix(primary, accent, 0.55));

  /// Very dark palettes are lightened first, or the background would look murky.
  static Color _lift(Color c) {
    for (var i = 0; i < 60 && c.computeLuminance() < 0.24; i++) {
      c = _mix(c, _white, 0.04);
    }
    return c;
  }

  /// The palette as light: 0 is its own colour, 1 is white.
  Color air(double white) => _mix(_air, _white, white);

  @override
  bool operator ==(Object other) => other is Brand && other.primary == primary && other.mid == mid && other.accent == accent && other.name == name && other.logoUrl == logoUrl;
  @override
  int get hashCode => Object.hash(primary, mid, accent, name, logoUrl);

  static Color? parse(Object? hex) {
    final s = '${hex ?? ''}';
    return RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(s) ? Color(0xFF000000 | int.parse(s.substring(1), radix: 16)) : null;
  }

  static double contrastOnWhite(Color c) => 1.05 / (c.computeLuminance() + 0.05);

  /// Darkens a colour until white text on it is easy to read (4.5 to 1).
  static Color readable(Color c) {
    for (var i = 0; i < 60 && contrastOnWhite(c) < 4.5; i++) {
      c = _mix(c, _black, 0.04);
    }
    return c;
  }

  // ---------------------------------------------------------------- the one in use

  static final ValueNotifier<Brand> _live = ValueNotifier(innovyx);
  static Brand get now => _live.value;
  static Listenable get changes => _live;

  static const _key = 'company_brand';

  /// Shows [b] everywhere at once, without closing any page or losing what is typed.
  static void use(Brand b) {
    if (b == _live.value) return;
    _live.value = b;
    void redraw(Element e) {
      e.markNeedsBuild();
      e.visitChildren(redraw);
    }

    WidgetsBinding.instance.addPostFrameCallback((_) => WidgetsBinding.instance.rootElement?.visitChildren(redraw));
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  /// The company's look from last time, so the app opens in its colours.
  static Future<void> restore() async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_key);
      if (raw != null) use(Brand.fromJson(jsonDecode(raw) as Map<String, dynamic>));
    } catch (_) {
      // The Innovyx look is always there.
    }
  }

  static Future<void> save(Map<String, dynamic> json) async {
    use(Brand.fromJson(json));
    await (await SharedPreferences.getInstance()).setString(_key, jsonEncode({for (final k in const ['name', 'logo_url', 'theme_primary', 'theme_mid', 'theme_accent']) k: json[k]}));
  }

  /// Signed out: back to the Innovyx look.
  static Future<void> clear() async {
    use(innovyx);
    await (await SharedPreferences.getInstance()).remove(_key);
  }

  /// First letters of the company, when it has no logo.
  String get initials {
    final words = name.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    return words.take(math.min(2, words.length)).map((w) => w.characters.first.toUpperCase()).join();
  }
}
