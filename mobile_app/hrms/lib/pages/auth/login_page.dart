import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/api_config.dart';
import '../../services/biometric_service.dart';
import '../../services/auth_service.dart';
import '../../services/brand_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../utils/performance_helper.dart';
import '../../widgets/page_states.dart';
import '../../widgets/people_mark.dart';
import '../../widgets/stitch_background.dart';
import 'demo_login_page.dart';
import 'register_page.dart';

/// Sign in: the office photo above a white sheet with the Microsoft button.
class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> with SafeState {
  bool _isLoading = false;
  bool _demoModeEnabled = false;

  @override
  void initState() {
    super.initState();
    _checkDemoModeStatus();
  }

  Future<void> _checkDemoModeStatus() async {
    try {
      final response = await AuthService.checkDemoModeStatus();
      if (mounted) {
        setState(() {
          _demoModeEnabled = response;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _demoModeEnabled = false;
        });
      }
    }
  }
  Future<void> _offerAppLock() async {
    if (!await BiometricService.canLock()) return;
    final ways = await BiometricService.waysToUnlock();
    if (!mounted) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Lock People Suite on this phone?'),
        content: Text('Each time you open the app, unlock it with your $ways.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Not now')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Turn on lock')),
        ],
      ),
    );
    if (yes != true) return;
    final ok = await BiometricService.unlock(reason: 'Turn on the app lock') == UnlockResult.unlocked;
    if (ok) await BiometricService.setEnabled(true);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(ok ? 'App lock is on' : 'App lock is off. You can turn it on in your profile, under Security.')),
    );
  }

  Future<void> _openSupport() async {
    try {
      await launchUrl(
        ApiConfig.itSupportMailtoUri,
        mode: LaunchMode.externalApplication,
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open your email app.')),
        );
      }
    }
  }

  Future<void> _handleSsoSignIn() async {
    setState(() {
      _isLoading = true;
    });

    try {
      final response = await AuthService.loginWithMicrosoft();

      if (mounted) {
        setState(() {
          _isLoading = false;
        });

        if (response.success) {
          final role = response.data?.role.trim().toLowerCase();
          if (role != null && role.isNotEmpty && role != 'employee') {
            await AuthService.logout();
            if (!mounted) return;
            _showErrorDialog(
              'The mobile app is for employees. Your account is set up as $role, so please sign in on the website.',
            );
            return;
          }
          final look = BrandService.beforeFirstPage();
          await _offerAppLock();
          await look;
          if (!mounted) return;
          Navigator.pushNamedAndRemoveUntil(
            context,
            '/employee',
            (route) => false,
          );
        } else {
          _showErrorDialog(response.message ?? 'Please try again.');
        }
      }
    } catch (e, stackTrace) {
      assert(() {
        debugPrint('SSO login: $e\n$stackTrace');
        return true;
      }());
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
        _showErrorDialog(
          kReleaseMode
              ? 'Something went wrong. Check your connection and try again.'
              : 'An error occurred: $e',
        );
      }
    }
  }

  void _showErrorDialog(String message) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          'Could not sign you in',
          style: Theme.of(
            context,
          ).textTheme.titleLarge?.copyWith(
            color: Theme.of(context).colorScheme.onSurface,
          ),
        ),
        content: Text(
          message,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.78),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: StitchBackground(
        living: true,
        child: LayoutBuilder(
          builder: (context, box) {
            final wide = box.maxWidth >= 700;
            final photo = (box.maxHeight * 0.40).clamp(200.0, 420.0);
            final sheet = _sheet(theme, wide);
            if (wide) {
              return Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 480), child: sheet),
                ),
              );
            }
            return SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight),
                child: Stack(
                  children: [
                    Positioned(top: 0, left: 0, right: 0, height: photo + 40, child: const _OfficePhoto()),
                    Column(children: [SizedBox(height: photo), ConstrainedBox(constraints: BoxConstraints(minHeight: box.maxHeight - photo), child: sheet)]),
                  ],
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _sheet(ThemeData theme, bool wide) {
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: wide ? BorderRadius.circular(32) : const BorderRadius.vertical(top: Radius.circular(34)),
        boxShadow: const [BoxShadow(color: Color(0x260B3B7A), blurRadius: 40, offset: Offset(0, -6))],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(26, 28, 26, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Reveal(
                child: Row(
                  children: [
                    const PeopleMark(width: 70),
                    const SizedBox(width: 12),
                    Expanded(child: Text('People Suite', style: theme.textTheme.titleLarge)),
                  ],
                ),
              ),
              const SizedBox(height: 22),
              Reveal(
                order: 1,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Welcome back', style: theme.textTheme.headlineMedium?.copyWith(fontSize: 30)),
                    const SizedBox(height: 6),
                    Text('Check in, ask for leave and see your payslips, all in one place.', style: theme.textTheme.bodyLarge?.copyWith(color: muted, height: 1.4)),
                  ],
                ),
              ),
              const SizedBox(height: 26),
              Reveal(
                order: 2,
                child: ElevatedButton(
                  onPressed: _isLoading ? null : _handleSsoSignIn,
                  clipBehavior: Clip.antiAlias,
                  style: ElevatedButton.styleFrom(backgroundBuilder: AppStitchTheme.buttonDepth, minimumSize: const Size.fromHeight(56), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
                  child: _isLoading
                      ? const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2.4)), SizedBox(width: 12), Text('Signing you in')],
                        )
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                              child: const _MicrosoftLogo(size: 16),
                            ),
                            const SizedBox(width: 12),
                            const Flexible(child: Text('Sign in with Microsoft')),
                          ],
                        ),
                ),
              ),
              const SizedBox(height: 22),
              Reveal(
                order: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('New to the company?', style: theme.textTheme.titleSmall),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: _isLoading ? null : () => Navigator.pushNamed(context, '/register'),
                            style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12)),
                            child: const Text('Register', textAlign: TextAlign.center),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: _isLoading ? null : () => showRegistrationStatus(context),
                            style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12)),
                            child: const Text('Check status', textAlign: TextAlign.center),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (_demoModeEnabled)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: TextButton(
                    onPressed: _isLoading ? null : () => Navigator.push(context, MaterialPageRoute(builder: (context) => const DemoLoginPage())),
                    child: const Text('Try the demo'),
                  ),
                ),
              const SizedBox(height: 14),
              Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('Trouble signing in?', style: theme.textTheme.bodyMedium?.copyWith(color: muted)),
                  TextButton(onPressed: _openSupport, child: const Text('Email IT support')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The office photo, moving very slowly towards the viewer.
class _OfficePhoto extends StatelessWidget {
  const _OfficePhoto();

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context) || !PerformanceHelper.enableAnimations;
    return ClipRect(
      child: Stack(
        fit: StackFit.expand,
        children: [
          TweenAnimationBuilder<double>(
            tween: Tween(begin: still ? 1.0 : 1.12, end: 1),
            duration: Duration(milliseconds: still ? 0 : 5200),
            curve: Curves.easeOutCubic,
            builder: (_, v, child) => Transform.scale(scale: v, child: child),
            child: Image.asset('assets/images/office.webp', fit: BoxFit.cover, alignment: const Alignment(0, 0.1), excludeFromSemantics: true),
          ),
          const DecoratedBox(
            decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x66DCEEFF), Color(0x00FFFFFF), Color(0x330062E0)], stops: [0, 0.4, 1])),
          ),
        ],
      ),
    );
  }
}

/// Official four-square Microsoft mark.
class _MicrosoftLogo extends StatelessWidget {
  const _MicrosoftLogo({this.size = 18});
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = size / 2 - 1;
    Widget sq(Color c) => Container(width: t, height: t, color: c);
    return SizedBox(
      width: size,
      height: size,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [sq(const Color(0xFFF25022)), sq(const Color(0xFF7FBA00))]),
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [sq(const Color(0xFF00A4EF)), sq(const Color(0xFFFFB900))]),
        ],
      ),
    );
  }
}

