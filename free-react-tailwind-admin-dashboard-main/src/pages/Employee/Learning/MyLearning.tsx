import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import IconBook from '../../../components/Icon/IconBook';
import { Enrollment, hours, LearningBadge, levelLabel, plural } from '../../../components/Learning';
import { AdminPage, apiRequest, Button, EmptyState, formatDate, masterButton, notifyError, notifySuccess, SectionCard, Segmented, usePage } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';
import { CourseCard, CourseGrid, LEARN, player, Required, Wish } from './shared';

type View = 'open' | 'done' | 'required' | 'saved' | 'paths';
type PathAssignment = { id: number; learning_path: number; learning_path_title: string };
type Path = { id: number; title: string; description: string; path_courses: { id: number; course: number; course_title: string; is_mandatory: boolean }[] };
const browse = (
    <Link to={`${LEARN}/course-catalog`} className={masterButton('primary', 'md')}>
        Browse courses
    </Link>
);

const MyLearning = () => {
    usePage('My courses');
    const [params, setParams] = useSearchParams();
    const wanted = params.get('view') as View;
    const view: View = ['open', 'done', 'required', 'saved', 'paths'].includes(wanted) ? wanted : 'open';
    const courses = useFetch<Enrollment[]>('/employee/enrollments/?mine=true&limit=100', []);
    const required = useFetch<Required[]>('/employee/compliance-assignments/?limit=100', []);
    const saved = useFetch<Wish[]>('/employee/course-wishlists/?limit=100', []);
    const paths = useFetch<PathAssignment[]>('/employee/learning-path-assignments/?limit=100', []);
    const all = useFetch<Path[]>(paths.data.length ? '/employee/learning-paths/' : '', []);
    const [busy, setBusy] = useState(0);
    const joined = new Map(courses.data.map((c) => [c.course, c]));
    const open = courses.data.filter((c) => c.status !== 'completed');
    const done = courses.data.filter((c) => c.status === 'completed');
    const todo = required.data.filter((r) => r.status !== 'completed').length;
    const mine = all.data.filter((p) => paths.data.some((a) => a.learning_path === p.id));

    const join = async (course: number) => {
        setBusy(course);
        try {
            await apiRequest('/employee/enrollments/', { method: 'POST', body: { course } });
            notifySuccess('You joined the course');
            courses.reload();
        } catch (e: any) {
            notifyError(e?.message, 'You could not join');
        } finally {
            setBusy(0);
        }
    };
    const unsave = async (w: Wish) => {
        setBusy(w.course);
        try {
            await apiRequest(`/employee/course-wishlists/${w.id}/`, { method: 'DELETE' });
            notifySuccess('Removed from saved courses');
            saved.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The course was not removed');
        } finally {
            setBusy(0);
        }
    };
    /** Open the course when joined, else join it (assigned courses need no approval) */
    const start = (course: number, title: string) => {
        const c = joined.get(course);
        return c ? (
            <Link to={player(c.id)} aria-label={`Open ${title}`} className={masterButton('outline', 'sm')}>
                {c.status === 'completed' ? 'Open' : c.progress_percentage ? 'Continue' : 'Start'}
            </Link>
        ) : (
            <Button size="sm" loading={busy === course} aria-label={`Join ${title}`} onClick={() => join(course)}>
                Join
            </Button>
        );
    };
    const cards = (rows: Enrollment[]) => (
        <CourseGrid>
            {rows.map((c) => (
                <CourseCard
                    key={c.id}
                    title={c.course_title}
                    image={c.course_image_url}
                    meta={[levelLabel(c.course_difficulty), hours(c.course_estimated_hours)].filter(Boolean).join(', ')}
                    badge={<LearningBadge status={c.status} />}
                    footer={
                        <Link to={player(c.id)} aria-label={`Open ${c.course_title}`} className={masterButton(c.status === 'completed' ? 'outline' : 'primary', 'md')}>
                            {c.status === 'completed' ? 'Open again' : c.progress_percentage ? 'Continue course' : 'Start course'}
                        </Link>
                    }
                >
                    <div className="mt-4">
                        {c.status === 'completed' ? (
                            <p className="text-sm text-slate-600">Finished {c.completed_at ? formatDate(c.completed_at) : ''}</p>
                        ) : (
                            <>
                                <ProgressBar value={c.progress_percentage} label={`${c.course_title}: lessons finished`} />
                                <p className="mt-1.5 text-[13px] text-slate-600">{c.progress_percentage >= 100 ? 'All lessons finished. Take the quiz to complete it.' : `${Math.round(c.progress_percentage)}% of the lessons finished`}</p>
                            </>
                        )}
                    </div>
                </CourseCard>
            ))}
        </CourseGrid>
    );
    const source = { open: courses, done: courses, required, saved, paths: paths.error ? paths : all }[view];
    const empty = (title: string, description: string, action?: JSX.Element) => (
        <SectionCard>
            <EmptyState icon={<IconBook />} title={title} description={description} action={action} />
        </SectionCard>
    );
    const body = () => {
        if (source.error)
            return (
                <SectionCard>
                    <LoadError message={source.error} onRetry={source.reload} />
                </SectionCard>
            );
        if ((source.loading || paths.loading) && !source.data.length) return <Loading rows={4} />;
        if (view === 'open') return open.length ? cards(open) : empty('Nothing to finish', 'Find your next course in the catalog.', browse);
        if (view === 'done') return done.length ? cards(done) : empty('No finished courses yet', 'Courses move here once you finish the lessons and pass the quiz.');
        if (view === 'required')
            return required.data.length ? (
                <SectionCard flush>
                    <ul className="divide-y divide-slate-100">
                        {[...required.data]
                            .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || (a.due_date < b.due_date ? -1 : 1))
                            .map((r) => (
                                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
                                    <span className="min-w-0 flex-1 basis-56">
                                        <span className="block text-pretty text-sm font-bold text-slate-900">{r.course_title}</span>
                                        <span className="block text-[13px] text-slate-600">{r.completed_at ? `Finished ${formatDate(r.completed_at)}` : `Due ${formatDate(r.due_date)}`}</span>
                                    </span>
                                    <span className="flex items-center gap-3">
                                        <LearningBadge status={r.status} />
                                        {(joined.has(r.course) || r.status !== 'completed') && start(r.course, r.course_title)}
                                    </span>
                                </li>
                            ))}
                    </ul>
                </SectionCard>
            ) : (
                empty('No required training', 'Courses you must finish by a date appear here.')
            );
        if (view === 'saved')
            return saved.data.length ? (
                <CourseGrid>
                    {saved.data.map((w) => (
                        <CourseCard
                            key={w.id}
                            title={w.course_title}
                            image={w.course_image_url}
                            footer={
                                <>
                                    {joined.has(w.course) ? (
                                        start(w.course, w.course_title)
                                    ) : (
                                        <Link to={`${LEARN}/course-catalog?q=${encodeURIComponent(w.course_title)}`} aria-label={`View ${w.course_title} in the catalog`} className={masterButton('outline', 'sm')}>
                                            View in catalog
                                        </Link>
                                    )}
                                    <Button size="sm" variant="ghost" loading={busy === w.course} aria-label={`Remove ${w.course_title} from saved courses`} onClick={() => unsave(w)}>
                                        Remove
                                    </Button>
                                </>
                            }
                        />
                    ))}
                </CourseGrid>
            ) : (
                empty('No saved courses', 'Save courses in the catalog to find them here later.', browse)
            );
        return mine.length ? (
            <div className="space-y-4 sm:space-y-6">
                {mine.map((p) => (
                    <SectionCard key={p.id} flush title={p.title} description={p.description || plural(p.path_courses.length, 'course')}>
                        <ol className="divide-y divide-slate-100 border-t border-slate-100">
                            {p.path_courses.map((c, i) => (
                                <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                                    <span className="min-w-0">
                                        <span className="block text-pretty text-sm font-bold text-slate-900">
                                            {i + 1}. {c.course_title}
                                        </span>
                                        <span className="block text-[13px] text-slate-600">{c.is_mandatory ? 'Must be finished' : 'Optional'}</span>
                                    </span>
                                    {start(c.course, c.course_title)}
                                </li>
                            ))}
                        </ol>
                    </SectionCard>
                ))}
            </div>
        ) : (
            empty('No learning paths', 'A learning path is a set of courses to take in order. Your admin assigns them.')
        );
    };
    return (
        <AdminPage description="Your courses, what you must finish and what you saved for later.">
            <div className="max-w-full overflow-x-auto">
                <Segmented<View>
                    label="Show"
                    value={view}
                    onChange={(v) => setParams(v === 'open' ? {} : { view: v }, { replace: true })}
                    options={[
                        { value: 'open', label: `To finish${open.length ? ` (${open.length})` : ''}` },
                        { value: 'required', label: `Required${todo ? ` (${todo})` : ''}` },
                        { value: 'done', label: 'Finished' },
                        { value: 'saved', label: 'Saved' },
                        ...(paths.data.length || view === 'paths' ? [{ value: 'paths' as View, label: 'Learning paths' }] : []),
                    ]}
                />
            </div>
            {body()}
        </AdminPage>
    );
};

export default MyLearning;
