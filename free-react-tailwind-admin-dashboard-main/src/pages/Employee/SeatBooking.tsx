import { useCallback, useEffect, useState } from 'react';
import { FloorMap, FloorPicker, MapElement, useFloors } from '../../components/Office';
import IconDesktop from '../../components/Icon/IconDesktop';
import { formatTime, localISO } from '../../utils/dates';
import { AdminPage, apiRequest, Button, Column, EmptyState, formatDate, FormField, FormGrid, FormModal, notifyError, notifySuccess, SectionCard, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';
import { dateSpan, StatusCell, withdraw } from '../../components/MyWork';

type Kind = 'daily' | 'weekly' | 'permanent';
type Booking = { id: number; booking_type: Kind; status: string; start_date: string; end_date: string | null; start_time: string | null; end_time: string | null; is_mine: boolean; employee_details: { name: string }; seat_details: { seat_number: string; section?: string; floor?: string } };
type Seat = { id: number; seat_number: string; is_available: boolean; employee_details: { name: string } | null };
const ENDPOINT = '/app/seat-bookings/';
const KIND: Record<Kind, string> = { daily: 'One day', weekly: 'Several days', permanent: 'Permanent' };
const C = { free: '#047857', mine: '#0369a1', booked: '#475569', pending: '#b45309', closed: '#94a3b8' };
const LEGEND = [
    ['Free', C.free],
    ['Yours', C.mine],
    ['Booked', C.booked],
    ['Waiting for approval', C.pending],
    ['Not bookable', C.closed],
];
const list = (d: any) => (Array.isArray(d) ? d : d?.results || []);
const when = (b: Booking) => (b.booking_type === 'permanent' ? `From ${formatDate(b.start_date)}, no end date` : dateSpan(b.start_date, b.end_date || b.start_date));
const hours = (b: Booking) => (b.start_time && b.end_time ? `${formatTime(b.start_time)} to ${formatTime(b.end_time)}` : 'All day');
const cancel = (b: Booking) => withdraw(`${ENDPOINT}${b.id}/cancel/`, `Cancel seat ${b.seat_details.seat_number}?`, `${when(b)}, ${hours(b).toLowerCase()}. Someone else can then book it.`, 'Cancel booking', 'Booking cancelled', 'POST');

const SeatBooking = () => {
    usePage('Book a seat');
    const [view, setView] = useState<'map' | 'mine'>('map');
    return (
        <AdminPage
            description="Pick a day and choose a free seat on the floor plan."
            actions={
                <Segmented
                    label="Show"
                    value={view}
                    onChange={setView}
                    options={[
                        { value: 'map', label: 'Floor plan' },
                        { value: 'mine', label: 'My bookings' },
                    ]}
                />
            }
        >
            {view === 'map' ? <Plan /> : <Mine onBook={() => setView('map')} />}
        </AdminPage>
    );
};

const CONTROL = 'form-input h-11 w-full rounded-xl border-slate-200 text-sm font-semibold sm:h-10';

const Plan = () => {
    const state = useFloors();
    const { floor, floorId } = state;
    const [day, setDay] = useState(localISO());
    const [time, setTime] = useState({ start: '09:00', end: '18:00' });
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [seats, setSeats] = useState<Seat[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [later, setLater] = useState<Booking[]>([]);
    const [error, setError] = useState('');
    const [booking, setBooking] = useState(false);
    const elements = floor?.layout_data?.elements || [];
    const places = elements.filter((e) => e.type === 'seat');
    const place = places.find((e) => e.id === selectedId);
    const seatOf = (el: MapElement) => seats.find((s) => s.seat_number === el.name);
    const taken = (el: MapElement) => bookings.filter((b) => b.seat_details.seat_number === el.name);
    const timesOk = time.start < time.end;

    const load = useCallback(() => {
        if (!floorId || !timesOk) return;
        setError('');
        Promise.all([apiRequest(ENDPOINT, { params: { date: day, floor: floorId, start_time: time.start, end_time: time.end } }), apiRequest('/app/office-seats/', { params: { floor: floorId } })])
            .then(([b, s]) => {
                setBookings(list(b));
                setSeats(list(s));
            })
            .catch((e) => setError(e.message));
    }, [floorId, day, time, timesOk]);
    useEffect(load, [load]);
    useEffect(() => setSelectedId(null), [floorId]);
    useEffect(() => {
        setLater([]);
        if (!place || !floorId) return;
        const stop = new AbortController();
        apiRequest(ENDPOINT, { params: { seat_number: place.name, floor: floorId }, signal: stop.signal })
            .then((d) => setLater((list(d) as Booking[]).filter((b) => b.start_date > day).sort((a, b) => a.start_date.localeCompare(b.start_date))))
            .catch(() => undefined);
        return () => stop.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [place?.id, floorId, day, bookings]);

    /** Assigned to someone else, or taken out of use by HR */
    const closed = (el: MapElement) => {
        const s = seatOf(el);
        return !s ? 'This seat is not registered. Ask HR to save the floor plan again.' : !s.is_available ? 'HR has taken this seat out of use.' : '';
    };
    const color = (el: MapElement) => {
        if (el.type !== 'seat') return el.color;
        const [b] = taken(el);
        if (b) return b.is_mine ? C.mine : b.status === 'pending' ? C.pending : C.booked;
        if (seats.length && closed(el)) return C.closed;
        return seatOf(el)?.employee_details ? C.booked : C.free;
    };
    const free = places.filter((p) => color(p) === C.free).length;
    const holder = place && seatOf(place)?.employee_details;
    const here = place ? taken(place) : [];

    return (
        <SectionCard>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,11rem))]">
                <div className="contents [&>select]:!w-full">
                    <FloorPicker state={state} />
                </div>
                <input type="date" aria-label="Date" className={CONTROL} min={localISO()} value={day} onChange={(e) => setDay(e.target.value || localISO())} />
                <div className="grid grid-cols-2 gap-3 min-[420px]:contents">
                    <input type="time" aria-label="From" className={CONTROL} value={time.start} onChange={(e) => e.target.value && setTime({ ...time, start: e.target.value })} />
                    <input type="time" aria-label="Until" className={CONTROL} value={time.end} onChange={(e) => e.target.value && setTime({ ...time, end: e.target.value })} />
                </div>
            </div>
            <p className="mt-3 text-sm text-slate-600" aria-live="polite">
                {!timesOk ? <span className="font-semibold text-rose-700">The end time must be after the start time.</span> : places.length > 0 && !error ? `${free} of ${places.length} seats are free on ${formatDate(day)}, ${formatTime(time.start)} to ${formatTime(time.end)}.` : ''}
            </p>
            {state.error || error ? (
                <EmptyState title="The floor could not be loaded" description={state.error || error} action={<Button onClick={state.error ? state.reload : load}>Try again</Button>} />
            ) : !places.length ? (
                <EmptyState icon={<IconDesktop />} title={state.loading ? 'Loading the floor…' : 'No seats on this floor yet'} description={state.loading ? undefined : 'Choose another floor, or ask HR to add its plan.'} />
            ) : (
                <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
                    <div className="min-w-0">
                        <FloorMap elements={elements} selectedId={selectedId} onSelect={setSelectedId} active={(e) => e.type === 'seat'} colorOf={color} />
                        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-slate-600">
                            {LEGEND.map(([label, c]) => (
                                <li key={label} className="flex items-center gap-2">
                                    <span className="h-3 w-3 rounded" style={{ background: c }} />
                                    {label}
                                </li>
                            ))}
                        </ul>
                    </div>
                    <aside className="min-w-0">
                        <label htmlFor="seat-pick" className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                            Seat
                        </label>
                        <select id="seat-pick" className="form-select h-11 rounded-xl border-slate-200 py-0 text-sm font-semibold" value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value || null)}>
                            <option value="">Choose here or on the plan</option>
                            {places.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} {color(p) === C.free ? '(free)' : color(p) === C.mine ? '(yours)' : '(taken)'}
                                </option>
                            ))}
                        </select>
                        {place && (
                            <div className="mt-4 space-y-3" aria-live="polite">
                                <h2 className="text-lg font-extrabold text-slate-900">Seat {place.name}</h2>
                                {here.map((b) => (
                                    <div key={b.id} className="rounded-2xl border border-slate-200 p-3.5 text-sm">
                                        <p className="font-bold text-slate-900">{b.is_mine ? 'Booked by you' : b.employee_details.name}</p>
                                        <p className="text-slate-700">{when(b)}</p>
                                        <p className="text-slate-600">{hours(b)}</p>
                                        {b.status === 'pending' && <p className="mt-1 font-semibold text-amber-800">Waiting for approval</p>}
                                        {b.is_mine && (
                                            <Button size="sm" variant="outline-danger" className="mt-3 w-full" onClick={async () => (await cancel(b)) && load()}>
                                                Cancel booking
                                            </Button>
                                        )}
                                    </div>
                                ))}
                                {!here.length &&
                                    (closed(place) || color(place) === C.booked ? (
                                        <p className="rounded-2xl bg-slate-100 p-4 text-sm font-semibold text-slate-800">{closed(place) || `This seat belongs to ${holder?.name}.`}</p>
                                    ) : (
                                        <div className="rounded-2xl bg-emerald-50 p-4">
                                            <p className="text-sm font-semibold text-emerald-900">Free at this time</p>
                                            <Button className="mt-3 w-full" disabled={!timesOk} onClick={() => setBooking(true)}>
                                                Book seat {place.name}
                                            </Button>
                                        </div>
                                    ))}
                                {later.length > 0 && (
                                    <div>
                                        <h3 className="font-bold text-slate-900">Booked later</h3>
                                        <ul className="mt-1.5 space-y-1.5 text-[13px] text-slate-700">
                                            {later.slice(0, 5).map((b) => (
                                                <li key={b.id}>
                                                    {when(b)}, {hours(b).toLowerCase()}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}
                    </aside>
                </div>
            )}
            {booking && place && seatOf(place) && (
                <Book
                    seat={seatOf(place)!}
                    day={day}
                    time={time}
                    onClose={() => setBooking(false)}
                    onDone={() => {
                        setBooking(false);
                        load();
                    }}
                />
            )}
        </SectionCard>
    );
};

const Book = ({ seat, day, time, onClose, onDone }: { seat: Seat; day: string; time: { start: string; end: string }; onClose: () => void; onDone: () => void }) => {
    const [form, setForm] = useState({ kind: 'daily' as Kind, start: day, end: day, from: time.start, to: time.end });
    const [saving, setSaving] = useState(false);
    const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const send = async () => {
        if (form.from >= form.to) return notifyError('The end time must be after the start time.', 'Check the times');
        setSaving(true);
        try {
            const b = await apiRequest<Booking>(ENDPOINT, {
                method: 'POST',
                body: { seat: seat.id, booking_type: form.kind, start_date: form.start, end_date: form.kind === 'permanent' ? null : form.kind === 'weekly' ? form.end : form.start, start_time: form.from, end_time: form.to },
            });
            notifySuccess(b.status === 'pending' ? 'Sent to HR for approval' : `Seat ${seat.seat_number} is booked`);
            onDone();
        } catch (e: any) {
            notifyError(e.message, 'The seat was not booked');
            setSaving(false);
        }
    };
    return (
        <FormModal open onClose={onClose} title={`Book seat ${seat.seat_number}`} icon={<IconDesktop />} saving={saving} submitLabel="Book seat" onSubmit={send}>
            <FormGrid>
                <FormField label="For how long?" htmlFor="book-kind" required wide>
                    <select id="book-kind" className="form-select" value={form.kind} onChange={set('kind')}>
                        {Object.entries(KIND).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField label={form.kind === 'daily' ? 'Date' : 'First day'} htmlFor="book-start" required wide={form.kind !== 'weekly'}>
                    <input id="book-start" type="date" className="form-input" required min={localISO()} value={form.start} onChange={set('start')} />
                </FormField>
                {form.kind === 'weekly' && (
                    <FormField label="Last day" htmlFor="book-end" required>
                        <input id="book-end" type="date" className="form-input" required min={form.start} value={form.end} onChange={set('end')} />
                    </FormField>
                )}
                <FormField label="From" htmlFor="book-from" required>
                    <input id="book-from" type="time" className="form-input" required value={form.from} onChange={set('from')} />
                </FormField>
                <FormField label="Until" htmlFor="book-to" required>
                    <input id="book-to" type="time" className="form-input" required value={form.to} onChange={set('to')} />
                </FormField>
            </FormGrid>
        </FormModal>
    );
};

const Mine = ({ onBook }: { onBook: () => void }) => {
    const table = useServerTable<Booking>({ endpoint: ENDPOINT, params: { history: 'true' } });
    const live = (b: Booking) => ['approved', 'pending'].includes(b.status) && (b.booking_type === 'permanent' || (b.end_date || b.start_date) >= localISO());
    const columns: Column<Booking>[] = [
        {
            key: 'seat',
            header: 'Seat',
            render: (b) => (
                <>
                    <span className="block font-semibold text-slate-900">{b.seat_details.seat_number}</span>
                    <span className="block text-[13px] text-slate-500">{b.seat_details.floor}</span>
                </>
            ),
        },
        { key: 'when', header: 'Dates', render: when },
        { key: 'hours', header: 'Time', render: hours },
        { key: 'kind', header: 'Booked for', hideBelow: 'lg', render: (b) => KIND[b.booking_type] },
        { key: 'status', header: 'Status', render: (b) => <StatusCell status={b.status} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (b) =>
                live(b) && (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await cancel(b)) && table.reload()}>
                        Cancel booking
                    </Button>
                ),
        },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(b) => b.id} noun="bookings" title="My bookings" searchPlaceholder="Seat" emptyIcon={<IconDesktop />} emptyTitle="You have not booked a seat yet" emptyDescription="Choose a free seat on the floor plan." emptyAction={<Button onClick={onBook}>Open floor plan</Button>} />;
};

export default SeatBooking;
