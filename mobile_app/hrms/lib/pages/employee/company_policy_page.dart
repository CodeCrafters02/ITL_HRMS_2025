import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';
import '../../widgets/status_pill.dart';
import '../../widgets/file_actions.dart';
import '../../widgets/page_states.dart';
import '../../widgets/app_header.dart';
import '../../models/company_policy_model.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/stitch_background.dart';

class CompanyPolicyPage extends StatefulWidget {
  const CompanyPolicyPage({super.key});

  @override
  State<CompanyPolicyPage> createState() => _CompanyPolicyPageState();
}

class _CompanyPolicyPageState extends State<CompanyPolicyPage> with SafeState {
  List<CompanyPolicy> _policies = [];
  bool _isLoading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchPolicies();
  }

  Future<void> _fetchPolicies() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final response = await EmployeeService.getCompanyPolicies();

    if (response.success && response.data != null) {
      setState(() {
        _policies = response.data!;
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = response.message ?? 'Failed to load company policies';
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
title: 'Company policies',
showBackButton: true,
actions: [
IconButton(
                        onPressed: _fetchPolicies,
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
                          : _policies.isEmpty
                              ? _buildEmptyState()
                              : _buildPoliciesGrid(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState() => EmptyState.error(title: 'Could not load the policies', message: 'Check your connection and try again.', onAction: _fetchPolicies);

  Widget _buildEmptyState() => const EmptyState(icon: Icons.policy_rounded, title: 'No policies yet', message: 'Company policies show up here when HR adds them.');

  Widget _buildPoliciesGrid() => RefreshIndicator(
        onRefresh: _fetchPolicies,
        child: ListView.separated(
          padding: const EdgeInsets.only(bottom: 24),
          itemCount: _policies.length,
          separatorBuilder: (_, _) => const SizedBox(height: 10),
          itemBuilder: (_, i) => _buildPolicyCard(_policies[i]),
        ),
      );

  Widget _buildPolicyCard(CompanyPolicy policy) {
    final t = Theme.of(context).textTheme;
    final url = policy.documentUrl;
    final has = url != null && url.isNotEmpty;
    return GlassCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 6, 14),
      onTap: has ? () => openFile(context, url, policy.name) : null,
      child: Row(
        children: [
          IconTile(has && url.toLowerCase().endsWith('.pdf') ? Icons.picture_as_pdf_rounded : Icons.description_rounded),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(policy.name, style: t.titleSmall?.copyWith(fontSize: 16)),
                Text(has ? 'Tap to read' : 'No document attached', style: t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
              ],
            ),
          ),
          if (has) IconButton(onPressed: () => saveFile(context, url, policy.name), tooltip: 'Save or share', icon: const Icon(Icons.ios_share_rounded, color: AppStitchTheme.primary)),
        ],
      ),
    );
  }
}
