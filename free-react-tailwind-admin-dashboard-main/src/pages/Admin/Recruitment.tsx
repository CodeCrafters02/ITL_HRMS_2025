import { useState } from 'react';
import IconPencil from '../../components/Icon/IconPencil';
import IconTrashLines from '../../components/Icon/IconTrashLines';
import IconUserPlus from '../../components/Icon/IconUserPlus';
import { AdminPage, apiRequest, Badge, Column, formatDate, FormField, FormModal, IconButton, Identity, notifyError, notifySuccess, ServerTable, Tone, useCrud, usePage, useServerTable } from '../../components/Master';

type Status = 'waiting' | 'selected' | 'rejected';
type Candidate = { id: number; reference_id?: string; name: string; email: string; job_title: string; status: Status; interview_date?: string | null };
const ENDPOINT = '/app/recruitment/';
const STATUS: Record<Status, [string, Tone]> = { waiting: ['Waiting', 'warning'], selected: ['Selected', 'success'], rejected: ['Rejected', 'danger'] };

const AdminRecruitment = () => {
    usePage('Recruitment');
    const table = useServerTable<Candidate>({ endpoint: ENDPOINT });
    const { remove } = useCrud<Candidate, object>({ endpoint: ENDPOINT, blank: {}, toForm: () => ({}), noun: 'candidate', onSaved: table.reload });
    const [editing, setEditing] = useState<Candidate | null>(null);
    const [status, setStatus] = useState<Status>('waiting');
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (!editing) return;
        setSaving(true);
        try {
            await apiRequest(`${ENDPOINT}${editing.id}/`, { method: 'PATCH', body: { status } });
            notifySuccess(`${editing.name} is now ${STATUS[status][0].toLowerCase()}`);
            setEditing(null);
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'Status was not saved');
        } finally {
            setSaving(false);
        }
    };

    const columns: Column<Candidate>[] = [
        { key: 'name', header: 'Candidate', sortKey: 'name', render: (c) => <Identity name={c.name} secondary={c.email} /> },
        { key: 'job', header: 'Job title', sortKey: 'job_title', render: (c) => c.job_title },
        { key: 'ref', header: 'Reference', sortKey: 'reference_id', hideBelow: 'lg', render: (c) => c.reference_id || 'None' },
        { key: 'interview', header: 'Interview', sortKey: 'interview_date', render: (c) => formatDate(c.interview_date) || 'Not scheduled' },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'status',
            render: (c) => (
                <Badge tone={STATUS[c.status]?.[1]} dot>
                    {STATUS[c.status]?.[0] || c.status}
                </Badge>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
                <div className="flex justify-end">
                    <IconButton
                        label={`Change status of ${c.name}`}
                        onClick={() => {
                            setEditing(c);
                            setStatus(c.status);
                        }}
                    >
                        <IconPencil />
                    </IconButton>
                    <IconButton label={`Delete ${c.name}`} tone="danger" onClick={() => remove(c, c.name, 'Their application and interview details will be removed.')}>
                        <IconTrashLines />
                    </IconButton>
                </div>
            ),
        },
    ];

    return (
        <AdminPage description="Follow each candidate from application to decision.">
            <ServerTable table={table} columns={columns} rowKey={(c) => c.id} noun="candidates" title="Candidates" searchPlaceholder="Name, job title or email" emptyIcon={<IconUserPlus />} emptyTitle="No candidates yet" emptyDescription="People who apply to your company will appear here." />
            <FormModal open={!!editing} onClose={() => setEditing(null)} title="Change status" description={editing ? `${editing.name}, ${editing.job_title}` : undefined} saving={saving} submitLabel="Save status" onSubmit={save}>
                <FormField label="Status" htmlFor="status" hint={status === 'rejected' && editing?.status !== 'rejected' ? 'The candidate will be told by email that they were not selected.' : undefined}>
                    <select id="status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                        {(Object.keys(STATUS) as Status[]).map((s) => (
                            <option key={s} value={s}>
                                {STATUS[s][0]}
                            </option>
                        ))}
                    </select>
                </FormField>
            </FormModal>
        </AdminPage>
    );
};

export default AdminRecruitment;
