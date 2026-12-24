import React from 'react';
import { Link } from 'react-router-dom';
import { MASTER_CARD, MASTER_FOCUS } from '../Master/Layout';

export type StatTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple' | 'slate';

export interface StatCardProps {
    label: string;
    value: React.ReactNode;
    icon?: React.ReactNode;
    tone?: StatTone;
    hint?: React.ReactNode; // small line under the value
    trend?: { value: string; direction?: 'up' | 'down' | 'flat' }; // e.g. { value: '+12%', direction: 'up' }
    loading?: boolean;
    onClick?: () => void;
    to?: string; // renders the card as a router link
    progress?: number; // optional 0–100 bar under the value
    active?: boolean; // highlight when used as a filter
    className?: string;
}

const tones: Record<StatTone, { tile: string; bar: string; ring: string }> = {
    primary: { tile: 'bg-brand/10 text-brand dark:bg-brand-500/15 dark:text-brand-300', bar: 'bg-brand', ring: 'ring-brand/30' },
    success: { tile: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', bar: 'bg-emerald-500', ring: 'ring-emerald-500/30' },
    warning: { tile: 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', bar: 'bg-amber-500', ring: 'ring-amber-500/30' },
    danger: { tile: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', bar: 'bg-rose-500', ring: 'ring-rose-500/30' },
    info: { tile: 'bg-brand-500/10 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300', bar: 'bg-brand-500', ring: 'ring-brand-500/30' },
    purple: { tile: 'bg-brand-accent/10 text-brand-accent dark:bg-brand-accent/15 dark:text-brand-300', bar: 'bg-brand-accent', ring: 'ring-brand-accent/30' },
    slate: { tile: 'bg-slate-500/10 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300', bar: 'bg-slate-500', ring: 'ring-slate-500/30' },
};

const trendCls = { up: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-300', down: 'text-rose-600 bg-rose-50 dark:bg-rose-500/10 dark:text-rose-300', flat: 'text-slate-500 bg-slate-100 dark:bg-slate-700/40 dark:text-slate-300' };

export const StatCard: React.FC<StatCardProps> = ({ label, value, icon, tone = 'primary', hint, trend, loading, onClick, to, progress, active, className = '' }) => {
    const t = tones[tone];
    const Tag: any = to ? Link : onClick ? 'button' : 'div';
    const interactive = !!(onClick || to);
    return (
        <Tag
            {...(to ? { to } : onClick ? { type: 'button', 'aria-pressed': active } : {})}
            onClick={onClick}
            className={`${MASTER_CARD} flex w-full min-w-0 items-start justify-between gap-3 p-3.5 text-left sm:p-5 ${interactive ? `transition-[border-color,box-shadow] duration-200 hover:border-brand/40 ${MASTER_FOCUS}` : ''} ${
                active ? '!border-brand ring-1 ring-brand' : ''
            } ${className}`}
        >
            <span className="block min-w-0 flex-1">
                <span className="block text-pretty text-xs font-semibold text-slate-600 sm:text-sm">{label}</span>
                {loading ? (
                    <span className="mt-2 block h-8 w-16 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
                ) : (
                    <span className={`mt-1.5 block truncate font-extrabold leading-tight tracking-[-0.03em] text-slate-900 tabular-nums sm:mt-2 ${typeof value === 'string' && value.length > 9 ? 'text-lg sm:text-xl' : 'text-[26px] sm:text-[32px]'}`}>{value}</span>
                )}
                {typeof progress === 'number' && (
                    <span className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <span className={`block h-full rounded-full ${t.bar} transition-[width] duration-500`} style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
                    </span>
                )}
                {(hint || trend) && (
                    <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        {trend && <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${trendCls[trend.direction || 'flat']}`}>{trend.value}</span>}
                        {hint && <span className="text-xs text-slate-500 sm:text-[13px]">{hint}</span>}
                    </span>
                )}
            </span>
            {icon && <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:flex [&>svg]:h-[22px] [&>svg]:w-[22px] ${t.tile}`}>{icon}</span>}
        </Tag>
    );
};

export interface StatGridProps {
    cols?: 2 | 3 | 4 | 5 | 6;
    className?: string;
    children: React.ReactNode;
}

const gridCols = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 5: 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6' };

export const StatGrid: React.FC<StatGridProps> = ({ cols = 4, className = '', children }) => <div className={`mb-5 grid grid-cols-2 gap-2.5 sm:mb-6 sm:gap-4 ${gridCols[cols]} ${className}`}>{children}</div>;

export default StatCard;
