import { useMemo, useState } from 'react';
import { AdminPage, Badge, Button, DetailGrid, MasterModal, ModalBody, SectionCard, Tone, usePage } from '../../../components/Master';
import { clock } from '../../../components/MyWork';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import { formatMinutes, localISO, nextDayNote, toMinutes } from '../../../utils/dates';
import { PresenceDetailsBody, type Summary } from '../PresenceCard';
import type { AttendanceDayRecord, AttendanceHistoryResponse } from './api';

type Day = AttendanceDayRecord & { is_holiday?: boolean; holiday_name?: string | null };
const STATUS: Record<string, { label: string; tone: Tone; dot: string }> = {
    present: { label: 'Present', tone: 'success', dot: 'bg-emerald-600' },
    checked_in: { label: 'Working', tone: 'info', dot: 'bg-sky-600' },
    half_day: { label: 'Half day', tone: 'warning', dot: 'bg-amber-500' },
    absent: { label: 'Absent', tone: 'danger', dot: 'bg-rose-600' },
    leave: { label: 'Leave', tone: 'violet', dot: 'bg-violet-600' },
    holiday: { label: 'Holiday', tone: 'primary', dot: 'bg-brand' },
    weekend: { label: 'Weekly off', tone: 'neutral', dot: 'bg-slate-400' },
};
const statusOf = (d?: Day) => (d ? STATUS[(d.is_holiday && ['weekend', 'absent', 'no_data'].includes(d.status) ? 'holiday' : d.status) as string] : undefined);
const hoursOf = (v?: number | '-') => (typeof v === 'number' && v > 0 ? formatMinutes(Math.round(v * 60)) : '');
const time = (v?: string) => (v && v !== '-' ? v : '');
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const AttendanceHistory = () => {
    usePage('Attendance');
    const now = new Date();
    const [month, setMonth] = useState({ m: now.getMonth() + 1, y: now.getFullYear() });
    const [openDate, setOpenDate] = useState<string | null>(null);
    const history = useFetch<AttendanceHistoryResponse | null>(`/employee/attendance-history/?month=${month.m}&year=${month.y}&page_size=100`, null);
    const data = history.data;
    const days = useMemo(() => new Map(((data?.monthly_data || []) as Day[]).map((d) => [d.date, d])), [data]);
    const move = (n: number) => {
        const d = new Date(month.y, month.m - 1 + n, 1);
        setMonth({ m: d.getMonth() + 1, y: d.getFullYear() });
    };
    const isNow = month.m === now.getMonth() + 1 && month.y === now.getFullYear();
    const blanks = new Date(month.y, month.m - 1, 1).getDay();
    const cells = Array.from({ length: new Date(month.y, month.m, 0).getDate() }, (_, i) => `${month.y}-${String(month.m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);
    const title = new Date(month.y, month.m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const sum = data?.summary;
    const years = [...new Set([...(data?.years || []), month.y])].sort((a, b) => b - a);
    const SELECT = 'form-select h-11 w-full rounded-xl border-slate-200 py-0 pl-3.5 pr-9 text-sm font-semibold sm:h-10';

    return (
        <AdminPage description="Your working days, hours and times. Select a day to see more.">
            {sum && (
                <dl className="grid grid-cols-3 gap-2.5 sm:gap-4 xl:grid-cols-6">
                    {[
                        ['Working days', sum.working_days],
                        ['Present', sum.present],
                        ['Half days', sum.half_day],
                        ['Leave', sum.leave],
                        ['Absent', sum.absent],
                        ['Late', sum.late],
                    ].map(([k, v]) => (
                        <div key={k} className="flex min-w-0 flex-col-reverse justify-end rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4">
                            <dt className="text-[13px] text-slate-600">{k}</dt>
                            <dd className="text-2xl font-extrabold tabular-nums text-slate-900">{v}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <SectionCard>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-900" aria-live="polite">
                        {title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => move(-1)}>
                            Earlier
                        </Button>
                        <div className="grid min-w-0 flex-1 grid-cols-[3fr_2fr] gap-2 max-sm:order-last max-sm:basis-full sm:w-64">
                            <select aria-label="Month" className={SELECT} value={month.m} onChange={(e) => setMonth({ ...month, m: Number(e.target.value) })}>
                                {Array.from({ length: 12 }, (_, i) => (
                                    <option key={i} value={i + 1} disabled={month.y === now.getFullYear() && i > now.getMonth()}>
                                        {new Date(2000, i, 1).toLocaleDateString('en-IN', { month: 'long' })}
                                    </option>
                                ))}
                            </select>
                            <select aria-label="Year" className={SELECT} value={month.y} onChange={(e) => setMonth({ y: Number(e.target.value), m: Number(e.target.value) === now.getFullYear() ? Math.min(month.m, now.getMonth() + 1) : month.m })}>
                                {years.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <Button size="sm" variant="secondary" disabled={isNow} onClick={() => move(1)}>
                            Later
                        </Button>
                    </div>
                </div>
                {history.error ? (
                    <LoadError message={history.error} onRetry={history.reload} />
                ) : !data ? (
                    <div className="mt-5">
                        <Loading rows={6} />
                    </div>
                ) : (
                    <div className={`mt-5 ${history.loading ? 'opacity-50' : ''}`} aria-busy={history.loading}>
                        <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[13px] font-semibold text-slate-600 sm:gap-2" aria-hidden="true">
                            {NAMES.map((n) => (
                                <span key={n}>{n}</span>
                            ))}
                        </div>
                        <ul className="grid grid-cols-7 gap-1 sm:gap-2">
                            {cells.map((iso, i) => {
                                const d = days.get(iso);
                                const s = statusOf(d);
                                const today = iso === localISO();
                                const label = new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
                                return (
                                    <li key={iso} style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}>
                                        <button
                                            type="button"
                                            disabled={!d || iso > localISO()}
                                            onClick={() => setOpenDate(iso)}
                                            aria-label={`${label}${s ? `, ${s.label}` : ''}${hoursOf(d?.total_hours) ? `, ${hoursOf(d?.total_hours)}` : ''}${d?.is_late ? ', late' : ''}`}
                                            className={`flex min-h-[60px] w-full flex-col rounded-xl border p-1.5 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 enabled:hover:border-brand disabled:cursor-default sm:min-h-[104px] sm:p-2.5 ${today ? 'border-brand bg-brand/[0.05]' : 'border-slate-200 bg-white'}`}
                                        >
                                            <span className="flex w-full items-center justify-between gap-1">
                                                <span className={`text-sm font-bold ${iso > localISO() ? 'text-slate-500' : 'text-slate-900'}`}>{i + 1}</span>
                                                {s && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.dot}`} />}
                                            </span>
                                            {s && <span className="mt-1 hidden w-full truncate text-xs font-semibold text-slate-700 sm:block">{d?.holiday_name || s.label}</span>}
                                            {hoursOf(d?.total_hours) && <span className="mt-auto hidden text-[13px] font-bold text-slate-900 sm:block">{hoursOf(d?.total_hours)}</span>}
                                            {d?.is_late && <span className="hidden text-xs font-semibold text-rose-700 sm:block">Late</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-slate-600">
                            {Object.values(STATUS).map((s) => (
                                <li key={s.label} className="flex items-center gap-2">
                                    <span className={`h-2.5 w-2.5 rounded-full ${s.dot}`} />
                                    {s.label}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </SectionCard>
            {openDate && days.get(openDate) && <DayDetails day={days.get(openDate)!} onClose={() => setOpenDate(null)} />}
        </AdminPage>
    );
};

const DayDetails = ({ day, onClose }: { day: Day; onClose: () => void }) => {
    const teams = useFetch<Summary | null>(`/employee/presence-summary/?date=${day.date}`, null);
    const s = statusOf(day);
    const rows: [string, string][] = [
        ['In', time(day.check_in) ? clock(time(day.check_in)) + nextDayNote(day.check_in_next_day) : 'Not recorded'],
        ['Out', time(day.check_out) ? clock(time(day.check_out)) + nextDayNote(day.check_out_next_day) : 'Not recorded'],
        ['Worked', hoursOf(day.total_hours) || '0m'],
        ['Breaks', /[1-9]/.test(day.break_time || '') ? day.break_time : 'None'],
        ['Overtime', hoursOf(day.overtime_hours) || 'None'],
        ['Shift', time(day.shift)?.replace(/(\d{2}:\d{2}):\d{2}/g, (_, t) => clock(t)).replace(' - ', ' to ') || 'No shift'],
        ...(day.is_late && day.late_duration ? ([['Late by', formatMinutes(toMinutes(day.late_duration)) || day.late_duration]] as [string, string][]) : []),
    ];
    return (
        <MasterModal open onClose={onClose} dismissible title={new Date(`${day.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
            <ModalBody>
                <div className="mb-4 flex flex-wrap gap-2">
                    {s && <Badge tone={s.tone}>{s.label}</Badge>}
                    {day.holiday_name && <span className="text-sm font-semibold text-slate-800">{day.holiday_name}</span>}
                    {day.source === 'teams' && <span className="text-sm text-slate-600">Measured by Teams</span>}
                </div>
                <DetailGrid items={rows} />
            </ModalBody>
            {!!(teams.data?.timeline?.length || teams.data?.sessions?.length) && (
                <div className="border-t border-slate-100">
                    <PresenceDetailsBody s={{ ...teams.data!, current: null }} />
                </div>
            )}
        </MasterModal>
    );
};

export default AttendanceHistory;
