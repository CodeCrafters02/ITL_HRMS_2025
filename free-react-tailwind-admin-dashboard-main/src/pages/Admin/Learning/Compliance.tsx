import { useEffect, useState } from 'react';
import IconChecks from '../../../components/Icon/IconChecks';
import IconPlus from '../../../components/Icon/IconPlus';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { Course, Enrollment, LearningBadge, Lesson, lessonType, plural } from '../../../components/Learning';
import { AdminPage, apiRequest, Button, Column, confirmDanger, EditDelete, fetchOptions, FilterSelect, FormField, FormGrid, FormModal, formatDate, Identity, MasterModal, ModalBody, notifyError, notifySuccess, SearchInput, Segmented, ServerTable, useCrud, usePage, useServerTable } from '../../../components/Master';
import { LoadError, Loading, useFetch, usePeople } from '../../../components/Performance';
import { learnerColumns } from './CourseDetail';

interface Assignment {
    id: number;
    course: number;
    course_title: string;
    employee: number;
    employee_name: string;
    employee_designation: string | null;
    employee_department: string | null;
    due_date: string;
    status: string;
    completed_at: string | null;
}
const URL = '/employee/compliance-assignments/';
const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Required = ({ courses }: { courses: Course[] }) => {
    const people = usePeople();
    const table = useServerTable<Assignment>({ endpoint: URL, filters: { status: '', course: '' } });
    const crud = useCrud<Assignment, { due_date: string }>({ endpoint: URL, blank: { due_date: '' }, toForm: (a) => ({ due_date: a.due_date }), noun: 'due date', onSaved: table.reload });
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [course, setCourse] = useState('');
    const [due, setDue] = useState('');
    const [picked, setPicked] = useState<number[]>([]);
    const [query, setQuery] = useState('');
    const published = courses.filter((c) => c.status === 'published');
    const shown = people.data.filter((p) => `${p.full_name} ${p.designation_name} ${p.department_name}`.toLowerCase().includes(query.trim().toLowerCase()));
    const allShown = shown.length > 0 && shown.every((p) => picked.includes(p.id));
    const choose = (id: string) => {
        setCourse(id);
        setDue(day(published.find((c) => String(c.id) === id)?.compliance_due_days || 30));
    };
    const start = () => {
        setCourse('');
        setDue(day(30));
        setPicked([]);
        setQuery('');
        setOpen(true);
    };
    const assign = async () => {
        if (!picked.length) return notifyError('Tick at least one person.', 'Nobody chosen');
        setSaving(true);
        const failed: { id: number; why: string }[] = [];
        for (const employee of picked) {
            try {
                await apiRequest(URL, { method: 'POST', body: { course: Number(course), employee, due_date: due } });
            } catch (e: any) {
                failed.push({ id: employee, why: e?.message || 'The server did not answer.' });
            }
        }
        setSaving(false);
        table.reload();
        const done = picked.length - failed.length;
        if (!failed.length) {
            notifySuccess(`Assigned to ${plural(done, 'person', 'people')}`);
            return setOpen(false);
        }
        setPicked(failed.map((f) => f.id));
        notifyError(`${done ? `Assigned to ${plural(done, 'person', 'people')}. ` : ''}Not assigned: ${[...new Set(failed.map((f) => f.why))].slice(0, 5).join(' ')}`, `${plural(failed.length, 'person', 'people')} left out`);
    };
    const remove = async (a: Assignment) => {
        if (!(await confirmDanger(`Take ${a.course_title} off ${a.employee_name}’s list?`, 'It is no longer required. They stay in the course and keep their progress.', 'Remove requirement'))) return;
        try {
            await apiRequest(`${URL}${a.id}/`, { method: 'DELETE' });
            notifySuccess('Requirement removed');
            table.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The requirement was not removed');
        }
    };
    const add = (
        <Button size="sm" onClick={start}>
            <IconPlus /> Assign a course
        </Button>
    );
    const columns: Column<Assignment>[] = [
        { key: 'employee', header: 'Employee', render: (a) => <Identity name={a.employee_name} secondary={[a.employee_designation, a.employee_department].filter(Boolean).join(', ')} /> },
        { key: 'course', header: 'Course', render: (a) => <span className="text-pretty font-semibold text-slate-900">{a.course_title}</span> },
        { key: 'due', header: 'Due', render: (a) => formatDate(a.due_date) },
        { key: 'done', header: 'Finished', hideBelow: 'xl', render: (a) => (a.completed_at ? formatDate(a.completed_at) : 'Not yet') },
        { key: 'status', header: 'Status', render: (a) => <LearningBadge status={a.status} /> },
        { key: 'actions', header: 'Actions', align: 'right', render: (a) => <EditDelete name={`${a.course_title} for ${a.employee_name}`} onEdit={() => crud.edit(a)} onDelete={() => remove(a)} /> },
    ];
    return (
        <>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(a) => a.id}
                noun="assignments"
                title="Assigned courses"
                actions={add}
                searchPlaceholder="Search name or course"
                filters={
                    <>
                        <FilterSelect label="Course" allLabel="All courses" value={table.filters.course} onChange={(v) => table.setFilter('course', v)} options={courses.map((c) => ({ value: String(c.id), label: c.title }))} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={[{ value: 'pending', label: 'Waiting' }, { value: 'overdue', label: 'Overdue' }, { value: 'completed', label: 'Completed' }]} />
                    </>
                }
                emptyIcon={<IconChecks />}
                emptyTitle="Nothing is assigned yet"
                emptyDescription="Choose a course, tick the people who must take it and set a due date."
                emptyAction={add}
            />
            <FormModal open={crud.open} onClose={crud.close} title="Change due date" description={crud.editing ? `${crud.editing.course_title}, ${crud.editing.employee_name}` : undefined} saving={crud.saving} submitLabel="Save date" onSubmit={() => crud.save({ due_date: crud.form.due_date })}>
                <FormField label="Due date" htmlFor="ca_edit_due" required>
                    <input id="ca_edit_due" type="date" required className="form-input" value={crud.form.due_date} onChange={(e) => crud.set('due_date', e.target.value)} />
                </FormField>
            </FormModal>
            <FormModal open={open} onClose={() => setOpen(false)} size="lg" title="Assign a course" description="People join the course straight away and get a notification." saving={saving} submitLabel={picked.length ? `Assign to ${plural(picked.length, 'person', 'people')}` : 'Assign course'} onSubmit={assign}>
                <div className="space-y-5">
                    <FormGrid>
                        <FormField label="Course" htmlFor="ca_course" required hint={published.length ? undefined : 'Publish a course first.'}>
                            <select id="ca_course" required className="form-select" value={course} onChange={(e) => choose(e.target.value)}>
                                <option value="">Choose a course</option>
                                {published.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.title}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Due date" htmlFor="ca_due" required>
                            <input id="ca_due" type="date" required min={day(0)} className="form-input" value={due} onChange={(e) => setDue(e.target.value)} />
                        </FormField>
                    </FormGrid>
                    <fieldset>
                        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Who must take it</legend>
                        <SearchInput value={query} onChange={setQuery} placeholder="Search name, job or department" />
                        {people.error ? (
                            <LoadError message={people.error} onRetry={people.reload} />
                        ) : (
                            <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-slate-200">
                                {shown.length > 0 && (
                                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900">
                                        <input type="checkbox" className="form-checkbox" checked={allShown} onChange={() => setPicked(allShown ? picked.filter((id) => !shown.some((p) => p.id === id)) : [...new Set([...picked, ...shown.map((p) => p.id)])])} />
                                        {query ? `Everyone found (${shown.length})` : `Everyone (${shown.length})`}
                                    </label>
                                )}
                                {shown.map((p) => (
                                    <label key={p.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 px-4 py-1.5 text-sm hover:bg-slate-50">
                                        <input type="checkbox" className="form-checkbox" checked={picked.includes(p.id)} onChange={() => setPicked(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])} />
                                        <span className="min-w-0">
                                            <span className="block font-semibold text-slate-900">{p.full_name}</span>
                                            <span className="block truncate text-[13px] text-slate-600">{[p.designation_name, p.department_name].filter(Boolean).join(', ')}</span>
                                        </span>
                                    </label>
                                ))}
                                {!shown.length && <p className="p-4 text-sm text-slate-600">{people.loading ? 'Loading people' : 'Nobody matches this search.'}</p>}
                            </div>
                        )}
                    </fieldset>
                </div>
            </FormModal>
        </>
    );
};

