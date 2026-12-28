import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
import 'package:hrms/theme/app_stitch_theme.dart';
import 'package:hrms/widgets/offline_bar.dart';
import 'package:hrms/widgets/offline_view.dart';
import 'package:hrms/widgets/page_reload.dart';
import 'package:hrms/widgets/page_states.dart';
import 'package:hrms/widgets/people_mark.dart';
import 'package:hrms/widgets/request_steps.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Opened extends StatefulWidget {
  const _Opened(this.onOpen);
  final VoidCallback onOpen;
  @override
  State<_Opened> createState() => _OpenedState();
}

class _OpenedState extends State<_Opened> {
  @override
  void initState() {
    super.initState();
    widget.onOpen();
  }

  @override
  Widget build(BuildContext context) => const Align(alignment: Alignment.topLeft, heightFactor: 1, child: Text('page'));
}

String bearer(int user) => 'Bearer x.${base64Url.encode(utf8.encode('{"user_id":$user}'))}.y';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var up = true, calls = 0;
  late SavingClient app;
  final leave = Uri.parse('http://hr.test/leave/');

  setUpAll(() async {
    final font = FontLoader('Nunito');
    for (final w in const [400, 600, 700, 800, 900]) {
      font.addFont(rootBundle.load('assets/fonts/Nunito-$w.ttf'));
    }
    await font.load();
  });
  setUp(() async {
    SharedPreferences.setMockInitialValues({'username': 'a@b.c'});
    dotenv.loadFromString(envString: 'API_BASE_URL=http://hr.test');
    Net.reset();
    Net.rests = const [];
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
      await Net.check();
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
    test('a short break is not called offline, a real one is', () async {
      Net.rests = const [Duration(milliseconds: 20), Duration(milliseconds: 20)];
      var fails = 2, asked = 0;
      Net.probe = () async {
        asked++;
        if (fails-- > 0) throw http.ClientException('Failed host lookup');
      };
      Net.lost('x');
      await Future<void>.delayed(const Duration(milliseconds: 150));
      expect((asked, Net.link.value), (3, Link.online));
      fails = 3;
      await Net.check();
      expect(Net.link.value, Link.offline);
    });
    test('a dropped connection is tried once more before the page fails', () async {
      var n = 0;
      final c = SavingClient(MockClient((r) async => ++n == 1 ? throw http.ClientException('Connection closed') : http.Response('{}', 200)));
      expect((await c.get(leave, headers: {'Authorization': bearer(1)})).statusCode, 200);
      expect((n, Net.link.value), (2, Link.online));
    });
    test('failures in the background say nothing, and pages load again on return', () async {
      final before = Net.reloads.value;
      Net.away();
      up = false;
      Net.lost('x', shown: DateTime.now());
      await pumpEventQueue();
      expect(Net.link.value, Link.online);
      up = true;
      Net.here();
      await pumpEventQueue();
      expect((Net.link.value, Net.reloads.value, Net.savedAt.value), (Link.online, before + 1, null));
    });
    test('one slow page does not start again and again', () async {
      final before = Net.reloads.value;
      for (var i = 0; i < 4; i++) {
        Net.lost('x', shown: DateTime.now());
        await pumpEventQueue();
      }
      expect((Net.reloads.value, Net.returned.value), (before + 1, Back.old));
    });

    Future<void> open(WidgetTester t, Widget page) async {
      t.view.physicalSize = const Size(320, 640);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(
        builder: (_, c) => MediaQuery.withClampedTextScaling(minScaleFactor: 1.3, child: OfflineFrame(child: c!)),
        home: Scaffold(body: page),
      ));
    }

    Future<void> settle(WidgetTester t) async {
      for (var i = 0; i < 4; i++) {
        await t.pump(const Duration(milliseconds: 200));
      }
    }

    testWidgets('the offline page opens by itself and leads back to the same page', (t) async {
      var opened = 0;
      await open(t, PageReload(child: _Opened(() => opened++)));
      expect((t.getTopLeft(find.text('page')).dy, find.byType(OfflineView).evaluate().length), (0, 0));
      up = false;
      Net.lost('x', shown: DateTime.now());
      await settle(t);
      expect(find.byType(OfflineView).hitTestable(), findsOneWidget);
      expect(find.text('page').hitTestable(), findsNothing);
      await t.tap(find.text('Go to current page'));
      await settle(t);
      expect((find.byType(OfflineView).evaluate().length, opened), (0, 1));
      expect(find.text('page').hitTestable(), findsOneWidget);
      expect(t.getTopLeft(find.text('page')).dy, greaterThan(30));
      // Still offline a few checks later: it does not open again.
      await t.pump(const Duration(seconds: 11));
      await settle(t);
      expect(find.byType(OfflineView), findsNothing);
      await t.tap(find.textContaining('You are offline. Saved'));
      await settle(t);
      up = true;
      await t.tap(find.text('Try again'));
      await settle(t);
      expect((opened, find.text('You are back online').evaluate().length), (2, 1));
      await t.pump(const Duration(seconds: 5));
      await settle(t);
      expect(find.text('You are back online'), findsNothing);
      up = false;
      Net.lost('x');
      await settle(t);
      expect(find.byType(OfflineView), findsOneWidget);
      Net.reset();
      await t.pump(const Duration(seconds: 2));
    });
    testWidgets('the offline page closes by itself when the connection returns', (t) async {
      var opened = 0;
      await open(t, PageReload(child: _Opened(() => opened++)));
      up = false;
      Net.lost('x');
      await settle(t);
      up = true;
      await t.tap(find.text('Try again'));
      await t.pump(const Duration(milliseconds: 300));
      await t.pump(const Duration(milliseconds: 300));
      expect(find.descendant(of: find.byType(OfflineView), matching: find.text('You are back online')), findsOneWidget);
      expect(find.text('Go to current page').hitTestable(), findsNothing);
      await t.pump(const Duration(seconds: 1));
      await settle(t);
      expect((find.byType(OfflineView).evaluate().length, find.text('You are back online').evaluate().length, opened), (0, 0, 2));
      expect(t.getTopLeft(find.text('page')).dy, 0);
      Net.reset();
    });
    testWidgets('typed text is kept until the person taps Reload', (t) async {
      var opened = 0;
      await open(t, PageReload(child: Column(children: [_Opened(() => opened++), const TextField()])));
      await t.enterText(find.byType(TextField), 'my reason');
      up = false;
      Net.lost('x', shown: DateTime.now());
      await settle(t);
      expect(find.byType(OfflineView), findsNothing);
      up = true;
      await t.tap(find.text('Try again'));
      await settle(t);
      expect((opened, find.text('my reason').evaluate().length), (1, 1));
      await t.tap(find.text('Reload'));
      await settle(t);
      expect((opened, find.text('my reason').evaluate().length), (2, 0));
      Net.reset();
    });
    testWidgets('a page under another one loads again when it is back in front', (t) async {
      var opened = 0;
      await open(t, PageReload(child: _Opened(() => opened++)));
      final nav = t.state<NavigatorState>(find.byType(Navigator));
      nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('form'))));
      await settle(t);
      up = false;
      Net.lost('x');
      await settle(t);
      up = true;
      await Net.check();
      await settle(t);
      expect(opened, 1);
      nav.pop();
      await settle(t);
      await settle(t);
      expect(opened, 2);
      Net.reset();
    });
    for (final size in const [Size(280, 653), Size(320, 568), Size(412, 915), Size(568, 320), Size(844, 390), Size(800, 1280), Size(1280, 800)]) {
      for (final scale in const [1.0, 2.0]) {
        testWidgets('offline page and card fit $size at text $scale', (t) async {
          t.view.physicalSize = size;
          t.view.devicePixelRatio = 1;
          addTearDown(t.view.reset);
          up = false;
          await t.pumpWidget(MaterialApp(
            theme: AppStitchTheme.lightTheme(),
            builder: (_, c) => MediaQuery.withClampedTextScaling(minScaleFactor: scale, child: OfflineFrame(child: c!)),
            home: Scaffold(body: EmptyState.error(onAction: () {})),
          ));
          Net.lost('x', shown: DateTime.now());
          await settle(t);
          final mine = find.byType(OfflineView).hitTestable();
          final page = find.widgetWithText(ElevatedButton, 'Go to current page');
          if (scale == 1 && size.height > 330) expect(t.getBottomLeft(find.widgetWithText(TextButton, 'Try again')).dy, lessThanOrEqualTo(size.height));
          await t.ensureVisible(page);
          await t.pump();
          await t.tap(page);
          await settle(t);
          expect(mine, findsOneWidget);
          expect(find.byType(OfflineArt), findsOneWidget);
          if (scale == 1) expect(t.getBottomLeft(find.widgetWithText(ElevatedButton, 'Try again')).dy, lessThanOrEqualTo(size.height));
          await t.tap(find.textContaining('You are offline').first);
          await settle(t);
          await t.ensureVisible(find.widgetWithText(ElevatedButton, 'Try again'));
          expect(t.takeException(), isNull);
          Net.reset();
        });
      }
    }
    testWidgets('a page with nothing saved shows the offline page and tries again by itself', (t) async {
      var loads = 0;
      await open(t, EmptyState.error(title: 'Could not load your leave', onAction: () => loads++));
      expect(find.text('Could not load your leave'), findsOneWidget);
      up = false;
      Net.lost('x');
      await settle(t);
      await t.tap(find.text('Go to current page'));
      await settle(t);
      expect(find.byType(OfflineView), findsOneWidget);
      expect(find.text('Could not load your leave'), findsNothing);
      expect(find.text('Try again'), findsOneWidget);
      expect(t.takeException(), isNull);
      up = true;
      await t.pump(const Duration(seconds: 5));
      await settle(t);
      expect((loads, find.byType(OfflineView).evaluate().length), (1, 0));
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
