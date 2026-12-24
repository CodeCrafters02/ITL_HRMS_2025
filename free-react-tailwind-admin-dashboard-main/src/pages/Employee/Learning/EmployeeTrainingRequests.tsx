import { useEffect, useState } from 'react';
import IconPlus from '../../../components/Icon/IconPlus';
import IconSend from '../../../components/Icon/IconSend';
import { Course, LearningBadge, TrainingRequest } from '../../../components/Learning';
import { AdminPage, apiRequest, askReason, Button, Column, confirmDanger, Decide, fetchOptions, FormField, FormModal, formatDate, Identity, notifyError, notifySuccess, Segmented, ServerTable, ToggleRow, usePage, useServerTable } from '../../../components/Master';
import { useFetch } from '../../../components/Performance';

const URL = '/employee/training-requests/';
const titleOf = (r: TrainingRequest) => r.course_title || r.custom_course_title;

const Title = ({ row }: { row: TrainingRequest }) => (
    <span className="block">
        <span className="block text-pretty font-semibold text-slate-900">{titleOf(row)}</span>
        {!row.course && <span className="block text-[13px] text-slate-600">Not in the catalog</span>}
    </span>
);
const note = (r: TrainingRequest) => (r.decided_by === 'admin' ? r.admin_remarks : r.manager_remarks) || r.admin_remarks || r.manager_remarks;

const Mine = () => {
    const table = useServerTable<TrainingRequest>({ endpoint: URL, params: { mine: 'true' } });
    const [courses, setCourses] = useState<Course[]>([]);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ kind: 'course', course: '', title: '', reason: '', budget: false });
    useEffect(() => void fetchOptions<Course>('/employee/courses/', { status: 'published' }).then(setCourses), []);
    const save = async () => {
        setSaving(true);
        try {
            await apiRequest(URL, { method: 'POST', body: { ...(form.kind === 'course' ? { course: Number(form.course) } : { custom_course_title: form.title.trim(), budget_required: form.budget }), reason: form.reason.trim() } });
            notifySuccess('Request sent');
            setOpen(false);
            table.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The request was not sent');
        } finally {
            setSaving(false);
        }
    };
    const withdraw = async (r: TrainingRequest) => {
        if (!(await confirmDanger(`Withdraw your request for ${titleOf(r)}?`, 'You can ask again later.', 'Withdraw request'))) return;
        try {
            await apiRequest(`${URL}${r.id}/`, { method: 'DELETE' });
            notifySuccess('Request withdrawn');
            table.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The request was not withdrawn');
        }
    };
    const add = (
        <Button
            size="sm"
            onClick={() => {
                setForm({ kind: 'course', course: '', title: '', reason: '', budget: false });
                setOpen(true);
            }}
        >
            <IconPlus /> New request
        </Button>
    );
    const columns: Column<TrainingRequest>[] = [
        { key: 'course', header: 'Training', render: (r) => <Title row={r} /> },
        { key: 'reason', header: 'Your reason', hideBelow: 'xl', render: (r) => <span className="line-clamp-2 max-w-xs text-pretty">{r.reason || 'None given'}</span> },
        { key: 'asked', header: 'Asked on', render: (r) => formatDate(r.created_at) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <span className="inline-block">
                    <LearningBadge status={r.final_status} />
                    {r.decided_by && <span className="mt-1 block text-[13px] text-slate-600">by your {r.decided_by}</span>}
                </span>
            ),
        },
        { key: 'note', header: 'Their note', render: (r) => <span className="line-clamp-3 max-w-xs text-pretty">{note(r) || 'None'}</span> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) =>
                r.final_status === 'pending' ? (
                    <Button size="sm" variant="ghost" aria-label={`Withdraw your request for ${titleOf(r)}`} onClick={() => withdraw(r)}>
                        Withdraw
                    </Button>
                ) : null,
        },
    ];
    return (
        <>
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="requests" title="My requests" actions={add} searchPlaceholder="Search training or reason" emptyIcon={<IconSend />} emptyTitle="No requests yet" emptyDescription="Ask to join a course, or for a training outside the catalog." emptyAction={add} />
            <FormModal open={open} onClose={() => setOpen(false)} title="New request" description="Your manager or admin decides." saving={saving} submitLabel="Send request" onSubmit={save}>
                <div className="space-y-5">
                    <Segmented
                        label="Kind of training"
                        value={form.kind}
                        onChange={(kind: string) => setForm({ ...form, kind })}
                        options={[
                            { value: 'course', label: 'From the catalog' },
                            { value: 'other', label: 'Something else' },
                        ]}
                    />
                    {form.kind === 'course' ? (
                        <FormField label="Course" htmlFor="rq_course" required>
                            <select id="rq_course" required className="form-select" value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })}>
                                <option value="">Choose a course</option>
                                {courses.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.title}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    ) : (
                        <FormField label="Name of the training" htmlFor="rq_title" required>
                            <input id="rq_title" required maxLength={255} className="form-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                        </FormField>
                    )}
                    <FormField label="Why do you need it?" htmlFor="rq_reason" required>
                        <textarea id="rq_reason" required rows={4} maxLength={1000} className="form-textarea" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
                    </FormField>
                    {form.kind === 'other' && <ToggleRow title="It costs money" text="Your admin then looks at the budget too." checked={form.budget} onChange={(budget) => setForm({ ...form, budget })} />}
                </div>
            </FormModal>
        </>
    );
};

