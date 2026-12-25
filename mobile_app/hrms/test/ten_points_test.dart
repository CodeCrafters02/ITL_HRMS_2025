import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/constants/app_pages.dart';
import 'package:hrms/models/dashboard_model.dart';
import 'package:hrms/models/leave_model.dart';
import 'package:hrms/models/loan_model.dart';
import 'package:hrms/models/reimbursement_model.dart';
import 'package:hrms/services/app_entry.dart';
import 'package:hrms/services/net.dart';
import 'package:hrms/services/quick_links.dart';
import 'package:hrms/widgets/done_tick.dart';
import 'package:hrms/widgets/offline_bar.dart';
import 'package:hrms/widgets/people_mark.dart';
import 'package:hrms/widgets/request_steps.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

String bearer(int user) => 'Bearer x.${base64Url.encode(utf8.encode('{"user_id":$user}'))}.y';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var up = true, calls = 0;
  late SavingClient app;
  final leave = Uri.parse('http://hr.test/leave/');

  setUp(() async {
    SharedPreferences.setMockInitialValues({'username': 'a@b.c'});
    dotenv.loadFromString(envString: 'API_BASE_URL=http://hr.test');
    Net.reset();
    Net.probe = () async => up ? null : throw http.ClientException('Failed host lookup');
    await SavedAnswers.clear();
    up = true;
    calls = 0;
    app = SavingClient(MockClient((r) async {
      calls++;
      if (!up) throw http.ClientException('Failed host lookup');
      return http.Response('{"n":$calls,"who":"é"}', 200, headers: {'content-type': 'application/json; charset=utf-8'});
    }));
  });
  tearDown(Net.reset);

  group('without a connection', () {
    test('shows what was loaded last, and says so', () async {
      final fresh = await app.get(leave, headers: {'Authorization': bearer(1)});
      await pumpEventQueue();
      up = false;
      final old = await app.get(leave, headers: {'Authorization': bearer(1)});
      expect(old.body, fresh.body);
      expect(old.statusCode, 200);
      await pumpEventQueue();
      expect(Net.link.value, Link.offline);
      expect(Net.savedAt.value, isNotNull);
    });
    test('never shows one person the pages of another', () async {
      await app.get(leave, headers: {'Authorization': bearer(1)});
      await pumpEventQueue();
      up = false;
      expect(app.get(leave, headers: {'Authorization': bearer(2)}), throwsA(isA<http.ClientException>()));
      expect(app.get(leave), throwsA(isA<http.ClientException>()));
    });
    test('keeps nothing after log out, not even a late answer', () async {
      final round = SavedAnswers.round;
      await app.get(leave, headers: {'Authorization': bearer(1)});
      await SavedAnswers.clear();
      await SavedAnswers.write('1', '$leave', '{}', round);
      up = false;
      expect(app.get(leave, headers: {'Authorization': bearer(1)}), throwsA(isA<http.ClientException>()));
    });
    test('is still there after the app was closed, until log out', () async {
      final folder = await Directory.systemTemp.createTemp('hrms_saved');
      final usual = SavedAnswers.place;
      SavedAnswers.place = () async => folder;
      addTearDown(() async {
        SavedAnswers.place = usual;
        await folder.delete(recursive: true);
      });
      final fresh = await app.get(leave, headers: {'Authorization': bearer(1)});
      await Future<void>.delayed(const Duration(milliseconds: 300));
      SavedAnswers.restart();
      up = false;
      expect((await app.get(leave, headers: {'Authorization': bearer(1)})).body, fresh.body);
      await SavedAnswers.clear();
      expect(folder.listSync(), isEmpty);
      await expectLater(app.get(leave, headers: {'Authorization': bearer(1)}), throwsA(isA<http.ClientException>()));
    });
    test('sending never pretends to work', () async {
      up = false;
      expect(app.post(leave, headers: {'Authorization': bearer(1)}), throwsA(isA<http.ClientException>()));
    });
    test('live status is not saved', () async {
      final live = Uri.parse('http://hr.test/employee/presence/');
      await app.get(live, headers: {'Authorization': bearer(1)});
      await pumpEventQueue();
      up = false;
      expect(app.get(live, headers: {'Authorization': bearer(1)}), throwsA(isA<http.ClientException>()));
    });
    test('one failed request with a working server says nothing', () async {
      Net.lost('x');
      await pumpEventQueue();
      expect(Net.link.value, Link.online);
    });
    testWidgets('the bar appears, never covers the page, and offers to reload', (t) async {
      t.view.physicalSize = const Size(320, 640);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(
        builder: (_, c) => MediaQuery.withClampedTextScaling(minScaleFactor: 1.3, child: OfflineFrame(child: c!)),
        home: const Scaffold(body: Align(alignment: Alignment.topLeft, child: Text('page'))),
      ));
      expect(t.getTopLeft(find.text('page')).dy, 0);
      up = false;
      Net.lost('x', shown: DateTime.now());
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(find.text('You are offline'), findsOneWidget);
      expect(find.textContaining('still work, as of'), findsOneWidget);
      expect(t.getTopLeft(find.text('page')).dy, greaterThan(40));
      up = true;
      await t.tap(find.text('Try again'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(find.text('You are back online'), findsOneWidget);
      final before = Net.reloads.value;
      await t.tap(find.text('Reload'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(Net.reloads.value, before + 1);
      expect(find.text('You are back online'), findsNothing);
      Net.reset();
    });
  });

  group('search', () {
    List<String> names(String q, {bool m = false}) => [for (final p in AppPage.find(q, manager: m)) p.name];
    test('finds pages by name and by other words', () {
      expect(names('leav').first, 'Leave');
      expect(names('salary'), ['Payslips']);
      expect(names('laptop'), ['Assets']);
      expect(names('book room'), ['Book a room']);
      expect(names('zzz'), isEmpty);
    });
    test('chat goes to Microsoft Teams, with the colleague when there is one', () {
      expect(names('chat'), ['Teams chat']);
      expect(AppPage.at('/employee/chat'), isNull);
      expect(teamsChat(), 'teams.microsoft.com/l/chat/0/0');
      expect(teamsChat(' a+b@c.com '), 'teams.microsoft.com/l/chat/0/0?users=a%2Bb%40c.com');
    });
    test('team pages are only for managers', () {
      expect(names('leave requests'), isEmpty);
      expect(names('leave requests', m: true), ['Leave requests']);
    });
  });

  test('chosen links come back in order, and unknown pages are dropped', () async {
    const usual = ['/employee/profile'];
    await QuickLinks.load();
    expect(QuickLinks.pages(usual).single.name, 'Profile');
    await QuickLinks.save(['/employee/my-tasks', '/gone', '/employee/holidays']);
    QuickLinks.chosen.value = null;
    await QuickLinks.load();
    expect([for (final p in QuickLinks.pages(usual)) p.name], ['My tasks', 'Holidays']);
  });

  group('request steps', () {
    LoanApplication loan(String s, [Map? p]) => LoanApplication.fromJson({'status': s, 'created_at': '2026-12-01T10:00:00Z', 'progress': p});
    List<String> say(List<RequestStep> s) => [for (final x in s) x.label];
    test('follow the real decisions', () {
      expect(say(loanSteps(loan('PENDING'))), ['Sent', 'Waiting for approval', 'Paid out']);
      expect(say(loanSteps(loan('APPROVED', {'paid': false}))), ['Sent', 'Approved', 'Waiting for payment']);
      final paid = loanSteps(loan('APPROVED', {'paid': true, 'paid_on': '2026-12-05', 'decided_on': '2026-12-03'}));
      expect(say(paid), ['Sent', 'Approved', 'Paid out']);
      expect(paid.last.note, '5 Dec 2026');
      expect(say(loanSteps(loan('REJECTED'))), ['Sent', 'Rejected']);
      expect(say(claimSteps(ReimbursementRequest.fromJson({'status': 'approved', 'progress': {'paid': true}}))), ['Sent', 'Approved', 'Paid']);
      final l = leaveSteps(AppliedLeave.fromJson({'status': 'Pending', 'created_at': '2026-12-01', 'reporting_manager_name': 'Asha Rao'}));
      expect(l.last.note, 'With Asha Rao');
      expect(leaveSteps(AppliedLeave.fromJson({'status': 'Pending'})).last.note, 'With HR');
    });
    testWidgets('fit a small phone with large text', (t) async {
      t.view.physicalSize = const Size(300, 900);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      for (final scale in [1.0, 1.3, 2.0]) {
        await t.pumpWidget(MaterialApp(home: Scaffold(body: MediaQuery(data: MediaQueryData(size: const Size(300, 900), textScaler: TextScaler.linear(scale)), child: SingleChildScrollView(child: Column(children: [for (final s in ['PENDING', 'MANAGER_APPROVED', 'APPROVED', 'REJECTED', 'CLEARED']) RequestSteps(loanSteps(loan(s)))]))))));
        expect(t.takeException(), isNull);
      }
    });
  });

  testWidgets('the tick shows, lets taps through and goes away', (t) async {
    var taps = 0;
    await t.pumpWidget(MaterialApp(home: Builder(builder: (c) => GestureDetector(onTap: () { taps++; showDone(c, 'Leave request sent'); }, child: const Scaffold(body: SizedBox.expand())))));
    await t.tapAt(const Offset(400, 300));
    await t.pump();
    await t.pump(const Duration(milliseconds: 700));
    expect(find.text('Leave request sent'), findsOneWidget);
    await t.pump(const Duration(seconds: 3));
    await t.pump();
    expect(find.text('Leave request sent'), findsNothing);
    expect(taps, 1);
  });

  testWidgets('the opening starts with the still mark in the exact middle and then ends', (t) async {
    t.view.physicalSize = const Size(390, 844);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    var done = false;
    await t.pumpWidget(MaterialApp(home: SplashPage(onFinished: () => done = true)));
    final r = t.getRect(find.byType(PeopleMark).first);
    expect(r.width, 160);
    expect(r.center, const Offset(195, 422));
    await t.pump(const Duration(milliseconds: 1950));
    await t.pump(const Duration(milliseconds: 400));
    expect(done, isTrue);
    expect(t.takeException(), isNull);
  });

  test('the home screen widget says what is true', () {
    final now = DateTime(2026, 12, 25, 10);
    DashboardData d(String? i, String? o) => DashboardData.fromJson({'checkin_time': i, 'checkout_time': o});
    expect(AppEntry.words(d(null, null), false, now).button, 'Check in');
    expect(AppEntry.words(d(null, null), true, now).title, 'Teams records your time');
    expect(AppEntry.words(d('09:05:00', null), false, now).title, 'Checked in at 9:05 am');
    final out = AppEntry.words(d('09:05:00', '18:00:00'), false, now);
    expect((out.title, out.until), ('Checked out at 6:00 pm', DateTime(2026, 12, 26)));
    AppEntry.ask('/login');
    expect(AppEntry.wanted.value, isNull);
    AppEntry.ask('/employee/dashboard');
    expect(AppEntry.wanted.value, '/employee/dashboard');
    AppEntry.wanted.value = null;
  });
}
