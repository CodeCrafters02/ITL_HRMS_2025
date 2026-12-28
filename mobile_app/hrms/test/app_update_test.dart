import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/services/app_update.dart';
import 'package:hrms/widgets/offline_bar.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('de.ffuf.in_app_update/methods');
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  var version = 50, available = 2, status = 0;
  Object? refuse;
  Completer<void>? download;
  final calls = <String>[];

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    AppUpdate.reset();
    version = 50;
    available = 2;
    status = 0;
    refuse = download = null;
    calls.clear();
    messenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call.method);
      if (refuse != null) throw refuse!;
      if (call.method == 'startFlexibleUpdate') await download?.future;
      if (call.method != 'checkForUpdate') return null;
      return {
        'updateAvailability': available, 'immediateAllowed': true, 'immediateAllowedPreconditions': <int>[],
        'flexibleAllowed': true, 'flexibleAllowedPreconditions': <int>[], 'availableVersionCode': version,
        'installStatus': status, 'packageName': 'x', 'clientVersionStalenessDays': null, 'updatePriority': 0,
      };
    });
  });

  Future<void> open(WidgetTester t) async {
    t.view.physicalSize = const Size(320, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      builder: (_, child) => MediaQuery.withClampedTextScaling(minScaleFactor: 1.3, child: OfflineFrame(child: child!)),
      home: const Scaffold(body: Text('Page')),
    ));
    await AppUpdate.check();
    await t.pumpAndSettle();
  }

  testWidgets('a waiting update is offered, downloaded and finished with a restart', (t) async {
    download = Completer();
    await open(t);
    expect(find.text('A new version is available'), findsOneWidget);
    expect(find.text('Page'), findsOneWidget);
    await t.tap(find.text('Update'));
    await t.pumpAndSettle();
    expect(find.text('Downloading the update'), findsOneWidget);
    expect(find.text('Update'), findsNothing);
    download!.complete();
    await t.pumpAndSettle();
    await t.tap(find.text('Restart'));
    await t.pump();
    expect(calls, ['checkForUpdate', 'startFlexibleUpdate', 'completeFlexibleUpdate']);
  });

  testWidgets('later hides it for a day, but not for a newer version', (t) async {
    await open(t);
    await t.tap(find.byIcon(Icons.close_rounded));
    await t.pumpAndSettle();
    expect(find.text('Update'), findsNothing);
    AppUpdate.reset();
    await AppUpdate.check();
    expect(AppUpdate.step.value, UpdateStep.none);
    AppUpdate.reset();
    version = 51;
    await AppUpdate.check();
    expect(AppUpdate.step.value, UpdateStep.offered);
    SharedPreferences.setMockInitialValues({'update_later': '51|${DateTime.now().subtract(const Duration(hours: 25)).toIso8601String()}'});
    AppUpdate.reset();
    await AppUpdate.check();
    expect(AppUpdate.step.value, UpdateStep.offered);
  });

  testWidgets('nothing shows when up to date or not installed from the store', (t) async {
    available = 1;
    await open(t);
    expect(AppUpdate.step.value, UpdateStep.none);
    AppUpdate.reset();
    refuse = PlatformException(code: 'TASK_FAILURE');
    await AppUpdate.check();
    expect(AppUpdate.step.value, UpdateStep.none);
  });

  testWidgets('an update already downloaded only needs a restart', (t) async {
    status = 11;
    await open(t);
    expect(find.text('Restart'), findsOneWidget);
  });

  testWidgets('saying no to Google counts as later', (t) async {
    await open(t);
    refuse = PlatformException(code: 'USER_DENIED_UPDATE');
    await t.tap(find.text('Update'));
    await t.pumpAndSettle();
    expect(AppUpdate.step.value, UpdateStep.none);
  });
}
