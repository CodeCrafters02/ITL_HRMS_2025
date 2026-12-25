import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/services/net.dart';
import 'package:hrms/pages/employee/widgets/week_hours_card.dart';
import 'package:hrms/services/employee_service.dart';
import 'package:hrms/services/storage_service.dart';
import 'package:hrms/theme/app_stitch_theme.dart';
import 'package:hrms/theme/brand.dart';
import 'package:hrms/widgets/company_logo.dart';
import 'package:hrms/widgets/people_mark.dart';
import 'package:hrms/widgets/status_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _palettes = {
  'emerald': ['#047857', '#059669', '#34d399'],
  'indigo': ['#4338ca', '#4f46e5', '#818cf8'],
  'sunset': ['#c2410c', '#ea580c', '#fbbf24'],
  'rose': ['#be123c', '#e11d48', '#fb7185'],
  'teal': ['#0f766e', '#0d9488', '#5eead4'],
  'violet': ['#6d28d9', '#7c3aed', '#c084fc'],
  'crimson': ['#b91c1c', '#dc2626', '#f59e0b'],
  'navy': ['#1e3a8a', '#1d4ed8', '#60a5fa'],
  'slate': ['#334155', '#475569', '#94a3b8'],
  'very light': ['#ffff00', '#fff8a0', '#ffffff'],
  'black': ['#000000', '#111111', '#222222'],
};

Map<String, dynamic> _json(List<String> c, {String name = 'Blue Harbour Ltd'}) => {'name': name, 'logo_url': '', 'theme_primary': c[0], 'theme_mid': c[1], 'theme_accent': c[2]};

double _contrast(Color a, Color b) {
  final x = a.computeLuminance() + 0.05, y = b.computeLuminance() + 0.05;
  return x > y ? x / y : y / x;
}

void main() {
  setUp(() => SavedAnswers.place = () => throw 'no folder in tests');
  setUp(() => SharedPreferences.setMockInitialValues({}));
  tearDown(() => Brand.use(Brand.innovyx));

  for (final MapEntry(:key, :value) in _palettes.entries) {
    testWidgets('the $key palette stays readable', (tester) async {
      final b = Brand.fromJson(_json(value));
      for (final c in [b.primary, b.deep, b.second, b.third, ...b.gradient.colors]) {
        expect(_contrast(c, Colors.white), greaterThanOrEqualTo(4.49));
      }
      // Coloured words on the pale tint, and dark and muted words on every sky tone.
      expect(_contrast(b.deep, b.tint), greaterThanOrEqualTo(4.5));
      for (final sky in [b.air(0.64), b.air(0.82), b.air(0.97), b.page]) {
        expect(_contrast(AppStitchTheme.lightOnSurface, sky), greaterThanOrEqualTo(7));
        expect(_contrast(AppStitchTheme.lightOnSurfaceVariant, sky), greaterThanOrEqualTo(4.5));
      }
    });
  }

  test('no colours, or broken ones, give the Innovyx look', () {
    for (final bad in [null, '', 'blue', '#12', '#12345g', 5]) {
      final b = Brand.fromJson({'name': 'A', 'theme_primary': bad, 'theme_mid': '#ff0000'});
      expect(b.primary, Brand.innovyx.primary);
      expect(b.mid, Brand.innovyx.mid);
    }
  });

  test('initials come from the company name', () {
    expect(Brand.fromJson(_json(_palettes['teal']!)).initials, 'BH');
    expect(Brand.fromJson(_json(_palettes['teal']!, name: ' acme ')).initials, 'A');
    expect(Brand.innovyx.initials, '');
  });

  testWidgets('the look is kept for the next start and dropped at log out', (tester) async {
    await Brand.save(_json(_palettes['teal']!));
    Brand.use(Brand.innovyx);
    await Brand.restore();
    expect(Brand.now.name, 'Blue Harbour Ltd');
    expect(AppStitchTheme.primary, Brand.parse('#0f766e'));
    await StorageService.clearAll();
    expect(Brand.now, Brand.innovyx);
    await Brand.restore();
    expect(Brand.now, Brand.innovyx);
  });

  testWidgets('a new palette repaints open pages and keeps what is typed', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: Column(children: [IconTile(Icons.star), TextField()]))));
    await tester.enterText(find.byType(TextField), 'half a letter');
    Brand.use(Brand.fromJson(_json(_palettes['crimson']!)));
    await tester.pumpAndSettle();
    expect(tester.widget<Icon>(find.byIcon(Icons.star)).color, Brand.parse('#b91c1c'));
    expect(find.text('half a letter'), findsOneWidget);
  });

  testWidgets('the opening plays once and then moves on', (tester) async {
    var done = 0;
    await tester.pumpWidget(MaterialApp(home: SplashPage(onFinished: () => done++)));
    await tester.pump(const Duration(milliseconds: 900));
    expect(done, 0);
    await tester.pump(const Duration(milliseconds: 1200));
    await tester.pump(const Duration(milliseconds: 400));
    expect(done, 1);
    expect(find.text('People Suite'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('without a logo the company shows its initials', (tester) async {
    Brand.use(Brand.fromJson(_json(_palettes['violet']!)));
    await tester.pumpWidget(const MaterialApp(home: Center(child: CompanyLogo())));
    expect(find.text('BH'), findsOneWidget);
  });

  test('a week of hours is read from the server answer', () {
    final d = WorkDay.listFrom({'series': [8, 0, 7.5, null], 'labels': ['Mon', 'Tue', 'Wed', 'Thu'], 'holidays': [false, true]});
    expect(d.map((x) => x.seconds), [28800, 0, 27000, 0]);
    expect(d[1].off, isTrue);
    expect(d[3].off, isFalse);
    expect(WorkDay.listFrom({}), isEmpty);
  });

  testWidgets('tapping a day in the week chart reads it out', (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: WeekHoursCard(fullDaySeconds: 28800, todaySeconds: 3600, preload: [WorkDay('Thu', 27000, false), WorkDay('Fri', 0, false)]))));
    await tester.pumpAndSettle();
    expect(find.text('Today: 1h 00m'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Thu: 7h 30m'));
    await tester.pumpAndSettle();
    expect(find.text('Thu: 7h 30m'), findsOneWidget);
    expect(find.text('8h 30m'), findsOneWidget);
  });
}
