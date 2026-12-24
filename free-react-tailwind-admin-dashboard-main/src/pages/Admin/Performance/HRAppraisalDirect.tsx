import { useState } from 'react';
import IconClipboardText from '../../../components/Icon/IconClipboardText';
import { AdminPage, apiRequest, Badge, confirmAction, EmptyState, MASTER_CARD, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { AnswerList, LoadError, Loading, PeopleSplit, Person, PersonBar, Question, QuestionForm, useFetch } from '../../../components/Performance';

type Row = Person & { status: 'Completed' | 'Pending' };
type Detail = { is_completed: boolean; cycle_name: string; questions: Question[] } | null;
const URL = '/employee/hr-direct-appraisal/';

const HRAppraisalDirect = () => {
    usePage('HR appraisal');
    const people = useFetch<Row[]>(URL, []);
    const [person, setPerson] = useState<Row | null>(null);
    const detail = useFetch<Detail>(person ? `${URL}?employee_id=${person.id}` : '', null);
    const done = people.data.filter((p) => p.status === 'Completed').length;

    const submit = async (answers: unknown[]) => {
        if (!person || !(await confirmAction(`Submit the appraisal for ${person.full_name}?`, 'It can’t be changed afterwards, and it completes this person’s appraisal for the cycle.', 'Submit appraisal'))) return;
        try {
            await apiRequest(URL, { method: 'POST', body: { employee_id: person.id, answers } });
            notifySuccess('Appraisal submitted');
            people.reload();
            detail.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The appraisal was not submitted');
        }
    };

    if (people.error)
        return (
            <AdminPage description="The final HR review of each employee in the open cycle.">
                <SectionCard>
                    <LoadError message={people.error} onRetry={people.reload} />
                </SectionCard>
            </AdminPage>
        );
    return (
        <AdminPage description={`The final HR review of each employee in the open cycle.${people.data.length ? ` ${done} of ${people.data.length} done.` : ''}`}>
            <PeopleSplit people={people} selected={person} onSelect={setPerson} purpose="write their HR appraisal" aside={(p) => <Badge tone={p.status === 'Completed' ? 'success' : 'warning'}>{p.status === 'Completed' ? 'Done' : 'To do'}</Badge>}>
                {person && <PersonBar person={person}>{detail.data && <span className="text-sm font-semibold text-slate-600">{detail.data.cycle_name}</span>}</PersonBar>}
                {detail.loading ? (
                    <Loading rows={4} />
                ) : detail.error ? (
                    <SectionCard>
                        <LoadError message={detail.error} onRetry={detail.reload} />
                    </SectionCard>
                ) : !detail.data?.questions.length ? (
                    <div className={MASTER_CARD}>
                        <EmptyState icon={<IconClipboardText />} title="No HR questions in this cycle" description="Add questions for the HR appraisal in Appraisal cycles, then come back." />
                    </div>
                ) : detail.data.is_completed ? (
                    <SectionCard title="Submitted appraisal" description="Submitted appraisals can’t be changed.">
                        <AnswerList answers={detail.data.questions} />
                    </SectionCard>
                ) : (
                    <QuestionForm key={person?.id} questions={detail.data.questions} submitLabel="Submit appraisal" onSubmit={submit} />
                )}
            </PeopleSplit>
        </AdminPage>
    );
};

export default HRAppraisalDirect;
