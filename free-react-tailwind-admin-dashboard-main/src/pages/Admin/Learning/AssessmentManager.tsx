import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconPlus from '../../../components/Icon/IconPlus';
import { Course, minutes, plural, Quiz } from '../../../components/Learning';
import { AdminPage, Badge, Button, Column, EditDelete, EmptyState, fetchOptions, FilterSelect, FormField, FormGrid, FormModal, formatDate, Identity, IconButton, MASTER_CARD, notifyError, SectionCard, ServerTable, useCrud, usePage, useServerTable } from '../../../components/Master';
import IconTrashLines from '../../../components/Icon/IconTrashLines';
import { LoadError, Loading, useFetch } from '../../../components/Performance';

type QuizForm = { course: string; title: string; pass_marks: string; time_limit_minutes: string; max_attempts: string };
type Question = { id: number; question_text: string; question_type: string; options: string[]; correct_answer: string; marks: number };
type QuestionForm = { question_text: string; question_type: string; options: string[]; correct: number; answer: string; marks: string };
type Attempt = { id: number; employee_name: string; employee_id: string; attempt_number: number; score: string; is_passed: boolean; submitted_at: string | null; started_at: string };
const URL = '/employee/assessments/';

/** Add/edit dialog for a quiz. With `courseId` the course is already known. */
export const useQuizForm = (onSaved: () => void, courseId?: number) => {
    const [courses, setCourses] = useState<Course[]>([]);
    useEffect(() => {
        if (!courseId) fetchOptions<Course>('/employee/courses/').then(setCourses);
    }, [courseId]);
    const crud = useCrud<Quiz, QuizForm>({
        endpoint: URL,
        blank: { course: courseId ? String(courseId) : '', title: '', pass_marks: '60', time_limit_minutes: '', max_attempts: '3' },
        toForm: (q) => ({ course: String(q.course), title: q.title, pass_marks: String(q.pass_marks), time_limit_minutes: q.time_limit_minutes ? String(q.time_limit_minutes) : '', max_attempts: String(q.max_attempts) }),
        noun: 'quiz',
        onSaved,
    });
    const { form, set, editing } = crud;
    const dialog = (
        <FormModal
            open={crud.open}
            onClose={crud.close}
            size="lg"
            title={editing ? 'Edit quiz' : 'Add quiz'}
            description={editing ? undefined : 'You add the questions next.'}
            saving={crud.saving}
            submitLabel={editing ? 'Save changes' : 'Add quiz'}
            onSubmit={() => crud.save({ title: form.title.trim(), pass_marks: Number(form.pass_marks), time_limit_minutes: form.time_limit_minutes ? Number(form.time_limit_minutes) : null, max_attempts: Number(form.max_attempts), ...(editing ? {} : { course: Number(form.course), assessment_type: 'quiz' }) })}
        >
            <FormGrid>
                {!courseId && (
                    <FormField label="Course" htmlFor="quiz_course" required wide>
                        <select id="quiz_course" required disabled={!!editing} className="form-select" value={form.course} onChange={(e) => set('course', e.target.value)}>
                            <option value="">Choose a course</option>
                            {courses.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.title}
                                </option>
                            ))}
                        </select>
                    </FormField>
                )}
                <FormField label="Title" htmlFor="quiz_title" required wide>
                    <input id="quiz_title" required maxLength={255} className="form-input" placeholder="Final quiz" value={form.title} onChange={(e) => set('title', e.target.value)} />
                </FormField>
                <FormField label="Score to pass (%)" htmlFor="quiz_pass" required>
                    <input id="quiz_pass" type="number" min={1} max={100} required className="form-input" value={form.pass_marks} onChange={(e) => set('pass_marks', e.target.value)} />
                </FormField>
                <FormField label="Attempts allowed" htmlFor="quiz_attempts" required>
                    <input id="quiz_attempts" type="number" min={1} max={100} required className="form-input" value={form.max_attempts} onChange={(e) => set('max_attempts', e.target.value)} />
                </FormField>
                <FormField label="Time limit in minutes" htmlFor="quiz_time" hint="Leave empty for no limit.">
                    <input id="quiz_time" type="number" min={1} className="form-input" value={form.time_limit_minutes} onChange={(e) => set('time_limit_minutes', e.target.value)} />
                </FormField>
            </FormGrid>
        </FormModal>
    );
    return { ...crud, dialog };
};

