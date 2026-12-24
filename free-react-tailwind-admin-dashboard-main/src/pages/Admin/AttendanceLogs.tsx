import { useEffect, useMemo, useRef, useState } from 'react';
import IconCaretDown from '../../components/Icon/IconCaretDown';
import IconRefresh from '../../components/Icon/IconRefresh';
import { formatTime, localISO, nextDayNote } from '../../utils/dates';
import {
    AdminPage, apiRequest, Avatar, Badge, Button, EmptyState, FilterSelect, formatDate, FormField, FormGrid, IconButton, Identity, MASTER_CARD, MASTER_FOCUS,
    MasterModal, ModalBody, ModalFooter, notifyError, notifySuccess, Pagination, SearchInput, Segmented, Tone, usePage, useServerTable,
} from '../../components/Master';
import { PresenceDetailsBody, type Summary } from '../Employee/PresenceCard';

type Day = {
    date: string;
    status: string;
    check_in: string | null;
    check_out: string | null;
    check_in_next_day?: boolean;
    check_out_next_day?: boolean;
    worked_hours: number;
    break_time: number;
    overtime_hours: number;
    is_late: boolean;
    late_by_minutes: number;
    leave_type: string | null;
    remarks: string;
    source?: 'teams' | 'manual' | 'admin';
};
type Row = { employee_id: string; employee_name: string; department: string | null; month: string; percentage_present: number; daily_attendance: Day[]; shift_info?: { checkin?: string; checkout?: string } };
type Picked = { row: Row; day?: Day; date: string };

