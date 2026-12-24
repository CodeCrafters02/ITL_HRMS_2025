import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AdminPage, API_BASE_URL, apiRequest, Avatar, DetailGrid, EmptyState, formatDate, masterButton, SectionCard, StatusBadge, usePage } from '../../components/Master';

const url = (path?: string | null) => (path ? new URL(path, API_BASE_URL).href : null);
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const money = (v?: string | number | null) => (v === null || v === undefined || v === '' ? '' : Number.isFinite(Number(v)) ? `₹${Number(v).toLocaleString('en-IN')}` : String(v));
const file = (path?: string | null) =>
    path ? (
        <a className="text-brand hover:underline" href={url(path)!} target="_blank" rel="noreferrer">
            Open file
        </a>
    ) : (
        'Not uploaded'
    );

const AdminEmployeeProfile = () => {
    usePage('Employee profile');
    const { id } = useParams();
    const [e, setEmployee] = useState<any>(null);
    const [docs, setDocs] = useState<{ id: number; doc_type: string; url: string }[]>([]);
    const [error, setError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        setEmployee(null);
        setError('');
        apiRequest(`/app/employee/${id}/`, { signal: controller.signal })
            .then(setEmployee)
            .catch((err) => err.name !== 'AbortError' && setError(err.message));
        // Files uploaded for this person in the Payroll system
        setDocs([]);
        apiRequest(`/payroll-bridge/employees/${id}/payroll-documents/`, { signal: controller.signal })
            .then((d) => Array.isArray(d) && setDocs(d))
            .catch(() => undefined);
        return () => controller.abort();
    }, [id]);

    const back = (
        <Link to="/admin/employee-register" className={masterButton('secondary')}>
            Back to employees
        </Link>
    );
    if (!e)
        return (
            <AdminPage actions={back}>
                <SectionCard flush>{error ? <EmptyState title="This employee could not be loaded" description={error} /> : <p className="py-20 text-center text-sm text-slate-500">Loading the profile…</p>}</SectionCard>
            </AdminPage>
        );

    const name = e.full_name || [e.first_name, e.middle_name, e.last_name].filter(Boolean).join(' ') || e.employee_id;
    return (
        <AdminPage
            actions={
                <>
                    {back}
                    <Link to={`/admin/employee-register/${e.id}/edit`} className={masterButton('primary')}>
                        Edit employee
                    </Link>
                </>
            }
        >
            <SectionCard>
                <div className="flex flex-wrap items-center gap-5">
                    <span className="[&>*]:h-20 [&>*]:w-20 [&>*]:text-2xl">
                        <Avatar name={name} src={url(e.photo)} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 className="break-words text-2xl font-extrabold tracking-tight text-slate-900">{name}</h2>
                        <p className="mt-0.5 text-slate-600">{[e.designation_name, e.department_name].filter(Boolean).join(', ') || 'No designation yet'}</p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                            <StatusBadge active={!!e.is_active} />
                            <span>{e.employee_id}</span>
                            {e.date_of_joining && <span>Joined {formatDate(e.date_of_joining)}</span>}
                        </div>
                    </div>
                </div>
            </SectionCard>
            <div className="grid items-start gap-5 lg:grid-cols-2">
                <SectionCard title="Personal">
                    <DetailGrid
                        items={[
                            ['Email', e.email],
                            ['Mobile', e.mobile],
                            ['Gender', cap(e.gender)],
                            ['Date of birth', formatDate(e.date_of_birth)],
                            ['Guardian', e.guardian_name],
                            ['Guardian mobile', e.guardian_mobile],
                            ['Current address', e.temporary_address],
                            ['Permanent address', e.permanent_address],
                        ]}
                    />
                </SectionCard>
                <SectionCard title="Work">
                    <DetailGrid
                        items={[
                            ['Company', e.company_name],
                            ['Reporting manager', e.reporting_manager_name],
                            ['Reporting level', e.reporting_level_name],
                            ['Category', e.category],
                            ['How they found us', e.source_choices?.find((c: any) => c.value === e.source_of_employment)?.label],
                            ['Referred by', e.who_referred],
                            ['Previous employer', e.previous_employer],
                            ['Previous designation', e.previous_designation_name],
                            ['Previous salary', money(e.previous_salary)],
                        ]}
                    />
                </SectionCard>
                <SectionCard title="Identity documents">
                    <DetailGrid
                        items={[
                            ['Aadhaar number', e.aadhar_no],
                            ['Aadhaar card', file(e.aadhar_card)],
                            ['PAN', e.pan_no],
                            ['PAN card', file(e.pan_card)],
                            ...docs.map((d): [string, JSX.Element | string] => [`${d.doc_type}, from Payroll`, file(d.url)]),
                        ]}
                    />
                </SectionCard>
                <SectionCard title="Salary and bank">
                    <DetailGrid
                        items={[
                            ['CTC', money(e.ctc)],
                            ['Basic salary', money(e.basic_salary)],
                            ['Gross salary', money(e.gross_salary)],
                            ['Payment method', cap(e.payment_method)],
                            ['Bank', e.bank_name],
                            ['Account number', e.account_no],
                            ['IFSC', e.ifsc_code],
                            ['Has EPF', cap(e.epf_status)],
                            ['UAN', e.uan],
                            ['Has ESIC', cap(e.esic_status)],
                            ['ESIC number', e.esic_no],
                        ]}
                    />
                </SectionCard>
            </div>
        </AdminPage>
    );
};

export default AdminEmployeeProfile;
