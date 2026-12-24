import { useEffect, useState } from 'react';
import { Workspaces } from '../../components/Common/Workspaces';
import IconOpenBook from '../../components/Icon/IconOpenBook';
import IconTrendingUp from '../../components/Icon/IconTrendingUp';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { apiRequest, usePage } from '../../components/Master';

const total = (d: any) => (Array.isArray(d) ? d.length : d?.count ?? 0);
const waiting = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'} waiting for you`;

const AdminHub = () => {
    usePage('Workspaces');
    const [todo, setTodo] = useState<{ hr?: number; extensions?: number; training?: number }>({});
    useEffect(() => {
        const read = (path: string, key: string, pick: (d: any) => number) =>
            apiRequest(path)
                .then((d) => setTodo((t) => ({ ...t, [key]: pick(d) })))
                .catch(() => undefined); // the workspaces still open without the counts
        read('/app/admin-dashboard/', 'hr', (d) => (Object.values(d.pending || {}) as number[]).reduce((a, b) => a + (Number(b) || 0), 0));
        read('/employee/appraisal-extensions/?status=pending', 'extensions', total);
        read('/employee/training-requests/?status=pending&limit=1', 'training', total);
    }, []);
    const sum = (todo.hr || 0) + (todo.extensions || 0) + (todo.training || 0);
    return (
        <Workspaces
            path="/admin/hub"
            headline={sum ? `${sum} ${sum === 1 ? 'request needs' : 'requests need'} your decision. Choose where to start.` : 'Choose where you want to work today.'}
            spaces={[
                {
                    title: 'HR management',
                    text: 'Employees, attendance, leave, seats, assets and everything your company runs on.',
                    icon: <IconUsersGroup />,
                    to: '/admin/dashboard',
                    todo: todo.hr ? { text: waiting(todo.hr, 'request'), to: '/admin/dashboard' } : null,
                    links: [
                        ['Employee register', '/admin/employee-register'],
                        ['Attendance logs', '/admin/attendance-logs'],
                        ['Leave approval', '/admin/leave-approval'],
                        ['Calendar', '/admin/calendar'],
                    ],
                },
                {
                    title: 'Performance',
                    text: 'Set goals, run appraisals, collect feedback and apply the raises people earn.',
                    icon: <IconTrendingUp />,
                    to: '/admin/performance',
                    todo: todo.extensions ? { text: waiting(todo.extensions, 'extension request'), to: '/admin/performance/review-extensions' } : null,
                    links: [
                        ['Appraisal cycles', '/admin/performance/appraisal-cycles'],
                        ['Assign KRAs', '/admin/performance/assign-kras'],
                        ['Appraisal results', '/admin/performance/export-module'],
                        ['Feedback', '/admin/performance/track-feedback'],
                    ],
                },
                {
                    title: 'Learning',
                    text: 'Build courses and quizzes, assign required training and issue certificates.',
                    icon: <IconOpenBook />,
                    to: '/admin/learning-management',
                    todo: todo.training ? { text: waiting(todo.training, 'training request'), to: '/admin/learning-management/training-requests' } : null,
                    links: [
                        ['Courses', '/admin/learning-management/course-catalog'],
                        ['Quizzes', '/admin/learning-management/quizzes'],
                        ['Required training', '/admin/learning-management/compliance-training'],
                        ['Certificates', '/admin/learning-management/certifications'],
                    ],
                },
            ]}
        />
    );
};

export default AdminHub;
