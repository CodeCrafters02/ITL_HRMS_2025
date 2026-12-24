import React from 'react';
import { useLocation } from 'react-router-dom';
import { adminTitle } from '../Layouts/adminTitles';

export type PageHeaderVariant = 'primary' | 'emerald' | 'indigo' | 'purple' | 'amber' | 'rose' | 'cyan' | 'slate';

export interface PageHeaderProps {
    title: string | React.ReactNode;
    subtitle?: string | React.ReactNode;
    icon?: React.ReactNode;
    badge?: string | React.ReactNode;
    actions?: React.ReactNode;
    stats?: React.ReactNode;
    /** Kept so existing callers still compile; every page has one look */
    variant?: PageHeaderVariant;
    className?: string;
    children?: React.ReactNode;
}

/** Intro line and actions. HR Management pages show their title in the top bar, so only the rest appears here. */
export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, icon, badge, actions, stats, className = '', children }) => {
    const { pathname } = useLocation();

    if (adminTitle(pathname)) {
        return (
            <div className={`mb-5 sm:mb-6 ${className}`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    {subtitle && <p className="max-w-2xl text-pretty text-[15px] leading-relaxed text-slate-700">{subtitle}</p>}
                    {(actions || stats) && (
                        <div className="flex flex-wrap items-center gap-2.5 lg:ml-auto lg:shrink-0 lg:justify-end">
                            {stats}
                            {actions}
                        </div>
                    )}
                </div>
                {children && <div className="mt-4">{children}</div>}
            </div>
        );
    }

    return (
        <div className={`relative isolate z-0 mb-6 w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06),0_1px_3px_rgba(15,23,42,0.04)] ${className}`}>
            <div className="h-1 w-full bg-gradient-to-r from-brand via-brand-mid to-brand-accent" />
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br from-brand-100/70 to-transparent blur-2xl" />
            <div className="relative flex flex-col gap-4 px-5 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                <div className="flex min-w-0 items-center gap-4">
                    {icon && (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-brand-mid text-white shadow-lg shadow-brand/30 sm:h-14 sm:w-14 [&>svg]:h-6 [&>svg]:w-6 sm:[&>svg]:h-7 sm:[&>svg]:w-7">{icon}</div>
                    )}
                    <div className="min-w-0">
                        {badge && (
                            <span className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-brand-200/70 bg-brand-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
                                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                                {badge}
                            </span>
                        )}
                        <h1 className="text-xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
                        {subtitle && <p className="mt-1 max-w-3xl text-xs font-medium leading-relaxed text-slate-500 sm:text-sm">{subtitle}</p>}
                    </div>
                </div>
                {(actions || stats) && (
                    <div className="flex shrink-0 flex-wrap items-center gap-3 lg:justify-end">
                        {stats && <div className="flex items-center gap-3">{stats}</div>}
                        {actions}
                    </div>
                )}
            </div>
            {children && <div className="relative border-t border-slate-200/80 bg-slate-50/70 px-5 py-3.5 sm:px-6">{children}</div>}
        </div>
    );
};

export default PageHeader;
