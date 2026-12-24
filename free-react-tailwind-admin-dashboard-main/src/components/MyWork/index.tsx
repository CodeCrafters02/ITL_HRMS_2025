import { ReactNode } from 'react';
import { apiRequest, Badge, confirmDanger, formatDate, notifyError, notifySuccess, Tone } from '../Master';

const STATUS: Record<string, { label: string; tone: Tone }> = {
    pending: { label: 'Waiting for approval', tone: 'warning' },
    manager_approved: { label: 'Waiting for HR', tone: 'warning' },
    approved: { label: 'Approved', tone: 'success' },
    rejected: { label: 'Rejected', tone: 'danger' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
    cleared: { label: 'Repaid', tone: 'info' },
};
export const RequestStatus = ({ status }: { status: string }) => {
    const s = STATUS[(status || '').toLowerCase()];
    return <Badge tone={s?.tone ?? 'neutral'}>{s?.label ?? status}</Badge>;
};
export const statusOptions = (...keys: string[]) => keys.map((value) => ({ value, label: STATUS[value.toLowerCase()].label }));

/** Status of a request, with the reason under it when it was turned down */
export const StatusCell = ({ status, reason }: { status: string; reason?: string | null }) => (
    <div className="min-w-0">
        <RequestStatus status={status} />
        {/reject/i.test(status) && reason && <p className="mt-1.5 max-w-xs text-pretty break-words text-[13px] text-slate-600">{reason}</p>}
    </div>
);

export const money = (value: number | string | null | undefined) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: Number(value || 0) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** A date as YYYY-MM-DD in the person's own time zone */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBetween = (from: string, to: string) => (from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : 0);
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const dateSpan = (from?: string | null, to?: string | null) => (!from ? 'No dates given' : !to ? `From ${formatDate(from)}` : from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`);
/** "09:30:00" as "9:30 am" */
export const clock = (value?: string | null) => {
    const [h, m] = (value || '').split(':').map(Number);
    return Number.isNaN(h) || m === undefined ? '' : `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const isManager = () => localStorage.getItem('is_reporting_manager') === 'true';

export const DOCUMENTS = '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx';
/** False, with a message, when a chosen file would be refused by the server */
export const fileFits = (file: File | null, mb = 10) => {
    if (!file || file.size <= mb * 1024 * 1024) return true;
    notifyError(`Choose a file smaller than ${mb} MB.`, 'The file is too large');
    return false;
};

/** Ask first, then send. Resolves to true when the server accepted it. */
export const withdraw = async (path: string, title: string, text: string, button = 'Withdraw request', done = 'Request withdrawn', method: 'DELETE' | 'POST' = 'DELETE') => {
    if (!(await confirmDanger(title, text, button))) return false;
    try {
        await apiRequest(path, { method });
        notifySuccess(done);
        return true;
    } catch (e: any) {
        notifyError(e.message, 'Nothing was changed');
        return false;
    }
};

export const FileLink = ({ href, children }: { href?: string | null; children: ReactNode }) =>
    href ? (
        <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-[2.75rem] items-center font-semibold text-brand underline-offset-2 hover:underline sm:min-h-0">
            {children}
        </a>
    ) : (
        <span className="text-slate-500">None</span>
    );
