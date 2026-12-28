import 'dart:async';
import 'dart:convert';
import 'dart:io' show Directory, File, SocketException;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import '../config/api_config.dart';

enum Link { online, offline, unreachable }

/// After the connection returned: pages were loaded again, one waits because of typed text, or one may be out of date.
enum Back { no, done, waiting, old }

/// Whether the app can reach the server, and how old the information on the screen is.
class Net {
  Net._();

  static final link = ValueNotifier(Link.online);

  /// When the saved information on the screen was loaded. Null while everything is fresh.
  static final savedAt = ValueNotifier<DateTime?>(null);

  /// What to say after the connection returned.
  static final returned = ValueNotifier(Back.no);

  /// True while the server is being asked whether it is there.
  static final checking = ValueNotifier(false);

  /// Goes up when open pages should load again.
  static final reloads = ValueNotifier(0);

  /// Goes up when anything that failed to load should try again.
  static final retries = ValueNotifier(0);

  /// The person tapped Reload, so typed text no longer holds a page back.
  static bool asked = false;

  /// Set by a page that did not reload because something is typed on it.
  static bool held = false;

  static bool _missed = false, _asking = false, _away = false;
  static Timer? _again, _hide;
  static DateTime? _quietly;

  /// Rests between the questions before the app says there is no connection.
  @visibleForTesting
  static List<Duration> rests = _rests;
  static const _rests = [Duration(seconds: 1), Duration(seconds: 2)];

  /// How to ask the server for a sign of life. Any answer counts.
  static Future<void> Function() probe = _ask;

  static Future<void> _ask() async {
    final c = http.Client();
    try {
      await c.get(Uri.parse(ApiConfig.tokenRefreshUrl)).timeout(const Duration(seconds: 8));
    } finally {
      c.close();
    }
  }

  static void lost(Object error, {DateTime? shown}) {
    _missed = true;
    if (shown != null) savedAt.value = shown;
    if (link.value == Link.online) check();
  }

  /// The app went to the background. Phones cut its connection there, which says nothing about the internet.
  static void away() {
    _away = true;
    _again?.cancel();
    _again = null;
  }

  static void here() {
    _away = false;
    if (_missed || link.value != Link.online) check();
  }

  /// Requests fail by accident when a phone wakes up or changes network, so the server is asked a few times before saying anything.
  static Future<void> check() async {
    if (_asking || _away) return;
    _asking = checking.value = true;
    final rest = link.value == Link.online ? rests : const <Duration>[];
    Object? problem;
    for (var i = 0; i <= rest.length && !_away; i++) {
      if (i > 0) await Future<void>.delayed(rest[i - 1]);
      try {
        await probe();
        problem = null;
        break;
      } catch (e) {
        problem = e;
      }
    }
    _asking = checking.value = false;
    if (problem == null) return reached();
    _missed = true;
    if (_away) return;
    link.value = _kind(problem);
    returned.value = Back.no;
    _again ??= Timer.periodic(const Duration(seconds: 5), (_) => check());
  }

  static Link _kind(Object e) {
    final s = '$e';
    return kIsWeb || s.contains('Failed host lookup') || s.contains('Network is unreachable') ? Link.offline : Link.unreachable;
  }

  static void reached() {
    if (_asking) return;
    final was = link.value != Link.online, missed = _missed, old = savedAt.value != null;
    link.value = Link.online;
    _again?.cancel();
    _again = null;
    _missed = false;
    if (!missed && !was) return;
    // A single slow page must not start again and again.
    final now = DateTime.now();
    final often = !was && _quietly != null && now.difference(_quietly!) < const Duration(minutes: 5);
    if (often) {
      if (old) _say(Back.old);
      return;
    }
    if (!was) _quietly = now;
    held = false;
    if (was || old) {
      savedAt.value = null;
      reloads.value++;
    }
    retries.value++;
    if (held) {
      _say(was ? Back.waiting : Back.old);
    } else if (was) {
      _say(Back.done);
    }
  }

  static void _say(Back what) {
    returned.value = what;
    _hide?.cancel();
    _hide = Timer(Duration(seconds: what == Back.done ? 4 : 20), forget);
  }

  static void forget() {
    _hide?.cancel();
    returned.value = Back.no;
    if (link.value == Link.online) savedAt.value = null;
  }

  static void reload() {
    forget();
    asked = true;
    reloads.value++;
    asked = false;
  }

  @visibleForTesting
  static void reset() {
    _again?.cancel();
    _hide?.cancel();
    _again = _hide = null;
    _missed = _asking = _away = asked = held = checking.value = false;
    _quietly = null;
    rests = _rests;
    link.value = Link.online;
    savedAt.value = null;
    returned.value = Back.no;
    probe = _ask;
  }
}

class _Saved {
  const _Saved(this.who, this.url, this.at, this.body);
  final String who, url, body;
  final DateTime at;
}

/// The last answers of the server, kept in the app's private cache folder for a week and removed at log out.
class SavedAnswers {
  SavedAnswers._();

  static const _keepFor = Duration(days: 7), _most = 120, _largest = 600 * 1024;
  static final Map<String, _Saved> _memory = {};
  static int _round = 0;

  /// Changes at log out, so an answer that arrives later is not kept.
  static int get round => _round;

  @visibleForTesting
  static Future<Directory> Function() place = getApplicationCacheDirectory;

  @visibleForTesting
  static void restart() => _memory.clear();

