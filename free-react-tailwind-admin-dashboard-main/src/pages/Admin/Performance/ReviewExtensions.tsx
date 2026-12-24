import { useState } from 'react';
import IconClock from '../../../components/Icon/IconClock';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, apiRequest, Badge, Button, Column, confirmAction, Decide, FilterSelect, FormField, FormGrid, FormModal, Identity, notifyError, notifySuccess, Segmented, ServerTable, Tone, usePage, useServerTable } from '../../../components/Master';
import { Cycle, formatDateTime, fromInput, isFinished, localList, PersonSelect, useFetch, usePeople } from '../../../components/Performance';

export interface Extension {
    id: number;
    cycle: number;
    cycle_name: string;
    employee: number;
    employee_name: string;
    employee_designation: string;
    requester_name: string | null;
    original_deadline: string;
    extended_deadline: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
}
export const EXTENSION_TONE: Record<string, Tone> = { pending: 'warning', approved: 'success', rejected: 'danger' };
export const ExtensionBadge = ({ status }: { status: string }) => <Badge tone={EXTENSION_TONE[status]}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
/** The deadlines of a cycle that can be extended */
export const deadlinesOf = (c?: Cycle) => (c ? [['Self appraisal', c.self_appraisal_deadline], ['Peer reviews', c.peer_deadline], ['Manager reviews', c.manager_eval_deadline]].filter((d): d is [string, string] => !!d[1]) : []);
const URL = '/employee/appraisal-extensions/';
type View = 'pending' | 'approved' | 'rejected' | 'all';

const ReviewExtensions = () => {
    usePage('Extension requests');
    const people = usePeople();
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const [view, setView] = useState<View>('pending');
    const [busy, setBusy] = useState(0);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState<{ cycle: string; employee: number | null; original: string; until: string; reason: string }>({ cycle: '', employee: null, original: '', until: '', reason: '' });
    const table = useServerTable<Extension>({ endpoint: '', filters: { status: 'pending', cycle: '' }, load: localList<Extension>(URL, (e) => `${e.employee_name} ${e.reason} ${e.cycle_name}`, { match: (e, q) => (!q.status || q.status === 'all' || e.status === q.status) && (!q.cycle || String(e.cycle) === q.cycle) }) });
    const cycle = cycles.data.find((c) => String(c.id) === form.cycle);

    const decide = async (e: Extension, action: 'approve' | 'reject') => {
        if (action === 'reject' && !(await confirmAction(`Reject ${e.employee_name}’s request?`, 'The current deadline stays in force.', 'Reject request'))) return;
        setBusy(e.id);
        try {
            await apiRequest(`${URL}${e.id}/${action}/`, { method: 'PATCH', body: {} });
            notifySuccess(action === 'approve' ? 'Extension approved' : 'Request rejected');
        } catch (err: any) {
            notifyError(err?.message, 'The request was not decided');
        } finally {
            setBusy(0);
            table.reload();
        }
    };
    const grant = async () => {
        if (!form.employee) return notifyError('Choose an employee from the list.', 'No employee chosen');
        setSaving(true);
        try {
            await apiRequest(URL, { method: 'POST', body: { cycle: Number(form.cycle), employee: form.employee, original_deadline: form.original, extended_deadline: fromInput(form.until), reason: form.reason.trim() } });
            notifySuccess('Extension given');
            setOpen(false);
            table.reload();
        } catch (err: any) {
            notifyError(err?.message, 'The extension was not saved');
        } finally {
            setSaving(false);
        }
    };
    const show = (v: View) => {
        setView(v);
        table.setFilter('status', v);
    };
    const columns: Column<Extension>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (e) => <Identity name={e.employee_name} secondary={e.employee_designation} /> },
        { key: 'cycle', header: 'Cycle', sortKey: 'cycle_name', render: (e) => e.cycle_name },
        { key: 'from', header: 'Deadline', sortKey: 'original_deadline', render: (e) => formatDateTime(e.original_deadline) },
        { key: 'to', header: 'New deadline', sortKey: 'extended_deadline', render: (e) => <b className="font-semibold text-slate-900">{formatDateTime(e.extended_deadline)}</b> },
        { key: 'reason', header: 'Reason', render: (e) => <span className="line-clamp-3 max-w-xs text-pretty">{e.reason || 'None given'}</span> },
        { key: 'actions', header: 'Decision', align: 'right', render: (e) => (e.status === 'pending' ? <Decide busy={busy === e.id} onApprove={() => decide(e, 'approve')} onReject={() => decide(e, 'reject')} /> : <ExtensionBadge status={e.status} />) },
    ];
    const add = (
        <Button
            onClick={() => {
                const c = cycles.data.find((x) => x.status === 'active');
                setForm({ cycle: c ? String(c.id) : '', employee: null, original: '', until: '', reason: '' });
                setOpen(true);
            }}
        >
            <IconPlus /> Give an extension
        </Button>
    );
    return (
        <AdminPage description="Employees who need more time for an appraisal ask here. An approved extension applies to that person only." actions={add}>
            <Segmented<View>
                label="Requests"
                value={view}
                onChange={show}
                options={[
                    { value: 'pending', label: 'Waiting' },
                    { value: 'approved', label: 'Approved' },
                    { value: 'rejected', label: 'Rejected' },
                    { value: 'all', label: 'All' },
                ]}
            />
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(e) => e.id}
                noun="requests"
                title="Requests"
                searchPlaceholder="Search name or reason"
                filters={<FilterSelect label="Cycle" allLabel="All cycles" value={table.filters.cycle} onChange={(v) => table.setFilter('cycle', v)} options={cycles.data.map((c) => ({ value: String(c.id), label: c.name }))} />}
                emptyIcon={<IconClock />}
                emptyTitle="No requests are waiting"
                emptyDescription="New requests appear here. You can also give someone more time yourself."
            />
            <FormModal open={open} onClose={() => setOpen(false)} size="lg" title="Give an extension" description="It is approved straight away." saving={saving} submitLabel="Give extension" onSubmit={grant}>
                <FormGrid>
                    <FormField label="Cycle" htmlFor="ext_cycle" required>
                        <select id="ext_cycle" required className="form-select" value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value, original: '' })}>
                            <option value="">Choose a cycle</option>
                            {cycles.data
                                .filter((c) => !isFinished(c))
                                .map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                        </select>
                    </FormField>
                    <FormField label="Employee" htmlFor="ext_employee" required hint="The person who still has to answer.">
                        <PersonSelect id="ext_employee" required people={people.data} value={form.employee} onChange={(employee) => setForm({ ...form, employee })} />
                    </FormField>
                    <FormField label="Which deadline" htmlFor="ext_original" required>
                        <select id="ext_original" required disabled={!cycle} className="form-select" value={form.original} onChange={(e) => setForm({ ...form, original: e.target.value })}>
                            <option value="">{cycle ? 'Choose a deadline' : 'Choose a cycle first'}</option>
                            {deadlinesOf(cycle).map(([label, iso]) => (
                                <option key={label} value={iso}>
                                    {label}, {formatDateTime(iso)}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="New deadline" htmlFor="ext_until" required>
                        <input id="ext_until" type="datetime-local" required className="form-input" value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} />
                    </FormField>
                    <FormField label="Reason" htmlFor="ext_reason" wide>
                        <textarea id="ext_reason" rows={2} className="form-textarea" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

export default ReviewExtensions;
