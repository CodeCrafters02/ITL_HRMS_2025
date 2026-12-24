import { Link } from 'react-router-dom';
import IconListCheck from '../../../components/Icon/IconListCheck';
import { AdminPage, EmptyState, formatDate, masterButton, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, Score, useFetch } from '../../../components/Performance';
import { EmployeeKra } from '../../../components/Performance/KraScores';

export const useMyKras = () => {
    const me = useFetch<{ id: number } | null>('/employee/employee-id/', null);
    const kras = useFetch<EmployeeKra[]>(me.data ? `/employee/employee-kra/?employee_id=${me.data.id}` : '', []);
    return { ...kras, me: me.data?.id, loading: me.loading || kras.loading, error: me.error || kras.error, reload: () => (me.data ? kras.reload() : me.reload()) };
};
/** Weighted average of the scored KRAs, or null */
export const kraAverage = (rows: EmployeeKra[]) => {
    const scored = rows.filter((k) => k.evaluation);
    const weight = scored.reduce((s, k) => s + k.weightage, 0);
    return weight ? scored.reduce((s, k) => s + k.evaluation!.score * k.weightage, 0) / weight : null;
};
type Kpi = { id: number; name: string; kra_master: number; measurement_unit: string; target_value: string; status: string };

const KRAs = () => {
    usePage('My KRAs');
    const { data, loading, error, reload } = useMyKras();
    const kpis = useFetch<Kpi[]>('/employee/kpi-master/', []);
    const total = data.reduce((s, k) => s + k.weightage, 0);
    const average = kraAverage(data);
    const choose = (
        <Link to="/employee/performance/self-map-kras" className={masterButton('primary', 'md')}>
            Choose KRAs
        </Link>
    );
    return (
        <AdminPage
            description="The key result areas you are measured on. Your reviewer scores each one from 0 to 5."
            stats={[
                { label: 'KRAs', value: loading ? undefined : data.length },
                { label: 'Weight given', value: loading ? undefined : `${total}%`, sub: total < 100 ? `${100 - total}% is free` : undefined },
                { label: 'Scored', value: loading ? undefined : `${data.filter((k) => k.evaluation).length} of ${data.length}` },
                { label: 'Weighted average', value: loading ? undefined : average === null ? 'None yet' : average.toFixed(2), sub: average === null ? undefined : 'of 5' },
            ]}
        >
            {error ? (
                <SectionCard>
                    <LoadError message={error} onRetry={reload} />
                </SectionCard>
            ) : loading && !data.length ? (
                <Loading rows={4} />
            ) : !data.length ? (
                <SectionCard>
                    <EmptyState icon={<IconListCheck />} title="No KRAs yet" description="Your admin gives you KRAs, or you can choose some yourself." action={choose} />
                </SectionCard>
            ) : (
                <SectionCard flush title="Key result areas" action={total < 100 ? choose : undefined}>
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {data.map((k) => {
                            const measures = kpis.data.filter((p) => p.kra_master === k.kra_master && p.status === 'active');
                            return (
                                <li key={k.id} className="p-5 sm:px-6">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                                        <div className="min-w-0 flex-1">
                                            <h3 className="text-pretty text-[15px] font-bold text-slate-900">{k.kra_title}</h3>
                                            <p className="mt-0.5 text-[13px] text-slate-600">
                                                {k.self_mapped ? 'You chose this. ' : ''}
                                                {k.reviewer_name ? `${k.reviewer_name} reviews it.` : 'No reviewer yet.'}
                                            </p>
                                            <div className="mt-3 flex max-w-sm items-center gap-3">
                                                <div className="flex-1">
                                                    <ProgressBar value={k.weightage} label={`${k.kra_title}: weight`} />
                                                </div>
                                                <span className="text-[13px] font-semibold tabular-nums text-slate-700">{k.weightage}% weight</span>
                                            </div>
                                        </div>
                                        <div className="shrink-0 sm:text-right">
                                            <Score value={k.evaluation?.score} empty="Not scored" />
                                            {k.evaluation && <p className="text-[13px] text-slate-600">{formatDate(k.evaluation.evaluated_at)}</p>}
                                        </div>
                                    </div>
                                    {k.target_description && <p className="mt-3 max-w-3xl whitespace-pre-line text-pretty text-sm text-slate-800">Target: {k.target_description}</p>}
                                    {k.evaluation?.remarks && (
                                        <p className="mt-3 max-w-3xl whitespace-pre-line text-pretty rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                                            <b className="font-semibold text-slate-900">Reviewer’s remarks:</b> {k.evaluation.remarks}
                                        </p>
                                    )}
                                    {measures.length > 0 && (
                                        <div className="mt-3 text-sm text-slate-700">
                                            <p className="font-semibold text-slate-900">How it is measured</p>
                                            <ul className="mt-1 list-disc space-y-0.5 pl-5">
                                                {measures.map((p) => (
                                                    <li key={p.id}>
                                                        {p.name}
                                                        {p.target_value && `: ${[p.target_value, p.measurement_unit].filter(Boolean).join(' ')}`}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </SectionCard>
            )}
        </AdminPage>
    );
};

export default KRAs;