  static Future<Directory?> _folder() async {
    if (kIsWeb) return null;
    try {
      return await Directory('${(await place()).path}/answers').create(recursive: true);
    } catch (_) {
      return null;
    }
  }

  static String _name(String who, String url) {
    var a = 0x811c9dc5, b = 5381;
    for (final c in '$who $url'.codeUnits) {
      a = ((a ^ c) * 0x01000193) & 0xFFFFFFFF;
      b = (b * 33 + c) & 0xFFFFFFFF;
    }
    return '${a.toRadixString(16)}_${b.toRadixString(16)}';
  }

  static Future<_Saved?> read(String who, String url) async {
    final name = _name(who, url);
    var s = _memory[name];
    if (s == null) {
      try {
        final f = File('${(await _folder())!.path}/$name');
        final j = jsonDecode(await f.readAsString()) as Map<String, dynamic>;
        s = _Saved(j['who'], j['url'], DateTime.fromMillisecondsSinceEpoch(j['at']), j['body']);
      } catch (_) {
        return null;
      }
    }
    return s.who == who && s.url == url && DateTime.now().difference(s.at) < _keepFor ? s : null;
  }

  static Future<void> write(String who, String url, String body, int round) async {
    if (round != _round || body.length > _largest) return;
    final name = _name(who, url);
    final old = _memory[name], now = DateTime.now();
    _memory[name] = _Saved(who, url, now, body);
    if (_memory.length > _most) _memory.remove(_memory.keys.first);
    // Pages that ask every few seconds should not wear out the storage.
    if (old != null && old.body == body && now.difference(old.at) < const Duration(minutes: 1)) return;
    try {
      final folder = await _folder();
      if (folder == null || round != _round) return;
      final f = File('${folder.path}/$name');
      await f.writeAsString(jsonEncode({'who': who, 'url': url, 'at': now.millisecondsSinceEpoch, 'body': body}));
      if (round != _round && await f.exists()) await f.delete();
    } catch (_) {}
  }

  static Future<void> clear() async {
    _round++;
    _memory.clear();
    try {
      final folder = await _folder();
      if (folder != null) await folder.delete(recursive: true);
    } catch (_) {}
  }

  /// Removes what is too old or too much. Called once when the app starts.
  static Future<void> tidy() async {
    try {
      final files = [
        await for (final f in (await _folder())!.list())
          if (f is File) (f, (await f.stat()).modified),
      ]..sort((a, b) => b.$2.compareTo(a.$2));
      for (final (i, (f, at)) in files.indexed) {
        if (i >= _most || DateTime.now().difference(at) > _keepFor) await f.delete();
      }
    } catch (_) {}
  }
}

/// Carries every request of the app. Lists and pages that were loaded before still open without a connection.
class SavingClient extends http.BaseClient {
  SavingClient(this._inner);
  final http.Client _inner;

  /// Live state that would mislead when it is old, and anything about signing in.
  static final _never = RegExp(r'presence|token|login|sso|otp|password|geofence|location');

  static String? _who(Map<String, String> headers) {
    try {
      final jwt = (headers['Authorization'] ?? headers['authorization'])!.split(' ').last.split('.');
      return '${(jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(jwt[1])))) as Map)['user_id'] ?? (throw '')}';
    } catch (_) {
      return null;
    }
  }

  Future<(http.StreamedResponse, Uint8List)> _load(http.BaseRequest request) async {
    final r = await _inner.send(request);
    return (r, await r.stream.toBytes());
  }

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (request.url.host != Uri.parse(ApiConfig.baseUrl).host) return _inner.send(request);
    final url = '${request.url}';
    final who = request.method == 'GET' && !_never.hasMatch(request.url.path) ? _who(request.headers) : null;
    final round = SavedAnswers.round;
    final saved = who == null ? null : await SavedAnswers.read(who, url);
    try {
      if (who == null) {
        final r = await _inner.send(request);
        Net.reached();
        return r;
      }
      final (r, bytes) = await () async {
        try {
          return await _load(request);
        } on Exception catch (e) {
          // The phone may have dropped an idle connection, so a page is asked for once more.
          if (Net.link.value != Link.online || (e is! http.ClientException && e is! SocketException)) rethrow;
          await Future<void>.delayed(const Duration(milliseconds: 500));
          return _load(http.Request('GET', request.url)..headers.addAll(request.headers));
        }
      }()
          .timeout(saved == null ? const Duration(minutes: 5) : Duration(seconds: Net.link.value == Link.online ? 20 : 4));
      Net.reached();
      if (r.statusCode == 200 && (r.headers['content-type'] ?? '').contains('json')) {
        unawaited(SavedAnswers.write(who, url, utf8.decode(bytes, allowMalformed: true), round));
      }
      return http.StreamedResponse(Stream.value(bytes), r.statusCode, contentLength: bytes.length, request: request, headers: r.headers, isRedirect: r.isRedirect, reasonPhrase: r.reasonPhrase);
    } catch (e) {
      if (e is! http.ClientException && e is! SocketException && e is! TimeoutException) rethrow;
      if (saved == null || round != SavedAnswers.round) {
        Net.lost(e);
        rethrow;
      }
      Net.lost(e, shown: saved.at);
      final bytes = utf8.encode(saved.body);
      return http.StreamedResponse(Stream.value(bytes), 200, contentLength: bytes.length, request: request, headers: const {'content-type': 'application/json; charset=utf-8'});
    }
  }

  @override
  void close() => _inner.close();
}
