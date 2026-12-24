import { useCallback, useEffect, useState } from 'react';
import IconHome from '../../components/Icon/IconHome';
import { AdminPage, apiRequest, askReason, Badge, Button, Column, Decide, fetchOptions, formatDate, Identity, notifyError, notifySuccess, Segmented, ServerTable, usePage, useServerTable, confirmAction } from '../../components/Master';

type Place = 'home' | 'office';
type Request = { id: number; employee_name: string; employee_id?: string; employee_username?: string; employee_current_location: Place; request_type: 'wfh' | 'wfo'; reason: string; from_date: string | null; to_date: string | null };
type Employee = { id: number; employee_id: string; full_name: string; work_location: Place };
type Log = { id: number; employee_name: string; from_location: Place; to_location: Place; changed_by_name?: string | null; date: string; reason?: string | null };
type View = 'requests' | 'people' | 'changes';

const PLACE: Record<Place, string> = { home: 'Home', office: 'Office' };
const PlaceBadge = ({ place }: { place: Place }) => <Badge tone={place === 'home' ? 'violet' : 'primary'}>{PLACE[place] || place}</Badge>;
const period = (r: Request) => (!r.from_date ? 'No dates given' : !r.to_date ? `From ${formatDate(r.from_date)}` : r.from_date === r.to_date ? formatDate(r.from_date) : `${formatDate(r.from_date)} to ${formatDate(r.to_date)}`);

const WFHManagement = () => {
    usePage('Work from home');
    const [view, setView] = useState<View>('requests');
    const [waiting, setWaiting] = useState(0);
    const [counts, setCounts] = useState<Record<Place, number> | null>(null);

    const refresh = useCallback(() => {
        apiRequest('/app/wfh-requests/', { params: { status: 'pending', page_size: 1 } })
            .then((d) => setWaiting(d.count ?? d.length ?? 0))
            .catch(() => undefined);
        fetchOptions<Employee>('/app/employee/').then((list) => setCounts({ home: list.filter((e) => e.work_location === 'home').length, office: list.filter((e) => e.work_location === 'office').length }));
    }, []);
    useEffect(refresh, [refresh]);

    const tabs = (
        <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
                { value: 'requests', label: 'Requests', count: waiting },
                { value: 'people', label: 'Employees' },
                { value: 'changes', label: 'Changes' },
            ]}
        />
    );
    return (
        <AdminPage
            description="Decide who works from home, and see where everyone is assigned."
            actions={tabs}
            stats={[
                { label: 'Assigned to office', value: counts?.office ?? 0, tone: 'primary' },
                { label: 'Working from home', value: counts?.home ?? 0, tone: 'violet' },
            ]}
        >
            {view === 'requests' ? <Requests onChange={refresh} /> : view === 'people' ? <People onChange={refresh} /> : <Changes />}
        </AdminPage>
    );
};

