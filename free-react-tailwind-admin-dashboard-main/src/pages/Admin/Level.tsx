import IconBarChart from '../../components/Icon/IconBarChart';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, Button, Column, EditDelete, FormField, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Level = { id: number; level_name: string; description?: string };
const ENDPOINT = '/app/levels/';

const AdminLevel = () => {
    usePage('Levels');
    const table = useServerTable<Level>({ endpoint: ENDPOINT });
    const crud = useCrud<Level, { level_name: string; description: string }>({
        endpoint: ENDPOINT,
        blank: { level_name: '', description: '' },
        toForm: (l) => ({ level_name: l.level_name, description: l.description || '' }),
        noun: 'level',
        onSaved: table.reload,
    });

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add level
        </Button>
    );
    const columns: Column<Level>[] = [
        { key: 'name', header: 'Level', sortKey: 'level_name', render: (l) => <span className="font-semibold text-slate-900">{l.level_name}</span> },
        { key: 'description', header: 'Description', render: (l) => l.description?.trim() || <span className="text-slate-500">No description</span> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (l) => <EditDelete name={l.level_name} onEdit={() => crud.edit(l)} onDelete={() => crud.remove(l, l.level_name, 'A level can only be deleted when no designation uses it.')} />,
        },
    ];

    return (
        <AdminPage description="Levels rank designations by seniority, from trainee to manager." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(l) => l.id} noun="levels" title="All levels" searchPlaceholder="Search levels" emptyIcon={<IconBarChart />} emptyTitle="No levels yet" emptyDescription="Add levels first, then use them in designations." emptyAction={add} />
            <FormModal
                open={crud.open}
                onClose={crud.close}
                title={crud.editing ? 'Edit level' : 'Add level'}
                saving={crud.saving}
                submitLabel={crud.editing ? 'Save changes' : 'Add level'}
                onSubmit={() => crud.save({ level_name: crud.form.level_name.trim(), description: crud.form.description.trim() })}
            >
                <div className="space-y-4">
                    <FormField label="Level name" htmlFor="level_name" required>
                        <input id="level_name" className="form-input" required autoFocus placeholder="L3" value={crud.form.level_name} onChange={(e) => crud.set('level_name', e.target.value)} />
                    </FormField>
                    <FormField label="Description" htmlFor="description">
                        <textarea id="description" className="form-textarea min-h-[100px]" placeholder="Senior" value={crud.form.description} onChange={(e) => crud.set('description', e.target.value)} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default AdminLevel;
