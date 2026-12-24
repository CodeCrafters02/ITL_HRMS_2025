/** Page title and menu group for HR, Performance and Learning pages, shown in the top bar. */
const T: Record<string, [title: string, group?: string]> = {
    '/users/profile': ['My profile'],
    '/users/user-account-settings': ['Account settings'],
    '/admin/dashboard': ['Dashboard'],
    '/admin/employee-register': ['Employee register', 'People'],
    '/admin/employee-register/new': ['Add employee', 'People'],
    '/admin/entra-directory': ['Microsoft Entra directory', 'People'],
    '/admin/registration-requests': ['Registration requests', 'People'],
    '/admin/recruitment': ['Recruitment', 'People'],
    '/admin/relieved-employees': ['Relieved employees', 'People'],
    '/admin/letter-templates': ['Letter templates', 'People'],
    '/admin/employee-references': ['Employee references', 'People'],
    '/admin/assign-task': ['Assign tasks', 'Tasks'],
    '/admin/reportees': ['Reportees', 'Tasks'],
    '/admin/attendance-logs': ['Attendance logs', 'Time and leave'],
    '/admin/attendance-details': ['Attendance details', 'Time and leave'],
    '/admin/assign-shifts': ['Assign shifts', 'Time and leave'],
    '/admin/leave-approval': ['Leave approval', 'Time and leave'],
    '/admin/leave-history': ['Leave history', 'Time and leave'],
    '/admin/wfh-management': ['Work from home', 'Time and leave'],
    '/admin/reimbursement/history': ['Reimbursements', 'Workplace'],
    '/admin/seat-approvals': ['Seat approvals', 'Workplace'],
    '/admin/seat-bookings-overview': ['Seat bookings', 'Workplace'],
    '/admin/conference-room/overview': ['Room bookings', 'Workplace'],
    '/admin/conference-room/approval': ['Room approvals', 'Workplace'],
    '/admin/conference-room/structure': ['Room layout', 'Workplace'],
    '/admin/assets-inventory': ['Assets and inventory', 'Workplace'],
    '/admin/calendar': ['Calendar', 'Communication'],
    '/admin/outlook': ['Outlook', 'Communication'],
    '/admin/notifications': ['Announcements', 'Communication'],
    '/admin/learning-corner': ['Learning corner', 'Communication'],
    '/admin/branch-mgt/department': ['Departments', 'Setup'],
    '/admin/branch-mgt/designation': ['Designations', 'Setup'],
    '/admin/branch-mgt/level': ['Levels', 'Setup'],
    '/admin/configuration/office-structure': ['Office structure', 'Setup'],
    '/admin/configuration/shift': ['Shifts', 'Setup'],
    '/admin/configuration/break-config': ['Breaks', 'Setup'],
    '/admin/configuration/department-wise-working-days': ['Working days', 'Setup'],
    '/admin/configuration/leave-count': ['Leave policies', 'Setup'],
    '/admin/configuration/company-policies': ['Company policies', 'Setup'],
    '/admin/geofencing': ['Geofencing', 'Setup'],
    '/admin/branding': ['Branding and theme', 'Setup'],
    '/admin/payroll-integration': ['Payroll integration', 'Setup'],
    '/admin/hub': ['Workspaces'],
    '/admin/performance': ['Overview'],
    '/admin/performance/search-profile': ['Employee profiles', 'People'],
    '/admin/performance/assign-kras': ['Assign KRAs', 'Goals'],
    '/admin/performance/bulk-map': ['Assign KRAs in bulk', 'Goals'],
    '/admin/performance/kra-registry': ['KRA library', 'Goals'],
    '/admin/performance/kra-review': ['KRA scores', 'Goals'],
    '/admin/performance/track-feedback': ['Feedback', 'People'],
    '/admin/performance/appraisal-cycles': ['Appraisal cycles', 'Appraisals'],
    '/admin/performance/multi-rater-selection': ['Peer reviewers', 'Appraisals'],
    '/admin/performance/multi-rater-log': ['Peer review progress', 'Appraisals'],
    '/admin/performance/appraisal': ['HR appraisal', 'Appraisals'],
    '/admin/performance/review-extensions': ['Extension requests', 'Appraisals'],
    '/admin/performance/export-module': ['Appraisal results', 'Appraisals'],
    '/admin/learning-management': ['Overview'],
    '/admin/learning-management/course-catalog': ['Courses'],
    '/admin/learning-management/quizzes': ['Quizzes'],
    '/admin/learning-management/compliance-training': ['Required training'],
    '/admin/learning-management/training-requests': ['Training requests'],
    '/admin/learning-management/certifications': ['Certificates'],
    '/admin/learning-management/administration': ['Learning setup'],
    '/employee/hub': ['Workspaces'],
    '/employee/learning-corner': ['Learning corner'],
    '/employee/dashboard': ['Dashboard'],
    '/employee/my-tasks': ['My tasks'],
    '/employee/calendar': ['Calendar'],
    '/employee/outlook': ['Outlook'],
    '/employee/notifications': ['Notifications'],
    '/employee/attendance-history': ['Attendance', 'Time and pay'],
    '/employee/leave-application': ['Leave', 'Time and pay'],
    '/employee/wfh-request': ['Work from home', 'Time and pay'],
    '/employee/my-payslips': ['My payslips', 'Time and pay'],
    '/employee/loan-application': ['Loans', 'Time and pay'],
    '/employee/reimbursement/request': ['Claim an expense', 'Time and pay'],
    '/employee/reimbursement/status': ['My claims', 'Time and pay'],
    '/employee/asset-requests': ['Assets and supplies', 'Workplace'],
    '/employee/seat-booking': ['Book a seat', 'Workplace'],
    '/employee/conference-room-booking': ['Book a meeting room', 'Workplace'],
    '/employee/reportees': ['Reportees', 'My team'],
    '/employee/leave-approval': ['Team leave', 'My team'],
    '/employee/assign-task': ['Assign tasks', 'My team'],
    '/employee/references': ['Referrals', 'Company'],
    '/employee/company-policy': ['Company policies', 'Company'],
    '/employee/performance': ['Overview'],
    '/employee/performance/kras': ['My KRAs', 'Goals'],
    '/employee/performance/self-map-kras': ['Choose KRAs', 'Goals'],
    '/employee/performance/kra-review': ['Score KRAs', 'Goals'],
    '/employee/performance/skill-upgrades': ['Skills'],
    '/employee/performance/feedback-received': ['Feedback received', 'Feedback'],
    '/employee/performance/feedback-provided': ['Feedback given', 'Feedback'],
    '/employee/performance/manager-direct-feedback': ['My team’s feedback', 'Feedback'],
    '/employee/performance/self-appraisal': ['Self appraisal', 'Appraisals'],
    '/employee/performance/peer-appraisal': ['Peer reviews', 'Appraisals'],
    '/employee/performance/manager-appraisal': ['Team reviews', 'Appraisals'],
    '/employee/performance/appraisal-history': ['Appraisal history', 'Appraisals'],
    '/employee/performance/extension-status': ['Deadline extensions', 'Appraisals'],
    '/employee/learning-management': ['Overview'],
    '/employee/learning-management/my-learning': ['My courses'],
    '/employee/learning-management/course-catalog': ['Course catalog'],
    '/employee/learning-management/certifications': ['Certificates'],
    '/employee/learning-management/training-requests': ['Training requests'],
    '/employee/learning-management/reviews': ['Course reviews'],
};

