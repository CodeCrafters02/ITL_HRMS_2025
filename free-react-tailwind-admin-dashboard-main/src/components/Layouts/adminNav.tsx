import IconClock from '../Icon/IconClock';
import type { TFunction } from 'i18next';
import type { SideNavSection } from '../Common/SideNav';
import IconMenuDashboard from '../Icon/Menu/IconMenuDashboard';
import IconMenuCalendar from '../Icon/Menu/IconMenuCalendar';
import IconMenuChat from '../Icon/Menu/IconMenuChat';
import IconMenuCharts from '../Icon/Menu/IconMenuCharts';
import IconMenuForms from '../Icon/Menu/IconMenuForms';
import IconMenuUsers from '../Icon/Menu/IconMenuUsers';
import IconMenuComponents from '../Icon/Menu/IconMenuComponents';
import IconMenuElements from '../Icon/Menu/IconMenuElements';
import IconMenuInvoice from '../Icon/Menu/IconMenuInvoice';
import IconMenuNotes from '../Icon/Menu/IconMenuNotes';
import IconBook from '../Icon/IconBook';
import IconAward from '../Icon/IconAward';
import IconSend from '../Icon/IconSend';
import IconUsersGroup from '../Icon/IconUsersGroup';
import IconListCheck from '../Icon/IconListCheck';
import IconSettings from '../Icon/IconSettings';
import IconBox from '../Icon/IconBox';
import IconCashBanknotes from '../Icon/IconCashBanknotes';
import IconDesktop from '../Icon/IconDesktop';
import IconHome from '../Icon/IconHome';
import IconBell from '../Icon/IconBell';

import { openTeamsChat } from '../../utils/teams';
export type AdminNavMode = 'hr' | 'performance' | 'lms' | 'hub';

export const getAdminNavMode = (pathname: string): AdminNavMode => {
    if (['/admin/hub', '/admin/learning'].includes(pathname)) return 'hub';
    if (pathname.startsWith('/admin/performance')) return 'performance';
    if (pathname.startsWith('/admin/learning-management')) return 'lms';
    return 'hr';
};

export const adminScopeLabel = (mode: AdminNavMode, t: TFunction) => (mode === 'performance' ? t('Performance') : mode === 'lms' ? t('Learning') : t('HR management'));

