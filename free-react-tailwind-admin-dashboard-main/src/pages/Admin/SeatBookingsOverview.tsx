import { useCallback, useEffect, useState } from 'react';
import { FloorMap, FloorPicker, MapElement, useFloors } from '../../components/Office';
import IconDesktop from '../../components/Icon/IconDesktop';
import { formatTime, localISO } from '../../utils/dates';
import { AdminPage, apiRequest, Badge, Button, Column, confirmDanger, EmptyState, formatDate, Identity, notifyError, notifySuccess, SectionCard, Segmented, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';
import { TwoLines } from './BookingApprovals';

type Booking = {
    id: number;
    booking_type: string;
    status: string;
    start_date: string;
    end_date: string | null;
    start_time: string | null;
    end_time: string | null;
    employee_details: { name: string; employee_id: string };
    seat_details: { seat_number: string; section?: string; floor?: string };
};
const ENDPOINT = '/app/seat-bookings/';
const TONE: Record<string, Tone> = { approved: 'success', rejected: 'danger', cancelled: 'neutral', pending: 'warning' };
const COLORS = { free: '#047857', booked: '#475569', permanent: '#7c3aed', pending: '#b45309' };
const LEGEND = [
    ['Free', COLORS.free],
    ['Booked', COLORS.booked],
    ['Permanent', COLORS.permanent],
    ['Waiting for approval', COLORS.pending],
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (d: any): Booking[] => (Array.isArray(d) ? d : d?.results || []);
const dates = (b: Booking) => (!b.end_date ? `From ${formatDate(b.start_date)}` : b.end_date === b.start_date ? formatDate(b.start_date) : `${formatDate(b.start_date)} to ${formatDate(b.end_date)}`);
const times = (b: Booking) => (b.start_time && b.end_time ? `${formatTime(b.start_time)} to ${formatTime(b.end_time)}` : 'All day');

const cancel = async (b: Booking) => {
    if (!(await confirmDanger(`Cancel the booking of ${b.employee_details.name}?`, `Seat ${b.seat_details.seat_number}, ${dates(b)}. The seat becomes free again.`, 'Cancel booking'))) return false;
    try {
        await apiRequest(`${ENDPOINT}${b.id}/cancel/`, { method: 'POST' });
        notifySuccess('Booking cancelled');
        return true;
    } catch (e: any) {
        notifyError(e.message, 'The booking was not cancelled');
        return false;
    }
};

const SeatBookingsOverview = () => {
    usePage('Seat bookings');
    const [view, setView] = useState<'map' | 'all'>('map');
    return (
        <AdminPage
            description="See which seats are taken on any day, and cancel a booking when needed."
            actions={
                <Segmented
                    label="Show"
                    value={view}
                    onChange={setView}
                    options={[
                        { value: 'map', label: 'Floor map' },
                        { value: 'all', label: 'All bookings' },
                    ]}
                />
            }
        >
            {view === 'map' ? <SeatMap /> : <AllBookings />}
        </AdminPage>
    );
};

const SeatMap = () => {
    const state = useFloors();
    const { floor, floorId } = state;
    const [day, setDay] = useState(localISO());
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [later, setLater] = useState<Booking[]>([]);
    const [error, setError] = useState('');
    const elements = floor?.layout_data?.elements || [];
    const seat = elements.find((e) => e.id === selectedId);
    const of = (el: MapElement) => bookings.filter((b) => b.seat_details.seat_number === el.name);

    const load = useCallback(() => {
        if (!floorId || !day) return;
        setError('');
        apiRequest(ENDPOINT, { params: { date: day, floor: floorId } })
            .then((d) => setBookings(list(d)))
            .catch((e) => {
                setBookings([]);
                setError(e.message);
            });
    }, [floorId, day]);
    useEffect(load, [load]);
    useEffect(() => setSelectedId(null), [floorId]);
    useEffect(() => {
        setLater([]);
        if (!seat || !floorId) return;
        const controller = new AbortController();
        apiRequest(ENDPOINT, { params: { seat_number: seat.name, floor: floorId }, signal: controller.signal })
            .then((d) => setLater(list(d).filter((b) => b.start_date > day)))
            .catch(() => undefined);
        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seat?.id, floorId, day, bookings]);

    const seats = elements.filter((e) => e.type === 'seat');
    const taken = seats.filter((s) => of(s).length).length;
    const color = (el: MapElement) => {
        if (el.type !== 'seat') return el.color;
        const [b] = of(el);
        return !b ? COLORS.free : b.status === 'pending' ? COLORS.pending : b.booking_type === 'permanent' ? COLORS.permanent : COLORS.booked;
    };
    const card = (b: Booking) => <BookingCard key={b.id} b={b} onCancel={async () => (await cancel(b)) && load()} />;

    return (
        <SectionCard>
            <div className="flex flex-wrap items-center gap-2.5">
                <FloorPicker state={state} />
                <input type="date" aria-label="Date" className="form-input h-11 w-full rounded-xl border-slate-200 text-sm font-semibold sm:h-10 sm:w-40" value={day} onChange={(e) => setDay(e.target.value || localISO())} />
                {floor && (
                    <p className="text-sm text-slate-600 sm:ml-auto">
                        <b className="text-slate-900">{seats.length - taken}</b> of {seats.length} seats free on {formatDate(day)}
                    </p>
                )}
            </div>
            {state.error || error ? (
                <EmptyState title="Bookings could not be loaded" description={state.error || error} action={<Button onClick={state.error ? state.reload : load}>Try again</Button>} />
            ) : !elements.length ? (
                <EmptyState icon={<IconDesktop />} title={state.loading ? 'Loading the floor…' : 'This floor has no plan yet'} description={state.loading ? undefined : 'Draw it under Office structure, then seats can be booked.'} />
            ) : (
                <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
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
                    <aside aria-live="polite" className="min-w-0">
                        {seat ? (
                            <>
                                <div className="mb-3 flex items-center justify-between gap-3">
                                    <h2 className="text-lg font-extrabold text-slate-900">Seat {seat.name}</h2>
                                    <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
                                        Show all
                                    </Button>
                                </div>
                                {of(seat).length ? <ul className="space-y-3">{of(seat).map(card)}</ul> : <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">Free on {formatDate(day)}.</p>}
                                {later.length > 0 && (
                                    <>
                                        <h3 className="mb-2 mt-6 font-bold text-slate-900">Later bookings</h3>
                                        <ul className="space-y-3">{later.slice(0, 5).map(card)}</ul>
                                    </>
                                )}
                            </>
                        ) : (
                            <>
                                <h2 className="mb-3 text-lg font-extrabold text-slate-900">Booked on {formatDate(day)}</h2>
                                {bookings.length ? <ul className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">{bookings.map(card)}</ul> : <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">No seat is booked. Select a seat on the map to see its later bookings.</p>}
                            </>
                        )}
                    </aside>
                </div>
            )}
        </SectionCard>
    );
};

const BookingCard = ({ b, onCancel }: { b: Booking; onCancel: () => void }) => (
    <li className="rounded-2xl border border-slate-200 p-3.5">
        <Identity name={b.employee_details.name} secondary={`Seat ${b.seat_details.seat_number}`} />
        <p className="mt-2.5 text-sm font-semibold text-slate-900">{dates(b)}</p>
        <p className="text-[13px] text-slate-600">
            {cap(b.booking_type)}, {times(b).toLowerCase()}
        </p>
        <div className="mt-2.5 flex items-center justify-between gap-2">
            <Badge tone={TONE[b.status]}>{b.status === 'pending' ? 'Waiting' : cap(b.status)}</Badge>
            <Button size="sm" variant="outline-danger" onClick={onCancel}>
                Cancel booking
            </Button>
        </div>
    </li>
);

const AllBookings = () => {
    const table = useServerTable<Booking>({ endpoint: ENDPOINT, params: { history: 'true' } });
    const columns: Column<Booking>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee', render: (b) => <Identity name={b.employee_details.name} secondary={b.employee_details.employee_id} /> },
        { key: 'seat', header: 'Seat', sortKey: 'seat_number', render: (b) => <TwoLines main={b.seat_details.seat_number} sub={[b.seat_details.section, b.seat_details.floor].filter(Boolean).join(', ')} /> },
        { key: 'when', header: 'When', sortKey: 'start_date', render: (b) => <TwoLines main={dates(b)} sub={times(b)} /> },
        { key: 'type', header: 'Type', sortKey: 'booking_type', render: (b) => cap(b.booking_type) },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'status',
            render: (b) => (
                <Badge tone={TONE[b.status]} dot>
                    {b.status === 'pending' ? 'Waiting' : cap(b.status)}
                </Badge>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (b) =>
                ['approved', 'pending'].includes(b.status) ? (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await cancel(b)) && table.reload()}>
                        Cancel
                    </Button>
                ) : null,
        },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(b) => b.id} noun="bookings" title="All bookings" searchPlaceholder="Employee, seat or type" emptyIcon={<IconDesktop />} emptyTitle="No seat has been booked yet" emptyDescription="Bookings appear here as soon as employees make them." />;
};

export default SeatBookingsOverview;
