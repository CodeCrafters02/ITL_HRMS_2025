import { useState } from 'react';
import IconClipboardText from '../../components/Icon/IconClipboardText';
import { AdminPage, apiRequest, askReason, Badge, Column, confirmAction, DateRangeFilter, Decide, formatDate, Identity, notifyError, notifySuccess, ServerTable, usePage, useServerTable } from '../../components/Master';

type Leave = { id: number; employee_name: string; manager_name: string; leave_type: string; leave_duration?: string | null; from_date: string; to_date: string; reason: string };

export const leavePeriod = (r: { from_date: string; to_date: string }) => (r.from_date === r.to_date ? formatDate(r.from_date) : `${formatDate(r.from_date)} to ${formatDate(r.to_date)}`);
const length = (r: Leave) => {
    if (/half/i.test(r.leave_duration || '')) return 'Half day';
    const days = Math.round((Date.parse(r.to_date) - Date.parse(r.from_date)) / 86_400_000) + 1;
    return `${days} ${days === 1 ? 'day' : 'days'}`;
};

const LeaveApproval = () => {
    usePage('Leave approval');
    const table = useServerTable<Leave>({ endpoint: '/app/pending-leaves/', filters: { from_date: '', to_date: '' } });
    const [busy, setBusy] = useState<number | null>(null);

    const decide = async (r: Leave, action: 'approve' | 'reject') => {
        let reason = '';
        if (action === 'reject') {
            const text = await askReason(`Reject ${r.employee_name}’s leave?`, `${r.leave_type}, ${leavePeriod(r)}. They will see your reason.`, 'Reject leave');
            if (text === null) return;
            reason = text;
        } else if (!(await confirmAction(`Approve ${r.employee_name}’s leave?`, `${r.leave_type}, ${leavePeriod(r)}. This cannot be changed afterwards.`, 'Approve leave'))) return;
        setBusy(r.id);
        try {
            await apiRequest(`/app/pending-leaves/${r.id}/${action}/`, { method: 'POST', body: { reason } });
            notifySuccess(action === 'approve' ? 'Leave approved' : 'Leave rejected');
        } catch (e: any) {
            notifyError(e.message, 'Your decision was not saved');
        } finally {
            setBusy(null);
            table.reload();
        }
    };

    const columns: Column<Leave>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (r) => <Identity name={r.employee_name} secondary={r.manager_name ? `Reports to ${r.manager_name}` : undefined} /> },
        { key: 'type', header: 'Leave', sortKey: 'leave_type', render: (r) => <Badge tone="primary">{r.leave_type}</Badge> },
        {
            key: 'period',
            header: 'Dates',
            sortKey: 'from_date',
            render: (r) => (
                <>
                    <span className="block font-semibold text-slate-900">{leavePeriod(r)}</span>
                    <span className="block text-xs text-slate-500">{length(r)}</span>
                </>
            ),
        },
        { key: 'reason', header: 'Reason', render: (r) => <span className="line-clamp-2 max-w-xs" title={r.reason}>{r.reason || 'Not given'}</span> },
        { key: 'decision', header: 'Decision', align: 'right', render: (r) => <Decide busy={busy === r.id} onApprove={() => decide(r, 'approve')} onReject={() => decide(r, 'reject')} /> },
    ];

    return (
        <AdminPage description="Leave requests waiting for a decision. Decided requests move to leave history.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="requests"
                title="Waiting for approval"
                searchPlaceholder="Employee or leave type"
                filters={<DateRangeFilter from={table.filters.from_date} to={table.filters.to_date} onChange={table.setFilter} />}
                emptyIcon={<IconClipboardText />}
                emptyTitle="No leave requests are waiting"
                emptyDescription="New requests will appear here as soon as employees send them."
            />
        </AdminPage>
    );
};

export default LeaveApproval;
