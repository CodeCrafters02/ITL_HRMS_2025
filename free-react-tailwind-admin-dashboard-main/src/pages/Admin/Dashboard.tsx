import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { setPageTitle } from '../../store/themeConfigSlice';
import { localISO } from '../../utils/dates';
import { Greeting } from '../../components/Common/Greeting';
import { apiRequest, Avatar, Button, EmptyState, masterButton, MASTER_CARD, MASTER_FOCUS, SectionCard } from '../../components/Master';
import CompanyMicrosoftCalendar from '../../components/Calendar/CompanyMicrosoftCalendar';
import OutlookInboxWidget from '../../components/Outlook/OutlookInboxWidget';
import IconRefresh from '../../components/Icon/IconRefresh';

type Counts = { total: number; present: number; absent: number; leave: number; holiday: number; weekly_off: number; not_in: number; late: number };

interface DashboardData {
    department_count: number;
    employee_overview: { total: number; active: number; inactive: number; new_joinees: number; exits_this_month: number };
    upcoming_birthdays: { name: string; date_of_birth: string }[];
    attendance_snapshot: Counts;
    attendance_trend: (Counts & { date: string })[];
    pending: { leave: number; wfh: number; seats: number; rooms: number; registrations: number; assets: number };
    departments: { id: number; department_name: string; people: number }[];
    birthday_message: string | null;
}

interface CalendarEvent {
    id: number;
    name: string;
    date: string;
    is_holiday: boolean;
}

/** Order is the order in the bars, from working to not working */
const STATES = [
    { key: 'present', label: 'Present', dot: 'bg-emerald-500' },
    { key: 'leave', label: 'On leave', dot: 'bg-amber-400' },
    { key: 'absent', label: 'Absent', dot: 'bg-rose-500' },
    { key: 'not_in', label: 'Not in yet', dot: 'bg-sky-300' },
    { key: 'holiday', label: 'Holiday', dot: 'bg-violet-400' },
    { key: 'weekly_off', label: 'Weekly off', dot: 'bg-slate-300' },
] as const;

const APPROVALS = [
    { key: 'leave', one: 'leave request', many: 'leave requests', to: '/admin/leave-approval' },
    { key: 'wfh', one: 'work from home request', many: 'work from home requests', to: '/admin/wfh-management' },
    { key: 'registrations', one: 'registration request', many: 'registration requests', to: '/admin/registration-requests' },
    { key: 'seats', one: 'seat booking', many: 'seat bookings', to: '/admin/seat-approvals' },
    { key: 'rooms', one: 'room booking', many: 'room bookings', to: '/admin/conference-room/approval' },
    { key: 'assets', one: 'asset request', many: 'asset requests', to: '/admin/assets-inventory' },
] as const;

const asDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);
const dayMonth = (iso: string) => asDate(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const daysUntil = (iso: string) => {
    const n = Math.round((asDate(iso).getTime() - asDate(localISO()).getTime()) / 86_400_000);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const CardLink = ({ to, children }: { to: string; children: ReactNode }) => (
    <Link to={to} className={`-my-1 inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-bold text-brand hover:bg-brand/10 ${MASTER_FOCUS}`}>
        {children}
    </Link>
);

const Loading = ({ rows = 4 }: { rows?: number }) => (
    <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />
        ))}
    </div>
);

