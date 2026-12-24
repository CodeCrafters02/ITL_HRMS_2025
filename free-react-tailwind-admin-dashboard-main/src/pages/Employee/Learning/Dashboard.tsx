import { Link } from 'react-router-dom';
import IconAward from '../../../components/Icon/IconAward';
import IconBook from '../../../components/Icon/IconBook';
import IconChecks from '../../../components/Icon/IconChecks';
import IconClock from '../../../components/Icon/IconClock';
import { Certificate, CourseImage, Enrollment, LearningBadge, levelLabel, plural } from '../../../components/Learning';
import { AdminPage, EmptyState, formatDate, MASTER_CARD, masterButton, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';
import { LEARN, player, Required } from './shared';

const More = ({ to, children }: { to: string; children: string }) => (
    <Link to={to} className="rounded-lg font-bold text-brand hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
        {children}
    </Link>
);

const EmployeeLearningDashboard = () => {
    usePage('Learning');
    const courses = useFetch<Enrollment[]>('/employee/enrollments/?mine=true&limit=100', []);
    const required = useFetch<Required[]>('/employee/compliance-assignments/?limit=100', []);
    const certificates = useFetch<Certificate[]>('/employee/certificates/?mine=true&limit=100', []);
    const me = Number(courses.data[0]?.employee) || 0;
    const due = required.data.filter((r) => r.status !== 'completed' && (!me || r.employee === me)).sort((a, b) => (a.due_date < b.due_date ? -1 : 1));
    const open = courses.data.filter((c) => c.status !== 'completed' && c.status !== 'waitlisted');
    // The course that is due first, else the one furthest along
    const next = open.find((c) => c.course === due[0]?.course) || [...open].sort((a, b) => b.progress_percentage - a.progress_percentage)[0];
    const late = due.filter((r) => r.status === 'overdue').length;
    const ready = !courses.loading && !required.loading;
    return (
        <AdminPage
            description="Pick up where you left off, and see what you must finish first."
            stats={[
                { label: 'To finish', value: ready ? open.length : undefined, icon: <IconBook /> },
                { label: 'Finished', value: ready ? courses.data.filter((c) => c.status === 'completed').length : undefined, icon: <IconChecks />, tone: 'success' },
                { label: 'Certificates', value: certificates.loading ? undefined : certificates.data.length, icon: <IconAward />, tone: 'warning' },
                { label: 'Overdue', value: ready ? late : undefined, icon: <IconClock />, tone: late ? 'danger' : undefined },
            ]}
        >
            {courses.error ? (
                <SectionCard>
                    <LoadError message={courses.error} onRetry={courses.reload} />
                </SectionCard>
            ) : !ready ? (
                <Loading rows={4} />
            ) : (
                <>
                    {next ? (
                        <section className={`${MASTER_CARD} flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6`}>
                            <CourseImage src={next.course_image_url} className="h-40 w-full rounded-2xl sm:h-36 sm:w-56" />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-600">{next.progress_percentage ? 'Continue learning' : 'Start next'}</p>
                                <h2 className="mt-0.5 text-pretty text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{next.course_title}</h2>
                                <div className="mt-3 max-w-md">
                                    <ProgressBar value={next.progress_percentage} label="Lessons finished" />
                                    <p className="mt-1.5 text-[13px] text-slate-600">{Math.round(next.progress_percentage)}% of the lessons finished</p>
                                </div>
                            </div>
                            <Link to={player(next.id)} className={`${masterButton('primary', 'md')} w-full sm:w-auto`}>
                                {next.progress_percentage ? 'Continue course' : 'Start course'}
                            </Link>
                        </section>
                    ) : (
                        <SectionCard>
                            <EmptyState
                                icon={<IconBook />}
                                title={courses.data.length ? 'You are up to date' : 'You have not joined a course yet'}
                                description="Find something new in the course catalog."
                                action={
                                    <Link to={`${LEARN}/course-catalog`} className={masterButton('primary', 'md')}>
                                        Browse courses
                                    </Link>
                                }
                            />
                        </SectionCard>
                    )}
                    <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                        <SectionCard title="Due first" action={due.length > 0 && <More to={`${LEARN}/my-learning?view=required`}>All required</More>}>
                            {due.length ? (
                                <ul className="divide-y divide-slate-100">
                                    {due.slice(0, 5).map((r) => (
                                        <li key={r.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                            <span className="min-w-0">
                                                <span className="block text-pretty text-sm font-semibold text-slate-900">{r.course_title}</span>
                                                <span className="block text-[13px] text-slate-600">Due {formatDate(r.due_date)}</span>
                                            </span>
                                            <LearningBadge status={r.status} />
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-slate-600">{required.error || 'You have no required training to finish.'}</p>
                            )}
                        </SectionCard>
                        <SectionCard title="Your courses" action={<More to={`${LEARN}/my-learning`}>All courses</More>}>
                            {courses.data.length ? (
                                <ul className="divide-y divide-slate-100">
                                    {[...open, ...courses.data.filter((c) => c.status === 'completed')].slice(0, 5).map((c) => (
                                        <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                                            <Link to={player(c.id)} className="flex items-center justify-between gap-4 rounded-lg hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
                                                <span className="min-w-0">
                                                    <span className="block text-pretty text-sm font-semibold text-slate-900">{c.course_title}</span>
                                                    <span className="block text-[13px] text-slate-600">{levelLabel(c.course_difficulty)}</span>
                                                </span>
                                                <LearningBadge status={c.status} />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-slate-600">{plural(0, 'course')} so far. They appear here once you join one.</p>
                            )}
                        </SectionCard>
                    </div>
                </>
            )}
        </AdminPage>
    );
};

export default EmployeeLearningDashboard;
