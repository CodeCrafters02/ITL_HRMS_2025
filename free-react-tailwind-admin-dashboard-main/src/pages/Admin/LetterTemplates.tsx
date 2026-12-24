import IconPlus from '../../components/Icon/IconPlus';
import IconTxtFile from '../../components/Icon/IconTxtFile';
import { AdminPage, Button, Column, EditDelete, formatDate, FormField, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Template = { id: number; title: string; content: string; email_content?: string | null; created_at?: string };
const ENDPOINT = '/app/letter-templates/';

const AdminLetterTemplates = () => {
    usePage('Letter templates');
    const table = useServerTable<Template>({ endpoint: ENDPOINT });
    const crud = useCrud<Template, { title: string; content: string; email_content: string }>({
        endpoint: ENDPOINT,
        blank: { title: '', content: '', email_content: '' },
        toForm: (t) => ({ title: t.title, content: t.content, email_content: t.email_content || '' }),
        noun: 'template',
        onSaved: table.reload,
    });

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add template
        </Button>
    );
    const columns: Column<Template>[] = [
        { key: 'title', header: 'Template', sortKey: 'title', render: (t) => <span className="font-semibold text-slate-900">{t.title}</span> },
        { key: 'preview', header: 'Starts with', hideBelow: 'lg', render: (t) => <span className="line-clamp-1 max-w-md text-slate-500">{t.content.replace(/<[^>]*>/g, ' ').slice(0, 120)}</span> },
        { key: 'created', header: 'Added on', sortKey: 'created_at', render: (t) => formatDate(t.created_at) },
        { key: 'actions', header: 'Actions', align: 'right', render: (t) => <EditDelete name={t.title} onEdit={() => crud.edit(t)} onDelete={() => crud.remove(t, t.title)} /> },
    ];

    return (
        <AdminPage description="Ready-made text for offer, promotion and relieving letters." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(t) => t.id} noun="templates" title="All templates" searchPlaceholder="Search templates" emptyIcon={<IconTxtFile />} emptyTitle="No letter templates yet" emptyDescription="Write a letter once and reuse it for every employee." emptyAction={add} />
            <FormModal
                open={crud.open}
                onClose={crud.close}
                size="xl"
                title={crud.editing ? 'Edit template' : 'Add template'}
                saving={crud.saving}
                submitLabel={crud.editing ? 'Save changes' : 'Add template'}
                onSubmit={() => crud.save({ title: crud.form.title.trim(), content: crud.form.content, email_content: crud.form.email_content })}
            >
                <div className="space-y-4">
                    <FormField label="Title" htmlFor="title" required>
                        <input id="title" className="form-input" required autoFocus placeholder="Offer letter" value={crud.form.title} onChange={(e) => crud.set('title', e.target.value)} />
                    </FormField>
                    <FormField label="Letter" htmlFor="content" required>
                        <textarea id="content" className="form-textarea min-h-[240px]" required value={crud.form.content} onChange={(e) => crud.set('content', e.target.value)} />
                    </FormField>
                    <FormField label="Email text" htmlFor="email_content" hint="Optional. Sent as the message when the letter goes out by email.">
                        <textarea id="email_content" className="form-textarea min-h-[120px]" value={crud.form.email_content} onChange={(e) => crud.set('email_content', e.target.value)} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default AdminLetterTemplates;
