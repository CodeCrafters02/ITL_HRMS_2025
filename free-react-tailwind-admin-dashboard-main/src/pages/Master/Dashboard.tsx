import { Button, masterButton } from '../../components/Master/Button';
import { MASTER_CARD as CARD, MASTER_FOCUS as FOCUS, SkyBackdrop } from '../../components/Master/Layout';
import { greetingAt, lightAt, useNow } from '../../components/Common/daylight';
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { setPageTitle } from '../../store/themeConfigSlice';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import IconServer from '../../components/Icon/IconServer';
import IconSettings from '../../components/Icon/IconSettings';
import IconRefresh from '../../components/Icon/IconRefresh';
import IconSearch from '../../components/Icon/IconSearch';
import IconPlus from '../../components/Icon/IconPlus';
import IconArrowForward from '../../components/Icon/IconArrowForward';
import IconInfoTriangle from '../../components/Icon/IconInfoTriangle';
import IconCircleCheck from '../../components/Icon/IconCircleCheck';
import IconUserPlus from '../../components/Icon/IconUserPlus';
import IconLogin from '../../components/Icon/IconLogin';
import { apiRequest, Avatar, formatDate } from '../../components/Master';

interface CompanyData {
    id: number;
    name: string;
    location: string | null;
    email: string;
    logo: string | null;
    admins: { username: string; email: string }[];
    employee_count?: number;
    active_employee_count?: number;
    entra_auto_sync?: boolean;
    entra_last_sync_at?: string | null;
    created_at?: string | null;
}

interface RecentLogin {
    id: number;
    username: string;
    email: string;
    role: string;
    name: string;
    company: string | null;
    last_login: string;
}

interface DashboardStats {
    total_companies: number;
    total_admins: number;
    total_masters: number;
    total_employees: number;
    active_users?: number;
    inactive_users?: number;
    new_users_30d?: number;
    signed_in_24h?: number;
    growth?: { month: string; label: string; count: number }[];
    recent_logins?: RecentLogin[];
    generated_at?: string;
    companies: CompanyData[];
}

const fmt = (n?: number) => (n ?? 0).toLocaleString('en-IN');

const timeAgo = (iso?: string | null) => {
    if (!iso) return '—';
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} h ago`;
    const days = Math.round(hrs / 24);
    if (days < 30) return `${days} d ago`;
    return formatDate(iso);
};

const Skeleton = ({ className = '' }: { className?: string }) => <div className={`animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none dark:bg-white/5 ${className}`} />;

const Panel = ({
    title,
    description,
    action,
    children,
    className = '',
    bodyClass = 'p-5 sm:p-6',
}: {
    title: string;
    description?: string;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
    bodyClass?: string;
}) => (
    <section className={`${CARD} flex flex-col ${className}`}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
            <div className="min-w-0">
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h2>
                {description && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{description}</p>}
            </div>
            {action}
        </div>
        <div className={`flex-1 ${bodyClass}`}>{children}</div>
    </section>
);

const PanelLink = ({ to, children }: { to: string; children: ReactNode }) => (
    <Link to={to} className={`group inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold text-brand transition-colors hover:bg-brand/5 ${FOCUS}`}>
        {children}
        <IconArrowForward className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
);

/* ---------- KPI ---------- */

const KPI_TONES = {
    brand: { icon: 'bg-brand/10 text-brand', bar: 'bg-brand' },
    emerald: { icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400', bar: 'bg-emerald-500' },
    amber: { icon: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400', bar: 'bg-amber-500' },
    violet: { icon: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400', bar: 'bg-violet-500' },
};

const Kpi = ({
    label,
    value,
    hint,
    icon,
    tone,
    to,
    loading,
    meter,
}: {
    label: string;
    value?: number;
    hint?: ReactNode;
    icon: ReactNode;
    tone: keyof typeof KPI_TONES;
    to?: string;
    loading: boolean;
    meter?: number;
}) => {
    const t = KPI_TONES[tone];
    const body = (
        <>
            <div className="flex items-start justify-between gap-3">
                <p className="text-pretty text-sm font-semibold text-slate-600 dark:text-slate-400">{label}</p>
                <span className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:flex [&>svg]:h-6 [&>svg]:w-6 ${t.icon}`}>{icon}</span>
            </div>
            {loading ? (
                <Skeleton className="mt-2 h-9 w-20 sm:-mt-3" />
            ) : (
                <p className="mt-2 text-3xl font-extrabold leading-none tracking-[-0.03em] text-slate-900 tabular-nums dark:text-white sm:-mt-3 sm:text-4xl">{fmt(value)}</p>
            )}
            {meter !== undefined && !loading && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5" aria-hidden="true">
                    <div className={`h-full rounded-full ${t.bar} transition-[width] duration-700 motion-reduce:transition-none`} style={{ width: `${Math.min(100, Math.max(0, meter))}%` }} />
                </div>
            )}
            <div className="mt-2.5 min-h-[18px] text-[13px] leading-snug text-slate-500 dark:text-slate-400">{loading ? <Skeleton className="h-3 w-28" /> : hint}</div>
        </>
    );
    const cls = `${CARD} group block p-4 sm:p-5 transition-colors duration-200 ${to ? `hover:border-brand/40 ${FOCUS}` : ''}`;
    return to ? (
        <Link to={to} className={cls} aria-label={`${label}: ${fmt(value)}`}>
            {body}
        </Link>
    ) : (
        <div className={cls}>{body}</div>
    );
};

