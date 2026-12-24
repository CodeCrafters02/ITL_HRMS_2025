import { useState } from 'react';
import IconListCheck from '../../../components/Icon/IconListCheck';
import { LearningBadge, TrainingRequest as Row } from '../../../components/Learning';
import { AdminPage, apiRequest, Button, Column, confirmDanger, DetailGrid, formatDate, FormField, FormModal, IconButton, Identity, notifyError, notifySuccess, Segmented, ServerTable, ToggleRow, usePage, useServerTable } from '../../../components/Master';
import IconTrashLines from '../../../components/Icon/IconTrashLines';

const URL = '/employee/training-requests/';
type View = 'pending' | 'approved' | 'rejected' | '';
const BUDGET: Record<string, string> = { pending: 'Budget waiting', approved: 'Budget approved', rejected: 'Budget rejected' };
const titleOf = (r: Row) => r.course_title || r.custom_course_title;

const TrainingRequest = () => {
    usePage('Training requests');
    const table = useServerTable<Row>({ endpoint: URL, filters: { status: 'pending' } });
    const [row, setRow] = useState<Row | null>(null);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ decision: '', remarks: '', budget_required: false, budget_status: 'pending' });
    const show = (r: Row) => {
        setRow(r);
        setForm({ decision: '', remarks: r.admin_remarks || '', budget_required: r.budget_required, budget_status: r.budget_required && BUDGET[r.budget_status] ? r.budget_status : 'pending' });
        setOpen(true);
    };
    const save = async () => {
        if (!row) return;
        if (form.decision === 'rejected' && !form.remarks.trim()) return notifyError('Write a short note so the employee knows why.', 'A note is needed');
        setSaving(true);
        try {
            await apiRequest(`${URL}${row.id}/`, {
                method: 'PATCH',
                body: { ...(form.decision && { admin_status: form.decision }), admin_remarks: form.remarks.trim(), budget_required: form.budget_required, budget_status: form.budget_required ? form.budget_status : 'not_required' },
            });
            notifySuccess(form.decision === 'approved' ? 'Request approved' : form.decision === 'rejected' ? 'Request rejected' : 'Request saved');
            setOpen(false);
            table.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The request was not saved');
        } finally {
            setSaving(false);
        }
    };
    const remove = async (r: Row) => {
        if (!(await confirmDanger(`Delete ${r.employee_name}’s request?`, 'If it was approved, they stay in the course.', 'Delete request'))) return;
        try {
            await apiRequest(`${URL}${r.id}/`, { method: 'DELETE' });
            notifySuccess('Request deleted');
            table.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The request was not deleted');
        }
    };
    const locked = !!row && ['approved', 'rejected'].includes(row.admin_status);
    const columns: Column<Row>[] = [
        { key: 'employee', header: 'Employee', render: (r) => <Identity name={r.employee_name} secondary={r.employee_id} /> },
        {
            key: 'course',
            header: 'Training',
            render: (r) => (
                <span className="block">
                    <span className="block text-pretty font-semibold text-slate-900">{titleOf(r)}</span>
                    {!r.course && <span className="block text-[13px] text-slate-600">Not in your catalog</span>}
                </span>
            ),
        },
        { key: 'reason', header: 'Reason', hideBelow: 'xl', render: (r) => <span className="line-clamp-2 max-w-xs text-pretty">{r.reason || 'None given'}</span> },
        { key: 'asked', header: 'Asked on', hideBelow: 'lg', render: (r) => formatDate(r.created_at) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <span className="inline-block">
                    <LearningBadge status={r.final_status} />
                    {r.budget_required && <span className="mt-1 block text-[13px] text-slate-600">{BUDGET[r.budget_status] || 'Needs a budget'}</span>}
                </span>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) => (
                <div className="flex items-center justify-end gap-1">
                    <Button size="sm" variant={r.final_status === 'pending' ? 'primary' : 'outline'} aria-label={`Open the request of ${r.employee_name}`} onClick={() => show(r)}>
                        {r.final_status === 'pending' ? 'Decide' : 'Open'}
                    </Button>
                    <IconButton label={`Delete the request of ${r.employee_name}`} tone="danger" onClick={() => remove(r)}>
                        <IconTrashLines />
                    </IconButton>
                </div>
            ),
        },
    ];
    return (
        <AdminPage description="People ask here to join a course or an outside training. Their manager or you can decide.">
            <Segmented<View>
                label="Requests"
                value={table.filters.status as View}
                onChange={(v) => table.setFilter('status', v)}
                options={[
                    { value: 'pending', label: 'Waiting' },
                    { value: 'approved', label: 'Approved' },
                    { value: 'rejected', label: 'Rejected' },
                    { value: '', label: 'All' },
                ]}
            />
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="requests" title="Requests" searchPlaceholder="Search name, course or reason" emptyIcon={<IconListCheck />} emptyTitle="No requests here" emptyDescription="Requests appear when employees ask to join a course." />
            <FormModal open={open} onClose={() => setOpen(false)} size="lg" title={row ? titleOf(row) : 'Request'} description={row ? `Asked by ${row.employee_name} on ${formatDate(row.created_at)}` : undefined} saving={saving} submitLabel={form.decision === 'approved' ? 'Approve request' : form.decision === 'rejected' ? 'Reject request' : 'Save changes'} onSubmit={save}>
                {row && (
                    <div className="space-y-5">
                        <div>
                            <p className="text-[13px] text-slate-500">Reason</p>
                            <p className="mt-1 whitespace-pre-line text-pretty text-[15px] text-slate-900">{row.reason || 'None given'}</p>
                        </div>
                        <DetailGrid
                            items={[
                                ['Manager', row.manager_name],
                                ['Manager’s decision', <LearningBadge key="m" status={row.manager_status} />],
                                ...(row.manager_remarks ? [['Manager’s note', row.manager_remarks] as [string, string]] : []),
                                ...(locked ? [['Admin decision', <LearningBadge key="a" status={row.admin_status} />] as [string, JSX.Element]] : []),
                            ]}
                        />
                        {!locked && (
                            <fieldset>
                                <legend className="mb-2 text-[13px] font-semibold text-slate-700">Your decision</legend>
                                <Segmented
                                    label="Your decision"
                                    value={form.decision}
                                    onChange={(decision: string) => setForm({ ...form, decision })}
                                    options={[
                                        { value: '', label: 'Decide later' },
                                        { value: 'approved', label: 'Approve' },
                                        { value: 'rejected', label: 'Reject' },
                                    ]}
                                />
                                {row.final_status !== 'pending' && <p className="mt-2 text-[13px] text-slate-600">The manager already decided. Your decision replaces theirs.</p>}
                            </fieldset>
                        )}
                        <FormField label="Note to the employee" htmlFor="tr_remarks" required={form.decision === 'rejected'}>
                            <textarea id="tr_remarks" rows={3} className="form-textarea" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                        </FormField>
                        <ToggleRow title="Needs a budget" text="Turn on when the training costs money." checked={form.budget_required} onChange={(budget_required) => setForm({ ...form, budget_required })} />
                        {form.budget_required && (
                            <FormField label="Budget" htmlFor="tr_budget">
                                <select id="tr_budget" className="form-select" value={form.budget_status} onChange={(e) => setForm({ ...form, budget_status: e.target.value })}>
                                    <option value="pending">Waiting for approval</option>
                                    <option value="approved">Approved</option>
                                    <option value="rejected">Rejected</option>
                                </select>
                            </FormField>
                        )}
                    </div>
                )}
            </FormModal>
        </AdminPage>
    );
};

export default TrainingRequest;
