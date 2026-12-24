import { useState } from 'react';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { AdminPage, API_BASE_URL, apiRequest, Badge, Button, Column, DetailGrid, FilterSelect, formatDate, FormField, FormModal, Identity, notifyError, notifySuccess, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';

type Status = 'Pending' | 'Approved' | 'Rejected';
type Reference = {
    id: number;
    employee_name?: string;
    employee_id?: string;
    name: string;
    designation: string;
    contact_number: string;
    email: string;
    resume?: string | null;
    status: Status;
    admin_comment?: string | null;
    submitted_at: string;
};
const ENDPOINT = '/employee/employeereference/';
const TONE: Record<Status, Tone> = { Pending: 'warning', Approved: 'success', Rejected: 'danger' };
const STATUSES: Status[] = ['Pending', 'Approved', 'Rejected'];

const AdminEmployeeReferences = () => {
    usePage('Employee references');
    const table = useServerTable<Reference>({ endpoint: ENDPOINT, filters: { status: '' } });
    const [open, setOpen] = useState<Reference | null>(null);
    const [form, setForm] = useState({ status: 'Pending' as Status, comment: '' });
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (!open) return;
        setSaving(true);
        try {
            await apiRequest(`${ENDPOINT}${open.id}/review/`, { method: 'PATCH', body: { status: form.status, admin_comment: form.comment.trim() } });
            notifySuccess('Review saved');
            setOpen(null);
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'Review was not saved');
        } finally {
            setSaving(false);
        }
    };

    const resume = (r: Reference) =>
        r.resume ? (
            <a className="rounded font-bold text-brand hover:underline" href={new URL(r.resume, API_BASE_URL).href} target="_blank" rel="noreferrer">
                Open resume
            </a>
        ) : (
            'Not attached'
        );

    const columns: Column<Reference>[] = [
        { key: 'name', header: 'Person referred', render: (r) => <Identity name={r.name} secondary={r.designation} /> },
        {
            key: 'by',
            header: 'Referred by',
            render: (r) => (
                <>
                    <span className="block font-semibold text-slate-800">{r.employee_name || 'Unknown'}</span>
                    <span className="block text-xs text-slate-500">{r.employee_id}</span>
                </>
            ),
        },
        {
            key: 'contact',
            header: 'Contact',
            hideBelow: 'lg',
            render: (r) => (
                <>
                    <span className="block break-all">{r.email}</span>
                    <span className="block text-xs text-slate-500">{r.contact_number}</span>
                </>
            ),
        },
        { key: 'resume', header: 'Resume', render: resume },
        { key: 'submitted', header: 'Sent on', render: (r) => formatDate(r.submitted_at) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <Badge tone={TONE[r.status]} dot>
                    {r.status}
                </Badge>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) => (
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                        setOpen(r);
                        setForm({ status: r.status, comment: r.admin_comment || '' });
                    }}
                >
                    Review
                </Button>
            ),
        },
    ];

    return (
        <AdminPage description="People your employees have recommended for a job.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="references"
                title="References"
                searchPlaceholder="Candidate, employee or email"
                filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={STATUSES.map((s) => ({ value: s, label: s }))} />}
                emptyIcon={<IconUsersGroup />}
                emptyTitle="No references yet"
                emptyDescription="When an employee refers someone, you can review them here."
            />
            <FormModal open={!!open} onClose={() => setOpen(null)} size="lg" title="Review reference" saving={saving} submitLabel="Save review" onSubmit={save}>
                {open && (
                    <div className="space-y-6">
                        <DetailGrid
                            items={[
                                ['Person referred', open.name],
                                ['Designation', open.designation],
                                ['Referred by', open.employee_name],
                                ['Contact number', open.contact_number],
                                ['Email', open.email],
                                ['Resume', resume(open)],
                            ]}
                        />
                        <div className="space-y-4 border-t border-slate-100 pt-5">
                            <FormField label="Decision" htmlFor="ref-status">
                                <select id="ref-status" className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>
                                    {STATUSES.map((s) => (
                                        <option key={s}>{s}</option>
                                    ))}
                                </select>
                            </FormField>
                            <FormField label="Comment" htmlFor="ref-comment" hint="The employee who made the reference can read this.">
                                <textarea id="ref-comment" className="form-textarea min-h-[110px]" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
                            </FormField>
                        </div>
                    </div>
                )}
            </FormModal>
        </AdminPage>
    );
};

export default AdminEmployeeReferences;
