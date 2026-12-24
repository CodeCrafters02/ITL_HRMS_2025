import { Link } from 'react-router-dom';
import IconClipboardText from '../../../components/Icon/IconClipboardText';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconMessageDots from '../../../components/Icon/IconMessageDots';
import IconStar from '../../../components/Icon/IconStar';
import IconTrendingUp from '../../../components/Icon/IconTrendingUp';
import { AdminPage, EmptyState, formatDate, masterButton, SectionCard, usePage } from '../../../components/Master';
import { EvaluationBadge, formatDateTime, LoadError, Loading, Score, useFetch } from '../../../components/Performance';
import { Role, useMyCycle, useTargets } from '../../../components/Performance/MyCycle';
import { BOXES, boxOf, NineBox } from '../../../components/Performance/NineBox';
import { kraAverage, useMyKras } from './KRAs';

interface Data {
    summary: { skills_count: number; feedbacks_received_count: number };
    evaluations: { id: number; cycle_name: string; self_rating: number | null; manager_rating: number | null; final_rating: number | null; status: string }[];
    feedbacks_received: { id: number; feedback_text: string; rating: number | null; given_by_name: string | null; created_at: string }[];
    nine_box: { has_scores: boolean; performance_label: string; potential_label: string };
}
const at = '/employee/performance';
const More = ({ to, children }: { to: string; children: string }) => (
    <Link to={to} className="rounded-lg font-bold text-brand hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
        {children}
    </Link>
);

const PerformanceDashboard = () => {
    usePage('Performance');
    const { data, error, reload } = useFetch<Data | null>('/employee/performance-dashboard/my/', null);
    const kras = useMyKras();
    const self = useMyCycle('self');
    const peer = useMyCycle('peer');
    const manager = useMyCycle('manager');
    const targets = useTargets(self.cycle);
    const waiting = (role: Role) => (targets.data?.targets || []).filter((t) => t.relation === role && !t.already_submitted).length;
    const todos = [
        { n: waiting('self'), mine: self, title: 'Write your self appraisal', to: `${at}/self-appraisal`, button: 'Write appraisal' },
        { n: waiting('peer'), mine: peer, title: waiting('peer') === 1 ? 'Review 1 colleague' : `Review ${waiting('peer')} colleagues`, to: `${at}/peer-appraisal`, button: 'Review colleagues' },
        { n: waiting('manager'), mine: manager, title: waiting('manager') === 1 ? 'Review 1 person in your team' : `Review ${waiting('manager')} people in your team`, to: `${at}/manager-appraisal`, button: 'Review team' },
    ].filter((t) => t.n && (!t.mine.closed || t.mine.canExtend));
    const average = kraAverage(kras.data);
    const last = data?.evaluations.find((e) => e.final_rating !== null);
    const box = data?.nine_box.has_scores ? boxOf(data.nine_box.performance_label, data.nine_box.potential_label) : '';
    if (error)
        return (
            <AdminPage>
                <SectionCard>
                    <LoadError message={error} onRetry={reload} />
                </SectionCard>
            </AdminPage>
        );
    return (
        <AdminPage
            description="What you are measured on, what is waiting for you and how you are doing."
            stats={[
                { label: 'KRA average', value: kras.loading ? undefined : average === null ? 'None yet' : average.toFixed(1), sub: average === null ? undefined : 'of 5', icon: <IconListCheck /> },
                { label: 'Last appraisal', value: data ? (last ? last.final_rating!.toFixed(1) : 'None yet') : undefined, sub: last?.cycle_name, icon: <IconStar />, tone: 'warning' },
                { label: 'Skills', value: data?.summary.skills_count, icon: <IconTrendingUp />, tone: 'success' },
                { label: 'Feedback received', value: data?.summary.feedbacks_received_count, icon: <IconMessageDots /> },
            ]}
        >
            {!data ? (
                <Loading rows={5} />
            ) : (
                <>
                    {todos.length > 0 && (
                        <SectionCard flush title="Waiting for you" description={self.cycle?.name}>
                            <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                {todos.map((t) => (
                                    <li key={t.to} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                                        <span>
                                            <span className="block font-bold text-slate-900">{t.title}</span>
                                            {t.mine.until && <span className={`block text-sm ${t.mine.closed ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>{t.mine.closed ? `Closed on ${formatDateTime(t.mine.until)}` : `By ${formatDateTime(t.mine.until)}`}</span>}
                                        </span>
                                        <Link to={t.mine.closed ? `${at}/extension-status` : t.to} className={masterButton(t.mine.closed ? 'outline' : 'primary', 'sm')}>
                                            {t.mine.closed ? 'Ask for more time' : t.button}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </SectionCard>
                    )}
                    <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                        <SectionCard flush title="My KRAs" action={<More to={`${at}/kras`}>See details</More>}>
                            {kras.data.length ? (
                                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                    {kras.data.slice(0, 6).map((k) => (
                                        <li key={k.id} className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                                            <span className="min-w-0">
                                                <span className="block text-pretty text-sm font-bold text-slate-900">{k.kra_title}</span>
                                                <span className="block text-[13px] text-slate-600">{k.weightage}% weight</span>
                                            </span>
                                            <Score value={k.evaluation?.score} empty="Not scored" />
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <EmptyState icon={<IconListCheck />} title={kras.loading ? 'Loading' : 'No KRAs yet'} description="Your admin gives you KRAs, or you can choose some yourself." action={<More to={`${at}/self-map-kras`}>Choose KRAs</More>} />
                            )}
                        </SectionCard>
                        <SectionCard title={box ? BOXES[box].name : 'Not rated yet'} description={box ? 'Where your scores place you today.' : 'Your position appears once you have a score, an appraisal or feedback.'}>
                            <NineBox active={box} />
                        </SectionCard>
                        <SectionCard flush title="Latest feedback" action={<More to={`${at}/feedback-received`}>All feedback</More>}>
                            {data.feedbacks_received.length ? (
                                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                    {data.feedbacks_received.slice(0, 3).map((f) => (
                                        <li key={f.id} className="px-5 py-4 sm:px-6">
                                            <p className="text-sm text-slate-600">
                                                <b className="font-bold text-slate-900">{f.given_by_name || 'System'}</b> on {formatDate(f.created_at.replace(' ', 'T'))}
                                            </p>
                                            <p className="mt-1 line-clamp-3 text-pretty text-[15px] text-slate-800">{f.feedback_text}</p>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <EmptyState icon={<IconMessageDots />} title="No feedback yet" description="Feedback people write to you appears here." />
                            )}
                        </SectionCard>
                        <SectionCard flush title="Appraisals" action={<More to={`${at}/appraisal-history`}>Appraisal history</More>}>
                            {data.evaluations.length ? (
                                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                    {data.evaluations.slice(0, 4).map((e) => (
                                        <li key={e.id} className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                                            <span className="min-w-0">
                                                <span className="block text-pretty text-sm font-bold text-slate-900">{e.cycle_name}</span>
                                                <span className="mt-1 block">
                                                    <EvaluationBadge status={e.status} />
                                                </span>
                                            </span>
                                            <Score value={e.final_rating} />
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <EmptyState icon={<IconClipboardText />} title="No appraisals yet" description="Your ratings appear here after your first cycle." />
                            )}
                        </SectionCard>
                    </div>
                </>
            )}
        </AdminPage>
    );
};

export default PerformanceDashboard;
