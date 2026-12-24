import { useEffect, useState } from 'react';
import { apiRequest, Button, MasterModal } from '../../components/Master';

type Row = { status: string; label: string; seconds: number };
export type Summary = {
    locked?: { checkin: boolean; checkout: boolean };
    punch?: { in: string | null; out: string | null; live: boolean };
    current: {
        availability: string;
        activity: string;
        since: string | null;
        label?: string | null;
        key?: string | null;
        out_of_office?: boolean;
        ooo_message?: string;
    } | null;
    day?: { type: string; label: string; detail: string };
    attendance: { check_in: string | null; check_out: string | null; source: string } | null;
    working: { label: string; seconds: number } | null;
    overtime: { label: string; seconds: number } | null;
    statuses: Row[];
    sessions: { start: string; end: string }[];
    shift?: {
        assigned: boolean;
        type?: string;
        start?: string;
        end?: string;
        working?: { label: string; seconds?: number };
        outside?: { label: string };
        full_day?: { label: string };
    };
    timeline?: { status: string; start: string; end: string; label: string }[];
};

const COLORS: Record<string, string> = {
    Available: '#00ab55', AvailableIdle: '#00ab55', Busy: '#e7515a', BusyIdle: '#e7515a', DoNotDisturb: '#e7515a',
    Away: '#e2a03f', BeRightBack: '#e2a03f', Offline: '#888ea8',
};

export const Dot = ({ c }: { c: string }) => (
    <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: COLORS[c] || '#888ea8' }} />
);

export const PresenceDetailsBody = ({ s }: { s: Summary }) => (
        <div className="p-5 space-y-5">
            {s.day && s.day.type !== 'working' && s.day.type !== 'half_day_leave' && (
                <p className="rounded-lg bg-amber-50 text-amber-900 text-xs font-semibold px-3 py-2">
                    {s.day.label}{s.day.detail ? ` (${s.day.detail})` : ''}: all time worked today counts as overtime.
                </p>
            )}
            {s.current?.out_of_office && (
                <p className="rounded-lg bg-violet-50 text-violet-900 text-xs px-3 py-2">
                    <b>Out of office</b>
                    {s.current.ooo_message ? `: ${s.current.ooo_message}` : ''}
                </p>
            )}
            <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-gray-100 py-3">
                    <p className="text-xs font-semibold text-slate-600">Working</p>
                    <p className="text-lg font-extrabold">{s.working?.label || '0h 00m'}</p>
                </div>
                <div className="rounded-xl bg-gray-100 py-3">
                    <p className="text-xs font-semibold text-slate-600">Overtime</p>
                    <p className="text-lg font-extrabold">{s.overtime?.label || '0h 00m'}</p>
                </div>
                <div className="rounded-xl bg-gray-100 py-3">
                    <p className="text-xs font-semibold text-slate-600">Punch</p>
                    <p className="text-sm font-bold mt-1.5">
                        {s.punch?.in || 'None'} / {s.punch?.live ? 'Live' : s.punch?.out || 'None'}
                    </p>
                </div>
            </div>

            {s.shift && (
                <section className="rounded-xl border border-gray-200 p-3">
                    <h4 className="text-sm font-bold text-slate-900 mb-2">Shift</h4>
                    {s.shift.assigned ? (
                        <div className="space-y-1.5 text-sm">
                            <div className="flex justify-between">
                                <span>{s.shift.type || 'Shift'}</span>
                                <b>{s.shift.start} – {s.shift.end}</b>
                            </div>
                            <div className="flex justify-between">
                                <span>Working hours in shift</span>
                                <b>{s.shift.working?.label}</b>
                            </div>
                            <div className="flex justify-between">
                                <span>Outside shift timings</span>
                                <b>{s.shift.outside?.label}</b>
                            </div>
                            <div className="flex justify-between text-gray-500">
                                <span>Expected per day</span>
                                <span>{s.shift.full_day?.label}</span>
                            </div>
                        </div>
                    ) : (
                        <p className="text-sm text-amber-600">Not assigned to any shift</p>
                    )}
                </section>
            )}

            {s.statuses.length > 0 && (
                <section>
                    <h4 className="text-sm font-bold text-slate-900 mb-2">Time by status</h4>
                    <div className="space-y-1.5">
                        {s.statuses.map((r) => (
                            <div key={r.status} className="flex items-center justify-between text-sm">
                                <span className="flex items-center gap-2"><Dot c={r.status} /> {r.status}</span>
                                <b>{r.label}</b>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {!!s.timeline?.length && (
                <section>
                    <h4 className="text-sm font-bold text-slate-900 mb-2">Status timeline</h4>
                    <div className="space-y-1.5">
                        {s.timeline.map((t, i) => (
                            <div key={i} className="flex items-center justify-between text-sm">
                                <span className="flex items-center gap-2"><Dot c={t.status} /> {t.status}</span>
                                <span className="text-gray-600">
                                    {t.start} – {t.end} <span className="text-slate-500">({t.label})</span>
                                </span>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {s.sessions.length > 0 && (
                <section>
                    <h4 className="text-sm font-bold text-slate-900 mb-2">Working sessions</h4>
                    <div className="flex flex-wrap gap-2">
                        {s.sessions.map((x, i) => (
                            <span key={i} className="text-xs px-2.5 py-1 rounded-lg bg-gray-100">
                                {x.start} – {x.end}
                            </span>
                        ))}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Working time counts Available, Busy and Do not disturb only.</p>
                </section>
            )}
        </div>
);

/** Today's Teams status in one line; the button opens the whole day. Asks the server again every 15 seconds while the page is visible. */
const PresenceCard = ({ onLoad }: { onLoad?: (s: Summary) => void }) => {
    const [s, setS] = useState<Summary | null>(null);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let stop = false;
        const load = () =>
            !document.hidden &&
            apiRequest<Summary>('/employee/presence-summary/')
                .then((j) => {
                    if (stop) return;
                    setS(j);
                    onLoad?.(j);
                })
                .catch(() => undefined);
        load();
        const t = setInterval(load, 15000);
        document.addEventListener('visibilitychange', load);
        return () => {
            stop = true;
            clearInterval(t);
            document.removeEventListener('visibilitychange', load);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!s || !s.current) return null;
    const label = s.current.label || s.current.availability;
    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-slate-200 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48 text-sm">
                <p className="flex items-center gap-2 font-bold text-slate-900">
                    <Dot c={s.current.availability} /> {label} in Teams
                </p>
                <p className="mt-0.5 break-words text-[13px] text-slate-600">
                    {s.current.since ? `Since ${s.current.since}. ` : ''}
                    {s.current.out_of_office ? `Out of office${s.current.ooo_message ? `: ${s.current.ooo_message}` : ''}` : s.shift && !s.shift.assigned ? 'You have no shift yet.' : ''}
                </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
                See my day
            </Button>
            <MasterModal open={open} onClose={() => setOpen(false)} dismissible title="My day in Teams" description={`${label}${s.current.since ? ` since ${s.current.since}` : ''}`}>
                <PresenceDetailsBody s={s} />
            </MasterModal>
        </div>
    );
};

export default PresenceCard;
