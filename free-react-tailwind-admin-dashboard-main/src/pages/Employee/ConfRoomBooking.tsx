import { useCallback, useEffect, useState } from 'react';
import { FloorMap, FloorPicker, MapElement, useFloors } from '../../components/Office';
import IconMenuComponents from '../../components/Icon/Menu/IconMenuComponents';
import { formatTime, localISO } from '../../utils/dates';
import { AdminPage, apiRequest, Button, Column, EmptyState, formatDate, FormField, FormGrid, FormModal, Notice, notifyError, notifySuccess, SectionCard, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';
import { StatusCell, withdraw } from '../../components/MyWork';
import { useFetch } from '../../components/Performance';

type Booking = { id: number; date: string; start_time: string; end_time: string; purpose?: string; status: string; is_mine: boolean; employee_details: { name: string }; room_details: { name: string; floor: string; layout_element_id: string } };
type Room = { id: number; name: string; capacity: number | null; layout_element_id: string; is_active: boolean };
const ENDPOINT = '/app/conference-room-bookings/';
const C = { free: '#047857', busy: '#c2410c', closed: '#64748b' };
const list = (d: any) => (Array.isArray(d) ? d : d?.results || []);
const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hours = (b: { start_time: string; end_time: string }) => `${formatTime(b.start_time)} to ${formatTime(b.end_time)}`;
const over = (b: Booking) => b.date < localISO() || (b.date === localISO() && b.end_time <= new Date().toTimeString().slice(0, 8));
const cancel = (b: Booking) => withdraw(`${ENDPOINT}${b.id}/cancel/`, `Cancel ${b.room_details.name}?`, `${formatDate(b.date)}, ${hours(b)}. Someone else can then book the room.`, 'Cancel booking', 'Booking cancelled', 'POST');

/** The next half hour that is still free of the past, for one hour */
const firstSlot = () => {
    const now = new Date();
    const start = Math.min(22 * 60, Math.max(9 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30));
    return { start: hhmm(start), end: hhmm(start + 60) };
};

const ConfRoomBooking = () => {
    usePage('Book a meeting room');
    const [view, setView] = useState<'map' | 'mine'>('map');
    const config = useFetch<{ approval_limit_minutes: number }[]>('/app/conference-room-config/', []);
    const limit = config.data[0]?.approval_limit_minutes;
    return (
        <AdminPage
            description={limit ? `Pick a day and a time, then a free room. Bookings longer than ${limit} minutes need HR’s approval.` : 'Pick a day and a time, then a free room.'}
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
            {view === 'map' ? <Plan limit={limit} /> : <Mine onBook={() => setView('map')} />}
        </AdminPage>
    );
};

const CONTROL = 'form-input h-11 w-full rounded-xl border-slate-200 text-sm font-semibold sm:h-10';

const Plan = ({ limit }: { limit?: number }) => {
    const state = useFloors();
    const { floor, floorId } = state;
    const [day, setDay] = useState(localISO());
    const [time, setTime] = useState(firstSlot);
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [error, setError] = useState('');
    const [booking, setBooking] = useState(false);
    const elements = floor?.layout_data?.elements || [];
    const places = elements.filter((e) => e.type === 'room');
    const place = places.find((e) => e.id === selectedId);
    const roomOf = (el: MapElement) => rooms.find((r) => r.layout_element_id === el.id && r.is_active);
    const of = (el: MapElement) => bookings.filter((b) => b.room_details.layout_element_id === el.id);
    const clash = (el: MapElement) => of(el).find((b) => b.start_time.slice(0, 5) < time.end && b.end_time.slice(0, 5) > time.start);
    const timesOk = time.start < time.end;
    const past = day === localISO() && time.end <= new Date().toTimeString().slice(0, 5);

    const load = useCallback(() => {
        if (!floorId) return;
        setError('');
        Promise.all([apiRequest(ENDPOINT, { params: { date: day, floor: floorId, page_size: 1000 } }), apiRequest('/app/conference-rooms/', { params: { floor: floorId } })])
            .then(([b, r]) => {
                setBookings((list(b) as Booking[]).filter((x) => ['approved', 'pending'].includes(x.status)).sort((x, y) => x.start_time.localeCompare(y.start_time)));
                setRooms(list(r));
            })
            .catch((e) => setError(e.message));
    }, [floorId, day]);
    useEffect(load, [load]);
    useEffect(() => setSelectedId(null), [floorId]);

    const note = (el: MapElement) => (el.type !== 'room' ? '' : rooms.length && !roomOf(el) ? 'Closed' : clash(el) ? 'Taken' : 'Free');
    const color = (el: MapElement) => (el.type === 'seat' ? '#cbd5e1' : el.type !== 'room' ? el.color : note(el) === 'Closed' ? C.closed : note(el) === 'Taken' ? C.busy : C.free);
    const free = places.filter((p) => note(p) === 'Free').length;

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
                {!timesOk || past ? <span className="font-semibold text-rose-700">{past && timesOk ? 'This time has already passed.' : 'The end time must be after the start time.'}</span> : places.length > 0 && !error ? `${free} of ${places.length} rooms are free on ${formatDate(day)}, ${formatTime(time.start)} to ${formatTime(time.end)}.` : ''}
            </p>
            {state.error || error ? (
                <EmptyState title="The floor could not be loaded" description={state.error || error} action={<Button onClick={state.error ? state.reload : load}>Try again</Button>} />
            ) : !places.length ? (
                <EmptyState icon={<IconMenuComponents />} title={state.loading ? 'Loading the floor…' : 'No meeting rooms on this floor'} description={state.loading ? undefined : 'Choose another floor, or ask HR to add rooms.'} />
            ) : (
                <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
                    <FloorMap elements={elements} selectedId={selectedId} onSelect={setSelectedId} active={(e) => e.type === 'room'} colorOf={color} noteOf={note} />
                    <aside className="min-w-0">
                        <label htmlFor="room-pick" className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                            Room
                        </label>
                        <select id="room-pick" className="form-select h-11 rounded-xl border-slate-200 py-0 text-sm font-semibold" value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value || null)}>
                            <option value="">Choose here or on the plan</option>
                            {places.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} ({note(p).toLowerCase()})
                                </option>
                            ))}
                        </select>
                        {place && (
                            <div className="mt-4 space-y-3" aria-live="polite">
                                <h2 className="text-lg font-extrabold text-slate-900">
                                    {place.name}
                                    {(roomOf(place)?.capacity || place.capacity) && <span className="block text-[13px] font-normal text-slate-600">Holds {roomOf(place)?.capacity || place.capacity} people</span>}
                                </h2>
                                {note(place) === 'Free' && (
                                    <Button className="w-full" disabled={!timesOk || past} onClick={() => setBooking(true)}>
                                        Book {formatTime(time.start)} to {formatTime(time.end)}
                                    </Button>
                                )}
                                {note(place) === 'Closed' && <p className="rounded-2xl bg-slate-100 p-4 text-sm font-semibold text-slate-800">This room cannot be booked at the moment.</p>}
                                <h3 className="font-bold text-slate-900">Bookings on {formatDate(day)}</h3>
                                {of(place).length ? (
                                    <ul className="space-y-2.5">
                                        {of(place).map((b) => (
                                            <li key={b.id} className="rounded-2xl border border-slate-200 p-3.5 text-sm">
                                                <p className="font-bold text-slate-900">{hours(b)}</p>
                                                <p className="text-slate-700">{b.is_mine ? 'Booked by you' : b.employee_details.name}</p>
                                                {b.purpose && <p className="break-words text-slate-600">{b.purpose}</p>}
                                                {b.status === 'pending' && <p className="font-semibold text-amber-800">Waiting for approval</p>}
                                                {b.is_mine && !over(b) && (
                                                    <Button size="sm" variant="outline-danger" className="mt-3 w-full" onClick={async () => (await cancel(b)) && load()}>
                                                        Cancel booking
                                                    </Button>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-slate-600">Nobody has booked it on this day.</p>
                                )}
                            </div>
                        )}
                    </aside>
                </div>
            )}
            {booking && place && roomOf(place) && (
                <Book
                    room={roomOf(place)!}
                    day={day}
                    time={time}
                    limit={limit}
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

const Book = ({ room, day, time, limit, onClose, onDone }: { room: Room; day: string; time: { start: string; end: string }; limit?: number; onClose: () => void; onDone: () => void }) => {
    const [form, setForm] = useState({ from: time.start, to: time.end, purpose: '' });
    const [saving, setSaving] = useState(false);
    const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const long = limit !== undefined && minutes(form.to || '00:00') - minutes(form.from || '00:00') > limit;
    const send = async () => {
        if (form.from >= form.to) return notifyError('The end time must be after the start time.', 'Check the times');
        setSaving(true);
        try {
            const b = await apiRequest<Booking>(ENDPOINT, { method: 'POST', body: { room: room.id, date: day, start_time: form.from, end_time: form.to, purpose: form.purpose.trim() } });
            notifySuccess(b.status === 'pending' ? 'Sent to HR for approval' : `${room.name} is booked`);
            onDone();
        } catch (e: any) {
            notifyError(e.message, 'The room was not booked');
            setSaving(false);
        }
    };
    return (
        <FormModal open onClose={onClose} title={`Book ${room.name}`} description={formatDate(day)} icon={<IconMenuComponents />} saving={saving} submitLabel={long ? 'Ask for approval' : 'Book room'} onSubmit={send}>
            <FormGrid>
                <FormField label="From" htmlFor="room-from" required>
                    <input id="room-from" type="time" className="form-input" required value={form.from} onChange={set('from')} />
                </FormField>
                <FormField label="Until" htmlFor="room-to" required>
                    <input id="room-to" type="time" className="form-input" required value={form.to} onChange={set('to')} />
                </FormField>
                <FormField label="What is the meeting about?" htmlFor="room-purpose" required wide hint="Everyone in the company can see this">
                    <input id="room-purpose" className="form-input" required maxLength={200} value={form.purpose} onChange={set('purpose')} />
                </FormField>
            </FormGrid>
            {long && (
                <div className="mt-4">
                    <Notice tone="warning" title="This booking needs approval">
                        It is longer than {limit} minutes. The room is held for you until HR decides.
                    </Notice>
                </div>
            )}
        </FormModal>
    );
};

const Mine = ({ onBook }: { onBook: () => void }) => {
    const table = useServerTable<Booking>({ endpoint: ENDPOINT });
    const columns: Column<Booking>[] = [
        {
            key: 'room',
            header: 'Room',
            render: (b) => (
                <>
                    <span className="block font-semibold text-slate-900">{b.room_details.name}</span>
                    <span className="block text-[13px] text-slate-500">{b.room_details.floor}</span>
                </>
            ),
        },
        { key: 'date', header: 'Date', render: (b) => formatDate(b.date) },
        { key: 'time', header: 'Time', render: hours },
        { key: 'purpose', header: 'About', hideBelow: 'lg', render: (b) => <span className="line-clamp-2 max-w-xs break-words">{b.purpose || 'Not given'}</span> },
        { key: 'status', header: 'Status', render: (b) => <StatusCell status={b.status} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (b) =>
                ['approved', 'pending'].includes(b.status) &&
                !over(b) && (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await cancel(b)) && table.reload()}>
                        Cancel booking
                    </Button>
                ),
        },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(b) => b.id} noun="bookings" title="Today and later" searchPlaceholder="Room or subject" emptyIcon={<IconMenuComponents />} emptyTitle="You have no rooms booked" emptyDescription="Choose a free room on the floor plan." emptyAction={<Button onClick={onBook}>Open floor plan</Button>} />;
};

export default ConfRoomBooking;
