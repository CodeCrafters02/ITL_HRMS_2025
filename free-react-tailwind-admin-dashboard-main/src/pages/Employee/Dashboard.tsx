import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import CompanyMicrosoftCalendar from '../../components/Calendar/CompanyMicrosoftCalendar';
import { Greeting } from '../../components/Common/Greeting';
import { apiRequest, Badge, Button, EmptyState, masterButton, MASTER_CARD, MASTER_FOCUS, Notice, notifyError, notifySuccess, SectionCard, Tone, usePage } from '../../components/Master';
import { clock, count, dateSpan, money, RequestStatus } from '../../components/MyWork';
import { Loading, useFetch } from '../../components/Performance';
import OutlookInboxWidget from '../../components/Outlook/OutlookInboxWidget';
import { formatMinutes, localISO } from '../../utils/dates';
import { ActiveBreak, BreakConfig, Breaks } from './DashboardBreaks';
import { HoursChart } from './DashboardHours';
import { daysLeft } from './LeaveApplication/ApplyLeave';
import { WorkingTime, WorkingTimeInfo } from './WorkingTimeInfo';
import type { LeaveBalance, LeaveRequest } from './LeaveApplication/api';
import PresenceCard, { type Summary } from './PresenceCard';

type DayType = 'holiday' | 'weekly_off' | 'leave' | 'half_day_leave' | 'working';
type Data = {
    checkin_time: string | null;
    checkout_time: string | null;
    is_late: boolean;
    weekly_hours: number;
    active_break: ActiveBreak | null;
    overtime: { hours: number; minutes: number } | null;
    latest_payroll: { amount: number; date: string } | null;
    total_break_minutes_live?: number;
    birthday_message: string | null;
    working_time?: WorkingTime;
    day_info?: { type: DayType; label: string; detail: string };
    day_progress?: { state: string; worked_seconds: number; half_day_seconds: number; full_day_seconds: number; running: boolean };
};
type Fence = { geofence_required: boolean; office_locations: { name: string; latitude: number; longitude: number; radius: number }[] };
type Event = { id: number; name: string; date: string; is_holiday: boolean };
type Coords = { lat: number; lon: number };

const DAY: Record<DayType, { label: string; tone: Tone }> = { working: { label: 'Working day', tone: 'success' }, holiday: { label: 'Holiday', tone: 'info' }, weekly_off: { label: 'Weekly off', tone: 'neutral' }, leave: { label: 'On leave', tone: 'warning' }, half_day_leave: { label: 'Half-day leave', tone: 'warning' } };
const asDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);
const until = (iso: string) => {
    const n = Math.round((asDate(iso).getTime() - asDate(localISO()).getTime()) / 86_400_000);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};
const metres = (a: Coords, b: Coords) => {
    const r = Math.PI / 180;
    const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return 12_742_000 * Math.asin(Math.sqrt(h));
};
const CardLink = ({ to, children }: { to: string; children: ReactNode }) => (
    <Link to={to} className={`-my-1 inline-flex h-11 items-center rounded-lg px-2.5 text-[13px] font-bold text-brand hover:bg-brand/10 sm:h-9 ${MASTER_FOCUS}`}>
        {children}
    </Link>
);

