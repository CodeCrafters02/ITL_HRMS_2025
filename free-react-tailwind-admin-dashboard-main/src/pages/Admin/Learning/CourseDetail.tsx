import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import IconBook from '../../../components/Icon/IconBook';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconPlus from '../../../components/Icon/IconPlus';
import IconStar from '../../../components/Icon/IconStar';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { Course, CourseImage, Enrollment, hours, LearningBadge, Lesson, LESSON_TYPES, lessonType, levelLabel, minutes, plural, Quiz } from '../../../components/Learning';
import { AdminPage, API_BASE_URL, apiRequest, Badge, Button, Column, confirmAction, EditDelete, EmptyState, FilePicker, FormField, FormGrid, FormModal, formatDate, Identity, MASTER_CARD, Notice, notifyError, notifySuccess, SectionCard, Segmented, ServerTable, useCrud, useServerTable } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';
import { useCourseForm } from './Course';
import { useQuizForm } from './AssessmentManager';

type Tab = 'lessons' | 'quizzes' | 'learners' | 'reviews';
type Review = { id: number; employee_name: string; rating: number; review_text: string; created_at: string };
type Form = { title: string; content_type: string; external_url: string; duration_minutes: string; file: File | null };
const LESSONS = '/employee/course-contents/';

export const CourseDetail = ({ id, onBack }: { id: number; onBack: () => void }) => {
    const navigate = useNavigate();
    const course = useFetch<Course | null>(`/employee/courses/${id}/`, null);
    const quizzes = useFetch<Quiz[]>(`/employee/assessments/?course=${id}&limit=100`, []);
    const [tab, setTab] = useState<Tab>('lessons');
    const [busy, setBusy] = useState('');
    const edit = useCourseForm(course.reload);
    const quiz = useQuizForm(quizzes.reload, id);
    const lessons = course.data?.contents || [];
    const lesson = useCrud<Lesson, Form>({
        endpoint: LESSONS,
        blank: { title: '', content_type: 'video', external_url: '', duration_minutes: '', file: null },
        toForm: (l) => ({ title: l.title, content_type: l.content_type, external_url: l.external_url || '', duration_minutes: l.duration_minutes ? String(l.duration_minutes) : '', file: null }),
        noun: 'lesson',
        onSaved: course.reload,
    });
    const back = (
        <Button variant="secondary" onClick={onBack}>
            All courses
        </Button>
    );
    const c = course.data;
    if (!c)
        return (
            <AdminPage actions={back}>
                {course.error ? (
                    <SectionCard>
                        <LoadError message={course.error} onRetry={course.reload} />
                    </SectionCard>
                ) : (
                    <Loading rows={5} />
                )}
            </AdminPage>
        );

    const act = async (key: string, run: () => Promise<unknown>, done: string, failed: string) => {
        setBusy(key);
        try {
            await run();
            if (done) notifySuccess(done);
            course.reload();
        } catch (e: any) {
            notifyError(e?.message, failed);
        } finally {
            setBusy('');
        }
    };
    const setStatus = async (status: string, title: string, text: string, button: string, done: string) => {
        if (await confirmAction(title, text, button)) act('status', () => apiRequest(`/employee/courses/${id}/`, { method: 'PATCH', body: { status } }), done, 'The status was not changed');
    };
    // Saving every position keeps the order right even when old lessons share a number
    const move = (index: number, by: number) => {
        const order = [...lessons];
        order.splice(index + by, 0, ...order.splice(index, 1));
        act(`move-${lessons[index].id}`, () => Promise.all(order.map((l, i) => (l.sequence === i + 1 ? null : apiRequest(`${LESSONS}${l.id}/`, { method: 'PATCH', body: { sequence: i + 1 } })))), '', 'The order was not saved');
    };
    const preview = () => {
        const tabRef = window.open('', '_blank');
        act(
            'preview',
            async () => {
                const r = await fetch(`${API_BASE_URL}/employee/courses/${id}/certificate-preview/`, { headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` } });
                if (!r.ok) {
                    tabRef?.close();
                    throw new Error('The preview could not be made. Check the signature in Learning setup.');
                }
                const url = URL.createObjectURL(await r.blob());
                if (tabRef) tabRef.location.href = url;
                setTimeout(() => URL.revokeObjectURL(url), 60000);
            },
            '',
            'No preview'
        );
    };
    const saveLesson = () => {
        const f = lesson.form;
        const link = f.content_type === 'link';
        const d = new FormData();
        d.append('title', f.title.trim());
        d.append('content_type', f.content_type);
        d.append('external_url', f.external_url.trim());
        d.append('duration_minutes', f.duration_minutes || '0');
        if (!lesson.editing) {
            d.append('course', String(id));
            d.append('sequence', String(Math.max(0, ...lessons.map((l) => l.sequence)) + 1));
        }
        if (f.file && !link) d.append('file', f.file);
        return lesson.save(d);
    };
    const type = LESSON_TYPES.find((t) => t.value === lesson.form.content_type)!;
    const addLesson = (
        <Button size="sm" onClick={lesson.add}>
            <IconPlus /> Add lesson
        </Button>
    );
    const addQuiz = (
        <Button size="sm" onClick={quiz.add}>
            <IconPlus /> Add quiz
        </Button>
    );
    const emptyQuiz = quizzes.data.filter((q) => !q.questions_count);

    return (
        <AdminPage>
            <section className={`${MASTER_CARD} flex flex-col gap-5 p-5 sm:p-6 lg:flex-row`}>
                <CourseImage src={c.thumbnail_url} className="h-40 w-full rounded-2xl lg:w-64" />
                <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-pretty text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{c.title}</h2>
                        <LearningBadge status={c.status} />
                        {c.is_compliance && <Badge tone="warning">Required</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{[c.category_name, levelLabel(c.difficulty_level), hours(c.duration_hours), c.language].filter(Boolean).join(', ')}</p>
                    {c.description && <p className="mt-3 line-clamp-3 max-w-3xl whitespace-pre-line text-pretty text-[15px] text-slate-700">{c.description}</p>}
                    <div className="mt-5 flex flex-wrap gap-2.5 lg:mt-auto lg:pt-4 max-sm:[&>button]:flex-1">
                        {back}
                        <Button variant="outline" onClick={() => edit.edit(c)}>
                            Edit details
                        </Button>
                        <Button variant="outline" loading={busy === 'preview'} onClick={preview}>
                            Preview certificate
                        </Button>
                        {c.status === 'published' ? (
                            <Button variant="outline-danger" loading={busy === 'status'} onClick={() => setStatus('archived', `Archive ${c.title}?`, 'Nobody new can join. People who already joined can still finish it.', 'Archive course', 'Course archived')}>
                                Archive
                            </Button>
                        ) : (
                            <Button loading={busy === 'status'} disabled={!lessons.length} onClick={() => setStatus('published', `Publish ${c.title}?`, 'Employees see it in the course catalog straight away.', 'Publish course', 'Course published')}>
                                Publish course
                            </Button>
                        )}
                    </div>
                </div>
            </section>
            {!lessons.length && (
                <Notice tone="info" title="Add the first lesson">
                    A course can be published once it has at least one lesson.
                </Notice>
            )}
            {emptyQuiz.length > 0 && <Notice title={`${emptyQuiz.map((q) => q.title).join(', ')} ${emptyQuiz.length === 1 ? 'has' : 'have'} no questions`}>Employees skip a quiz without questions. Add questions if they must pass it.</Notice>}
            <div className="max-w-full overflow-x-auto">
                <Segmented<Tab>
                    label="Part of the course"
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: 'lessons', label: `Lessons (${lessons.length})` },
                        { value: 'quizzes', label: `Quizzes (${quizzes.data.length})` },
                        { value: 'learners', label: `Learners (${c.enrollments_count})` },
                        { value: 'reviews', label: 'Reviews' },
                    ]}
                />
            </div>

            {tab === 'lessons' && (
                <SectionCard flush title="Lessons" description={lessons.length ? `${minutes(lessons.reduce((s, l) => s + l.duration_minutes, 0))} in total. Learners follow this order.` : undefined} action={lessons.length > 0 && addLesson}>
                    {lessons.length ? (
                        <ol className="divide-y divide-slate-100 border-t border-slate-100">
                            {lessons.map((l, i) => (
                                <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
                                    <div className="min-w-0 flex-1 basis-60">
                                        <p className="text-pretty text-sm font-bold text-slate-900">
                                            {i + 1}. {l.title}
                                        </p>
                                        <p className="text-[13px] text-slate-600">
                                            {lessonType(l.content_type)}
                                            {l.duration_minutes ? `, ${minutes(l.duration_minutes)}` : ''}
                                            {!l.file_url && !l.external_url && <b className="font-semibold text-rose-700">, nothing to open yet</b>}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {(l.file_url || l.external_url) && (
                                            <a href={(l.file_url || l.external_url)!} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center rounded-xl px-3 text-sm font-bold text-brand hover:bg-brand/10" aria-label={`Open ${l.title}`}>
                                                Open
                                            </a>
                                        )}
                                        <Button size="sm" variant="ghost" disabled={!i || !!busy} aria-label={`Move ${l.title} up`} onClick={() => move(i, -1)}>
                                            Up
                                        </Button>
                                        <Button size="sm" variant="ghost" disabled={i === lessons.length - 1 || !!busy} aria-label={`Move ${l.title} down`} onClick={() => move(i, 1)}>
                                            Down
                                        </Button>
                                        <EditDelete name={l.title} onEdit={() => lesson.edit(l)} onDelete={() => lesson.remove(l, l.title, 'Learners’ progress on this lesson is deleted too.')} />
                                    </div>
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <EmptyState icon={<IconBook />} title="No lessons yet" description="Add videos, documents or links in the order people should follow." action={addLesson} />
                    )}
                </SectionCard>
            )}

            {tab === 'quizzes' && (
                <SectionCard flush title="Quizzes" description="Learners take them after all lessons. The certificate needs every quiz passed." action={quizzes.data.length > 0 && addQuiz}>
                    {quizzes.error ? (
                        <LoadError message={quizzes.error} onRetry={quizzes.reload} />
                    ) : quizzes.data.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {quizzes.data.map((q) => (
                                <li key={q.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
                                    <div className="min-w-0 flex-1 basis-60">
                                        <p className="text-sm font-bold text-slate-900">{q.title}</p>
                                        <p className="text-[13px] text-slate-600">
                                            {plural(q.questions_count, 'question')}, {q.pass_marks}% to pass, {plural(q.max_attempts, 'attempt')}
                                            {q.time_limit_minutes ? `, ${minutes(q.time_limit_minutes)}` : ''}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Button size="sm" variant="outline" aria-label={`Open the questions of ${q.title}`} onClick={() => navigate(`/admin/learning-management/quizzes?id=${q.id}`)}>
                                            Questions
                                        </Button>
                                        <EditDelete name={q.title} onEdit={() => quiz.edit(q)} onDelete={() => quiz.remove(q, q.title, 'Its questions are deleted too.')} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState icon={<IconListCheck />} title="No quizzes" description="Without a quiz, finishing all lessons earns the certificate." action={addQuiz} />
                    )}
                </SectionCard>
            )}
            {tab === 'learners' && <Learners course={id} />}
            {tab === 'reviews' && <Reviews course={id} />}

            {edit.dialog}
            {quiz.dialog}
            <FormModal open={lesson.open} onClose={lesson.close} size="lg" title={lesson.editing ? 'Edit lesson' : 'Add lesson'} saving={lesson.saving} submitLabel={lesson.editing ? 'Save changes' : 'Add lesson'} onSubmit={saveLesson}>
                <div className="space-y-5">
                    <FormGrid>
                        <FormField label="Title" htmlFor="lesson_title" required wide>
                            <input id="lesson_title" required autoFocus maxLength={255} className="form-input" value={lesson.form.title} onChange={(e) => lesson.set('title', e.target.value)} />
                        </FormField>
                        <FormField label="Type" htmlFor="lesson_type">
                            <select id="lesson_type" className="form-select" value={lesson.form.content_type} onChange={(e) => lesson.setForm((f) => ({ ...f, content_type: e.target.value, file: null }))}>
                                {LESSON_TYPES.map((t) => (
                                    <option key={t.value} value={t.value}>
                                        {t.label}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Length in minutes" htmlFor="lesson_minutes">
                            <input id="lesson_minutes" type="number" min={0} className="form-input" value={lesson.form.duration_minutes} onChange={(e) => lesson.set('duration_minutes', e.target.value)} />
                        </FormField>
                        <FormField label="Web address" htmlFor="lesson_url" required={lesson.form.content_type === 'link'} wide hint={lesson.form.content_type === 'link' ? undefined : 'For example a YouTube link. Leave empty when you upload a file.'}>
                            <input id="lesson_url" type="url" required={lesson.form.content_type === 'link'} className="form-input" placeholder="https://" value={lesson.form.external_url} onChange={(e) => lesson.set('external_url', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    {lesson.form.content_type !== 'link' && (
                        <div>
                            <p className="mb-1.5 text-[13px] font-semibold text-slate-700">File</p>
                            <FilePicker id="lesson_file" accept={type.accept} file={lesson.form.file} onPick={(f) => lesson.set('file', f)} hint={lesson.editing?.filename ? `Current file: ${lesson.editing.filename}` : `${type.label} file`} />
                        </div>
                    )}
                </div>
            </FormModal>
        </AdminPage>
    );
};

export const learnerColumns: Column<Enrollment>[] = [
    { key: 'employee', header: 'Employee', render: (e) => <Identity name={e.employee_name} secondary={[e.employee_code, e.department_name].filter(Boolean).join(', ')} /> },
    { key: 'joined', header: 'Joined', render: (e) => formatDate(e.enrolled_at) },
    {
        key: 'progress',
        header: 'Lessons',
        render: (e) => (
            <span className="inline-flex items-center gap-2.5">
                <span className="w-20">
                    <ProgressBar value={e.progress_percentage} label={`${e.employee_name}: lessons finished`} />
                </span>
                <span className="text-sm tabular-nums">{Math.round(e.progress_percentage)}%</span>
            </span>
        ),
    },
    { key: 'status', header: 'Status', render: (e) => <LearningBadge status={e.status} /> },
];
const Learners = ({ course }: { course: number }) => {
    const table = useServerTable<Enrollment>({ endpoint: '/employee/enrollments/', params: { course } });
    return <ServerTable table={table} columns={learnerColumns} rowKey={(e) => e.id} noun="learners" title="Learners" searchPlaceholder="Search learners" emptyIcon={<IconUsersGroup />} emptyTitle="Nobody has joined yet" emptyDescription="Assign the course in Required training, or approve requests." />;
};

const Reviews = ({ course }: { course: number }) => {
    const { data, loading, error, reload } = useFetch<Review[]>(`/employee/course-reviews/?course_id=${course}&limit=100`, []);
    if (loading) return <Loading />;
    return (
        <SectionCard flush title="Reviews" description={data.length ? `Average ${(data.reduce((s, r) => s + r.rating, 0) / data.length).toFixed(1)} of 5 from ${plural(data.length, 'review')}` : undefined}>
            {error ? (
                <LoadError message={error} onRetry={reload} />
            ) : data.length ? (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                    {data.map((r) => (
                        <li key={r.id} className="px-5 py-4 sm:px-6">
                            <p className="text-sm text-slate-600">
                                <b className="font-bold text-slate-900">{r.employee_name}</b> rated it {r.rating} of 5 on {formatDate(r.created_at)}
                            </p>
                            {r.review_text && <p className="mt-1.5 max-w-3xl whitespace-pre-line text-pretty text-[15px] text-slate-800">{r.review_text}</p>}
                        </li>
                    ))}
                </ul>
            ) : (
                <EmptyState icon={<IconStar />} title="No reviews yet" description="People can review a course after they finish it." />
            )}
        </SectionCard>
    );
};
