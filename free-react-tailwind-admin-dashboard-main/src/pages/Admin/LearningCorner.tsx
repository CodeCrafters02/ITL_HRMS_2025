import { useState } from 'react';
import IconBook from '../../components/Icon/IconBook';
import IconEye from '../../components/Icon/IconEye';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, apiRequest, Badge, Button, Column, confirmDanger, EditDelete, FilterSelect, FormField, FormModal, IconButton, notifyError, Segmented, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';
import LearningCornerDetailModal, { LearningCornerPreviewMedia, LearningCornerPreviewResource, sanitizeLearningCornerLinks } from './LearningCornerDetailModal';

type Item = LearningCornerPreviewResource;
type Form = { title: string; description: string; links: { title: string; url: string }[] };
const ENDPOINT = '/app/learning-corner/';
const TYPES = [
    { value: 'image', label: 'Images' },
    { value: 'video', label: 'Videos' },
    { value: 'document', label: 'Documents' },
];
const contents = (item: Item) => {
    const count = (type: string) => (item.media || []).filter((m) => m.media_type === type).length;
    return [...['image', 'video', 'document'].map((t) => [count(t), t] as const), [sanitizeLearningCornerLinks(item.links).length, 'link'] as const].filter(([n]) => n).map(([n, t]) => `${n} ${t}${n === 1 ? '' : 's'}`);
};
const Contents = ({ item }: { item: Item }) => (
    <span className="flex flex-wrap justify-end gap-1.5 md:justify-start">
        {contents(item).map((c) => (
            <Badge key={c} tone="primary">
                {c}
            </Badge>
        ))}
        {!contents(item).length && <span className="text-slate-500">Text only</span>}
    </span>
);

