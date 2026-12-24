import { useEffect, useState } from 'react';
import IconEye from '../../components/Icon/IconEye';
import IconListCheck from '../../components/Icon/IconListCheck';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, Badge, Button, Column, confirmDanger, DetailGrid, EditDelete, formatDate, FormField, FormGrid, FormModal, IconButton, MasterModal, ModalBody, notifyError, notifySuccess, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';
import { createManagerSubtask, createManagerTask, deleteManagerTask, fetchManagerTaskDetail, fetchManagerTasks, ManagerSubtask, ManagerTask, reassignManagerSubtask, reassignManagerTask, TaskAssignment, TaskPriority, TaskStatus, updateManagerTask } from '../Employee/AssignTask/api';
import { fetchMyReportees, Reportee } from '../Employee/Reportees/api';

type Draft = { key: string; id?: number; title: string; description: string; deadline: string; priority: TaskPriority; assignedEmployees: number[]; taskOwner: number | null };
const PRIORITY: Record<TaskPriority, [string, Tone]> = { high: ['High', 'danger'], medium: ['Medium', 'warning'], low: ['Low', 'success'] };
const STATUS: Record<TaskStatus, [string, Tone]> = { todo: ['To do', 'neutral'], inprogress: ['In progress', 'primary'], inreview: ['In review', 'violet'], done: ['Done', 'success'] };

