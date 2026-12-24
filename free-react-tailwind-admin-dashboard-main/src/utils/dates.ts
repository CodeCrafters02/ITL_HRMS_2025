/** Local calendar day as YYYY-MM-DD. `toISOString()` gives the UTC day, which is yesterday in India until 5:30 am. */
export const localISO = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "09:00:00" as "9:00 am" */
export const formatTime = (value?: string | null) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(value || '');
    if (!m) return value || '';
    const h = Number(m[1]);
    return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
};

/** Added to a time that falls on the morning after the shift began */
export const nextDayNote = (next?: boolean) => (next ? ', next day' : '');

/** The day after today, or after `iso`, as YYYY-MM-DD */
export const nextDay = (iso?: string | null) => {
    const d = iso ? new Date(`${iso.slice(0, 10)}T00:00:00`) : new Date();
    d.setDate(d.getDate() + 1);
    return localISO(d);
};

/** Django duration ("08:30:00", "1 02:00:00" or seconds) in minutes. Null when there is none. */
export const toMinutes = (value?: string | number | null): number | null => {
    if (value === null || value === undefined || value === '' || value === '--') return null;
    const m = /^(?:(\d+) (?:days?, )?)?(\d+):(\d{2})/.exec(String(value));
    if (m) return Number(m[1] || 0) * 1440 + Number(m[2]) * 60 + Number(m[3]);
    const seconds = Number(value);
    return Number.isFinite(seconds) ? Math.round(seconds / 60) : null;
};

/** 510 as "8h 30m" */
export const formatMinutes = (mins: number | null) => (mins === null ? '' : [Math.floor(mins / 60) && `${Math.floor(mins / 60)}h`, mins % 60 && `${mins % 60}m`].filter(Boolean).join(' ') || '0m');

/** 510 as "08:30:00" */
export const toDuration = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00`;
