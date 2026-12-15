import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import Swal from 'sweetalert2';
import { setPageTitle } from '../../store/themeConfigSlice';
import PageHeader from '../../components/Common/PageHeader';
import Button from '../../components/Common/Button';
import IconLink from '../../components/Icon/IconLink';
import IconCopy from '../../components/Icon/IconCopy';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
const KEYS_URL = `${API_BASE_URL}/payroll-bridge/keys/`;

type ApiKey = { id: number; name: string; key_prefix: string; is_active: boolean; created_at: string; last_used_at: string | null; revoked_at: string | null };
type NewKey = ApiKey & { key: string; base_url: string };

const headers = () => {
    const token = localStorage.getItem('access_token');
    return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};
const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : '—');
const toast = (title: string) => Swal.fire({ toast: true, position: 'top-end', icon: 'success', title, showConfirmButton: false, timer: 1500 });

/** System & Setup → Payroll Integration: API keys the Payroll system uses to read this company's data. */
const PayrollIntegration = () => {
    const dispatch = useDispatch();
    const [keys, setKeys] = useState<ApiKey[]>([]);
    const [baseUrl, setBaseUrl] = useState('');
    const [name, setName] = useState('Payroll system');
    const [created, setCreated] = useState<NewKey | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = async () => {
        setLoading(true);
        try {
            const r = await fetch(KEYS_URL, { headers: headers() });
            const d = await r.json();
            if (!r.ok) throw new Error(d?.detail || d?.company_id || 'Could not load the keys');
            setKeys(d.keys);
            setBaseUrl(d.base_url);
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'Error', text: String(e?.message || e) });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        dispatch(setPageTitle('Payroll Integration'));
        load();
    }, [dispatch]);

    const generate = async () => {
        setSaving(true);
        try {
            const r = await fetch(KEYS_URL, { method: 'POST', headers: headers(), body: JSON.stringify({ name }) });
            const d = await r.json();
            if (!r.ok) throw new Error(d?.detail || d?.company_id || 'Could not create the key');
            setCreated(d);
            load();
        } catch (e: any) {
            Swal.fire({ icon: 'error', title: 'Error', text: String(e?.message || e) });
        } finally {
            setSaving(false);
        }
    };

    const revoke = async (k: ApiKey) => {
        const ok = await Swal.fire({
            icon: 'warning', title: `Revoke "${k.name}"?`, showCancelButton: true, confirmButtonText: 'Revoke', confirmButtonColor: '#e7515a',
            text: 'The Payroll system using this key stops syncing until it is given a new key.',
        });
        if (!ok.isConfirmed) return;
        const r = await fetch(`${KEYS_URL}${k.id}/revoke/`, { method: 'POST', headers: headers() });
        if (r.ok) {
            if (created?.id === k.id) setCreated(null);
            toast('Key revoked');
            load();
        }
    };

    const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast('Copied'));
    const copyRow = (label: string, value: string) => (
        <div>
            <label className="font-semibold mb-1 block text-sm">{label}</label>
            <div className="flex gap-2">
                <input className="form-input font-mono text-sm flex-1" readOnly value={value} onFocus={(e) => e.target.select()} />
                <Button size="sm" variant="success" leftIcon={<IconCopy />} onClick={() => copy(value)}>Copy</Button>
            </div>
        </div>
    );

    return (
        <div className="space-y-5">
            <PageHeader
                title="Payroll Integration"
                subtitle="The Payroll system reads employees, attendance, reimbursement and loan requests from here, and sends its decisions back."
                icon={<IconLink />}
            />

            <div className="panel">
                <h6 className="font-semibold mb-1">Generate an API key</h6>
                <p className="text-sm text-white-dark mb-4">
                    Paste the API address and key in the Payroll system under <b>Settings → Integrations → iTL HRMS</b>. A key can read only this company's data.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                    <div className="flex-1">
                        <label className="font-semibold mb-1 block">Key name</label>
                        <input className="form-input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="e.g. Payroll - production" />
                    </div>
                    <Button loading={saving} disabled={!name.trim()} onClick={generate}>Generate API key</Button>
                </div>
            </div>

            {created && (
                <div className="panel border-2 border-success">
                    <h6 className="font-semibold text-success mb-1">Key created - copy it now</h6>
                    <p className="text-sm text-white-dark mb-3">For security the key is shown only once. If it is lost, revoke it and generate a new one.</p>
                    <p className="text-sm mb-3">In the Payroll system open <b>Settings → Integrations</b>, paste both values in the iTL HRMS card and click <b>Save &amp; test</b>.</p>
                    <div className="space-y-3">
                        {copyRow('HRMS API address', created.base_url)}
                        {copyRow('API key', created.key)}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                        <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>Done</Button>
                    </div>
                </div>
            )}

            <div className="panel">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h6 className="font-semibold">API keys</h6>
                    {baseUrl && <span className="text-xs text-white-dark">API address: <code>{baseUrl}</code></span>}
                </div>
                <div className="table-responsive">
                    <table>
                        <thead>
                            <tr><th>Name</th><th>Key</th><th>Status</th><th>Created</th><th>Last used</th><th /></tr>
                        </thead>
                        <tbody>
                            {loading && <tr><td colSpan={6} className="text-center">Loading…</td></tr>}
                            {!loading && keys.length === 0 && <tr><td colSpan={6} className="text-center text-white-dark">No keys yet</td></tr>}
                            {!loading && keys.map((k) => (
                                <tr key={k.id}>
                                    <td>{k.name}</td>
                                    <td><code>{k.key_prefix}…</code></td>
                                    <td>{k.is_active ? <span className="badge bg-success">Active</span> : <span className="badge bg-dark">Revoked {fmt(k.revoked_at)}</span>}</td>
                                    <td>{fmt(k.created_at)}</td>
                                    <td>{fmt(k.last_used_at)}</td>
                                    <td className="text-right">{k.is_active && <Button size="sm" variant="outline-danger" onClick={() => revoke(k)}>Revoke</Button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default PayrollIntegration;
