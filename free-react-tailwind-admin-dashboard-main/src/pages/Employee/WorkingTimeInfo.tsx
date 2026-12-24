import { useState } from 'react';
import IconInfoCircle from '../../components/Icon/IconInfoCircle';
import { Button, DetailGrid, IconButton, MasterModal, ModalBody, ModalFooter } from '../../components/Master';
import { clock } from '../../components/MyWork';
import { formatMinutes } from '../../utils/dates';

type Moment = { time: string; next_day: boolean; day_before: boolean } | null;
export type WorkingTime = { shift: string | null; start: Moment; end: Moment; counted_from: Moment; counted_until: Moment; teams: boolean; grace_minutes: number | null };
type Props = { time: WorkingTime; worked: number; half: number; full: number; breaks: number; off: boolean };

const say = (m: Moment) => (!m ? '' : m.time === '00:00' && m.next_day ? 'midnight' : clock(m.time) + (m.next_day ? ' the next day' : m.day_before ? ' the evening before' : ''));

/** The (i) on the dashboard: shift times, which hours count and how many are needed */
export const WorkingTimeInfo = ({ time, worked, half, full, breaks, off }: Props) => {
    const [open, setOpen] = useState(false);
    const counted = time.counted_from && time.counted_until ? `${say(time.counted_from)} to ${say(time.counted_until)}` : '';
    return (
        <>
            <IconButton label="My working hours and how they are counted" onClick={() => setOpen(true)} className="-my-2">
                <IconInfoCircle duotone={false} />
            </IconButton>
            <MasterModal open={open} onClose={() => setOpen(false)} dismissible size="md" title="My working hours" description={time.shift ? `${time.shift} shift` : 'You have no shift yet'}>
                <ModalBody>
                    <DetailGrid
                        items={[
                            ['Shift', time.start ? `${say(time.start)} to ${say(time.end)}` : 'Not assigned'],
                            ['Time counts', counted && `From ${counted}` || 'Your first activity decides'],
                            ['Full day', formatMinutes(full)],
                            ['Half day', formatMinutes(half)],
                            ['Worked so far', formatMinutes(worked)],
                            ['Breaks so far', formatMinutes(breaks)],
                        ]}
                    />
                    <ul className="mt-5 list-disc space-y-2 border-t border-slate-100 pl-5 pt-5 text-sm leading-relaxed text-slate-700">
                        {counted && <li>Work before {say(time.counted_from)} or after {say(time.counted_until)} is not counted.</li>}
                        <li>{time.teams ? 'Time counts while Teams shows you as Available, Busy or Do not disturb. Away and Offline do not count.' : 'Time counts from check in to check out.'} Breaks are taken off.</li>
                        <li>{off ? 'Today is a day off, so all the time you work is overtime.' : `Work beyond ${formatMinutes(full)} is overtime.`}</li>
                        {time.start && !off && <li>You are marked late if you start more than {time.grace_minutes} minutes after {say(time.start)}.</li>}
                    </ul>
                </ModalBody>
                <ModalFooter>
                    <Button variant="secondary" onClick={() => setOpen(false)}>
                        Close
                    </Button>
                </ModalFooter>
            </MasterModal>
        </>
    );
};
