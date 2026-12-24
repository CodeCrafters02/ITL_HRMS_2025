import { newState, takeState } from '../../utils/signIn';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { authFetch } from '../../utils/authFetch';
import IconMicrosoft from '../Icon/IconMicrosoft';
import {
    AdminPage, Button, DetailGrid, FilePicker, FormField, FormGrid, MASTER_CARD, MasterModal, ModalBody, ModalFooter, Notice, SearchInput, ToggleRow,
    apiRequest, confirmDanger, formatDate, masterButton, notifyError, notifySuccess,
} from '../Master';
import IconCalendar from '../Icon/IconCalendar';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
const MS_GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

/** Today in the user's own time zone (toISOString gives yesterday before 5:30 am in India) */
const localToday = () => new Date().toLocaleDateString('en-CA');
const inMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const safeUrl = (url?: string) => (url && /^https:\/\//i.test(url) ? url : '');

type OpenEvent = { source: 'company' | 'microsoft'; title: string; when: string; description: string; location: string; teamsLink: string; webLink: string; msEventId?: string; companyEventId?: number };

function calendarTimeZone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

function defaultVisibleRange(): { start: Date; end: Date } {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth() + 3, 0, 23, 59, 59, 999);
    return { start, end };
}

function extractEmailAddressesFromText(raw: string): string[] {
    if (!raw?.trim()) return [];
    const re = /\b[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}\b/g;
    const seen = new Set<string>();
    const out: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
        const s = m[0].toLowerCase();
        if (seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    return out;
}

function formatMicrosoftApiError(status: number, errBody: any): string {
    const msg = errBody?.error?.message || `HTTP ${status}`;
    const code = errBody?.error?.code;
    return code ? `${msg} (${code})` : msg;
}

// ─────────────────────────────────────────────────────────────
// Microsoft Graph API Helpers
// ─────────────────────────────────────────────────────────────

type MsOutlookEvent = {
    id: string;
    subject?: string;
    bodyPreview?: string;
    body?: { contentType?: string; content?: string };
    start?: { dateTime?: string; timeZone?: string };
    end?: { dateTime?: string; timeZone?: string };
    isAllDay?: boolean;
    location?: { displayName?: string };
    webLink?: string;
    isOnlineMeeting?: boolean;
    onlineMeeting?: { joinUrl?: string };
    categories?: string[];
};

async function fetchMicrosoftEvents(accessToken: string, startIso: string, endIso: string): Promise<MsOutlookEvent[]> {
    const tz = calendarTimeZone();
    const url = `${MS_GRAPH_BASE}/me/calendarView?startDateTime=${encodeURIComponent(startIso)}&endDateTime=${encodeURIComponent(endIso)}&$top=250&$select=id,subject,bodyPreview,body,start,end,isAllDay,location,webLink,isOnlineMeeting,onlineMeeting,categories`;
    const res = await fetch(url, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            Prefer: `outlook.timezone="${tz}"`,
        },
    });

    if (res.status === 401) {
        const e = new Error('Your Outlook connection has expired. Connect it again to see your events.');
        (e as any).code = 401;
        throw e;
    }
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(formatMicrosoftApiError(res.status, errBody));
    }

    const data = await res.json();
    return Array.isArray(data.value) ? data.value : [];
}

async function insertMicrosoftEvent(accessToken: string, body: Record<string, unknown>): Promise<MsOutlookEvent> {
    const tz = calendarTimeZone();
    const res = await fetch(`${MS_GRAPH_BASE}/me/events`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Prefer: `outlook.timezone="${tz}"`,
        },
        body: JSON.stringify(body),
    });

    if (res.status === 401) {
        const e = new Error('Your Outlook connection has expired. Connect it again to see your events.');
        (e as any).code = 401;
        throw e;
    }
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const err = new Error(formatMicrosoftApiError(res.status, errBody));
        (err as any).status = res.status;
        (err as any).body = errBody;
        throw err;
    }

    return res.json();
}

async function deleteMicrosoftEvent(accessToken: string, eventId: string): Promise<void> {
    const res = await fetch(`${MS_GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 401) {
        const e = new Error('Your Outlook connection has expired. Connect it again to see your events.');
        (e as any).code = 401;
        throw e;
    }
    if (res.status === 204 || res.status === 200 || res.status === 404) return;
    const errBody = await res.json().catch(() => ({}));
    throw new Error(formatMicrosoftApiError(res.status, errBody));
}

async function patchMicrosoftEvent(accessToken: string, eventId: string, body: Record<string, unknown>): Promise<void> {
    const tz = calendarTimeZone();
    const res = await fetch(`${MS_GRAPH_BASE}/me/events/${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Prefer: `outlook.timezone="${tz}"`,
        },
        body: JSON.stringify(body),
    });

    if (res.status === 401) {
        const e = new Error('Your Outlook connection has expired. Connect it again to see your events.');
        (e as any).code = 401;
        throw e;
    }
    if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(formatMicrosoftApiError(res.status, errBody));
    }
}

// ─────────────────────────────────────────────────────────────
// Company Holiday & Event Definitions
// ─────────────────────────────────────────────────────────────

type CompanyCalEvent = {
    id: number;
    name: string;
    date: string;
    description?: string;
    is_holiday?: boolean;
};

type CompanyGuest = {
    id: number;
    email: string;
    first_name?: string;
    last_name?: string;
    role?: string;
};

