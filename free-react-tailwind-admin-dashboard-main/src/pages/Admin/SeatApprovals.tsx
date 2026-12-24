import IconDesktop from '../../components/Icon/IconDesktop';
import { formatTime } from '../../utils/dates';
import { formatDate } from '../../components/Master';
import { BookingApprovals, PendingBooking, TwoLines } from './BookingApprovals';

interface SeatBooking extends PendingBooking {
    seat_details: { seat_number: string; section: string; floor: string };
    booking_type: string;
    start_date: string;
    end_date: string | null;
    start_time: string | null;
    end_time: string | null;
}

const dates = (b: SeatBooking) => (!b.end_date ? `From ${formatDate(b.start_date)}` : b.end_date === b.start_date ? formatDate(b.start_date) : `${formatDate(b.start_date)} to ${formatDate(b.end_date)}`);
const times = (b: SeatBooking) => (b.start_time && b.end_time ? `${formatTime(b.start_time)} to ${formatTime(b.end_time)}` : 'All day');

const SeatApprovals = () => (
    <BookingApprovals<SeatBooking>
        pageTitle="Seat approvals"
        description="Seat requests that need your approval before the seat is held."
        endpoint="/app/seat-bookings/"
        what="seat"
        summary={(b) => `Seat ${b.seat_details.seat_number}, ${b.seat_details.floor}. ${dates(b)}.`}
        searchPlaceholder="Employee, seat or section"
        icon={<IconDesktop />}
        emptyDescription="Requests for seats will appear here."
        columns={[
            { key: 'seat', header: 'Seat', sortKey: 'seat_number', render: (b) => <TwoLines main={b.seat_details.seat_number} sub={[b.seat_details.section, b.seat_details.floor].filter(Boolean).join(', ')} /> },
            { key: 'type', header: 'Type', sortKey: 'booking_type', render: (b) => <span className="capitalize">{b.booking_type}</span> },
            { key: 'when', header: 'When', sortKey: 'start_date', render: (b) => <TwoLines main={dates(b)} sub={times(b)} /> },
        ]}
    />
);

export default SeatApprovals;
