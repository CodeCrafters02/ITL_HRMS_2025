import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/optimized_image.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import '../../models/reportee_model.dart';
import '../../services/employee_service.dart';
import '../../services/storage_service.dart';
import '../../config/api_config.dart';
import '../../theme/app_stitch_theme.dart';
import 'widgets/presence_card.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;

class ReporteesPage extends StatefulWidget {
  const ReporteesPage({super.key});

  @override
  State<ReporteesPage> createState() => _ReporteesPageState();
}

class _ReporteesPageState extends State<ReporteesPage> with SafeState {
  List<Reportee> _reportees = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchReportees();
  }

  Future<int?> _getEmployeeId() async {
    try {
      final token = await StorageService.getAccessToken();
      if (token == null) return null;

      final response = await http.get(
        Uri.parse(ApiConfig.employeeIdUrl),
        headers: ApiConfig.getAuthHeaders(token),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return data['employee_id'] ?? data['id'];
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  Future<void> _fetchReportees() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final employeeId = await _getEmployeeId();
    if (employeeId == null) {
      setState(() {
        _error = 'Failed to get employee ID';
        _isLoading = false;
      });
      return;
    }

    final response = await EmployeeService.getReportees(employeeId);

    if (response.success && response.data != null) {
      setState(() {
        _reportees = response.data!;
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load reportees';
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: Column(
              children: [
                AppHeader(
title: 'My team',
subtitle: 'People who report to you',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _fetchReportees,
                        tooltip: 'Refresh',
                        icon: const Icon(Icons.refresh_rounded),
                      ),
],
),
                const SizedBox(height: 12),
                Expanded(
                  child: _isLoading
                      ? const PageSkeleton()
                      : _error != null
                          ? _buildErrorState()
                          : _reportees.isEmpty
                              ? _buildEmptyState()
                              : _buildReporteesList(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load your team', message: 'Check your connection and try again.', onAction: _fetchReportees);

  Widget _buildEmptyState() => const EmptyState(icon: Icons.groups_rounded, title: 'No one reports to you', message: 'People appear here when HR makes you their manager.');

  Widget _buildReporteesList() => RefreshIndicator(
        onRefresh: _fetchReportees,
        child: ListView.separated(
          padding: const EdgeInsets.only(bottom: 24),
          itemCount: _reportees.length,
          separatorBuilder: (_, _) => const SizedBox(height: 10),
          itemBuilder: (_, i) => _person(_reportees[i]),
        ),
      );

  Widget _person(Reportee r) {
    final t = Theme.of(context).textTheme;
    final about = [r.designationName, r.departmentName].where((v) => v != null && v.isNotEmpty).join(', ');
    return GlassCard(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              OptimizedAvatar(radius: 24, imageUrl: r.photo, initials: r.initials, backgroundColor: AppStitchTheme.primary),
              Positioned(
                right: -1,
                bottom: -1,
                child: Container(
                  width: 15,
                  height: 15,
                  decoration: BoxDecoration(shape: BoxShape.circle, color: presenceColor(r.teamsStatus ?? 'Offline'), border: Border.all(color: Colors.white, width: 2.5)),
                ),
              ),
            ],
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(r.fullName, style: t.titleSmall?.copyWith(fontSize: 16, fontWeight: FontWeight.w800)),
                if (about.isNotEmpty) Text(about, style: t.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                if (r.presence.outOfOffice && r.presence.oooMessage.isNotEmpty)
                  Text('Out of office: ${r.presence.oooMessage}', maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(color: AppStitchTheme.violet, fontWeight: FontWeight.w600)),
              ],
            ),
          ),
          const SizedBox(width: 10),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 104),
            child: Text(r.statusLabel, textAlign: TextAlign.end, style: t.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
          ),
        ],
      ),
    );
  }
}
