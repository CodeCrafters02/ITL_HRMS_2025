import type { TFunction } from 'i18next';
import type { SideNavSection } from '../Common/SideNav';
import IconMenuDashboard from '../Icon/Menu/IconMenuDashboard';
import IconMenuCalendar from '../Icon/Menu/IconMenuCalendar';
import IconMenuChat from '../Icon/Menu/IconMenuChat';
import IconMenuCharts from '../Icon/Menu/IconMenuCharts';
import IconMenuForms from '../Icon/Menu/IconMenuForms';
import IconMenuUsers from '../Icon/Menu/IconMenuUsers';
import IconMenuComponents from '../Icon/Menu/IconMenuComponents';
import IconMenuInvoice from '../Icon/Menu/IconMenuInvoice';
import IconMenuNotes from '../Icon/Menu/IconMenuNotes';
import IconMenuDocumentation from '../Icon/Menu/IconMenuDocumentation';
import IconOpenBook from '../Icon/IconOpenBook';
import IconBook from '../Icon/IconBook';
import IconAward from '../Icon/IconAward';
import IconSend from '../Icon/IconSend';
import IconStar from '../Icon/IconStar';
import IconListCheck from '../Icon/IconListCheck';
import IconTrendingUp from '../Icon/IconTrendingUp';
import IconHome from '../Icon/IconHome';
import IconBox from '../Icon/IconBox';
import IconDesktop from '../Icon/IconDesktop';
import IconCashBanknotes from '../Icon/IconCashBanknotes';
import { openTeamsChat } from '../../utils/teams';

export type EmployeeNavMode = 'main' | 'performance' | 'lms';

export const getEmployeeNavMode = (pathname: string): EmployeeNavMode => {
    if (pathname.startsWith('/employee/performance')) return 'performance';
    if (pathname.startsWith('/employee/learning-management')) return 'lms';
    return 'main';
};

export interface EmployeeNavCounts {
    isManager: boolean;
    myTasks: number;
    assetRequests: number;
    loanApprovals: number;
    reimbursementApprovals: number;
    leaveApprovals: number;
    leaveApplication: number;
    assignTask: number;
    requestsFolder: number;
    reimbursementFolder: number;
}

export const buildEmployeeNav = (mode: EmployeeNavMode, t: TFunction, c: EmployeeNavCounts): SideNavSection[] => {
    const back = { items: [{ label: t('Back to dashboard'), to: '/employee/dashboard', variant: 'back' as const }] };

    if (mode === 'lms') {
        return [
            back,
            {
                title: t('Learning'),
                items: [
                    { label: t('Overview'), to: '/employee/learning-management', end: true, icon: <IconMenuCharts /> },
                    { label: t('My courses'), to: '/employee/learning-management/my-learning', icon: <IconBook /> },
                    { label: t('Course catalog'), to: '/employee/learning-management/course-catalog', icon: <IconOpenBook /> },
                    { label: t('Certificates'), to: '/employee/learning-management/certifications', icon: <IconAward /> },
                    { label: t('Training requests'), to: '/employee/learning-management/training-requests', icon: <IconSend /> },
                    { label: t('Course reviews'), to: '/employee/learning-management/reviews', icon: <IconStar /> },
                ],
            },
        ];
    }

    if (mode === 'performance') {
        return [
            back,
            {
                title: t('Performance'),
                items: [
                    { label: t('Overview'), to: '/employee/performance', end: true, icon: <IconMenuCharts /> },
                    {
                        key: 'emp-perf-goals',
                        label: t('Goals'),
                        icon: <IconMenuForms />,
                        children: [
                            { label: t('My KRAs'), to: '/employee/performance/kras' },
                            { label: t('Choose KRAs'), to: '/employee/performance/self-map-kras' },
                            { label: t('Score KRAs'), to: '/employee/performance/kra-review' },
                        ],
                    },
                    { label: t('Skills'), to: '/employee/performance/skill-upgrades', icon: <IconTrendingUp /> },
                    {
                        key: 'emp-perf-feedback',
                        label: t('Feedback'),
                        icon: <IconMenuChat />,
                        children: [
                            { label: t('Feedback received'), to: '/employee/performance/feedback-received' },
                            { label: t('Feedback given'), to: '/employee/performance/feedback-provided' },
                            { label: t('My team’s feedback'), to: '/employee/performance/manager-direct-feedback' },
                        ],
                    },
                    {
                        key: 'emp-perf-appraisal',
                        label: t('Appraisals'),
                        icon: <IconAward />,
                        children: [
                            { label: t('Self appraisal'), to: '/employee/performance/self-appraisal' },
                            { label: t('Peer reviews'), to: '/employee/performance/peer-appraisal' },
                            { label: t('Team reviews'), to: '/employee/performance/manager-appraisal' },
                            { label: t('Appraisal history'), to: '/employee/performance/appraisal-history' },
                            { label: t('Deadline extensions'), to: '/employee/performance/extension-status' },
                        ],
                    },
                ],
            },
        ];
    }

    return [
        {
            items: [
                { label: t('Dashboard'), to: '/employee/dashboard', icon: <IconMenuDashboard /> },
                { label: t('My tasks'), to: '/employee/my-tasks', icon: <IconMenuNotes />, badge: c.myTasks },
                { label: t('Calendar'), to: '/employee/calendar', icon: <IconMenuCalendar /> },
            ],
        },
        {
            title: t('Time and pay'),
            items: [
                { label: t('Attendance'), to: '/employee/attendance-history', icon: <IconMenuCharts /> },
                { label: t('Leave'), to: '/employee/leave-application', icon: <IconMenuCalendar />, badge: c.leaveApplication },
                { label: t('Work from home'), to: '/employee/wfh-request', icon: <IconHome /> },
                { label: t('My payslips'), to: '/employee/my-payslips', icon: <IconMenuInvoice /> },
                {
                    key: 'reimbursement',
                    label: t('Expenses'),
                    icon: <IconCashBanknotes />,
                    badge: c.reimbursementFolder,
                    children: [
                        { label: t('Claim an expense'), to: '/employee/reimbursement/request' },
                        { label: t('My claims'), to: '/employee/reimbursement/status' },
                    ],
                },
                { label: t('Loans'), to: '/employee/loan-application', icon: <IconMenuForms /> },
            ],
        },
        {
            title: t('Workplace'),
            items: [
                { label: t('Book a seat'), to: '/employee/seat-booking', icon: <IconDesktop /> },
                { label: t('Book a room'), to: '/employee/conference-room-booking', icon: <IconMenuComponents /> },
                { label: t('Assets and supplies'), to: '/employee/asset-requests', icon: <IconBox />, badge: c.assetRequests },
            ],
        },
        {
            title: t('My team'),
            items: [
                { label: t('Reportees'), to: '/employee/reportees', icon: <IconMenuUsers /> },
                ...(c.isManager
                    ? [
                          { label: t('Team leave'), to: '/employee/leave-approval', icon: <IconMenuCalendar />, badge: c.leaveApprovals },
                          { label: t('Assign tasks'), to: '/employee/assign-task', icon: <IconListCheck />, badge: c.assignTask },
                      ]
                    : []),
            ],
        },
        {
            title: t('Company'),
            items: [
                { label: t('Company policies'), to: '/employee/company-policy', icon: <IconMenuDocumentation /> },
                { label: t('Referrals'), to: '/employee/references', icon: <IconSend /> },
                { label: t('Learning corner'), to: '/employee/learning-corner', icon: <IconOpenBook /> },
                { label: t('Chat in Teams'), action: () => openTeamsChat(), icon: <IconMenuChat /> },
            ],
        },
    ];
};
