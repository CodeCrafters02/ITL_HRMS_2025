import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import IconBookmark from '../../../components/Icon/IconBookmark';
import IconSearch from '../../../components/Icon/IconSearch';
import { Course, Enrollment, hours, LearningBadge, levelLabel, LEVELS, plural, TrainingRequest } from '../../../components/Learning';
import { AdminPage, apiRequest, Badge, Button, EmptyState, FilterSelect, FormField, FormModal, IconButton, masterButton, notifyError, notifySuccess, SearchInput, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import { CourseCard, CourseGrid, LEARN, player, Required, Wish } from './shared';

const STEP = 12;

const EmployeeCourseCatalog = () => {
    usePage('Course catalog');
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const courses = useFetch<Course[]>('/employee/courses/?status=published&limit=100', []);
    const joined = useFetch<Enrollment[]>('/employee/enrollments/?mine=true&limit=100', []);
    const requests = useFetch<TrainingRequest[]>('/employee/training-requests/?mine=true&status=pending&limit=100', []);
    const required = useFetch<Required[]>('/employee/compliance-assignments/?limit=100', []);
    const saved = useFetch<Wish[]>('/employee/course-wishlists/?limit=100', []);
    const [query, setQuery] = useState(params.get('q') || '');
    const [category, setCategory] = useState('');
    const [level, setLevel] = useState('');
    const [limit, setLimit] = useState(STEP);
    const [asking, setAsking] = useState<Course | null>(null);
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(0);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = courses.data.filter((c) => (!category || c.category_name === category) && (!level || c.difficulty_level === level) && words.every((w) => `${c.title} ${c.description} ${c.category_name || ''}`.toLowerCase().includes(w)));
    const categories = [...new Set(courses.data.map((c) => c.category_name).filter(Boolean) as string[])].sort();

    const run = async (id: number, work: () => Promise<unknown>, done: string, failed: string, after: () => void) => {
        setBusy(id);
        try {
            await work();
            notifySuccess(done);
            after();
            return true;
        } catch (e: any) {
            notifyError(e?.message, failed);
            return false;
        } finally {
            setBusy(0);
        }
    };
    const toggle = (c: Course) => {
        const w = saved.data.find((x) => x.course === c.id);
        run(c.id, () => (w ? apiRequest(`/employee/course-wishlists/${w.id}/`, { method: 'DELETE' }) : apiRequest('/employee/course-wishlists/', { method: 'POST', body: { course: c.id } })), w ? 'Removed from saved courses' : 'Course saved', 'That did not work', saved.reload);
    };
    const start = (c: Course) => {
        let id = 0;
        run(c.id, async () => (id = (await apiRequest<Enrollment>('/employee/enrollments/', { method: 'POST', body: { course: c.id } })).id), 'You joined the course', 'You could not join', () => navigate(player(id)));
    };
    const ask = async () => {
        if (asking && (await run(asking.id, () => apiRequest('/employee/training-requests/', { method: 'POST', body: { course: asking.id, reason: reason.trim() } }), 'Request sent', 'The request was not sent', requests.reload))) setOpen(false);
    };
    const action = (c: Course) => {
        const e = joined.data.find((x) => x.course === c.id);
        if (e)
            return (
                <Link to={player(e.id)} aria-label={`Open ${c.title}`} className={masterButton('outline', 'md')}>
                    {e.status === 'completed' ? 'Open again' : 'Open course'}
                </Link>
            );
        if (requests.data.some((r) => r.course === c.id))
            return (
                <Link to={`${LEARN}/training-requests`} aria-label={`See your request for ${c.title}`} className={masterButton('secondary', 'md')}>
                    Request sent
                </Link>
            );
        if (required.data.some((r) => r.course === c.id))
            return (
                <Button loading={busy === c.id} aria-label={`Start ${c.title}`} onClick={() => start(c)}>
                    Start course
                </Button>
            );
        return (
            <Button
                aria-label={`Ask to join ${c.title}`}
                onClick={() => {
                    setAsking(c);
                    setReason('');
                    setOpen(true);
                }}
            >
                Ask to join
            </Button>
        );
    };
    const reset = () => {
        setQuery('');
        setCategory('');
        setLevel('');
    };
    const waiting = courses.loading || joined.loading || requests.loading || required.loading;
    return (
        <AdminPage description="Ask to join a course. You can start once your manager or admin approves.">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="sm:w-80">
                    <SearchInput value={query} onChange={setQuery} placeholder="Search courses" />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:flex">
                    <FilterSelect label="Category" allLabel="All categories" value={category} onChange={setCategory} options={categories.map((c) => ({ value: c, label: c }))} />
                    <FilterSelect label="Level" allLabel="All levels" value={level} onChange={setLevel} options={LEVELS} />
                </div>
                {!waiting && <p className="text-sm text-slate-600 sm:ml-auto">{plural(shown.length, 'course')}</p>}
            </div>
            {courses.error ? (
                <SectionCard>
                    <LoadError message={courses.error} onRetry={courses.reload} />
                </SectionCard>
            ) : waiting && !courses.data.length ? (
                <Loading rows={4} />
            ) : !shown.length ? (
                <SectionCard>
                    <EmptyState
                        icon={<IconSearch />}
                        title={courses.data.length ? 'No course matches' : 'No courses yet'}
                        description={courses.data.length ? 'Try other words or clear the filters.' : 'Courses appear here once your admin publishes them.'}
                        action={
                            courses.data.length ? (
                                <Button variant="outline" onClick={reset}>
                                    Clear filters
                                </Button>
                            ) : undefined
                        }
                    />
                </SectionCard>
            ) : (
                <>
                    <CourseGrid>
                        {shown.slice(0, limit).map((c) => {
                            const e = joined.data.find((x) => x.course === c.id);
                            const kept = saved.data.some((x) => x.course === c.id);
                            const must = required.data.some((r) => r.course === c.id && r.status !== 'completed');
                            return (
                                <CourseCard
                                    key={c.id}
                                    title={c.title}
                                    image={c.thumbnail_url}
                                    meta={[c.category_name, levelLabel(c.difficulty_level), hours(c.duration_hours), plural(c.contents.length, 'lesson')].filter(Boolean).join(', ')}
                                    badge={e ? <LearningBadge status={e.status} /> : must ? <Badge tone="warning">Required for you</Badge> : undefined}
                                    footer={
                                        <>
                                            {action(c)}
                                            <IconButton label={kept ? `Remove ${c.title} from saved courses` : `Save ${c.title} for later`} disabled={busy === c.id} onClick={() => toggle(c)}>
                                                <IconBookmark bookmark={false} className={`h-5 w-5 ${kept ? 'fill-brand text-brand' : ''}`} />
                                            </IconButton>
                                        </>
                                    }
                                >
                                    {c.description && <p className="mt-3 line-clamp-3 text-pretty text-sm text-slate-700">{c.description}</p>}
                                </CourseCard>
                            );
                        })}
                    </CourseGrid>
                    {shown.length > limit && (
                        <div className="text-center">
                            <Button variant="outline" onClick={() => setLimit(limit + STEP)}>
                                Show more courses
                            </Button>
                        </div>
                    )}
                </>
            )}
            <FormModal open={open} onClose={() => setOpen(false)} title="Ask to join" description={asking?.title} saving={!!busy} submitLabel="Send request" onSubmit={ask}>
                <FormField label="Why do you want to take it?" htmlFor="ask_reason" required hint="Your manager and admin read this.">
                    <textarea id="ask_reason" required autoFocus rows={4} maxLength={1000} className="form-textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
                </FormField>
            </FormModal>
        </AdminPage>
    );
};

export default EmployeeCourseCatalog;
