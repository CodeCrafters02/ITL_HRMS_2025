import 'package:flutter/material.dart';

import '../../../constants/nav_constants.dart';
import '../../../models/nav_item_model.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../theme/brand.dart';
import '../../../widgets/company_logo.dart';
import '../../../widgets/session_dialogs.dart';
import '../../../widgets/stitch_background.dart';
import 'drawer_user_section.dart';

class EmployeeDrawer extends StatelessWidget {
  const EmployeeDrawer({super.key, required this.isReportingManager, required this.onItemTap});

  final bool isReportingManager;
  final ValueChanged<String?> onItemTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Drawer(
      width: (MediaQuery.sizeOf(context).width * 0.86).clamp(260, 340),
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.horizontal(right: Radius.circular(28))),
      clipBehavior: Clip.antiAlias,
      child: StitchBackground(
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                child: Row(
                  children: [
                    const CompanyLogo(size: 36),
                    const SizedBox(width: 10),
                    Expanded(child: Text(Brand.now.name.isEmpty ? 'People Suite' : Brand.now.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.titleSmall)),
                  ],
                ),
              ),
              const DrawerUserSection(),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
                  children: [
                    _row('All workspaces', Icons.grid_view_rounded, () => goHome(context)),
                    for (final group in DrawerNavItems.getItems(isReportingManager: isReportingManager)) ...[
                      Padding(
                        padding: const EdgeInsets.fromLTRB(12, 14, 12, 4),
                        child: Text(group.title, style: t.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                      ),
                      for (final NavItem item in group.items) _row(item.name, item.icon, () => onItemTap(item.path)),
                    ],
                  ],
                ),
              ),
              const Divider(),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 6, 12, 6),
                child: _row('Log out', Icons.logout_rounded, () => confirmLogout(context), tone: AppStitchTheme.danger),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _row(String name, IconData icon, VoidCallback onTap, {Color? tone}) => Builder(builder: (context) {
        final color = tone ?? AppStitchTheme.primary;
        return Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(color: color.withValues(alpha: 0.09), borderRadius: BorderRadius.circular(11)),
                  child: Icon(icon, size: 20, color: color),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(name, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: color == AppStitchTheme.danger ? color : AppStitchTheme.lightOnSurface)),
                ),
              ],
            ),
          ),
        ),
      );
      });
}