/* ---------- Charts ---------- */

const GrowthChart = ({ data }: { data: { month: string; label: string; count: number }[] }) => {
    const max = Math.max(1, ...data.map((d) => d.count));
    const total = data.reduce((s, d) => s + d.count, 0);
    const last = data[data.length - 1]?.count ?? 0;
    const prev = data[data.length - 2]?.count ?? 0;
    const change = prev ? Math.round(((last - prev) / prev) * 100) : null;
    return (
        <div>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div>
                    <p className="text-[28px] font-extrabold leading-none tracking-tight text-slate-900 tabular-nums dark:text-white">{fmt(total)}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">accounts created in 6 months</p>
                </div>
                {change !== null && (
                    <span
                        className={`mb-1 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${change >= 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'}`}
                    >
                        {change >= 0 ? '▲' : '▼'} {Math.abs(change)}% vs last month
                    </span>
                )}
            </div>
            <div className="mt-6 flex h-52 items-end gap-2 sm:gap-4" role="img" aria-label={`New accounts per month: ${data.map((d) => `${d.label} ${d.count}`).join(', ')}`}>
                {data.map((d, i) => {
                    const h = d.count ? Math.max(6, (d.count / max) * 100) : 2;
                    const current = i === data.length - 1;
                    return (
                        <div key={d.month} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                            <span className={`text-xs font-bold tabular-nums ${d.count ? 'text-slate-700 dark:text-slate-200' : 'text-slate-500'}`}>{d.count}</span>
                            <div className="flex w-full max-w-[72px] flex-1 items-end overflow-hidden rounded-xl bg-brand-50 dark:bg-white/5">
                                <div
                                    className={`w-full rounded-xl transition-[height] duration-500 motion-reduce:transition-none ${current ? 'bg-brand' : 'bg-brand-200 group-hover:bg-brand-300'}`}
                                    style={{ height: d.count ? `${h}%` : 0 }}
                                />
                            </div>
                            <span className={`text-xs font-semibold ${current ? 'text-brand' : 'text-slate-500 dark:text-slate-400'}`}>{d.label}</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const RING = 2 * Math.PI * 42;

const RoleDonut = ({ roles, total }: { roles: { label: string; value: number; color: string; dot: string }[]; total: number }) => {
    let offset = 0;
    return (
        <div className="flex flex-col items-center gap-6 sm:flex-row lg:flex-col 2xl:flex-row">
            <div className="relative h-40 w-40 shrink-0">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" role="img" aria-label={roles.map((r) => `${r.label} ${r.value}`).join(', ')}>
                    <circle cx="50" cy="50" r="42" fill="none" strokeWidth="11" className="stroke-slate-100 dark:stroke-white/5" />
                    {total > 0 &&
                        roles.map((r) => {
                            const len = (r.value / total) * RING;
                            const el = (
                                <circle
                                    key={r.label}
                                    cx="50"
                                    cy="50"
                                    r="42"
                                    fill="none"
                                    stroke={r.color}
                                    strokeWidth="11"
                                    strokeDasharray={`${Math.max(0, len - (r.value ? 1.2 : 0))} ${RING}`}
                                    strokeDashoffset={-offset}
                                />
                            );
                            offset += len;
                            return el;
                        })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{fmt(total)}</span>
                    <span className="text-xs font-semibold text-slate-500">accounts</span>
                </div>
            </div>
            <ul className="w-full space-y-3">
                {roles.map((r) => {
                    const pct = total ? Math.round((r.value / total) * 100) : 0;
                    return (
                        <li key={r.label}>
                            <div className="flex items-center justify-between text-sm">
                                <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                                    <span className={`h-2.5 w-2.5 rounded-full ${r.dot}`} aria-hidden="true" />
                                    {r.label}
                                </span>
                                <span className="tabular-nums">
                                    <span className="font-bold text-slate-900 dark:text-white">{fmt(r.value)}</span>
                                    <span className="ml-1.5 text-xs text-slate-500">{pct}%</span>
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

/* ---------- Page ---------- */

const ROLE_STYLE: Record<string, string> = {
    master: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
    admin: 'bg-brand/10 text-brand',
    employee: 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300',
};

const MasterDashboard = () => {
    const dispatch = useDispatch();
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');

    const firstName = localStorage.getItem('first_name') || (localStorage.getItem('username') || 'there').split(/[@._]/)[0];
    const displayName = firstName.charAt(0).toUpperCase() + firstName.slice(1);
    const now = useNow();
    const light = lightAt(now.getHours());
    const today = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    const loadStats = useCallback(() => {
        setLoading(true);
        setError('');
        apiRequest<DashboardStats>('/app/master-dashboard/')
            .then(setStats)
            .catch((err) => setError(err?.message || 'Failed to load the dashboard.'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        dispatch(setPageTitle('Master Dashboard'));
        loadStats();
    }, [dispatch, loadStats]);

    const s = stats;
    const totalUsers = s ? s.total_admins + s.total_masters + s.total_employees : 0;
    const activeUsers = s?.active_users ?? totalUsers;
    const activePct = totalUsers ? Math.round((activeUsers / totalUsers) * 100) : 0;
    const withoutAdmin = useMemo(() => (s ? s.companies.filter((c) => c.admins.length === 0) : []), [s]);
    const companies = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = s?.companies ?? [];
        return q ? list.filter((c) => [c.name, c.location, c.email, ...c.admins.map((a) => a.username)].some((v) => v?.toLowerCase().includes(q))) : list;
    }, [s, query]);
    const shown = companies.slice(0, 8);
    const maxHeadcount = Math.max(1, ...(s?.companies ?? []).map((c) => c.employee_count ?? 0));
    const roles = s
        ? [
              { label: 'Employees', value: s.total_employees, color: 'rgb(var(--brand))', dot: 'bg-brand' },
              { label: 'Admins', value: s.total_admins, color: '#10b981', dot: 'bg-emerald-500' },
              { label: 'Masters', value: s.total_masters, color: '#8b5cf6', dot: 'bg-violet-500' },
          ]
        : [];
    const attention = [
        ...withoutAdmin.map((c) => ({
            key: `admin-${c.id}`,
            tone: 'warning' as const,
            title: `${c.name} has no administrator`,
            text: 'Assign one so the company can be managed.',
            to: '/master/company',
            state: undefined as { is_active: string } | undefined,
        })),
        ...(s?.inactive_users
            ? [
                  {
                      key: 'inactive',
                      tone: 'neutral' as const,
                      title: `${fmt(s.inactive_users)} inactive account${s.inactive_users === 1 ? '' : 's'}`,
                      text: 'Review them, or switch sign-in back on.',
                      to: '/master/user-management',
                      state: { is_active: 'false' },
                  },
              ]
            : []),
    ];

    if (error && !s) {
        return (
            <div className={`${CARD} mx-auto max-w-lg p-8 text-center`} role="alert">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
                    <IconInfoTriangle className="h-6 w-6" />
                </span>
                <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">Could not load the dashboard</h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{error}</p>
                <button type="button" onClick={loadStats} className={`mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white hover:bg-brand-dark ${FOCUS}`}>
                    <IconRefresh className="h-4 w-4" /> Try again
                </button>
            </div>
        );
    }

    return (
        <div className="relative isolate">
            <SkyBackdrop />
            <div className="mx-auto max-w-[1600px] space-y-4 sm:space-y-6">
                {/* Welcome */}
                <section className={`${CARD} relative isolate overflow-hidden`}>
                    <div className="relative -z-10 h-36 [mask-image:linear-gradient(to_bottom,black_55%,transparent)] md:absolute md:inset-y-0 md:right-0 md:h-auto md:w-[58%] md:[mask-image:linear-gradient(to_right,transparent,black_60%)]" aria-hidden="true">
                        <img src="/assets/images/auth/hrms-office.webp" alt="" className="h-full w-full object-cover object-[50%_42%]" />
                        {light && <div className="absolute inset-0 mix-blend-multiply" style={{ background: light }} />}
                    </div>
                    <div className="flex flex-col justify-center p-5 max-md:pt-2 sm:p-8 md:min-h-[260px] md:max-w-[54%] lg:max-w-[56%] lg:p-10">
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">{today}</p>
                        <h2 className="mt-1.5 text-balance text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-slate-900 dark:text-white sm:text-[40px]">
                            {greetingAt(now.getHours())}, {displayName}
                        </h2>
                        <p className="mt-3 max-w-md text-pretty text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                            {s ? (
                                <>
                                    <b className="font-bold text-slate-900 dark:text-white">{fmt(s.signed_in_24h)}</b> {s.signed_in_24h === 1 ? 'person has' : 'people have'} signed in over the last 24
                                    hours, and <b className="font-bold text-slate-900 dark:text-white">{fmt(s.new_users_30d)}</b> {s.new_users_30d === 1 ? 'account was' : 'accounts were'} added in the
                                    last 30 days.
                                </>
                            ) : (
                                'Loading the latest figures…'
                            )}
                        </p>
                        <div className="mt-6 flex flex-wrap gap-2.5">
                            <Link to="/master/company" state={{ add: true }} className={`${masterButton()} max-sm:flex-1`}>
                                <IconPlus className="h-4 w-4" />
                                Add company
                            </Link>
                            <Button variant="secondary" onClick={loadStats} disabled={loading} className="max-sm:flex-1">
                                <IconRefresh className={`h-4 w-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                                Refresh
                            </Button>
                        </div>
                    </div>
                </section>

                {/* KPIs */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                    <Kpi
                        label="Companies"
                        value={s?.total_companies}
                        loading={!s}
                        tone="brand"
                        icon={<IconServer className="h-5 w-5" />}
                        to="/master/company"
                        hint={withoutAdmin.length ? <span className="font-semibold text-amber-600 dark:text-amber-400">{withoutAdmin.length} without an admin</span> : 'All have an administrator'}
                    />
                    <Kpi
                        label="Administrators"
                        value={s?.total_admins}
                        loading={!s}
                        tone="emerald"
                        icon={<IconSettings className="h-5 w-5" />}
                        to="/master/administration"
                        hint="Company admin accounts"
                    />
                    <Kpi
                        label="Employees"
                        value={s?.total_employees}
                        loading={!s}
                        tone="amber"
                        icon={<IconUsersGroup className="h-5 w-5" />}
                        to="/master/user-management"
                        hint="Employee sign-in accounts"
                    />
                    <Kpi
                        label="Active accounts"
                        value={s?.active_users ?? totalUsers}
                        loading={!s}
                        tone="violet"
                        icon={<IconCircleCheck className="h-5 w-5" />}
                        meter={activePct}
                        hint={`${activePct}% of ${fmt(totalUsers)} accounts`}
                    />
                </div>

                {/* Growth + roles */}
                <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
                    <Panel className="lg:col-span-2" title="Account growth" description="New accounts per month">
                        {!s ? <Skeleton className="h-56 w-full" /> : <GrowthChart data={s.growth ?? []} />}
                    </Panel>
                    <Panel title="Accounts by role" description="Everyone with access" action={<PanelLink to="/master/user-management">Users</PanelLink>}>
                        {!s ? <Skeleton className="mx-auto h-40 w-40 rounded-full" /> : <RoleDonut roles={roles} total={totalUsers} />}
                    </Panel>
                </div>

                {/* Companies */}
                <Panel
                    title="Companies"
                    description={s ? `${fmt(s.total_companies)} organisation${s.total_companies === 1 ? '' : 's'} on the platform` : 'Organisations on the platform'}
                    bodyClass="pt-4"
                    action={
                        <div className="flex w-full items-center gap-2 sm:w-auto">
                            <label className="relative flex-1 sm:w-64 sm:flex-none">
                                <span className="sr-only">Search companies</span>
                                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Search name, city, admin…"
                                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/15 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                />
                            </label>
                            <PanelLink to="/master/company">Manage</PanelLink>
                        </div>
                    }
                >
                    {!s ? (
                        <div className="space-y-3 px-5 pb-5 sm:px-6">
                            {Array.from({ length: 4 }).map((_, i) => (
                                <Skeleton key={i} className="h-14 w-full" />
                            ))}
                        </div>
                    ) : s.companies.length === 0 ? (
                        <div className="px-6 pb-10 pt-6 text-center">
                            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                                <IconServer className="h-6 w-6" />
                            </span>
                            <p className="mt-3 font-bold text-slate-900 dark:text-white">No companies yet</p>
                            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Add the first company to start onboarding its administrator and employees.</p>
                            <Link to="/master/company" className={`mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white hover:bg-brand-dark ${FOCUS}`}>
                                <IconPlus className="h-4 w-4" /> Add company
                            </Link>
                        </div>
                    ) : companies.length === 0 ? (
                        <p className="px-6 pb-8 pt-4 text-center text-sm text-slate-500 dark:text-slate-400">No company matches “{query}”.</p>
                    ) : (
                        <>
                            {/* xl+: table */}
                            <div className="hidden overflow-x-auto xl:block">
                                <table className="w-full text-left text-sm">
                                    <thead>
                                        <tr className="border-y border-slate-200/70 !bg-brand-50/50 text-[13px] text-slate-600 dark:border-white/5 dark:bg-white/[0.02] dark:text-slate-400">
                                            <th scope="col" className="!px-6 !py-3.5 !font-bold">
                                                Company
                                            </th>
                                            <th scope="col" className="!px-4 !py-3.5 !font-bold">
                                                Administrator
                                            </th>
                                            <th scope="col" className="!px-4 !py-3.5 !font-bold">
                                                Headcount
                                            </th>
                                            <th scope="col" className="!px-4 !py-3.5 !font-bold">
                                                Directory sync
                                            </th>
                                            <th scope="col" className="!px-6 !py-3.5 !font-bold text-right">
                                                Joined
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                        {shown.map((c) => {
                                            const total = c.employee_count ?? 0;
                                            const active = c.active_employee_count ?? total;
                                            return (
                                                <tr key={c.id} className="transition-colors hover:bg-brand-50/60 dark:hover:bg-white/[0.02]">
                                                    <td className="!px-6 !py-4">
                                                        <div className="flex min-w-0 items-center gap-3">
                                                            <Avatar name={c.name} src={c.logo} square />
                                                            <div className="min-w-0">
                                                                <p className="truncate font-semibold text-slate-900 dark:text-white">{c.name}</p>
                                                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[c.location, c.email].filter(Boolean).join(' · ')}</p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="!px-4 !py-4">
                                                        {c.admins.length ? (
                                                            <span className="block max-w-[220px] truncate text-slate-700 dark:text-slate-300" title={c.admins.map((a) => a.username).join(', ')}>
                                                                {c.admins[0].username}
                                                                {c.admins.length > 1 && (
                                                                    <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-white/5 dark:text-slate-300">
                                                                        +{c.admins.length - 1}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        ) : (
                                                            <Link
                                                                to="/master/company"
                                                                className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-400"
                                                            >
                                                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" /> Assign admin
                                                            </Link>
                                                        )}
                                                    </td>
                                                    <td className="!px-4 !py-4">
                                                        <div className="flex items-center gap-3">
                                                            <span className="w-10 text-right font-bold tabular-nums text-slate-900 dark:text-white">{fmt(total)}</span>
                                                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5" aria-hidden="true">
                                                                <div className="h-full rounded-full bg-brand" style={{ width: `${(total / maxHeadcount) * 100}%` }} />
                                                            </div>
                                                            {total > active && <span className="whitespace-nowrap text-xs text-slate-500">{fmt(total - active)} inactive</span>}
                                                        </div>
                                                    </td>
                                                    <td className="!px-4 !py-4">
                                                        {c.entra_auto_sync ? (
                                                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" /> Auto · {timeAgo(c.entra_last_sync_at)}
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                                                                <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" /> Manual
                                                                {c.entra_last_sync_at ? ` · ${timeAgo(c.entra_last_sync_at)}` : ''}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="whitespace-nowrap !px-6 !py-4 text-right text-[13px] text-slate-500 dark:text-slate-400">
                                                        {formatDate(c.created_at) || '—'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* mobile: cards */}
                            <ul className="grid grid-cols-1 gap-3 px-4 pb-4 sm:px-6 md:grid-cols-2 xl:hidden">
                                {shown.map((c) => (
                                    <li key={c.id} className="rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                                        <div className="flex items-center gap-3">
                                            <Avatar name={c.name} src={c.logo} square />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate font-semibold text-slate-900 dark:text-white">{c.name}</p>
                                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{c.location || c.email}</p>
                                            </div>
                                            <span className="text-right">
                                                <span className="block text-lg font-extrabold leading-none tabular-nums text-slate-900 dark:text-white">{fmt(c.employee_count)}</span>
                                                <span className="text-xs text-slate-500">employees</span>
                                            </span>
                                        </div>
                                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs dark:border-white/5">
                                            {c.admins.length ? (
                                                <span className="max-w-full truncate rounded-full bg-brand/10 px-2.5 py-1 font-semibold text-brand">
                                                    {c.admins.length === 1 ? c.admins[0].username : `${c.admins.length} admins`}
                                                </span>
                                            ) : (
                                                <Link to="/master/company" className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                                                    Assign admin
                                                </Link>
                                            )}
                                            <span
                                                className={`rounded-full px-2.5 py-1 font-semibold ${c.entra_auto_sync ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}
                                            >
                                                Sync {c.entra_auto_sync ? 'auto' : 'manual'}
                                            </span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            {companies.length > shown.length && (
                                <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-[13px] text-slate-600 sm:px-6">
                                    Showing {shown.length} of {fmt(companies.length)} companies
                                    <PanelLink to="/master/company">See all</PanelLink>
                                </div>
                            )}
                        </>
                    )}
                </Panel>

                {/* Activity + attention */}
                <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-5">
                    <Panel
                        className="lg:col-span-3"
                        title="Recent sign-ins"
                        description="Latest people to access the platform"
                        action={<PanelLink to="/master/user-management">All users</PanelLink>}
                        bodyClass="px-2 pb-3 pt-3 sm:px-3"
                    >
                        {!s ? (
                            <div className="space-y-3 px-3">
                                {Array.from({ length: 4 }).map((_, i) => (
                                    <Skeleton key={i} className="h-12 w-full" />
                                ))}
                            </div>
                        ) : !s.recent_logins?.length ? (
                            <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">No sign-ins recorded yet.</p>
                        ) : (
                            <ul>
                                {s.recent_logins.map((u) => (
                                    <li key={u.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                                        <Avatar name={u.name || u.username} size="sm" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{u.name || u.username}</p>
                                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{u.company || u.email}</p>
                                        </div>
                                        <span className={`hidden rounded-md px-2 py-0.5 text-xs font-bold capitalize min-[420px]:inline ${ROLE_STYLE[u.role] || ROLE_STYLE.employee}`}>{u.role}</span>
                                        <span className="flex w-20 shrink-0 items-center justify-end gap-1 text-xs text-slate-500 dark:text-slate-400">
                                            <IconLogin className="h-3.5 w-3.5 opacity-60" />
                                            {timeAgo(u.last_login)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>

                    <div className="lg:col-span-2">
                        <Panel className="h-full" title="Needs attention" description="Things to fix on the platform" bodyClass="p-5 pt-4 sm:p-6 sm:pt-4">
                            {!s ? (
                                <Skeleton className="h-14 w-full" />
                            ) : attention.length === 0 ? (
                                <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                                    <IconCircleCheck className="h-5 w-5 shrink-0" />
                                    Everything looks good — every company has an admin and all accounts are active.
                                </div>
                            ) : (
                                <ul className="space-y-2.5">
                                    {attention.slice(0, 4).map((a) => (
                                        <li key={a.key}>
                                            <Link
                                                to={a.to}
                                                state={a.state}
                                                className={`group flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${a.tone === 'warning' ? 'border-amber-200/80 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/5' : 'border-slate-200/80 bg-slate-50/60 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.02]'} ${FOCUS}`}
                                            >
                                                <span className={`mt-0.5 ${a.tone === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`}>
                                                    {a.tone === 'warning' ? <IconInfoTriangle className="h-4.5 w-4.5" /> : <IconUserPlus className="h-4.5 w-4.5" />}
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-sm font-semibold text-slate-900 dark:text-white">{a.title}</span>
                                                    <span className="block text-xs text-slate-500 dark:text-slate-400">{a.text}</span>
                                                </span>
                                                <IconArrowForward className="mt-1 h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default MasterDashboard;
