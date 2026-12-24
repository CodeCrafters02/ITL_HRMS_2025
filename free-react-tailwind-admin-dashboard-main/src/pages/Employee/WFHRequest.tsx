import { useState } from 'react';
import IconHome from '../../components/Icon/IconHome';
import { AdminPage, apiRequest, askReason, Badge, Button, Column, confirmAction, Decide, FilterSelect, FormField, FormGrid, FormModal, Identity, notifyError, notifySuccess, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';
import { dateSpan, isManager, isoDay, StatusCell, statusOptions, withdraw } from '../../components/MyWork';
import { useFetch } from '../../components/Performance';

type Place = 'home' | 'office';
type Row = { id: number; employee_name: string; request_type: 'wfh' | 'wfo'; reason: string; from_date: string | null; to_date: string | null; status: string; rejection_reason: string | null };
const target = (r: Row): Place => (r.request_type === 'wfo' ? 'office' : 'home');
const from = (p: Place) => (p === 'home' ? 'home' : 'the office');
const BLANK = { reason: '', from_date: '', to_date: '' };
const reasonCell = (r: Row) => <span className="line-clamp-2 max-w-sm break-words">{r.reason}</span>;
const placeCell = (r: Row) => <Badge tone={target(r) === 'home' ? 'violet' : 'primary'}>{target(r) === 'home' ? 'Home' : 'Office'}</Badge>;

const WFHRequest = () => {
    usePage('Work from home');
    const [view, setView] = useState<'mine' | 'team'>('mine');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(BLANK);
    const [saving, setSaving] = useState(false);
    const me = useFetch<{ work_location?: Place } | null>('/app/employee/me/', null);
    const table = useServerTable<Row>({ endpoint: '/app/wfh-requests/', params: { mine: true }, filters: { status: '' } });
    const now = me.data?.work_location || 'office';
    const next: Place = now === 'home' ? 'office' : 'home';
    const set = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const send = async () => {
        setSaving(true);
        try {
            await apiRequest('/app/wfh-requests/', { method: 'POST', body: { request_type: next === 'home' ? 'wfh' : 'wfo', reason: form.reason.trim(), from_date: form.from_date || null, to_date: form.to_date || null } });
            notifySuccess('Request sent to your manager');
            setOpen(false);
            setForm(BLANK);
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'Your request was not sent');
        } finally {
            setSaving(false);
        }
    };
    const columns: Column<Row>[] = [
        { key: 'place', header: 'Work from', render: placeCell },
        { key: 'dates', header: 'Dates', render: (r) => dateSpan(r.from_date, r.to_date) },
        { key: 'reason', header: 'Reason', hideBelow: 'md', render: reasonCell },
        { key: 'status', header: 'Status', render: (r) => <StatusCell status={r.status} reason={r.rejection_reason} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) =>
                r.status === 'pending' && (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await withdraw(`/app/wfh-requests/${r.id}/`, 'Withdraw this request?', 'Your manager will no longer see it.')) && table.reload()}>
                        Withdraw
                    </Button>
                ),
        },
    ];
    const ask = (
        <Button disabled={me.loading} onClick={() => setOpen(true)}>
            Ask to work from {from(next)}
        </Button>
    );
    return (
        <AdminPage description={me.data ? `You work from ${from(now)} now. Your manager decides on every change.` : 'Your manager decides on every change of place.'} actions={ask}>
            {isManager() && (
                <Segmented
                    label="Show"
                    value={view}
                    onChange={setView}
                    options={[
                        { value: 'mine', label: 'My requests' },
                        { value: 'team', label: 'My team' },
                    ]}
                />
            )}
            {view === 'team' ? (
                <Team />
            ) : (
                <ServerTable
                    table={table}
                    columns={columns}
                    rowKey={(r) => r.id}
                    noun="requests"
                    title="My requests"
                    searchPlaceholder="Reason"
                    filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={statusOptions('pending', 'approved', 'rejected')} />}
                    emptyIcon={<IconHome />}
                    emptyTitle="No requests yet"
                    emptyDescription="Ask here when you need to work from another place for a while."
                    emptyAction={ask}
                />
            )}
            <FormModal
                open={open}
                onClose={() => setOpen(false)}
                title={`Work from ${from(next)}`}
                description="With a last day, you move back by yourself the day after. Without dates, the change starts on approval and stays."
                saving={saving}
                submitLabel="Send request"
                onSubmit={send}
            >
                <FormGrid>
                    <FormField label="First day" htmlFor="wfh-from" hint="Optional">
                        <input id="wfh-from" type="date" className="form-input" min={isoDay()} value={form.from_date} onChange={set('from_date')} />
                    </FormField>
                    <FormField label="Last day" htmlFor="wfh-to" hint="Optional">
                        <input id="wfh-to" type="date" className="form-input" min={form.from_date || isoDay()} value={form.to_date} onChange={set('to_date')} />
                    </FormField>
                    <FormField label="Reason" htmlFor="wfh-reason" required wide>
                        <textarea id="wfh-reason" className="form-textarea" rows={4} required maxLength={1000} value={form.reason} onChange={set('reason')} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

const Team = () => {
    const table = useServerTable<Row>({ endpoint: '/app/wfh-requests/', filters: { status: 'pending' } });
    const [busy, setBusy] = useState<number | null>(null);
    const decide = async (r: Row, action: 'approve' | 'reject') => {
        let body = {};
        if (action === 'reject') {
            const rejection_reason = await askReason(`Reject ${r.employee_name}’s request?`, 'They will see your reason.', 'Reject request');
            if (rejection_reason === null) return;
            body = { rejection_reason };
        } else if (!(await confirmAction(`Let ${r.employee_name} work from ${from(target(r))}?`, dateSpan(r.from_date, r.to_date), 'Approve request'))) return;
        setBusy(r.id);
        try {
            await apiRequest(`/app/wfh-requests/${r.id}/${action}/`, { method: 'POST', body });
            notifySuccess(action === 'approve' ? 'Request approved' : 'Request rejected');
        } catch (e: any) {
            notifyError(e.message, 'Your decision was not saved');
        } finally {
            setBusy(null);
            table.reload();
        }
    };
    const columns: Column<Row>[] = [
        { key: 'who', header: 'Employee', sortKey: 'employee_name', render: (r) => <Identity name={r.employee_name} /> },
        { key: 'place', header: 'Work from', render: placeCell },
        { key: 'dates', header: 'Dates', render: (r) => dateSpan(r.from_date, r.to_date) },
        { key: 'reason', header: 'Reason', render: reasonCell },
        {
            key: 'decision',
            header: 'Decision',
            align: 'right',
            render: (r) => (r.status === 'pending' ? <Decide busy={busy === r.id} onApprove={() => decide(r, 'approve')} onReject={() => decide(r, 'reject')} /> : <StatusCell status={r.status} reason={r.rejection_reason} />),
        },
    ];
    return (
        <ServerTable
            table={table}
            columns={columns}
            rowKey={(r) => r.id}
            noun="requests"
            title="Requests from my team"
            searchPlaceholder="Name or reason"
            filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={statusOptions('pending', 'approved', 'rejected')} />}
            emptyIcon={<IconHome />}
            emptyTitle="No requests are waiting"
            emptyDescription="When someone who reports to you asks to change their place of work, you decide here."
        />
    );
};

export default WFHRequest;
