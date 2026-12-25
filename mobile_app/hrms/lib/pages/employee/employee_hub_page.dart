import 'dart:async';

import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import 'package:intl/intl.dart';

import '../../constants/app_pages.dart';
import '../../services/app_entry.dart';
import '../../services/brand_service.dart';
import '../../services/quick_links.dart';
import '../../services/storage_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../theme/brand.dart';
import '../../widgets/app_header.dart';
import '../../widgets/company_logo.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/page_states.dart';
import '../../widgets/quick_links_view.dart';
import '../../widgets/session_dialogs.dart';
import '../../widgets/stitch_background.dart';
import 'search_page.dart';

class _Workspace {
  const _Workspace(this.title, this.about, this.icon, this.color, this.route);

  final String title;
  final String about;
  final IconData icon;
  final Color color;
  final String route;
}

List<_Workspace> get _workspaces => [
  _Workspace('My work', 'Check in, tasks, leave and payslips', Icons.today_rounded, AppStitchTheme.primary, '/employee/dashboard'),
  _Workspace('Performance', 'Your goals, feedback and reviews', Icons.trending_up_rounded, AppStitchTheme.second, '/employee/performance'),
  _Workspace('Learning', 'Courses, quizzes and certificates', Icons.school_rounded, AppStitchTheme.third, '/employee/learning-management'),
];

const _links = ['/employee/leave-application', '/employee/my-payslips', '/employee/personal-calendar', '/employee/profile'];

/// First screen after signing in: the company, a greeting, the three workspaces and the most used pages.
class EmployeeHubPage extends StatefulWidget {
  const EmployeeHubPage({super.key});

  @override
  State<EmployeeHubPage> createState() => _EmployeeHubPageState();
}

class _EmployeeHubPageState extends State<EmployeeHubPage> with SafeState {
  DateTime _now = DateTime.now();
  Timer? _timer;
  String _name = '';

  @override
  void initState() {
    super.initState();
    _tickEachMinute();
    _loadName();
    BrandService.refresh();
    QuickLinks.load();
    AppEntry.signedIn();
    AppEntry.wanted.addListener(_openWanted);
    WidgetsBinding.instance.addPostFrameCallback((_) => _openWanted());
  }

  /// A shortcut or the widget on the phone's home screen asked for a page.
  void _openWanted() {
    final path = AppEntry.wanted.value;
    if (path == null || !mounted) return;
    AppEntry.wanted.value = null;
    Navigator.pushNamedAndRemoveUntil(context, path, (r) => r.isFirst);
  }

  void _tickEachMinute() {
    _timer = Timer(Duration(seconds: 60 - DateTime.now().second), () {
      if (!mounted) return;
      setState(() => _now = DateTime.now());
      _tickEachMinute();
    });
  }

  Future<void> _loadName() async {
    final first = (await StorageService.getFirstName())?.trim() ?? '';
    final raw = first.isNotEmpty ? first : (await StorageService.getUsername())?.trim() ?? '';
    if (mounted && raw.isNotEmpty) setState(() => _name = raw[0].toUpperCase() + raw.substring(1));
  }

  @override
  void dispose() {
    _timer?.cancel();
    AppEntry.wanted.removeListener(_openWanted);
    super.dispose();
  }

