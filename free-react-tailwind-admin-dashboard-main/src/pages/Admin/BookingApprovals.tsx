import { ReactNode, useState } from 'react';
import { AdminPage, apiRequest, Column, confirmAction, confirmDanger, Decide, Identity, notifyError, notifySuccess, ServerTable, usePage, useServerTable } from '../../components/Master';

export interface PendingBooking {
    id: number;
    employee_details: { name: string; employee_id: string };
}

interface Props<T extends PendingBooking> {
    pageTitle: string;
    description: string;
    endpoint: string;
    /** What is being booked, e.g. "seat" */
    what: string;
    summary: (row: T) => string;
    columns: Column<T>[];
    searchPlaceholder: string;
    icon: ReactNode;
    emptyDescription: string;
}

/** Waiting seat or room bookings, with approve and reject. */
export function BookingApprovals<T extends PendingBooking>({ pageTitle, description, endpoint, what, summary, columns, searchPlaceholder, icon, emptyDescription }: Props<T>) {
    usePage(pageTitle);
    const table = useServerTable<T>({ endpoint, params: { status: 'pending' } });
    const [busy, setBusy] = useState<number | null>(null);

    const decide = async (row: T, action: 'approve' | 'reject') => {
        const { name } = row.employee_details;
        const ok = action === 'approve' ? await confirmAction(`Approve this ${what} for ${name}?`, summary(row), 'Approve booking') : await confirmDanger(`Reject ${name}’s ${what} booking?`, summary(row), 'Reject booking');
        if (!ok) return;
        setBusy(row.id);
        try {
            await apiRequest(`${endpoint}${row.id}/${action}/`, { method: 'POST' });
            notifySuccess(action === 'approve' ? 'Booking approved' : 'Booking rejected');
        } catch (e: any) {
            notifyError(e.message, 'Your decision was not saved');
        } finally {
            setBusy(null);
            table.reload();
        }
    };

    return (
        <AdminPage description={description}>
            <ServerTable
                table={table}
                columns={[
                    { key: 'employee', header: 'Employee', sortKey: 'employee', render: (r) => <Identity name={r.employee_details.name} secondary={r.employee_details.employee_id} /> },
                    ...columns,
                    { key: 'decision', header: 'Decision', align: 'right', render: (r) => <Decide busy={busy === r.id} onApprove={() => decide(r, 'approve')} onReject={() => decide(r, 'reject')} /> },
                ]}
                rowKey={(r) => r.id}
                noun="requests"
                title="Waiting for approval"
                searchPlaceholder={searchPlaceholder}
                emptyIcon={icon}
                emptyTitle={`No ${what} requests are waiting`}
                emptyDescription={emptyDescription}
            />
        </AdminPage>
    );
}

/** Two-line table cell */
export const TwoLines = ({ main, sub }: { main: ReactNode; sub?: ReactNode }) => (
    <>
        <span className="block font-semibold text-slate-900">{main}</span>
        {sub && <span className="block text-xs text-slate-500">{sub}</span>}
    </>
);
