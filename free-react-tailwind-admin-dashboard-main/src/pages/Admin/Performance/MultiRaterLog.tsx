import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, Column, FilterSelect, formatDate, Identity, SectionCard, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { Cycle, localList, ProgressBar, useFetch } from '../../../components/Performance';
import { Mapping, ReviewBadge } from './MultiRaterSelection';

const MultiRaterLog = () => {
    usePage('Peer review progress');
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const table = useServerTable<Mapping>({
        endpoint: '',
        filters: { status: '', cycle: '' },
        load: localList<Mapping>('/employee/multirater/', (m) => `${m.employee_name} ${m.reviewer_name} ${m.employee_department}`, { match: (m, q) => (!q.status || (m.status === 'completed') === (q.status === 'completed')) && (!q.cycle || String(m.cycle) === q.cycle) }),
    });
    const all = ((table.meta.all || []) as Mapping[]).filter((m) => !table.filters.cycle || String(m.cycle) === table.filters.cycle);
    const done = all.filter((m) => m.status === 'completed').length;
    const ready = !!table.meta.all;
    const load = Object.values(
        all.reduce<Record<number, { name: string; total: number; done: number }>>((acc, m) => {
            const r = (acc[m.reviewer] ||= { name: m.reviewer_name, total: 0, done: 0 });
            r.total++;
            if (m.status === 'completed') r.done++;
            return acc;
        }, {})
    )
        .sort((a, b) => b.total - a.total)
        .slice(0, 6);
    const pick = (status: string) => table.setFilter('status', table.filters.status === status ? '' : status);
    const columns: Column<Mapping>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (m) => <Identity name={m.employee_name} secondary={m.employee_designation || m.employee_department} /> },
        { key: 'reviewer', header: 'Reviewed by', sortKey: 'reviewer_name', render: (m) => <span className="font-semibold text-slate-900">{m.reviewer_name}</span> },
        { key: 'cycle', header: 'Cycle', sortKey: 'cycle_name', render: (m) => m.cycle_name },
        { key: 'date', header: 'Chosen on', sortKey: 'created_at', hideBelow: 'lg', render: (m) => formatDate(m.created_at) },
        { key: 'status', header: 'Status', sortKey: 'status', render: (m) => <ReviewBadge status={m.status} /> },
    ];
    return (
        <AdminPage
            description="Who reviews whom, and which peer reviews are still to come."
            stats={[
                { label: 'Reviews asked for', value: ready ? all.length : undefined },
                { label: 'Sent', value: ready ? done : undefined, onClick: () => pick('completed'), active: table.filters.status === 'completed' },
                { label: 'Waiting', value: ready ? all.length - done : undefined, onClick: () => pick('waiting'), active: table.filters.status === 'waiting' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(m) => m.id}
                noun="reviews"
                title="Peer reviews"
                searchPlaceholder="Search name or department"
                filters={<FilterSelect label="Cycle" allLabel="All cycles" value={table.filters.cycle} onChange={(v) => table.setFilter('cycle', v)} options={cycles.data.map((c) => ({ value: String(c.id), label: c.name }))} />}
                emptyIcon={<IconUsersGroup />}
                emptyTitle="No peer reviews yet"
                emptyDescription="Choose reviewers in Peer reviewers and their progress appears here."
            />
            {load.length > 0 && (
                <SectionCard title="Busiest reviewers" description="Spread reviews so nobody has too many.">
                    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
                        {load.map((r) => (
                            <li key={r.name}>
                                <div className="mb-1.5 flex justify-between gap-4 text-sm">
                                    <span className="truncate font-semibold text-slate-900">{r.name}</span>
                                    <span className="shrink-0 text-slate-600">
                                        {r.done} of {r.total} sent
                                    </span>
                                </div>
                                <ProgressBar value={(r.done / r.total) * 100} label={`${r.name}: reviews sent`} />
                            </li>
                        ))}
                    </ul>
                </SectionCard>
            )}
        </AdminPage>
    );
};

export default MultiRaterLog;
