import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/models/dashboard_model.dart';
import 'package:hrms/pages/employee/widgets/working_time_info.dart';

Map<String, dynamic> at(String t, {bool next = false, bool before = false}) => {'time': t, 'next_day': next, 'day_before': before};

void main() {
  testWidgets('night shift hours open and fit a small phone with large text', (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final time = WorkingTime.fromJson({
      'shift': 'Night', 'start': at('22:00'), 'end': at('06:00', next: true),
      'counted_from': at('20:00'), 'counted_until': at('08:00', next: true), 'teams': true, 'grace_minutes': 15,
    }, breakMinutes: 30);
    final progress = DayProgress(state: 'in_progress', workedSeconds: 5400, halfDaySeconds: 14400, fullDaySeconds: 28800, running: false);
    await tester.pumpWidget(MaterialApp(
      builder: (c, child) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: const TextScaler.linear(1.5)), child: child!),
      home: Scaffold(body: WorkingTimeButton(time: time, progress: progress)),
    ));
    await tester.tap(find.text('My working hours'));
    await tester.pumpAndSettle();
    expect(find.text('10:00 pm to 6:00 am the next day'), findsOneWidget);
    expect(find.text('From 8:00 pm to 8:00 am the next day'), findsOneWidget);
    expect(find.text('1h 30m'), findsOneWidget);
    expect(find.text('30m'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('midnight and missing times', () {
    final w = WorkingTime.fromJson({'start': at('00:00'), 'end': at('08:00'), 'counted_from': at('22:00', before: true), 'counted_until': at('00:00', next: true)});
    expect([w.start, w.countedFrom, w.countedUntil], ['12:00 am', '10:00 pm the evening before', 'midnight']);
    expect(WorkingTime.fromJson({}).start, '');
  });
}
