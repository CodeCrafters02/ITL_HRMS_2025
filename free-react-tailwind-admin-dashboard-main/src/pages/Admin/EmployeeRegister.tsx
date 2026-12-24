import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import IconEye from '../../components/Icon/IconEye';
import IconPlus from '../../components/Icon/IconPlus';
import IconUsers from '../../components/Icon/IconUsers';
import { AdminPage, API_BASE_URL, apiRequest, Column, confirmAction, confirmDanger, EditDelete, fetchOptions, FilterSelect, IconButton, Identity, masterButton, notifyError, notifySuccess, ServerTable, StatusBadge, usePage, useServerTable } from '../../components/Master';

type Employee = { id: number; employee_id?: string; first_name?: string; middle_name?: string; last_name?: string; email?: string; mobile?: string; photo?: string | null; is_active?: boolean; department_name?: string; designation_name?: string };
const ENDPOINT = '/app/employee/';
const nameOf = (e: Employee) => [e.first_name, e.middle_name, e.last_name].filter(Boolean).join(' ') || e.employee_id || 'No name';

const AdminEmployeeRegister = () => {
    usePage('Employee register');
    const navigate = useNavigate();
    const table = useServerTable<Employee>({ endpoint: ENDPOINT, filters: { department: '', is_active: '' } });
    const [departments, setDepartments] = useState<any[]>([]);
    useEffect(() => {
        fetchOptions('/app/departments/').then(setDepartments);
    }, []);

    const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
        try {
            await work();
            notifySuccess(done);
        } catch (e: any) {
            notifyError(e.message, failed);
        }
        table.reload();
    };
    const toggle = async (e: Employee) => {
        const name = nameOf(e);
        const ok = e.is_active ? await confirmDanger(`Make ${name} inactive?`, 'Their records are kept, and you can make them active again.', 'Make inactive') : await confirmAction(`Make ${name} active?`, 'They are counted as a current employee again.', 'Make active');
        if (ok) run(() => apiRequest(`${ENDPOINT}${e.id}/`, { method: 'PATCH', body: { is_active: !e.is_active } }), `${name} is now ${e.is_active ? 'inactive' : 'active'}`, 'The status was not changed');
    };
    const remove = async (e: Employee) => {
        if (await confirmDanger(`Delete ${nameOf(e)}?`, 'Their attendance, leave and other records are deleted too. To keep the records, make them inactive instead.', 'Delete employee')) run(() => apiRequest(`${ENDPOINT}${e.id}/`, { method: 'DELETE' }), 'Employee deleted', 'The employee was not deleted');
    };

    const add = (
        <Link to="/admin/employee-register/new" className={masterButton('primary')}>
            <IconPlus /> Add employee
        </Link>
    );
    const columns: Column<Employee>[] = [
        { key: 'name', header: 'Employee', sortKey: 'first_name', render: (e) => <Identity name={nameOf(e)} secondary={e.employee_id} src={e.photo ? new URL(e.photo, API_BASE_URL).href : undefined} /> },
        { key: 'email', header: 'Email', sortKey: 'email', render: (e) => <span className="break-all">{e.email || 'Not set'}</span> },
        { key: 'mobile', header: 'Mobile', hideBelow: 'xl', render: (e) => e.mobile || 'Not set' },
        { key: 'department', header: 'Department', sortKey: 'department__department_name', render: (e) => e.department_name || 'Not set' },
        { key: 'designation', header: 'Designation', sortKey: 'designation__designation_name', hideBelow: 'lg', render: (e) => e.designation_name || 'Not set' },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'is_active',
            render: (e) => (
                <button type="button" onClick={() => toggle(e)} aria-label={`Make ${nameOf(e)} ${e.is_active ? 'inactive' : 'active'}`} title={e.is_active ? 'Make inactive' : 'Make active'} className="rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
                    <StatusBadge active={!!e.is_active} />
                </button>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <div className="flex justify-end">
                    <IconButton label={`Open the profile of ${nameOf(e)}`} onClick={() => navigate(`/admin/employee-register/${e.id}`)}>
                        <IconEye />
                    </IconButton>
                    <EditDelete name={nameOf(e)} onEdit={() => navigate(`/admin/employee-register/${e.id}/edit`)} onDelete={() => remove(e)} />
                </div>
            ),
        },
    ];

    return (
        <AdminPage description="Everyone in your company, with their department, designation and status." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(e) => e.id}
                noun="employees"
                title="Employees"
                searchPlaceholder="Name, email or employee ID"
                filters={
                    <>
                        <FilterSelect label="Department" allLabel="All departments" value={table.filters.department} onChange={(v) => table.setFilter('department', v)} options={departments.map((d) => ({ value: String(d.id), label: d.department_name }))} />
                        <FilterSelect
                            label="Status"
                            allLabel="All statuses"
                            value={table.filters.is_active}
                            onChange={(v) => table.setFilter('is_active', v)}
                            options={[
                                { value: 'true', label: 'Active' },
                                { value: 'false', label: 'Inactive' },
                            ]}
                        />
                    </>
                }
                emptyIcon={<IconUsers />}
                emptyTitle="No employees yet"
                emptyDescription="Add your first employee, or import them from Microsoft Entra."
                emptyAction={add}
            />
        </AdminPage>
    );
};

export default AdminEmployeeRegister;
