import IconPlus from '../../components/Icon/IconPlus';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { AdminPage, Button, Column, EditDelete, formatDate, FormField, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Department = { id: number; department_name: string; creation_date?: string };
const ENDPOINT = '/app/departments/';

const AdminDepartment = () => {
    usePage('Departments');
    const table = useServerTable<Department>({ endpoint: ENDPOINT });
    const crud = useCrud<Department, { department_name: string }>({ endpoint: ENDPOINT, blank: { department_name: '' }, toForm: (d) => ({ department_name: d.department_name }), noun: 'department', onSaved: table.reload });

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add department
        </Button>
    );
    const columns: Column<Department>[] = [
        { key: 'name', header: 'Department', sortKey: 'department_name', render: (d) => <span className="font-semibold text-slate-900">{d.department_name}</span> },
        { key: 'created', header: 'Added on', sortKey: 'creation_date', render: (d) => formatDate(d.creation_date) || 'Not recorded' },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (d) => <EditDelete name={d.department_name} onEdit={() => crud.edit(d)} onDelete={() => crud.remove(d, d.department_name, 'A department can only be deleted when no employee or designation uses it.')} />,
        },
    ];

    return (
        <AdminPage description="Departments group your employees for attendance, leave and reports." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(d) => d.id} noun="departments" title="All departments" searchPlaceholder="Search departments" emptyIcon={<IconUsersGroup />} emptyTitle="No departments yet" emptyDescription="Add your first department, then assign employees to it." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} title={crud.editing ? 'Edit department' : 'Add department'} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Add department'} onSubmit={() => crud.save({ department_name: crud.form.department_name.trim() })}>
                <FormField label="Department name" htmlFor="department_name" required>
                    <input id="department_name" className="form-input" required autoFocus placeholder="Human Resources" value={crud.form.department_name} onChange={(e) => crud.set('department_name', e.target.value)} />
                </FormField>
            </FormModal>
        </AdminPage>
    );
};

export default AdminDepartment;
