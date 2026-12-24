import IconClipboardText from '../../../components/Icon/IconClipboardText';
import { AdminPage, EmptyState, SectionCard, usePage } from '../../../components/Master';
import { Cycle, LoadError, Loading, num, Question, useFetch } from '../../../components/Performance';
import { AppraisalCard } from '../../../components/Performance/ProfileView';

type Evaluation = { id: number; cycle: number; cycle_name: string; status: string; self_overall_rating: string | null; manager_overall_rating: string | null; hr_overall_rating: string | null; answers: Question[] };

const AppraisalHistory = () => {
    usePage('Appraisal history');
    const { data, loading, error, reload } = useFetch<Evaluation[]>('/employee/appraisal-evaluations/?mine=true', []);
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    return (
        <AdminPage description="Your ratings and the answers behind them, newest first.">
            {error ? (
                <SectionCard>
                    <LoadError message={error} onRetry={reload} />
                </SectionCard>
            ) : loading && !data.length ? (
                <Loading rows={4} />
            ) : !data.length ? (
                <SectionCard>
                    <EmptyState icon={<IconClipboardText />} title="No appraisals yet" description="Your first appraisal appears here once you or a reviewer sends answers." />
                </SectionCard>
            ) : (
                data.map((e) => {
                    const c = cycles.data.find((x) => x.id === e.cycle);
                    return <AppraisalCard key={e.id} evaluation={{ ...e, cycle_start: c?.start_date, cycle_end: c?.end_date, self_rating: num(e.self_overall_rating), manager_rating: num(e.manager_overall_rating), final_rating: num(e.hr_overall_rating ?? e.manager_overall_rating) }} />;
                })
            )}
        </AdminPage>
    );
};

export default AppraisalHistory;
