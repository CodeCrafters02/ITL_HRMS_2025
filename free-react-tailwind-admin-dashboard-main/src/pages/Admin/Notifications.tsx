import { useState } from 'react';
import IconBell from '../../components/Icon/IconBell';
import IconPlus from '../../components/Icon/IconPlus';
import { localISO } from '../../utils/dates';
import { AdminPage, Button, Column, EditDelete, FilePicker, formatDate, FormField, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Item = { id: number; title: string; description?: string | null; date: string; image_url?: string | null };
type Form = { title: string; description: string; date: string };
const ENDPOINT = '/app/notifications/';

const AdminNotifications = () => {
    usePage('Announcements');
    const table = useServerTable<Item>({ endpoint: ENDPOINT });
    const [image, setImage] = useState<File | null>(null);
    const [dropImage, setDropImage] = useState(false);
    const crud = useCrud<Item, Form>({
        endpoint: ENDPOINT,
        blank: { title: '', description: '', date: localISO() },
        toForm: (n) => ({ title: n.title, description: n.description || '', date: n.date || localISO() }),
        noun: 'announcement',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const start = (open: () => void) => {
        setImage(null);
        setDropImage(false);
        open();
    };
    const save = () => {
        const body = { title: form.title.trim(), description: form.description.trim(), date: form.date };
        if (!image) return crud.save(dropImage ? { ...body, image: null } : body);
        const data = new FormData();
        Object.entries(body).forEach(([k, v]) => data.append(k, v));
        data.append('image', image);
        return crud.save(data);
    };

    const add = (
        <Button onClick={() => start(crud.add)}>
            <IconPlus /> Add announcement
        </Button>
    );
    const columns: Column<Item>[] = [
        {
            key: 'title',
            header: 'Announcement',
            render: (n) => (
                <div className="flex min-w-0 items-center gap-3">
                    {n.image_url && <img src={n.image_url} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />}
                    <span className="font-semibold text-slate-900">{n.title}</span>
                </div>
            ),
        },
        { key: 'message', header: 'Message', render: (n) => <span className="line-clamp-2 max-w-md">{n.description || 'No message'}</span> },
        { key: 'date', header: 'Date', render: (n) => <span className="whitespace-nowrap">{formatDate(n.date)}</span> },
        { key: 'actions', header: 'Actions', align: 'right', render: (n) => <EditDelete name={n.title} onEdit={() => start(() => crud.edit(n))} onDelete={() => crud.remove(n, n.title, 'Employees will no longer see it.')} /> },
    ];

    return (
        <AdminPage description="News and notices that every employee in your company can see." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(n) => n.id} noun="announcements" title="Announcements" searchPlaceholder="Title or message" emptyIcon={<IconBell />} emptyTitle="No announcements yet" emptyDescription="Share your first news or notice with everyone." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit announcement' : 'Add announcement'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Publish'} onSubmit={save}>
                <div className="space-y-4">
                    <FormField label="Title" htmlFor="title" required>
                        <input id="title" className="form-input" required autoFocus value={form.title} onChange={(e) => set('title', e.target.value)} />
                    </FormField>
                    <FormField label="Date" htmlFor="date" required>
                        <input id="date" type="date" className="form-input" required value={form.date} onChange={(e) => set('date', e.target.value)} />
                    </FormField>
                    <FormField label="Message" htmlFor="description" required>
                        <textarea id="description" className="form-textarea min-h-[150px]" required value={form.description} onChange={(e) => set('description', e.target.value)} />
                    </FormField>
                    <FormField label="Image" htmlFor="image">
                        <FilePicker id="image" accept="image/*" file={image} onPick={setImage} hint="PNG or JPG" currentImage={dropImage ? null : editing?.image_url} />
                        {editing?.image_url && !image && (
                            <button type="button" className="mt-2 rounded text-[13px] font-bold text-brand hover:underline" onClick={() => setDropImage(!dropImage)}>
                                {dropImage ? 'Keep the current image' : 'Remove the current image'}
                            </button>
                        )}
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default AdminNotifications;
