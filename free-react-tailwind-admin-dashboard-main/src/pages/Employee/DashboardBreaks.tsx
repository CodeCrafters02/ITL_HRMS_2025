import { useEffect, useRef, useState } from 'react';
import { Button, notifySuccess } from '../../components/Master';

export type ActiveBreak = { type: string | null; break_choice: string | null; break_config_id: number | null; duration_minutes?: number | null; start_time: string };
export type BreakConfig = { id: number; break_choice: string; duration_minutes: number };
const nameOf = (v?: string | null) => {
    const text = (v || 'break').replace(/_/g, ' ').toLowerCase();
    const name = text.charAt(0).toUpperCase() + text.slice(1);
    return /break/.test(text) ? name : `${name} break`;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const alertOnce = (title: string, body: string, tag: string) => typeof Notification !== 'undefined' && Notification.permission === 'granted' && new Notification(title, { body, tag });

/** Start a break, or the time left in the running one */
export const Breaks = ({ active, configs, disabled, busy, onStart, onEnd }: { active: ActiveBreak | null; configs: BreakConfig[]; disabled: boolean; busy: boolean; onStart: (id: number) => void; onEnd: () => void }) => {
    const [now, setNow] = useState(Date.now());
    const told = useRef('');
    const allowed = active?.duration_minutes ?? configs.find((c) => c.id === active?.break_config_id)?.duration_minutes ?? null;
    const started = active?.start_time;
    useEffect(() => {
        if (!started) return;
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, [started]);

    let gone = 0;
    if (started) {
        const [h, m, s] = started.split(':').map(Number);
        const from = new Date(now);
        from.setHours(h, m, s || 0, 0);
        gone = Math.floor((now - from.getTime()) / 1000);
        if (gone < -60) gone += 86_400; // started before midnight
        gone = Math.max(0, gone);
    }
    const left = started && allowed ? allowed * 60 - gone : null;
    useEffect(() => {
        if (left === null) return;
        const step = left <= 0 ? 'over' : left <= 120 ? 'soon' : '';
        const key = `${started}${step}`;
        if (!step || told.current === key) return;
        told.current = key;
        if (step === 'soon') {
            notifySuccess('Your break ends in 2 minutes');
            alertOnce('Your break ends soon', 'About 2 minutes left.', key);
        } else alertOnce('Your break is over', 'End it when you are back.', key);
    }, [left, started]);

    if (active)
        return (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-amber-50 p-4">
                <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-bold text-amber-950">{nameOf(active.type || active.break_choice)}</p>
                    <p className="text-sm text-amber-900" role="timer">
                        {left === null ? `${clock(gone)} so far` : left > 0 ? `${clock(left)} left` : `Over by ${clock(-left)}`}
                    </p>
                </div>
                <Button loading={busy} disabled={disabled} onClick={onEnd}>
                    End break
                </Button>
            </div>
        );
    const options = configs.filter((c) => c.break_choice !== 'dont_disturb').sort((a, b) => a.break_choice.localeCompare(b.break_choice) || a.duration_minutes - b.duration_minutes);
    if (!options.length) return null;
    return (
        <div>
            <h3 className="text-sm font-bold text-slate-900">Take a break</h3>
            <div className="mt-2 flex flex-wrap gap-2">
                {options.map((c) => (
                    <Button
                        key={c.id}
                        size="sm"
                        variant="outline"
                        disabled={disabled || busy}
                        onClick={() => {
                            if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => undefined);
                            onStart(c.id);
                        }}
                    >
                        {`${nameOf(c.break_choice)}${c.duration_minutes ? `, ${c.duration_minutes} min` : ''}`}
                    </Button>
                ))}
            </div>
        </div>
    );
};
