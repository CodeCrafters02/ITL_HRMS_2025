import { useSearchParams } from 'react-router-dom';
import IconCalendar from '../../../components/Icon/IconCalendar';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, Button, Column, EditDelete, FilterSelect, formatDate, FormField, FormGrid, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../../components/Master';
import { Cycle, CycleBadge, CYCLE_STATUS, formatDateTime, fromInput, localList, toInput } from '../../../components/Performance';
import { CycleDetail } from './CycleDetail';

type Form = { name: string; start_date: string; end_date: string; self: string; peer: string; manager: string };
const URL = '/employee/appraisal-cycles/';
const BLANK: Form = { name: '', start_date: '', end_date: '', self: '', peer: '', manager: '' };

/** Add/edit dialog for a cycle, shared by the list and the cycle's own page */
export const useCycleForm = (onSaved: () => void) => {
    const crud = useCrud<Cycle, Form>({
        endpoint: URL,
        blank: BLANK,
        toForm: (c) => ({ name: c.name, start_date: c.start_date, end_date: c.end_date, self: toInput(c.self_appraisal_deadline), peer: toInput(c.peer_deadline), manager: toInput(c.manager_eval_deadline) }),
        noun: 'cycle',
        onSaved,
    });
    const { form, set, editing } = crud;
    const save = () => {
        const old = editing && { self: toInput(editing.self_appraisal_deadline), peer: toInput(editing.peer_deadline), manager: toInput(editing.manager_eval_deadline) };
        // Unchanged deadlines are left out, so approved extensions that point at them keep working
        const changed = (key: 'self' | 'peer' | 'manager', field: string) => (old && old[key] === form[key] ? {} : { [field]: fromInput(form[key]) });
        return crud.save({ name: form.name.trim(), start_date: form.start_date, end_date: form.end_date, ...changed('self', 'self_appraisal_deadline'), ...changed('peer', 'peer_deadline'), ...changed('manager', 'manager_eval_deadline'), ...(editing ? {} : { status: 'draft' }) });
    };
    const limits = { min: form.start_date && `${form.start_date}T00:00`, max: form.end_date && `${form.end_date}T23:59` };
    const deadline = (key: 'self' | 'peer' | 'manager', label: string, required: boolean, hint?: string) => (
        <FormField label={label} htmlFor={`cycle_${key}`} required={required} hint={hint}>
            <input id={`cycle_${key}`} type="datetime-local" required={required} className="form-input" {...limits} value={form[key]} onChange={(e) => set(key, e.target.value)} />
        </FormField>
    );
    const dialog = (
        <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit cycle' : 'New appraisal cycle'} description={editing ? undefined : 'It starts as a draft. Once it has questions it opens on its start date, or earlier when you open it.'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Create cycle'} onSubmit={save}>
            <FormGrid>
                <FormField label="Name" htmlFor="cycle_name" required wide>
                    <input id="cycle_name" required autoFocus maxLength={255} className="form-input" placeholder="Annual appraisal 2027" value={form.name} onChange={(e) => set('name', e.target.value)} />
                </FormField>
                <FormField label="Starts" htmlFor="cycle_start" required>
                    <input id="cycle_start" type="date" required className="form-input" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
                </FormField>
                <FormField label="Ends" htmlFor="cycle_end" required>
                    <input id="cycle_end" type="date" required min={form.start_date || undefined} className="form-input" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
                </FormField>
                {deadline('self', 'Self appraisal by', true)}
                {deadline('peer', 'Peer reviews by', false, 'Leave empty for no deadline.')}
                {deadline('manager', 'Manager reviews by', true)}
            </FormGrid>
        </FormModal>
    );
    return { ...crud, dialog };
};

const AppraisalCycles = () => {
    usePage('Appraisal cycles');
    const [params, setParams] = useSearchParams();
    const id = Number(params.get('id')) || 0;
    const table = useServerTable<Cycle>({ endpoint: '', filters: { status: '' }, load: localList<Cycle>(URL, (c) => c.name, { match: (c, q) => !q.status || CYCLE_STATUS[c.status]?.label === CYCLE_STATUS[String(q.status)].label }) });
    const cycle = useCycleForm(table.reload);
    const add = (
        <Button onClick={cycle.add}>
            <IconPlus /> New cycle
        </Button>
    );
    const columns: Column<Cycle>[] = [
        {
            key: 'name',
            header: 'Cycle',
            sortKey: 'name',
            render: (c) => (
                <span className="block">
                    <span className="block font-semibold text-slate-900">{c.name}</span>
                    <span className="block text-[13px] text-slate-600">
                        {formatDate(c.start_date)} to {formatDate(c.end_date)}
                    </span>
                </span>
            ),
        },
        { key: 'status', header: 'Status', sortKey: 'status', render: (c) => <CycleBadge status={c.status} /> },
        { key: 'self', header: 'Self appraisal by', hideBelow: 'xl', render: (c) => formatDateTime(c.self_appraisal_deadline) },
        { key: 'manager', header: 'Manager reviews by', hideBelow: 'xl', render: (c) => formatDateTime(c.manager_eval_deadline) },
        { key: 'questions', header: 'Questions', sortKey: 'question_count', render: (c) => c.question_count || 'None yet' },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
                <div className="flex items-center justify-end gap-1">
                    <Button size="sm" variant="outline" aria-label={`Open ${c.name}`} onClick={() => setParams({ id: String(c.id) })}>
                        Open
                    </Button>
                    <EditDelete name={c.name} onEdit={() => cycle.edit(c)} onDelete={() => cycle.remove(c, c.name, 'Its questions and hike bands are deleted too. Cycles with appraisals can’t be deleted.')} />
                </div>
            ),
        },
    ];
    if (id) return <CycleDetail key={id} id={id} onBack={() => setParams({})} />;
    return (
        <AdminPage description="A cycle sets who answers which questions, by when, and what raise each rating earns." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(c) => c.id}
                noun="cycles"
                title="Cycles"
                searchPlaceholder="Search cycles"
                filters={
                    <FilterSelect
                        label="Status"
                        allLabel="All statuses"
                        value={table.filters.status}
                        onChange={(v) => table.setFilter('status', v)}
                        options={['draft', 'active', 'completed'].map((s) => ({ value: s, label: CYCLE_STATUS[s].label }))}
                    />
                }
                emptyIcon={<IconCalendar />}
                emptyTitle="No appraisal cycles yet"
                emptyDescription="Create a cycle, add its questions, then open it."
                emptyAction={add}
            />
            {cycle.dialog}
        </AdminPage>
    );
};

export default AppraisalCycles;
