import { ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { touchHeartbeat } from '../../utils/sessionManager';
import { MASTER_CARD, MASTER_FOCUS, masterButton } from '../Master';
import { Greeting } from './Greeting';

export interface Workspace {
    title: string;
    text: string;
    icon: ReactNode;
    to: string;
    /** Something that needs this person now */
    todo?: { text: string; to: string } | null;
    links: [label: string, to: string][];
}

/** The browser's Back button reloads the hub instead of leaving it, so nobody signs out by accident. */
const useStayOnHub = (path: string) =>
    useEffect(() => {
        const keepSession = () => {
            try {
                sessionStorage.setItem('tab_session_active', 'true');
                touchHeartbeat();
            } catch {
                // Storage can be blocked; the session check then falls back to its own rules
            }
        };
        const stay = () => window.history.pushState({ hubBarrier: true }, '', path);
        keepSession();
        stay();
        let reloading = false;
        const onBack = () => {
            stay();
            keepSession();
            if (reloading) return;
            reloading = true;
            setTimeout(() => window.location.replace(path), 50);
        };
        window.addEventListener('popstate', onBack);
        return () => window.removeEventListener('popstate', onBack);
    }, [path]);

export const Workspaces = ({ path, headline, spaces }: { path: string; headline: string; spaces: Workspace[] }) => {
    useStayOnHub(path);
    return (
        <div className="space-y-6 sm:space-y-8">
            <Greeting>{headline}</Greeting>
            <section aria-labelledby="workspaces">
                <h2 id="workspaces" className="mb-4 text-xl font-extrabold tracking-tight text-slate-900">
                    Your workspaces
                </h2>
                <ul className="grid gap-4 sm:gap-6 lg:grid-cols-3">
                    {spaces.map((s) => (
                        <li key={s.title} className={`${MASTER_CARD} flex flex-col p-5 sm:p-6`}>
                            <div className="flex items-center gap-4">
                                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand [&>svg]:h-7 [&>svg]:w-7" aria-hidden="true">
                                    {s.icon}
                                </span>
                                <h3 className="text-xl font-extrabold tracking-tight text-slate-900">{s.title}</h3>
                            </div>
                            <p className="mt-4 text-pretty text-[15px] leading-relaxed text-slate-700">{s.text}</p>
                            {s.todo && (
                                <Link to={s.todo.to} className={`mt-4 flex min-h-[44px] items-center rounded-2xl bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100 ${MASTER_FOCUS}`}>
                                    {s.todo.text}
                                </Link>
                            )}
                            <ul className="mb-6 mt-4 grid gap-x-4 border-t border-slate-100 pt-3 min-[420px]:grid-cols-2 lg:max-xl:grid-cols-1">
                                {s.links.map(([label, to]) => (
                                    <li key={to}>
                                        <Link to={to} className={`flex min-h-[44px] items-center rounded-lg text-sm font-semibold text-slate-700 hover:text-brand hover:underline ${MASTER_FOCUS}`}>
                                            {label}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                            <Link to={s.to} className={`${masterButton()} mt-auto w-full`} aria-label={`Open ${s.title}`}>
                                Open
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
};
