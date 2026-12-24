import { useEffect, useState } from 'react';
import IconCashBanknotes from '../../components/Icon/IconCashBanknotes';
import { AdminPage, apiRequest, Badge, Column, DateRangeFilter, fetchOptions, FilterSelect, formatDate, Identity, SectionCard, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';
import { fetchReimbursementStats, ReimbursementRequest } from './api';

const STATUS: Record<string, [string, Tone]> = { pending: ['Waiting', 'warning'], approved: ['Approved', 'success'], rejected: ['Rejected', 'danger'] };
const money = (n?: number | string | null) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const History = () => {
    usePage('Reimbursements');
    const [stats, setStats] = useState<any>(null);
    const [people, setPeople] = useState<any[]>([]);
    const table = useServerTable<ReimbursementRequest>({
        endpoint: 'claims',
        filters: { status: '', employee: '', start_date: '', end_date: '' },
        load: async (params, signal) => {
            const [claims, totals] = await Promise.all([apiRequest('/app/reimbursement-requests/', { params, signal }), fetchReimbursementStats(params).catch(() => null)]);
            if (!signal.aborted) setStats(totals);
            return claims;
        },
    });
    useEffect(() => {
        fetchOptions('/app/employee/').then(setPeople);
    }, []);

    const columns: Column<ReimbursementRequest>[] = [
        { key: 'employee', header: 'Employee', render: (r) => <Identity name={r.employee_name} secondary={r.category_name} /> },
        { key: 'text', header: 'For', hideBelow: 'lg', render: (r) => <span className="line-clamp-2 max-w-xs">{r.description || 'No description'}</span> },
        { key: 'amount', header: 'Amount', render: (r) => <span className="font-bold text-slate-900">{money(r.amount)}</span> },
        { key: 'date', header: 'Claimed on', render: (r) => <span className="whitespace-nowrap">{formatDate(r.created_at)}</span> },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <span>
                    <Badge tone={STATUS[r.status]?.[1]}>{STATUS[r.status]?.[0] || r.status}</Badge>
                    {r.rejection_reason && <span className="mt-1 block max-w-[14rem] text-[13px] text-slate-600">{r.rejection_reason}</span>}
                </span>
            ),
        },
        {
            key: 'bill',
            header: 'Bill',
            align: 'right',
            render: (r) =>
                r.bill_attachment ? (
                    <a href={r.bill_attachment} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
                        Open bill
                    </a>
                ) : (
                    'None'
                ),
        },
    ];
    const byPerson: any[] = stats?.employee_wise || [];

    return (
        <AdminPage
            description="Every claim your employees have made. Claims are approved in the Payroll system."
            stats={[
                { label: 'Claimed', value: money(stats?.overall?.total_amount), tone: 'primary' },
                { label: 'Approved', value: money(stats?.overall?.approved_amount), tone: 'success' },
                { label: 'Waiting', value: money(stats?.overall?.pending_amount), tone: 'warning' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="claims"
                title="Claims"
                searchPlaceholder="Employee, category or description"
                filters={
                    <>
                        <FilterSelect label="Employee" allLabel="All employees" value={table.filters.employee} onChange={(v) => table.setFilter('employee', v)} options={people.map((p) => ({ value: String(p.id), label: p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ') }))} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))} />
                        <DateRangeFilter from={table.filters.start_date} to={table.filters.end_date} onChange={(k, v) => table.setFilter(k === 'from_date' ? 'start_date' : 'end_date', v)} />
                    </>
                }
                emptyIcon={<IconCashBanknotes />}
                emptyTitle="No claims yet"
                emptyDescription="Claims appear here as soon as employees send them."
            />
            {byPerson.length > 0 && (
                <SectionCard title="By employee" description="How much of what each person claimed has been approved.">
                    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
                        {byPerson.map((p) => (
                            <li key={p.employee_id}>
                                <div className="flex items-baseline justify-between gap-3">
                                    <span className="truncate font-bold text-slate-900">{[p.employee__first_name, p.employee__last_name].filter(Boolean).join(' ')}</span>
                                    <span className="font-bold text-slate-900">{money(p.total)}</span>
                                </div>
                                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                                    <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, (Number(p.approved || 0) / Number(p.total || 1)) * 100)}%` }} />
                                </div>
                                <p className="mt-1.5 text-[13px] text-slate-600">
                                    {money(p.approved)} approved in {p.count} {p.count === 1 ? 'claim' : 'claims'}
                                </p>
                            </li>
                        ))}
                    </ul>
                </SectionCard>
            )}
        </AdminPage>
    );
};

export default History;
