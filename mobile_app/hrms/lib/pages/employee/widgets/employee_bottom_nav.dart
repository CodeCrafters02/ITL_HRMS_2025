import 'package:flutter/material.dart';

import '../../../constants/nav_constants.dart';
import '../../../widgets/glass_chrome.dart';

class EmployeeBottomNav extends StatelessWidget {
  const EmployeeBottomNav({super.key, required this.currentIndex, required this.onTap});

  final int currentIndex;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) => GlassBottomNav(
        items: [for (final i in BottomNavItems.items) GlassNavItem(i.icon, i.name)],
        currentIndex: currentIndex,
        onTap: onTap,
      );
}