const HRMS_HOLIDAY_SYNC_KEY = 'hrms_outlook_company_holiday_map_v1';

type HolidayOutlookSyncEntry = { msEventId: string; fingerprint: string };

function holidaySyncMapStorageKey() {
    const u = localStorage.getItem('username') || 'anon';
    return `${HRMS_HOLIDAY_SYNC_KEY}_${u}`;
}

function readHolidaySyncMap(): Record<string, HolidayOutlookSyncEntry> {
    try {
        const raw = localStorage.getItem(holidaySyncMapStorageKey());
        if (!raw) return {};
        const p = JSON.parse(raw);
        return p && typeof p === 'object' ? p : {};
    } catch {
        return {};
    }
}

function writeHolidaySyncMap(m: Record<string, HolidayOutlookSyncEntry>) {
    localStorage.setItem(holidaySyncMapStorageKey(), JSON.stringify(m));
}

function addDaysToDateString(dateStr: string, days = 1): string {
    const raw = String(dateStr || '').trim().slice(0, 10);
    const parts = raw.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        const d = new Date(parts[0], parts[1] - 1, parts[2] + days);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }
    const d = new Date(dateStr);
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function fingerprintCompanyHoliday(h: CompanyCalEvent): string {
    return `${h.date}|${h.name}|${(h.description || '').trim()}`;
}

function buildCompanyHolidayOutlookBody(h: CompanyCalEvent): Record<string, unknown> {
    const tz = calendarTimeZone();
    const startDate = String(h.date || '').trim().slice(0, 10);
    const endDate = addDaysToDateString(startDate, 1);

    return {
        subject: `[Company] ${h.name}`,
        body: {
            contentType: 'Text',
            content: [h.description?.trim(), 'Synced from company calendar (HRMS).'].filter(Boolean).join('\n\n'),
        },
        start: { dateTime: `${startDate}T00:00:00`, timeZone: tz },
        end: { dateTime: `${endDate}T00:00:00`, timeZone: tz },
        isAllDay: true,
        categories: ['HRMS Company Holiday'],
    };
}

async function syncCompanyHolidaysToUserOutlook(accessToken: string, holidays: CompanyCalEvent[]): Promise<void> {
    let map = readHolidaySyncMap();
    const currentIds = new Set(holidays.map((h) => String(h.id)));

    for (const idStr of Object.keys(map)) {
        if (!currentIds.has(idStr)) {
            try {
                await deleteMicrosoftEvent(accessToken, map[idStr].msEventId);
            } catch {
                /* already removed or token issue */
            }
            const next = { ...map };
            delete next[idStr];
            map = next;
        }
    }

    for (const h of holidays) {
        const idStr = String(h.id);
        const fp = fingerprintCompanyHoliday(h);
        const body = buildCompanyHolidayOutlookBody(h);
        const existing = map[idStr];
        if (!existing) {
            try {
                const created = await insertMicrosoftEvent(accessToken, body);
                if (created.id) {
                    map = { ...map, [idStr]: { msEventId: created.id, fingerprint: fp } };
                }
            } catch {
                /* ignore */
            }
        } else if (existing.fingerprint !== fp) {
            try {
                await patchMicrosoftEvent(accessToken, existing.msEventId, body);
                map = { ...map, [idStr]: { ...existing, fingerprint: fp } };
            } catch {
                try {
                    const created = await insertMicrosoftEvent(accessToken, body);
                    if (created.id) {
                        map = { ...map, [idStr]: { msEventId: created.id, fingerprint: fp } };
                    }
                } catch {
                    /* ignore */
                }
            }
        }
    }

    writeHolidaySyncMap(map);
}

// ─────────────────────────────────────────────────────────────
// Token Storage & Refresh
// ─────────────────────────────────────────────────────────────

function getStoredMsToken(): string | null {
    return localStorage.getItem('ms_calendar_token') || null;
}

function setStoredMsToken(token: string, refreshToken?: string) {
    localStorage.setItem('ms_calendar_token', token);
    if (refreshToken) {
        localStorage.setItem('ms_refresh_token', refreshToken);
    }
}

