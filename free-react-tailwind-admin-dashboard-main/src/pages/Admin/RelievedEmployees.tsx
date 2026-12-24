import { useEffect, useState } from 'react';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { localISO } from '../../utils/dates';
import { AdminPage, apiRequest, Badge, Button, Column, confirmDanger, formatDate, FormField, FormModal, Identity, notifyError, notifySuccess, ServerTable, usePage, useServerTable } from '../../components/Master';

type Match = { id: number; employee_id: string; full_name: string; department: string; designation: string };
type Relieved = { id: number; employee_id?: string | null; employee_name?: string | null; relieving_date?: string | null; remarks?: string | null; applied?: boolean; employee_details?: { photo?: string | null; department_name?: string | null } };
const ENDPOINT = '/app/relieved-employees/';

const AdminRelievedEmployees = () => {
    usePage('Relieved employees');
    const table = useServerTable<Relieved>({ endpoint: ENDPOINT });
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [matches, setMatches] = useState<Match[] | null>(null);
    const [employee, setEmployee] = useState<Match | null>(null);
    const [date, setDate] = useState('');
    const [remarks, setRemarks] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (employee || query.trim().length < 2) {
            setMatches(null);
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => {
            apiRequest<Match[]>(`${ENDPOINT}search-employee/`, { params: { q: query.trim() }, signal: controller.signal })
                .then(setMatches)
                .catch(() => undefined);
        }, 300);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, employee]);

    const start = () => {
        setQuery('');
        setEmployee(null);
        setDate(localISO());
        setRemarks('');
        setOpen(true);
    };

    const save = async () => {
        if (!employee) return notifyError('Search for the employee and choose them from the list.', 'Choose an employee');
        const later = date > localISO();
        const text = later ? `They keep access until ${formatDate(date)}. On that day their account is switched off.` : 'Their account is switched off right away and they can no longer sign in.';
        if (!(await confirmDanger(`Relieve ${employee.full_name}?`, text, 'Relieve employee'))) return;
        setSaving(true);
        try {
            await apiRequest(ENDPOINT, { method: 'POST', body: { employee: employee.id, relieving_date: date, remarks: remarks.trim() } });
            notifySuccess(later ? `${employee.full_name} will be relieved on ${formatDate(date)}` : `${employee.full_name} has been relieved`);
            setOpen(false);
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'Employee was not relieved');
        } finally {
            setSaving(false);
        }
    };

    const add = (
        <Button variant="danger" onClick={start}>
            Relieve an employee
        </Button>
    );
    const columns: Column<Relieved>[] = [
        { key: 'name', header: 'Employee', sortKey: 'employee_name', render: (r) => <Identity name={r.employee_name || 'Unknown'} secondary={r.employee_id} src={r.employee_details?.photo} /> },
        { key: 'department', header: 'Department', hideBelow: 'lg', render: (r) => r.employee_details?.department_name || 'Not set' },
        { key: 'date', header: 'Relieving date', sortKey: 'relieving_date', render: (r) => formatDate(r.relieving_date) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <Badge tone={r.applied === false ? 'warning' : 'neutral'} dot>
                    {r.applied === false ? 'Scheduled' : 'Relieved'}
                </Badge>
            ),
        },
        { key: 'remarks', header: 'Remarks', render: (r) => <span className="line-clamp-2 max-w-sm">{r.remarks || 'None'}</span> },
    ];

    return (
        <AdminPage description="Employees who have left, and those with a leaving date set." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="employees" title="Relieved employees" searchPlaceholder="Name, employee ID or remarks" emptyIcon={<IconUsersGroup />} emptyTitle="Nobody has been relieved" emptyDescription="When an employee leaves, record their last day here to switch off their access." />
            <FormModal open={open} onClose={() => setOpen(false)} title="Relieve an employee" saving={saving} submitLabel="Relieve employee" onSubmit={save}>
                <div className="space-y-4">
                    <FormField label="Employee" htmlFor="employee" required hint={employee ? [employee.designation, employee.department].filter(Boolean).join(', ') : 'Type at least two letters of the name or employee ID.'}>
                        {employee ? (
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand-50 p-2.5">
                                <Identity name={employee.full_name} secondary={employee.employee_id} />
                                <Button size="sm" variant="ghost" onClick={() => setEmployee(null)}>
                                    Change
                                </Button>
                            </div>
                        ) : (
                            <input id="employee" className="form-input" autoFocus autoComplete="off" placeholder="Search by name or employee ID" value={query} onChange={(e) => setQuery(e.target.value)} />
                        )}
                        {!employee && matches && (
                            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-1.5">
                                {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">No active employee matches “{query}”.</li>}
                                {matches.map((m) => (
                                    <li key={m.id}>
                                        <button type="button" className="w-full rounded-lg p-2 text-left hover:bg-brand-50 focus:outline-none focus-visible:bg-brand-50" onClick={() => setEmployee(m)}>
                                            <Identity name={m.full_name} secondary={m.employee_id} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </FormField>
                    <FormField label="Last working day" htmlFor="date" required hint="With a later date, the employee keeps access until that day.">
                        <input id="date" type="date" className="form-input" required value={date} onChange={(e) => setDate(e.target.value)} />
                    </FormField>
                    <FormField label="Remarks" htmlFor="remarks">
                        <textarea id="remarks" className="form-textarea min-h-[90px]" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default AdminRelievedEmployees;
