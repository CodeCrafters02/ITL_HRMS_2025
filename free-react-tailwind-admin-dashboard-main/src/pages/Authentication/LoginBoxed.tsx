import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useEffect, useRef, useState } from 'react';
import { setPageTitle } from '../../store/themeConfigSlice';
import IconLoader from '../../components/Icon/IconLoader';
import IconInfoCircle from '../../components/Icon/IconInfoCircle';
import IconX from '../../components/Icon/IconX';
import peopleSuiteMark from '../../assets/logo/people-suite-mark.png';
import { greetingAt, useNow } from '../../components/Common/daylight';
import AuthShell, { MicrosoftLogo } from './AuthShell';
import { isSessionValid, initTabSession, clearAllSessionData } from '../../utils/sessionManager';
import { HOME, microsoftError, microsoftUrl, newState, signInWithCode, takeState } from '../../utils/signIn';

const LoginBoxed = () => {
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        dispatch(setPageTitle('Sign in'));
    }, [dispatch]);

    // Check existing session on load
    useEffect(() => {
        const token = localStorage.getItem('access_token');
        const role = localStorage.getItem('user_role');
        const valid = isSessionValid();

        if (token && valid) {
            initTabSession();
            if (role && HOME[role]) navigate(HOME[role], { replace: true });
        } else if (token && !valid) {
            clearAllSessionData();
        }
    }, [navigate]);

    const stop = useRef<() => void>(() => undefined);
    useEffect(() => () => stop.current(), []);

    const handleMicrosoftLogin = async () => {
        stop.current();
        setLoading(true);
        setError('');
        // Opened right away, inside the click: browsers block windows that open after a wait
        const width = 600;
        const height = 720;
        const popup = window.open('', 'ms_login_popup', `width=${width},height=${height},left=${window.screenX + (window.outerWidth - width) / 2},top=${window.screenY + (window.outerHeight - height) / 2},status=no,resizable=yes,scrollbars=yes`);
        const fail = (message: string) => {
            setError(message);
            setLoading(false);
        };
        if (!popup) return fail('Your browser blocked the Microsoft window. Allow pop-ups for this site and try again.');

        localStorage.removeItem('ms_auth_result');
        // The reply can arrive by message, broadcast or storage, whichever the browser allows
        const receive = async (reply: { code?: string; error?: string; state?: string } | null) => {
            if (!reply || (!reply.code && !reply.error) || !takeState(reply.state)) return;
            stop.current();
            popup.close();
            if (!reply.code) return fail(microsoftError(reply.error || ''));
            setLoading(true);
            try {
                navigate(await signInWithCode(reply.code, true), { replace: true });
            } catch (e: any) {
                fail(e.message);
            }
        };
        const read = (raw: string | null) => {
            try {
                receive(raw ? JSON.parse(raw) : null);
            } catch {
                /* not ours */
            }
        };
        const onStorage = (e: StorageEvent) => e.key === 'ms_auth_result' && read(e.newValue);
        const onMessage = (e: MessageEvent) => e.origin === window.location.origin && String(e.data?.type).startsWith('MS_AUTH_') && receive(e.data);
        const channel = 'BroadcastChannel' in window ? new BroadcastChannel('ms_auth_channel') : null;
        if (channel) channel.onmessage = (e) => receive(e.data);
        window.addEventListener('storage', onStorage);
        window.addEventListener('message', onMessage);
        const poll = window.setInterval(() => {
            read(localStorage.getItem('ms_auth_result'));
            // Free the button when the window is closed, but keep listening: some browsers report "closed" too early
            if (popup.closed) setLoading(false);
        }, 500);
        stop.current = () => {
            stop.current = () => undefined;
            window.clearInterval(poll);
            channel?.close();
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('message', onMessage);
            localStorage.removeItem('ms_auth_result');
        };
        try {
            popup.location.href = await microsoftUrl(newState());
        } catch (e: any) {
            stop.current();
            popup.close();
            fail(e.message);
        }
    };

    const greeting = greetingAt(useNow().getHours());

    return (
        <AuthShell
            footer={
                <p className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[13px] text-slate-500">
                    <span>© {new Date().getFullYear()} Innovyx Tech Labs LLP</span>
                    <Link to="/privacy-policy" className="rounded py-1 font-semibold text-slate-700 underline-offset-4 hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
                        Privacy policy
                    </Link>
                </p>
            }
        >
            <div className="flex items-center gap-3.5">
                <img src={peopleSuiteMark} alt="" width={480} height={264} className="h-11 w-auto lg:h-14" />
                <span className="text-xl font-extrabold tracking-tight text-slate-900 lg:text-[22px]">People Suite</span>
            </div>

            <div className="mt-8 lg:mt-14 [@media(max-height:700px)]:mt-7">
                <h1 className="text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] text-slate-900 sm:text-5xl xl:text-[56px]">{greeting}</h1>
                <p className="mt-3 text-pretty text-base leading-relaxed text-slate-600 lg:mt-4 lg:text-lg">Sign in with your work account to check in, apply for leave and see your payslips.</p>
            </div>

            <div className="mt-8 lg:mt-10 [@media(max-height:700px)]:mt-6">
                {error && (
                    <div role="alert" className="mb-4 flex items-start gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800">
                        <IconInfoCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        <span className="min-w-0 flex-1 break-words font-semibold">{error}</span>
                        <button
                            type="button"
                            onClick={() => setError('')}
                            aria-label="Dismiss error"
                            className="-m-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-rose-600 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-300"
                        >
                            <IconX className="h-4 w-4" />
                        </button>
                    </div>
                )}

                <button
                    type="button"
                    onClick={handleMicrosoftLogin}
                    disabled={loading}
                    aria-busy={loading}
                    className="group flex h-[60px] w-full items-center gap-3 whitespace-nowrap rounded-2xl bg-brand pl-2.5 pr-4 text-[15px] sm:gap-4 sm:pr-5 sm:text-base font-bold text-white shadow-[0_18px_36px_-16px_rgb(var(--brand)/0.7)] transition-colors duration-200 hover:bg-brand-700 active:bg-brand-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/35 disabled:cursor-wait"
                >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white">{loading ? <IconLoader className="h-5 w-5 animate-spin text-brand" /> : <MicrosoftLogo />}</span>
                    <span className="flex-1 text-left">{loading ? 'Connecting to Microsoft…' : 'Continue with Microsoft'}</span>
                    {!loading && (
                        <svg className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                        </svg>
                    )}
                </button>
                <p className="mt-4 text-sm leading-relaxed text-slate-600">Microsoft opens in a small window. If you don’t see it, allow pop‑ups for this site.</p>
            </div>

            <p className="mt-7 border-t border-slate-200 pt-5 text-sm leading-relaxed text-slate-600 lg:mt-10 lg:pt-6 [@media(max-height:700px)]:mt-5 [@media(max-height:700px)]:pt-4">
                <span className="font-bold text-slate-900">Can’t sign in?</span> Ask your HR or IT administrator to check that your account is active.
            </p>
        </AuthShell>
    );
};

export default LoginBoxed;
