import 'dart:io';
import 'package:flutter/material.dart';
import '../../widgets/page_states.dart';
import '../../widgets/status_pill.dart';
import '../../utils/safe_state.dart';
import '../../utils/text.dart';
import 'package:pdfx/pdfx.dart';
import 'package:share_plus/share_plus.dart';
import '../../models/payslip_model.dart';
import '../../services/payslip_service.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import '../../widgets/app_header.dart';

class MyPayslipsPage extends StatefulWidget {
  const MyPayslipsPage({super.key});

  @override
  State<MyPayslipsPage> createState() => _MyPayslipsPageState();
}

class _MyPayslipsPageState extends State<MyPayslipsPage> with SafeState {
  List<Payslip> _payslips = [];
  bool _isLoading = true;
  bool _failed = false;
  int? _busyId;
  final Map<String, String> _cachedFilePaths = {};
  int? _selectedYear;
  Set<int> _availableYears = {};
  bool? _dobKnown; // null until the profile is loaded

  @override
  void initState() {
    super.initState();
    _fetchPayslips();
    _loadDobStatus();
  }

  Future<void> _loadDobStatus() async {
    try {
      final resp = await EmployeeService.getEmployeeProfile();
      if (!mounted || !resp.success || resp.data == null) return;
      final dob = resp.data!.dateOfBirth;
      setState(() => _dobKnown = dob != null && dob.trim().isNotEmpty);
    } catch (_) {}
  }

  Future<void> _fetchPayslips() async {
    setState(() {
      _isLoading = true;
    });

    try {
      final response = await PayslipService.getPayslips(year: _selectedYear);

      if (mounted) {
        setState(() {
          _isLoading = false;
          if (response.success && response.data != null) {
            _payslips = response.data!;
            _failed = false;
            // Keep every year seen so far, so a year filter does not hide the other years from the picker
            _availableYears = {..._availableYears, ..._payslips.map((p) => p.year)};
          } else {
            _failed = true;
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _failed = true;
        });
      }
    }
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: const Color(0xFFDC2626),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _showSavedToast(String filePath) {
    final displayPath = filePath
        .replaceAll('/storage/emulated/0/', 'Internal Storage/')
        .replaceAll(
          RegExp(r'.*/Android/data/[^/]+/files'),
          'Internal Storage/Documents',
        );
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            const Icon(
              Icons.check_circle_rounded,
              color: Colors.white,
              size: 20,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Payslip saved',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  Text(
                    displayPath,
                    style: const TextStyle(fontSize: 12, color: Colors.white70),
                    overflow: TextOverflow.ellipsis,
                    maxLines: 2,
                  ),
                ],
              ),
            ),
          ],
        ),
        backgroundColor: const Color(0xFF047857),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 4),
      ),
    );
  }

  Future<String?> _ensureFileDownloaded(Payslip payslip) async {
    // Keyed by record id + stored file name, so a payslip republished by Payroll is fetched again.
    final cacheKey = '${payslip.id}_${Uri.tryParse(payslip.file!)?.pathSegments.last ?? ''}';
    if (_cachedFilePaths.containsKey(cacheKey)) {
      final cached = _cachedFilePaths[cacheKey]!;
      if (await File(cached).exists()) return cached;
    }
    final fileName = 'payslip_${payslip.month}_${payslip.year}.pdf';
    var response = await PayslipService.downloadPayslip(payslip.file!, fileName: fileName);
    if (!response.success && response.data == PayslipService.linkExpired) {
      // The signed link expired while the page was open: reload the list for a fresh link and try once more.
      final fresh = await PayslipService.getPayslips();
      final match = fresh.data?.where((p) => p.id == payslip.id).toList() ?? const <Payslip>[];
      if (match.isNotEmpty && match.first.file != null) {
        response = await PayslipService.downloadPayslip(match.first.file!, fileName: fileName);
      }
    }
    if (response.success && response.data != null) {
      _cachedFilePaths[cacheKey] = response.data!;
      return response.data!;
    }
    return null;
  }

  Future<void> _withFile(Payslip payslip, Future<void> Function(String path) then) async {
    if (_busyId != null) return;
    setState(() => _busyId = payslip.id);
    String? path;
    try {
      path = await _ensureFileDownloaded(payslip);
    } catch (_) {
      // Told below.
    }
    if (!mounted) return;
    setState(() => _busyId = null);
    path == null ? _showError('Could not get this payslip. Check your connection and try again.') : await then(path);
  }

  Future<void> _viewPayslip(Payslip payslip) => _withFile(payslip, (path) async => _openPdfViewer(path, payslip));

  Future<void> _downloadPayslip(Payslip payslip) => _withFile(payslip, (path) async {
        _showSavedToast(path);
        final shared = await PayslipService.sharePayslip(path);
        if (mounted && !shared.success) _showError('Could not open the share menu');
      });

  void _openPdfViewer(String filePath, Payslip payslip) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) =>
            PdfViewerPage(filePath: filePath, title: payslip.formattedPeriod),
      ),
    );
  }

  void _setYear(int? year) {
    setState(() => _selectedYear = year);
    _fetchPayslips();
  }

  @override
  Widget build(BuildContext context) {
    final canPop = ModalRoute.of(context)?.canPop ?? false;
    final years = _availableYears.toList()..sort((a, b) => b.compareTo(a));
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              children: [
                if (canPop) ...[const AppHeader(title: 'Payslips', showBackButton: true), const SizedBox(height: 12)],
                Expanded(
                  child: _isLoading && _payslips.isEmpty
                      ? const PageSkeleton()
                      : _failed && _payslips.isEmpty
                          ? EmptyState.error(title: 'Could not load your payslips', message: 'Check your connection and try again.', onAction: _fetchPayslips)
                          : RefreshIndicator(
                              onRefresh: _fetchPayslips,
                              child: ListView(
                                padding: const EdgeInsets.only(bottom: 24),
                                children: [
                                  if (years.length > 1)
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 12),
                                      child: Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          for (final y in <int?>[null, ...years]) ChoiceChip(label: Text(y == null ? 'All' : '$y'), selected: _selectedYear == y, showCheckmark: false, onSelected: (_) => _setYear(y)),
                                        ],
                                      ),
                                    ),
                                  if (_payslips.isEmpty)
                                    const EmptyState(icon: Icons.receipt_long_rounded, title: 'No payslips yet', message: 'Your payslip shows up here as soon as payroll sends it.')
                                  else ...[
                                    _passwordHint(context),
                                    for (final p in _payslips) _PayslipCard(payslip: p, busy: _busyId == p.id, onOpen: () => _viewPayslip(p), onDownload: () => _downloadPayslip(p)),
                                  ],
                                ],
                              ),
                            ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _passwordHint(BuildContext context) {
    if (_dobKnown == null) return const SizedBox.shrink();
    final t = Theme.of(context).textTheme;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(18)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(_dobKnown! ? Icons.lock_rounded : Icons.lock_open_rounded, size: 21, color: AppStitchTheme.primary),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              _dobKnown!
                  ? 'The password is your date of birth: day, month and year with no spaces. For 15 August 1995, type 15081995.'
                  : 'These open without a password because your date of birth is not in your profile. Add it and new payslips will be protected.',
              style: t.bodyMedium?.copyWith(height: 1.45),
            ),
          ),
        ],
      ),
    );
  }
}