const Team = ({ onChange }: { onChange: () => void }) => {
    const table = useServerTable<TrainingRequest>({ endpoint: URL, params: { team: 'true' }, filters: { status: 'pending' } });
    const [busy, setBusy] = useState(0);
    const decide = async (r: TrainingRequest, status: 'approved' | 'rejected') => {
        const remarks = status === 'rejected' ? await askReason(`Reject ${r.employee_name}’s request?`, titleOf(r), 'Reject request') : '';
        if (remarks === null) return;
        setBusy(r.id);
        try {
            await apiRequest(`${URL}${r.id}/`, { method: 'PATCH', body: { manager_status: status, ...(remarks && { manager_remarks: remarks }) } });
            notifySuccess(status === 'approved' ? 'Request approved' : 'Request rejected');
        } catch (e: any) {
            notifyError(e?.message, 'The request was not decided');
        } finally {
            setBusy(0);
            table.reload();
            onChange();
        }
    };
    const columns: Column<TrainingRequest>[] = [
        { key: 'employee', header: 'Employee', render: (r) => <Identity name={r.employee_name} secondary={r.employee_id} /> },
        { key: 'course', header: 'Training', render: (r) => <Title row={r} /> },
        { key: 'reason', header: 'Reason', render: (r) => <span className="line-clamp-3 max-w-xs text-pretty">{r.reason || 'None given'}</span> },
        { key: 'asked', header: 'Asked on', hideBelow: 'xl', render: (r) => formatDate(r.created_at) },
        { key: 'actions', header: 'Decision', align: 'right', render: (r) => (r.final_status === 'pending' ? <Decide busy={busy === r.id} onApprove={() => decide(r, 'approved')} onReject={() => decide(r, 'rejected')} /> : <LearningBadge status={r.final_status} />) },
    ];
    return (
        <ServerTable
            table={table}
            columns={columns}
            rowKey={(r) => r.id}
            noun="requests"
            title="From my team"
            searchPlaceholder="Search name or training"
            filters={
                <Segmented
                    label="Status"
                    value={table.filters.status}
                    onChange={(v: string) => table.setFilter('status', v)}
                    options={[
                        { value: 'pending', label: 'Waiting' },
                        { value: '', label: 'All' },
                    ]}
                />
            }
            emptyIcon={<IconSend />}
            emptyTitle="No requests from your team"
            emptyDescription="When someone in your team asks for a training, you decide here."
        />
    );
};

const EmployeeTrainingRequests = () => {
    usePage('Training requests');
    const [view, setView] = useState<'mine' | 'team'>('mine');
    const team = useFetch<TrainingRequest[]>(`${URL}?team=true&limit=100`, []);
    const waiting = team.data.filter((r) => r.final_status === 'pending').length;
    return (
        <AdminPage description="Ask for a course or training, and follow the decision.">
            {team.data.length > 0 && (
                <Segmented
                    label="Whose requests"
                    value={view}
                    onChange={(v: 'mine' | 'team') => setView(v)}
                    options={[
                        { value: 'mine', label: 'My requests' },
                        { value: 'team', label: `My team${waiting ? ` (${waiting})` : ''}` },
                    ]}
                />
            )}
            {view === 'mine' ? <Mine /> : <Team onChange={team.reload} />}
        </AdminPage>
    );
};

export default EmployeeTrainingRequests;
