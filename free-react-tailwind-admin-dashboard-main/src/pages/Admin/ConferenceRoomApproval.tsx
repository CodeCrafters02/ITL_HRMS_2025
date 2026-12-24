import IconMenuComponents from '../../components/Icon/Menu/IconMenuComponents';
import { formatTime } from '../../utils/dates';
import { formatDate } from '../../components/Master';
import { BookingApprovals, PendingBooking, TwoLines } from './BookingApprovals';

interface RoomBooking extends PendingBooking {
    room_details: { name: string; floor: string };
    date: string;
    start_time: string;
    end_time: string;
    purpose: string;
}

const times = (b: RoomBooking) => `${formatTime(b.start_time)} to ${formatTime(b.end_time)}`;

const ConferenceRoomApproval = () => (
    <BookingApprovals<RoomBooking>
        pageTitle="Room approvals"
        description="Room bookings longer than the automatic limit wait here for your approval."
        endpoint="/app/conference-room-bookings/"
        what="room"
        summary={(b) => `${b.room_details.name}, ${formatDate(b.date)}, ${times(b)}.`}
        searchPlaceholder="Employee, room or purpose"
        icon={<IconMenuComponents />}
        emptyDescription="Bookings above the automatic limit will appear here."
        columns={[
            { key: 'room', header: 'Room', sortKey: 'room', render: (b) => <TwoLines main={b.room_details.name} sub={b.room_details.floor} /> },
            { key: 'when', header: 'When', sortKey: 'schedule', render: (b) => <TwoLines main={formatDate(b.date)} sub={times(b)} /> },
            { key: 'purpose', header: 'Purpose', render: (b) => <span className="line-clamp-2 max-w-xs">{b.purpose || 'Not given'}</span> },
        ]}
    />
);

export default ConferenceRoomApproval;
