import { ReactNode } from 'react';

/** Card surface shared by every Master Console screen. */
export const MASTER_CARD = 'rounded-3xl border border-slate-200/70 bg-white shadow-[0_24px_48px_-36px_rgba(15,50,110,0.35)] dark:border-white/[0.07] dark:bg-[#0e1726]';
export const MASTER_FOCUS = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25';

export interface HeaderStat {
    label: string;
    value: ReactNode;
    /** Small line under the value */
    sub?: ReactNode;
    icon?: ReactNode;
    tone?: Tone;
    /** Makes the card a quick filter for the table below */
    onClick?: () => void;
    active?: boolean;
}

interface MasterPageProps {
    description?: string;
    /** Buttons shown on the right of the description */
    actions?: ReactNode;
    /** Key figures shown under it (2–4 work best) */
    stats?: HeaderStat[];
    children: ReactNode;
}

/** Key figures. Cards with onClick double as quick filters. */
export const StatStrip = ({ stats }: { stats: HeaderStat[] }) => (
    <div className={`grid gap-2.5 sm:gap-4 ${stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2 xl:grid-cols-4'}`}>
        {stats.map((s) => {
            const Tag = s.onClick ? 'button' : 'div';
            return (
                <Tag
                    key={s.label}
                    {...(s.onClick ? { type: 'button' as const, onClick: s.onClick, 'aria-pressed': !!s.active } : {})}
                    className={`${MASTER_CARD} flex min-w-0 items-start justify-between gap-3 p-3.5 text-left sm:p-5 ${s.onClick ? `transition-[border-color,box-shadow] duration-200 hover:border-brand/40 ${MASTER_FOCUS}` : ''} ${s.active ? '!border-brand ring-1 ring-brand' : ''}`}
                >
                    <span className="min-w-0">
                        <span className="block text-pretty text-xs font-semibold text-slate-600 dark:text-slate-400 sm:text-sm">{s.label}</span>
                        <span className="mt-1.5 block text-[26px] font-extrabold leading-none tracking-[-0.03em] text-slate-900 tabular-nums dark:text-white sm:mt-2 sm:text-4xl">
                            {s.value ?? <span className="inline-block h-8 w-14 animate-pulse rounded-lg bg-slate-100 align-middle motion-reduce:animate-none dark:bg-white/5" />}
                        </span>
                        {s.sub && <span className="mt-2 hidden truncate text-[13px] text-slate-500 dark:text-slate-400 sm:block">{s.sub}</span>}
                    </span>
                    {s.icon && <span className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:flex [&>svg]:h-6 [&>svg]:w-6 ${TONES[s.tone || 'primary'].soft}`}>{s.icon}</span>}
                </Tag>
            );
        })}
    </div>
);

/** Soft sky at the top of every Master Console page. Needs a `relative isolate` parent that fills the content area. */
export const SkyBackdrop = () => <div className="pointer-events-none absolute -inset-x-6 -top-6 -z-10 h-[420px] bg-gradient-to-b from-brand-100/70 via-brand-50/60 to-transparent dark:hidden" aria-hidden="true" />;

/** Page shell for HR management screens. The layout already paints the sky behind them. */
export const AdminPage = ({ description, actions, stats, children }: MasterPageProps) => (
    <div className="space-y-4 sm:space-y-6">
        {(description || actions) && (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-2xl text-pretty text-[15px] leading-relaxed text-slate-700">{description}</p>
                {actions && <div className="flex shrink-0 flex-wrap gap-2.5 max-sm:[&>button]:w-full">{actions}</div>}
            </div>
        )}
        {stats && stats.length > 0 && <StatStrip stats={stats} />}
        {children}
    </div>
);

/** Page shell for every Master Console screen: description and actions, key figures, then the content. The title is in the top bar (Layouts/Header). */
export const MasterPage = ({ description, actions, stats, children }: MasterPageProps) => (
    <div className="relative isolate">
        <SkyBackdrop />
        <div className="mx-auto max-w-[1600px] space-y-4 sm:space-y-6">
            {(description || actions) && (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="max-w-2xl text-pretty text-[15px] leading-relaxed text-slate-700 dark:text-slate-400">{description}</p>
                    {actions && <div className="flex shrink-0 flex-wrap gap-2.5 max-sm:[&>button]:w-full">{actions}</div>}
                </div>
            )}
            {stats && stats.length > 0 && <StatStrip stats={stats} />}
            {children}
        </div>
    </div>
);

interface SectionCardProps {
    title?: string;
    description?: string;
    /** Link or button shown on the right of the card header */
    action?: ReactNode;
    /** Remove the body padding (tables, lists that run edge to edge) */
    flush?: boolean;
    className?: string;
    children: ReactNode;
}

export const SectionCard = ({ title, description, action, flush, className = '', children }: SectionCardProps) => (
    <section className={`${MASTER_CARD} ${className}`}>
        {(title || action) && (
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6">
                <div className="min-w-0">
                    {title && <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>}
                    {description && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{description}</p>}
                </div>
                {action && <div className="shrink-0 text-[13px] font-semibold text-brand">{action}</div>}
            </div>
        )}
        <div className={flush ? (title || action ? 'pt-4' : '') : 'p-5 sm:p-6'}>{children}</div>
    </section>
);

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'neutral';

export const TONES: Record<Tone, { soft: string; text: string; dot: string }> = {
    primary: { soft: 'bg-brand/10 text-brand', text: 'text-brand', dot: 'bg-brand' },
    success: { soft: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400', text: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
    warning: { soft: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400', text: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
    danger: { soft: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400', text: 'text-rose-600 dark:text-rose-400', dot: 'bg-rose-500' },
    info: { soft: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400', text: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
    violet: { soft: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300', text: 'text-violet-600 dark:text-violet-300', dot: 'bg-violet-500' },
    neutral: { soft: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300', text: 'text-slate-600 dark:text-slate-300', dot: 'bg-slate-400' },
};