const QuizDetail = ({ id, onBack }: { id: number; onBack: () => void }) => {
    const quiz = useFetch<Quiz | null>(`${URL}${id}/`, null);
    const questions = useFetch<Question[]>(`/employee/assessment-questions/?assessment_id=${id}`, []);
    const attempts = useFetch<Attempt[]>(`/employee/assessment-attempts/?assessment_id=${id}`, []);
    const edit = useQuizForm(quiz.reload, quiz.data?.course ?? -1);
    const crud = useCrud<Question, QuestionForm>({
        endpoint: '/employee/assessment-questions/',
        blank: { question_text: '', question_type: 'mcq', options: ['', '', '', ''], correct: 0, answer: '', marks: '1' },
        toForm: (q) => {
            const options = q.question_type === 'true_false' ? ['True', 'False'] : (q.options || []).map(String);
            return { question_text: q.question_text, question_type: q.question_type, options: options.length > 1 ? options : [...options, '', ''].slice(0, 2), correct: Math.max(0, options.findIndex((o) => o.trim().toLowerCase() === q.correct_answer.trim().toLowerCase())), answer: q.correct_answer, marks: String(q.marks) };
        },
        noun: 'question',
        onSaved: questions.reload,
    });
    const { form, set, setForm } = crud;
    const choices = form.question_type === 'true_false' ? ['True', 'False'] : form.options;
    const written = !['mcq', 'true_false'].includes(form.question_type);
    const save = () => {
        const options = choices.map((o) => o.trim());
        const filled = options.filter(Boolean);
        if (!written) {
            if (!options[form.correct]) return notifyError('Mark one of the filled answers as correct.', 'No correct answer');
            if (new Set(filled.map((o) => o.toLowerCase())).size < filled.length) return notifyError('Two answers are the same. Change one of them.', 'Repeated answer');
        }
        return crud.save({ question_text: form.question_text.trim(), question_type: form.question_type, options: written ? [] : filled, correct_answer: written ? form.answer.trim() : options[form.correct], marks: Number(form.marks), ...(crud.editing ? {} : { assessment: id }) });
    };
    const back = (
        <Button variant="secondary" onClick={onBack}>
            All quizzes
        </Button>
    );
    const q = quiz.data;
    if (!q)
        return (
            <AdminPage actions={back}>
                {quiz.error ? (
                    <SectionCard>
                        <LoadError message={quiz.error} onRetry={quiz.reload} />
                    </SectionCard>
                ) : (
                    <Loading rows={4} />
                )}
            </AdminPage>
        );
    const add = (
        <Button size="sm" onClick={crud.add}>
            <IconPlus /> Add question
        </Button>
    );
    return (
        <AdminPage>
            <section className={`${MASTER_CARD} flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between`}>
                <div className="min-w-0">
                    <h2 className="text-pretty text-xl font-extrabold tracking-tight text-slate-900">{q.title}</h2>
                    <p className="mt-1 text-sm text-slate-600">
                        {q.course_title}. {q.pass_marks}% to pass, {plural(q.max_attempts, 'attempt')}, {q.time_limit_minutes ? minutes(q.time_limit_minutes) : 'no time limit'}.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2.5 max-sm:[&>button]:flex-1">
                    {back}
                    <Button variant="outline" onClick={() => edit.edit(q)}>
                        Edit quiz
                    </Button>
                </div>
            </section>
            <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <SectionCard flush title="Questions" description={questions.data.length ? `${plural(questions.data.length, 'question')}, ${plural(questions.data.reduce((s, x) => s + x.marks, 0), 'mark')}` : undefined} action={questions.data.length > 0 && add}>
                    {questions.error ? (
                        <LoadError message={questions.error} onRetry={questions.reload} />
                    ) : questions.loading && !questions.data.length ? (
                        <div className="p-5">
                            <Loading />
                        </div>
                    ) : questions.data.length ? (
                        <ol className="divide-y divide-slate-100 border-t border-slate-100">
                            {questions.data.map((x, i) => (
                                <li key={x.id} className="flex items-start justify-between gap-4 p-5 sm:px-6">
                                    <div className="min-w-0">
                                        <p className="whitespace-pre-line text-pretty text-sm font-bold text-slate-900">
                                            {i + 1}. {x.question_text}
                                        </p>
                                        <p className="mt-1.5 text-sm text-slate-700">
                                            Correct answer: <b className="font-semibold text-emerald-700">{x.correct_answer}</b>
                                        </p>
                                        <p className="mt-0.5 text-[13px] text-slate-600">
                                            {x.options?.length ? `Out of ${x.options.join(', ')}. ` : ''}
                                            {plural(x.marks, 'mark')}
                                        </p>
                                    </div>
                                    <EditDelete name={`question ${i + 1}`} onEdit={() => crud.edit(x)} onDelete={() => crud.remove(x, `question ${i + 1}`, 'Answers people gave to it are deleted too. Their scores stay.')} />
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <EmptyState icon={<IconListCheck />} title="No questions yet" description="Learners can take this quiz once it has questions." action={add} />
                    )}
                </SectionCard>
                <SectionCard flush title="Attempts" description={attempts.data.length ? `${attempts.data.filter((a) => a.is_passed).length} of ${attempts.data.length} passed` : undefined}>
                    {attempts.error ? (
                        <LoadError message={attempts.error} onRetry={attempts.reload} />
                    ) : attempts.data.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100 xl:max-h-[70vh] xl:overflow-y-auto">
                            {attempts.data.map((a) => (
                                <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                                    <Identity name={a.employee_name} secondary={`Attempt ${a.attempt_number}, ${formatDate(a.submitted_at || a.started_at)}`} />
                                    <Badge tone={a.is_passed ? 'success' : 'danger'}>
                                        {a.is_passed ? 'Passed' : 'Not passed'}, {Math.round(Number(a.score))}%
                                    </Badge>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="px-5 pb-6 text-sm text-slate-600 sm:px-6">Nobody has taken this quiz yet.</p>
                    )}
                </SectionCard>
            </div>
            {edit.dialog}
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={crud.editing ? 'Edit question' : 'Add question'} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Add question'} onSubmit={save}>
                <div className="space-y-5">
                    <FormField label="Question" htmlFor="qz_text" required>
                        <textarea id="qz_text" required autoFocus rows={3} className="form-textarea" value={form.question_text} onChange={(e) => set('question_text', e.target.value)} />
                    </FormField>
                    <FormGrid>
                        <FormField label="Type" htmlFor="qz_type">
                            <select id="qz_type" className="form-select" value={form.question_type} onChange={(e) => setForm((f) => ({ ...f, question_type: e.target.value, correct: 0, options: e.target.value === 'mcq' && f.options.length < 2 ? ['', ''] : f.options }))}>
                                <option value="mcq">Multiple choice</option>
                                <option value="true_false">True or false</option>
                                <option value="short_answer">Written answer</option>
                                {form.question_type === 'coding' && <option value="coding">Code</option>}
                            </select>
                        </FormField>
                        <FormField label="Marks" htmlFor="qz_marks" required>
                            <input id="qz_marks" type="number" min={1} required className="form-input" value={form.marks} onChange={(e) => set('marks', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    {written ? (
                        <FormField label="Correct answer" htmlFor="qz_answer" required hint="Only this exact text counts as correct. Capitals don’t matter, so keep it to a word or a number.">
                            <input id="qz_answer" required className="form-input" value={form.answer} onChange={(e) => set('answer', e.target.value)} />
                        </FormField>
                    ) : (
                        <fieldset>
                            <legend className="mb-2 text-[13px] font-semibold text-slate-700">Answers (mark the correct one)</legend>
                            <div className="space-y-2">
                                {choices.map((o, i) => (
                                    <div key={i} className={`flex items-center gap-3 rounded-xl border px-3 py-1.5 ${form.correct === i ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'}`}>
                                        <input type="radio" name="qz_correct" className="form-radio h-5 w-5 shrink-0" checked={form.correct === i} onChange={() => set('correct', i)} aria-label={`Answer ${i + 1} is correct`} />
                                        {form.question_type === 'true_false' ? (
                                            <span className="flex min-h-[40px] items-center text-sm font-semibold text-slate-900">{o}</span>
                                        ) : (
                                            <>
                                                <input className="form-input border-0 !bg-transparent px-1 focus:ring-0" aria-label={`Answer ${i + 1}`} placeholder={`Answer ${i + 1}`} value={o} onChange={(e) => set('options', form.options.map((x, j) => (j === i ? e.target.value : x)))} />
                                                {form.options.length > 2 && (
                                                    <IconButton label={`Remove answer ${i + 1}`} tone="danger" onClick={() => setForm((f) => ({ ...f, options: f.options.filter((_, j) => j !== i), correct: f.correct === i ? 0 : f.correct > i ? f.correct - 1 : f.correct }))}>
                                                        <IconTrashLines />
                                                    </IconButton>
                                                )}
                                            </>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {form.question_type === 'mcq' && form.options.length < 8 && (
                                <Button size="sm" variant="ghost" className="mt-2" onClick={() => set('options', [...form.options, ''])}>
                                    <IconPlus /> Add answer
                                </Button>
                            )}
                        </fieldset>
                    )}
                </div>
            </FormModal>
        </AdminPage>
    );
};

const AssessmentManager = () => {
    usePage('Quizzes');
    const [params, setParams] = useSearchParams();
    const id = Number(params.get('id')) || 0;
    const table = useServerTable<Quiz>({ endpoint: URL, filters: { course: '' } });
    const [courses, setCourses] = useState<Course[]>([]);
    useEffect(() => void fetchOptions<Course>('/employee/courses/').then(setCourses), []);
    const quiz = useQuizForm(table.reload);
    if (id)
        return (
            <QuizDetail
                key={id}
                id={id}
                onBack={() => {
                    setParams({});
                    table.reload();
                }}
            />
        );
    const add = (
        <Button onClick={quiz.add}>
            <IconPlus /> Add quiz
        </Button>
    );
    const columns: Column<Quiz>[] = [
        {
            key: 'title',
            header: 'Quiz',
            render: (q) => (
                <span className="block">
                    <span className="block font-semibold text-slate-900">{q.title}</span>
                    <span className="block text-[13px] text-slate-600">{q.course_title}</span>
                </span>
            ),
        },
        { key: 'questions', header: 'Questions', render: (q) => q.questions_count || <Badge tone="warning">None yet</Badge> },
        { key: 'pass', header: 'To pass', render: (q) => `${q.pass_marks}%` },
        { key: 'time', header: 'Time limit', hideBelow: 'lg', render: (q) => (q.time_limit_minutes ? minutes(q.time_limit_minutes) : 'None') },
        { key: 'attempts', header: 'Taken', render: (q) => plural(q.attempts_count, 'time') },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (q) => (
                <div className="flex items-center justify-end gap-1">
                    <Button size="sm" variant="outline" aria-label={`Open ${q.title}`} onClick={() => setParams({ id: String(q.id) })}>
                        Open
                    </Button>
                    <EditDelete name={q.title} onEdit={() => quiz.edit(q)} onDelete={() => quiz.remove(q, q.title, 'Its questions are deleted too. Quizzes that were taken can’t be deleted.')} />
                </div>
            ),
        },
    ];
    return (
        <AdminPage description="Quizzes check what people learned. A course’s certificate needs every quiz passed." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(q) => q.id}
                noun="quizzes"
                title="Quizzes"
                searchPlaceholder="Search quizzes or courses"
                filters={<FilterSelect label="Course" allLabel="All courses" value={table.filters.course} onChange={(v) => table.setFilter('course', v)} options={courses.map((c) => ({ value: String(c.id), label: c.title }))} />}
                emptyIcon={<IconListCheck />}
                emptyTitle="No quizzes yet"
                emptyDescription="Add a quiz to a course to test what people learned."
                emptyAction={add}
            />
            {quiz.dialog}
        </AdminPage>
    );
};

export default AssessmentManager;