class _PayslipCard extends StatelessWidget {
  const _PayslipCard({required this.payslip, required this.busy, required this.onOpen, required this.onDownload});
  final Payslip payslip;
  final bool busy;
  final VoidCallback onOpen;
  final VoidCallback onDownload;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ready = payslip.file != null;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(14, 14, 8, 14),
        onTap: ready && !busy ? onOpen : null,
        child: Row(
          children: [
            const IconTile(Icons.receipt_long_rounded, size: 50),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${sentence(payslip.monthName)} ${payslip.year}', style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                  Text(ready ? 'Tap to open' : 'The file is not ready yet', style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
            if (busy)
              const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)))
            else if (ready)
              IconButton(onPressed: onDownload, tooltip: 'Download', color: AppStitchTheme.primary, icon: const Icon(Icons.download_rounded)),
          ],
        ),
      ),
    );
  }
}

/// PDF Viewer Page
class PdfViewerPage extends StatefulWidget {
  final String filePath;
  final String title;

  const PdfViewerPage({super.key, required this.filePath, required this.title});

  @override
  State<PdfViewerPage> createState() => _PdfViewerPageState();
}

class _PdfViewerPageState extends State<PdfViewerPage> with SafeState {
  late PdfController _pdfController;
  int _totalPages = 0;
  int _currentPage = 1;

  @override
  void initState() {
    super.initState();
    _pdfController = PdfController(
      document: PdfDocument.openFile(widget.filePath),
    );
  }

  @override
  void dispose() {
    _pdfController.dispose();
    super.dispose();
  }

  Future<void> _shareFile() async {
    try {
      await Share.shareXFiles(
        [XFile(widget.filePath)],
        text: widget.title,
        subject: widget.title,
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: const Text('Could not open the share menu')));
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: StitchBackground(
          child: SafeArea(
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
                  child: AppHeader(
                    title: widget.title,
                    subtitle: _totalPages > 1 ? 'Page $_currentPage of $_totalPages' : null,
                    showBackButton: true,
                    actions: [IconButton(onPressed: _shareFile, tooltip: 'Share', icon: const Icon(Icons.ios_share_rounded))],
                  ),
                ),
                Expanded(
                  child: PdfView(
                    controller: _pdfController,
                    scrollDirection: Axis.vertical,
                    onDocumentLoaded: (d) => setState(() => _totalPages = d.pagesCount),
                    onPageChanged: (p) => setState(() => _currentPage = p),
                    builders: PdfViewBuilders<DefaultBuilderOptions>(
                      options: const DefaultBuilderOptions(),
                      documentLoaderBuilder: (_) => const Center(child: CircularProgressIndicator()),
                      pageLoaderBuilder: (_) => const Center(child: CircularProgressIndicator()),
                      errorBuilder: (_, _) => EmptyState(
                        icon: Icons.lock_rounded,
                        title: 'Open it in another app',
                        message: 'This payslip has a password, so it opens in your PDF app. The password is your date of birth, like 15081995.',
                        actionLabel: 'Choose an app',
                        onAction: _shareFile,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
}
