import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';

import 'brand.dart';
import 'page_motion.dart';

/// The app's look: Nunito type, white cards on a bright sky, and the colours the company's admin chose ([Brand]).
class AppStitchTheme {
  AppStitchTheme._();

  static const String font = 'Nunito';

  static Color get primary => Brand.now.primary;
  static Color get primaryDim => Brand.now.deep;
  static Color get accentBlue => Brand.now.accent;
  static Color get brandTint => Brand.now.tint;

  /// Two more shades of the company's palette, for icons that sit side by side.
  static Color get second => Brand.now.second;
  static Color get third => Brand.now.third;

  /// Meaning colours. Each is readable as text on white and behind white text.
  static const Color success = Color(0xFF047857);
  static const Color warning = Color(0xFFB45309);
  static const Color danger = Color(0xFFDC2626);
  static const Color violet = Color(0xFF7C3AED);

  static Color get lightScaffold => Brand.now.page;
  static Color get lightSurface => Brand.now.page;
  static const Color lightSurfaceElevated = Colors.white;
  static const Color lightOutline = Color(0xFFCBD9EA);
  static const Color lightOnSurface = Color(0xFF0F1D33);
  static const Color lightOnSurfaceVariant = Color(0xFF475569);
  static const Color lightOnSurfaceMuted = Color(0xFF475569);

  // Names the older sign-up screens use.
  static Color get scaffoldBackground => lightScaffold;
  static const Color onSurface = lightOnSurface;
  static const Color onSurfaceVariant = lightOnSurfaceVariant;
  static const Color onSurfaceMuted = lightOnSurfaceMuted;

  static const double radiusCard = 22;
  static const double radiusControl = 14;
  static const double radiusPill = 999;

  static LinearGradient get brandGradient => Brand.now.gradient;

  static List<BoxShadow> get cardShadow => [
        BoxShadow(color: Brand.now.shadow.withValues(alpha: 0.08), blurRadius: 22, offset: const Offset(0, 8)),
        BoxShadow(color: Brand.now.shadow.withValues(alpha: 0.04), blurRadius: 3, offset: const Offset(0, 1)),
      ];

  /// The glow under the main hero card.
  static List<BoxShadow> get heroShadow => [BoxShadow(color: Brand.now.shadow.withValues(alpha: 0.26), blurRadius: 28, offset: const Offset(0, 14))];

