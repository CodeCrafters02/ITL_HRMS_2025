import { useCallback, useEffect, useState } from 'react';
import IconCalendar from '../../components/Icon/IconCalendar';
import IconPlus from '../../components/Icon/IconPlus';
import { localISO } from '../../utils/dates';
import { AdminPage, Badge, Button, Column, EditDelete, fetchOptions, formatDate, FormField, FormGrid, FormModal, Notice, ServerTable, ToggleRow, useCrud, usePage, useServerTable } from '../../components/Master';

type Leave = {
    id: number;
    leave_name: string;
    count: number;
    is_paid: boolean;
    departments?: number[];
    department_names?: string[];
    accrual?: 'yearly' | 'monthly';
    carry_forward_month?: boolean;
    carry_forward_year?: boolean;
    carry_forward_max?: number | null;
    effective_from?: string | null;
};
type Form = { leave_name: string; count: string; is_paid: boolean; departments: number[]; accrual: 'yearly' | 'monthly'; nextMonth: boolean; nextYear: boolean; max: string; from: string };
const ENDPOINT = '/app/leaves/';
const BLANK: Form = { leave_name: '', count: '', is_paid: true, departments: [], accrual: 'yearly', nextMonth: false, nextYear: false, max: '', from: '' };

const carry = (l: Leave) => {
    const to = [l.accrual === 'monthly' && l.carry_forward_month && 'next month', l.carry_forward_year && 'next year'].filter(Boolean).join(' and ');
    return to ? `To ${to}${l.carry_forward_max != null ? `, up to ${l.carry_forward_max} days` : ''}` : 'Not carried forward';
};

