import 'dart:async';

import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import 'package:intl/intl.dart';

import '../../services/storage_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/app_header.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/page_states.dart';
import '../../widgets/session_dialogs.dart';
import '../../widgets/stitch_background.dart';

class _Workspace {
  const _Workspace(this.title, this.about, this.icon, this.color, this.route);

  final String title;
  final String about;
  final IconData icon;
  final Color color;
  final String route;
}

const _workspaces = [
  _Workspace('My work', 'Check in, tasks, leave and payslips', Icons.today_rounded, AppStitchTheme.primary, '/employee/dashboard'),
  _Workspace('Performance', 'Your goals, feedback and reviews', Icons.trending_up_rounded, Color(0xFF0F766E), '/employee/performance'),
  _Workspace('Learning', 'Courses, quizzes and certificates', Icons.school_rounded, AppStitchTheme.violet, '/employee/learning-management'),
];

/// First screen after signing in: a greeting and the three workspaces.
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
    super.dispose();
  }

  String get _greeting => _now.hour < 12 ? 'Good morning' : (_now.hour < 17 ? 'Good afternoon' : 'Good evening');

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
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
                constraints: const BoxConstraints(maxWidth: 620),
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(18, 14, 18, 24),
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(_greeting, style: t.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant, fontWeight: FontWeight.w600)),
                              Text(_name.isEmpty ? 'Welcome' : _name, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.headlineMedium?.copyWith(fontSize: 30, height: 1.15)),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        RoundIconButton(icon: Icons.logout_rounded, tooltip: 'Log out', color: AppStitchTheme.danger, onTap: () => confirmLogout(context)),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Reveal(child: _photoCard(t)),
                    const SizedBox(height: 22),
                    Text('Where to?', style: t.titleLarge),
                    const SizedBox(height: 12),
                    for (final (i, w) in _workspaces.indexed) Padding(padding: const EdgeInsets.only(bottom: 12), child: Reveal(order: i + 1, child: _tile(w, t))),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _photoCard(TextTheme t) => DecoratedBox(
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), boxShadow: AppStitchTheme.cardShadow),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: Stack(
            children: [
              Positioned.fill(child: Image.asset('assets/images/office.webp', fit: BoxFit.cover, alignment: const Alignment(0.3, 0.1), excludeFromSemantics: true)),
              const Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(gradient: LinearGradient(colors: [Color(0xF7FFFFFF), Color(0xE6FFFFFF), Color(0x26FFFFFF)], stops: [0, 0.42, 0.85])),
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
                    Text(DateFormat('h:mm a').format(_now), style: t.headlineMedium?.copyWith(fontSize: 34, fontWeight: FontWeight.w900, fontFeatures: const [FontFeature.tabularFigures()])),
                    Text(DateFormat('EEEE').format(_now), style: t.titleMedium?.copyWith(color: AppStitchTheme.primary)),
                    Text(DateFormat('d MMMM yyyy').format(_now), style: t.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ],
          ),
        ),
      );

  Widget _tile(_Workspace w, TextTheme t) => GlassCard(
        borderRadius: 24,
        padding: const EdgeInsets.fromLTRB(16, 18, 14, 18),
        onTap: () => Navigator.pushNamed(context, w.route),
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color.lerp(w.color, Colors.white, 0.22)!, w.color]),
                borderRadius: BorderRadius.circular(18),
              ),
              child: Icon(w.icon, color: Colors.white, size: 29),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FittedBox(fit: BoxFit.scaleDown, child: Text(w.title, style: t.titleLarge?.copyWith(fontSize: 19))),
                  const SizedBox(height: 2),
                  Text(w.about, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Icon(Icons.chevron_right_rounded, color: w.color, size: 28),
          ],
        ),
      );
}
