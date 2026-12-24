import { useState } from 'react';
import IconEye from '../../components/Icon/IconEye';
import IconUserPlus from '../../components/Icon/IconUserPlus';
import { AdminPage, ApiError, apiRequest, Button, Column, confirmAction, confirmDanger, Decide, DetailGrid, formatDate, FormSectionTitle, IconButton, Identity, MasterModal, ModalBody, ModalFooter, notifyError, notifySuccess, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';
import { TwoLines } from './BookingApprovals';

interface Registration {
    id: number;
    first_name: string;
    middle_name: string;
    last_name: string;
    full_name: string;
    email: string;
    mobile: string;
    gender: string;
    date_of_birth: string | null;
    temporary_address: string;
    permanent_address: string;
    aadhar_no: string;
    pan_no: string;
    desired_department: string;
    desired_designation: string;
    previous_employer: string;
    previous_designation: string;
    total_experience_years: string | null;
    message: string;
    status: 'pending' | 'approved';
    company_name: string | null;
    approved_by_name: string | null;
    approved_at: string | null;
    created_at: string;
}
const ENDPOINT = '/employee/registration-requests/';
const experience = (r: Registration) => (Number(r.total_experience_years) ? `${Number(r.total_experience_years)} years` : 'Fresher');

const RegistrationRequests = () => {
    usePage('Registration requests');
    const table = useServerTable<Registration>({ endpoint: ENDPOINT, filters: { status: 'pending' } });
    const pending = table.filters.status === 'pending';
    const [selected, setSelected] = useState<Registration | null>(null);
    const [busy, setBusy] = useState<number | null>(null);

    const act = async (r: Registration, action: 'approve' | 'dismiss') => {
        const ok =
            action === 'approve'
                ? await confirmAction(`Accept ${r.full_name}?`, `They become an employee of your company and can sign in with ${r.email}. Other companies will no longer see this request.`, 'Accept')
                : await confirmDanger(`Dismiss ${r.full_name}?`, 'The request is hidden for your company. Other companies can still accept it.', 'Dismiss');
        if (!ok) return;
        setBusy(r.id);
        try {
            const res = await apiRequest<any>(`${ENDPOINT}${r.id}/${action}/`, { method: 'POST' });
            notifySuccess(action === 'approve' ? `${r.full_name} was added${res?.employee_id ? ` as ${res.employee_id}` : ''}. Set their department and designation in the employee register.` : 'Request dismissed');
            setSelected(null);
        } catch (e: any) {
            notifyError(e.message, e instanceof ApiError && e.status === 409 ? 'Another company accepted this request' : 'Nothing was changed');
        } finally {
            setBusy(null);
            table.reload();
        }
    };

    const columns: Column<Registration>[] = [
        { key: 'name', header: 'Applicant', render: (r) => <Identity name={r.full_name} secondary={r.email} /> },
        { key: 'mobile', header: 'Mobile', hideBelow: 'lg', render: (r) => r.mobile },
        { key: 'role', header: 'Wants to work as', render: (r) => <TwoLines main={r.desired_designation || 'Not given'} sub={r.desired_department} /> },
        { key: 'experience', header: 'Experience', hideBelow: 'lg', render: (r) => <TwoLines main={experience(r)} sub={r.previous_employer} /> },
        pending
            ? { key: 'date', header: 'Sent on', render: (r) => formatDate(r.created_at) }
            : { key: 'date', header: 'Accepted on', render: (r) => <TwoLines main={formatDate(r.approved_at)} sub={r.approved_by_name && `by ${r.approved_by_name}`} /> },
        {
            key: 'decision',
            header: pending ? 'Decision' : 'Details',
            align: 'right',
            render: (r) => (
                <div className="flex items-center justify-end gap-1">
                    <IconButton label={`View ${r.full_name}`} onClick={() => setSelected(r)}>
                        <IconEye />
                    </IconButton>
                    {pending && <Decide busy={busy === r.id} approve="Accept" reject="Dismiss" onApprove={() => act(r, 'approve')} onReject={() => act(r, 'dismiss')} />}
                </div>
            ),
        },
    ];

    return (
        <AdminPage description="People who registered from the mobile app. The first company to accept a request gets the employee.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="requests"
                title={pending ? 'Waiting for a decision' : 'Accepted by your company'}
                searchPlaceholder="Name, email or role"
                filters={
                    <Segmented
                        label="Show"
                        value={table.filters.status}
                        onChange={(v) => table.setFilter('status', v)}
                        options={[
                            { value: 'pending', label: 'Waiting' },
                            { value: 'approved', label: 'Accepted' },
                        ]}
                    />
                }
                emptyIcon={<IconUserPlus />}
                emptyTitle="No registration requests are waiting"
                emptyDescription="When someone registers in the mobile app, you can accept them here."
            />
            <MasterModal open={!!selected} onClose={() => setSelected(null)} dismissible size="lg" title={selected?.full_name || ''} description={selected ? `Sent on ${formatDate(selected.created_at)}` : undefined}>
                {selected && (
                    <>
                        <ModalBody>
                            <div className="space-y-7">
                                <section>
                                    <FormSectionTitle>Personal</FormSectionTitle>
                                    <DetailGrid
                                        items={[
                                            ['Email', selected.email],
                                            ['Mobile', selected.mobile],
                                            ['Gender', selected.gender && selected.gender[0].toUpperCase() + selected.gender.slice(1)],
                                            ['Date of birth', formatDate(selected.date_of_birth)],
                                            ['Aadhaar number', selected.aadhar_no],
                                            ['PAN', selected.pan_no],
                                            ['Current address', selected.temporary_address],
                                            ['Permanent address', selected.permanent_address],
                                        ]}
                                    />
                                </section>
                                <section>
                                    <FormSectionTitle>Work</FormSectionTitle>
                                    <DetailGrid
                                        items={[
                                            ['Department', selected.desired_department],
                                            ['Designation', selected.desired_designation],
                                            ['Experience', experience(selected)],
                                            ['Previous employer', selected.previous_employer],
                                            ['Previous designation', selected.previous_designation],
                                        ]}
                                    />
                                </section>
                                {selected.message && (
                                    <section>
                                        <FormSectionTitle>Message</FormSectionTitle>
                                        <p className="whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">{selected.message}</p>
                                    </section>
                                )}
                            </div>
                        </ModalBody>
                        {selected.status === 'pending' && (
                            <ModalFooter>
                                <Button variant="outline-danger" disabled={busy === selected.id} onClick={() => act(selected, 'dismiss')}>
                                    Dismiss
                                </Button>
                                <Button loading={busy === selected.id} onClick={() => act(selected, 'approve')}>
                                    Accept
                                </Button>
                            </ModalFooter>
                        )}
                    </>
                )}
            </MasterModal>
        </AdminPage>
    );
};

export default RegistrationRequests;
