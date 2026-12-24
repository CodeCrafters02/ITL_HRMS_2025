import { useState } from 'react';
import IconBell from '../../../components/Icon/IconBell';
import { AdminPage, apiRequest, Badge, Button, EmptyState, FilterSelect, formatDate, MASTER_CARD, Notice, notifyError, notifySuccess, SearchInput, Segmented, Tone, usePage, useServerTable } from '../../../components/Master';
import { isoDay } from '../../../components/MyWork';
import { formatDateTime, Loading } from '../../../components/Performance';

type Item = { id: string; title: string; description: string; date: string; type: string; read?: boolean; image_url?: string | null };
const TYPES: Record<string, { label: string; tone: Tone }> = {
    notification: { label: 'For you', tone: 'primary' },
    announcement: { label: 'Announcement', tone: 'violet' },
    admin: { label: 'From HR', tone: 'info' },
    calendar: { label: 'Calendar', tone: 'warning' },
    learning_corner: { label: 'Learning corner', tone: 'success' },
    birthday: { label: 'Birthday', tone: 'neutral' },
};

const Notifications = () => {
    usePage('Notifications');
    const table = useServerTable<Item>({ endpoint: '/employee/all-notifications/', pageSize: 15, filters: { type: '', unread: '' } });
    const [busy, setBusy] = useState(false);
    const counts = table.meta.counts;
    const pages = Math.max(1, Math.ceil(table.total / table.pageSize));

    const markRead = async () => {
        setBusy(true);
        try {
            await apiRequest('/employee/all-notifications/', { method: 'POST' });
            notifySuccess('All marked as read');
            table.reload();
        } catch (e: any) {
            notifyError(e.message, 'Nothing was changed');
        } finally {
            setBusy(false);
        }
    };
    return (
        <AdminPage
            description={counts ? `${counts.unread} unread, ${counts.today} from today.` : 'Everything sent to you and your company.'}
            actions={
                <Button variant="secondary" loading={busy} disabled={!counts?.unread} onClick={markRead}>
                    Mark all as read
                </Button>
            }
        >
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <Segmented
                    label="Show"
                    value={table.filters.unread}
                    onChange={(v) => table.setFilter('unread', v)}
                    options={[
                        { value: '', label: 'All' },
                        { value: 'true', label: 'Unread', count: counts?.unread },
                    ]}
                />
                <div className="flex flex-1 flex-col gap-3 sm:flex-row md:justify-end">
                    <SearchInput value={table.search} onChange={table.setSearch} placeholder="Search notifications" />
                    <FilterSelect label="Kind" allLabel="All kinds" value={table.filters.type} onChange={(v) => table.setFilter('type', v)} options={Object.entries(TYPES).map(([value, { label }]) => ({ value, label }))} />
                </div>
            </div>
            <section className={`${MASTER_CARD} overflow-hidden`} aria-busy={table.loading}>
                {table.error ? (
                    <div className="p-5">
                        <Notice tone="danger" title="Notifications could not be loaded" action={<Button size="sm" onClick={table.reload}>Try again</Button>}>
                            {table.error}
                        </Notice>
                    </div>
                ) : table.loading && !table.rows.length ? (
                    <div className="p-6">
                        <Loading />
                    </div>
                ) : table.rows.length ? (
                    <ul className="divide-y divide-slate-100">
                        {table.rows.map((n) => {
                            const kind = TYPES[n.type] ?? { label: 'Notice', tone: 'neutral' as Tone };
                            const unread = n.read === false;
                            return (
                                <li key={n.id} className={`flex gap-4 px-4 py-4 sm:px-6 ${unread ? 'bg-brand/[0.04]' : ''}`}>
                                    <span className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${unread ? 'bg-brand' : 'bg-transparent'}`} role={unread ? 'img' : undefined} aria-label={unread ? 'Unread' : undefined} />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <h2 className="min-w-0 break-words text-[15px] font-bold text-slate-900">{n.title}</h2>
                                            <Badge tone={kind.tone}>{kind.label}</Badge>
                                        </div>
                                        {n.description && n.description !== n.title && <p className="mt-1 max-w-3xl whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{n.description}</p>}
                                        {n.image_url && <img src={n.image_url} alt="" loading="lazy" className="mt-3 max-h-56 max-w-full rounded-xl object-contain" />}
                                        <p className="mt-1.5 text-[13px] text-slate-500">{n.date?.length > 10 ? formatDateTime(n.date) : n.date === isoDay() ? 'Today' : formatDate(n.date)}</p>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <EmptyState icon={<IconBell />} title={table.hasActiveFilters ? 'No notifications match' : 'No notifications yet'} description={table.hasActiveFilters ? 'Try a different search or choose All.' : 'Decisions on your requests and company news appear here.'} />
                )}
                {pages > 1 && (
                    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 max-sm:pb-20 sm:px-6">
                        <Button size="sm" variant="secondary" disabled={table.page <= 1} onClick={() => table.setPage(table.page - 1)}>
                            Newer
                        </Button>
                        <span className="text-[13px] text-slate-600">
                            Page {table.page} of {pages}
                        </span>
                        <Button size="sm" variant="secondary" disabled={table.page >= pages} onClick={() => table.setPage(table.page + 1)}>
                            Older
                        </Button>
                    </div>
                )}
            </section>
        </AdminPage>
    );
};

export default Notifications;
