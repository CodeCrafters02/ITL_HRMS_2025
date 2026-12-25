import 'package:flutter/material.dart';
import '../models/nav_item_model.dart';

/// Bottom navigation bar items
class BottomNavItems {
  static const List<NavItem> items = [
    NavItem(
      name: 'Dashboard',
      icon: Icons.dashboard_rounded,
      path: '/employee/dashboard',
    ),
    NavItem(name: 'My tasks', icon: Icons.task_alt_rounded, path: '/employee/my-tasks'),
    NavItem(
      name: 'Attendance',
      icon: Icons.calendar_today_rounded,
      path: '/employee/attendance',
    ),
    NavItem(
      name: 'Payslips',
      icon: Icons.payments_rounded,
      path: '/employee/my-payslips',
    ),
  ];
}

/// Drawer navigation items matching React sidebar
class DrawerNavItems {
  static List<NavGroup> getItems({bool isReportingManager = false}) {
    final groups = [
      const NavGroup(
        title: 'Plan',
        items: [
          NavItem(
            name: 'Calendar',
            icon: Icons.calendar_month_rounded,
            path: '/employee/personal-calendar',
          ),
        ],
      ),
      const NavGroup(
        title: 'Time off',
        items: [
          NavItem(
            name: 'Leave',
            icon: Icons.event_note_rounded,
            path: '/employee/leave-application',
          ),
          NavItem(
            name: 'Work from home',
            icon: Icons.home_work_rounded,
            path: '/employee/wfh-request',
          ),
        ],
      ),
      const NavGroup(
        title: 'Money',
        items: [
          NavItem(
            name: 'Loans',
            icon: Icons.account_balance_rounded,
            path: '/employee/loan-application',
          ),
          NavItem(
            name: 'Expense claims',
            icon: Icons.payments_rounded,
            path: '/employee/reimbursement',
          ),
        ],
      ),
      const NavGroup(
        title: 'Office',
        items: [
          NavItem(
            name: 'Book a seat',
            icon: Icons.event_seat_rounded,
            path: '/employee/seat-booking',
          ),
          NavItem(
            name: 'Book a room',
            icon: Icons.meeting_room_rounded,
            path: '/employee/room-booking',
          ),
          NavItem(
            name: 'Assets and supplies',
            icon: Icons.inventory_2_rounded,
            path: '/employee/asset-requests',
          ),
        ],
      ),
      const NavGroup(
        title: 'Resources',
        items: [
          NavItem(
            name: 'Learning corner',
            icon: Icons.school_rounded,
            path: '/employee/learning-corner',
          ),
          NavItem(
            name: 'Company policies',
            icon: Icons.policy_rounded,
            path: '/employee/company-policy',
          ),
          NavItem(
            name: 'References',
            icon: Icons.folder_shared_rounded,
            path: '/employee/references',
          ),
        ],
      ),
    ];

    if (isReportingManager) {
      groups.add(
        const NavGroup(
          title: 'My team',
          items: [
            NavItem(
              name: 'Team members',
              icon: Icons.people_alt_rounded,
              path: '/employee/reportees',
            ),
            NavItem(
              name: 'Assign tasks',
              icon: Icons.assignment_rounded,
              path: '/employee/assign-task',
              isConditional: true,
            ),
            NavItem(
              name: 'Leave requests',
              icon: Icons.event_available_rounded,
              path: '/employee/leave-request',
              isConditional: true,
            ),
          ],
        ),
      );
    }

    return groups;
  }
}