const Requests = ({ onChange }: { onChange: () => void }) => {
    const table = useServerTable<Request>({ endpoint: '/app/wfh-requests/', params: { status: 'pending' } });
    const [busy, setBusy] = useState<number | null>(null);
    const decide = async (r: Request, action: 'approve' | 'reject') => {
        const to = PLACE[r.request_type === 'wfo' ? 'office' : 'home'].toLowerCase();
        let body = {};
        if (action === 'reject') {
            const rejection_reason = await askReason(`Reject ${r.employee_name}’s request?`, 'They will see your reason.', 'Reject request');
            if (rejection_reason === null) return;
            body = { rejection_reason };
        } else if (!(await confirmAction(`Let ${r.employee_name} work from ${to === 'home' ? 'home' : 'the office'}?`, period(r), 'Approve request'))) return;
        setBusy(r.id);
        try {
            await apiRequest(`/app/wfh-requests/${r.id}/${action}/`, { method: 'POST', body });
            notifySuccess(action === 'approve' ? 'Request approved' : 'Request rejected');
        } catch (e: any) {
            notifyError(e.message, 'Your decision was not saved');
        } finally {
            setBusy(null);
            table.reload();
            onChange();
        }
    };
    const columns: Column<Request>[] = [
        { key: 'employee', header: 'Employee', sortKey: 'employee_name', render: (r) => <Identity name={r.employee_name} secondary={r.employee_username} /> },
        { key: 'now', header: 'Works from now', hideBelow: 'lg', render: (r) => <PlaceBadge place={r.employee_current_location} /> },
        { key: 'wants', header: 'Wants to work from', render: (r) => <PlaceBadge place={r.request_type === 'wfo' ? 'office' : 'home'} /> },
        { key: 'dates', header: 'Dates', render: period },
        { key: 'reason', header: 'Reason', render: (r) => <span className="line-clamp-2 max-w-xs">{r.reason || 'Not given'}</span> },
        { key: 'decision', header: 'Decision', align: 'right', render: (r) => <Decide busy={busy === r.id} onApprove={() => decide(r, 'approve')} onReject={() => decide(r, 'reject')} /> },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="requests" title="Waiting for approval" searchPlaceholder="Name or reason" emptyIcon={<IconHome />} emptyTitle="No requests are waiting" emptyDescription="Requests to work from home or return to the office appear here." />;
};

const People = ({ onChange }: { onChange: () => void }) => {
    const table = useServerTable<Employee>({ endpoint: '/app/employee/', ordering: 'first_name' });
    const move = async (e: Employee) => {
        const to: Place = e.work_location === 'office' ? 'home' : 'office';
        const reason = await askReason(`Move ${e.full_name} to ${to}?`, to === 'home' ? 'They can check in from anywhere until you move them back.' : 'They will need to check in from the office.', `Move to ${to}`);
        if (reason === null) return;
        try {
            await apiRequest(`/app/employee/${e.id}/toggle_work_location/`, { method: 'POST', body: { reason } });
            notifySuccess(`${e.full_name} now works from ${to === 'home' ? 'home' : 'the office'}`);
        } catch (err: any) {
            notifyError(err.message, 'The work location was not changed');
        } finally {
            table.reload();
            onChange();
        }
    };
    const columns: Column<Employee>[] = [
        { key: 'name', header: 'Employee', sortKey: 'first_name', render: (e) => <Identity name={e.full_name} secondary={e.employee_id} /> },
        { key: 'place', header: 'Assigned to', render: (e) => <PlaceBadge place={e.work_location} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <Button size="sm" variant="outline" onClick={() => move(e)}>
                    Move to {e.work_location === 'home' ? 'office' : 'home'}
                </Button>
            ),
        },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(e) => e.id} noun="employees" title="Where everyone works" searchPlaceholder="Name or employee ID" emptyIcon={<IconHome />} emptyTitle="No employees yet" />;
};

const Changes = () => {
    const table = useServerTable<Log>({ endpoint: '/app/work-location-logs/' });
    const columns: Column<Log>[] = [
        { key: 'name', header: 'Employee', sortKey: 'employee_name', render: (l) => <Identity name={l.employee_name} /> },
        { key: 'change', header: 'Change', render: (l) => `${PLACE[l.from_location] || l.from_location} to ${(PLACE[l.to_location] || l.to_location).toLowerCase()}` },
        { key: 'reason', header: 'Reason', hideBelow: 'lg', render: (l) => <span className="line-clamp-2 max-w-xs">{l.reason || 'Not given'}</span> },
        { key: 'by', header: 'Changed by', render: (l) => l.changed_by_name || 'System' },
        { key: 'date', header: 'Date', sortKey: 'date', render: (l) => new Date(l.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) },
    ];
    return <ServerTable table={table} columns={columns} rowKey={(l) => l.id} noun="changes" title="Location changes" searchPlaceholder="Employee name" emptyIcon={<IconHome />} emptyTitle="No changes yet" emptyDescription="Every move between home and office is recorded here." />;
};

export default WFHManagement;
