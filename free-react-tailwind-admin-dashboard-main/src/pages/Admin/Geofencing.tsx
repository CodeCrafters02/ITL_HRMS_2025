import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IconMapPin from '../../components/Icon/IconMapPin';
import { AdminPage, apiRequest, Button, confirmAction, EmptyState, FormField, FormGrid, notifyError, notifySuccess, SectionCard, StatusBadge, ToggleRow, usePage } from '../../components/Master';

type Office = { id: number; name: string; address?: string | null; latitude: number | string | null; longitude: number | string | null; radius: number | string | null; is_active: boolean; enable_geofencing: boolean };
const ENDPOINT = '/app/office-locations/';

const Geofencing = () => {
    usePage('Geofencing');
    const [offices, setOffices] = useState<Office[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const load = useCallback(() => {
        setError('');
        apiRequest(ENDPOINT, { params: { page_size: 1000 } })
            .then((d) => setOffices(d.results || d))
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, []);
    useEffect(load, [load]);

    const on = offices.length > 0 && offices.every((o) => o.enable_geofencing);
    const some = !on && offices.some((o) => o.enable_geofencing);

    const toggleAll = async (value: boolean) => {
        const ok = await confirmAction(value ? 'Turn geofencing on for all offices?' : 'Turn geofencing off for all offices?', value ? 'Employees can check in only when they are inside the area of an office.' : 'Employees can check in from anywhere.', value ? 'Turn on' : 'Turn off');
        if (!ok) return;
        setBusy(true);
        const results = await Promise.all(offices.map((o) => apiRequest(`${ENDPOINT}${o.id}/`, { method: 'PATCH', body: { enable_geofencing: value } }).then(() => '', (e) => `${o.name}: ${e.message}`)));
        const failed = results.filter(Boolean);
        if (failed.length) notifyError(failed.join('\n'), `${failed.length} of ${offices.length} offices were not changed`);
        else notifySuccess(value ? 'Geofencing is on' : 'Geofencing is off');
        setBusy(false);
        load();
    };

    if (loading || error || !offices.length)
        return (
            <AdminPage description="Limit check-in to the area around your offices.">
                <SectionCard flush>
                    {loading ? (
                        <p className="px-6 py-16 text-center text-sm text-slate-500">Loading offices…</p>
                    ) : error ? (
                        <EmptyState icon={<IconMapPin />} title="Offices could not be loaded" description={error} action={<Button onClick={load}>Try again</Button>} />
                    ) : (
                        <EmptyState
                            icon={<IconMapPin />}
                            title="No offices yet"
                            description="Add an office first, then set its check-in area here."
                            action={
                                <Link to="/admin/configuration/office-structure" className="font-bold text-brand hover:underline">
                                    Add an office
                                </Link>
                            }
                        />
                    )}
                </SectionCard>
            </AdminPage>
        );

    return (
        <AdminPage description="Limit check-in to the area around your offices.">
            <ToggleRow title="Check in only near an office" text={some ? 'On for some offices only. Turn it on to use it for all of them.' : on ? 'Employees must be inside the area of an office.' : 'Employees can check in from anywhere.'} checked={on} disabled={busy} onChange={toggleAll} />
            <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
                {offices.map((o) => (
                    <OfficeCard key={o.id} office={o} onSaved={load} />
                ))}
            </div>
        </AdminPage>
    );
};

const text = (v: Office['latitude']) => (v === null || v === undefined ? '' : String(v));

const OfficeCard = ({ office, onSaved }: { office: Office; onSaved: () => void }) => {
    const initial = { latitude: text(office.latitude), longitude: text(office.longitude), radius: text(office.radius) || '100' };
    const [form, setForm] = useState(initial);
    const [saving, setSaving] = useState(false);
    const [locating, setLocating] = useState(false);
    const changed = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== initial[k]);

    const locate = () => {
        if (!navigator.geolocation) return notifyError('Type the latitude and longitude instead.', 'This browser cannot find your location');
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                setForm((f) => ({ ...f, latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) }));
                setLocating(false);
            },
            () => {
                setLocating(false);
                notifyError('Allow location access in your browser, or type the latitude and longitude.', 'Your location was not found');
            },
        );
    };
    const save = async () => {
        setSaving(true);
        try {
            await apiRequest(`${ENDPOINT}${office.id}/`, { method: 'PATCH', body: { latitude: form.latitude || null, longitude: form.longitude || null, radius: Number(form.radius) } });
            notifySuccess(`${office.name} updated`);
            onSaved();
        } catch (e: any) {
            notifyError(e.message, `${office.name} was not saved`);
        } finally {
            setSaving(false);
        }
    };
    const field = (key: keyof typeof form, label: string, props: object, hint?: string) => (
        <FormField label={label} htmlFor={`${key}-${office.id}`} hint={hint} wide={key === 'radius'}>
            <input id={`${key}-${office.id}`} type="number" className="form-input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
        </FormField>
    );

    return (
        <SectionCard title={office.name} description={office.address || undefined} action={<StatusBadge active={office.is_active} />}>
            <form
                className="master-form space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }}
            >
                <FormGrid>
                    {field('latitude', 'Latitude', { step: 'any', min: -90, max: 90, required: office.enable_geofencing })}
                    {field('longitude', 'Longitude', { step: 'any', min: -180, max: 180, required: office.enable_geofencing })}
                    {field('radius', 'Radius in metres', { min: 1, step: 1, required: true }, 'How far from this point employees can be and still check in.')}
                </FormGrid>
                <div className="flex flex-wrap justify-between gap-2">
                    <Button variant="secondary" loading={locating} onClick={locate}>
                        <IconMapPin /> Use my location
                    </Button>
                    <Button type="submit" loading={saving} disabled={!changed}>
                        Save changes
                    </Button>
                </div>
            </form>
        </SectionCard>
    );
};

export default Geofencing;
