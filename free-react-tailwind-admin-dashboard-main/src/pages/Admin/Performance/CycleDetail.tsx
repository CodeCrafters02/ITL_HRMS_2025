import { useState } from 'react';
import IconClipboardText from '../../../components/Icon/IconClipboardText';
import IconPlus from '../../../components/Icon/IconPlus';
import IconTrendingUp from '../../../components/Icon/IconTrendingUp';
import { AdminPage, apiRequest, Badge, Button, confirmAction, EditDelete, EmptyState, FormField, FormGrid, FormModal, formatDate, MASTER_CARD, Notice, notifyError, notifySuccess, SectionCard, Segmented, useCrud } from '../../../components/Master';
import { Cycle, CycleBadge, formatDateTime, isFinished, LoadError, Loading, Question, useFetch } from '../../../components/Performance';
import { useCycleForm } from './AppraisalCycles';

type Role = 'self' | 'peer' | 'manager' | 'hr';
type Band = { id: number; min_rating: string; max_rating: string; recommended_hike_percentage: string };
const ROLES: { value: Role; label: string; who: string }[] = [
    { value: 'self', label: 'Self', who: 'Each employee answers these about themselves.' },
    { value: 'peer', label: 'Peers', who: 'The colleagues you choose in Peer reviewers answer these.' },
    { value: 'manager', label: 'Manager', who: 'The reporting manager answers these.' },
    { value: 'hr', label: 'HR', who: 'An admin answers these in HR appraisal. This completes the appraisal.' },
];
const PRESET = [
    [1, 2.5, 0],
    [2.5, 3.5, 5],
    [3.5, 4.5, 10],
    [4.5, 5, 15],
];

