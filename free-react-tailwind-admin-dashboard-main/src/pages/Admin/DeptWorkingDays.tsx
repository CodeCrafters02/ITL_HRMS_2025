import { useCallback, useEffect, useMemo, useState } from 'react';
import IconCalendar from '../../components/Icon/IconCalendar';
import IconPlus from '../../components/Icon/IconPlus';
import { formatTime, localISO, nextDay } from '../../utils/dates';
import { AdminPage, apiRequest, Button, Column, confirmDanger, EditDelete, fetchOptions, formatDate, FormField, FormGrid, FormModal, Notice, notifyError, notifySuccess, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';
import { Choice } from './LeaveCount';

type Department = { id: number; department_name: string };
type Shift = { id: number; shift_type: string; checkin: string; checkout: string };
type Rule = { weekday: string; weeks: number[] };
type Config = { id: number; department: Department | number; shifts: (Shift | number)[]; working_days_count: number; working_days?: string[]; off_day_rules?: Rule[]; effective_from?: string | null; week_start_day?: string; week_end_day?: string };
type Form = { department: string; shift: string; days: string[]; rules: Rule[]; from: string };

const ENDPOINT = '/app/department-working-days/';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKS: [number, string][] = [
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [5, '5th'],
    [-1, 'Last'],
];
const idOf = (v: { id: number } | number) => (typeof v === 'object' ? v?.id : v);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ruleText = (r: Rule) => `${r.weeks.map((w) => WEEKS.find(([n]) => n === w)?.[1]).join(', ')} ${cap(r.weekday)}`;

const AdminDeptWorkingDays = () => {
    usePage('Working days');
    const table = useServerTable<Config>({ endpoint: ENDPOINT });
    const [departments, setDepartments] = useState<Department[]>([]);
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [configs, setConfigs] = useState<Config[] | null>(null);
    const [applying, setApplying] = useState(false);

    const loadConfigs = useCallback(() => {
        apiRequest(ENDPOINT, { params: { page_size: 1000 } })
            .then((d) => setConfigs(d.results || d))
            .catch(() => setConfigs(null));
    }, []);
    useEffect(() => {
        loadConfigs();
        fetchOptions<Department>('/app/departments/').then(setDepartments);
        fetchOptions<Shift>('/app/shift-policies/').then(setShifts);
    }, [loadConfigs]);
    const saved = () => {
        table.reload();
        loadConfigs();
    };

    const crud = useCrud<Config, Form>({
        endpoint: ENDPOINT,
        blank: { department: '', shift: '', days: DAYS.slice(0, 5), rules: [], from: localISO() },
        toForm: (c) => ({ department: String(idOf(c.department) || ''), shift: c.shifts?.length ? String(idOf(c.shifts[0])) : '', days: c.working_days || [], rules: c.off_day_rules || [], from: [localISO(), nextDay(c.effective_from)].sort()[c.effective_from ? 1 : 0] }),
        noun: 'working days',
        onSaved: saved,
    });
    const { form, set, editing } = crud;
    const departmentName = (c: Config) => (typeof c.department === 'object' ? c.department?.department_name : departments.find((d) => d.id === c.department)?.department_name) || '';
    const shiftText = (s: Shift | number) => {
        const shift = typeof s === 'object' ? s : shifts.find((x) => x.id === s);
        return shift ? `${shift.shift_type}, ${formatTime(shift.checkin)} to ${formatTime(shift.checkout)}` : '';
    };
    const missing = configs ? departments.filter((d) => !configs.some((c) => idOf(c.department) === d.id)) : [];
    const setRule = (i: number, patch: Partial<Rule>) => set('rules', form.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));

    const save = async () => {
        if (!form.days.length) return notifyError('Choose at least one working day.', 'No working days');
        const body = { working_days_count: form.days.length, working_days: form.days, weekend_days: DAYS.filter((d) => !form.days.includes(d)), off_day_rules: form.rules.filter((r) => r.weeks.length), effective_from: form.from };
        if (form.department !== 'all') {
            // Only the first shift is shown here, so a record with several keeps them unless it was changed
            const before = editing?.shifts?.map(idOf) || [];
            return crud.save({ ...body, department: Number(form.department), shifts: String(before[0] ?? '') === form.shift ? before : form.shift ? [Number(form.shift)] : [] });
        }
        if (!(await confirmDanger('Replace the working days of every department?', `All ${departments.length} departments will use these days from ${formatDate(form.from)}.`, 'Replace for all'))) return;
        setApplying(true);
        try {
            const existing: Config[] = await apiRequest(ENDPOINT, { params: { page_size: 1000 } }).then((d) => d.results || d);
            const results = await Promise.all(
                departments.map(async (d) => {
                    const mine = existing.filter((c) => idOf(c.department) === d.id);
                    const calls = mine.length
                        ? mine.map((c) => apiRequest(`${ENDPOINT}${c.id}/`, { method: 'PATCH', body: { ...body, department: d.id, shifts: (c.shifts || []).map(idOf) } }))
                        : [apiRequest(ENDPOINT, { method: 'POST', body: { ...body, department: d.id, shifts: form.shift ? [Number(form.shift)] : [] } })];
                    return Promise.all(calls).then(
                        () => '',
                        (e) => `${d.department_name}: ${e.message}`,
                    );
                }),
            );
            const failed = results.filter(Boolean);
            saved();
            if (failed.length) return notifyError(failed.join('\n'), `${failed.length} of ${departments.length} departments were not changed`);
            crud.close();
            notifySuccess('Working days updated for every department');
        } catch (e: any) {
            notifyError(e.message, 'Working days were not saved');
        } finally {
            setApplying(false);
        }
    };

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add working days
        </Button>
    );
    const columns: Column<Config>[] = [
        { key: 'department', header: 'Department', render: (c) => <span className="font-semibold text-slate-900">{departmentName(c)}</span> },
        { key: 'shift', header: 'Shift', render: (c) => (c.shifts?.length ? c.shifts.map(shiftText).filter(Boolean).join('; ') : 'All shifts') },
        {
            key: 'days',
            header: 'Working days',
            render: (c) => (c.working_days?.length ? <Week days={c.working_days} /> : [c.week_start_day, c.week_end_day].filter(Boolean).join(' to ') || 'Not set'),
        },
        { key: 'rules', header: 'Extra days off', hideBelow: 'lg', render: (c) => (c.off_day_rules?.length ? c.off_day_rules.map(ruleText).join('; ') : 'None') },
        { key: 'from', header: 'In use since', hideBelow: 'xl', render: (c) => formatDate(c.effective_from) || 'Always' },
        { key: 'actions', header: 'Actions', align: 'right', render: (c) => <EditDelete name={`working days of ${departmentName(c)}`} onEdit={() => crud.edit(c)} onDelete={() => crud.remove(c, `working days of ${departmentName(c)}`, 'The department goes back to Saturday and Sunday off.')} /> },
    ];

    return (
        <AdminPage description="Which days each department works. Attendance and leave follow these days." actions={add}>
            {missing.length > 0 && <Notice title="Some departments have no working days set">{missing.map((d) => d.department_name).join(', ')}. They have Saturday and Sunday off until you add their days.</Notice>}
            <ServerTable table={table} columns={columns} rowKey={(c) => c.id} noun="departments" title="Working days" searchPlaceholder="Department or shift" emptyIcon={<IconCalendar />} emptyTitle="No working days set" emptyDescription="Until you add them, every department has Saturday and Sunday off." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit working days' : 'Add working days'} saving={crud.saving || applying} submitLabel={editing ? 'Save changes' : 'Add working days'} onSubmit={save}>
                <div className="space-y-6">
                    <FormGrid>
                        <FormField label="Department" htmlFor="department" required>
                            <select id="department" className="form-select" required value={form.department} onChange={(e) => set('department', e.target.value)}>
                                <option value="">Choose a department</option>
                                {!editing && <option value="all">All departments</option>}
                                {departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {d.department_name}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Shift" htmlFor="shift">
                            <select id="shift" className="form-select" value={form.shift} onChange={(e) => set('shift', e.target.value)}>
                                <option value="">All shifts</option>
                                {shifts.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {shiftText(s)}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Applies from" htmlFor="from" required wide hint={`Earlier attendance and payroll stay as they are.${editing?.effective_from ? ` The current days started on ${formatDate(editing.effective_from)}.` : ''}`}>
                            <input id="from" type="date" className="form-input" required min={editing?.effective_from ? nextDay(editing.effective_from) : undefined} value={form.from} onChange={(e) => set('from', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    <fieldset>
                        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Working days ({form.days.length} a week)</legend>
                        <div className="flex flex-wrap gap-2">
                            {DAYS.map((d) => (
                                <Choice key={d} label={d.slice(0, 3)} checked={form.days.includes(d)} onChange={(on) => set('days', DAYS.filter((x) => (x === d ? on : form.days.includes(x))))} />
                            ))}
                        </div>
                    </fieldset>
                    <fieldset>
                        <legend className="mb-1 text-[13px] font-semibold text-slate-700">Extra days off</legend>
                        <p className="mb-3 text-[13px] text-slate-500">For a working day that is off in some weeks, such as the 2nd and 4th Saturday.</p>
                        <div className="space-y-3">
                            {form.rules.map((rule, i) => (
                                <div key={i} className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 p-3">
                                    <select aria-label="Day" className="form-select w-full sm:w-40" value={rule.weekday} onChange={(e) => setRule(i, { weekday: e.target.value })}>
                                        {DAYS.map((d) => (
                                            <option key={d} value={d.toLowerCase()}>
                                                {d}
                                            </option>
                                        ))}
                                    </select>
                                    {WEEKS.map(([n, label]) => (
                                        <Choice key={n} label={label} checked={rule.weeks.includes(n)} onChange={(on) => setRule(i, { weeks: on ? [...rule.weeks, n] : rule.weeks.filter((w) => w !== n) })} />
                                    ))}
                                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => set('rules', form.rules.filter((_, j) => j !== i))}>
                                        Remove
                                    </Button>
                                </div>
                            ))}
                            <Button size="sm" variant="outline" onClick={() => set('rules', [...form.rules, { weekday: 'saturday', weeks: [2, 4] }])}>
                                <IconPlus /> Add extra days off
                            </Button>
                        </div>
                    </fieldset>
                    <MonthPreview days={form.days} rules={form.rules} />
                </div>
            </FormModal>
        </AdminPage>
    );
};

const Week = ({ days }: { days: string[] }) => (
    <span className="flex gap-1" role="img" aria-label={days.join(', ')}>
        {DAYS.map((d) => (
            <span key={d} aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${days.includes(d) ? 'bg-brand/10 text-brand' : 'bg-slate-100 text-slate-500'}`}>
                {d.charAt(0)}
            </span>
        ))}
    </span>
);

const MonthPreview = ({ days, rules }: { days: string[]; rules: Rule[] }) => {
    const [offset, setOffset] = useState(0);
    const month = useMemo(() => {
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        const total = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const lead = (first.getDay() + 6) % 7;
        const cells = Array.from({ length: total }, (_, i) => {
            const day = i + 1;
            const name = DAYS[(lead + i) % 7];
            const extra = rules.some((r) => r.weekday === name.toLowerCase() && (r.weeks.includes(Math.floor(i / 7) + 1) || (r.weeks.includes(-1) && day + 7 > total)));
            return { day, off: !days.includes(name) || extra };
        });
        return { label: first.toLocaleString('en-IN', { month: 'long', year: 'numeric' }), lead, cells, working: cells.filter((c) => !c.off).length };
    }, [offset, days, rules]);
    return (
        <section aria-label="Preview" className="rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <p className="font-bold text-slate-900">{month.label}</p>
                    <p className="text-[13px] text-slate-500">
                        {month.working} working days, {month.cells.length - month.working} days off
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button size="sm" variant="secondary" disabled={offset <= 0} onClick={() => setOffset(offset - 1)}>
                        Previous
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setOffset(offset + 1)}>
                        Next
                    </Button>
                </div>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[13px]">
                {DAYS.map((d) => (
                    <span key={d} className="pb-1 text-xs font-semibold text-slate-500">
                        {d.slice(0, 3)}
                    </span>
                ))}
                {month.cells.map((c, i) => (
                    <span key={c.day} style={i ? undefined : { gridColumnStart: month.lead + 1 }} className={`rounded-lg py-1.5 font-semibold ${c.off ? 'bg-slate-100 text-slate-500 line-through' : 'bg-brand/10 text-brand'}`}>
                        {c.day}
                    </span>
                ))}
            </div>
        </section>
    );
};

export default AdminDeptWorkingDays;
