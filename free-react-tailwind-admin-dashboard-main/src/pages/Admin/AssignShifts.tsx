import { useEffect, useState } from 'react';
import IconClock from '../../components/Icon/IconClock';
import { formatTime } from '../../utils/dates';
import { AdminPage, apiRequest, Button, Column, fetchOptions, Identity, notifyError, notifySuccess, ServerTable, usePage, useServerTable } from '../../components/Master';

type Shift = { id: number; shift_type: string; checkin: string; checkout: string };
type Employee = { id: number; employee_id?: string; first_name?: string; last_name?: string; department_name?: string; shift_assigned?: Shift | null };
const nameOf = (e: Employee) => [e.first_name, e.last_name].filter(Boolean).join(' ') || e.employee_id || 'Unnamed';
const hours = (s: Shift) => `${formatTime(s.checkin)} to ${formatTime(s.checkout)}`;

const AdminAssignShifts = () => {
    usePage('Assign shifts');
    const table = useServerTable<Employee>({ endpoint: '/app/employee/', ordering: 'first_name' });
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [picked, setPicked] = useState<Record<number, number>>({});
    const [busy, setBusy] = useState<number | null>(null);

    useEffect(() => {
        fetchOptions<Shift>('/app/shift-policies/').then(setShifts);
    }, []);

    const assign = async (e: Employee) => {
        setBusy(e.id);
        try {
            await apiRequest('/app/assignshift/', { method: 'POST', body: { employee_id: e.id, shift_id: picked[e.id] } });
            notifySuccess(`${nameOf(e)} is now on the ${shifts.find((s) => s.id === picked[e.id])?.shift_type} shift`);
            setPicked(({ [e.id]: _done, ...rest }) => rest);
            table.reload();
        } catch (err: any) {
            notifyError(err.message, 'Shift was not changed');
        } finally {
            setBusy(null);
        }
    };

    const columns: Column<Employee>[] = [
        { key: 'name', header: 'Employee', sortKey: 'first_name', render: (e) => <Identity name={nameOf(e)} secondary={e.employee_id} /> },
        {
            key: 'current',
            header: 'Current shift',
            render: (e) =>
                e.shift_assigned ? (
                    <>
                        <span className="block font-semibold text-slate-900">{e.shift_assigned.shift_type}</span>
                        <span className="block text-xs text-slate-500">{hours(e.shift_assigned)}</span>
                    </>
                ) : (
                    <span className="text-slate-500">Department default</span>
                ),
        },
        {
            key: 'change',
            header: 'Change to',
            render: (e) => {
                const value = picked[e.id] ?? e.shift_assigned?.id ?? '';
                return (
                    <span className="flex items-center justify-end gap-2.5 md:justify-start">
                        <select aria-label={`Shift for ${nameOf(e)}`} className="form-select h-11 w-full max-w-[17rem] rounded-xl border-slate-200 py-0 pl-3.5 pr-9 font-semibold sm:h-10" value={value} onChange={(ev) => setPicked((p) => ({ ...p, [e.id]: Number(ev.target.value) }))}>
                            {!value && <option value="">Choose a shift</option>}
                            {shifts.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.shift_type}, {hours(s)}
                                </option>
                            ))}
                        </select>
                        <Button size="sm" disabled={!picked[e.id] || picked[e.id] === e.shift_assigned?.id} loading={busy === e.id} onClick={() => assign(e)}>
                            Save
                        </Button>
                    </span>
                );
            },
        },
    ];

    return (
        <AdminPage description="Pick a different shift next to an employee, then save it. The change applies to their attendance straight away.">
            <ServerTable table={table} columns={columns} rowKey={(e) => e.id} noun="employees" title="Employees" searchPlaceholder="Name or employee ID" emptyIcon={<IconClock />} emptyTitle="No employees yet" emptyDescription="Add employees in the employee register first." />
        </AdminPage>
    );
};

export default AdminAssignShifts;