export const CycleDetail = ({ id, onBack }: { id: number; onBack: () => void }) => {
    const cycle = useFetch<Cycle | null>(`/employee/appraisal-cycles/${id}/`, null);
    const questions = useFetch<Question[]>(`/employee/appraisal-questions/?cycle=${id}`, []);
    const bands = useFetch<Band[]>(`/employee/salary-hike-config/?cycle=${id}`, []);
    const [role, setRole] = useState<Role>('self');
    const [busy, setBusy] = useState(false);
    const edit = useCycleForm(cycle.reload);
    const question = useCrud<Question, { question_text: string; question_type: string; max_score: string }>({
        endpoint: '/employee/appraisal-questions/',
        blank: { question_text: '', question_type: 'scale', max_score: '5' },
        toForm: (q) => ({ question_text: q.question_text, question_type: q.question_type, max_score: String(q.max_score || 5) }),
        noun: 'question',
        onSaved: () => {
            questions.reload();
            cycle.reload();
        },
    });
    const band = useCrud<Band, { min: string; max: string; hike: string }>({
        endpoint: '/employee/salary-hike-config/',
        blank: { min: bands.data.length ? String(Number(bands.data[bands.data.length - 1].max_rating)) : '', max: '', hike: '' },
        toForm: (b) => ({ min: String(Number(b.min_rating)), max: String(Number(b.max_rating)), hike: String(Number(b.recommended_hike_percentage)) }),
        noun: 'band',
        onSaved: bands.reload,
    });

    const c = cycle.data;
    const back = (
        <Button variant="secondary" onClick={onBack}>
            All cycles
        </Button>
    );
    if (!c)
        return (
            <AdminPage actions={back}>
                {cycle.error ? (
                    <SectionCard>
                        <LoadError message={cycle.error} onRetry={cycle.reload} />
                    </SectionCard>
                ) : (
                    <Loading rows={5} />
                )}
            </AdminPage>
        );

    const setStatus = async (status: string, title: string, text: string, button: string, done: string) => {
        if (!(await confirmAction(title, text, button))) return;
        setBusy(true);
        try {
            await apiRequest(`/employee/appraisal-cycles/${id}/`, { method: 'PATCH', body: { status } });
            notifySuccess(done);
            cycle.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The status was not changed');
        } finally {
            setBusy(false);
        }
    };
    const addPreset = async () => {
        setBusy(true);
        try {
            for (const [min, max, hike] of PRESET) await apiRequest('/employee/salary-hike-config/', { method: 'POST', body: { cycle: id, min_rating: min, max_rating: max, recommended_hike_percentage: hike } });
            notifySuccess('Bands added');
        } catch (e: any) {
            notifyError(e?.message, 'Not every band was added');
        } finally {
            setBusy(false);
            bands.reload();
        }
    };
    const mine = questions.data.filter((q) => q.role_type === role);
    const info = ROLES.find((r) => r.value === role)!;
    const finished = isFinished(c);
    const addQuestion = (
        <Button size="sm" onClick={question.add}>
            <IconPlus /> Add question
        </Button>
    );
    const steps: [string, string][] = [
        ['Starts', formatDate(c.start_date)],
        ['Self appraisal by', formatDateTime(c.self_appraisal_deadline)],
        ['Peer reviews by', c.peer_deadline ? formatDateTime(c.peer_deadline) : 'No deadline'],
        ['Manager reviews by', formatDateTime(c.manager_eval_deadline)],
        ['Ends', formatDate(c.end_date)],
    ];

    return (
        <AdminPage>
            <section className={`${MASTER_CARD} p-5 sm:p-6`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <h2 className="text-pretty text-xl font-extrabold tracking-tight text-slate-900">{c.name}</h2>
                        <CycleBadge status={c.status} />
                    </div>
                    <div className="flex flex-wrap gap-2.5 max-sm:[&>button]:flex-1">
                        {back}
                        <Button variant="outline" onClick={() => edit.edit(c)}>
                            Edit dates
                        </Button>
                        {c.status === 'draft' && (
                            <Button loading={busy} disabled={!c.question_count} onClick={() => setStatus('active', `Open ${c.name}?`, 'Employees, managers and reviewers can start answering. Questions can’t be changed once someone has answered them.', 'Open cycle', 'Cycle opened')}>
                                Open cycle
                            </Button>
                        )}
                        {c.status === 'active' && (
                            <Button loading={busy} onClick={() => setStatus('completed', `Complete ${c.name}?`, 'Nobody can answer any more. Results and raises stay available.', 'Complete cycle', 'Cycle completed')}>
                                Complete cycle
                            </Button>
                        )}
                        {finished && (
                            <Button loading={busy} variant="outline" onClick={() => setStatus('active', `Reopen ${c.name}?`, 'People can answer again until each deadline. If every deadline has passed, change the dates first.', 'Reopen cycle', 'Cycle reopened')}>
                                Reopen
                            </Button>
                        )}
                    </div>
                </div>
                <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {steps.map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-4 rounded-2xl bg-slate-50 px-4 py-3 sm:block">
                            <dt className="text-[13px] text-slate-600">{label}</dt>
                            <dd className="text-right text-sm font-bold text-slate-900 sm:mt-0.5 sm:text-left">{value}</dd>
                        </div>
                    ))}
                </dl>
            </section>

            {c.status === 'draft' && !c.question_count && <Notice tone="info" title="Add questions to open this cycle">A review without questions is skipped, so you only need the ones you use.</Notice>}

            <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <SectionCard title="Questions" flush action={!finished && mine.length > 0 && addQuestion}>
                    <div className="space-y-3 px-5 pb-4 sm:px-6">
                        <Segmented<Role> label="Who answers" value={role} onChange={setRole} options={ROLES.map((r) => ({ value: r.value, label: `${r.label} (${questions.data.filter((q) => q.role_type === r.value).length})` }))} />
                        <p className="text-sm text-slate-600">{info.who}</p>
                    </div>
                    {questions.error ? (
                        <LoadError message={questions.error} onRetry={questions.reload} />
                    ) : questions.loading && !questions.data.length ? (
                        <div className="p-5">
                            <Loading />
                        </div>
                    ) : mine.length ? (
                        <ol className="divide-y divide-slate-100 border-t border-slate-100">
                            {mine.map((q, i) => (
                                <li key={q.id} className="flex items-start justify-between gap-4 p-5 sm:px-6">
                                    <div className="min-w-0">
                                        <p className="text-pretty text-sm font-semibold text-slate-900">
                                            {i + 1}. {q.question_text}
                                        </p>
                                        <p className="mt-1 text-[13px] text-slate-600">{q.question_type === 'yes_no' ? 'Yes or no' : `Rating from 1 to ${q.max_score || 5}`}</p>
                                    </div>
                                    {!finished && <EditDelete name={`question ${i + 1}`} onEdit={() => question.edit(q)} onDelete={() => question.remove(q, `question ${i + 1}`, 'A question can only be deleted while nobody has answered it.')} />}
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <EmptyState icon={<IconClipboardText />} title="No questions here" description="Without questions this review is skipped in the cycle." action={!finished && addQuestion} />
                    )}
                </SectionCard>

                <SectionCard title="Raises" description="The raise for each final score, out of 5. You apply it in Appraisal results." flush action={bands.data.length > 0 && <Button size="sm" variant="outline" onClick={band.add}><IconPlus /> Add band</Button>}>
                    {bands.error ? (
                        <LoadError message={bands.error} onRetry={bands.reload} />
                    ) : bands.loading && !bands.data.length ? (
                        <div className="p-5">
                            <Loading />
                        </div>
                    ) : bands.data.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {bands.data.map((b) => (
                                <li key={b.id} className="flex items-center justify-between gap-4 px-5 py-3 sm:px-6">
                                    <p className="text-sm text-slate-700">
                                        Score {Number(b.min_rating)} to {Number(b.max_rating)}
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <Badge tone="success">{Number(b.recommended_hike_percentage)}% raise</Badge>
                                        <EditDelete name={`band ${Number(b.min_rating)} to ${Number(b.max_rating)}`} onEdit={() => band.edit(b)} onDelete={() => band.remove(b, `the band ${Number(b.min_rating)} to ${Number(b.max_rating)}`)} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState
                            icon={<IconTrendingUp />}
                            title="No raises set"
                            description="Start from four common bands and adjust them, or add your own."
                            action={
                                <div className="flex flex-wrap justify-center gap-2.5">
                                    <Button variant="outline" onClick={band.add}>
                                        Add band
                                    </Button>
                                    <Button loading={busy} onClick={addPreset}>
                                        Use common bands
                                    </Button>
                                </div>
                            }
                        />
                    )}
                </SectionCard>
            </div>

            {edit.dialog}
            <FormModal
                open={question.open}
                onClose={question.close}
                title={question.editing ? 'Edit question' : `Add a question: ${info.label.toLowerCase() === 'hr' ? 'HR' : info.label.toLowerCase()}`}
                saving={question.saving}
                submitLabel={question.editing ? 'Save changes' : 'Add question'}
                onSubmit={() => question.save({ question_text: question.form.question_text.trim(), question_type: question.form.question_type, max_score: question.form.question_type === 'yes_no' ? 5 : Number(question.form.max_score), ...(question.editing ? {} : { cycle: id, role_type: role }) })}
            >
                <div className="space-y-4">
                    <FormField label="Question" htmlFor="q_text" required>
                        <textarea id="q_text" required autoFocus rows={3} className="form-textarea" placeholder="How well did you meet your goals?" value={question.form.question_text} onChange={(e) => question.set('question_text', e.target.value)} />
                    </FormField>
                    <FormGrid>
                        <FormField label="Answer" htmlFor="q_type">
                            <select id="q_type" className="form-select" value={question.form.question_type} onChange={(e) => question.set('question_type', e.target.value)}>
                                <option value="scale">Rating</option>
                                <option value="yes_no">Yes or no</option>
                            </select>
                        </FormField>
                        {question.form.question_type === 'scale' && (
                            <FormField label="Highest rating" htmlFor="q_max">
                                <input id="q_max" type="number" min={2} max={10} required className="form-input" value={question.form.max_score} onChange={(e) => question.set('max_score', e.target.value)} />
                            </FormField>
                        )}
                    </FormGrid>
                    {question.form.question_type === 'yes_no' && <p className="text-[13px] text-slate-600">In the score, yes counts as 5 and no as 0.</p>}
                </div>
            </FormModal>
            <FormModal open={band.open} onClose={band.close} title={band.editing ? 'Edit band' : 'Add band'} description="When a score sits on the edge of two bands, the higher one applies." saving={band.saving} submitLabel={band.editing ? 'Save changes' : 'Add band'} onSubmit={() => band.save({ min_rating: band.form.min, max_rating: band.form.max, recommended_hike_percentage: band.form.hike, ...(band.editing ? {} : { cycle: id }) })}>
                <FormGrid>
                    <FormField label="Score from" htmlFor="b_min" required>
                        <input id="b_min" type="number" min={0} max={5} step={0.01} required className="form-input" value={band.form.min} onChange={(e) => band.set('min', e.target.value)} />
                    </FormField>
                    <FormField label="Score to" htmlFor="b_max" required>
                        <input id="b_max" type="number" min={0} max={5} step={0.01} required className="form-input" value={band.form.max} onChange={(e) => band.set('max', e.target.value)} />
                    </FormField>
                    <FormField label="Raise (%)" htmlFor="b_hike" required wide>
                        <input id="b_hike" type="number" min={0} max={100} step={0.01} required className="form-input" value={band.form.hike} onChange={(e) => band.set('hike', e.target.value)} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};
