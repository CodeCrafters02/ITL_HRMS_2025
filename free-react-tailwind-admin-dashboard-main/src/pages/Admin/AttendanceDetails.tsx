import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import IconCalendar from '../../components/Icon/IconCalendar';
import IconDownload from '../../components/Icon/IconDownload';
import { formatMinutes, localISO, nextDayNote, toMinutes } from '../../utils/dates';
import { AdminPage, apiRequest, Badge, Button, Column, DateRangeFilter, FilterSelect, formatDate, HeaderStat, Identity, notifyError, ServerTable, Tone, usePage, useServerTable } from '../../components/Master';

type Row = {
    employee_id: string;
    employee_name: string;
    date: string;
    check_in: string | null;
    check_out: string | null;
    check_in_next_day?: boolean;
    check_out_next_day?: boolean;
    /** The day that is running now, also after midnight on a night shift */
    current?: boolean;
    total_break_time: string | null;
    total_work_duration: string | null;
    overtime_duration: string | null;
    holiday_name?: string | null;
    is_late: boolean;
    status: string;
};
const ENDPOINT = '/app/attendance/';
const STATUS: Record<string, { label: string; tone: Tone }> = {
    present: { label: 'Present', tone: 'success' },
    late: { label: 'Late', tone: 'warning' },
    absent: { label: 'Absent', tone: 'danger' },
    leave: { label: 'On leave', tone: 'violet' },
    not_in: { label: 'Not in yet', tone: 'neutral' },
    weekly_off: { label: 'Weekly off', tone: 'neutral' },
    holiday: { label: 'Holiday', tone: 'info' },
};
const clock = (v: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const inAt = (r: Row) => r.check_in && clock(r.check_in) + nextDayNote(r.check_in_next_day);
const outAt = (r: Row) => r.check_out && clock(r.check_out) + nextDayNote(r.check_out_next_day);
const span = (v: string | null) => formatMinutes(toMinutes(v));

const AdminAttendanceDetails = () => {
    usePage('Attendance details');
    const [query] = useSearchParams();
    const day = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') ? query.get('date')! : localISO();
    const table = useServerTable<Row>({ endpoint: ENDPOINT, filters: { status: query.get('status') || '', from_date: day, to_date: day } });
    const [summary, setSummary] = useState<Record<string, number>>({});
    const [exporting, setExporting] = useState(false);
    const { status, from_date, to_date } = table.filters;

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            apiRequest(`${ENDPOINT}summary/`, { params: { from_date, to_date, search: table.search.trim() }, signal: controller.signal })
                .then(setSummary)
                .catch((e) => e?.name !== 'AbortError' && setSummary({}));
        }, 300);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [from_date, to_date, table.search]);

    const exportCsv = async () => {
        setExporting(true);
        try {
            const rows: Row[] = [];
            for (let page = 1, more = true; more; page += 1) {
                const d = await apiRequest(ENDPOINT, { params: { ...table.filters, search: table.search.trim(), ordering: table.ordering, page, page_size: 100 } });
                rows.push(...d.results);
                more = !!d.next;
            }
            // A leading = + - or @ would run as a formula in Excel
            const cell = (v: unknown) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
            const lines = [['Employee ID', 'Employee', 'Date', 'Status', 'Late', 'Check in', 'Check out', 'Worked', 'Break', 'Overtime'], ...rows.map((r) => [r.employee_id, r.employee_name, r.date, STATUS[r.status]?.label || r.status, r.is_late ? 'Yes' : 'No', inAt(r), outAt(r), span(r.total_work_duration), span(r.total_break_time), span(r.overtime_duration)])];
            const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `attendance_${from_date || day}_to_${to_date || day}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (e: any) {
            notifyError(e.message, 'The file was not created');
        } finally {
            setExporting(false);
        }
    };

    const stat = (key: string, tone: Tone): HeaderStat => ({ label: STATUS[key].label, value: summary[key] ?? 0, tone, active: status === key, onClick: () => table.setFilter('status', status === key ? '' : key) });
    const columns: Column<Row>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee', render: (r) => <Identity name={r.employee_name || r.employee_id} secondary={r.employee_id} /> },
        { key: 'date', header: 'Date', sortKey: 'date', render: (r) => <span className="whitespace-nowrap">{formatDate(r.date)}</span> },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'status',
            render: (r) => (
                <span className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS[r.status]?.tone} dot>
                        {r.holiday_name || STATUS[r.status]?.label || r.status}
                    </Badge>
                    {r.is_late && <Badge tone="warning">Late</Badge>}
                </span>
            ),
        },
        { key: 'in', header: 'Check in', render: (r) => <Value v={inAt(r)} /> },
        { key: 'out', header: 'Check out', render: (r) => <Value v={outAt(r) || (r.check_in && r.current ? 'Still in' : '')} /> },
        { key: 'worked', header: 'Worked', render: (r) => <Value strong v={span(r.total_work_duration)} /> },
        { key: 'break', header: 'Break', hideBelow: 'xl', render: (r) => <Value v={span(r.total_break_time)} /> },
        { key: 'overtime', header: 'Overtime', hideBelow: 'lg', render: (r) => <Value v={toMinutes(r.overtime_duration) ? span(r.overtime_duration) : ''} /> },
    ];

    return (
        <AdminPage
            description="Every employee, day by day. You can look at up to three months at a time."
            stats={[stat('present', 'success'), stat('late', 'warning'), stat('absent', 'danger'), stat('leave', 'violet')]}
            actions={
                <Button variant="secondary" loading={exporting} disabled={!table.total} onClick={exportCsv}>
                    <IconDownload /> Export all rows
                </Button>
            }
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => `${r.employee_id}-${r.date}`}
                noun="records"
                title={from_date === to_date && from_date ? formatDate(from_date) : 'Attendance'}
                searchPlaceholder="Name or employee ID"
                filters={
                    <>
                        <DateRangeFilter from={from_date} to={to_date} onChange={table.setFilter} />
                        <FilterSelect label="Status" allLabel="All statuses" value={status} onChange={(v) => table.setFilter('status', v)} options={Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))} />
                    </>
                }
                emptyIcon={<IconCalendar />}
                emptyTitle="No attendance for these dates"
                emptyDescription="Choose dates up to today to see who worked."
            />
        </AdminPage>
    );
};

const Value = ({ v, strong }: { v?: string | null; strong?: boolean }) => (v ? <span className={`whitespace-nowrap tabular-nums ${strong ? 'font-semibold text-slate-900' : ''}`}>{v}</span> : <span className="text-slate-400" aria-label="None">-</span>);

export default AdminAttendanceDetails;
