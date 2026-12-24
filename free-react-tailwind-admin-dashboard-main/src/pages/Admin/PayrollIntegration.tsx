import { useCallback, useEffect, useState } from 'react';
import IconCopy from '../../components/Icon/IconCopy';
import IconLink from '../../components/Icon/IconLink';
import { AdminPage, apiRequest, Badge, Button, Column, confirmDanger, DataTable, formatDate, FormField, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';

type ApiKey = { id: number; name: string; key_prefix: string; is_active: boolean; created_at: string; last_used_at: string | null; revoked_at: string | null };
type NewKey = ApiKey & { key: string; base_url: string };
const KEYS = '/payroll-bridge/keys/';

/** API keys the payroll system uses to read this company's data. */
const PayrollIntegration = () => {
    usePage('Payroll integration');
    const [keys, setKeys] = useState<ApiKey[]>([]);
    const [baseUrl, setBaseUrl] = useState('');
    const [name, setName] = useState('Payroll system');
    const [created, setCreated] = useState<NewKey | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        setLoading(true);
        setError('');
        apiRequest(KEYS)
            .then((d) => {
                setKeys(d.keys);
                setBaseUrl(d.base_url);
            })
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, []);
    useEffect(load, [load]);

    const create = async () => {
        setSaving(true);
        try {
            setCreated(await apiRequest<NewKey>(KEYS, { method: 'POST', body: { name: name.trim() } }));
            load();
        } catch (e: any) {
            notifyError(e.message, 'The key was not created');
        } finally {
            setSaving(false);
        }
    };

    const revoke = async (k: ApiKey) => {
        if (!(await confirmDanger(`Revoke ${k.name}?`, 'The payroll system using this key stops syncing until you give it a new one.', 'Revoke key'))) return;
        try {
            await apiRequest(`${KEYS}${k.id}/revoke/`, { method: 'POST' });
            if (created?.id === k.id) setCreated(null);
            notifySuccess('Key revoked');
        } catch (e: any) {
            notifyError(e.message, 'The key was not revoked');
        }
        load();
    };

    const columns: Column<ApiKey>[] = [
        { key: 'name', header: 'Name', render: (k) => <span className="font-semibold text-slate-900">{k.name}</span> },
        { key: 'key', header: 'Key starts with', render: (k) => <code className="break-all text-[13px]">{k.key_prefix}</code> },
        {
            key: 'status',
            header: 'Status',
            render: (k) => (
                <Badge tone={k.is_active ? 'success' : 'neutral'} dot>
                    {k.is_active ? 'Active' : `Revoked ${formatDate(k.revoked_at)}`}
                </Badge>
            ),
        },
        { key: 'created', header: 'Created', render: (k) => formatDate(k.created_at) },
        { key: 'used', header: 'Last used', render: (k) => (k.last_used_at ? new Date(k.last_used_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never') },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (k) =>
                k.is_active ? (
                    <Button size="sm" variant="outline-danger" onClick={() => revoke(k)}>
                        Revoke
                    </Button>
                ) : null,
        },
    ];

    return (
        <AdminPage description="Connect the payroll system so it can read employees, attendance, reimbursements and loan requests, and send its decisions back.">
            {created ? (
                <SectionCard title="Copy the new key now" description="It is shown only once. If you lose it, revoke it and create another.">
                    <div className="space-y-4">
                        <CopyField id="base" label="API address" value={created.base_url} />
                        <CopyField id="key" label="API key" value={created.key} />
                        <p className="text-sm text-slate-600">In the payroll system, open Settings, then Integrations. Paste both values in the iTL HRMS card and choose “Save & test”.</p>
                        <Button onClick={() => setCreated(null)}>I have copied both</Button>
                    </div>
                </SectionCard>
            ) : (
                <SectionCard title="Create an API key" description="A key can read only your company’s data.">
                    <form
                        className="flex flex-col gap-3 sm:flex-row sm:items-end"
                        onSubmit={(e) => {
                            e.preventDefault();
                            create();
                        }}
                    >
                        <div className="flex-1 sm:max-w-md">
                            <FormField label="Key name" htmlFor="key-name" required>
                                <input id="key-name" className="form-input" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                            </FormField>
                        </div>
                        <Button type="submit" loading={saving} disabled={!name.trim()}>
                            Create key
                        </Button>
                    </form>
                </SectionCard>
            )}
            <SectionCard title="API keys" description={baseUrl ? `API address: ${baseUrl}` : undefined} flush>
                <DataTable columns={columns} rows={keys} rowKey={(k) => k.id} loading={loading} error={error} onRetry={load} emptyIcon={<IconLink />} emptyTitle="No keys yet" emptyDescription="Create a key above to connect the payroll system." skeletonRows={3} />
            </SectionCard>
        </AdminPage>
    );
};

const CopyField = ({ id, label, value }: { id: string; label: string; value: string }) => (
    <FormField label={label} htmlFor={id}>
        <div className="flex gap-2">
            <input id={id} className="form-input min-w-0 flex-1 font-mono" readOnly value={value} onFocus={(e) => e.target.select()} />
            <Button
                variant="secondary"
                onClick={() =>
                    // The clipboard is only available on https and localhost
                    (navigator.clipboard?.writeText(value) ?? Promise.reject()).then(
                        () => notifySuccess(`${label} copied`),
                        () => notifyError('Select the text and copy it yourself.', 'Your browser blocked copying'),
                    )
                }
            >
                <IconCopy /> Copy
            </Button>
        </div>
    </FormField>
);

export default PayrollIntegration;
