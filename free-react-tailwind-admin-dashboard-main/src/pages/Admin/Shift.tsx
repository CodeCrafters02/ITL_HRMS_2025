import IconClock from '../../components/Icon/IconClock';
import IconPlus from '../../components/Icon/IconPlus';
import { formatMinutes, formatTime, nextDay, toDuration, toMinutes } from '../../utils/dates';
import { AdminPage, Badge, Button, Column, EditDelete, formatDate, FormField, FormGrid, FormModal, notifyError, ServerTable, useCrud, usePage, useServerTable } from '../../components/Master';

type Timing = { checkin: string; checkout: string; grace_period: string | number | null; half_day: string | number | null; full_day: string | number | null };
type Shift = Timing & { id: number; shift_type: string; effective_from?: string | null; pending_effective_from?: string | null; pending_data?: Timing | null };
/** Hours are in minutes. `full` and `half` are null while they follow the shift length. */
type Form = { name: string; checkin: string; checkout: string; full: number | null; half: number | null; grace: number; from: string };
const ENDPOINT = '/app/shift-policies/';

const windowOf = (from: string, to: string) => {
    const length = (toMinutes(to) ?? 0) - (toMinutes(from) ?? 0);
    return length > 0 ? length : length + 1440;
};
const defaultHalf = (full: number) => Math.max(15, Math.floor(full / 30) * 15);
/** Choices every `step` minutes, plus the current value when it falls between two steps */
const choices = (from: number, to: number, step: number, current: number) => [...new Set([...Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, i) => from + i * step), current])].sort((a, b) => a - b);

const AdminShift = () => {
    usePage('Shifts');
    const table = useServerTable<Shift>({ endpoint: ENDPOINT });
    const crud = useCrud<Shift, Form>({
        endpoint: ENDPOINT,
        blank: { name: '', checkin: '09:00', checkout: '18:00', full: null, half: null, grace: 15, from: nextDay() },
        toForm: (s) => {
            // A change that is already scheduled is edited, so saving does not cancel it
            const t = s.pending_data || s;
            const length = windowOf(t.checkin, t.checkout);
            const full = toMinutes(t.full_day) ?? length;
            const half = toMinutes(t.half_day) ?? defaultHalf(full);
            return { name: s.shift_type, checkin: t.checkin.slice(0, 5), checkout: t.checkout.slice(0, 5), full: full === length ? null : full, half: half === defaultHalf(full) ? null : half, grace: toMinutes(t.grace_period) ?? 15, from: s.pending_effective_from || nextDay() };
        },
        noun: 'shift',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const length = windowOf(form.checkin, form.checkout);
    const full = form.full !== null && form.full <= length ? form.full : length;
    const half = form.half !== null && form.half < full ? form.half : defaultHalf(full);

    const save = () => {
        if (form.checkin === form.checkout) return notifyError('Choose a different end time.', 'The shift has no length');
        if (length > 16 * 60) return notifyError('A shift can be 16 hours at most. Check the start and end time.', 'The shift is too long');
        return crud.save({ shift_type: form.name.trim(), checkin: `${form.checkin}:00`, checkout: `${form.checkout}:00`, grace_period: toDuration(form.grace), half_day: toDuration(half), full_day: toDuration(full), ...(editing ? { effective_from: form.from } : {}) });
    };

    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add shift
        </Button>
    );
    const columns: Column<Shift>[] = [
        {
            key: 'name',
            header: 'Shift',
            sortKey: 'shift_type',
            render: (s) => (
                <>
                    <span className="block font-semibold text-slate-900">{s.shift_type}</span>
                    {s.pending_effective_from && <Badge tone="warning">Changes on {formatDate(s.pending_effective_from)}</Badge>}
                </>
            ),
        },
        { key: 'time', header: 'Working time', sortKey: 'checkin', render: (s) => <span className="whitespace-nowrap">{`${formatTime(s.checkin)} to ${formatTime(s.checkout)}`}</span> },
        { key: 'full', header: 'Full day', render: (s) => formatMinutes(toMinutes(s.full_day)) },
        { key: 'half', header: 'Half day', render: (s) => formatMinutes(toMinutes(s.half_day)) },
        { key: 'grace', header: 'Late after', render: (s) => formatMinutes(toMinutes(s.grace_period)) },
        { key: 'actions', header: 'Actions', align: 'right', render: (s) => <EditDelete name={s.shift_type} onEdit={() => crud.edit(s)} onDelete={() => crud.remove(s, s.shift_type, 'A shift can only be deleted when nobody is assigned to it.')} /> },
    ];

    return (
        <AdminPage description="Working hours, and how many hours count as a full or half day." actions={add}>
            <ServerTable table={table} columns={columns} rowKey={(s) => s.id} noun="shifts" title="Shifts" searchPlaceholder="Search shifts" emptyIcon={<IconClock />} emptyTitle="No shifts yet" emptyDescription="Add your first shift, then assign it to employees." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit shift' : 'Add shift'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add shift'} onSubmit={save}>
                <FormGrid>
                    <FormField label="Shift name" htmlFor="name" required wide>
                        <input id="name" className="form-input" required autoFocus placeholder="General" value={form.name} onChange={(e) => set('name', e.target.value)} />
                    </FormField>
                    <FormField label="Starts at" htmlFor="checkin" required>
                        <input id="checkin" type="time" className="form-input" required value={form.checkin} onChange={(e) => set('checkin', e.target.value)} />
                    </FormField>
                    <FormField label="Ends at" htmlFor="checkout" required hint={`${formatMinutes(length)} long${form.checkout < form.checkin ? ', ending the next day' : ''}`}>
                        <input id="checkout" type="time" className="form-input" required value={form.checkout} onChange={(e) => set('checkout', e.target.value)} />
                    </FormField>
                    <FormField label="Full day" htmlFor="full" hint="Hours needed to count as present.">
                        <select id="full" className="form-select" value={full} onChange={(e) => set('full', Number(e.target.value) === length ? null : Number(e.target.value))}>
                            {choices(30, length, 15, full).map((m) => (
                                <option key={m} value={m}>
                                    {formatMinutes(m)}
                                    {m === length ? ' (whole shift)' : ''}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Half day" htmlFor="half" hint="Fewer hours than this count as absent.">
                        <select id="half" className="form-select" value={half} onChange={(e) => set('half', Number(e.target.value) === defaultHalf(full) ? null : Number(e.target.value))}>
                            {choices(15, full - 1, 15, half).map((m) => (
                                <option key={m} value={m}>
                                    {formatMinutes(m)}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Late after" htmlFor="grace" hint="Extra time allowed after the shift starts.">
                        <select id="grace" className="form-select" value={form.grace} onChange={(e) => set('grace', Number(e.target.value))}>
                            {choices(0, 120, 5, form.grace).map((m) => (
                                <option key={m} value={m}>
                                    {m ? formatMinutes(m) : 'No extra time'}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    {editing && (
                        <FormField label="New hours start on" htmlFor="from" required hint={editing.pending_effective_from ? 'A change is already scheduled. Saving replaces it.' : 'Days before this keep the old hours.'}>
                            <input id="from" type="date" className="form-input" required min={[nextDay(), nextDay(editing.effective_from)].sort()[1]} value={form.from} onChange={(e) => set('from', e.target.value)} />
                        </FormField>
                    )}
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

export default AdminShift;
