import { useCallback, useEffect, useState } from 'react';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, apiRequest, Button, EditDelete, EmptyState, FormField, FormModal, notifyError, notifySuccess, SectionCard, ToggleRow, useCrud, usePage } from '../../components/Master';

type Break = { id: number; break_choice: 'short_break' | 'meal_break' | 'dont_disturb'; duration_minutes: number | null; max_short_break_daily_minutes?: number | null; enabled: boolean };
type Form = { minutes: string };
const ENDPOINT = '/app/break-config/';

const AdminBreakConfig = () => {
    usePage('Breaks');
    const [items, setItems] = useState<Break[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [kind, setKind] = useState<Break['break_choice']>('short_break');
    const [limit, setLimit] = useState('60');

    const load = useCallback(() => {
        setError('');
        return apiRequest(ENDPOINT)
            .then((d) => setItems(d.results || d))
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    const of = (choice: string) => items.filter((b) => b.break_choice === choice).sort((a, b) => (a.duration_minutes || 0) - (b.duration_minutes || 0));
    const shorts = of('short_break');
    const meals = of('meal_break');
    const dnd = of('dont_disturb')[0];
    const savedLimit = String(Math.max(0, ...shorts.map((b) => b.max_short_break_daily_minutes || 0)) || 60);
    useEffect(() => setLimit(savedLimit), [savedLimit]);

    const crud = useCrud<Break, Form>({ endpoint: ENDPOINT, blank: { minutes: '' }, toForm: (b) => ({ minutes: String(b.duration_minutes ?? '') }), noun: 'break', onSaved: load });
    const isShort = kind === 'short_break';

    /** Runs a change, says when it fails, and shows the saved state again */
    const change = async (work: () => Promise<unknown>, done?: string) => {
        setBusy(true);
        try {
            await work();
            if (done) notifySuccess(done);
        } catch (e: any) {
            notifyError(e.message, 'Your change was not saved');
        } finally {
            await load();
            setBusy(false);
        }
    };
    const patch = (id: number, body: Partial<Break>) => apiRequest(`${ENDPOINT}${id}/`, { method: 'PATCH', body });
    const toggle = (b: Break, enabled: boolean) =>
        change(async () => {
            await patch(b.id, { enabled });
            // Employees can have one meal break, so the others are switched off
            if (enabled && b.break_choice === 'meal_break') await Promise.all(meals.filter((m) => m.enabled && m.id !== b.id).map((m) => patch(m.id, { enabled: false })));
        });
    const toggleDnd = (enabled: boolean) => change(() => (dnd ? patch(dnd.id, { enabled }) : apiRequest(ENDPOINT, { method: 'POST', body: { break_choice: 'dont_disturb', duration_minutes: null, enabled } })));
    const save = () => {
        const duration_minutes = Number(form.minutes);
        if (crud.editing) return crud.save({ duration_minutes });
        return crud.save({ break_choice: kind, duration_minutes, enabled: isShort || !meals.some((m) => m.enabled), ...(isShort ? { max_short_break_daily_minutes: Number(savedLimit) } : {}) });
    };
    const { form } = crud;

    const addButton = (choice: Break['break_choice']) => (
        <Button
            size="sm"
            variant="outline"
            onClick={() => {
                setKind(choice);
                crud.add();
            }}
        >
            <IconPlus /> {choice === 'short_break' ? 'Add short break' : 'Add meal break'}
        </Button>
    );
    const row = (b: Break) => (
        <li key={b.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
                <ToggleRow title={`${b.duration_minutes} minutes`} text={b.enabled ? 'Employees can choose this break.' : 'Hidden from employees.'} checked={b.enabled} disabled={busy} onChange={(v) => toggle(b, v)} />
            </div>
            <EditDelete
                name={`${b.duration_minutes} minute break`}
                onEdit={() => {
                    setKind(b.break_choice);
                    crud.edit(b);
                }}
                onDelete={() => crud.remove(b, `the ${b.duration_minutes} minute break`, 'Employees can no longer choose it.')}
            />
        </li>
    );
    const none = (text: string) => <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">{text}</p>;

    if (loading || error)
        return (
            <AdminPage description="The breaks employees can take, and how long they last.">
                <SectionCard flush>{loading ? <p className="py-16 text-center text-sm text-slate-500">Loading breaks…</p> : <EmptyState title="Breaks could not be loaded" description={error} action={<Button onClick={load}>Try again</Button>} />}</SectionCard>
            </AdminPage>
        );

    return (
        <AdminPage description="The breaks employees can take, and how long they last.">
            <div className="grid items-start gap-5 xl:grid-cols-2">
                <SectionCard title="Short breaks" description="Employees can pick any length that is switched on." action={addButton('short_break')}>
                    {shorts.length ? <ul className="space-y-2.5">{shorts.map(row)}</ul> : none('No short breaks yet. Add one so employees can take a pause.')}
                    {shorts.length > 0 && (
                        <form
                            className="mt-6 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-5"
                            onSubmit={(e) => {
                                e.preventDefault();
                                change(() => Promise.all(shorts.map((b) => patch(b.id, { max_short_break_daily_minutes: Number(limit) }))), 'Daily limit updated');
                            }}
                        >
                            <div className="min-w-[12rem] flex-1">
                                <FormField label="Most short break time in a day, in minutes" htmlFor="limit">
                                    <input id="limit" type="number" className="form-input" required min={1} max={720} value={limit} onChange={(e) => setLimit(e.target.value)} />
                                </FormField>
                            </div>
                            <Button type="submit" loading={busy} disabled={limit === savedLimit}>
                                Save limit
                            </Button>
                        </form>
                    )}
                </SectionCard>
                <div className="space-y-5">
                    <SectionCard title="Meal break" description="Only one can be on. Switching one on switches the others off." action={addButton('meal_break')}>
                        {meals.length ? <ul className="space-y-2.5">{meals.map(row)}</ul> : none('No meal break yet. Add one so employees can take lunch.')}
                    </SectionCard>
                    <SectionCard title="Do not disturb">
                        <ToggleRow title="Allow do not disturb" text="Employees can mark themselves as unavailable." checked={!!dnd?.enabled} disabled={busy} onChange={toggleDnd} />
                    </SectionCard>
                </div>
            </div>
            <FormModal open={crud.open} onClose={crud.close} title={`${crud.editing ? 'Edit' : 'Add'} ${isShort ? 'short break' : 'meal break'}`} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Add break'} onSubmit={save}>
                <FormField label="Length in minutes" htmlFor="minutes" required>
                    <input id="minutes" type="number" className="form-input" required autoFocus min={1} max={isShort ? 180 : 240} value={form.minutes} onChange={(e) => crud.set('minutes', e.target.value)} />
                </FormField>
            </FormModal>
        </AdminPage>
    );
};

export default AdminBreakConfig;
