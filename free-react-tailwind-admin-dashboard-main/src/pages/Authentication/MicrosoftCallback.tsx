import { useEffect, useState, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { MicrosoftLogo } from './AuthShell';

const MicrosoftCallback = () => {
    const [searchParams] = useSearchParams();
    const [error, setError] = useState<string>('');
    const processedRef = useRef(false);

    useEffect(() => {
        if (processedRef.current) return;
        processedRef.current = true;

        const code = searchParams.get('code');
        const oauthError = searchParams.get('error');
        const oauthErrorDesc = searchParams.get('error_description');
        const state = searchParams.get('state');

        // Opened by the sign-in page or the calendar, in a small window or a new tab
        const isPopup = !!state?.startsWith('ms_popup');

        if (isPopup) {
            const errorMsg = oauthErrorDesc || oauthError || '';
            const payload = errorMsg
                ? { error: `${oauthError || ''} ${errorMsg}`, state }
                : { code: code || '', state };

            // 1. Store auth result in localStorage for parent window polling
            try {
                localStorage.setItem('ms_auth_result', JSON.stringify({ ...payload, timestamp: Date.now() }));
            } catch (e) {}

            // 2. BroadcastChannel to notify parent window
            try {
                const channel = new BroadcastChannel('ms_auth_channel');
                channel.postMessage(payload);
                // Keep channel open briefly for message dispatch before closing
                setTimeout(() => {
                    try {
                        channel.close();
                    } catch (e) {}
                }, 2000);
            } catch (e) {}

            // 3. postMessage to window.opener if available
            try {
                if (window.opener && !window.opener.closed) {
                    window.opener.postMessage(
                        { type: errorMsg ? 'MS_AUTH_ERROR' : 'MS_AUTH_CODE', ...payload },
                        window.location.origin
                    );
                }
            } catch (e) {}

            // 4. Close popup immediately so main window can resume
            try {
                window.close();
            } catch (e) {}

            const closeInterval = setInterval(() => {
                try {
                    window.close();
                } catch (e) {}
            }, 50);

            setTimeout(() => {
                clearInterval(closeInterval);
            }, 3000);

            // Popups stop here - NEVER navigate anywhere from the popup
            return;
        }

        // Not started from this site, so the code in the address is not used
        setError('This sign-in link is not valid. Start again from the sign-in page.');
    }, [searchParams]);

    return (
        <div className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-b from-slate-50 to-white px-5 py-10 font-nunito dark:from-[#0b1120] dark:to-[#0b1120]">
            <div className="w-full max-w-[420px] rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_24px_60px_-24px_rgba(15,23,42,0.25)] dark:border-white/10 dark:bg-[#111a2e] sm:p-10">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-50 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
                    <MicrosoftLogo className="h-8 w-8" />
                </div>

                {!error ? (
                    <div role="status" aria-live="polite" className="mt-6">
                        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Signing you in</h1>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">This window closes by itself and takes you back to People Suite.</p>
                        <div className="mx-auto mt-6 h-1.5 w-40 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                            <div className="h-full w-1/2 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-brand" />
                        </div>
                        <button
                            type="button"
                            onClick={() => window.close()}
                            className="mt-7 inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                        >
                            Close this window
                        </button>
                    </div>
                ) : (
                    <div className="mt-6">
                        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">We couldn’t sign you in</h1>
                        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-left text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                            {error}
                        </div>
                        <Link
                            to="/"
                            className="mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                        >
                            Back to sign in
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
};

export default MicrosoftCallback;
