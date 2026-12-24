import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, EmptyState, FilterSelect, MASTER_CARD, Notice, notifyError, notifySuccess, SectionCard } from '../Master';
import IconClipboardText from '../Icon/IconClipboardText';
import { AnswerList, Cycle, formatDateTime, LoadError, Loading, Question, QuestionForm, useFetch } from '.';

export type Role = 'self' | 'peer' | 'manager';
const DEADLINE = { self: 'self_appraisal_deadline', peer: 'peer_deadline', manager: 'manager_eval_deadline' } as const;
export interface Target {
    id: number;
    name: string;
    designation: string;
    department: string;
    relation: Role;
    already_submitted: boolean;
    submitted_answers: (Omit<Question, 'id'> & { question_id: number })[];
}
interface Extension {
    cycle: number;
    original_deadline: string;
    extended_deadline: string;
    status: string;
}

/** The open appraisal cycles, the chosen one, and whether the signed-in person can still answer in it */
export const useMyCycle = (role: Role) => {
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const extensions = useFetch<Extension[]>('/employee/appraisal-extensions/?status=approved', []);
    const [id, setId] = useState('');
    const open = cycles.data.filter((c) => c.status === 'active').sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
    const cycle = open.find((c) => String(c.id) === id) || open[0];
    const deadline = cycle?.[DEADLINE[role]] || null;
    const longer = extensions.data.filter((e) => e.cycle === cycle?.id && deadline && +new Date(e.original_deadline) === +new Date(deadline)).sort((a, b) => (a.extended_deadline < b.extended_deadline ? 1 : -1))[0];
    const until = longer && +new Date(longer.extended_deadline) > +new Date(deadline!) ? longer.extended_deadline : deadline;
    const closed = !!until && +new Date(until) < Date.now();
    // Employees can only ask for time inside the cycle, so there is nothing to ask for once it has ended
    const canExtend = !!cycle && +new Date(`${cycle.end_date}T23:59`) > Date.now();
    const picker = open.length > 1 && <FilterSelect label="Cycle" allLabel={`Cycle: ${open[0].name}`} value={id} onChange={setId} options={open.slice(1).map((c) => ({ value: String(c.id), label: `Cycle: ${c.name}` }))} />;
    return { cycle, until, closed, canExtend, picker, loading: cycles.loading || extensions.loading, error: cycles.error, reload: cycles.reload };
};
export type MyCycle = ReturnType<typeof useMyCycle>;

export const useTargets = (cycle?: Cycle) => useFetch<{ targets: Target[] } | null>(cycle ? `/employee/appraisal-evaluations/my_feedback_targets/?cycle=${cycle.id}` : '', null);

export const DeadlineNotice = ({ mine }: { mine: MyCycle }) =>
    !mine.until ? null : mine.closed ? (
        <Notice
            title={`This closed on ${formatDateTime(mine.until)}`}
            action={
                mine.canExtend && (
                    <Link to="/employee/performance/extension-status" className="font-bold text-brand hover:underline">
                        Ask for more time
                    </Link>
                )
            }
        >
            {mine.canExtend ? 'You can’t send answers now unless HR gives you an extension.' : 'The cycle has ended. Contact HR if you still need to send answers.'}
        </Notice>
    ) : (
        <p className="text-sm text-slate-600">
            {mine.cycle?.name}. Send it by <b className="font-bold text-slate-900">{formatDateTime(mine.until)}</b>.
        </p>
    );

export const NoCycle = ({ title = 'No appraisal is open', description = 'HR opens an appraisal cycle when it is time. You get your questions here.' }: { title?: string; description?: string }) => (
    <div className={MASTER_CARD}>
        <EmptyState icon={<IconClipboardText />} title={title} description={description} />
    </div>
);

/** One person's questions: a form while open, the sent answers afterwards */
export const ReviewSheet = ({ mine, target, onSent }: { mine: MyCycle; target: Target; onSent: () => void }) => {
    const { cycle, closed } = mine;
    const questions = useFetch<Question[]>(cycle && !target.already_submitted ? `/employee/appraisal-questions/?cycle=${cycle.id}&role_type=${target.relation}` : '', []);
    if (target.already_submitted)
        return (
            <SectionCard title="What you sent" description="Sent reviews can’t be changed.">
                <AnswerList answers={target.submitted_answers.map((a) => ({ ...a, id: a.question_id }))} />
            </SectionCard>
        );
    if (questions.loading) return <Loading rows={4} />;
    if (questions.error)
        return (
            <SectionCard>
                <LoadError message={questions.error} onRetry={questions.reload} />
            </SectionCard>
        );
    if (!questions.data.length) return <NoCycle title="No questions yet" description="HR has not added questions for this review. Come back later." />;
    if (closed)
        return (
            <SectionCard title="Questions">
                <ol className="list-decimal space-y-2 pl-5 text-[15px] text-slate-700">
                    {questions.data.map((q) => (
                        <li key={q.id}>{q.question_text}</li>
                    ))}
                </ol>
            </SectionCard>
        );
    return (
        <QuestionForm
            key={`${cycle!.id}-${target.id}`}
            questions={questions.data}
            submitLabel="Send review"
            onSubmit={async (answers) => {
                try {
                    await apiRequest('/employee/appraisal-evaluations/submit_feedback/', { method: 'POST', body: { target_employee_id: target.id, cycle_id: cycle!.id, role_type: target.relation, answers } });
                    notifySuccess('Review sent');
                    onSent();
                } catch (e: any) {
                    notifyError(e?.message, 'The review was not sent');
                }
            }}
        />
    );
};
