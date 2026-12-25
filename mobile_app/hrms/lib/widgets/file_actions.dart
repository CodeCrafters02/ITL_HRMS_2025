import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../config/api_config.dart';
import '../pages/employee/widgets/pdf_viewer_page.dart';
import '../services/storage_service.dart';

/// Private files need the sign-in token, but it must never go to another website.
Map<String, String>? headersFor(String fullUrl) => Uri.tryParse(fullUrl)?.host == Uri.tryParse(ApiConfig.baseUrl)?.host ? StorageService.fileHeaders : null;

String _extension(String url) {
  final name = Uri.tryParse(url)?.pathSegments.lastOrNull ?? '';
  return name.contains('.') ? name.split('.').last.toLowerCase() : '';
}

/// Shows a PDF or picture inside the app; anything else is downloaded and handed to the phone.
Future<void> openFile(BuildContext context, String url, String title) async {
  final ext = _extension(url);
  if (ext == 'pdf') {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => PdfViewerPage(pdfUrl: url, title: title)));
  } else if (const ['png', 'jpg', 'jpeg', 'webp', 'gif'].contains(ext)) {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => PictureViewer(url: url, title: title)));
  } else {
    await saveFile(context, url, title);
  }
}

/// Downloads a file and opens the phone's share sheet, where it can be saved, opened or sent.
Future<void> saveFile(BuildContext context, String url, String title) async {
  final messenger = ScaffoldMessenger.of(context);
  final box = context.findRenderObject();
  final origin = box is RenderBox && box.hasSize ? box.localToGlobal(Offset.zero) & box.size : null;
  messenger.showSnackBar(const SnackBar(duration: Duration(minutes: 1), content: Text('Getting the file')));
  try {
    final full = ApiConfig.fileUrl(url);
    final ext = _extension(full);
    final safe = title.replaceAll(RegExp(r'[^\w\- ]'), '').trim();
    final path = '${(await getTemporaryDirectory()).path}/${safe.isEmpty ? 'file' : safe}${ext.isEmpty ? '' : '.$ext'}';
    await Dio().download(full, path, options: Options(headers: headersFor(full)));
    if (!await File(path).exists()) throw const FileSystemException('missing');
    messenger.hideCurrentSnackBar();
    await SharePlus.instance.share(ShareParams(files: [XFile(path)], sharePositionOrigin: origin));
  } catch (_) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(const SnackBar(content: Text('Could not get the file. Check your connection and try again.')));
  }
}

/// A picture on a dark page, with pinch to zoom.
class PictureViewer extends StatelessWidget {
  const PictureViewer({super.key, required this.url, required this.title});
  final String url;
  final String title;

  @override
  Widget build(BuildContext context) {
    final full = ApiConfig.fileUrl(url);
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        foregroundColor: Colors.white,
        iconTheme: const IconThemeData(color: Colors.white),
        title: Text(title, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700)),
        actions: [IconButton(onPressed: () => saveFile(context, url, title), tooltip: 'Save or share', icon: const Icon(Icons.ios_share_rounded))],
      ),
      body: SizedBox.expand(
        child: InteractiveViewer(
          maxScale: 5,
          child: Image.network(
            full,
            headers: headersFor(full),
            errorBuilder: (_, _, _) => const Center(child: Text('Could not load this picture', style: TextStyle(color: Colors.white))),
          ),
        ),
      ),
    );
  }
}
