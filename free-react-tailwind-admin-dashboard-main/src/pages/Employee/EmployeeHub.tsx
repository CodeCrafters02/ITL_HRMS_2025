import { useEffect, useState } from 'react';
import { Workspaces } from '../../components/Common/Workspaces';
import IconHome from '../../components/Icon/IconHome';
import IconOpenBook from '../../components/Icon/IconOpenBook';
import IconTrendingUp from '../../components/Icon/IconTrendingUp';
import { apiRequest, usePage } from '../../components/Master';

const EmployeeHub = () => {
    usePage('Workspaces');
    const [reviews, setReviews] = useState(0);
    const [courses, setCourses] = useState(0);
    useEffect(() => {
        apiRequest('/employee/appraisal-evaluations/my_feedback_targets/')
            .then((d) => setReviews((d.targets || []).filter((t: any) => !t.already_submitted).length))
            .catch(() => undefined);
        apiRequest('/employee/enrollments/?limit=100')
            .then((d) => setCourses((d.results || d || []).filter((e: any) => ['enrolled', 'in_progress'].includes(e.status)).length))
            .catch(() => undefined);
    }, []);
    const parts = [reviews && `${reviews} ${reviews === 1 ? 'review' : 'reviews'} to write`, courses && `${courses} ${courses === 1 ? 'course' : 'courses'} to finish`].filter(Boolean);
    return (
        <Workspaces
            path="/employee/hub"
            headline={parts.length ? `You have ${parts.join(' and ')}.` : 'Choose where you want to work today.'}
            spaces={[
                {
                    title: 'My work',
                    text: 'Check in, see your tasks, apply for leave and read company news.',
                    icon: <IconHome />,
                    to: '/employee/dashboard',
                    links: [
                        ['Leave', '/employee/leave-application'],
                        ['My tasks', '/employee/my-tasks'],
                        ['Attendance', '/employee/attendance-history'],
                        ['Payslips', '/employee/my-payslips'],
                    ],
                },
                {
                    title: 'Performance',
                    text: 'See your goals and ratings, write appraisals and share feedback.',
                    icon: <IconTrendingUp />,
                    to: '/employee/performance',
                    todo: reviews ? { text: `${reviews} ${reviews === 1 ? 'review is' : 'reviews are'} waiting for you`, to: '/employee/performance' } : null,
                    links: [
                        ['My KRAs', '/employee/performance/kras'],
                        ['Self appraisal', '/employee/performance/self-appraisal'],
                        ['Feedback received', '/employee/performance/feedback-received'],
                        ['Appraisal history', '/employee/performance/appraisal-history'],
                    ],
                },
                {
                    title: 'Learning',
                    text: 'Take courses, pass quizzes and collect certificates.',
                    icon: <IconOpenBook />,
                    to: '/employee/learning-management',
                    todo: courses ? { text: `${courses} ${courses === 1 ? 'course' : 'courses'} to finish`, to: '/employee/learning-management/my-learning' } : null,
                    links: [
                        ['My courses', '/employee/learning-management/my-learning'],
                        ['Course catalog', '/employee/learning-management/course-catalog'],
                        ['Certificates', '/employee/learning-management/certifications'],
                        ['Training requests', '/employee/learning-management/training-requests'],
                    ],
                },
            ]}
        />
    );
};

export default EmployeeHub;
