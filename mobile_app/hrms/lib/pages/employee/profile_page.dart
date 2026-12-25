import 'dart:async';
import 'package:flutter/material.dart';
import 'widgets/profile_facts.dart';
import '../../widgets/page_states.dart';
import '../../widgets/sheet_shell.dart';
import '../../widgets/app_header.dart';
import '../../services/employee_service.dart';
import '../../models/profile_model.dart';
import '../../models/reportee_model.dart';
import '../../theme/app_stitch_theme.dart';
import '../../widgets/stitch_background.dart';
import 'widgets/profile_meta_card.dart';
import 'widgets/organization_hierarchy_card.dart';
import 'widgets/reporting_line_card.dart';
import 'profile_edit_page.dart';

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  EmployeeProfile? _profile;
  EmployeeHierarchy? _hierarchy;
  OrganizationHierarchy? _orgHierarchy;
  PersonalReportingLine? _reportingLine;
  List<Reportee>? _reportees;
  int? _currentUserId;
  Timer? _statusTimer;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadProfileData();
    _statusTimer = Timer.periodic(const Duration(seconds: 30), (_) => _refreshStatuses());
  }

  Future<void> _refreshStatuses() async {
    if (_isLoading || !mounted) return;
    final res = await Future.wait([
      EmployeeService.getEmployeeHierarchy(),
      EmployeeService.getOrganizationHierarchy(),
      EmployeeService.getPersonalReportingLine(),
    ]);
    List<Reportee>? reportees;
    if (_currentUserId != null) {
      final rr = await EmployeeService.getReportees(_currentUserId!);
      if (rr.success) reportees = rr.data;
    }
    if (!mounted) return;
    setState(() {
      if (res[0].success) _hierarchy = res[0].data as EmployeeHierarchy?;
      if (res[1].success) _orgHierarchy = res[1].data as OrganizationHierarchy?;
      if (res[2].success) _reportingLine = res[2].data as PersonalReportingLine?;
      if (reportees != null) _reportees = reportees;
    });
  }

  @override
  void dispose() {
    _statusTimer?.cancel();
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadProfileData() async {
    setState(() {
      _isLoading = _profile == null;
    });

    try {
      final all = await Future.wait<dynamic>([
        EmployeeService.getEmployeeProfile(),
        EmployeeService.getEmployeeHierarchy(),
        EmployeeService.getOrganizationHierarchy(),
        EmployeeService.getPersonalReportingLine(),
        EmployeeService.getCurrentEmployeeId(),
      ]);
      final profileResponse = all[0] as ApiResponse<EmployeeProfile>;
      final hierarchyResponse = all[1] as ApiResponse<EmployeeHierarchy>;
      final orgHierarchyResponse = all[2] as ApiResponse<OrganizationHierarchy>;
      final reportingLineResponse = all[3] as ApiResponse<PersonalReportingLine>;
      final currentUserId = all[4] as int?;

      if (mounted) {
        setState(() {
          _isLoading = false;
          _currentUserId = currentUserId;

          if (profileResponse.success) {
            _profile = profileResponse.data;
          } else {
            // Check if session expired
            if (profileResponse.message?.contains('Session expired') == true ||
                profileResponse.message?.contains('login again') == true) {
              // Navigate to login
              if (mounted) {
                Navigator.pushNamedAndRemoveUntil(
                  context,
                  '/login',
                  (route) => false,
                );
              }
            }
          }

          if (hierarchyResponse.success) {
            _hierarchy = hierarchyResponse.data;
          }

          if (orgHierarchyResponse.success) {
            _orgHierarchy = orgHierarchyResponse.data;
          }

          if (reportingLineResponse.success) {
            _reportingLine = reportingLineResponse.data;
          }
        });

        // Fetch reportees if we have an employee ID
        if (currentUserId != null) {
          final reporteesResponse = await EmployeeService.getReportees(currentUserId);
          if (mounted && reporteesResponse.success && reporteesResponse.data != null) {
            setState(() => _reportees = reporteesResponse.data);
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  /// True when [nodeId] is anywhere below the logged-in user in the organisation tree (own downline only).
  bool _isInMyDownline(int nodeId) {
    final me = _currentUserId;
    final roots = _orgHierarchy?.roots;
    if (me == null || roots == null) return false;
    OrganizationNode? find(List<OrganizationNode> list) {
      for (final n in list) {
        if (n.id == me) return n;
        final r = find(n.children ?? const []);
        if (r != null) return r;
      }
      return null;
    }

    bool contains(List<OrganizationNode> list) =>
        list.any((n) => n.id == nodeId || contains(n.children ?? const []));
    final mine = find(roots);
    return mine != null && contains(mine.children ?? const []);
  }

  void _showEmployeeDetail(OrganizationNode node) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.9),
      backgroundColor: Colors.transparent,
      builder: (context) => EmployeeDetailModal(node: node, showTeamsActivity: _isInMyDownline(node.id)),
    );
  }

  void _onPhotoUpdated(EmployeeProfile updatedProfile) {
    setState(() {
      _profile = updatedProfile;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_profile == null) {
      return Scaffold(
        backgroundColor: Colors.transparent,
        body: StitchBackground(
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                children: [
                  const AppHeader(title: 'My profile', showBackButton: true),
                  const SizedBox(height: 12),
                  Expanded(child: _isLoading ? const PageSkeleton() : EmptyState.error(title: 'Could not load your profile', message: 'Check your connection and try again.', onAction: _loadProfileData)),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: StitchBackground(
        child: SafeArea(
          child: NestedScrollView(
            headerSliverBuilder: (context, innerBoxIsScrolled) {
              return [
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                    child: AppHeader(
title: 'My profile',
showBackButton: true,
actions: [
IconButton(
                            onPressed: _profile == null
                                ? null
                                : () async {
                                    final updated =
                                        await Navigator.push<EmployeeProfile>(
                                      context,
                                      MaterialPageRoute(
                                        builder: (_) => ProfileEditPage(
                                          profile: _profile!,
                                        ),
                                      ),
                                    );
                                    if (updated != null) {
                                      setState(() => _profile = updated);
                                    }
                                  },
                            icon: const Icon(Icons.edit_rounded, size: 20),
                            tooltip: 'Edit profile',
                          ),
IconButton(
                            onPressed: () => Navigator.pushNamed(context, '/change-password'),
                            icon: const Icon(Icons.lock_reset_rounded, size: 22),
                            tooltip: 'Security',
                          ),
],
),
                  ),
                ),
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: ProfileMetaCard(
                      profile: _profile!,
                      onPhotoUpdated: _onPhotoUpdated,
                    ),
                  ),
                ),
                SliverPersistentHeader(
                  pinned: true,
                  delegate: _SliverAppBarDelegate(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      child: PillTabs(controller: _tabController, tabs: const [Tab(text: 'About'), Tab(text: 'Company'), Tab(text: 'My team')]),
                    ),
                  ),
                ),
              ];
            },
            body: TabBarView(
              controller: _tabController,
              children: [
                // Profile Tab - Merge Personal + Work
                _buildTabContent([ProfileFacts(profile: _profile!)]),
                // Org Hierarchy Tab
                _buildTabContent([
                  _orgHierarchy != null
                      ? OrganizationHierarchyCard(
                          hierarchy: _orgHierarchy!,
                          currentUserId: _currentUserId,
                          onNodeTap: _showEmployeeDetail,
                        )
                      : const EmptyState(icon: Icons.account_tree_rounded, title: 'No chart to show', message: 'The company chart is not available right now. Pull down to try again.'),
                ]),
                // Reporting Line Tab
                _buildTabContent([
                  _reportingLine != null
                      ? ReportingLineCard(
                          reportingLine: _reportingLine!,
                          currentUserId: _currentUserId,
                          onNodeTap: _showEmployeeDetail,
                          hierarchy: _hierarchy,
                          reportees: _reportees,
                        )
                      : const EmptyState(icon: Icons.groups_rounded, title: 'No team to show', message: 'Your reporting line is not available right now. Pull down to try again.'),
                ]),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTabContent(List<Widget> children) {
    return RefreshIndicator(
      onRefresh: _loadProfileData,
      color: AppStitchTheme.primary,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: children,
      ),
    );
  }
}

class _SliverAppBarDelegate extends SliverPersistentHeaderDelegate {
  final Widget child;

  _SliverAppBarDelegate({required this.child});

  @override
  double get minExtent => 72.0;
  @override
  double get maxExtent => 72.0;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    return Container(
      color: Colors.transparent,
      child: child,
    );
  }

  @override
  bool shouldRebuild(_SliverAppBarDelegate oldDelegate) => false;
}

