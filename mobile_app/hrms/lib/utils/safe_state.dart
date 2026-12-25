import 'package:flutter/widgets.dart';

/// Ignores setState after the page is closed, so a slow answer from the server cannot crash the app.
mixin SafeState<T extends StatefulWidget> on State<T> {
  @override
  void setState(VoidCallback fn) {
    if (mounted) super.setState(fn);
  }
}
