import 'package:flutter/material.dart';
import '../../../utils/safe_state.dart';

import '../../../models/profile_model.dart';
import '../../../services/employee_service.dart';
import '../../../services/storage_service.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/text.dart';
import '../../../widgets/optimized_image.dart';

/// Who is signed in; opens the profile.
class DrawerUserSection extends StatefulWidget {
  const DrawerUserSection({super.key});

  @override
  State<DrawerUserSection> createState() => _DrawerUserSectionState();
}

class _DrawerUserSectionState extends State<DrawerUserSection> with SafeState {
  EmployeeProfile? _profile;
  String _username = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final username = await StorageService.getUsername() ?? '';
    if (mounted) setState(() => _username = username);
    try {
      final response = await EmployeeService.getEmployeeProfile();
      if (mounted && response.success) setState(() => _profile = response.data);
    } catch (_) {
      // The username above is enough to show who is signed in.
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final name = _profile?.fullName ?? _username;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () {
          Navigator.pop(context);
          Navigator.pushNamed(context, '/employee/profile');
        },
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 18, 16, 14),
          child: Row(
            children: [
              Container(
                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3), boxShadow: AppStitchTheme.cardShadow),
                child: OptimizedAvatar(radius: 28, imageUrl: _profile?.photo, initials: name.isEmpty ? '' : initialsOf(name), backgroundColor: AppStitchTheme.primary),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleMedium?.copyWith(fontSize: 18, fontWeight: FontWeight.w800)),
                    Text(_profile?.displayDesignation ?? 'View my profile', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: AppStitchTheme.lightOnSurfaceVariant),
            ],
          ),
        ),
      ),
    );
  }
}
