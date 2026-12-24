import { Link } from 'react-router-dom';
import IconAward from '../../../components/Icon/IconAward';
import IconBook from '../../../components/Icon/IconBook';
import IconChecks from '../../../components/Icon/IconChecks';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { plural } from '../../../components/Learning';
import { AdminPage, Column, DataTable, formatDate, Notice, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';

interface Data {
    summary: Record<'total_courses' | 'published_courses' | 'total_enrollments' | 'completed_enrollments' | 'completion_rate' | 'active_learners' | 'total_certificates' | 'valid_certificates' | 'compliance_completion_rate' | 'avg_course_rating' | 'pending_training_requests', number>;
    monthly_enrollment_trend: { month: string; enrollments: number; completions: number }[];
    top_courses: Top[];
    department_completion: { department: string; enrolled: number; completed: number; completion_rate: number }[];
    compliance_status: { status: string; count: number }[];
    courses_by_category: { name: string; count: number }[];
    upcoming_sessions: { id: number; title: string; start_datetime: string; registered_count: number }[];
}
type Top = { id: number; title: string; category: string; enrollments: number; completion_rate: number; avg_rating: number };
const at = '/admin/learning-management';
const More = ({ to, children }: { to: string; children: string }) => (
    <Link to={to} className="rounded-lg font-bold text-brand hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
        {children}
    </Link>
);

const TrendChart = ({ rows }: { rows: Data['monthly_enrollment_trend'] }) => {
    const top = Math.max(1, ...rows.flatMap((r) => [r.enrollments, r.completions]));
    return (
        <figure className="m-0">
            <ul className="flex h-56 items-end gap-2 sm:gap-5">
                {rows.map((r) => (
                    <li key={r.month} className="flex h-full min-w-0 flex-1 flex-col justify-end" aria-label={`${r.month}: ${r.enrollments} joined, ${r.completions} finished`}>
                        <div className="flex min-h-0 flex-1 items-end justify-center gap-1 border-b border-slate-200" aria-hidden="true">
                            {[
                                [r.enrollments, 'bg-brand'],
                                [r.completions, 'bg-emerald-500'],
                            ].map(([n, color], i) => (
                                <span key={i} className="flex h-full w-full max-w-[28px] flex-col justify-end text-center">
                                    <span className="text-xs font-bold tabular-nums text-slate-700">{n || ''}</span>
                                    <span className={`w-full rounded-t-md ${color}`} style={{ height: `${(Number(n) / top) * 85}%` }} />
                                </span>
                            ))}
                        </div>
                        <span className="mt-2 text-center text-xs text-slate-600" aria-hidden="true">
                            {r.month.split(' ')[0]}
                        </span>
                    </li>
                ))}
            </ul>
            <figcaption className="mt-4 flex gap-5 text-[13px] text-slate-700">
                <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-brand" /> Joined a course
                </span>
                <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-emerald-500" /> Finished a course
                </span>
            </figcaption>
        </figure>
    );
};

const LearningDashboard = () => {
    usePage('Learning');
    const { data, error, reload } = useFetch<Data | null>('/employee/lms-dashboard/', null);
    const s = data?.summary;
    const description = 'How your people are learning: who joined, who finished and what needs attention.';
    if (error)
        return (
            <AdminPage description={description}>
                <SectionCard>
                    <LoadError message={error} onRetry={reload} />
                </SectionCard>
            </AdminPage>
        );
    const overdue = data?.compliance_status.find((c) => c.status === 'Overdue')?.count || 0;
    const columns: Column<Top>[] = [
        { key: 'title', header: 'Course', render: (c) => <span className="font-semibold text-slate-900">{c.title}</span> },
        { key: 'enrollments', header: 'Learners', render: (c) => c.enrollments },
        { key: 'done', header: 'Finished', render: (c) => `${c.completion_rate}%` },
        { key: 'rating', header: 'Rating', render: (c) => (c.avg_rating ? `${c.avg_rating} of 5` : 'None yet') },
    ];
    return (
        <AdminPage
            description={description}
            stats={[
                { label: 'Published courses', value: s?.published_courses, sub: s && `${s.total_courses} in total`, icon: <IconBook /> },
                { label: 'Active learners', value: s?.active_learners, sub: s && plural(s.total_enrollments, 'enrolment'), icon: <IconUsersGroup /> },
                { label: 'Completion rate', value: s && `${s.completion_rate}%`, sub: s && `${s.completed_enrollments} finished`, icon: <IconChecks />, tone: 'success' },
                { label: 'Valid certificates', value: s?.valid_certificates, sub: s && `${s.total_certificates} issued`, icon: <IconAward />, tone: 'warning' },
            ]}
        >
            {!data || !s ? (
                <Loading rows={5} />
            ) : (
                <>
                    {s.pending_training_requests > 0 && (
                        <Notice title={`${plural(s.pending_training_requests, 'training request')} waiting`} action={<More to={`${at}/training-requests`}>Review requests</More>}>
                            Employees can start once you or their manager approve.
                        </Notice>
                    )}
                    <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                        <SectionCard title="Last 6 months" className="xl:col-span-2">
                            <TrendChart rows={data.monthly_enrollment_trend} />
                        </SectionCard>
                        <SectionCard title="Required training" action={<More to={`${at}/compliance-training`}>Open</More>}>
                            {data.compliance_status.length ? (
                                <>
                                    <p className="text-4xl font-extrabold tracking-tight text-slate-900">{s.compliance_completion_rate}%</p>
                                    <p className="mb-4 mt-1 text-sm text-slate-600">of assigned courses are finished</p>
                                    <ProgressBar value={s.compliance_completion_rate} label="Required training finished" />
                                    <dl className="mt-5 divide-y divide-slate-100">
                                        {data.compliance_status.map((c) => (
                                            <div key={c.status} className="flex justify-between py-2.5 text-sm">
                                                <dt className="text-slate-700">{c.status}</dt>
                                                <dd className={`font-bold ${c.status === 'Overdue' && overdue ? 'text-rose-700' : 'text-slate-900'}`}>{c.count}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </>
                            ) : (
                                <p className="text-sm text-slate-600">Nothing is assigned yet. Assign a course with a due date and follow it here.</p>
                            )}
                        </SectionCard>
                    </div>
                    <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-3">
                        <SectionCard title="Most popular courses" flush className="overflow-hidden xl:col-span-2" action={<More to={`${at}/course-catalog`}>All courses</More>}>
                            <DataTable columns={columns} rows={data.top_courses} rowKey={(c) => c.id} emptyIcon={<IconBook />} emptyTitle="No enrolments yet" emptyDescription="Publish a course and assign it to get started." />
                        </SectionCard>
                        <SectionCard title="Finished by department">
                            {data.department_completion.length ? (
                                <ul className="space-y-4">
                                    {data.department_completion.map((d) => (
                                        <li key={d.department}>
                                            <div className="mb-1.5 flex justify-between gap-4 text-sm">
                                                <span className="truncate font-semibold text-slate-900">{d.department}</span>
                                                <span className="shrink-0 text-slate-600">
                                                    {d.completed} of {d.enrolled}
                                                </span>
                                            </div>
                                            <ProgressBar value={d.completion_rate} label={`${d.department}: finished`} />
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-slate-600">Appears once people join courses.</p>
                            )}
                        </SectionCard>
                    </div>
                    {data.upcoming_sessions.length > 0 && (
                        <SectionCard title="Upcoming sessions">
                            <ul className="divide-y divide-slate-100">
                                {data.upcoming_sessions.map((x) => (
                                    <li key={x.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0">
                                        <span className="font-semibold text-slate-900">{x.title}</span>
                                        <span className="text-slate-600">
                                            {formatDate(x.start_datetime)}, {plural(x.registered_count, 'person', 'people')}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </SectionCard>
                    )}
                </>
            )}
        </AdminPage>
    );
};

export default LearningDashboard;
