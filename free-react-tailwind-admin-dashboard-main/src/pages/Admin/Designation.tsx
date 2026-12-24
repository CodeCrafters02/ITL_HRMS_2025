import { useEffect, useState } from 'react';
import IconAward from '../../components/Icon/IconAward';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, Badge, Button, Column, EditDelete, fetchOptions, FilterSelect, FormField, FormGrid, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Designation = { id: number; designation_name: string; department: number; department_name?: string; level: number; level_name?: string };
type Form = { designation_name: string; department: string; level: string };
const ENDPOINT = '/app/designations/';

const AdminDesignation = () => {
    usePage('Designations');
    const table = useServerTable<Designation>({ endpoint: ENDPOINT, filters: { department: '', level: '' } });
    const [departments, setDepartments] = useState<{ id: number; department_name: string }[]>([]);
    const [levels, setLevels] = useState<{ id: number; level_name: string }[]>([]);
    const crud = useCrud<Designation, Form>({
        endpoint: ENDPOINT,
        blank: { designation_name: '', department: '', level: '' },
        toForm: (d) => ({ designation_name: d.designation_name, department: String(d.department), level: String(d.level) }),
        noun: 'designation',
        onSaved: table.reload,
    });

    useEffect(() => {
        fetchOptions('/app/departments/').then(setDepartments);
        fetchOptions('/app/levels/').then(setLevels);
    }, []);

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add designation
        </Button>
    );
    const columns: Column<Designation>[] = [
        { key: 'name', header: 'Designation', sortKey: 'designation_name', render: (d) => <span className="font-semibold text-slate-900">{d.designation_name}</span> },
        { key: 'department', header: 'Department', sortKey: 'department_name', render: (d) => d.department_name || 'Not set' },
        { key: 'level', header: 'Level', sortKey: 'level_name', render: (d) => (d.level_name ? <Badge tone="primary">{d.level_name}</Badge> : 'Not set') },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (d) => <EditDelete name={d.designation_name} onEdit={() => crud.edit(d)} onDelete={() => crud.remove(d, d.designation_name, 'A designation can only be deleted when no employee has it.')} />,
        },
    ];

    return (
        <AdminPage description="Job titles, each linked to a department and a level." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(d) => d.id}
                noun="designations"
                title="All designations"
                searchPlaceholder="Search designations"
                filters={
                    <>
                        <FilterSelect label="Department" allLabel="All departments" value={table.filters.department} onChange={(v) => table.setFilter('department', v)} options={departments.map((d) => ({ value: String(d.id), label: d.department_name }))} />
                        <FilterSelect label="Level" allLabel="All levels" value={table.filters.level} onChange={(v) => table.setFilter('level', v)} options={levels.map((l) => ({ value: String(l.id), label: l.level_name }))} />
                    </>
                }
                emptyIcon={<IconAward />}
                emptyTitle="No designations yet"
                emptyDescription="Add a job title and link it to a department and a level."
                emptyAction={add}
            />
            <FormModal
                open={crud.open}
                onClose={crud.close}
                title={crud.editing ? 'Edit designation' : 'Add designation'}
                saving={crud.saving}
                submitLabel={crud.editing ? 'Save changes' : 'Add designation'}
                onSubmit={() => crud.save({ designation_name: crud.form.designation_name.trim(), department: Number(crud.form.department), level: Number(crud.form.level) })}
            >
                <FormGrid>
                    <FormField label="Designation name" htmlFor="designation_name" required wide>
                        <input id="designation_name" className="form-input" required autoFocus placeholder="Software Engineer" value={crud.form.designation_name} onChange={(e) => crud.set('designation_name', e.target.value)} />
                    </FormField>
                    <FormField label="Department" htmlFor="department" required>
                        <select id="department" className="form-select" required value={crud.form.department} onChange={(e) => crud.set('department', e.target.value)}>
                            <option value="">Choose a department</option>
                            {departments.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.department_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Level" htmlFor="level" required>
                        <select id="level" className="form-select" required value={crud.form.level} onChange={(e) => crud.set('level', e.target.value)}>
                            <option value="">Choose a level</option>
                            {levels.map((l) => (
                                <option key={l.id} value={l.id}>
                                    {l.level_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

export default AdminDesignation;
