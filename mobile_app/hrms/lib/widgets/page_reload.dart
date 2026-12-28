import 'dart:async';

import 'package:flutter/material.dart';

import '../services/net.dart';

/// Starts a page again when the connection returns. A page with typed text waits for the person,
/// and a page under another page or a form waits until it is in front again.
class PageReload extends StatefulWidget {
  const PageReload({super.key, required this.child});
  final Widget child;

  @override
  State<PageReload> createState() => _PageReloadState();
}

class _PageReloadState extends State<PageReload> {
  int _round = 0;
  bool _old = false;
  Timer? _soon;

  @override
  void initState() {
    super.initState();
    Net.reloads.addListener(_ask);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // A form that just closed first finishes what it was doing on this page.
    if ((ModalRoute.of(context)?.isCurrent ?? true) && _old) {
      _soon?.cancel();
      _soon = Timer(const Duration(milliseconds: 800), _start);
    }
  }

  @override
  void dispose() {
    _soon?.cancel();
    Net.reloads.removeListener(_ask);
    super.dispose();
  }

  void _ask() {
    _old = true;
    _start(asked: Net.asked);
  }

  void _start({bool asked = false}) {
    if (!mounted || !_old || !(ModalRoute.of(context)?.isCurrent ?? true)) return;
    if (!asked && _typed()) {
      Net.held = true;
      return;
    }
    _soon?.cancel();
    setState(() {
      _round++;
      _old = false;
    });
  }

  bool _typed() {
    var found = false;
    void look(Element e) {
      final w = e.widget;
      if (w is EditableText && !w.readOnly && w.controller.text.trim().isNotEmpty) found = true;
      if (!found) e.visitChildren(look);
    }

    context.visitChildElements(look);
    return found;
  }

  @override
  Widget build(BuildContext context) => KeyedSubtree(key: ValueKey(_round), child: widget.child);
}