export const buildAdminNav = (mode: AdminNavMode, t: TFunction): SideNavSection[] => {
    if (mode === 'hub') return [];

    if (mode === 'lms') {
        const at = '/admin/learning-management';
        return [
            { items: [{ label: t('Back to workspaces'), to: '/admin/hub', variant: 'back' }] },
            { items: [{ label: t('Overview'), to: at, end: true, icon: <IconMenuCharts /> }] },
            {
                title: t('Content'),
                items: [
                    { label: t('Courses'), to: `${at}/course-catalog`, icon: <IconBook /> },
                    { label: t('Quizzes'), to: `${at}/quizzes`, icon: <IconListCheck /> },
                ],
            },
            {
                title: t('People'),
                items: [
                    { label: t('Required training'), to: `${at}/compliance-training`, icon: <IconUsersGroup /> },
                    { label: t('Training requests'), to: `${at}/training-requests`, icon: <IconSend /> },
                    { label: t('Certificates'), to: `${at}/certifications`, icon: <IconAward /> },
                ],
            },
            { title: t('Setup'), items: [{ label: t('Learning setup'), to: `${at}/administration`, icon: <IconSettings /> }] },
        ];
    }

    if (mode === 'performance') {
        const at = '/admin/performance';
        return [
            { items: [{ label: t('Back to workspaces'), to: '/admin/hub', variant: 'back' }] },
            { items: [{ label: t('Overview'), to: at, end: true, icon: <IconMenuCharts /> }] },
            {
                title: t('People'),
                items: [
                    { label: t('Employee profiles'), to: `${at}/search-profile`, icon: <IconMenuUsers /> },
                    { label: t('Feedback'), to: `${at}/track-feedback`, icon: <IconSend /> },
                ],
            },
            {
                title: t('Goals'),
                items: [
                    { label: t('KRA library'), to: `${at}/kra-registry`, icon: <IconBook /> },
                    { label: t('Assign KRAs'), to: `${at}/assign-kras`, icon: <IconListCheck /> },
                    { label: t('Assign in bulk'), to: `${at}/bulk-map`, icon: <IconUsersGroup /> },
                    { label: t('KRA scores'), to: `${at}/kra-review`, icon: <IconAward /> },
                ],
            },
            {
                title: t('Appraisals'),
                items: [
                    { label: t('Appraisal cycles'), to: `${at}/appraisal-cycles`, icon: <IconMenuCalendar /> },
                    {
                        key: 'adminPeerReviews',
                        label: t('Peer reviews'),
                        icon: <IconMenuUsers />,
                        children: [
                            { label: t('Peer reviewers'), to: `${at}/multi-rater-selection` },
                            { label: t('Progress'), to: `${at}/multi-rater-log` },
                        ],
                    },
                    { label: t('HR appraisal'), to: `${at}/appraisal`, icon: <IconMenuForms /> },
                    { label: t('Extension requests'), to: `${at}/review-extensions`, icon: <IconClock /> },
                    { label: t('Appraisal results'), to: `${at}/export-module`, icon: <IconMenuInvoice /> },
                ],
            },
        ];
    }

    return [
        { items: [{ label: t('Dashboard'), to: '/admin/dashboard', icon: <IconMenuDashboard /> }] },
        {
            title: t('People'),
            items: [
                {
                    key: 'employees',
                    label: t('Employees'),
                    icon: <IconMenuUsers />,
                    children: [
                        { label: t('Employee register'), to: '/admin/employee-register' },
                        { label: t('Microsoft Entra directory'), to: '/admin/entra-directory' },
                        { label: t('Registration requests'), to: '/admin/registration-requests' },
                        { label: t('Relieved employees'), to: '/admin/relieved-employees' },
                    ],
                },
                {
                    key: 'hiring',
                    label: t('Hiring and letters'),
                    icon: <IconMenuForms />,
                    children: [
                        { label: t('Recruitment'), to: '/admin/recruitment' },
                        { label: t('Employee references'), to: '/admin/employee-references' },
                        { label: t('Letter templates'), to: '/admin/letter-templates' },
                    ],
                },
                {
                    key: 'tasks',
                    label: t('Tasks'),
                    icon: <IconMenuNotes />,
                    children: [
                        { label: t('Assign tasks'), to: '/admin/assign-task' },
                        { label: t('Reportees'), to: '/admin/reportees' },
                    ],
                },
            ],
        },
        {
            title: t('Time and leave'),
            items: [
                {
                    key: 'attendance',
                    label: t('Attendance'),
                    icon: <IconMenuCharts />,
                    children: [
                        { label: t('Attendance logs'), to: '/admin/attendance-logs' },
                        { label: t('Attendance details'), to: '/admin/attendance-details' },
                        { label: t('Assign shifts'), to: '/admin/assign-shifts' },
                    ],
                },
                {
                    key: 'leave',
                    label: t('Leave'),
                    icon: <IconMenuCalendar />,
                    children: [
                        { label: t('Leave approval'), to: '/admin/leave-approval' },
                        { label: t('Leave history'), to: '/admin/leave-history' },
                    ],
                },
                { label: t('Work from home'), to: '/admin/wfh-management', icon: <IconHome /> },
            ],
        },
        {
            title: t('Workplace'),
            items: [
                {
                    key: 'seats',
                    label: t('Seats'),
                    icon: <IconDesktop />,
                    children: [
                        { label: t('Seat approvals'), to: '/admin/seat-approvals' },
                        { label: t('Seat bookings'), to: '/admin/seat-bookings-overview' },
                    ],
                },
                {
                    key: 'rooms',
                    label: t('Conference rooms'),
                    icon: <IconMenuComponents />,
                    children: [
                        { label: t('Room bookings'), to: '/admin/conference-room/overview' },
                        { label: t('Room approvals'), to: '/admin/conference-room/approval' },
                        { label: t('Room layout'), to: '/admin/conference-room/structure' },
                    ],
                },
                { label: t('Assets and inventory'), to: '/admin/assets-inventory', icon: <IconBox /> },
                { label: t('Reimbursements'), to: '/admin/reimbursement/history', icon: <IconCashBanknotes /> },
            ],
        },
        {
            title: t('Communication'),
            items: [
                { label: t('Announcements'), to: '/admin/notifications', icon: <IconBell /> },
                { label: t('Calendar'), to: '/admin/calendar', icon: <IconMenuCalendar /> },
                { label: t('Outlook'), to: '/admin/outlook', icon: <IconSend /> },
                { label: t('Teams chat'), action: () => openTeamsChat(), icon: <IconMenuChat /> },
                { label: t('Learning corner'), to: '/admin/learning-corner', icon: <IconBook /> },
            ],
        },
        {
            title: t('Setup'),
            items: [
                {
                    key: 'organisation',
                    label: t('Organisation'),
                    icon: <IconUsersGroup />,
                    children: [
                        { label: t('Departments'), to: '/admin/branch-mgt/department' },
                        { label: t('Designations'), to: '/admin/branch-mgt/designation' },
                        { label: t('Levels'), to: '/admin/branch-mgt/level' },
                        { label: t('Office structure'), to: '/admin/configuration/office-structure' },
                    ],
                },
                {
                    key: 'work-rules',
                    label: t('Work rules'),
                    icon: <IconListCheck />,
                    children: [
                        { label: t('Shifts'), to: '/admin/configuration/shift' },
                        { label: t('Breaks'), to: '/admin/configuration/break-config' },
                        { label: t('Working days'), to: '/admin/configuration/department-wise-working-days' },
                        { label: t('Leave policies'), to: '/admin/configuration/leave-count' },
                        { label: t('Company policies'), to: '/admin/configuration/company-policies' },
                        { label: t('Geofencing'), to: '/admin/geofencing' },
                    ],
                },
                { label: t('Branding and theme'), to: '/admin/branding', icon: <IconMenuElements /> },
                { label: t('Payroll integration'), to: '/admin/payroll-integration', icon: <IconSettings /> },
            ],
        },
    ];
};
