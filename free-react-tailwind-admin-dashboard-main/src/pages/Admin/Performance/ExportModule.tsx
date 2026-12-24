import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import IconMenuCharts from '../../../components/Icon/Menu/IconMenuCharts';
import { AdminPage, apiRequest, Button, Column, confirmAction, FilterSelect, formatDate, Identity, Notice, notifyError, notifySuccess, SectionCard, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { Cycle, EvaluationBadge, evaluationStatus, localList, people as count, ProgressBar, Score, useFetch, usePeople } from '../../../components/Performance';

interface Evaluation {
    id: number;
    employee: number;
    employee_name: string;
    cycle: number;
    cycle_name: string;
    self_overall_rating: string | null;
    manager_overall_rating: string | null;
    hr_overall_rating: string | null;
    peer_overall_rating: number | null;
    perf_score: number | null;
    status: string;
    recommended_hike: number | null;
    waiting_for: string[];
    hike_percent: string | null;
    hike_applied_at: string | null;
}
type Result = { evaluation_id: number; employee_name: string; skipped?: boolean; reason?: string; applied?: boolean; hike_percent?: number };
const ready = (e: Evaluation) => !e.hike_applied_at && !e.waiting_for.length && e.recommended_hike !== null;

const AppraisalResults = () => {
    usePage('Appraisal results');
    const navigate = useNavigate();
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const people = usePeople();
    const dept = (id: number) => people.data.find((p) => p.id === id)?.department_name || 'No department';
    const [busy, setBusy] = useState(0);
    const [skipped, setSkipped] = useState<Result[]>([]);
    const table = useServerTable<Evaluation>({
        endpoint: '',
        filters: { cycle: '', status: '', department: '' },
        load: localList<Evaluation>('/employee/appraisal-evaluations/', (e) => `${e.employee_name} ${e.cycle_name}`, {
            params: { all_evaluations: true },
            match: (e, q) => (!q.cycle || String(e.cycle) === q.cycle) && (!q.status || evaluationStatus(e.status) === q.status) && (!q.department || dept(e.employee) === q.department),
        }),
    });
    const { cycle } = table.filters;
    const all = (table.meta.all || []) as Evaluation[];
    const found = (table.meta.found || []) as Evaluation[];
    const scored = found.filter((e) => e.perf_score !== null);
    const loaded = !!table.meta.all;
    const waiting = found.filter(ready);
    useEffect(() => setSkipped([]), [cycle]);

    const departments = Object.entries(
        scored.reduce<Record<string, number[]>>((acc, e) => {
            (acc[dept(e.employee)] ||= []).push(e.perf_score!);
            return acc;
        }, {})
    )
        .map(([name, s]) => ({ name, n: s.length, avg: s.reduce((a, b) => a + b, 0) / s.length }))
        .sort((a, b) => b.avg - a.avg);

    const apply = async (rows: Evaluation[]) => {
        const one = rows.length === 1 ? rows[0] : null;
        const ok = await confirmAction(one ? `Raise ${one.employee_name}’s salary by ${one.recommended_hike}%?` : `Apply raises for ${count(rows.length)}?`, 'The basic salary changes now. A raise is applied once per appraisal and can’t be undone here. Salaries managed in Payroll are skipped.', one ? 'Apply raise' : 'Apply raises');
        if (!ok) return;
        setBusy(one ? one.id : -1);
        try {
            const d = await apiRequest<{ results: Result[] }>('/employee/appraisal-evaluations/apply_salary_hike/', { method: 'POST', body: { cycle_id: rows[0].cycle, evaluation_ids: rows.map((r) => r.id) } });
            const done = d.results.filter((r) => r.applied).length;
            setSkipped(d.results.filter((r) => r.skipped));
            if (done) notifySuccess(`Raise applied for ${count(done)}`);
            else notifyError(d.results[0]?.reason || 'Nobody was eligible.', 'No raise was applied');
        } catch (e: any) {
            notifyError(e?.message, 'No raise was applied');
        } finally {
            setBusy(0);
            table.reload();
        }
    };

    const columns: Column<Evaluation>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (e) => <Identity name={e.employee_name} secondary={dept(e.employee)} /> },
        { key: 'cycle', header: 'Cycle', sortKey: 'cycle_name', hideBelow: '2xl', render: (e) => e.cycle_name },
        ...(
            [
                ['Self', 'self_overall_rating'],
                ['Peers', 'peer_overall_rating'],
                ['Manager', 'manager_overall_rating'],
                ['HR', 'hr_overall_rating'],
            ] as const
        ).map(([header, key]): Column<Evaluation> => ({ key, header, hideBelow: 'lg', render: (e) => <span className="tabular-nums">{e[key] == null ? 'None' : +Number(e[key]).toFixed(2)}</span> })),
        { key: 'score', header: 'Score', sortKey: 'perf_score', render: (e) => <Score value={e.perf_score} /> },
        { key: 'status', header: 'Status', sortKey: 'status', render: (e) => <EvaluationBadge status={e.status} /> },
        {
            key: 'hike',
            header: 'Raise',
            render: (e) =>
                e.hike_applied_at ? (
                    <span className="text-sm">
                        <b className="font-bold text-emerald-700">{Number(e.hike_percent)}% applied</b>
                        <span className="block text-[13px] text-slate-600">{formatDate(e.hike_applied_at)}</span>
                    </span>
                ) : e.waiting_for.length ? (
                    <span className="block max-w-[13rem] text-pretty text-[13px] text-slate-600">After {e.waiting_for.join(', ')}</span>
                ) : e.recommended_hike === null ? (
                    <span className="text-[13px] text-slate-600">No band for this score</span>
                ) : (
                    <Button size="sm" variant="outline" loading={busy === e.id} disabled={!!busy} aria-label={`Apply ${e.recommended_hike}% raise for ${e.employee_name}`} onClick={() => apply([e])}>
                        Apply {e.recommended_hike}%
                    </Button>
                ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <Button size="sm" variant="ghost" aria-label={`Open the profile of ${e.employee_name}`} onClick={() => navigate(`/admin/performance/search-profile?id=${e.employee}`)}>
                    Profile
                </Button>
            ),
        },
    ];
    return (
        <AdminPage
            description="Ratings from every review, and the raises they earn. The score is the average of the reviews received, out of 5."
            actions={
                cycle && waiting.length > 0 ? (
                    <Button loading={busy === -1} disabled={!!busy} onClick={() => apply(waiting)}>
                        Apply {waiting.length} {waiting.length === 1 ? 'raise' : 'raises'}
                    </Button>
                ) : undefined
            }
            stats={[
                { label: 'Appraisals', value: loaded ? found.length : undefined },
                { label: 'Completed', value: loaded ? found.filter((e) => e.status === 'completed').length : undefined },
                { label: 'Average score', value: loaded ? (scored.length ? (scored.reduce((s, e) => s + e.perf_score!, 0) / scored.length).toFixed(2) : 'None') : undefined },
                { label: 'Raises to apply', value: loaded ? waiting.length : undefined, sub: cycle ? undefined : 'Choose a cycle to apply all' },
            ]}
        >
            {skipped.length > 0 && (
                <Notice title={`No raise for ${count(skipped.length)}`} action={<Button size="sm" variant="secondary" onClick={() => setSkipped([])}>Dismiss</Button>}>
                    <ul>
                        {skipped.map((r) => (
                            <li key={r.evaluation_id}>
                                {r.employee_name}: {r.reason}
                            </li>
                        ))}
                    </ul>
                </Notice>
            )}
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(e) => e.id}
                noun="appraisals"
                title="Results"
                searchPlaceholder="Search employees"
                filters={
                    <>
                        <FilterSelect label="Cycle" allLabel="All cycles" value={cycle} onChange={(v) => table.setFilter('cycle', v)} options={cycles.data.map((c) => ({ value: String(c.id), label: c.name }))} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={[...new Set(all.map((e) => evaluationStatus(e.status)))].map((s) => ({ value: s, label: s }))} />
                        <FilterSelect label="Department" allLabel="All departments" value={table.filters.department} onChange={(v) => table.setFilter('department', v)} options={[...new Set(all.map((e) => dept(e.employee)))].sort().map((d) => ({ value: d, label: d }))} />
                    </>
                }
                emptyIcon={<IconMenuCharts />}
                emptyTitle="No appraisals yet"
                emptyDescription="Results appear once a cycle is open and people start answering."
            />
            {departments.length > 1 && (
                <SectionCard title="Average score by department" description="For the appraisals listed above.">
                    <ul className="space-y-4">
                        {departments.map((d) => (
                            <li key={d.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[200px_minmax(0,1fr)_150px]">
                                <span className="truncate text-sm font-semibold text-slate-900">{d.name}</span>
                                <span className="max-sm:order-3 max-sm:col-span-2">
                                    <ProgressBar value={(d.avg / 5) * 100} label={`${d.name}: average score`} />
                                </span>
                                <span className="text-right text-sm text-slate-600">
                                    <b className="font-bold tabular-nums text-slate-900">{d.avg.toFixed(2)}</b> from {count(d.n)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </SectionCard>
            )}
        </AdminPage>
    );
};

export default AppraisalResults;
