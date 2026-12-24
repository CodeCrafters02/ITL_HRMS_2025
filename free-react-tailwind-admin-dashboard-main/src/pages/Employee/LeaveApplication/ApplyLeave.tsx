import { useState } from 'react';
import IconCalendar from '../../../components/Icon/IconCalendar';
import { AdminPage, apiRequest, Badge, Button, Column, EmptyState, FilterSelect, formatDate, FormField, FormGrid, FormModal, Notice, notifyError, notifySuccess, SectionCard, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { count, dateSpan, daysBetween, isoDay, StatusCell, statusOptions, withdraw } from '../../../components/MyWork';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import type { LeaveBalance, LeaveRequest } from './api';

const BLANK = { leave_type: '', from_date: '', to_date: '', reason: '', half: false };
const days = (n: number) => count(Math.round(n * 2) / 2, 'day');
/** Days that can still be asked for in the current month or year */
export const daysLeft = (b: LeaveBalance) => Math.max(0, b.remaining_count - (b.pending_count || 0));
const samePeriod = (b: LeaveBalance, iso: string) => iso.slice(0, b.accrual === 'monthly' ? 7 : 4) === isoDay().slice(0, b.accrual === 'monthly' ? 7 : 4);
const lengthOf = (r: LeaveRequest) => (r.leave_duration === 'half_day' ? 'Half day' : days(daysBetween(r.from_date, r.to_date)));

const ApplyLeave = () => {
    usePage('Leave');
    const balances = useFetch<LeaveBalance[]>('/employee/leaves-list/?page_size=100', []);
    const table = useServerTable<LeaveRequest>({ endpoint: '/employee/employee-leave-create/', filters: { status: '' } });
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(BLANK);
    const [saving, setSaving] = useState(false);
    const set = (patch: Partial<typeof BLANK>) => setForm((f) => ({ ...f, ...patch }));
    const type = balances.data.find((b) => String(b.id) === form.leave_type);
    const last = form.half ? form.from_date : form.to_date;
    const asked = form.half && form.from_date ? 0.5 : Math.max(0, daysBetween(form.from_date, last));

    const over = !!type && !!form.from_date && samePeriod(type, form.from_date) && asked > daysLeft(type);

    const start = (id?: number) => {
        setForm({ ...BLANK, leave_type: id ? String(id) : '' });
        setOpen(true);
    };
    const send = async () => {
        setSaving(true);
        try {
            await apiRequest('/employee/employee-leave-create/', { method: 'POST', body: { leave_type: Number(form.leave_type), from_date: form.from_date, to_date: last, reason: form.reason.trim(), leave_duration: form.half ? 'half_day' : 'full_day' } });
            notifySuccess('Leave request sent');
            setOpen(false);
            table.reload();
            balances.reload();
        } catch (e: any) {
            notifyError(e.message, 'Your request was not sent');
        } finally {
            setSaving(false);
        }
    };
    const cancel = async (r: LeaveRequest) => {
        const text = `${r.leave_type_name}, ${dateSpan(r.from_date, r.to_date)}. ${r.status === 'Approved' ? 'The days go back to your balance.' : 'Your manager will no longer see it.'}`;
        if (!(await withdraw(`/employee/emp-leaves/${r.id}/cancel/`, 'Cancel this leave?', text, 'Cancel leave', 'Leave cancelled', 'POST'))) return;
        table.reload();
        balances.reload();
    };
    const columns: Column<LeaveRequest>[] = [
        { key: 'type', header: 'Leave', render: (r) => <span className="font-semibold text-slate-900">{r.leave_type_name}</span> },
        {
            key: 'dates',
            header: 'Dates',
            render: (r) => (
                <>
                    <span className="block">{dateSpan(r.from_date, r.to_date)}</span>
                    <span className="block text-[13px] text-slate-500">{lengthOf(r)}</span>
                </>
            ),
        },
        { key: 'reason', header: 'Reason', hideBelow: 'lg', render: (r) => <span className="line-clamp-2 max-w-sm break-words">{r.reason || 'Not given'}</span> },
        { key: 'sent', header: 'Sent', hideBelow: 'xl', render: (r) => formatDate(r.created_at) },
        { key: 'status', header: 'Status', render: (r) => <StatusCell status={r.status} reason={r.rejection_reason} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) =>
                (r.status === 'Pending' || (r.status === 'Approved' && r.from_date >= isoDay())) && (
                    <Button size="sm" variant="outline-danger" onClick={() => cancel(r)}>
                        Cancel leave
                    </Button>
                ),
        },
    ];
    const ask = (
        <Button onClick={() => start()} disabled={!balances.data.length}>
            Ask for leave
        </Button>
    );
    return (
        <AdminPage description="See the days you have left, ask for time off, and follow your requests." actions={ask}>
            <SectionCard title="Days you have left" description="Requests that wait for a decision are already taken off.">
                {balances.error ? (
                    <LoadError message={balances.error} onRetry={balances.reload} />
                ) : balances.loading && !balances.data.length ? (
                    <Loading rows={2} />
                ) : balances.data.length ? (
                    <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                        {balances.data.map((b) => {
                            const total = b.period_total ?? b.count;
                            const none = daysLeft(b) <= 0;
                            return (
                                <li key={b.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 p-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <h3 className="min-w-0 break-words text-sm font-bold text-slate-800">{b.leave_name}</h3>
                                        <Badge tone={b.is_paid ? 'success' : 'neutral'}>{b.is_paid ? 'Paid' : 'Unpaid'}</Badge>
                                    </div>
                                    <p className="mt-3 flex items-baseline gap-1.5">
                                        <span className={`text-3xl font-extrabold tabular-nums tracking-tight ${none ? 'text-slate-500' : 'text-slate-900'}`}>{daysLeft(b)}</span>
                                        <span className="text-sm text-slate-600">of {days(total)}</span>
                                    </p>
                                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                                        <div className="h-full rounded-full bg-brand" style={{ width: `${total ? Math.max(0, Math.min(100, (daysLeft(b) / total) * 100)) : 0}%` }} />
                                    </div>
                                    <p className="mb-3 mt-2 text-[13px] text-slate-500">
                                        {b.period_label || (b.accrual === 'monthly' ? 'This month' : 'This year')}
                                        {b.carried_in ? `, ${days(b.carried_in)} carried over` : ''}
                                        {b.pending_count ? `, ${days(b.pending_count)} waiting for approval` : ''}
                                    </p>
                                    <Button size="sm" variant="outline" className="mt-auto" onClick={() => start(b.id)} aria-label={`Ask for ${b.leave_name}`}>
                                        Ask for this leave
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <EmptyState icon={<IconCalendar />} title="No leave types are set up for you" description="Ask HR to add a leave policy for your level." />
                )}
            </SectionCard>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="requests"
                title="My requests"
                searchPlaceholder="Leave type or reason"
                filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={statusOptions('Pending', 'Approved', 'Rejected', 'Cancelled')} />}
                emptyIcon={<IconCalendar />}
                emptyTitle="No leave requests yet"
                emptyDescription="Your requests and your manager’s decision appear here."
            />
            <FormModal open={open} onClose={() => setOpen(false)} title="Ask for leave" description="Your manager gets the request and decides." icon={<IconCalendar />} saving={saving} submitLabel="Send request" onSubmit={send}>
                <FormGrid>
                    <FormField label="Leave type" htmlFor="leave-type" required wide hint={type ? `${days(daysLeft(type))} left ${type.accrual === 'monthly' ? 'this month' : 'this year'}` : undefined}>
                        <select id="leave-type" className="form-select" required value={form.leave_type} onChange={(e) => set({ leave_type: e.target.value })}>
                            <option value="">Choose a leave type</option>
                            {balances.data.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.leave_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label={form.half ? 'Date' : 'First day'} htmlFor="leave-from" required wide={form.half}>
                        <input id="leave-from" type="date" className="form-input" required min={isoDay()} value={form.from_date} onChange={(e) => set({ from_date: e.target.value, ...(form.to_date < e.target.value && { to_date: e.target.value }) })} />
                    </FormField>
                    {!form.half && (
                        <FormField label="Last day" htmlFor="leave-to" required>
                            <input id="leave-to" type="date" className="form-input" required min={form.from_date || isoDay()} value={form.to_date} onChange={(e) => set({ to_date: e.target.value })} />
                        </FormField>
                    )}
                    <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 text-sm font-semibold text-slate-800 sm:col-span-2">
                        <input type="checkbox" className="form-checkbox" checked={form.half} onChange={(e) => set({ half: e.target.checked })} />
                        Only half a day
                    </label>
                    <FormField label="Reason" htmlFor="leave-reason" required wide>
                        <textarea id="leave-reason" className="form-textarea" rows={3} required maxLength={1000} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />
                    </FormField>
                </FormGrid>
                <div className="mt-4" aria-live="polite">
                    {type && asked > 0 && (
                        <Notice tone={over ? 'warning' : 'info'} title={asked === 0.5 ? 'You are asking for half a day' : `You are asking for ${days(asked)}`}>
                            {!samePeriod(type, form.from_date) ? 'These days count against the balance of that month or year.' : over ? `You have ${days(daysLeft(type))} of ${type.leave_name} left. Every day from the first to the last counts, weekly offs and holidays included.` : `You will have ${days(daysLeft(type) - asked)} left.`}
                        </Notice>
                    )}
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default ApplyLeave;
