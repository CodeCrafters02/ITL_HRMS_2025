import { useState } from 'react';
import IconClock from '../../../components/Icon/IconClock';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, apiRequest, Button, confirmDanger, EmptyState, FormField, FormModal, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { Cycle, formatDateTime, fromInput, LoadError, Loading, toInput, useFetch } from '../../../components/Performance';
import { deadlinesOf, Extension, ExtensionBadge } from '../../Admin/Performance/ReviewExtensions';

const URL = '/employee/appraisal-extensions/';

const ExtensionStatus = () => {
    usePage('Deadline extensions');
    const { data, loading, error, reload } = useFetch<Extension[]>(URL, []);
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ which: '', until: '', reason: '' });
    // One list of every deadline that can still be extended, so the cycle needs no separate choice
    const choices = cycles.data.filter((c) => c.status === 'active' && +new Date(`${c.end_date}T23:59`) > Date.now()).flatMap((c) => deadlinesOf(c).map(([label, iso]) => ({ key: `${c.id}|${iso}`, cycle: c, iso, label: `${label}, ${c.name}, ${formatDateTime(iso)}` })));
    const picked = choices.find((c) => c.key === form.which);
    const send = async () => {
        if (!picked) return;
        setSaving(true);
        try {
            await apiRequest(URL, { method: 'POST', body: { cycle: picked.cycle.id, original_deadline: picked.iso, extended_deadline: fromInput(form.until), reason: form.reason.trim() } });
            notifySuccess('Request sent');
            setOpen(false);
            reload();
        } catch (e: any) {
            notifyError(e?.message, 'The request was not sent');
        } finally {
            setSaving(false);
        }
    };
    const withdraw = async (e: Extension) => {
        if (!(await confirmDanger('Withdraw this request?', 'The current deadline stays in force.', 'Withdraw request'))) return;
        try {
            await apiRequest(`${URL}${e.id}/`, { method: 'DELETE' });
            notifySuccess('Request withdrawn');
            reload();
        } catch (err: any) {
            notifyError(err?.message, 'The request was not withdrawn');
        }
    };
    const add = choices.length > 0 && (
        <Button
            onClick={() => {
                setForm({ which: choices.length === 1 ? choices[0].key : '', until: '', reason: '' });
                setOpen(true);
            }}
        >
            <IconPlus /> Ask for more time
        </Button>
    );
    return (
        <AdminPage description="Need more time for an appraisal? Ask before or after the deadline, and HR decides." actions={add}>
            <SectionCard flush title="My requests">
                {error ? (
                    <LoadError message={error} onRetry={reload} />
                ) : loading && !data.length ? (
                    <div className="p-5">
                        <Loading />
                    </div>
                ) : data.length ? (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {data.map((e) => (
                            <li key={e.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
                                <div className="min-w-0">
                                    <p className="font-bold text-slate-900">{e.cycle_name}</p>
                                    <p className="mt-0.5 text-sm text-slate-700">
                                        From {formatDateTime(e.original_deadline)} to <b className="font-semibold">{formatDateTime(e.extended_deadline)}</b>
                                    </p>
                                    {e.reason && <p className="mt-1.5 max-w-3xl whitespace-pre-line text-pretty text-sm text-slate-600">{e.reason}</p>}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <ExtensionBadge status={e.status} />
                                    {e.status === 'pending' && (
                                        <Button size="sm" variant="ghost" aria-label={`Withdraw the request for ${e.cycle_name}`} onClick={() => withdraw(e)}>
                                            Withdraw
                                        </Button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconClock />} title="No requests" description={add ? 'Your requests for more time appear here.' : 'You can ask for more time while an appraisal cycle is open.'} />
                )}
            </SectionCard>
            <FormModal open={open} onClose={() => setOpen(false)} title="Ask for more time" saving={saving} submitLabel="Send request" onSubmit={send}>
                <div className="space-y-5">
                    <FormField label="Which deadline" htmlFor="ex_which" required>
                        <select id="ex_which" required className="form-select" value={form.which} onChange={(e) => setForm({ ...form, which: e.target.value })}>
                            <option value="">Choose a deadline</option>
                            {choices.map((c) => (
                                <option key={c.key} value={c.key}>
                                    {c.label}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="New deadline" htmlFor="ex_until" required hint={picked && `Up to the end of the cycle, ${formatDateTime(`${picked.cycle.end_date}T23:59`)}.`}>
                        <input id="ex_until" type="datetime-local" required min={picked && toInput(picked.iso)} max={picked && `${picked.cycle.end_date}T23:59`} className="form-input" value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} />
                    </FormField>
                    <FormField label="Reason" htmlFor="ex_reason" required>
                        <textarea id="ex_reason" required rows={3} className="form-textarea" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default ExtensionStatus;
