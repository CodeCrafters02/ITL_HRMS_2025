import { recordLoginSuccess } from './sessionManager';

const API = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
const STATE_KEY = 'ms_auth_state';
export const redirectUri = () => `${window.location.origin}/auth/callback/microsoft`;
export const HOME: Record<string, string> = { master: '/master/dashboard', admin: '/admin/hub', employee: '/employee/hub' };

/** A one-time mark sent along to Microsoft. A reply without it was not started here and is ignored. */
export const newState = () => {
    const state = `ms_popup.${Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    localStorage.setItem(STATE_KEY, state);
    return state;
};
export const takeState = (state?: string | null) => {
    const ok = !!state && localStorage.getItem(STATE_KEY) === state;
    if (ok) localStorage.removeItem(STATE_KEY);
    return ok;
};

/** Microsoft's own error text is long and technical */
export const microsoftError = (error: string) => (/access_denied|cancel/i.test(error) ? 'Sign-in was cancelled. Try again when you are ready.' : 'Microsoft could not sign you in. Try again, or ask your administrator for help.');

const answer = async (res: Response, fallback: string) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || fallback);
    return data;
};
const reach = (url: string, init?: RequestInit) =>
    fetch(url, init).catch(() => {
        throw new Error('The server did not answer. Check your connection and try again.');
    });

export const microsoftUrl = async (state: string): Promise<string> => {
    const data = await answer(await reach(`${API}/app/microsoft-auth-url/?redirect_uri=${encodeURIComponent(redirectUri())}&state=${state}`), 'Microsoft sign-in is not available right now. Try again in a moment.');
    if (!data.auth_url) throw new Error('Microsoft sign-in is not available right now. Try again in a moment.');
    return data.auth_url;
};

/** Trades Microsoft's code for a session and returns the first page to open */
export const signInWithCode = async (code: string, remember: boolean): Promise<string> => {
    const data = await answer(await reach(`${API}/app/microsoft-login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, redirect_uri: redirectUri() }) }), 'We could not sign you in. Try again in a moment.');
    if (!HOME[data.role]) throw new Error('Your account has no role yet. Ask your administrator to set one.');
    const keep: Record<string, unknown> = {
        access_token: data.access,
        refresh_token: data.refresh,
        user_role: data.role,
        user_id: data.id,
        username: data.username,
        is_reporting_manager: !!data.is_reporting_manager,
        first_name: data.first_name || '',
        last_name: data.last_name || '',
    };
    if (String(data.username || '').includes('@')) keep.user_email = data.username;
    if (data.ms_access_token) keep.ms_calendar_token = data.ms_access_token;
    if (data.ms_refresh_token) keep.ms_refresh_token = data.ms_refresh_token;
    Object.entries(keep).forEach(([k, v]) => localStorage.setItem(k, String(v)));
    recordLoginSuccess(remember);
    if (data.role === 'employee') {
        if (!localStorage.getItem(`hrms_leave_intro_ack_${data.id}`)) sessionStorage.setItem('hrms_leave_intro_pulse', '1');
        if (!localStorage.getItem(`hrms_checkin_intro_ack_${data.id}`)) sessionStorage.setItem('hrms_checkin_intro_pulse', '1');
    }
    return HOME[data.role];
};
