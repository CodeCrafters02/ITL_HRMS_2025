import Swal from 'sweetalert2';
import { masterButton } from './Button';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

export class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

const FIELD_LABELS: Record<string, string> = {
    non_field_errors: '',
    detail: '',
    error: '',
    admin_username_input: 'Admin username',
    admin_email_input: 'Admin email',
    admin_password: 'Admin password',
    phone_number: 'Phone number',
    first_name: 'First name',
    last_name: 'Last name',
    aadhar_no: '',
    pan_no: '',
    ifsc_code: '',
    account_no: '',
    mobile: '',
    guardian_mobile: '',
    username: '',
    new_password: '',
    date_of_birth: '',
    photo: 'Photo',
    aadhar_card: 'Aadhaar card',
    pan_card: 'PAN card',
};

const labelFor = (key: string) => (key in FIELD_LABELS ? FIELD_LABELS[key] : key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '));

/** Turns a DRF error body ({field: [msg]}, {detail: msg}, [msg] ...) into readable text. */
export const formatApiError = (body: unknown, fallback = 'Something went wrong. Please try again.'): string => {
    if (!body) return fallback;
    if (typeof body === 'string') return body.length > 300 ? fallback : body;
    if (Array.isArray(body)) return body.map((item) => formatApiError(item, '')).filter(Boolean).join(' ') || fallback;
    if (typeof body === 'object') {
        const lines = Object.entries(body as Record<string, unknown>)
            .map(([key, value]) => {
                const text = formatApiError(value, '');
                const label = labelFor(key);
                return text ? (label ? `${label}: ${text}` : text) : '';
            })
            .filter(Boolean);
        return lines.join('\n') || fallback;
    }
    return String(body);
};

interface RequestOptions {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    params?: QueryParams;
    body?: Record<string, unknown> | FormData;
    signal?: AbortSignal;
}

/** Authenticated request against the HRMS API. Throws ApiError with a readable message. */
export async function apiRequest<T = any>(path: string, { method = 'GET', params, body, signal }: RequestOptions = {}): Promise<T> {
    const url = new URL(`${API_BASE_URL}${path}`);
    Object.entries(params || {}).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });

    const headers: Record<string, string> = {};
    const token = localStorage.getItem('access_token');
    if (token) headers.Authorization = `Bearer ${token}`;
    const isForm = body instanceof FormData;
    if (body && !isForm) headers['Content-Type'] = 'application/json';

    const response = await fetch(url.toString(), {
        method,
        headers,
        signal,
        body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
    }).catch((e) => {
        throw e?.name === 'AbortError' ? e : new Error(plainError());
    });

    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(formatApiError(data, `Request failed (${response.status}).`), response.status);
    return data as T;
}

/** "2025-11-04" or a full timestamp as "4 Nov 2025" */
export const formatDate = (value?: string | null) => {
    if (!value) return '';
    // A plain date is read as local time, so it can never slip to the day before
    const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

// Alert titles use titleText, not title: they contain people's names, which must never be read as HTML
const ALERT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>';

export const notifySuccess = (message: string) =>
    Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        titleText: message,
        showConfirmButton: false,
        timer: 2800,
        timerProgressBar: true,
        customClass: { popup: 'sweet-alerts' },
    });

/** The browser's own wording for "no answer from the server" means nothing to people */
export const plainError = (message?: string) => (!message || /failed to fetch|networkerror|load failed/i.test(message) ? 'The server did not answer. Check your connection and try again.' : message);

export const notifyError = (message: string, title = 'Something went wrong') =>
    Swal.fire({
        icon: 'error',
        iconHtml: ALERT_ICON,
        titleText: title,
        text: plainError(message),
        confirmButtonText: 'OK',
        buttonsStyling: false,
        backdrop: 'rgb(var(--brand-950) / 0.45)',
        customClass: { popup: 'master-confirm', icon: 'master-confirm-icon', confirmButton: masterButton('primary') },
    });

export const confirmDanger = async (title: string, text: string, confirmText = 'Yes, delete') => {
    const result = await Swal.fire({
        icon: 'warning',
        iconHtml: ALERT_ICON,
        titleText: title,
        text,
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: 'Cancel',
        reverseButtons: true,
        focusCancel: true,
        buttonsStyling: false,
        backdrop: 'rgb(var(--brand-950) / 0.45)',
        customClass: { popup: 'master-confirm', icon: 'master-confirm-icon', confirmButton: masterButton('danger'), cancelButton: masterButton('secondary') },
    });
    return result.isConfirmed;
};

/** Confirmation for something that is not a deletion, e.g. approving a request */
export const confirmAction = async (title: string, text: string, confirmText: string) => {
    const result = await Swal.fire({
        titleText: title,
        text,
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: 'Cancel',
        reverseButtons: true,
        buttonsStyling: false,
        backdrop: 'rgb(var(--brand-950) / 0.45)',
        customClass: { popup: 'master-confirm', confirmButton: masterButton('primary'), cancelButton: masterButton('secondary') },
    });
    return result.isConfirmed;
};

/** Asks for a written reason. Returns null when cancelled. */
export const askReason = async (title: string, text: string, confirmText: string): Promise<string | null> => {
    const result = await Swal.fire({
        titleText: title,
        text,
        input: 'textarea',
        inputPlaceholder: 'Write the reason',
        inputAttributes: { 'aria-label': 'Reason', maxlength: '500' },
        inputValidator: (value) => (value.trim() ? null : 'Write a reason so the employee knows why.'),
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: 'Cancel',
        reverseButtons: true,
        buttonsStyling: false,
        backdrop: 'rgb(var(--brand-950) / 0.45)',
        customClass: { popup: 'master-confirm', input: 'master-confirm-input', confirmButton: masterButton('danger'), cancelButton: masterButton('secondary') },
    });
    return result.isConfirmed ? String(result.value).trim() : null;
};

/** Full list for a dropdown. Returns an empty list when it cannot be read. */
export const fetchOptions = async <T = any>(path: string, params: QueryParams = {}): Promise<T[]> => {
    const rows: T[] = [];
    try {
        for (let page = 1; page <= 50; page++) {
            const d = await apiRequest<any>(path, { params: { page_size: 1000, ...params, ...(page > 1 && { page }) } });
            if (Array.isArray(d)) return d;
            rows.push(...(d?.results || []));
            if (!d?.next) break;
        }
    } catch {
        // keep the pages that did load
    }
    return rows;
};
