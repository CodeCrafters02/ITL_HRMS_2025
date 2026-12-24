import { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tone, TONES } from './Layout';

const AVATAR_TONES = ['bg-sky-100 text-sky-800', 'bg-emerald-100 text-emerald-800', 'bg-violet-100 text-violet-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800', 'bg-teal-100 text-teal-800', 'bg-indigo-100 text-indigo-800'];

interface AvatarProps {
    name: string;
    src?: string | null;
    size?: 'sm' | 'md';
    square?: boolean;
}

/** Image when available, otherwise initials on a colour picked from the name. */
export const Avatar = ({ name, src, size = 'md', square }: AvatarProps) => {
    const label = (name || '?').trim();
    const initials =
        label
            .split(/[\s._@-]+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join('') || '?';
    const tone = AVATAR_TONES[[...label].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_TONES.length];
    const dimensions = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-11 w-11 text-[13px]';
    const shape = square ? 'rounded-xl' : 'rounded-full';
    return src ? (
        <img src={src} alt={label} className={`${dimensions} ${shape} shrink-0 object-cover ring-1 ring-slate-200 dark:ring-white/10`} />
    ) : (
        <span className={`${dimensions} ${shape} ${tone} flex shrink-0 items-center justify-center font-bold`}>{initials}</span>
    );
};

/** Avatar plus a primary line and an optional secondary line, for table cells and lists. */
export const Identity = ({ name, secondary, src, square }: { name: string; secondary?: ReactNode; src?: string | null; square?: boolean }) => (
    <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} src={src} square={square} />
        <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900 dark:text-white">{name}</p>
            {secondary && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{secondary}</p>}
        </div>
    </div>
);

export const Badge = ({ tone = 'neutral', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) => (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full max-[359px]:text-left sm:whitespace-nowrap px-2.5 py-1 text-xs font-bold ${TONES[tone].soft}`}>
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${TONES[tone].dot}`} />}
        {children}
    </span>
);

const ROLE_TONES: Record<string, Tone> = { master: 'violet', admin: 'primary', employee: 'neutral' };

export const RoleBadge = ({ role }: { role: string }) => <Badge tone={ROLE_TONES[role] || 'neutral'}>{role ? role.charAt(0).toUpperCase() + role.slice(1) : 'Unknown'}</Badge>;

export const StatusBadge = ({ active }: { active: boolean }) => (
    <Badge tone={active ? 'success' : 'danger'} dot>
        {active ? 'Active' : 'Inactive'}
    </Badge>
);

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    label: string;
    tone?: 'primary' | 'danger';
}

/** Small square action button for table rows. `label` is the tooltip and the accessible name. */
export const IconButton = ({ label, tone = 'primary', className = '', type = 'button', ...props }: IconButtonProps) => (
    <button
        type={type}
        aria-label={label}
        title={label}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-35 md:h-10 md:w-10 [&>svg]:h-[18px] [&>svg]:w-[18px] ${
            tone === 'danger'
                ? 'text-slate-500 enabled:hover:bg-rose-50 enabled:hover:text-rose-600 focus-visible:ring-rose-500/25 dark:text-slate-400 dark:enabled:hover:bg-rose-500/10'
                : 'text-slate-500 enabled:hover:bg-brand/10 enabled:hover:text-brand focus-visible:ring-brand/25 dark:text-slate-400'
        } ${className}`}
        {...props}
    />
);

interface EmptyStateProps {
    title: string;
    description?: string;
    icon?: ReactNode;
    action?: ReactNode;
}

export const EmptyState = ({ title, description, icon, action }: EmptyStateProps) => (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
        {icon && <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-brand/10 text-brand [&>svg]:h-8 [&>svg]:w-8">{icon}</div>}
        <p className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</p>
        {description && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        {action && <div className="mt-4">{action}</div>}
    </div>
);

/** Label and value pairs, for read-only details */
export const DetailGrid = ({ items }: { items: [label: string, value: ReactNode][] }) => (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 min-[420px]:grid-cols-2">
        {items.map(([label, value]) => (
            <div key={label} className="min-w-0">
                <dt className="text-[13px] text-slate-500">{label}</dt>
                <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900">{value || 'Not given'}</dd>
            </div>
        ))}
    </dl>
);

/** Message above the content about something that needs attention */
export const Notice = ({ title, tone = 'warning', action, children }: { title: string; tone?: 'warning' | 'danger' | 'info'; action?: ReactNode; children?: ReactNode }) => (
    <div role="status" className={`flex flex-col gap-3 rounded-3xl p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 ${tone === 'danger' ? 'bg-rose-50 text-rose-900' : tone === 'info' ? 'bg-brand-50 text-slate-800' : 'bg-amber-50 text-amber-900'}`}>
        <div className="min-w-0 text-sm">
            <p className="font-bold">{title}</p>
            {children && <div className="mt-0.5 leading-relaxed">{children}</div>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
    </div>
);