const AdminLeaveCount = () => {
    usePage('Leave policies');
    const table = useServerTable<Leave>({ endpoint: ENDPOINT });
    const [departments, setDepartments] = useState<{ id: number; department_name: string }[]>([]);
    const [uncovered, setUncovered] = useState<string[]>([]);

    const loadCoverage = useCallback(() => {
        Promise.all([fetchOptions<{ id: number; department_name: string }>('/app/departments/'), fetchOptions<Leave>(ENDPOINT)]).then(([depts, leaves]) => {
            setDepartments(depts);
            const covered = new Set(leaves.flatMap((l) => l.departments || []));
            setUncovered(leaves.some((l) => !l.departments?.length) ? [] : depts.filter((d) => !covered.has(d.id)).map((d) => d.department_name));
        });
    }, []);
    useEffect(loadCoverage, [loadCoverage]);

    const crud = useCrud<Leave, Form>({
        endpoint: ENDPOINT,
        blank: BLANK,
        toForm: (l) => ({
            leave_name: l.leave_name,
            count: String(l.count),
            is_paid: l.is_paid,
            departments: l.departments || [],
            accrual: l.accrual || 'yearly',
            nextMonth: !!l.carry_forward_month,
            nextYear: !!l.carry_forward_year,
            max: l.carry_forward_max == null ? '' : String(l.carry_forward_max),
            from: localISO(),
        }),
        noun: 'leave type',
        onSaved: () => {
            table.reload();
            loadCoverage();
        },
    });
    const { form, set, editing } = crud;
    const monthly = form.accrual === 'monthly';

    const save = () =>
        crud.save({
            leave_name: form.leave_name.trim(),
            count: Number(form.count || 0),
            is_paid: form.is_paid,
            departments: form.departments,
            accrual: form.accrual,
            carry_forward_month: monthly && form.nextMonth,
            carry_forward_year: form.nextYear,
            carry_forward_max: form.max === '' ? null : Number(form.max),
            ...(editing && form.from ? { effective_from: form.from } : {}),
        });

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add leave type
        </Button>
    );
    const columns: Column<Leave>[] = [
        { key: 'name', header: 'Leave type', sortKey: 'leave_name', render: (l) => <span className="font-semibold text-slate-900">{l.leave_name}</span> },
        {
            key: 'count',
            header: 'Allowance',
            sortKey: 'count',
            render: (l) => (
                <span className="whitespace-nowrap">
                    <b className="font-bold text-slate-900">{l.count}</b> days a {l.accrual === 'monthly' ? 'month' : 'year'}
                </span>
            ),
        },
        { key: 'carry', header: 'Unused days', hideBelow: 'lg', render: carry },
        { key: 'departments', header: 'Applies to', render: (l) => <span className="line-clamp-2 max-w-xs">{l.department_names?.length ? l.department_names.join(', ') : 'All departments'}</span> },
        { key: 'paid', header: 'Pay', render: (l) => <Badge tone={l.is_paid ? 'success' : 'neutral'}>{l.is_paid ? 'Paid' : 'Unpaid'}</Badge> },
        { key: 'actions', header: 'Actions', align: 'right', render: (l) => <EditDelete name={l.leave_name} onEdit={() => crud.edit(l)} onDelete={() => crud.remove(l, l.leave_name, 'A leave type can only be deleted when no request uses it.')} /> },
    ];

    return (
        <AdminPage description="How many days of each leave employees get, and what happens to unused days." actions={add}>
            {uncovered.length > 0 && <Notice title="Some departments have no leave types">{uncovered.join(', ')}. Employees there cannot apply for leave until you add one.</Notice>}
            <ServerTable table={table} columns={columns} rowKey={(l) => l.id} noun="leave types" title="Leave types" searchPlaceholder="Search leave types" emptyIcon={<IconCalendar />} emptyTitle="No leave types yet" emptyDescription="Add casual, sick or earned leave so employees can apply." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit leave type' : 'Add leave type'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add leave type'} onSubmit={save}>
                <div className="space-y-6">
                    <FormGrid>
                        <FormField label="Leave name" htmlFor="leave_name" required wide>
                            <input id="leave_name" className="form-input" required autoFocus placeholder="Casual leave" value={form.leave_name} onChange={(e) => set('leave_name', e.target.value)} />
                        </FormField>
                        <FormField label="Days allowed" htmlFor="count" required>
                            <input id="count" type="number" min={0} step="any" className="form-input" required value={form.count} onChange={(e) => set('count', e.target.value)} />
                        </FormField>
                        <FormField label="Every" htmlFor="accrual">
                            <select id="accrual" className="form-select" value={form.accrual} onChange={(e) => set('accrual', e.target.value as Form['accrual'])}>
                                <option value="yearly">Year</option>
                                <option value="monthly">Month</option>
                            </select>
                        </FormField>
                        {editing && (
                            <FormField label="Change applies from" htmlFor="from" wide hint={`Balances before this date stay as they were.${editing.effective_from ? ` The current rule started on ${formatDate(editing.effective_from)}.` : ''}`}>
                                <input id="from" type="date" className="form-input" value={form.from} onChange={(e) => set('from', e.target.value)} />
                            </FormField>
                        )}
                    </FormGrid>
                    <div className="space-y-2.5">
                        <ToggleRow title="Paid leave" text="Days taken are not deducted from salary." checked={form.is_paid} onChange={(v) => set('is_paid', v)} />
                        <ToggleRow title="Carry unused days to next year" text="Otherwise the balance starts again each year." checked={form.nextYear} onChange={(v) => set('nextYear', v)} />
                        {monthly && <ToggleRow title="Carry unused days to next month" text="Otherwise the balance starts again each month." checked={form.nextMonth} onChange={(v) => set('nextMonth', v)} />}
                    </div>
                    {(form.nextYear || (monthly && form.nextMonth)) && (
                        <FormField label="Most days that can be carried" htmlFor="max" hint="Leave empty for no limit.">
                            <input id="max" type="number" min={0} className="form-input" value={form.max} onChange={(e) => set('max', e.target.value)} />
                        </FormField>
                    )}
                    <fieldset>
                        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Applies to</legend>
                        <div className="flex flex-wrap gap-2">
                            <Choice label="All departments" checked={!form.departments.length} onChange={() => set('departments', [])} />
                            {departments.map((d) => (
                                <Choice key={d.id} label={d.department_name} checked={form.departments.includes(d.id)} onChange={(on) => set('departments', on ? [...form.departments, d.id] : form.departments.filter((x) => x !== d.id))} />
                            ))}
                        </div>
                    </fieldset>
                </div>
            </FormModal>
        </AdminPage>
    );
};

/** Selectable pill */
export const Choice = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) => (
    <label className={`mb-0 inline-flex min-h-[40px] cursor-pointer items-center rounded-xl border px-3.5 text-[13px] font-semibold transition-colors focus-within:ring-4 focus-within:ring-brand/20 ${checked ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}>
        <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {label}
    </label>
);

export default AdminLeaveCount;