let serial = 0;
const draft = (people: Reportee[], t?: ManagerTask | ManagerSubtask): Draft => ({
    key: `d${++serial}`,
    id: t?.id,
    title: t?.title || '',
    description: t?.description || '',
    deadline: (t?.deadline || '').slice(0, 10),
    priority: t?.priority || 'medium',
    assignedEmployees: t ? (t.assignments || []).map((a) => a.employee) : people.length === 1 ? [people[0].id] : [],
    taskOwner: t ? (t.assignments || []).find((a) => a.role === 'owner')?.employee ?? null : people.length === 1 ? people[0].id : null,
});
const problem = (d: Draft, parent?: Draft) => {
    const name = parent ? `subtask “${d.title.trim() || 'without a title'}”` : 'the task';
    if (!d.title.trim() || !d.deadline) return `Give ${name} a title and a deadline.`;
    if (!d.taskOwner || !d.assignedEmployees.includes(d.taskOwner)) return `Choose who works on ${name}, and who leads it.`;
    if (parent?.deadline && d.deadline > parent.deadline) return `The deadline of ${name} is after the deadline of the task.`;
    return '';
};
const PriorityBadge = ({ p }: { p: TaskPriority }) => <Badge tone={PRIORITY[p]?.[1]}>{PRIORITY[p]?.[0] || p}</Badge>;
const TaskStatusBadge = ({ s }: { s: TaskStatus }) => (
    <Badge tone={STATUS[s]?.[1]} dot>
        {STATUS[s]?.[0] || s}
    </Badge>
);
const Progress = ({ value }: { value: number }) => (
    <span className="flex items-center gap-2">
        <span className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, value || 0)}%` }} />
        </span>
        <span className="text-[13px] font-semibold text-slate-700">{value || 0}%</span>
    </span>
);
const people = (list: TaskAssignment[] = []) => list.map((a) => (a.role === 'owner' ? `${a.employee_name} (lead)` : a.employee_name)).join(', ') || 'Nobody';

const AdminAssignTask = () => {
    usePage('Assign tasks');
    const table = useServerTable<ManagerTask>({ endpoint: 'tasks', load: (p) => fetchManagerTasks({ page: Number(p.page), page_size: Number(p.page_size), search: String(p.search || '') }) });
    const [team, setTeam] = useState<Reportee[]>([]);
    const [teamLoaded, setTeamLoaded] = useState(false);
    const [task, setTask] = useState<Draft | null>(null);
    const [subtasks, setSubtasks] = useState<Draft[]>([]);
    const [removed, setRemoved] = useState<number[]>([]);
    const [saving, setSaving] = useState(false);
    const [detail, setDetail] = useState<ManagerTask | null>(null);

    useEffect(() => {
        fetchMyReportees({ page: 1, page_size: 200, search: '' })
            .then((d) => setTeam(d.results || []))
            .catch((e) => notifyError(e.message, 'Your team could not be loaded'))
            .finally(() => setTeamLoaded(true));
    }, []);

    const open = async (id: number, then: (t: ManagerTask) => void) => {
        try {
            then(await fetchManagerTaskDetail(id));
        } catch (e: any) {
            notifyError(e.message, 'The task could not be opened');
        }
    };
    const start = (t?: ManagerTask) => {
        setTask(draft(team, t));
        setSubtasks((t?.subtask_details || []).map((s) => draft(team, s)));
        setRemoved([]);
    };
    const save = async () => {
        if (!task) return;
        const wrong = [problem(task), ...subtasks.map((s) => problem(s, task))].find(Boolean);
        if (wrong) return notifyError(wrong, 'Something is missing');
        const clean = ({ title, description, deadline, priority }: Draft) => ({ title: title.trim(), description: description.trim(), deadline, priority });
        const full = (d: Draft) => ({ ...clean(d), assignedEmployees: d.assignedEmployees, taskOwner: d.taskOwner });
        setSaving(true);
        try {
            if (!task.id) await createManagerTask({ ...full(task), subtasks: subtasks.map(full) });
            else {
                await updateManagerTask(task.id, clean(task));
                await reassignManagerTask(task.id, task.taskOwner!, task.assignedEmployees);
                for (const id of removed) await deleteManagerTask(id);
                for (const s of subtasks) {
                    if (!s.id) await createManagerSubtask(task.id, full(s));
                    else {
                        await updateManagerTask(s.id, clean(s));
                        await reassignManagerSubtask(s.id, s.taskOwner!, s.assignedEmployees);
                    }
                }
            }
            notifySuccess(task.id ? 'Task updated' : 'Task assigned');
            setTask(null);
        } catch (e: any) {
            notifyError(e.message, 'The task was not fully saved');
        } finally {
            setSaving(false);
            table.reload();
        }
    };
    const remove = async (t: ManagerTask) => {
        if (!(await confirmDanger(`Delete “${t.title}”?`, 'The task and its subtasks disappear for everyone working on them.', 'Delete task'))) return;
        try {
            await deleteManagerTask(t.id);
            notifySuccess('Task deleted');
        } catch (e: any) {
            notifyError(e.message, 'The task was not deleted');
        }
        table.reload();
    };

    const add = (
        <Button disabled={!team.length} onClick={() => start()}>
            <IconPlus /> Assign task
        </Button>
    );
    const columns: Column<ManagerTask>[] = [
        {
            key: 'title',
            header: 'Task',
            render: (t) => (
                <div className="max-w-xs">
                    <p className="font-semibold text-slate-900">{t.title}</p>
                    {t.description && <p className="line-clamp-1 text-[13px] text-slate-500">{t.description}</p>}
                </div>
            ),
        },
        { key: 'people', header: 'People', hideBelow: 'lg', render: (t) => <span className="line-clamp-2 max-w-[14rem]">{people(t.assignments)}</span> },
        { key: 'deadline', header: 'Deadline', render: (t) => <span className="whitespace-nowrap">{formatDate((t.deadline || '').slice(0, 10))}</span> },
        { key: 'priority', header: 'Priority', render: (t) => <PriorityBadge p={t.priority} /> },
        { key: 'status', header: 'Status', render: (t) => <TaskStatusBadge s={t.status} /> },
        { key: 'progress', header: 'Progress', hideBelow: 'lg', render: (t) => <Progress value={t.progress} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (t) => (
                <div className="flex justify-end">
                    <IconButton label={`Open ${t.title}`} onClick={() => open(t.id, setDetail)}>
                        <IconEye />
                    </IconButton>
                    <EditDelete name={t.title} onEdit={() => open(t.id, start)} onDelete={() => remove(t)} />
                </div>
            ),
        },
    ];

    return (
        <AdminPage description="Give work to the people who report to you, and follow how it is going." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(t) => t.id}
                noun="tasks"
                title="Tasks"
                searchPlaceholder="Title or description"
                emptyIcon={<IconListCheck />}
                emptyTitle="No tasks yet"
                emptyDescription={teamLoaded && !team.length ? 'Nobody reports to you yet. You can assign tasks once you are set as someone’s reporting manager.' : 'Assign the first task to someone in your team.'}
                emptyAction={team.length ? add : undefined}
            />

            <FormModal open={!!task} onClose={() => setTask(null)} size="lg" title={task?.id ? 'Edit task' : 'Assign task'} saving={saving} submitLabel={task?.id ? 'Save changes' : 'Assign task'} onSubmit={save}>
                {task && (
                    <div className="space-y-6">
                        <TaskFields d={task} team={team} onChange={(patch) => setTask({ ...task, ...patch })} />
                        <section>
                            <div className="mb-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
                                <h3 className="text-base font-extrabold text-slate-900">Subtasks</h3>
                                <Button size="sm" variant="outline" onClick={() => setSubtasks([...subtasks, draft(team)])}>
                                    <IconPlus /> Add subtask
                                </Button>
                            </div>
                            {!subtasks.length && <p className="text-sm text-slate-500">Split the work into smaller parts if it helps. Each part can have its own people and deadline.</p>}
                            <ul className="space-y-4">
                                {subtasks.map((s) => (
                                    <li key={s.key} className="rounded-2xl bg-slate-50 p-4">
                                        <TaskFields d={s} team={team} latest={task.deadline} onChange={(patch) => setSubtasks(subtasks.map((x) => (x.key === s.key ? { ...x, ...patch } : x)))} />
                                        <Button
                                            size="sm"
                                            variant="outline-danger"
                                            className="mt-4"
                                            onClick={() => {
                                                if (s.id) setRemoved([...removed, s.id]);
                                                setSubtasks(subtasks.filter((x) => x.key !== s.key));
                                            }}
                                        >
                                            Remove subtask
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                            {removed.length > 0 && <p className="mt-3 text-[13px] text-slate-600">Removed subtasks are deleted when you save.</p>}
                        </section>
                    </div>
                )}
            </FormModal>

            <MasterModal open={!!detail} onClose={() => setDetail(null)} dismissible title={detail?.title || ''} description={detail ? `Due ${formatDate(detail.deadline.slice(0, 10))}` : undefined}>
                {detail && (
                    <ModalBody>
                        <div className="space-y-6">
                            {detail.description && <p className="whitespace-pre-wrap text-[15px] text-slate-700">{detail.description}</p>}
                            <DetailGrid
                                items={[
                                    ['Status', <TaskStatusBadge s={detail.status} />],
                                    ['Priority', <PriorityBadge p={detail.priority} />],
                                    ['Progress', <Progress value={detail.progress} />],
                                    ['Created', formatDate(detail.created_at)],
                                    ['People', people(detail.assignments)],
                                ]}
                            />
                            {!!detail.subtask_details?.length && (
                                <section>
                                    <h3 className="mb-3 font-extrabold text-slate-900">Subtasks</h3>
                                    <ul className="space-y-3">
                                        {detail.subtask_details.map((s) => (
                                            <li key={s.id} className="rounded-2xl border border-slate-200 p-4 text-sm">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="mr-auto font-bold text-slate-900">{s.title}</p>
                                                    <PriorityBadge p={s.priority} />
                                                    <TaskStatusBadge s={s.status} />
                                                </div>
                                                {s.description && <p className="mt-1 text-slate-600">{s.description}</p>}
                                                <p className="mt-2 text-slate-600">
                                                    Due {formatDate((s.deadline || '').slice(0, 10))}, {people(s.assignments)}
                                                </p>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                        </div>
                    </ModalBody>
                )}
            </MasterModal>
        </AdminPage>
    );
};

const TaskFields = ({ d, team, latest, onChange }: { d: Draft; team: Reportee[]; latest?: string; onChange: (patch: Partial<Draft>) => void }) => {
    const toggle = (id: number) => {
        const next = d.assignedEmployees.includes(id) ? d.assignedEmployees.filter((x) => x !== id) : [...d.assignedEmployees, id];
        onChange({ assignedEmployees: next, taskOwner: d.taskOwner && next.includes(d.taskOwner) ? d.taskOwner : next[0] ?? null });
    };
    return (
        <div className="space-y-4">
            <FormField label="Title" htmlFor={`${d.key}-title`} required>
                <input id={`${d.key}-title`} className="form-input" required value={d.title} onChange={(e) => onChange({ title: e.target.value })} />
            </FormField>
            <FormField label="Description" htmlFor={`${d.key}-text`}>
                <textarea id={`${d.key}-text`} className="form-textarea min-h-[80px]" value={d.description} onChange={(e) => onChange({ description: e.target.value })} />
            </FormField>
            <FormGrid>
                <FormField label="Deadline" htmlFor={`${d.key}-deadline`} required>
                    <input id={`${d.key}-deadline`} type="date" className="form-input" required max={latest || undefined} value={d.deadline} onChange={(e) => onChange({ deadline: e.target.value })} />
                </FormField>
                <FormField label="Priority" htmlFor={`${d.key}-priority`}>
                    <select id={`${d.key}-priority`} className="form-select" value={d.priority} onChange={(e) => onChange({ priority: e.target.value as TaskPriority })}>
                        {(Object.keys(PRIORITY) as TaskPriority[]).map((p) => (
                            <option key={p} value={p}>
                                {PRIORITY[p][0]}
                            </option>
                        ))}
                    </select>
                </FormField>
            </FormGrid>
            <fieldset>
                <legend className="mb-2 text-[13px] font-semibold text-slate-700">People</legend>
                <ul className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {team.map((p) => {
                        const on = d.assignedEmployees.includes(p.id);
                        return (
                            <li key={p.id} className="flex min-h-[44px] items-center justify-between gap-3 px-3.5">
                                <label className="mb-0 flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 text-sm font-semibold text-slate-800">
                                    <input type="checkbox" className="form-checkbox" checked={on} onChange={() => toggle(p.id)} />
                                    <span className="truncate">{p.full_name}</span>
                                </label>
                                {on && (
                                    <label className="mb-0 flex cursor-pointer items-center gap-2 py-2.5 text-[13px] text-slate-600">
                                        <input type="radio" name={`${d.key}-lead`} className="form-radio" checked={d.taskOwner === p.id} onChange={() => onChange({ taskOwner: p.id })} />
                                        Leads it
                                    </label>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </fieldset>
        </div>
    );
};

export default AdminAssignTask;