  String get _greeting => _now.hour < 12 ? 'Good morning' : (_now.hour < 17 ? 'Good afternoon' : 'Good evening');

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final wide = MediaQuery.sizeOf(context).width >= 720;
    final company = Brand.now.name;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) confirmExitApp(context);
      },
      child: Scaffold(
        body: StitchBackground(
          living: true,
          child: SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: wide ? 980 : 620),
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(18, 14, 18, 24),
                  children: [
                    Row(
                      children: [
                        const CompanyLogo(size: 46),
                        const SizedBox(width: 12),
                        Expanded(child: Text(company.isEmpty ? 'People Suite' : company, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleMedium?.copyWith(height: 1.2))),
                        const SizedBox(width: 12),
                        RoundIconButton(icon: Icons.logout_rounded, tooltip: 'Log out', color: AppStitchTheme.danger, onTap: () => confirmLogout(context)),
                      ],
                    ),
                    const SizedBox(height: 20),
                    Text('$_greeting,', style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
                    Text(_name.isEmpty ? 'Welcome' : _name, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.headlineMedium?.copyWith(fontSize: 32, height: 1.15)),
                    const SizedBox(height: 14),
                    const SearchBox(),
                    const SizedBox(height: 14),
                    Reveal(child: _photoCard(t)),
                    const SizedBox(height: 22),
                    Text('Where to?', style: t.titleLarge),
                    const SizedBox(height: 12),
                    if (wide)
                      IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (final (i, w) in _workspaces.indexed) ...[if (i > 0) const SizedBox(width: 14), Expanded(child: Reveal(order: i + 1, child: _tile(w, t, tall: true)))],
                          ],
                        ),
                      )
                    else
                      for (final (i, w) in _workspaces.indexed) Padding(padding: const EdgeInsets.only(bottom: 12), child: Reveal(order: i + 1, child: _tile(w, t))),
                    const SizedBox(height: 10),
                    const QuickLinksTitle(usual: _links),
                    const SizedBox(height: 6),
                    Reveal(order: 4, child: ValueListenableBuilder(valueListenable: QuickLinks.chosen, builder: (_, _, _) => _linkGrid(t))),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _linkGrid(TextTheme t) {
    final links = QuickLinks.pages(_links);
    final large = MediaQuery.textScalerOf(context).scale(10) > 12;
    // Even rows: 5 and 6 links go in threes, everything else in fours.
    final perRow = links.length < 4 ? links.length.clamp(1, 3) : (links.length == 5 || links.length == 6 || (large && links.length > 4) ? 3 : 4);
    return Column(
      children: [
        for (var r = 0; r < links.length; r += perRow)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var i = r; i < r + perRow; i++) Expanded(child: i < links.length ? _link(links[i], t) : const SizedBox.shrink()),
            ],
          ),
      ],
    );
  }

  Widget _link(AppPage p, TextTheme t) => InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => p.open(context),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
          child: Column(
            children: [
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), boxShadow: AppStitchTheme.cardShadow),
                child: Icon(p.icon, color: AppStitchTheme.primary, size: 25),
              ),
              const SizedBox(height: 7),
              // One long word shrinks a little instead of breaking in the middle.
              if (p.name.contains(' '))
                Text(p.name, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: t.labelMedium?.copyWith(fontWeight: FontWeight.w700, height: 1.2))
              else
                FittedBox(fit: BoxFit.scaleDown, child: Text(p.name, style: t.labelMedium?.copyWith(fontWeight: FontWeight.w700, height: 1.2))),
            ],
          ),
        ),
      );

  Widget _photoCard(TextTheme t) => DecoratedBox(
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), boxShadow: AppStitchTheme.heroShadow),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: Stack(
            children: [
              Positioned.fill(child: Image.asset('assets/images/office.webp', fit: BoxFit.cover, alignment: const Alignment(0.3, 0.1), excludeFromSemantics: true)),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [Brand.now.deep, Brand.now.deep.withValues(alpha: 0.94), Brand.now.primary.withValues(alpha: 0.30)],
                      stops: const [0, 0.55, 1],
                    ),
                  ),
                ),
              ),
              Container(
                width: double.infinity,
                constraints: const BoxConstraints(minHeight: 150),
                padding: const EdgeInsets.fromLTRB(20, 18, 90, 18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    FittedBox(fit: BoxFit.scaleDown, child: Text(DateFormat('h:mm a').format(_now), maxLines: 1, style: t.headlineMedium?.copyWith(fontSize: 38, color: Colors.white, fontWeight: FontWeight.w900, fontFeatures: const [FontFeature.tabularFigures()]))),
                    Text(DateFormat('EEEE').format(_now), style: t.titleMedium?.copyWith(color: Colors.white)),
                    Text(DateFormat('d MMMM yyyy').format(_now), style: t.bodyMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ],
          ),
        ),
      );

  Widget _tile(_Workspace w, TextTheme t, {bool tall = false}) {
    final icon = Container(
      width: 56,
      height: 56,
      decoration: BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.lerp(w.color, Colors.white, 0.22)!, w.color]),
        borderRadius: BorderRadius.circular(18),
        boxShadow: [BoxShadow(color: w.color.withValues(alpha: 0.28), blurRadius: 14, offset: const Offset(0, 6))],
      ),
      child: Icon(w.icon, color: Colors.white, size: 29),
    );
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FittedBox(fit: BoxFit.scaleDown, child: Text(w.title, style: t.titleLarge?.copyWith(fontSize: 19))),
        const SizedBox(height: 2),
        Text(w.about, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
      ],
    );
    return GlassCard(
      borderRadius: 24,
      padding: const EdgeInsets.fromLTRB(16, 18, 14, 18),
      onTap: () => Navigator.pushNamed(context, w.route),
      child: tall
          ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [icon, const SizedBox(height: 16), words])
          : Row(
              children: [
                icon,
                const SizedBox(width: 16),
                Expanded(child: words),
                const SizedBox(width: 8),
                Icon(Icons.chevron_right_rounded, color: w.color, size: 28),
              ],
            ),
    );
  }
}
