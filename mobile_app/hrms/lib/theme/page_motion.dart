import 'package:flutter/material.dart';

/// Moving between pages: the new page glides in from the right while the old one steps back a little.
class GlidePageTransitionsBuilder extends PageTransitionsBuilder {
  const GlidePageTransitionsBuilder();

  @override
  Duration get transitionDuration => const Duration(milliseconds: 360);
  @override
  Duration get reverseTransitionDuration => const Duration(milliseconds: 260);

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final come = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    final leave = CurvedAnimation(parent: secondaryAnimation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    return SlideTransition(
      position: Tween(begin: Offset.zero, end: const Offset(-0.08, 0)).animate(leave),
      child: SlideTransition(
        position: Tween(begin: const Offset(0.16, 0), end: Offset.zero).animate(come),
        child: FadeTransition(opacity: CurvedAnimation(parent: animation, curve: const Interval(0, 0.6, curve: Curves.easeOut), reverseCurve: const Interval(0.2, 1, curve: Curves.easeIn)), child: child),
      ),
    );
  }
}
