import IconMenuWidgets from '../../../components/Icon/IconBook';
import IconPlus from '../../../components/Icon/IconPlus';
import { plural } from '../../../components/Learning';
import { Button, Column, EditDelete, FormField, FormModal, ServerTable, useCrud, useServerTable } from '../../../components/Master';

type Category = { id: number; name: string; description: string; courses_count: number };
const URL = '/employee/course-categories/';

const CourseCategory = () => {
    const table = useServerTable<Category>({ endpoint: URL });
    const crud = useCrud<Category, { name: string; description: string }>({ endpoint: URL, blank: { name: '', description: '' }, toForm: (c) => ({ name: c.name, description: c.description || '' }), noun: 'category', onSaved: table.reload });
    const add = (
        <Button size="sm" onClick={crud.add}>
            <IconPlus /> Add category
        </Button>
    );
    const columns: Column<Category>[] = [
        { key: 'name', header: 'Category', render: (c) => <span className="font-semibold text-slate-900">{c.name}</span> },
        { key: 'description', header: 'Description', render: (c) => <span className="line-clamp-2 max-w-md text-pretty">{c.description || 'None'}</span> },
        { key: 'courses', header: 'Courses', render: (c) => c.courses_count },
        { key: 'actions', header: 'Actions', align: 'right', render: (c) => <EditDelete name={c.name} onEdit={() => crud.edit(c)} onDelete={() => crud.remove(c, c.name, c.courses_count ? `${plural(c.courses_count, 'course')} must move to another category first.` : 'No course uses it.')} /> },
    ];
    return (
        <>
            <ServerTable table={table} columns={columns} rowKey={(c) => c.id} noun="categories" title="Course categories" actions={add} searchPlaceholder="Search categories" emptyIcon={<IconMenuWidgets />} emptyTitle="No categories yet" emptyDescription="Categories help people find courses in the catalog." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} title={crud.editing ? 'Edit category' : 'Add category'} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Add category'} onSubmit={() => crud.save({ name: crud.form.name.trim(), description: crud.form.description.trim() })}>
                <div className="space-y-5">
                    <FormField label="Name" htmlFor="cat_name" required>
                        <input id="cat_name" required autoFocus maxLength={100} className="form-input" value={crud.form.name} onChange={(e) => crud.set('name', e.target.value)} />
                    </FormField>
                    <FormField label="Description" htmlFor="cat_description">
                        <textarea id="cat_description" rows={3} className="form-textarea" value={crud.form.description} onChange={(e) => crud.set('description', e.target.value)} />
                    </FormField>
                </div>
            </FormModal>
        </>
    );
};

export default CourseCategory;
