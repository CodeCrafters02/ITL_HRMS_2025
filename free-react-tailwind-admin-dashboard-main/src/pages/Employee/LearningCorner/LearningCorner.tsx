import { useState } from 'react';
import IconBook from '../../../components/Icon/IconBook';
import { AdminPage, Badge, Button, Column, FilterSelect, MASTER_FOCUS, ServerTable, usePage, useServerTable } from '../../../components/Master';
import LearningCornerDetailModal, { LearningCornerPreviewResource, sanitizeLearningCornerLinks } from '../../Admin/LearningCornerDetailModal';

type Item = LearningCornerPreviewResource;
const TYPES = [
    { value: 'image', label: 'Images' },
    { value: 'video', label: 'Videos' },
    { value: 'document', label: 'Documents' },
];
const contents = (item: Item) =>
    [...['image', 'video', 'document'].map((t) => [(item.media || []).filter((m) => m.media_type === t).length, t] as const), [sanitizeLearningCornerLinks(item.links).length, 'link'] as const]
        .filter(([n]) => n)
        .map(([n, t]) => `${n} ${t}${n === 1 ? '' : 's'}`);

const LearningCorner = () => {
    usePage('Learning corner');
    const [open, setOpen] = useState<Item | null>(null);
    const table = useServerTable<Item>({ endpoint: '/employee/emp-learning-corner/', pageSize: 20, filters: { type: '' } });
    const columns: Column<Item>[] = [{ key: 'title', header: 'Title', render: (r) => r.title }];
    return (
        <AdminPage description="Videos, documents and links your company shares to help you learn.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="resources"
                title="Resources"
                searchPlaceholder="Title or description"
                emptyTitle="No resources yet"
                emptyDescription="Your admin adds videos, documents and links here."
                filters={<FilterSelect label="Type" allLabel="All types" value={table.filters.type} onChange={(v) => table.setFilter('type', v)} options={TYPES} />}
                renderCard={(r) => {
                    const cover = r.media?.find((m) => m.media_type === 'image')?.url;
                    return (
                        <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80">
                            <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(r)} className={`block ${MASTER_FOCUS}`}>
                                {cover ? (
                                    <img src={cover} alt="" loading="lazy" className="h-36 w-full object-cover" />
                                ) : (
                                    <span className="flex h-36 items-center justify-center bg-brand-50 text-brand [&>svg]:h-9 [&>svg]:w-9">
                                        <IconBook />
                                    </span>
                                )}
                            </button>
                            <div className="flex flex-1 flex-col p-4">
                                <h3 className="text-pretty font-bold text-slate-900">{r.title}</h3>
                                {r.description && <p className="mt-1 line-clamp-3 text-sm text-slate-600">{r.description}</p>}
                                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                                    <span className="flex flex-wrap gap-1.5">
                                        {contents(r).map((c) => (
                                            <Badge key={c} tone="primary">
                                                {c}
                                            </Badge>
                                        ))}
                                    </span>
                                    <Button size="sm" variant="outline" aria-label={`Open ${r.title}`} onClick={() => setOpen(r)}>
                                        Open
                                    </Button>
                                </div>
                            </div>
                        </article>
                    );
                }}
            />
            <LearningCornerDetailModal resource={open} onClose={() => setOpen(null)} />
        </AdminPage>
    );
};

export default LearningCorner;