/** Seven days as stacked columns; a day opens in Attendance details */
const WeekChart = ({ days }: { days: DashboardData['attendance_trend'] }) => (
    <ul className="flex h-44 gap-2 sm:gap-3">
        {days.map((d, i) => {
            const today = i === days.length - 1;
            const parts = STATES.filter((s) => d[s.key] > 0);
            const summary = parts.map((s) => `${s.label} ${d[s.key]}`).join(', ');
            const name = asDate(d.date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
            return (
                <li key={d.date} className="min-w-0 flex-1">
                    <Link to={`/admin/attendance-details?date=${d.date}`} title={`${name}: ${summary || 'no data'}`} aria-label={`${name}: ${summary || 'no data'}`} className={`group flex h-full flex-col rounded-xl ${MASTER_FOCUS}`}>
                        <span className="flex w-full flex-1 flex-col-reverse gap-0.5 overflow-hidden rounded-xl bg-slate-100 transition-opacity group-hover:opacity-80">
                            {parts.map((s) => (
                                <span key={s.key} className={`w-full ${s.dot}`} style={{ flexGrow: d[s.key], flexBasis: 0 }} />
                            ))}
                        </span>
                        <span className={`mt-2 text-center text-xs font-semibold ${today ? 'text-brand' : 'text-slate-500'}`}>{today ? 'Today' : asDate(d.date).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                    </Link>
                </li>
            );
        })}
    </ul>
);

const AdminDashboard = () => {
    const dispatch = useDispatch();
    const [data, setData] = useState<DashboardData | null>(null);
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = useCallback(() => {
        setLoading(true);
        setError('');
        apiRequest<DashboardData>('/app/admin-dashboard/')
            .then(setData)
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
        // The rest of the page still works when the calendar cannot be read
        apiRequest<any>('/app/calendar-events/')
            .then((res) => {
                const today = localISO();
                setEvents(((Array.isArray(res) ? res : res?.results || []) as CalendarEvent[]).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)));
            })
            .catch(() => undefined);
    }, []);

    useEffect(() => {
        dispatch(setPageTitle('Dashboard'));
        load();
    }, [dispatch, load]);

    useEffect(() => {
        if (!data?.birthday_message || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        confetti({ particleCount: 120, spread: 90, startVelocity: 38, origin: { x: 0.3, y: 0.35 } });
    }, [data?.birthday_message]);

    const today = data?.attendance_snapshot;
    const waiting = useMemo(() => (data ? APPROVALS.filter((a) => data.pending[a.key] > 0) : []), [data]);
    const waitingTotal = data ? APPROVALS.reduce((n, a) => n + data.pending[a.key], 0) : 0;
    const biggest = Math.max(1, ...(data?.departments ?? []).map((d) => d.people));

    const headline = () => {
        if (!data || !today) return 'Loading today’s figures…';
        if (data.birthday_message) return data.birthday_message;
        if (!today.total) return 'Add your first employees to see attendance, leave and birthdays here.';
        if (today.holiday === today.total) return 'Today is a company holiday.';
        if (today.weekly_off === today.total) return 'Today is a weekly off for everyone.';
        return `${today.present} of ${today.total} people are in today${today.late ? `, ${today.late} of them late` : ''}. ${today.leave ? `${plural(today.leave, 'person is', 'people are')} on leave.` : 'Nobody is on leave.'}`;
    };

    if (error && !data)
        return (
            <div className={MASTER_CARD}>
                <EmptyState title="The dashboard could not be loaded" description={error} action={<Button onClick={load}>Try again</Button>} />
            </div>
        );

    return (
        <div className="space-y-4 sm:space-y-6">
            <Greeting
                actions={
                    <>
                        <Link to="/admin/employee-register" className={`${masterButton()} max-sm:flex-1`}>
                            Open employee register
                        </Link>
                        <Button variant="secondary" onClick={load} disabled={loading} className="max-sm:flex-1">
                            <IconRefresh className={`h-4 w-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                            Refresh
                        </Button>
                    </>
                }
            >
                {headline()}
            </Greeting>

            {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">Could not refresh: {error} The figures below are from earlier.</p>}

            <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                <SectionCard title="Attendance this week" description="Select a day to see who was in." action={<CardLink to="/admin/attendance-details">Attendance details</CardLink>} className="xl:col-span-2">
                    {!data || !today ? (
                        <Loading />
                    ) : (
                        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_220px]">
                            <WeekChart days={data.attendance_trend} />
                            <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-2.5 md:grid-cols-1" aria-label="Today">
                                {STATES.filter((s) => today[s.key] > 0 || ['present', 'leave', 'absent', 'not_in'].includes(s.key)).map((s) => (
                                    <div key={s.key} className="flex items-center justify-between gap-3 text-sm">
                                        <dt className="flex items-center gap-2.5 text-slate-600">
                                            <span className={`h-2.5 w-2.5 rounded-full ${s.dot}`} aria-hidden="true" />
                                            {s.label}
                                        </dt>
                                        <dd className="text-base font-extrabold tabular-nums text-slate-900">{today[s.key]}</dd>
                                    </div>
                                ))}
                                {today.late > 0 && <p className="col-span-2 border-t border-slate-100 pt-2.5 text-[13px] text-slate-500 md:col-span-1">{plural(today.late, 'person', 'people')} came in late today</p>}
                            </dl>
                        </div>
                    )}
                </SectionCard>

                <SectionCard title="Waiting for you" description={data ? (waitingTotal ? `${plural(waitingTotal, 'request needs', 'requests need')} a decision` : undefined) : ' '}>
                    {!data ? (
                        <Loading rows={3} />
                    ) : waiting.length ? (
                        <ul className="-mx-2 space-y-1">
                            {waiting.map((a) => (
                                <li key={a.key}>
                                    <Link to={a.to} className={`flex min-h-[48px] items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-brand-50 ${MASTER_FOCUS}`}>
                                        <span className="flex h-9 min-w-[2.25rem] items-center justify-center rounded-xl bg-amber-50 px-2 text-sm font-extrabold tabular-nums text-amber-800">{data.pending[a.key]}</span>
                                        <span className="text-sm font-semibold text-slate-800 first-letter:uppercase">{data.pending[a.key] === 1 ? a.one : a.many}</span>
                                        <span className="ml-auto text-[13px] font-bold text-brand">Review</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="py-6 text-center">
                            <p className="font-bold text-slate-900">You are all caught up</p>
                            <p className="mt-1 text-sm text-slate-500">New leave, seat, room and asset requests will show here.</p>
                        </div>
                    )}
                </SectionCard>
            </div>

            <div className="grid gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
                <SectionCard title="Workforce" action={<CardLink to="/admin/employee-register">View register</CardLink>}>
                    {!data ? (
                        <Loading />
                    ) : (
                        <>
                            <p className="flex items-baseline gap-2">
                                <span className="text-4xl font-extrabold tracking-[-0.03em] tabular-nums text-slate-900">{data.employee_overview.active}</span>
                                <span className="text-sm text-slate-600">active employees</span>
                            </p>
                            <dl className="mt-5 divide-y divide-slate-100 text-sm">
                                {[
                                    ['Joined this month', data.employee_overview.new_joinees],
                                    ['Left this month', data.employee_overview.exits_this_month],
                                    ['Inactive accounts', data.employee_overview.inactive],
                                ].map(([label, n]) => (
                                    <div key={label} className="flex justify-between py-2.5">
                                        <dt className="text-slate-600">{label}</dt>
                                        <dd className="font-bold tabular-nums text-slate-900">{n}</dd>
                                    </div>
                                ))}
                            </dl>
                        </>
                    )}
                </SectionCard>

                <SectionCard title="Departments" action={<CardLink to="/admin/branch-mgt/department">Manage</CardLink>}>
                    {!data ? (
                        <Loading />
                    ) : data.departments.length ? (
                        <ul className="space-y-3.5">
                            {data.departments.slice(0, 5).map((d) => (
                                <li key={d.id}>
                                    <div className="flex justify-between gap-3 text-sm">
                                        <span className="truncate font-semibold text-slate-800">{d.department_name}</span>
                                        <span className="shrink-0 tabular-nums text-slate-500">{plural(d.people, 'person', 'people')}</span>
                                    </div>
                                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                                        <div className="h-full rounded-full bg-brand" style={{ width: `${(d.people / biggest) * 100}%` }} />
                                    </div>
                                </li>
                            ))}
                            {data.department_count > 5 && <li className="text-[13px] text-slate-500">and {plural(data.department_count - 5, 'other department', 'other departments')}</li>}
                        </ul>
                    ) : (
                        <p className="py-6 text-center text-sm text-slate-500">No departments yet. Add one to group your employees.</p>
                    )}
                </SectionCard>

                <SectionCard title="Coming up" action={<CardLink to="/admin/calendar">Open calendar</CardLink>} className="md:col-span-2 xl:col-span-1">
                    {!data ? (
                        <Loading />
                    ) : events.length || data.upcoming_birthdays.length ? (
                        <ul className="space-y-3">
                            {events.slice(0, 3).map((e) => (
                                <li key={`e${e.id}`} className="flex items-center gap-3">
                                    <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl leading-none ${e.is_holiday ? 'bg-amber-50 text-amber-800' : 'bg-brand/10 text-brand'}`}>
                                        <span className="text-base font-extrabold">{asDate(e.date).getDate()}</span>
                                        <span className="mt-0.5 text-xs">{asDate(e.date).toLocaleDateString('en-IN', { month: 'short' }).slice(0, 3)}</span>
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold text-slate-900">{e.name}</span>
                                        <span className="block text-[13px] text-slate-500">
                                            {daysUntil(e.date)}
                                            {e.is_holiday && ', holiday'}
                                        </span>
                                    </span>
                                </li>
                            ))}
                            {data.upcoming_birthdays.slice(0, 3).map((b) => (
                                <li key={`${b.name}${b.date_of_birth}`} className="flex items-center gap-3">
                                    <Avatar name={b.name} />
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-semibold text-slate-900">{b.name}</span>
                                        <span className="block text-[13px] text-slate-500">Birthday on {dayMonth(b.date_of_birth)}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="py-6 text-center text-sm text-slate-500">No events, holidays or birthdays coming up.</p>
                    )}
                </SectionCard>
            </div>

            <div className="grid items-stretch gap-4 sm:gap-6 lg:grid-cols-2">
                <SectionCard title="Outlook calendar" action={<CardLink to="/admin/calendar">Open calendar</CardLink>}>
                    <CompanyMicrosoftCalendar variant="widget" />
                </SectionCard>
                <OutlookInboxWidget className="h-full !rounded-3xl" maxHeight="max-h-[460px]" showLoggedInUser={false} />
            </div>
        </div>
    );
};

export default AdminDashboard;