/** Where the person is, and whether that is inside one of the offices. Only asked for when the company needs it. */
const useOffice = (fence: Fence | null) => {
    const [here, setHere] = useState<Coords | null>(null);
    const [error, setError] = useState('');
    const needed = !!fence?.geofence_required && fence.office_locations.length > 0;
    useEffect(() => {
        if (!needed) return;
        if (!navigator.geolocation) return setError('This browser cannot share your location.');
        const id = navigator.geolocation.watchPosition(
            (p) => {
                setHere({ lat: p.coords.latitude, lon: p.coords.longitude });
                setError('');
            },
            (e) => setError(e.code === 1 ? 'Allow location access for this site in your browser, then reload the page.' : 'Your location could not be found. Check that location is switched on.'),
            { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
        );
        return () => navigator.geolocation.clearWatch(id);
    }, [needed]);
    const inside = !needed || (!!here && fence!.office_locations.some((o) => metres(here, { lat: o.latitude, lon: o.longitude }) <= o.radius));
    return { needed, here, error, inside };
};

const useFirstCheckIn = () => {
    const key = `hrms_checkin_intro_ack_${localStorage.getItem('user_id') || ''}`;
    const [open, setOpen] = useState(() => sessionStorage.getItem('hrms_checkin_intro_pulse') === '1' && !localStorage.getItem(key));
    const close = useCallback(() => {
        sessionStorage.removeItem('hrms_checkin_intro_pulse');
        localStorage.setItem(key, '1');
        setOpen(false);
    }, [key]);
    return { open, close };
};

const EmployeeDashboard = () => {
    usePage('Dashboard');
    const [data, setData] = useState<Data | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [presence, setPresence] = useState<Summary | null>(null);
    const [, tick] = useState(0);
    const [loadedAt, setLoadedAt] = useState(Date.now());
    const [presenceAt, setPresenceAt] = useState(Date.now());
    const fence = useFetch<Fence | null>('/employee/geofence-config/', null);
    const breaks = useFetch<BreakConfig[]>('/employee/employee-breaks/', []);
    const events = useFetch<Event[]>('/app/calendar-events/', []);
    const balances = useFetch<LeaveBalance[]>('/employee/leaves-list/?page_size=100', []);
    const leaves = useFetch<LeaveRequest[]>('/employee/employee-leave-create/?page_size=5', []);
    const tasks = useFetch<{ id: number; title: string; deadline: string; status: string }[]>('/employee/my-tasks/?page_size=20', []);
    const office = useOffice(fence.data);
    const intro = useFirstCheckIn();
    const partied = useRef(false);

    const load = useCallback(async () => {
        try {
            const d = await apiRequest<{ dashboard_data: Data }>('/employee/dashboard/');
            setData(d.dashboard_data);
            setLoadedAt(Date.now());
            setError('');
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => {
        load();
        // Keep the figures right when the page stays open all day
        const again = () => !document.hidden && load();
        const slow = setInterval(again, 60_000);
        const fast = setInterval(() => !document.hidden && tick((n) => n + 1), 1000);
        document.addEventListener('visibilitychange', again);
        return () => {
            clearInterval(slow);
            clearInterval(fast);
            document.removeEventListener('visibilitychange', again);
        };
    }, [load]);
    useEffect(() => {
        if (!data?.birthday_message || partied.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        partied.current = true;
        confetti({ particleCount: 120, spread: 90, startVelocity: 38, origin: { x: 0.3, y: 0.35 } });
    }, [data?.birthday_message]);

    const act = async (path: string, body: object, done: string, failed: string) => {
        setBusy(true);
        try {
            await apiRequest(path, { method: 'POST', body: { ...body, lat: office.here?.lat, lon: office.here?.lon } });
            notifySuccess(done);
            intro.close();
        } catch (e: any) {
            notifyError(e.message, failed);
        } finally {
            await load();
            setBusy(false);
        }
    };

    if (!data)
        return error ? (
            <div className={MASTER_CARD}>
                <EmptyState title="The dashboard could not be loaded" description={error} action={<Button onClick={load}>Try again</Button>} />
            </div>
        ) : (
            <SectionCard>
                <Loading rows={6} />
            </SectionCard>
        );

    const day = data.day_progress;
    const teams = !!presence?.locked?.checkin;
    const since = (at: number) => Math.max(0, Math.floor((Date.now() - at) / 1000));
    const seconds = teams && presence?.working ? presence.working.seconds + (presence.punch?.live ? since(presenceAt) : 0) : (day?.worked_seconds || 0) + (day?.running ? since(loadedAt) : 0);
    const worked = Math.floor(seconds / 60);
    const [half, full] = [Math.round((day?.half_day_seconds || 14_400) / 60), Math.round((day?.full_day_seconds || 28_800) / 60)];
    const punchIn = teams ? presence?.punch?.in : data.checkin_time;
    const punchOut = teams ? presence?.punch?.out : data.checkout_time;
    const working = !!punchIn && !punchOut;
    const week = Math.round(data.weekly_hours * 60) + (!teams && data.checkin_time && !data.checkout_time ? worked : 0);
    const kind = DAY[data.day_info?.type || 'working'];
    const off = ['holiday', 'weekly_off', 'leave'].includes(data.day_info?.type || '');
    const state = data.active_break ? 'On a break' : working ? 'Working' : punchOut ? 'Done for today' : off ? 'Day off' : 'Not started';
    const headline = data.birthday_message
        ? data.birthday_message.replace(/\s*\p{Extended_Pictographic}/gu, '')
        : data.active_break
          ? 'You are on a break. End it when you are back.'
          : working
            ? worked >= full
                ? 'You have done a full day. Time to wrap up.'
                : `${formatMinutes(full - worked)} to go for a full day.`
            : punchOut
              ? `You worked ${formatMinutes(worked)} today. See you next time.`
              : off
                ? `Today is ${data.day_info?.type === 'leave' ? 'a leave day' : data.day_info?.type === 'holiday' ? 'a holiday' : 'a weekly off'}${data.day_info?.detail ? `: ${data.day_info.detail}` : ''}.`
                : teams
                  ? 'Your day starts by itself when you are active in Teams.'
                  : 'Check in when you start your day.';
    const openTasks = tasks.data.filter((t) => t.status !== 'done').sort((a, b) => a.deadline.localeCompare(b.deadline));
    const coming = events.data.filter((e) => e.date >= localISO()).sort((a, b) => a.date.localeCompare(b.date));
    const latest = leaves.data[0];
    const left = balances.data.reduce((n, b) => n + daysLeft(b), 0);

    return (
        <div className="space-y-4 sm:space-y-6">
            <Greeting
                actions={
                    <>
                        {!data.checkin_time && !presence?.locked?.checkin && (
                            <Button loading={busy} disabled={!office.inside} onClick={() => act('/employee/checkin/', {}, 'Checked in', 'You are not checked in')} className="max-sm:flex-1">
                                Check in
                            </Button>
                        )}
                        {data.checkin_time && !data.checkout_time && !presence?.locked?.checkout && (
                            <Button loading={busy} disabled={!office.inside} onClick={() => act('/employee/checkout/', {}, 'Checked out', 'You are not checked out')} className="max-sm:flex-1">
                                Check out
                            </Button>
                        )}
                        <Link to="/employee/leave-application" className={`${masterButton('secondary')} max-sm:flex-1`}>
                            Ask for leave
                        </Link>
                    </>
                }
            >
                {headline}
            </Greeting>

            {error && (
                <Notice tone="warning" title="The figures may be out of date" action={<Button size="sm" onClick={load}>Try again</Button>}>
                    {error}
                </Notice>
            )}
            {intro.open && !data.checkin_time && !teams && (
                <Notice tone="info" title="Start here each day" action={<Button size="sm" variant="secondary" onClick={intro.close}>Got it</Button>}>
                    Press Check in when your shift begins and Check out when you finish.
                </Notice>
            )}
            {office.needed && !teams && !office.inside && (
                <Notice tone="warning" title={office.error ? 'We cannot see where you are' : office.here ? 'You are outside the office' : 'Finding your location'}>
                    {office.error || (office.here ? `Check in, check out and breaks work only near ${fence.data!.office_locations.map((o) => o.name).join(' or ')}. To work from home, send a work from home request.` : 'This takes a few seconds.')}
                </Notice>
            )}

            <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                <SectionCard title="Today" action={
                    <span className="flex items-center gap-1">
                        <Badge tone={kind.tone}>{kind.label}</Badge>
                        {data.working_time && <WorkingTimeInfo time={data.working_time} worked={worked} half={half} full={full} breaks={data.total_break_minutes_live || 0} off={off} />}
                    </span>
                } className="xl:col-span-2">
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                            <p>
                                <span className="block text-4xl font-extrabold tabular-nums tracking-[-0.03em] text-slate-900 sm:text-5xl">{formatMinutes(worked)}</span>
                                <span className="mt-1 block text-sm text-slate-600">
                                    worked today, {state.toLowerCase()}
                                    {data.is_late && punchIn ? ', came in late' : ''}
                                </span>
                            </p>
                            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                                {[
                                    ['In', clock(punchIn) || 'Not yet'],
                                    ['Out', clock(punchOut) || 'Not yet'],
                                    ['Breaks', formatMinutes(data.total_break_minutes_live || 0)],
                                    ...(data.overtime ? [['Overtime', formatMinutes(data.overtime.hours * 60 + data.overtime.minutes)]] : []),
                                ].map(([k, v]) => (
                                    <div key={k}>
                                        <dt className="text-slate-600">{k}</dt>
                                        <dd className="text-base font-bold tabular-nums text-slate-900">{v}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                        {!off && (
                            <div>
                                <div role="progressbar" aria-label="Progress to a full day" aria-valuemin={0} aria-valuemax={full} aria-valuenow={Math.min(full, worked)} className="relative h-3 overflow-hidden rounded-full bg-slate-100">
                                    <div className={`h-full rounded-full ${worked >= full ? 'bg-emerald-600' : 'bg-brand'}`} style={{ width: `${Math.min(100, (worked / full) * 100)}%` }} />
                                    <span className="absolute inset-y-0 w-0.5 bg-slate-500" style={{ left: `${Math.min(100, (half / full) * 100)}%` }} aria-hidden="true" />
                                </div>
                                <div className="relative mt-1.5 h-5 text-[13px] text-slate-600">
                                    <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(100, (half / full) * 100)}%` }}>
                                        Half day {formatMinutes(half)}
                                    </span>
                                    <span className="absolute right-0 whitespace-nowrap max-[360px]:hidden">Full {formatMinutes(full)}</span>
                                </div>
                            </div>
                        )}
                        <PresenceCard
                            onLoad={(p) => {
                                setPresence(p);
                                setPresenceAt(Date.now());
                            }}
                        />
                        {data.checkin_time && !data.checkout_time && (
                            <Breaks
                                active={data.active_break}
                                configs={breaks.data}
                                disabled={!office.inside}
                                busy={busy}
                                onStart={(id) => act('/employee/employee-breaks/', { break_config_id: id, action: 'start' }, 'Break started', 'The break did not start')}
                                onEnd={() => act('/employee/employee-breaks/', { action: 'end' }, 'Welcome back', 'The break did not end')}
                            />
                        )}
                    </div>
                </SectionCard>

                <SectionCard title="At a glance">
                    <dl className="divide-y divide-slate-100 text-sm">
                        {(
                            [
                                ['This week', formatMinutes(week), '/employee/attendance-history'],
                                ['Leave left', balances.loading && !balances.data.length ? 'Loading' : count(left, 'day'), '/employee/leave-application'],
                                ['Open tasks', tasks.loading && !tasks.data.length ? 'Loading' : String(openTasks.length), '/employee/my-tasks'],
                                ['Last salary', data.latest_payroll ? money(data.latest_payroll.amount) : 'Not yet', '/employee/my-payslips'],
                            ] as const
                        ).map(([k, v, to]) => (
                            <div key={k} className="relative flex min-h-[48px] items-center justify-between gap-3 py-2">
                                <dt>
                                    <Link to={to} className={`rounded font-semibold text-slate-700 after:absolute after:inset-0 hover:text-brand ${MASTER_FOCUS}`}>
                                        {k}
                                    </Link>
                                </dt>
                                <dd className="text-base font-extrabold tabular-nums text-slate-900">{v}</dd>
                            </div>
                        ))}
                    </dl>
                    {latest && (
                        <div className="mt-3 rounded-2xl bg-slate-50 p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="min-w-0 break-words text-sm font-bold text-slate-900">{latest.leave_type_name}</p>
                                <RequestStatus status={latest.status} />
                            </div>
                            <p className="mt-0.5 text-[13px] text-slate-600">Your latest leave request, {dateSpan(latest.from_date, latest.to_date)}</p>
                        </div>
                    )}
                </SectionCard>
            </div>

            <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                <div className="min-w-0 xl:col-span-2">
                    <HoursChart version={`${data.checkin_time}${data.checkout_time}`} />
                </div>
                <div className="grid min-w-0 content-start gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-1">
                    <SectionCard title="Next tasks" action={<CardLink to="/employee/my-tasks">All tasks</CardLink>}>
                        {tasks.loading ? (
                            <Loading rows={2} />
                        ) : openTasks.length ? (
                            <ul className="space-y-3">
                                {openTasks.slice(0, 3).map((t) => {
                                    const due = t.deadline.slice(0, 10);
                                    return (
                                        <li key={t.id}>
                                            <p className="line-clamp-2 break-words text-sm font-semibold text-slate-900">{t.title}</p>
                                            <p className={`text-[13px] ${due < localISO() ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>{due < localISO() ? 'Overdue' : `Due ${until(due).toLowerCase()}`}</p>
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <p className="py-3 text-sm text-slate-600">Nothing is waiting for you.</p>
                        )}
                    </SectionCard>
                    <SectionCard title="Coming up" action={<CardLink to="/employee/calendar">Calendar</CardLink>}>
                        {events.loading ? (
                            <Loading rows={2} />
                        ) : coming.length ? (
                            <ul className="space-y-3">
                                {coming.slice(0, 3).map((e) => (
                                    <li key={e.id} className="flex items-center gap-3">
                                        <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl leading-none ${e.is_holiday ? 'bg-amber-50 text-amber-800' : 'bg-brand/10 text-brand'}`}>
                                            <span className="text-base font-extrabold">{asDate(e.date).getDate()}</span>
                                            <span className="mt-0.5 text-xs">{asDate(e.date).toLocaleDateString('en-IN', { month: 'short' }).slice(0, 3)}</span>
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-semibold text-slate-900">{e.name}</span>
                                            <span className="block text-[13px] text-slate-600">
                                                {until(e.date)}
                                                {e.is_holiday && ', holiday'}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="py-3 text-sm text-slate-600">No events or holidays coming up.</p>
                        )}
                    </SectionCard>
                </div>
            </div>

            <div className="grid items-stretch gap-4 sm:gap-6 lg:grid-cols-2">
                <SectionCard title="Outlook calendar" action={<CardLink to="/employee/calendar">Open calendar</CardLink>}>
                    <CompanyMicrosoftCalendar variant="widget" />
                </SectionCard>
                <OutlookInboxWidget className="h-full !rounded-3xl" maxHeight="max-h-[460px]" showLoggedInUser={false} />
            </div>
        </div>
    );
};

export default EmployeeDashboard;
