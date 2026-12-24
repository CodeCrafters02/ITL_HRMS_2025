export type TeamsPresenceFields = {
    teams_label?: string | null;
    teams_key?: string | null;
    out_of_office?: boolean;
    ooo_message?: string;
};

const STATUS_TEXT: Record<string, string> = { online: 'Available', busy: 'Busy', dnd: 'Do not disturb', away: 'Away', offline: 'Offline' };

export const statusText = (status?: string | null) => STATUS_TEXT[(status || '').toLowerCase()] || status || 'Offline';

type Tone = 'success' | 'warning' | 'danger' | 'secondary' | 'dark';

const TONES: Record<string, Tone> = {
    online: 'success', available: 'success', availableidle: 'success', available_idle: 'success',
    away: 'warning', berightback: 'warning', be_right_back: 'warning', inactive: 'warning',
    busy: 'danger', busyidle: 'danger', busy_idle: 'danger', dnd: 'danger', donotdisturb: 'danger', do_not_disturb: 'danger',
    in_a_meeting: 'danger', in_a_call: 'danger', in_a_conference_call: 'danger', presenting: 'danger', focusing: 'danger',
    urgent_interruptions_only: 'danger',
    out_of_office: 'secondary',
};

export const presenceTone = (key?: string | null, status?: string | null): Tone =>
    TONES[(key || '').toLowerCase()] || TONES[(status || '').toLowerCase()] || 'dark';

const DOT: Record<Tone, string> = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', secondary: 'bg-secondary', dark: 'bg-dark' };
const BADGE: Record<Tone, string> = {
    success: 'bg-success-light text-success',
    warning: 'bg-warning-light text-warning',
    danger: 'bg-danger-light text-danger',
    secondary: 'bg-secondary-light text-secondary',
    dark: 'bg-dark-light text-white-dark',
};

export const presenceDotClass = (key?: string | null, status?: string | null) => DOT[presenceTone(key, status)];
export const presenceBadgeClass = (key?: string | null, status?: string | null) => BADGE[presenceTone(key, status)];

/** Teams label when known ("In a meeting", "Busy", ...), else the stored status in words. */
export const presenceText = (p?: TeamsPresenceFields | null, status?: string | null) => p?.teams_label || statusText(status);

export const OutOfOfficeNote = ({ p, compact = false }: { p?: TeamsPresenceFields | null; compact?: boolean }) => {
    if (!p?.out_of_office) return null;
    return (
        <span className="inline-flex max-w-full flex-col gap-0.5" title={p.ooo_message || 'Out of office'}>
            <span className="badge bg-secondary-light text-secondary w-fit">Out of office</span>
            {!compact && p.ooo_message && <span className="text-xs text-white-dark line-clamp-2 break-words">{p.ooo_message}</span>}
        </span>
    );
};
