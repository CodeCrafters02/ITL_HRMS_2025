import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { setPageTitle } from '../../store/themeConfigSlice';
import { apiRequest, Button, EmptyState, formatDate, MasterPage, notifyError, notifySuccess, SectionCard } from '../../components/Master';
import { FormField, FormGrid, ToggleRow } from '../../components/Master/Modal';

interface Settings {
    id: number;
    demo_mode_enabled: boolean;
    demo_username: string;
    demo_password_set: boolean;
    updated_at: string | null;
}

const SystemSettings = () => {
    const dispatch = useDispatch();
    const [saved, setSaved] = useState<Settings | null>(null);
    const [form, setForm] = useState({ enabled: false, username: '', password: '' });
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const accept = (data: Settings) => {
        setSaved(data);
        setForm({ enabled: data.demo_mode_enabled, username: data.demo_username || '', password: '' });
    };
    const load = useCallback(() => {
        setError('');
        apiRequest<Settings>('/app/system-settings/')
            .then(accept)
            .catch((e) => setError(e.message));
    }, []);
    useEffect(() => {
        dispatch(setPageTitle('System settings'));
        load();
    }, [dispatch, load]);

    const changed = !!saved && (form.enabled !== saved.demo_mode_enabled || form.username !== (saved.demo_username || '') || !!form.password);
    const needsPassword = form.enabled && !saved?.demo_password_set;

    const save = async (e: FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            accept(
                await apiRequest<Settings>('/app/system-settings/', {
                    method: 'PUT',
                    body: { demo_mode_enabled: form.enabled, demo_username: form.username.trim(), ...(form.password ? { demo_password: form.password } : {}) },
                })
            );
            notifySuccess('Settings saved');
        } catch (err: any) {
            notifyError(err.message, 'Settings were not saved');
        } finally {
            setSaving(false);
        }
    };

    return (
        <MasterPage description="These settings apply to every company on the platform.">
            <SectionCard title="Demo sign-in" description="Lets app store reviewers open the mobile app with sample data. Everyone else signs in as usual." className="max-w-3xl">
                {error ? (
                    <EmptyState title="Settings could not be loaded" description={error} action={<Button onClick={load}>Try again</Button>} />
                ) : (
                    <form onSubmit={save} className="master-form space-y-5" aria-busy={!saved}>
                        <ToggleRow title="Allow demo sign-in" text="Shows a demo option on the mobile app's sign-in page." checked={form.enabled} disabled={!saved} onChange={(enabled) => setForm((f) => ({ ...f, enabled }))} />
                        <FormGrid>
                            <FormField label="Demo username" htmlFor="demo-user" required>
                                <input id="demo-user" className="form-input" required disabled={!saved} autoComplete="off" value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} />
                            </FormField>
                            <FormField label="Demo password" htmlFor="demo-pass" required={needsPassword} hint={saved?.demo_password_set ? 'A password is set. Leave this empty to keep it.' : 'No password is set yet.'}>
                                <input id="demo-pass" type="password" className="form-input" required={needsPassword} disabled={!saved} autoComplete="new-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
                            </FormField>
                        </FormGrid>
                        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-5">
                            <Button type="submit" loading={saving} disabled={!changed}>
                                Save changes
                            </Button>
                            {saved?.updated_at && <span className="text-[13px] text-slate-500">Last changed on {formatDate(saved.updated_at)}</span>}
                        </div>
                    </form>
                )}
            </SectionCard>
        </MasterPage>
    );
};

export default SystemSettings;
