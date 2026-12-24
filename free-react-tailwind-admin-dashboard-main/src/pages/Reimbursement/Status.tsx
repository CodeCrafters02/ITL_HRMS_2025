import { Link } from 'react-router-dom';
import IconCashBanknotes from '../../components/Icon/IconCashBanknotes';
import { AdminPage, Button, Column, FilterSelect, formatDate, masterButton, ServerTable, usePage, useServerTable } from '../../components/Master';
import { FileLink, money, StatusCell, statusOptions, withdraw } from '../../components/MyWork';
import { useFetch } from '../../components/Performance';

type Claim = { id: number; category_name: string; amount: string; description: string; bill_attachment: string | null; status: string; rejection_reason: string | null; created_at: string };

const Status = () => {
    usePage('My claims');
    const table = useServerTable<Claim>({ endpoint: '/app/reimbursement-requests/', params: { mine: true }, filters: { status: '' } });
    const sums = useFetch<{ overall: Record<'total_amount' | 'approved_amount' | 'pending_amount', number | null> } | null>('/app/reimbursement-requests/stats/', null);
    const sum = (k: 'total_amount' | 'approved_amount' | 'pending_amount') => money(sums.data?.overall[k]);
    const add = (
        <Link to="/employee/reimbursement/request" className={masterButton('primary')}>
            Claim an expense
        </Link>
    );
    const columns: Column<Claim>[] = [
        { key: 'kind', header: 'Expense', render: (r) => <span className="font-semibold text-slate-900">{r.category_name}</span> },
        { key: 'amount', header: 'Amount', render: (r) => <span className="font-bold text-slate-900">{money(r.amount)}</span> },
        { key: 'text', header: 'Details', hideBelow: 'lg', render: (r) => <span className="line-clamp-2 max-w-sm break-words">{r.description}</span> },
        { key: 'date', header: 'Sent', render: (r) => formatDate(r.created_at) },
        { key: 'bill', header: 'Bill', render: (r) => <FileLink href={r.bill_attachment}>Open bill</FileLink> },
        { key: 'status', header: 'Status', render: (r) => <StatusCell status={r.status} reason={r.rejection_reason} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) =>
                r.status === 'pending' && (
                    <Button
                        size="sm"
                        variant="outline-danger"
                        onClick={async () => {
                            if (!(await withdraw(`/app/reimbursement-requests/${r.id}/`, `Withdraw your ${money(r.amount)} claim?`, 'It is removed, and you can send it again later.', 'Withdraw claim', 'Claim withdrawn'))) return;
                            table.reload();
                            sums.reload();
                        }}
                    >
                        Withdraw
                    </Button>
                ),
        },
    ];
    return (
        <AdminPage
            description="Expenses you asked the company to pay back, and where each one stands."
            actions={add}
            stats={[
                { label: 'Claimed in total', value: sum('total_amount'), tone: 'primary' },
                { label: 'Approved', value: sum('approved_amount'), tone: 'success' },
                { label: 'Waiting', value: sum('pending_amount'), tone: 'warning' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="claims"
                title="Claims"
                searchPlaceholder="Expense or details"
                filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={statusOptions('pending', 'approved', 'rejected')} />}
                emptyIcon={<IconCashBanknotes />}
                emptyTitle="No claims yet"
                emptyDescription="Send the bill for something you paid for work, and follow it here."
                emptyAction={add}
            />
        </AdminPage>
    );
};

export default Status;
