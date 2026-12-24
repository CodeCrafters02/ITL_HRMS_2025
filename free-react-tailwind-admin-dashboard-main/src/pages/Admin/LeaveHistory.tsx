import IconClock from '../../components/Icon/IconClock';
import { AdminPage, Badge, Column, DateRangeFilter, FilterSelect, Identity, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';
import { leavePeriod } from './LeaveApproval';

type Leave = { id: number; employee_name: string; manager_name: string; leave_type: string; from_date: string; to_date: string; reason: string; status: string };
const TONE: Record<string, Tone> = { approved: 'success', rejected: 'danger', pending: 'warning' };

const LeaveHistory = () => {
    usePage('Leave history');
    const table = useServerTable<Leave>({ endpoint: '/app/leave-history/', filters: { status: 'history', from_date: '', to_date: '' } });
    const { status } = table.filters;
    const pick = (value: string) => () => table.setFilter('status', status === value ? 'history' : value);

    const columns: Column<Leave>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (r) => <Identity name={r.employee_name} secondary={r.manager_name ? `Reports to ${r.manager_name}` : undefined} /> },
        { key: 'type', header: 'Leave', sortKey: 'leave_type', render: (r) => r.leave_type },
        { key: 'dates', header: 'Dates', sortKey: 'from_date', render: (r) => <span className="font-semibold text-slate-900">{leavePeriod(r)}</span> },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'status',
            render: (r) => (
                <Badge tone={TONE[r.status?.toLowerCase()]} dot>
                    {r.status.charAt(0).toUpperCase() + r.status.slice(1).toLowerCase()}
                </Badge>
            ),
        },
        { key: 'reason', header: 'Reason', render: (r) => <span className="line-clamp-2 max-w-xs" title={r.reason}>{r.reason || 'Not given'}</span> },
    ];

    return (
        <AdminPage
            description="Every leave request that has been decided."
            stats={[
                { label: 'Approved', value: table.meta.approved_count ?? 0, tone: 'success', onClick: pick('Approved'), active: status === 'Approved' },
                { label: 'Rejected', value: table.meta.rejected_count ?? 0, tone: 'danger', onClick: pick('Rejected'), active: status === 'Rejected' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="requests"
                title="Leave history"
                searchPlaceholder="Employee or leave type"
                filters={
                    <>
                        <FilterSelect
                            label="Status"
                            allLabel="Approved and rejected"
                            value={status === 'history' ? '' : status}
                            onChange={(v) => table.setFilter('status', v || 'history')}
                            options={[
                                { value: 'Approved', label: 'Approved' },
                                { value: 'Rejected', label: 'Rejected' },
                                { value: 'all', label: 'Including waiting' },
                            ]}
                        />
                        <DateRangeFilter from={table.filters.from_date} to={table.filters.to_date} onChange={table.setFilter} />
                    </>
                }
                emptyIcon={<IconClock />}
                emptyTitle="No leave has been decided yet"
                emptyDescription="Approved and rejected requests are kept here."
            />
        </AdminPage>
    );
};

export default LeaveHistory;