const AdminLearningCorner = () => {
    usePage('Learning corner');
    const [view, setView] = useState<'cards' | 'table'>('cards');
    const [preview, setPreview] = useState<Item | null>(null);
    const [files, setFiles] = useState<File[]>([]);
    const [media, setMedia] = useState<LearningCornerPreviewMedia[]>([]);
    const table = useServerTable<Item>({ endpoint: ENDPOINT, pageSize: 20, filters: { media_type: '', sort: 'newest' } });
    const crud = useCrud<Item, Form>({
        endpoint: ENDPOINT,
        blank: { title: '', description: '', links: [] },
        toForm: (r) => ({ title: r.title, description: r.description || '', links: sanitizeLearningCornerLinks(r.links) }),
        noun: 'resource',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const start = (open: () => void, item?: Item) => {
        setFiles([]);
        setMedia(item?.media || []);
        open();
    };
    const save = () => {
        const bad = form.links.find((l) => l.url.trim() && !sanitizeLearningCornerLinks([l]).length);
        if (bad) return notifyError(`“${bad.url}” is not a web address. It should look like https://example.com.`, 'Check the link');
        const data = new FormData();
        data.append('title', form.title.trim());
        data.append('description', form.description.trim());
        data.append('links', JSON.stringify(sanitizeLearningCornerLinks(form.links)));
        files.forEach((f) => data.append('media_files', f));
        return crud.save(data);
    };
    const removeMedia = async (m: LearningCornerPreviewMedia) => {
        if (!(await confirmDanger(`Remove ${m.filename || 'this file'}?`, 'The file is deleted right away.', 'Remove file'))) return;
        try {
            await apiRequest(`${ENDPOINT}${editing!.id}/media/${m.id}/`, { method: 'DELETE' });
            setMedia((list) => list.filter((x) => x.id !== m.id));
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'The file was not removed');
        }
    };
    const setLink = (i: number, patch: Partial<Form['links'][number]>) => set('links', form.links.map((l, j) => (j === i ? { ...l, ...patch } : l)));

    const actions = (r: Item) => (
        <div className="flex justify-end">
            <IconButton label={`Open ${r.title}`} onClick={() => setPreview(r)}>
                <IconEye />
            </IconButton>
            <EditDelete name={r.title} onEdit={() => start(() => crud.edit(r), r)} onDelete={() => crud.remove(r, r.title, 'Its files and links are deleted too.')} />
        </div>
    );
    const add = (
        <Button onClick={() => start(crud.add)}>
            <IconPlus /> Add resource
        </Button>
    );
    const columns: Column<Item>[] = [
        { key: 'title', header: 'Title', render: (r) => <span className="font-semibold text-slate-900">{r.title}</span> },
        { key: 'description', header: 'Description', render: (r) => <span className="line-clamp-2 max-w-sm">{r.description || 'None'}</span> },
        { key: 'contents', header: 'Contents', render: (r) => <Contents item={r} /> },
        { key: 'actions', header: 'Actions', align: 'right', render: actions },
    ];

    return (
        <AdminPage description="Videos, documents and links that help your employees learn." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="resources"
                title="Resources"
                searchPlaceholder="Title or description"
                filters={
                    <>
                        <FilterSelect label="Type" allLabel="All types" value={table.filters.media_type} onChange={(v) => table.setFilter('media_type', v)} options={TYPES} />
                        <FilterSelect
                            label="Order"
                            allLabel="Newest first"
                            value={table.filters.sort === 'newest' ? '' : table.filters.sort}
                            onChange={(v) => table.setFilter('sort', v || 'newest')}
                            options={[
                                { value: 'oldest', label: 'Oldest first' },
                                { value: 'az', label: 'A to Z' },
                            ]}
                        />
                        <Segmented
                            label="View"
                            value={view}
                            onChange={setView}
                            options={[
                                { value: 'cards', label: 'Cards' },
                                { value: 'table', label: 'Table' },
                            ]}
                        />
                    </>
                }
                renderCard={
                    view === 'cards'
                        ? (r) => {
                              const cover = r.media?.find((m) => m.media_type === 'image')?.url;
                              return (
                                  <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80">
                                      {cover ? (
                                          <img src={cover} alt="" loading="lazy" className="h-36 w-full object-cover" />
                                      ) : (
                                          <span className="flex h-36 items-center justify-center bg-brand-50 text-brand [&>svg]:h-9 [&>svg]:w-9">
                                              <IconBook />
                                          </span>
                                      )}
                                      <div className="flex flex-1 flex-col p-4">
                                          <h3 className="font-bold text-slate-900">{r.title}</h3>
                                          <p className="mt-1 line-clamp-3 text-sm text-slate-600">{r.description}</p>
                                          <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                                              <span className="flex flex-wrap gap-1.5 pb-2">
                                                  <Contents item={r} />
                                              </span>
                                              <span className="-mb-2 -mr-2 shrink-0">{actions(r)}</span>
                                          </div>
                                      </div>
                                  </article>
                              );
                          }
                        : undefined
                }
                emptyIcon={<IconBook />}
                emptyTitle="No resources yet"
                emptyDescription="Share a video, document or useful link with your employees."
                emptyAction={add}
            />

            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit resource' : 'Add resource'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add resource'} onSubmit={save}>
                <div className="space-y-5">
                    <FormField label="Title" htmlFor="title" required>
                        <input id="title" className="form-input" required autoFocus value={form.title} onChange={(e) => set('title', e.target.value)} />
                    </FormField>
                    <FormField label="Description" htmlFor="description">
                        <textarea id="description" className="form-textarea min-h-[110px]" value={form.description} onChange={(e) => set('description', e.target.value)} />
                    </FormField>
                    <FormField label="Files" htmlFor="files" hint="Images, videos, PDF, Office documents, text or zip. You can choose several.">
                        {(media.length > 0 || files.length > 0) && (
                            <ul className="mb-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                                {media.map((m) => (
                                    <FileRow key={m.id ?? m.url} name={m.filename} onRemove={m.id == null ? undefined : () => removeMedia(m)} />
                                ))}
                                {files.map((f, i) => (
                                    <FileRow key={`${f.name}-${i}`} name={f.name} fresh onRemove={() => setFiles(files.filter((_, j) => j !== i))} />
                                ))}
                            </ul>
                        )}
                        <input
                            id="files"
                            type="file"
                            multiple
                            accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip"
                            className="form-input"
                            onChange={(e) => {
                                setFiles([...files, ...Array.from(e.target.files || [])]);
                                e.target.value = '';
                            }}
                        />
                    </FormField>
                    <fieldset>
                        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Links</legend>
                        <div className="space-y-3">
                            {form.links.map((link, i) => (
                                <div key={i} className="grid gap-2 rounded-2xl bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]">
                                    <input aria-label={`Name of link ${i + 1}`} className="form-input" placeholder="Name" value={link.title} onChange={(e) => setLink(i, { title: e.target.value })} />
                                    <input aria-label={`Address of link ${i + 1}`} className="form-input" placeholder="https://example.com" value={link.url} onChange={(e) => setLink(i, { url: e.target.value })} />
                                    <Button variant="ghost" onClick={() => set('links', form.links.filter((_, j) => j !== i))}>
                                        Remove
                                    </Button>
                                </div>
                            ))}
                            <Button size="sm" variant="outline" onClick={() => set('links', [...form.links, { title: '', url: '' }])}>
                                <IconPlus /> Add link
                            </Button>
                        </div>
                    </fieldset>
                </div>
            </FormModal>
            <LearningCornerDetailModal resource={preview} onClose={() => setPreview(null)} />
        </AdminPage>
    );
};

const FileRow = ({ name, fresh, onRemove }: { name: string; fresh?: boolean; onRemove?: () => void }) => (
    <li className="flex items-center justify-between gap-3 py-1.5 pl-3.5 pr-1.5 text-sm">
        <span className="min-w-0 truncate font-semibold text-slate-800">{name}</span>
        <span className="flex shrink-0 items-center gap-2">
            {fresh && <Badge tone="primary">New</Badge>}
            {onRemove && (
                <Button size="sm" variant="ghost" aria-label={`Remove ${name}`} onClick={onRemove}>
                    Remove
                </Button>
            )}
        </span>
    </li>
);

export default AdminLearningCorner;
