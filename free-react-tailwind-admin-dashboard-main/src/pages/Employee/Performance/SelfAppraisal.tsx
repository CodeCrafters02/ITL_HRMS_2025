import { AdminPage, apiRequest, confirmAction, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { AnswerList, LoadError, Loading, Question, QuestionForm, Score, useFetch } from '../../../components/Performance';
import { DeadlineNotice, NoCycle, useMyCycle } from '../../../components/Performance/MyCycle';

interface Evaluation {
    id: number;
    cycle: number;
    self_overall_rating: string | null;
    answers: (Question & { question: number })[];
}
const URL = '/employee/appraisal-evaluations/';

const SelfAppraisal = () => {
    usePage('Self appraisal');
    const mine = useMyCycle('self');
    const { cycle } = mine;
    const questions = useFetch<Question[]>(cycle ? `/employee/appraisal-questions/?cycle=${cycle.id}&role_type=self` : '', []);
    const found = useFetch<Evaluation[]>(cycle ? `${URL}?mine=true&cycle=${cycle.id}` : '', []);
    const evaluation = found.data[0];
    const own = (evaluation?.answers || []).filter((a) => a.role_type === 'self');
    const sent = !!evaluation && evaluation.self_overall_rating !== null;
    const error = mine.error || questions.error || found.error;

    const save = async (answers: unknown[], submit: boolean) => {
        if (submit && !(await confirmAction('Send your self appraisal?', 'It can’t be changed afterwards. Your manager and HR can read it.', 'Send appraisal'))) return;
        try {
            const id = evaluation?.id ?? (await apiRequest<Evaluation>(URL, { method: 'POST', body: { cycle: cycle!.id } })).id;
            await apiRequest(`${URL}${id}/save_answers/`, { method: 'POST', body: { answers, submit } });
            notifySuccess(submit ? 'Self appraisal sent' : 'Draft saved');
        } catch (e: any) {
            notifyError(e?.message, submit ? 'Your appraisal was not sent' : 'The draft was not saved');
        } finally {
            found.reload();
        }
    };
    const body = () => {
        if (error)
            return (
                <SectionCard>
                    <LoadError
                        message={error}
                        onRetry={() => {
                            mine.reload();
                            questions.reload();
                            found.reload();
                        }}
                    />
                </SectionCard>
            );
        if (mine.loading || questions.loading || (found.loading && !found.data.length)) return <Loading rows={5} />;
        if (!cycle) return <NoCycle />;
        if (sent)
            return (
                <SectionCard title="What you sent" description={`${cycle.name}. Sent appraisals can’t be changed.`} action={<Score value={evaluation.self_overall_rating} />}>
                    <AnswerList answers={own} />
                </SectionCard>
            );
        if (!questions.data.length) return <NoCycle title="No questions yet" description="HR has not added self appraisal questions to this cycle. Come back later." />;
        const filled = questions.data.map((q) => {
            const a = own.find((x) => x.question === q.id);
            return a ? { ...q, rating_score: a.rating_score, comment: a.comment } : q;
        });
        return (
            <>
                <DeadlineNotice mine={mine} />
                {mine.closed ? (
                    <SectionCard title={own.length ? 'Your unsent draft' : 'Questions'}>
                        <AnswerList answers={filled} />
                    </SectionCard>
                ) : (
                    <QuestionForm key={cycle.id} questions={filled} submitLabel="Send appraisal" onSubmit={(a) => save(a, true)} onDraft={(a) => save(a, false)} />
                )}
            </>
        );
    };
    return (
        <AdminPage description="Rate your own work in this cycle. Save a draft and finish later if you like." actions={mine.picker || undefined}>
            {body()}
        </AdminPage>
    );
};

export default SelfAppraisal;
