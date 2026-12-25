import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../config/api_config.dart';
import '../services/storage_service.dart';
import '../theme/app_stitch_theme.dart';
import '../theme/brand.dart';
import 'people_mark.dart';

/// The company's logo on a white tile, which grows sideways for wide logos.
/// Without one: the company's initials, or the People Suite mark when it has no name either.
class CompanyLogo extends StatefulWidget {
  const CompanyLogo({super.key, this.size = 44});
  final double size;

  @override
  State<CompanyLogo> createState() => _CompanyLogoState();
}

class _CompanyLogoState extends State<CompanyLogo> {
  String? _url;
  ImageStream? _stream;
  ImageInfo? _logo;
  late final ImageStreamListener _listener = ImageStreamListener(_show, onError: (_, _) {});

  void _show(ImageInfo info, bool _) {
    if (!mounted) return info.dispose();
    setState(() {
      _logo?.dispose();
      _logo = info;
    });
  }

  void _follow(String? url) {
    if (url == _url) return;
    _url = url;
    _stream?.removeListener(_listener);
    _stream = null;
    _logo?.dispose();
    _logo = null;
    if (url == null) return;
    _stream = ResizeImage.resizeIfNeeded(480, null, CachedNetworkImageProvider(ApiConfig.fileUrl(url), headers: StorageService.fileHeaders)).resolve(createLocalImageConfiguration(context))..addListener(_listener);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _follow(Brand.now.logoUrl);
  }

  @override
  void dispose() {
    _stream?.removeListener(_listener);
    _logo?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final b = Brand.now, size = widget.size, logo = _logo;
    if (b.logoUrl != _url) _follow(b.logoUrl);
    final r = BorderRadius.circular(size * 0.3);
    final wide = logo == null ? 1.0 : (logo.image.width / logo.image.height).clamp(1.0, 2.6);
    return Semantics(
      image: true,
      label: b.name.isEmpty ? 'People Suite' : '${b.name} logo',
      excludeSemantics: true,
      child: Container(
        width: size * wide,
        height: size,
        decoration: BoxDecoration(color: Colors.white, borderRadius: r, border: Border.all(color: b.track), boxShadow: AppStitchTheme.cardShadow),
        child: ClipRRect(
          borderRadius: r,
          child: logo != null
              ? Padding(padding: EdgeInsets.all(size * 0.12), child: RawImage(image: logo.image, fit: BoxFit.contain, filterQuality: FilterQuality.medium))
              : b.initials.isEmpty
                  ? Center(child: PeopleMark(width: size * 0.78))
                  : DecoratedBox(
                      decoration: BoxDecoration(gradient: b.gradient),
                      child: Center(child: Text(b.initials, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: size * 0.38, fontWeight: FontWeight.w900, color: Colors.white))),
                    ),
        ),
      ),
    );
  }
}
