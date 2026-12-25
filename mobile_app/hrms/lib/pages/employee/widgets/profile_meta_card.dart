import 'dart:io';
import 'package:flutter/material.dart';
import '../../../utils/safe_state.dart';
import 'package:file_picker/file_picker.dart';
import '../../../models/profile_model.dart';
import '../../../services/employee_service.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../widgets/glass_card.dart';
import '../../../widgets/optimized_image.dart';

class ProfileMetaCard extends StatefulWidget {
  final EmployeeProfile profile;
  final Function(EmployeeProfile) onPhotoUpdated;

  const ProfileMetaCard({
    super.key,
    required this.profile,
    required this.onPhotoUpdated,
  });

  @override
  State<ProfileMetaCard> createState() => _ProfileMetaCardState();
}

class _ProfileMetaCardState extends State<ProfileMetaCard> with SafeState {
  bool _isUploading = false;

  Future<void> _pickAndUploadPhoto() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.image,
        allowMultiple: false,
      );

      if (result != null && result.files.single.path != null) {
        final file = File(result.files.single.path!);
        setState(() {
          _isUploading = true;
        });

        final response = await EmployeeService.updateProfilePhoto(file);

        if (mounted) {
          if (response.success && response.data != null) {
            widget.onPhotoUpdated(response.data!);
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Photo changed'),
              ),
            );
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('Could not change your photo. Try again.'),
              ),
            );
          }
          setState(() {
            _isUploading = false;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isUploading = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Could not change your photo. Try again.'),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.all(20),
        child: Row(
          children: [
            // Profile Photo
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: 84,
                  height: 84,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        AppStitchTheme.primary.withValues(alpha: 0.8),
                        AppStitchTheme.accentBlue.withValues(alpha: 0.6),
                      ],
                    ),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.2),
                      width: 2,
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: AppStitchTheme.primary.withValues(alpha: 0.15),
                        blurRadius: 12,
                        spreadRadius: 2,
                      ),
                    ],
                  ),
                  child: widget.profile.photo != null &&
                          widget.profile.photo!.isNotEmpty
                      ? OptimizedImage(
                          imageUrl: widget.profile.photo!,
                          width: 80,
                          height: 80,
                          fit: BoxFit.cover,
                          shape: BoxShape.circle,
                          memCacheWidth: 160,
                          memCacheHeight: 160,
                          errorWidget: _buildInitials(),
                        )
                      : _buildInitials(),
                ),
                Positioned(
                  bottom: -8,
                  right: -8,
                  child: IconButton(
                    onPressed: _isUploading ? null : _pickAndUploadPhoto,
                    tooltip: 'Change photo',
                    style: IconButton.styleFrom(backgroundColor: Colors.white, elevation: 2, shadowColor: Colors.black38, minimumSize: const Size(34, 34), padding: const EdgeInsets.all(7)),
                    icon: _isUploading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.camera_alt_rounded, size: 17, color: AppStitchTheme.primary),
                  ),
                ),
              ],
            ),
            const SizedBox(width: 18),
            // Name and Designation
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.profile.fullName,
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: AppStitchTheme.lightOnSurface,
                          letterSpacing: -0.5,
                        ),
                  ),
                  const SizedBox(height: 6),
                  Text(widget.profile.displayDesignation, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInitials() {
    return Center(
      child: Text(
        widget.profile.initials,
        style: const TextStyle(
          fontSize: 32,
          fontWeight: FontWeight.bold,
          color: Colors.white,
        ),
      ),
    );
  }
}

