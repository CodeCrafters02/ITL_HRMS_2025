import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:pdfx/pdfx.dart';

import '../../../config/api_config.dart';
import '../../../utils/safe_state.dart';
import '../../../widgets/app_header.dart';
import '../../../widgets/file_actions.dart';
import '../../../widgets/page_states.dart';
import '../../../widgets/stitch_background.dart';

class PdfViewerPage extends StatefulWidget {
  const PdfViewerPage({super.key, required this.pdfUrl, required this.title});

  final String pdfUrl;
  final String title;

  @override
  State<PdfViewerPage> createState() => _PdfViewerPageState();
}

class _PdfViewerPageState extends State<PdfViewerPage> with SafeState {
  PdfController? _pdf;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    try {
      final url = ApiConfig.fileUrl(widget.pdfUrl);
      final response = await http.get(Uri.parse(url), headers: headersFor(url) ?? {});
      if (response.statusCode != 200) throw Exception(response.statusCode);
      if (!mounted) return;
      setState(() => _pdf = PdfController(document: PdfDocument.openData(response.bodyBytes)));
    } catch (_) {
      setState(() => _failed = true);
    }
  }

  @override
  void dispose() {
    _pdf?.dispose();
    super.dispose();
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
                    showBackButton: true,
                    actions: [IconButton(onPressed: () => saveFile(context, widget.pdfUrl, widget.title), tooltip: 'Save or share', icon: const Icon(Icons.ios_share_rounded))],
                  ),
                ),
                Expanded(
                  child: _failed
                      ? EmptyState.error(title: 'Could not open this PDF', message: 'Check your connection and try again.', onAction: _load)
                      : _pdf == null
                          ? const Center(child: CircularProgressIndicator())
                          : PdfView(controller: _pdf!, scrollDirection: Axis.vertical),
                ),
              ],
            ),
          ),
        ),
      );
}
