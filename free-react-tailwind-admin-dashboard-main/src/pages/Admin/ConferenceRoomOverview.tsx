import { useCallback, useEffect, useState } from 'react';
import { FloorMap, FloorPicker, MapElement, useFloors } from '../../components/Office';
import IconMenuComponents from '../../components/Icon/Menu/IconMenuComponents';
import { formatTime, localISO } from '../../utils/dates';
import { AdminPage, apiRequest, Badge, Button, confirmDanger, EmptyState, formatDate, FormField, FormModal, Identity, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';

type Booking = { id: number; date: string; start_time: string; end_time: string; purpose?: string; status: string; employee_details: { name: string; employee_id: string }; room_details: { name: string; layout_element_id: string } };
type Config = { id?: number; approval_limit_minutes: number };
const ENDPOINT = '/app/conference-room-bookings/';
const CONFIG = '/app/conference-room-config/';
const FREE = '#047857';
const BUSY = '#c2410c';
const list = (d: any) => (Array.isArray(d) ? d : d?.results || []);
const now = () => ({ day: localISO(), time: new Date().toTimeString().slice(0, 8) });
const phase = (b: Booking): 'now' | 'over' | 'next' => {
    const { day, time } = now();
    if (b.date !== day) return b.date < day ? 'over' : 'next';
    return b.end_time <= time ? 'over' : b.start_time <= time ? 'now' : 'next';
};

const ConferenceRoomOverview = () => {
    usePage('Room bookings');
    const state = useFloors();
    const { floor, floorId } = state;
    const [day, setDay] = useState(localISO());
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [error, setError] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [config, setConfig] = useState<Config | null>(null);
    const [limit, setLimit] = useState('');
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const elements = floor?.layout_data?.elements || [];
    const rooms = elements.filter((e) => e.type === 'room');
    const room = rooms.find((e) => e.id === selectedId);
    const of = (el: MapElement) => bookings.filter((b) => b.room_details.layout_element_id === el.id);

    const load = useCallback(() => {
        if (!floorId || !day) return;
        setError('');
        apiRequest(ENDPOINT, { params: { date: day, floor: floorId, status: 'approved', page_size: 1000 } })
            .then((d) => setBookings((list(d) as Booking[]).sort((a, b) => a.start_time.localeCompare(b.start_time))))
            .catch((e) => {
                setBookings([]);
                setError(e.message);
            });
    }, [floorId, day]);
    useEffect(load, [load]);
    useEffect(() => setSelectedId(null), [floorId]);
    useEffect(() => {
        apiRequest(CONFIG)
            .then((d) => setConfig(list(d)[0] || { approval_limit_minutes: 120 }))
            .catch(() => undefined);
    }, []);

    const saveLimit = async () => {
        setSaving(true);
        try {
            setConfig(await apiRequest(config?.id ? `${CONFIG}${config.id}/` : CONFIG, { method: config?.id ? 'PATCH' : 'POST', body: { approval_limit_minutes: Number(limit) } }));
            setEditing(false);
            notifySuccess('Approval limit updated');
        } catch (e: any) {
            notifyError(e.message, 'The limit was not saved');
        } finally {
            setSaving(false);
        }
    };
    const cancel = async (b: Booking) => {
        if (!(await confirmDanger(`Cancel the booking of ${b.employee_details.name}?`, `${b.room_details.name}, ${formatDate(b.date)}, ${formatTime(b.start_time)} to ${formatTime(b.end_time)}.`, 'Cancel booking'))) return;
        try {
            await apiRequest(`${ENDPOINT}${b.id}/cancel/`, { method: 'POST' });
            notifySuccess('Booking cancelled');
        } catch (e: any) {
            notifyError(e.message, 'The booking was not cancelled');
        }
        load();
    };
    const note = (el: MapElement) => {
        const mine = of(el);
        if (mine.some((b) => phase(b) === 'now')) return 'In use now';
        const next = mine.filter((b) => phase(b) === 'next').length;
        return next ? `${next} coming up` : 'Free';
    };
    const shown = room ? of(room) : bookings;

    return (
        <AdminPage
            description={config ? `Bookings longer than ${config.approval_limit_minutes} minutes wait for your approval. Shorter ones are approved automatically.` : 'See which rooms are booked on any day.'}
            actions={
                <Button
                    variant="secondary"
                    disabled={!config}
                    onClick={() => {
                        setLimit(String(config!.approval_limit_minutes));
                        setEditing(true);
                    }}
                >
                    Change approval limit
                </Button>
            }
        >
            <SectionCard>
                <div className="flex flex-wrap items-center gap-2.5">
                    <FloorPicker state={state} />
                    <input type="date" aria-label="Date" className="form-input h-11 w-full rounded-xl border-slate-200 text-sm font-semibold sm:h-10 sm:w-40" value={day} onChange={(e) => setDay(e.target.value || localISO())} />
                </div>
                {state.error || error ? (
                    <EmptyState title="Bookings could not be loaded" description={state.error || error} action={<Button onClick={state.error ? state.reload : load}>Try again</Button>} />
                ) : !rooms.length ? (
                    <EmptyState icon={<IconMenuComponents />} title={state.loading ? 'Loading the floor…' : 'No rooms on this floor'} description={state.loading ? undefined : 'Add conference rooms under Room layout, then employees can book them.'} />
                ) : (
                    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
                        <FloorMap elements={elements} selectedId={selectedId} onSelect={setSelectedId} active={(e) => e.type === 'room'} colorOf={(e) => (e.type !== 'room' ? e.color : note(e) === 'In use now' ? BUSY : FREE)} noteOf={note} />
                        <aside aria-live="polite" className="min-w-0">
                            <div className="mb-3 flex items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-extrabold text-slate-900">{room ? room.name : 'All rooms'}</h2>
                                    <p className="text-[13px] text-slate-500">
                                        {formatDate(day)}
                                        {room?.capacity ? `, holds ${room.capacity} people` : ''}
                                    </p>
                                </div>
                                {room && (
                                    <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
                                        Show all
                                    </Button>
                                )}
                            </div>
                            {shown.length ? (
                                <ul className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                                    {shown.map((b) => (
                                        <li key={b.id} className="rounded-2xl border border-slate-200 p-3.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-sm font-bold text-slate-900">
                                                    {formatTime(b.start_time)} to {formatTime(b.end_time)}
                                                </p>
                                                {phase(b) !== 'next' && <Badge tone={phase(b) === 'now' ? 'warning' : 'neutral'}>{phase(b) === 'now' ? 'Now' : 'Over'}</Badge>}
                                            </div>
                                            <p className="mb-2.5 mt-0.5 break-words text-[13px] text-slate-600">{[!room && b.room_details.name, b.purpose].filter(Boolean).join(': ')}</p>
                                            <Identity name={b.employee_details.name} secondary={b.employee_details.employee_id} />
                                            {phase(b) !== 'over' && (
                                                <Button size="sm" variant="outline-danger" className="mt-3 w-full" onClick={() => cancel(b)}>
                                                    Cancel booking
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">{room ? 'Free all day.' : 'No room is booked on this day.'}</p>
                            )}
                        </aside>
                    </div>
                )}
            </SectionCard>
            <FormModal open={editing} onClose={() => setEditing(false)} title="Approval limit" saving={saving} submitLabel="Save changes" onSubmit={saveLimit}>
                <FormField label="Longest booking without approval, in minutes" htmlFor="limit" required hint="Longer bookings wait under Room approvals.">
                    <input id="limit" type="number" className="form-input" required autoFocus min={0} max={1440} value={limit} onChange={(e) => setLimit(e.target.value)} />
                </FormField>
            </FormModal>
        </AdminPage>
    );
};

export default ConferenceRoomOverview;