const LOOK: Record<string, { letter: string; label: string; cls: string; tone: Tone }> = {
    present: { letter: 'P', label: 'Present', cls: 'bg-emerald-100 text-emerald-900', tone: 'success' },
    absent: { letter: 'A', label: 'Absent', cls: 'bg-rose-100 text-rose-900', tone: 'danger' },
    leave: { letter: 'L', label: 'Leave', cls: 'bg-violet-100 text-violet-900', tone: 'violet' },
    'half day': { letter: 'H', label: 'Half day', cls: 'bg-amber-100 text-amber-900', tone: 'warning' },
    holiday: { letter: 'O', label: 'Holiday or day off', cls: 'bg-slate-100 text-slate-600', tone: 'neutral' },
};
const UPCOMING = { letter: '', label: 'Not yet', cls: 'bg-white text-slate-400', tone: 'neutral' as Tone };
const NONE = { letter: '?', label: 'No record', cls: 'border border-dashed border-slate-300 bg-white text-slate-500', tone: 'neutral' as Tone };
const ENDPOINT = '/app/attendance-logs/';
const today = () => localISO();
const lookOf = (day: Day | undefined, date: string) => LOOK[(day?.status || '').toLowerCase()] || (date > today() || day?.status === 'Upcoming' ? UPCOMING : NONE);
const monthOf = (date: Date) => localISO(date).slice(0, 7);
const monthName = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shift = (key: string, by: number) => {
    const [y, m] = key.split('-').map(Number);
    return monthOf(new Date(y, m - 1 + by, 1));
};
const daysOf = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${key}-${String(i + 1).padStart(2, '0')}`);
};
const weekday = (date: string, style: 'short' | 'narrow' = 'short') => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: style });
const describe = (day: Day | undefined, date: string) =>
    [
        `${weekday(date)}, ${formatDate(date)}: ${lookOf(day, date).label}`,
        day?.check_in && `In ${formatTime(day.check_in)}${nextDayNote(day.check_in_next_day)}`,
        day?.check_out && `Out ${formatTime(day.check_out)}${nextDayNote(day.check_out_next_day)}`,
        !!day?.worked_hours && `Worked ${day.worked_hours} hours`,
        day?.is_late && `Late by ${day.late_by_minutes} minutes`,
        day?.leave_type,
    ]
        .filter(Boolean)
        .join('\n');

const AdminAttendanceLogs = () => {
    usePage('Attendance logs');
    const table = useServerTable<Row>({ endpoint: ENDPOINT, filters: { month: monthOf(new Date()), department: '', status: '' } });
    const { month } = table.filters;
    const dates = useMemo(() => daysOf(month), [month]);
    const months = useMemo(() => Array.from({ length: 36 }, (_, i) => shift(monthOf(new Date()), 1 - i)), []);
    const [picked, setPicked] = useState<Picked | null>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const departments: string[] = table.meta.departments || [];

    // Bring today into view when the current month opens
    useEffect(() => {
        const box = scroller.current;
        const cell = box?.querySelector<HTMLElement>('[data-today]');
        if (box) box.scrollLeft = cell ? Math.max(0, cell.offsetLeft - box.clientWidth + 160) : 0;
    }, [month, table.rows.length]);

    const cell = (row: Row, date: string) => {
        const day = row.daily_attendance?.find((d) => d.date === date);
        const look = lookOf(day, date);
        const text = describe(day, date);
        return (
            <button
                type="button"
                disabled={date > today()}
                title={text}
                aria-label={`${row.employee_name}, ${text.replace(/\n/g, ', ')}`}
                onClick={() => setPicked({ row, day, date })}
                className={`relative flex h-11 w-full min-w-[36px] flex-col items-center justify-center rounded-lg leading-tight ${look.cls} ${MASTER_FOCUS} enabled:hover:ring-2 enabled:hover:ring-brand/40`}
            >
                <span className="text-[13px] font-bold">{look.letter}</span>
                {!!day?.worked_hours && date <= today() && <span className="text-xs">{Math.round(day.worked_hours * 10) / 10}</span>}
                {day?.is_late && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-600" aria-hidden="true" />}
            </button>
        );
    };
    const share = (r: Row) => <span className={`font-bold ${r.percentage_present >= 90 ? 'text-emerald-700' : r.percentage_present >= 70 ? 'text-amber-700' : 'text-rose-700'}`}>{Math.round(r.percentage_present || 0)}%</span>;

    return (
        <AdminPage description="One month at a time. Select a day to see the details or correct it.">
            <section className={`${MASTER_CARD} overflow-hidden`} aria-busy={table.loading}>
                <div className="flex flex-col gap-4 p-4 sm:p-6 xl:flex-row xl:items-center xl:justify-between">
                    <div className="flex items-center gap-1">
                        <IconButton label="Previous month" onClick={() => table.setFilter('month', shift(month, -1))}>
                            <IconCaretDown className="h-5 w-5 rotate-90" />
                        </IconButton>
                        <select aria-label="Month" className="form-select h-11 w-auto min-w-0 flex-1 rounded-xl border-transparent py-0 pl-2 pr-9 text-lg font-extrabold text-slate-900 hover:border-slate-200" value={month} onChange={(e) => table.setFilter('month', e.target.value)}>
                            {!months.includes(month) && <option value={month}>{monthName(month)}</option>}
                            {months.map((m) => (
                                <option key={m} value={m}>
                                    {monthName(m)}
                                </option>
                            ))}
                        </select>
                        <IconButton label="Next month" onClick={() => table.setFilter('month', shift(month, 1))}>
                            <IconCaretDown className="h-5 w-5 -rotate-90" />
                        </IconButton>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <SearchInput value={table.search} onChange={table.setSearch} placeholder="Name or employee ID" />
                        <FilterSelect label="Department" allLabel="All departments" value={table.filters.department} onChange={(v) => table.setFilter('department', v)} options={departments.map((d) => ({ value: d, label: d }))} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={['Present', 'Absent', 'Leave', 'Half Day'].map((s) => ({ value: s, label: s === 'Half Day' ? 'Half day' : s }))} />
                        {table.hasActiveFilters && (
                            <Button variant="ghost" onClick={table.reset}>
                                Clear
                            </Button>
                        )}
                        <IconButton label="Refresh" className="max-sm:hidden" onClick={table.reload}>
                            <IconRefresh className={table.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
                        </IconButton>
                    </div>
                </div>

                <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-[13px] text-slate-600 sm:px-6">
                    {Object.values(LOOK).map((l) => (
                        <li key={l.letter} className="flex items-center gap-2">
                            <span className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${l.cls}`}>{l.letter}</span>
                            {l.label}
                        </li>
                    ))}
                    <li className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-amber-600" />
                        Came late
                    </li>
                    <li>The number is hours worked</li>
                </ul>

                {table.error ? (
                    <EmptyState title="Attendance could not be loaded" description={table.error} action={<Button onClick={table.reload}>Try again</Button>} />
                ) : !table.rows.length ? (
                    <EmptyState title={table.loading ? 'Loading attendance…' : 'No employees match'} description={table.loading ? undefined : 'Try another month, or clear the search and filters.'} />
                ) : (
                    <div className={table.loading ? 'opacity-50' : ''}>
                        <div ref={scroller} className="relative hidden overflow-x-auto border-t border-slate-100 md:block">
                            <table className="w-full border-separate border-spacing-0 text-sm">
                                <thead>
                                    <tr>
                                        <th scope="col" className="sticky left-0 z-10 min-w-[230px] border-r border-slate-100 bg-white px-6 py-2 text-left text-[13px] font-semibold text-slate-600">
                                            Employee
                                        </th>
                                        {dates.map((d) => (
                                            <th key={d} scope="col" data-today={d === today() ? '' : undefined} className={`px-0.5 py-2 text-center text-xs font-semibold ${d === today() ? 'text-brand' : 'text-slate-500'}`}>
                                                {weekday(d)}
                                                <span className={`mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-bold ${d === today() ? 'bg-brand text-white' : 'text-slate-900'}`}>{Number(d.slice(8))}</span>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {table.rows.map((r) => (
                                        <tr key={r.employee_id}>
                                            <th scope="row" className="sticky left-0 z-10 border-r border-t border-slate-100 bg-white px-6 py-2 text-left font-normal">
                                                <div className="flex items-center justify-between gap-3">
                                                    <Identity name={r.employee_name} secondary={r.department || r.employee_id} />
                                                    {share(r)}
                                                </div>
                                            </th>
                                            {dates.map((d) => (
                                                <td key={d} className="border-t border-slate-100 px-0.5 py-1.5">
                                                    {cell(r, d)}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <ul className="space-y-4 border-t border-slate-100 p-4 md:hidden">
                            {table.rows.map((r) => (
                                <li key={r.employee_id} className="rounded-2xl border border-slate-200 p-3.5">
                                    <div className="mb-3 flex items-center justify-between gap-3">
                                        <Identity name={r.employee_name} secondary={r.department || r.employee_id} />
                                        {share(r)}
                                    </div>
                                    <div className="grid grid-cols-7 gap-1">
                                        {Array.from({ length: 7 }, (_, i) => (
                                            <span key={i} className="text-center text-xs font-semibold text-slate-500">
                                                {weekday(`2024-01-0${i + 1}`)}
                                            </span>
                                        ))}
                                        {/* Weeks start on Monday */}
                                        {Array.from({ length: (new Date(`${month}-01T00:00:00`).getDay() + 6) % 7 }, (_, i) => (
                                            <span key={`gap-${i}`} />
                                        ))}
                                        {dates.map((d) => (
                                            <div key={d} className="text-center">
                                                <span className={`text-xs ${d === today() ? 'font-bold text-brand' : 'text-slate-500'}`}>{Number(d.slice(8))}</span>
                                                {cell(r, d)}
                                            </div>
                                        ))}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                <Pagination page={table.page} pageSize={table.pageSize} total={table.total} onPageChange={table.setPage} onPageSizeChange={table.setPageSize} noun="employees" />
            </section>
            {picked && <DayDialog key={`${picked.row.employee_id}-${picked.date}`} {...picked} onClose={() => setPicked(null)} onSaved={table.reload} />}
        </AdminPage>
    );
};

const DayDialog = ({ row, day, date, onClose, onSaved }: Picked & { onClose: () => void; onSaved: () => void }) => {
    const [tab, setTab] = useState<'edit' | 'teams'>('edit');
    const [form, setForm] = useState({
        // Leave and half days have to be turned into present or absent on purpose
        status: ['Present', 'Absent'].includes(day?.status || '') ? day!.status : '',
        check_in: (day?.check_in || (day?.status === 'Present' ? '' : row.shift_info?.checkin) || '').slice(0, 5),
        check_out: (day?.check_out || (day?.check_in ? '' : row.shift_info?.checkout) || '').slice(0, 5),
        hours: day?.worked_hours ? String(day.worked_hours) : '',
        remarks: day?.remarks && day.remarks !== 'No attendance record' ? day.remarks : '',
    });
    const [saving, setSaving] = useState(false);
    const [teams, setTeams] = useState<Summary | null | 'loading'>('loading');
    const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
    const look = lookOf(day, date);

    useEffect(() => {
        if (tab !== 'teams') return;
        const controller = new AbortController();
        apiRequest<Summary>('/employee/presence-summary/', { params: { date, employee_code: row.employee_id }, signal: controller.signal })
            .then(setTeams)
            .catch((e) => e.name !== 'AbortError' && setTeams(null));
        return () => controller.abort();
    }, [tab, date, row.employee_id]);

    const post = async (body: Record<string, unknown>, done: string) => {
        setSaving(true);
        try {
            await apiRequest(ENDPOINT, { method: 'POST', body: { employee_id: row.employee_id, date, ...body } });
            notifySuccess(done);
            onSaved();
            onClose();
        } catch (e: any) {
            notifyError(e.message, 'Attendance was not saved');
        } finally {
            setSaving(false);
        }
    };
    const save = (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.status) return notifyError('Choose present or absent first.', 'No status chosen');
        const present = form.status === 'Present';
        post({ status: form.status, check_in: present ? form.check_in : null, check_out: present ? form.check_out || null : null, working_hours: present && form.hours !== '' ? Number(form.hours) : undefined, remarks: form.remarks.trim() }, 'Attendance updated');
    };

    return (
        <MasterModal open onClose={onClose} title={row.employee_name} description={`${weekday(date)}, ${formatDate(date)}`} icon={<Avatar name={row.employee_name} />}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 pb-4 pt-1 sm:px-7">
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    <Badge tone={look.tone}>{look.label}</Badge>
                    {day?.leave_type && <span>{day.leave_type}</span>}
                    {day?.is_late && <Badge tone="warning">Late by {day.late_by_minutes} min</Badge>}
                    {!!day?.overtime_hours && <span>{day.overtime_hours} hours overtime</span>}
                </div>
                <Segmented
                    label="Show"
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: 'edit', label: 'Correct' },
                        { value: 'teams', label: 'Teams activity' },
                    ]}
                />
            </div>
            {tab === 'teams' ? (
                teams && teams !== 'loading' && (teams.statuses?.length || teams.timeline?.length || teams.sessions?.length) ? (
                    <PresenceDetailsBody s={teams} />
                ) : (
                    <p className="px-6 py-16 text-center text-sm text-slate-500">{teams === 'loading' ? 'Loading Teams activity…' : 'Teams recorded no activity on this day.'}</p>
                )
            ) : (
                <form onSubmit={save} className="master-form">
                    <ModalBody>
                        <div className="space-y-5">
                            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Status">
                                {['Present', 'Absent'].map((s) => (
                                    <button key={s} type="button" aria-pressed={form.status === s} onClick={() => set({ status: s })} className={`min-h-[48px] rounded-xl border text-sm font-bold transition-colors ${MASTER_FOCUS} ${form.status === s ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}>
                                        {s}
                                    </button>
                                ))}
                            </div>
                            {form.status === 'Present' && (
                                <FormGrid>
                                    <FormField label="Checked in" htmlFor="in" required>
                                        <input id="in" type="time" className="form-input" required value={form.check_in} onChange={(e) => set({ check_in: e.target.value })} />
                                    </FormField>
                                    <FormField label="Checked out" htmlFor="out" hint={form.check_out && form.check_out < form.check_in ? 'This is the next morning.' : date === today() ? 'Leave empty if they are still working.' : undefined}>
                                        <input id="out" type="time" className="form-input" value={form.check_out} onChange={(e) => set({ check_out: e.target.value })} />
                                    </FormField>
                                    <FormField label="Hours worked" htmlFor="hours" wide hint="Leave empty to count from check in to check out.">
                                        <input id="hours" type="number" className="form-input" min={0} max={24} step="any" value={form.hours} onChange={(e) => set({ hours: e.target.value })} />
                                    </FormField>
                                </FormGrid>
                            )}
                            <FormField label="Reason for the change" htmlFor="remarks">
                                <textarea id="remarks" className="form-textarea min-h-[80px]" value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} />
                            </FormField>
                            <p className="text-[13px] text-slate-600">
                                {day?.source === 'admin' ? 'This day was corrected by an admin. Teams no longer changes it.' : day?.source === 'teams' ? 'These times come from Teams. Your correction replaces them for this day.' : ''}
                                {row.shift_info?.checkin && ` Their shift is ${row.shift_info.checkin.slice(0, 5)} to ${(row.shift_info.checkout || '').slice(0, 5)}.`}
                            </p>
                        </div>
                    </ModalBody>
                    <ModalFooter
                        start={
                            day?.source === 'admin' ? (
                                <Button variant="outline" disabled={saving} onClick={() => post({ reset: true }, 'Teams times restored')}>
                                    Use Teams times
                                </Button>
                            ) : undefined
                        }
                    >
                        <Button variant="secondary" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            Save changes
                        </Button>
                    </ModalFooter>
                </form>
            )}
        </MasterModal>
    );
};

export default AdminAttendanceLogs;
