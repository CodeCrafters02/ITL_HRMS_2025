import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/services/biometric_service.dart';
import 'package:hrms/widgets/app_lock_tile.dart';
import 'package:hrms/widgets/biometric_unlock_gate.dart';
import 'package:local_auth/local_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Phone extends Fake implements LocalAuthentication {
  _Phone({this.secure = true, this.biometrics = const [], this.answer = true, this.error});
  bool secure;
  List<BiometricType> biometrics;
  bool answer;
  String? error;
  AuthenticationOptions? asked;

  @override
  Future<bool> isDeviceSupported() async => secure;
  @override
  Future<List<BiometricType>> getAvailableBiometrics() async => biometrics;
  @override
  Future<bool> authenticate({required String localizedReason, Iterable<Object> authMessages = const [], AuthenticationOptions options = const AuthenticationOptions()}) async {
    asked = options;
    if (error != null) throw PlatformException(code: error!);
    return answer;
  }
}

void main() {
  late _Phone phone;
  var signIn = 0;
  Future<void> open(WidgetTester t, _Phone p) async {
    BiometricService.auth = phone = p;
    signIn = 0;
    await t.pumpWidget(MaterialApp(home: BiometricUnlockGate(onSignInAgain: () => signIn++, child: const Text('inside'))));
    await t.pump();
    await t.pump(const Duration(milliseconds: 50));
  }

  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a phone with only a PIN can open the app', (t) async {
    await open(t, _Phone());
    expect(phone.asked!.biometricOnly, isFalse);
    expect(find.text('inside'), findsOneWidget);
  });

  testWidgets('stays locked when cancelled, opens on a second try', (t) async {
    await open(t, _Phone(answer: false, biometrics: [BiometricType.strong]));
    expect(find.text('inside'), findsNothing);
    expect(find.textContaining('phone PIN, pattern or password'), findsOneWidget);
    phone.answer = true;
    await t.tap(find.text('Unlock'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 50));
    expect(find.text('inside'), findsOneWidget);
  });

  testWidgets('too many tries, or no screen lock, never opens the app', (t) async {
    await open(t, _Phone(error: 'LockedOut'));
    expect(find.text('inside'), findsNothing);
    expect(find.textContaining('Too many tries'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await open(t, _Phone(error: 'NotAvailable', secure: false));
    expect(find.text('inside'), findsNothing);
    await t.tap(find.text('Sign in again'));
    expect(signIn, 1);
  });

  testWidgets('the switch changes only after unlocking', (t) async {
    BiometricService.auth = phone = _Phone(answer: false);
    await t.pumpWidget(const MaterialApp(home: Scaffold(body: AppLockTile())));
    await t.pumpAndSettle();
    await t.tap(find.byType(Switch));
    await t.pumpAndSettle();
    expect(await BiometricService.isEnabled(), isFalse);
    phone.answer = true;
    await t.tap(find.byType(Switch));
    await t.pumpAndSettle();
    expect(await BiometricService.isEnabled(), isTrue);
  });
}
