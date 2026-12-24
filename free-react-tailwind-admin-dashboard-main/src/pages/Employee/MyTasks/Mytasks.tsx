import { useState } from 'react';
import IconListCheck from '../../../components/Icon/IconListCheck';
import { AdminPage, apiRequest, Badge, Button, Column, FilterSelect, formatDate, Identity, MasterModal, ModalBody, notifyError, notifySuccess, ServerTable, Tone, usePage, useServerTable } from '../../../components/Master';
import { isoDay } from '../../../components/MyWork';
import { ProgressBar, useFetch } from '../../../components/Performance';

type Status = 'todo' | 'inprogress' | 'inreview' | 'done';
type Assignment = { id: number; employee: number; role: 'owner' | 'contributor'; status: Status; employee_name: string; avatar_url: string | null };
type Item = { id: number; title: string; description: string; deadline: string; priority: string; status: Status; assignments: Assignment[]; progress: number };
type Task = Item & { created_at?: string; subtask_details: Item[] };

const STATUS: Record<Status, { label: string; tone: Tone }> = { todo: { label: 'To do', tone: 'neutral' }, inprogress: { label: 'In progress', tone: 'info' }, inreview: { label: 'In review', tone: 'violet' }, done: { label: 'Done', tone: 'success' } };
const STATUSES = Object.entries(STATUS).map(([value, { label }]) => ({ value, label }));
const PRIORITY: Record<string, { label: string; tone: Tone }> = { high: { label: 'High', tone: 'danger' }, medium: { label: 'Medium', tone: 'warning' }, low: { label: 'Low', tone: 'neutral' } };
const ENDPOINT = '/employee/my-tasks/';

const Due = ({ item }: { item: Item }) => {
    const day = item.deadline?.slice(0, 10);
    const late = item.status !== 'done' && day < isoDay();
    return (
        <span className={late ? 'font-semibold text-rose-700' : ''}>
            {formatDate(day)}
            {late && <span className="block text-[13px]">Overdue</span>}
            {!late && item.status !== 'done' && day === isoDay() && <span className="block text-[13px] font-semibold text-amber-800">Due today</span>}
        </span>
    );
};
const Priority = ({ value }: { value: string }) => <Badge tone={PRIORITY[value]?.tone ?? 'neutral'}>{PRIORITY[value]?.label ?? value}</Badge>;

const MyTasks = () => {
    usePage('My tasks');
    const table = useServerTable<Task>({ endpoint: ENDPOINT, filters: { status: '', priority: '' } });
    const me = useFetch<{ id?: number } | null>('/employee/employee-id/', null);
    const [openId, setOpenId] = useState<number | null>(null);
    const [busy, setBusy] = useState<number | null>(null);
    const open = table.rows.find((t) => t.id === openId);
    const sum = table.meta.summary;
    const mine = (item: Item) => item.assignments?.find((a) => a.employee === me.data?.id);

    const change = async (a: Assignment, status: string) => {
        setBusy(a.id);
        try {
            await apiRequest(`/employee/tasks-assignment/${a.id}/status/`, { method: 'PATCH', body: { status } });
            notifySuccess(`Marked as ${STATUS[status as Status].label.toLowerCase()}`);
        } catch (e: any) {
            notifyError(e.message, 'The status was not changed');
        } finally {
            setBusy(null);
            table.reload();
        }
    };
    const picker = (item: Item) => {
        const a = mine(item);
        if (!a) return item.assignments?.length ? <Badge tone={STATUS[item.status].tone}>{STATUS[item.status].label}</Badge> : null;
        return (
            <select aria-label={`My status for ${item.title}`} className="form-select h-11 w-36 rounded-xl border-slate-200 py-0 pl-3 pr-8 text-sm font-semibold sm:h-10" value={a.status} disabled={busy === a.id} onChange={(e) => change(a, e.target.value)}>
                {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                        {s.label}
                    </option>
                ))}
            </select>
        );
    };
    const columns: Column<Task>[] = [
        {
            key: 'task',
            header: 'Task',
            render: (t) => (
                <div className="min-w-0 max-w-md">
                    <span className="block break-words font-semibold text-slate-900">{t.title}</span>
                    {t.description && <span className="line-clamp-1 break-words text-[13px] text-slate-500">{t.description}</span>}
                </div>
            ),
        },
        { key: 'priority', header: 'Priority', render: (t) => <Priority value={t.priority} /> },
        { key: 'due', header: 'Due', render: (t) => <Due item={t} /> },
        { key: 'progress', header: 'Team progress', hideBelow: 'lg', render: (t) => <div className="w-28"><ProgressBar value={t.progress} label={`Progress of ${t.title}`} /></div> },
        { key: 'status', header: 'My status', render: picker },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (t) => (
                <Button size="sm" variant="secondary" onClick={() => setOpenId(t.id)}>
                    Open
                </Button>
            ),
        },
    ];
    return (
        <AdminPage
            description="Work your manager gave you. Set your own status as you go, and the task’s progress follows."
            stats={
                sum && [
                    { label: 'All tasks', value: sum.total, tone: 'primary' },
                    { label: 'In progress', value: sum.in_progress, tone: 'info' },
                    { label: 'Overdue', value: sum.overdue, tone: sum.overdue ? 'danger' : 'neutral' },
                    { label: 'Done', value: sum.done, tone: 'success' },
                ]
            }
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(t) => t.id}
                noun="tasks"
                title="Tasks"
                searchPlaceholder="Task or subtask"
                filters={
                    <>
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={STATUSES} />
                        <FilterSelect label="Priority" allLabel="All priorities" value={table.filters.priority} onChange={(v) => table.setFilter('priority', v)} options={Object.entries(PRIORITY).map(([value, { label }]) => ({ value, label }))} />
                    </>
                }
                emptyIcon={<IconListCheck />}
                emptyTitle="No tasks yet"
                emptyDescription="Tasks appear here when your manager gives you one."
            />
            <MasterModal open={!!open} onClose={() => setOpenId(null)} dismissible title={open?.title || ''} description={open ? `Given on ${formatDate(open.created_at?.slice(0, 10))}` : undefined}>
                {open && (
                    <ModalBody>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
                            <Priority value={open.priority} />
                            <Due item={open} />
                            {picker(open)}
                        </div>
                        {open.description && <p className="mt-5 whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-700">{open.description}</p>}
                        {open.subtask_details?.length > 0 && (
                            <section className="mt-6">
                                <h3 className="text-base font-extrabold text-slate-900">My subtasks</h3>
                                <ul className="mt-2 divide-y divide-slate-100">
                                    {open.subtask_details.map((s) => (
                                        <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                            <div className="min-w-0 flex-1 basis-52 text-sm">
                                                <p className="break-words font-semibold text-slate-900">{s.title}</p>
                                                {s.description && <p className="break-words text-slate-600">{s.description}</p>}
                                                <Due item={s} />
                                            </div>
                                            {picker(s)}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        {open.assignments?.length > 0 && (
                            <section className="mt-6">
                                <h3 className="text-base font-extrabold text-slate-900">People on this task</h3>
                                <ul className="mt-2 divide-y divide-slate-100">
                                    {open.assignments.map((a) => (
                                        <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                                            <Identity name={a.employee_name} src={a.avatar_url || undefined} secondary={a.role === 'owner' ? 'Lead' : 'Contributor'} />
                                            <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </ModalBody>
                )}
            </MasterModal>
        </AdminPage>
    );
};

export default MyTasks;