const PREFIXES: [string, string, string][] = [
    ['/admin/employee-register/', 'Employee', 'People'],
    ['/employee/learning-management/course-player/', 'Course', 'My courses'],
];

/** The area a page belongs to, with its first page */
const homeOf = (path: string): [string, string] | null => {
    if (path.startsWith('/users/')) return ['Dashboard', `/${localStorage.getItem('user_role') || 'employee'}/dashboard`];
    const side = path.startsWith('/employee') ? '/employee' : '/admin';
    if (path === `${side}/hub`) return null;
    if (path.startsWith(`${side}/performance`)) return ['Performance', `${side}/performance`];
    if (path.startsWith(`${side}/learning-management`)) return ['Learning', `${side}/learning-management`];
    if (side === '/employee') return ['Dashboard', '/employee/dashboard'];
    return ['HR management', '/admin/dashboard'];
};

export const adminTitle = (pathname: string) => {
    const path = pathname.replace(/\/$/, '');
    const hit = T[path] || PREFIXES.filter(([p]) => path.startsWith(p)).map(([, title, group]) => [title, group])[0];
    return hit ? { title: hit[0], group: hit[1], home: homeOf(path) } : null;
};

/** Pages for the search box in the top bar. Overview pages carry the name of their area. */
const pagesOf = (side: string) =>
    Object.entries(T)
        .filter(([path]) => path.startsWith(side))
        .map(([path, [label]]) => ({ label: label === 'Overview' ? `${homeOf(path)?.[0]} overview` : label, path }));
export const adminPages = pagesOf('/admin/');
export const growthPages = pagesOf('/employee/');
