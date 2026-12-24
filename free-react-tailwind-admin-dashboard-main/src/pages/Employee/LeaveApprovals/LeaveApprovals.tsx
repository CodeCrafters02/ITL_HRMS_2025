import { useState } from 'react';
import IconCalendar from '../../../components/Icon/IconCalendar';
import { AdminPage, apiRequest, askReason, Column, confirmAction, Decide, Identity, notifyError, notifySuccess, Segmented, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { count, dateSpan, daysBetween, StatusCell } from '../../../components/MyWork';

type Leave = { id: number; employee_name: string; leave_type_name: string; leave_duration?: string | null; from_date: string; to_date: string; reason: string; rejection_reason: string; status: string };

const LeaveApprovals = () => {
    usePage('Team leave');
    const table = useServerTable<Leave>({ endpoint: '/employee/emp-leaves/', filters: { status: 'Pending' } });
    const [busy, setBusy] = useState<number | null>(null);
    const counts = table.meta.counts || {};

    const decide = async (r: Leave, action: 'approve' | 'reject') => {
        const what = `${r.leave_type_name}, ${dateSpan(r.from_date, r.to_date)}.`;
        let body = {};
        if (action === 'reject') {
            const rejection_reason = await askReason(`Reject ${r.employee_name}’s leave?`, `${what} They will see your reason.`, 'Reject leave');
            if (rejection_reason === null) return;
            body = { rejection_reason };
        } else if (!(await confirmAction(`Approve ${r.employee_name}’s leave?`, `${what} You cannot change this afterwards.`, 'Approve leave'))) return;
        setBusy(r.id);
        try {
            await apiRequest(`/employee/emp-leaves/${r.id}/${action}/`, { method: 'POST', body });
            notifySuccess(action === 'approve' ? 'Leave approved' : 'Leave rejected');
        } catch (e: any) {
            notifyError(e.message, 'Your decision was not saved');
        } finally {
            setBusy(null);
            table.reload();
        }
    };
    const columns: Column<Leave>[] = [
        { key: 'who', header: 'Employee', render: (r) => <Identity name={r.employee_name} secondary={r.leave_type_name} /> },
        {
            key: 'dates',
            header: 'Dates',
            render: (r) => (
                <>
                    <span className="block font-semibold text-slate-900">{dateSpan(r.from_date, r.to_date)}</span>
                    <span className="block text-[13px] text-slate-500">{/half/i.test(r.leave_duration || '') ? 'Half day' : count(daysBetween(r.from_date, r.to_date), 'day')}</span>
                </>
            ),
        },
        { key: 'reason', header: 'Reason', render: (r) => <span className="line-clamp-3 max-w-sm break-words">{r.reason || 'Not given'}</span> },
        { key: 'decision', header: 'Decision', align: 'right', render: (r) => (r.status === 'Pending' ? <Decide busy={busy === r.id} onApprove={() => decide(r, 'approve')} onReject={() => decide(r, 'reject')} /> : <StatusCell status={r.status} reason={r.rejection_reason} />) },
    ];
    return (
        <AdminPage description="Leave asked for by people who report to you.">
            <Segmented
                label="Status"
                value={table.filters.status}
                onChange={(v) => table.setFilter('status', v)}
                options={[
                    { value: 'Pending', label: 'Waiting', count: counts.Pending },
                    { value: 'Approved', label: 'Approved', count: counts.Approved },
                    { value: 'Rejected', label: 'Rejected', count: counts.Rejected },
                    { value: '', label: 'All' },
                ]}
            />
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="requests" title="Requests" searchPlaceholder="Employee, leave type or reason" emptyIcon={<IconCalendar />} emptyTitle="No leave requests" emptyDescription="New requests from your team appear here." />
        </AdminPage>
    );
};

export default LeaveApprovals;
