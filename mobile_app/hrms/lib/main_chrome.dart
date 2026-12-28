// For looking at the app in Chrome on a PC. Phones use main.dart.
//   flutter run -d chrome --web-port 3000 -t lib/main_chrome.dart
// Uses the server in .env. For the server on this PC add: --dart-define=API=http://127.0.0.1:8000 --dart-define=KEY=...
// Microsoft sign-in does not work in a browser, so KEY signs in instead, only with the server on this PC, which makes it (backend folder):
//   python manage.py shell -c "import json,base64; from app.models import UserRegister; from rest_framework_simplejwt.tokens import RefreshToken; u=UserRegister.objects.get(username='NAME'); r=RefreshToken.for_user(u); print(base64.urlsafe_b64encode(json.dumps(dict(a=str(r.access_token),r=str(r),role=u.role,u=u.username,f=u.first_name)).encode()).decode().rstrip('='))"
// Never commit or share a KEY.
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:http/http.dart' as http;

import 'config/env.dart';
import 'main.dart' show MyApp;
import 'services/net.dart';
import 'services/storage_service.dart';

const _api = String.fromEnvironment('API');
const _key = String.fromEnvironment('KEY');

void main() => http.runWithClient(_start, () => SavingClient(http.Client()));

Future<void> _start() async {
  WidgetsFlutterBinding.ensureInitialized();
  await StorageService.warmUp();
  await Env.load();
  if (_api.isNotEmpty) dotenv.env['API_BASE_URL'] = _api;
  if (kDebugMode && _key.isNotEmpty && const {'127.0.0.1', 'localhost'}.contains(Uri.parse(_api).host)) {
    final k = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(_key)))) as Map<String, dynamic>;
    await StorageService.saveTokens(accessToken: k['a'], refreshToken: k['r'], role: k['role'], username: k['u'], firstName: k['f']);
  }
  runApp(const MyApp());
}