  /// Gives a main button a little depth. It only darkens, so white labels stay readable on any colour.
  /// Set `clipBehavior: Clip.antiAlias` on the button too: `.icon` buttons do not clip by themselves.
  static Widget buttonDepth(BuildContext _, Set<WidgetState> states, Widget? child) => states.contains(WidgetState.disabled)
      ? child ?? const SizedBox.shrink()
      : DecoratedBox(
          decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0x00000000), Color(0x24000000)])),
          child: child,
        );

  static ThemeData lightTheme() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      fontFamily: font,
      scaffoldBackgroundColor: lightScaffold,
      colorScheme: ColorScheme.fromSeed(seedColor: primary).copyWith(
        primary: primary,
        onPrimary: Colors.white,
        primaryContainer: brandTint,
        onPrimaryContainer: primaryDim,
        secondary: second,
        onSecondary: Colors.white,
        secondaryContainer: brandTint,
        onSecondaryContainer: primaryDim,
        surface: lightSurfaceElevated,
        onSurface: lightOnSurface,
        onSurfaceVariant: lightOnSurfaceVariant,
        error: danger,
        outline: const Color(0xFF7C8CA3),
        outlineVariant: lightOutline,
        surfaceTint: Colors.transparent,
      ),
    );

    TextStyle? w(TextStyle? s, FontWeight weight, [double? size]) => s?.copyWith(fontWeight: weight, fontSize: size, letterSpacing: 0);
    final t = base.textTheme.apply(bodyColor: lightOnSurface, displayColor: lightOnSurface);
    final textTheme = t.copyWith(
      headlineMedium: w(t.headlineMedium, FontWeight.w800)?.copyWith(letterSpacing: -0.5),
      headlineSmall: w(t.headlineSmall, FontWeight.w800)?.copyWith(letterSpacing: -0.4),
      titleLarge: w(t.titleLarge, FontWeight.w800, 20)?.copyWith(letterSpacing: -0.2),
      titleMedium: w(t.titleMedium, FontWeight.w700, 16.5),
      titleSmall: w(t.titleSmall, FontWeight.w700, 15),
      bodyLarge: w(t.bodyLarge, FontWeight.w400, 16),
      bodyMedium: w(t.bodyMedium, FontWeight.w400, 14.5),
      bodySmall: w(t.bodySmall, FontWeight.w400, 13),
      labelLarge: w(t.labelLarge, FontWeight.w700, 14.5),
      labelMedium: w(t.labelMedium, FontWeight.w600, 13),
      labelSmall: w(t.labelSmall, FontWeight.w600, 12),
    );

    RoundedRectangleBorder round(double r, [BorderSide side = BorderSide.none]) =>
        RoundedRectangleBorder(borderRadius: BorderRadius.circular(r), side: side);
    OutlineInputBorder field(Color c, [double width = 1]) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(radiusControl), borderSide: BorderSide(color: c, width: width));
    const buttonText = TextStyle(fontFamily: font, fontSize: 15.5, fontWeight: FontWeight.w800);
    const fieldLine = Color(0xFFB4C4D9);

    return base.copyWith(
      textTheme: textTheme,
      primaryColor: primary,
      canvasColor: Colors.white,
      splashFactory: InkSparkle.splashFactory,
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        foregroundColor: lightOnSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: textTheme.titleLarge,
      ),
      cardTheme: CardThemeData(color: Colors.white, elevation: 0, margin: EdgeInsets.zero, shape: round(radiusCard)),
      dividerTheme: const DividerThemeData(color: Color(0xFFE2EAF4), space: 1, thickness: 1),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: primary, linearTrackColor: Brand.now.track),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: Color.lerp(Brand.now.shadow, const Color(0xFF0F1D33), 0.72),
        actionTextColor: Brand.now.air(0.55),
        contentTextStyle: const TextStyle(fontFamily: font, fontSize: 14.5, fontWeight: FontWeight.w600, color: Colors.white),
        shape: round(radiusControl),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        shape: round(24),
        titleTextStyle: textTheme.titleLarge,
        contentTextStyle: textTheme.bodyMedium?.copyWith(color: lightOnSurfaceVariant, height: 1.45),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        dragHandleColor: Color(0xFFCBD9EA),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      ),
      datePickerTheme: DatePickerThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        headerBackgroundColor: primary,
        headerForegroundColor: Colors.white,
        shape: round(24),
      ),
      timePickerTheme: TimePickerThemeData(backgroundColor: Colors.white, dialBackgroundColor: brandTint, hourMinuteColor: brandTint, shape: round(24)),
      popupMenuTheme: PopupMenuThemeData(color: Colors.white, surfaceTintColor: Colors.transparent, elevation: 6, shape: round(16)),
      menuTheme: MenuThemeData(
        style: MenuStyle(
          backgroundColor: const WidgetStatePropertyAll(Colors.white),
          surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
          shape: WidgetStatePropertyAll(round(16)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        hintStyle: textTheme.bodyMedium?.copyWith(color: const Color(0xFF64748B)),
        labelStyle: textTheme.bodyMedium?.copyWith(color: lightOnSurfaceVariant),
        floatingLabelStyle: textTheme.bodyMedium?.copyWith(color: primary, fontWeight: FontWeight.w700),
        prefixIconColor: const Color(0xFF64748B),
        suffixIconColor: const Color(0xFF64748B),
        border: field(fieldLine),
        enabledBorder: field(fieldLine),
        focusedBorder: field(primary, 2),
        errorBorder: field(danger),
        focusedErrorBorder: field(danger, 2),
        errorMaxLines: 3,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primary,
          foregroundColor: Colors.white,
          disabledBackgroundColor: const Color(0xFFD5DFEC),
          disabledForegroundColor: const Color(0xFF52627A),
          elevation: 3,
          shadowColor: Brand.now.shadow.withValues(alpha: 0.5),
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
          shape: round(radiusControl),
          textStyle: buttonText,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(minimumSize: const Size(64, 48), padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20), shape: round(radiusControl), textStyle: buttonText),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: primary,
          backgroundColor: Colors.white,
          side: const BorderSide(color: fieldLine),
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
          shape: round(radiusControl),
          textStyle: buttonText,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: primary, minimumSize: const Size(48, 44), shape: round(12), textStyle: buttonText.copyWith(fontSize: 14.5)),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: primary,
        foregroundColor: Colors.white,
        elevation: 4,
        highlightElevation: 6,
        extendedTextStyle: buttonText,
        shape: round(18),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: Colors.white,
        selectedColor: primary,
        checkmarkColor: Colors.white,
        showCheckmark: false,
        side: const BorderSide(color: lightOutline),
        shape: const StadiumBorder(),
        labelStyle: const TextStyle(fontFamily: font, fontSize: 14, fontWeight: FontWeight.w700, color: lightOnSurface),
        secondaryLabelStyle: const TextStyle(fontFamily: font, fontSize: 14, fontWeight: FontWeight.w700, color: Colors.white),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: Colors.white,
        unselectedLabelColor: lightOnSurfaceVariant,
        dividerColor: Colors.transparent,
        indicatorSize: TabBarIndicatorSize.tab,
        indicator: BoxDecoration(color: primary, borderRadius: BorderRadius.circular(12)),
        splashBorderRadius: BorderRadius.circular(12),
        labelStyle: const TextStyle(fontFamily: font, fontSize: 14.5, fontWeight: FontWeight.w800),
        unselectedLabelStyle: const TextStyle(fontFamily: font, fontSize: 14.5, fontWeight: FontWeight.w700),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : Colors.white),
          foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : lightOnSurfaceVariant),
          iconColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : lightOnSurfaceVariant),
          side: const WidgetStatePropertyAll(BorderSide(color: Color(0xFFD5E0EF))),
          shape: WidgetStatePropertyAll(round(radiusControl)),
          minimumSize: const WidgetStatePropertyAll(Size(48, 48)),
          textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: font, fontSize: 14.5, fontWeight: FontWeight.w800)),
        ),
      ),
      checkboxTheme: CheckboxThemeData(shape: round(5), side: const BorderSide(color: Color(0xFF7C8CA3), width: 1.6)),
      listTileTheme: const ListTileThemeData(iconColor: lightOnSurfaceVariant),
      pageTransitionsTheme: PageTransitionsTheme(
        builders: {
          for (final p in TargetPlatform.values) p: const GlidePageTransitionsBuilder(),
          // iPhone keeps its own, with the swipe back from the edge.
          TargetPlatform.iOS: const CupertinoPageTransitionsBuilder(),
        },
      ),
    );
  }
}