function clearStoredMsToken() {
    localStorage.removeItem('ms_calendar_token');
    localStorage.removeItem('ms_refresh_token');
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────

export type CompanyCalendarProps = {
    variant?: 'page' | 'widget';
};

export const CompanyMicrosoftCalendar = ({ variant = 'page' }: CompanyCalendarProps) => {
    const embedded = variant === 'widget';
    const userRole = localStorage.getItem('user_role') || '';
    const isAdmin = userRole === 'admin';
    const [addingCompany, setAddingCompany] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [opened, setOpened] = useState<OpenEvent | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [guestSearch, setGuestSearch] = useState('');

    const [visibleRange, setVisibleRange] = useState(defaultVisibleRange);
    const [companyEvents, setCompanyEvents] = useState<CompanyCalEvent[]>([]);
    const [loadingCompany, setLoadingCompany] = useState(false);

    const [msToken, setMsToken] = useState<string | null>(getStoredMsToken());
    const [msFcEvents, setMsFcEvents] = useState<any[]>([]);
    const [loadingMs, setLoadingMs] = useState(false);
    const [msError, setMsError] = useState<string | null>(null);
    const [refreshTick, setRefreshTick] = useState(0);

    // Add Event Modal (Outlook)
    const [addOpen, setAddOpen] = useState(false);
    const [eventTitle, setEventTitle] = useState('');
    const [eventDate, setEventDate] = useState(() => localToday());
    const [eventStart, setEventStart] = useState('10:00');
    const [eventEnd, setEventEnd] = useState('11:00');
    const [eventAllDay, setEventAllDay] = useState(false);
    const [eventLocation, setEventLocation] = useState('');
    const [eventDesc, setEventDesc] = useState('');
    const [eventWithTeams, setEventWithTeams] = useState(true);
    const [externalEmails, setExternalEmails] = useState('');
    const [selectedGuestIds, setSelectedGuestIds] = useState<number[]>([]);
    const [companyGuests, setCompanyGuests] = useState<CompanyGuest[]>([]);
    const [loadingGuests, setLoadingGuests] = useState(false);
    const [saveBusy, setSaveBusy] = useState(false);

    // Admin Add Company Holiday/Event Form
    const [coName, setCoName] = useState('');
    const [coDate, setCoDate] = useState(() => localToday());
    const [coDesc, setCoDesc] = useState('');
    const [coIsHoliday, setCoIsHoliday] = useState(true);
    const [coSaving, setCoSaving] = useState(false);

    // Admin Excel Import
    const [importFile, setImportFile] = useState<File | null>(null);
    const [importBusy, setImportBusy] = useState(false);

    // ─────────────────────────────────────────────────────────────
    // Fetch Company Events from HRMS
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoadingCompany(true);
            try {
                const res = await authFetch(`${API_BASE_URL}/app/calendar-events/`);
                const data = await res.json().catch(() => null);
                if (!res.ok) throw new Error(data?.detail || 'Failed to load company calendar');
                const list = Array.isArray(data) ? data : data?.results || [];
                if (!cancelled) setCompanyEvents(list);
            } catch (e: any) {
                if (!cancelled && !embedded) {
                    notifyError(e?.message || 'Refresh the page to try again.', 'Could not load the company calendar');
                }
            } finally {
                if (!cancelled) setLoadingCompany(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [embedded]);

    // ─────────────────────────────────────────────────────────────
    // Fetch Company Guests for Event Creation
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!addOpen) return;
        let cancelled = false;
        (async () => {
            setLoadingGuests(true);
            try {
                const res = await authFetch(`${API_BASE_URL}/app/chat/users/`);
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data?.detail || 'Failed to load company directory');
                const list: CompanyGuest[] = Array.isArray(data?.results) ? data.results : [];
                if (!cancelled) setCompanyGuests(list);
            } catch {
                if (!cancelled) setCompanyGuests([]);
            } finally {
                if (!cancelled) setLoadingGuests(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [addOpen]);

    // ─────────────────────────────────────────────────────────────
    // Token Refresh Helper
    // ─────────────────────────────────────────────────────────────
    const refreshMsToken = useCallback(async (): Promise<string | null> => {
        const rt = localStorage.getItem('ms_refresh_token');
        if (!rt) return null;
        try {
            const res = await authFetch(`${API_BASE_URL}/app/microsoft-calendar-token/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'refresh', refresh_token: rt }),
            });
            if (res.ok) {
                const data = await res.json();
                if (data.access_token) {
                    setStoredMsToken(data.access_token, data.refresh_token);
                    setMsToken(data.access_token);
                    return data.access_token;
                }
            }
        } catch {}
        return null;
    }, []);

    // ─────────────────────────────────────────────────────────────
    // Fetch Microsoft Outlook Calendar Events
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!msToken) {
            setMsFcEvents([]);
            return;
        }

        let cancelled = false;
        (async () => {
            setLoadingMs(true);
            setMsError(null);
            try {
                const startIso = visibleRange.start.toISOString();
                const endIso = visibleRange.end.toISOString();
                let events: MsOutlookEvent[] = [];
                try {
                    events = await fetchMicrosoftEvents(msToken, startIso, endIso);
                } catch (err: any) {
                    if (err?.code === 401) {
                        const newToken = await refreshMsToken();
                        if (newToken && !cancelled) {
                            events = await fetchMicrosoftEvents(newToken, startIso, endIso);
                        } else {
                            throw err;
                        }
                    } else {
                        throw err;
                    }
                }

                if (cancelled) return;

                const mapped = events.map((ev) => {
                    const allDay = !!ev.isAllDay;
                    const start = allDay ? ev.start?.dateTime?.slice(0, 10) : ev.start?.dateTime;
                    const end = allDay ? ev.end?.dateTime?.slice(0, 10) : ev.end?.dateTime;
                    if (!start) return null;

                    return {
                        id: `ms-${ev.id}`,
                        title: ev.subject || '(No title)',
                        start,
                        end: end || start,
                        allDay,
                        className: 'info',
                        extendedProps: {
                            source: 'microsoft' as const,
                            description: ev.bodyPreview || '',
                            location: ev.location?.displayName || '',
                            teamsMeetingLink: ev.onlineMeeting?.joinUrl || '',
                            webLink: ev.webLink || '',
                            msEventId: ev.id,
                            isCompanyHoliday: ev.categories?.includes('HRMS Company Holiday'),
                        },
                    };
                }).filter(Boolean);

                setMsFcEvents(mapped);
            } catch (e: any) {
                if (!cancelled) {
                    setMsFcEvents([]);
                    if (e?.code === 401) {
                        clearStoredMsToken();
                        setMsToken(null);
                    }
                    setMsError(e?.message || 'Microsoft Outlook Calendar sync failed');
                }
            } finally {
                if (!cancelled) setLoadingMs(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [visibleRange, msToken, refreshTick, refreshMsToken]);

    // ─────────────────────────────────────────────────────────────
    // Sync Company Holidays to Outlook
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!msToken || loadingCompany) return;
        const holidayList = companyEvents.filter((e) => e.is_holiday);
        let cancelled = false;
        const timer = window.setTimeout(() => {
            (async () => {
                try {
                    await syncCompanyHolidaysToUserOutlook(msToken, holidayList);
                    if (!cancelled) setRefreshTick((t) => t + 1);
                } catch {}
            })();
        }, 800);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [msToken, companyEvents, loadingCompany]);

    // ─────────────────────────────────────────────────────────────
    // Connect / Disconnect Microsoft Outlook
    // ─────────────────────────────────────────────────────────────
    const handleConnectMicrosoft = async () => {
        try {
            setMsError(null);
            const redirectUri = window.location.origin + '/auth/callback/microsoft';
            const state = newState();
            const scopes = 'openid profile email User.Read Calendars.ReadWrite offline_access';

            const res = await fetch(
                `${API_BASE_URL}/app/microsoft-auth-url/?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=${encodeURIComponent(scopes)}`
            );
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                notifyError(err.detail || 'Try again in a moment.', 'Could not open Microsoft sign-in');
                return;
            }

            const data = await res.json();
            if (!data.auth_url) {
                notifyError('Try again in a moment.', 'Could not open Microsoft sign-in');
                return;
            }

            const width = 600;
            const height = 720;
            const left = window.screenX + (window.outerWidth - width) / 2;
            const top = window.screenY + (window.outerHeight - height) / 2;

            localStorage.removeItem('ms_auth_result');
            localStorage.setItem('ms_auth_in_progress', 'true');

            const popup = window.open(
                data.auth_url,
                'ms_calendar_popup',
                `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes,scrollbars=yes`
            );

            if (!popup) {
                notifyError('Allow pop-ups for this site, then connect Outlook again.', 'Your browser blocked the sign-in window');
                return;
            }

            const exchangeCode = async (code: string) => {
                try {
                    const tokenRes = await authFetch(`${API_BASE_URL}/app/microsoft-calendar-token/`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            action: 'exchange',
                            code,
                            redirect_uri: redirectUri,
                        }),
                    });
                    const tokenData = await tokenRes.json();
                    if (!tokenRes.ok || !tokenData.access_token) {
                        throw new Error(tokenData?.detail || 'Failed to retrieve access token from Microsoft.');
                    }

                    setStoredMsToken(tokenData.access_token, tokenData.refresh_token);
                    setMsToken(tokenData.access_token);
                    setRefreshTick((t) => t + 1);
                    notifySuccess('Outlook calendar connected.');
                } catch (err: any) {
                    notifyError(err?.message || 'Try again in a moment.', 'Could not connect Outlook');
                }
            };

            // BroadcastChannel listener
            let handled = false;
            let channel: BroadcastChannel | null = null;
            try {
                channel = new BroadcastChannel('ms_auth_channel');
                channel.onmessage = (event) => {
                    if (handled) return;
                    if (event.data?.code && takeState(event.data.state)) {
                        handled = true;
                        cleanup();
                        exchangeCode(event.data.code);
                    }
                };
            } catch {}

            const handleStorage = (e: StorageEvent) => {
                if (handled || e.key !== 'ms_auth_result' || !e.newValue) return;
                try {
                    const parsed = JSON.parse(e.newValue);
                    if (parsed?.code && takeState(parsed.state)) {
                        handled = true;
                        cleanup();
                        exchangeCode(parsed.code);
                    }
                } catch {}
            };
            window.addEventListener('storage', handleStorage);

            const handleMsg = (e: MessageEvent) => {
                if (handled || e.origin !== window.location.origin) return;
                if (e.data?.type === 'MS_AUTH_CODE' && e.data?.code && takeState(e.data.state)) {
                    handled = true;
                    cleanup();
                    exchangeCode(e.data.code);
                }
            };
            window.addEventListener('message', handleMsg);

            const interval = setInterval(() => {
                if (popup.closed && !handled) {
                    cleanup();
                }
            }, 1000);

            const cleanup = () => {
                clearInterval(interval);
                window.removeEventListener('storage', handleStorage);
                window.removeEventListener('message', handleMsg);
                if (channel) {
                    try {
                        channel.close();
                    } catch {}
                }
                localStorage.removeItem('ms_auth_in_progress');
                localStorage.removeItem('ms_auth_result');
            };
        } catch (err: any) {
            notifyError(err?.message || 'Try again in a moment.', 'Could not open Microsoft sign-in');
        }
    };

    const handleDisconnectMicrosoft = () => {
        clearStoredMsToken();
        setMsToken(null);
        setMsFcEvents([]);
        notifySuccess('Outlook calendar disconnected.');
    };

    // ─────────────────────────────────────────────────────────────
    // Add Outlook Event Modal Handlers
    // ─────────────────────────────────────────────────────────────
    const openAddModal = (dateStr?: string) => {
        const d = dateStr || localToday();
        setEventDate(d);
        setEventTitle('');
        setEventStart('10:00');
        setEventEnd('11:00');
        setEventAllDay(false);
        setEventLocation('');
        setEventDesc('');
        setEventWithTeams(true);
        setExternalEmails('');
        setSelectedGuestIds([]);
        setGuestSearch('');
        setAddOpen(true);
    };

    const submitOutlookEvent = async (e: FormEvent) => {
        e.preventDefault();
        const title = eventTitle.trim();
        if (!title) {
            notifyError('Enter a title for the event.', 'Title is missing');
            return;
        }
        if (!msToken) {
            notifyError('Connect your Outlook calendar first.', 'Outlook is not connected');
            return;
        }

        if (!eventAllDay && inMinutes(eventEnd) <= inMinutes(eventStart)) {
            notifyError('Choose an end time after the start time.', 'Check the times');
            return;
        }

        setSaveBusy(true);
        try {
            const tz = calendarTimeZone();
            const emailSet = new Set<string>();
            for (const id of selectedGuestIds) {
                const u = companyGuests.find((g) => g.id === id);
                const em = (u?.email || '').trim().toLowerCase();
                if (em) emailSet.add(em);
            }
            for (const em of extractEmailAddressesFromText(externalEmails)) {
                emailSet.add(em);
            }
            const attendeesList = Array.from(emailSet).map((email) => ({
                emailAddress: { address: email },
                type: 'required',
            }));

            let startDt: string;
            let endDt: string;

            if (eventAllDay) {
                const sDate = String(eventDate || '').trim().slice(0, 10);
                startDt = `${sDate}T00:00:00`;
                endDt = `${addDaysToDateString(sDate, 1)}T00:00:00`;
            } else {
                startDt = `${eventDate}T${eventStart}:00`;
                endDt = `${eventDate}T${eventEnd}:00`;
            }

            const body: Record<string, unknown> = {
                subject: title,
                body: {
                    contentType: 'Text',
                    content: eventDesc.trim(),
                },
                start: { dateTime: startDt, timeZone: tz },
                end: { dateTime: endDt, timeZone: tz },
                isAllDay: eventAllDay,
                location: eventLocation.trim() ? { displayName: eventLocation.trim() } : undefined,
                attendees: attendeesList,
            };

            if (!eventAllDay && eventWithTeams) {
                body.isOnlineMeeting = true;
                body.onlineMeetingProvider = 'teamsForBusiness';
            }

            try {
                await insertMicrosoftEvent(msToken, body);
            } catch (err: any) {
                // If Teams meeting failed (tenant lacks Teams license), retry without onlineMeeting
                if (body.isOnlineMeeting) {
                    delete body.isOnlineMeeting;
                    delete body.onlineMeetingProvider;
                    await insertMicrosoftEvent(msToken, body);
                } else {
                    throw err;
                }
            }

            setAddOpen(false);
            setRefreshTick((t) => t + 1);

            notifySuccess(body.isOnlineMeeting || !eventWithTeams || eventAllDay ? 'Event added to Outlook.' : 'Event added to Outlook without a Teams link. Teams meetings are not available on this account.');
        } catch (err: any) {
            notifyError(err?.message || 'Try again in a moment.', 'Could not add the event');
        } finally {
            setSaveBusy(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Admin Add Company Event / Holiday
    // ─────────────────────────────────────────────────────────────
    const openCompanyForm = (date = localToday()) => {
        setCoName('');
        setCoDesc('');
        setCoDate(date);
        setCoIsHoliday(true);
        setAddingCompany(true);
    };

    const submitCompanyCalendarEntry = async (e: FormEvent) => {
        e.preventDefault();
        setCoSaving(true);
        try {
            const row = await apiRequest<CompanyCalEvent>('/app/calendar-events/', { method: 'POST', body: { name: coName.trim(), date: coDate, description: coDesc.trim(), is_holiday: coIsHoliday } });
            setCompanyEvents((prev) => [...prev, row].sort((a, b) => a.date.localeCompare(b.date)));
            setAddingCompany(false);
            notifySuccess(coIsHoliday ? 'Holiday added.' : 'Event added.');
        } catch (err: any) {
            notifyError(err?.message, 'Could not add it to the calendar');
        } finally {
            setCoSaving(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Admin Excel Holiday Import
    // ─────────────────────────────────────────────────────────────
    const ddmmyyyyToIso = (s: string) => {
        const m = String(s || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
        if (!m) return null;
        const dd = m[1].padStart(2, '0');
        const mm = m[2].padStart(2, '0');
        const yyyy = m[3];
        return `${yyyy}-${mm}-${dd}`;
    };

    const excelCellToIso = (v: any) => {
        if (v == null || v === '') return null;
        if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
        if (typeof v === 'number') {
            const d = XLSX.SSF.parse_date_code(v);
            if (!d || !d.y || !d.m || !d.d) return null;
            return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
        }
        const s = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        return ddmmyyyyToIso(s);
    };

    const extractHolidayRowsFromWorkbook = async (file: File) => {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheetName = wb.SheetNames?.[0];
        if (!sheetName) return { rows: [], unread: [] };
        const ws = wb.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) as any[][];
        if (!Array.isArray(matrix) || matrix.length === 0) return { rows: [], unread: [] };

        let headerRow = 0;
        let dateIdx = 0;
        let eventIdx = 1;
        for (let i = 0; i < Math.min(15, matrix.length); i++) {
            const row = matrix[i] || [];
            const joined = row.map((x) => String(x || '').toLowerCase()).join(' | ');
            if (joined.includes('date') && (joined.includes('event') || joined.includes('holiday') || joined.includes('name'))) {
                headerRow = i;
                const lower = row.map((x) => String(x || '').toLowerCase());
                const di = lower.findIndex((c) => c.includes('date'));
                const ei = lower.findIndex((c) => c.includes('event') || c.includes('holiday') || c.includes('name'));
                dateIdx = di >= 0 ? di : 0;
                eventIdx = ei >= 0 ? ei : dateIdx + 1;
                break;
            }
        }

        const unread: string[] = [];
        const rows: { date: string; name: string; description: string; is_holiday: boolean }[] = [];
        for (let r = headerRow + 1; r < matrix.length; r++) {
            const row = matrix[r] || [];
            const dateIso = excelCellToIso(row[dateIdx]);
            const name = String(row[eventIdx] || '').trim();
            if (!name) continue;
            if (!dateIso) {
                unread.push(name);
                continue;
            }
            rows.push({ date: dateIso, name, description: '', is_holiday: true });
        }
        return { rows, unread };
    };

    const importHolidaysFromExcel = async (e: FormEvent) => {
        e.preventDefault();
        if (!importFile) return;
        setImportBusy(true);
        try {
            const { rows, unread } = await extractHolidayRowsFromWorkbook(importFile);
            if (!rows.length) {
                notifyError('The first sheet needs a Date column and a Holiday column, with dates like 26-01-2027.', 'No holidays found in this file');
                return;
            }
            const data = await apiRequest('/app/calendar-events/bulk-import/', { method: 'POST', body: { rows } });
            const added: CompanyCalEvent[] = data.results || [];
            const ids = new Set(added.map((x) => x.id));
            setCompanyEvents((prev) => [...prev.filter((x) => !ids.has(x.id)), ...added].sort((a, b) => a.date.localeCompare(b.date)));
            setImportFile(null);
            setImportOpen(false);
            const counts = [[data.created, 'added'], [data.updated, 'updated'], [data.skipped, 'already on the calendar']].filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(', ');
            const missed = unread.length + data.invalid;
            if (missed) notifyError(`${counts ? `${counts}. ` : ''}${missed} could not be read${unread.length ? `: ${unread.slice(0, 5).join(', ')}` : ''}. Check the dates and import the file again. Holidays already added are not repeated.`, 'Some holidays were not added');
            else notifySuccess(data.created || data.updated ? `Holidays imported: ${counts}.` : 'Nothing new. Every holiday in this file is already on the calendar.');
        } catch (err: any) {
            notifyError(err?.message, 'Could not import the holidays');
        } finally {
            setImportBusy(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Event Click / Delete Handlers
    // ─────────────────────────────────────────────────────────────
    const onEventClick = useCallback(({ event, jsEvent }: any) => {
        jsEvent?.preventDefault();
        const x = event.extendedProps || {};
        const time = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
        const day = event.start ? formatDate(event.start.toLocaleDateString('en-CA')) : '';
        setOpened({
            source: x.source,
            title: event.title || 'Event',
            when: event.allDay || !event.start ? `${day}, all day` : `${day}, ${time(event.start)}${event.end ? ` to ${time(event.end)}` : ''}`,
            description: x.description || '',
            location: x.location || '',
            teamsLink: safeUrl(x.teamsMeetingLink),
            webLink: safeUrl(x.webLink),
            msEventId: x.msEventId,
            companyEventId: x.companyEventId,
        });
    }, []);

    const canDelete = Boolean(opened && (opened.source === 'microsoft' ? msToken && opened.msEventId : isAdmin && opened.companyEventId != null));

    const deleteOpened = async () => {
        if (!opened) return;
        const target = opened;
        const fromOutlook = target.source === 'microsoft';
        setOpened(null);
        if (!(await confirmDanger(`Delete ${target.title}?`, fromOutlook ? 'It will be removed from your Outlook calendar.' : 'It will be removed from the calendar for everyone in your company.'))) return;
        setDeleting(true);
        try {
            if (fromOutlook) {
                await deleteMicrosoftEvent(msToken!, target.msEventId!);
                setRefreshTick((t) => t + 1);
            } else {
                await apiRequest(`/app/calendar-events/${target.companyEventId}/`, { method: 'DELETE' });
                setCompanyEvents((prev) => prev.filter((e) => e.id !== target.companyEventId));
            }
            notifySuccess('Event deleted.');
        } catch (err: any) {
            notifyError(err?.message, 'Could not delete the event');
        } finally {
            setDeleting(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Combine Events for Display
    // ─────────────────────────────────────────────────────────────
    const companyFcEvents = useMemo(() => {
        const start = visibleRange.start;
        const end = visibleRange.end;
        return companyEvents
            .filter((e) => {
                const d = new Date(e.date + 'T12:00:00');
                return d >= start && d <= end;
            })
            .map((e) => ({
                id: `c-${e.id}`,
                title: e.name,
                start: e.date,
                allDay: true,
                className: e.is_holiday ? 'danger' : 'success',
                extendedProps: {
                    source: 'company' as const,
                    description: e.description || '',
                    companyEventId: e.id,
                },
            }));
    }, [companyEvents, visibleRange]);

    const msFcEventsForDisplay = useMemo(() => {
        // Exclude duplicate company holiday entries from Outlook layer
        return msFcEvents.filter((ev) => !ev.extendedProps?.isCompanyHoliday);
    }, [msFcEvents]);

    const combinedEvents = useMemo(() => {
        return [...companyFcEvents, ...msFcEventsForDisplay];
    }, [companyFcEvents, msFcEventsForDisplay]);

    // ─────────────────────────────────────────────────────────────
    // Calendar Panel Header & Legend
    // ─────────────────────────────────────────────────────────────
    const guests = useMemo(() => {
        const q = guestSearch.trim().toLowerCase();
        return companyGuests.filter((g) => !q || `${g.first_name || ''} ${g.last_name || ''} ${g.email}`.toLowerCase().includes(q));
    }, [companyGuests, guestSearch]);
    const toggleGuest = (id: number) => setSelectedGuestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

    const calendar = (
        <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-slate-600">
                    {[['Company holiday', 'bg-rose-600'], ['Company event', 'bg-emerald-700'], ['Your Outlook calendar', 'bg-brand']].map(([label, dot]) => (
                        <li key={label} className="flex items-center gap-2">
                            <span className={`h-2.5 w-2.5 rounded-[3px] ${dot}`} />
                            {label}
                        </li>
                    ))}
                </ul>
                <div className="flex flex-wrap items-center gap-2.5">
                    {msToken ? (
                        <>
                            <Button variant="secondary" onClick={handleDisconnectMicrosoft}>
                                Disconnect Outlook
                            </Button>
                            <Button variant="outline" onClick={() => openAddModal()}>
                                <IconMicrosoft size={16} />
                                Add Outlook event
                            </Button>
                        </>
                    ) : (
                        <Button variant="secondary" onClick={handleConnectMicrosoft}>
                            <IconMicrosoft size={16} />
                            Connect Outlook calendar
                        </Button>
                    )}
                </div>
            </div>

            {msError && (
                <div className="mb-4">
                    <Notice title="Outlook events are not showing" tone="danger">
                        {msError}
                    </Notice>
                </div>
            )}

            <div className="calendar-wrapper" aria-busy={loadingCompany || loadingMs || deleting}>
                <FullCalendar
                    plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                    initialView="dayGridMonth"
                    headerToolbar={{ left: 'prev,next today', center: 'title', right: embedded ? 'dayGridMonth,timeGridDay' : 'dayGridMonth,timeGridWeek,timeGridDay' }}
                    buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day' }}
                    height={embedded ? 480 : 'auto'}
                    selectable={Boolean(msToken || isAdmin)}
                    selectMirror
                    longPressDelay={250}
                    dayMaxEvents
                    events={combinedEvents}
                    datesSet={(arg) => setVisibleRange({ start: arg.start, end: arg.end })}
                    select={(info) => {
                        const day = info.startStr.slice(0, 10);
                        if (msToken) openAddModal(day);
                        else if (isAdmin) openCompanyForm(day);
                    }}
                    eventClick={onEventClick}
                />
            </div>
        </>
    );

    return (
        <>
            {embedded ? (
                calendar
            ) : (
                <AdminPage
                    description="Company holidays and events, with your own Outlook calendar."
                    actions={
                        isAdmin && (
                            <>
                                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                                    Import holidays
                                </Button>
                                <Button onClick={() => openCompanyForm()}>Add holiday or event</Button>
                            </>
                        )
                    }
                >
                    <section className={`${MASTER_CARD} p-4 sm:p-6`}>{calendar}</section>
                </AdminPage>
            )}

            <MasterModal open={!!opened} onClose={() => setOpened(null)} title={opened?.title || ''} icon={<IconCalendar />} size="md" dismissible>
                <ModalBody>
                    {opened && (
                        <>
                            <DetailGrid
                                items={[
                                    ['When', opened.when],
                                    ['Calendar', opened.source === 'microsoft' ? 'Your Outlook calendar' : 'Company calendar'],
                                    ...(opened.location ? ([['Location', opened.location]] as [string, string][]) : []),
                                ]}
                            />
                            {opened.description && <p className="mt-5 whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{opened.description}</p>}
                        </>
                    )}
                </ModalBody>
                <ModalFooter
                    start={
                        canDelete && (
                            <Button variant="danger" onClick={deleteOpened}>
                                Delete event
                            </Button>
                        )
                    }
                >
                    {opened?.webLink && (
                        <a href={opened.webLink} target="_blank" rel="noopener noreferrer" className={masterButton('secondary')}>
                            Open in Outlook
                        </a>
                    )}
                    {opened?.teamsLink ? (
                        <a href={opened.teamsLink} target="_blank" rel="noopener noreferrer" className={masterButton('primary')}>
                            Join Teams meeting
                        </a>
                    ) : (
                        <Button variant="secondary" onClick={() => setOpened(null)}>
                            Close
                        </Button>
                    )}
                </ModalFooter>
            </MasterModal>

            <MasterModal open={addingCompany} onClose={() => setAddingCompany(false)} title="Add to the company calendar" description="Everyone in your company will see it." icon={<IconCalendar />} size="md">
                <form onSubmit={submitCompanyCalendarEntry}>
                    <ModalBody>
                        <FormGrid>
                            <FormField label="Name" htmlFor="co-name" required wide>
                                <input id="co-name" className="form-input" value={coName} maxLength={100} onChange={(e) => setCoName(e.target.value)} required pattern=".*\S.*" title="Enter a name" />
                            </FormField>
                            <FormField label="Date" htmlFor="co-date" required wide>
                                <input id="co-date" type="date" className="form-input" value={coDate} onChange={(e) => setCoDate(e.target.value)} required />
                            </FormField>
                            <FormField label="Description" htmlFor="co-desc" wide>
                                <textarea id="co-desc" className="form-textarea" rows={3} value={coDesc} onChange={(e) => setCoDesc(e.target.value)} />
                            </FormField>
                            <div className="sm:col-span-2">
                                <ToggleRow title="This is a day off" text="Holidays are not counted as absence." checked={coIsHoliday} onChange={setCoIsHoliday} />
                            </div>
                        </FormGrid>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setAddingCompany(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={coSaving}>
                            {coIsHoliday ? 'Add holiday' : 'Add event'}
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>

            <MasterModal open={importOpen} onClose={() => setImportOpen(false)} title="Import holidays" description="Add a whole year of holidays from an Excel file." icon={<IconCalendar />} size="md">
                <form onSubmit={importHolidaysFromExcel}>
                    <ModalBody>
                        <p className="mb-4 text-sm text-slate-600">The first sheet needs a Date column and a Holiday column. Write dates like 26-01-2027.</p>
                        <FilePicker id="holiday-file" accept=".xlsx,.xls" file={importFile} onPick={setImportFile} hint="Excel file" />
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setImportOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={importBusy} disabled={!importFile}>
                            Import holidays
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>

            <MasterModal open={addOpen} onClose={() => setAddOpen(false)} title="Add Outlook event" description="It is saved in your own Outlook calendar, and guests get an invitation." icon={<IconCalendar />}>
                <form onSubmit={submitOutlookEvent}>
                    <ModalBody>
                        <FormGrid>
                            <FormField label="Title" htmlFor="ev-title" required wide>
                                <input id="ev-title" className="form-input" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} required />
                            </FormField>
                            <FormField label="Date" htmlFor="ev-date" required wide={eventAllDay}>
                                <input id="ev-date" type="date" className="form-input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required />
                            </FormField>
                            {!eventAllDay && (
                                <div className="grid grid-cols-2 gap-3">
                                    <FormField label="Starts" htmlFor="ev-start" required>
                                        <input id="ev-start" type="time" className="form-input" value={eventStart} onChange={(e) => setEventStart(e.target.value)} required />
                                    </FormField>
                                    <FormField label="Ends" htmlFor="ev-end" required>
                                        <input id="ev-end" type="time" className="form-input" value={eventEnd} onChange={(e) => setEventEnd(e.target.value)} required />
                                    </FormField>
                                </div>
                            )}
                            <ToggleRow title="All day" text="No start or end time." checked={eventAllDay} onChange={setEventAllDay} />
                            <ToggleRow title="Teams meeting" text="Adds a link to join online." checked={eventWithTeams && !eventAllDay} disabled={eventAllDay} onChange={setEventWithTeams} />
                            <FormField label="Location" htmlFor="ev-place" wide>
                                <input id="ev-place" className="form-input" value={eventLocation} onChange={(e) => setEventLocation(e.target.value)} />
                            </FormField>
                            <div className="sm:col-span-2" role="group" aria-label="Colleagues">
                                <p className="mb-1.5 text-[13px] font-semibold text-slate-700">Colleagues{selectedGuestIds.length > 0 && ` (${selectedGuestIds.length} chosen)`}</p>
                                <SearchInput value={guestSearch} onChange={setGuestSearch} placeholder="Name or email" />
                                <ul className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-slate-200">
                                    {guests.map((g) => (
                                        <li key={g.id}>
                                            <label className="mb-0 flex min-h-[44px] cursor-pointer items-center gap-3 px-3.5 py-1.5 hover:bg-slate-50">
                                                <input type="checkbox" className="form-checkbox" checked={selectedGuestIds.includes(g.id)} onChange={() => toggleGuest(g.id)} />
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-semibold text-slate-800">{`${g.first_name || ''} ${g.last_name || ''}`.trim() || g.email}</span>
                                                    <span className="block truncate text-xs font-normal text-slate-500">{g.email}</span>
                                                </span>
                                            </label>
                                        </li>
                                    ))}
                                    {!guests.length && <li className="px-3.5 py-4 text-center text-[13px] text-slate-500">{loadingGuests ? 'Loading colleagues…' : 'No colleague matches this search.'}</li>}
                                </ul>
                            </div>
                            <FormField label="Other guests" htmlFor="ev-ext" hint="Separate email addresses with commas." wide>
                                <input id="ev-ext" className="form-input" value={externalEmails} onChange={(e) => setExternalEmails(e.target.value)} />
                            </FormField>
                            <FormField label="Description" htmlFor="ev-desc" wide>
                                <textarea id="ev-desc" className="form-textarea" rows={3} value={eventDesc} onChange={(e) => setEventDesc(e.target.value)} />
                            </FormField>
                        </FormGrid>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={saveBusy}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saveBusy}>
                            Add event
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>
        </>
    );
};

export default CompanyMicrosoftCalendar;