const LessonList = ({ joined }: { joined: Enrollment }) => {
    const lessons = useFetch<Lesson[]>(`/employee/course-contents/?course_id=${joined.course}`, []);
    const done = useFetch<{ content: number; is_completed: boolean; completed_at: string }[]>(`/employee/lesson-progresses/?enrollment=${joined.id}`, []);
    const error = lessons.error || done.error;
    if (error) return <LoadError message={error} onRetry={() => (lessons.reload(), done.reload())} />;
    if (lessons.loading || done.loading) return <Loading />;
    if (!lessons.data.length) return <p className="text-sm text-slate-600">This course has no lessons.</p>;
    return (
        <ol className="divide-y divide-slate-100">
            {lessons.data.map((l, i) => {
                const p = done.data.find((d) => d.content === l.id && d.is_completed);
                return (
                    <li key={l.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                        <span className="min-w-0">
                            <span className="block text-pretty text-sm font-semibold text-slate-900">
                                {i + 1}. {l.title}
                            </span>
                            <span className="block text-[13px] text-slate-600">{lessonType(l.content_type)}</span>
                        </span>
                        <span className={`shrink-0 text-sm font-semibold ${p ? 'text-emerald-700' : 'text-slate-600'}`}>{p ? `Done ${formatDate(p.completed_at)}` : 'Not done'}</span>
                    </li>
                );
            })}
        </ol>
    );
};

const Everyone = ({ courses }: { courses: Course[] }) => {
    const table = useServerTable<Enrollment>({ endpoint: '/employee/enrollments/', filters: { course: '', status: '' } });
    const [row, setRow] = useState<Enrollment | null>(null);
    const [open, setOpen] = useState(false);
    const remove = async (e: Enrollment) => {
        if (!(await confirmDanger(`Remove ${e.employee_name} from ${e.course_title}?`, 'Their lesson progress is deleted. Quiz results and certificates stay.', 'Remove from course'))) return;
        try {
            await apiRequest(`/employee/enrollments/${e.id}/`, { method: 'DELETE' });
            notifySuccess('Removed from the course');
            table.reload();
        } catch (err: any) {
            notifyError(err?.message, 'They were not removed');
        }
    };
    const columns: Column<Enrollment>[] = [
        learnerColumns[0],
        { key: 'course', header: 'Course', render: (e) => <span className="text-pretty font-semibold text-slate-900">{e.course_title}</span> },
        ...learnerColumns.slice(1).map((c) => (c.key === 'joined' ? { ...c, hideBelow: 'xl' as const } : c)),
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <div className="flex justify-end gap-1.5">
                    <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Lessons of ${e.employee_name} in ${e.course_title}`}
                        onClick={() => {
                            setRow(e);
                            setOpen(true);
                        }}
                    >
                        Lessons
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Remove ${e.employee_name} from ${e.course_title}`} onClick={() => remove(e)}>
                        Remove
                    </Button>
                </div>
            ),
        },
    ];
    return (
        <>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(e) => e.id}
                noun="enrolments"
                title="Course progress"
                searchPlaceholder="Search name, department or course"
                filters={
                    <>
                        <FilterSelect label="Course" allLabel="All courses" value={table.filters.course} onChange={(v) => table.setFilter('course', v)} options={courses.map((c) => ({ value: String(c.id), label: c.title }))} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={[{ value: 'enrolled', label: 'Not started' }, { value: 'in_progress', label: 'In progress' }, { value: 'completed', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled' }]} />
                    </>
                }
                emptyIcon={<IconUsersGroup />}
                emptyTitle="Nobody has joined a course yet"
                emptyDescription="People appear here once you assign a course or approve a request."
            />
            <MasterModal open={open} onClose={() => setOpen(false)} title={row?.course_title || 'Lessons'} description={row?.employee_name}>
                <ModalBody>{row && <LessonList key={row.id} joined={row} />}</ModalBody>
            </MasterModal>
        </>
    );
};

const Compliance = () => {
    usePage('Required training');
    const [view, setView] = useState<'required' | 'everyone'>('required');
    const [courses, setCourses] = useState<Course[]>([]);
    useEffect(() => void fetchOptions<Course>('/employee/courses/').then(setCourses), []);
    return (
        <AdminPage description="Courses people must finish by a date, and how far everyone is in every course.">
            <Segmented
                label="Show"
                value={view}
                onChange={(v: 'required' | 'everyone') => setView(v)}
                options={[
                    { value: 'required', label: 'Required training' },
                    { value: 'everyone', label: 'All course progress' },
                ]}
            />
            {view === 'required' ? <Required courses={courses} /> : <Everyone courses={courses} />}
        </AdminPage>
    );
};

export default Compliance;
