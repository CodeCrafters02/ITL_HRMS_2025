import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DobPasswordHint } from '../../components/Common/PayslipPasswordHint';
import { AdminPage, API_BASE_URL, apiRequest, Button, EmptyState, fetchOptions, FilePicker, FormField, FormGrid, masterButton, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';

type Option = [value: string, label: string];
type Designation = { id: number; designation_name: string; department?: number | null; level?: number | null; basic_pay?: string | number };
type Manager = { id: number; first_name?: string; last_name?: string; level?: number | null };

const FIELDS = [
    'first_name', 'middle_name', 'last_name', 'gender', 'email', 'mobile', 'date_of_birth', 'temporary_address', 'permanent_address',
    'department', 'designation', 'level', 'reporting_manager', 'date_of_joining', 'aadhar_no', 'pan_no', 'guardian_name', 'guardian_mobile', 'category',
    'payment_method', 'account_no', 'ifsc_code', 'bank_name', 'previous_employer', 'previous_designation_name', 'previous_salary',
    'basic_salary', 'ctc', 'gross_salary', 'epf_status', 'uan', 'esic_status', 'esic_no', 'source_of_employment', 'who_referred',
] as const;
type Key = (typeof FIELDS)[number];
type Form = Record<Key, string> & { password: string };
type FileKey = 'photo' | 'aadhar_card' | 'pan_card';

const toForm = (e: any = {}) => ({ ...Object.fromEntries(FIELDS.map((k) => [k, e[k] === null || e[k] === undefined ? '' : String(e[k])])), password: '' }) as Form;
const YES_NO: Option[] = [
    ['yes', 'Yes'],
    ['no', 'No'],
];

/** Adds an employee, or edits the one in the address bar. */
const EmployeeForm = () => {
    const { id } = useParams();
    const editing = !!id;
    usePage(editing ? 'Edit employee' : 'Add employee');
    const navigate = useNavigate();
    const [employee, setEmployee] = useState<any>(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState<Form>(toForm());
    const [files, setFiles] = useState<Partial<Record<FileKey, File | null>>>({});
    const [departments, setDepartments] = useState<any[]>([]);
    const [designations, setDesignations] = useState<Designation[]>([]);
    const [levels, setLevels] = useState<any[]>([]);
    const [managers, setManagers] = useState<Manager[]>([]);

    useEffect(() => {
        fetchOptions('/app/departments/').then(setDepartments);
        fetchOptions<Designation>('/app/designations/').then(setDesignations);
        fetchOptions('/app/levels/').then(setLevels);
        fetchOptions<Manager>('/app/employee/', { include_admins: 'true' }).then(setManagers);
    }, []);
    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        apiRequest(`/app/employee/${id}/`, { signal: controller.signal })
            .then((e) => {
                setEmployee(e);
                setForm(toForm(e));
            })
            .catch((e) => e.name !== 'AbortError' && setError(e.message));
        return () => controller.abort();
    }, [id]);

    const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
    const inDepartment = useMemo(() => designations.filter((d) => !form.department || !d.department || String(d.department) === form.department || String(d.id) === form.designation), [designations, form.department, form.designation]);
    const pickDepartment = (department: string) => {
        const current = designations.find((d) => String(d.id) === form.designation);
        set({ department, ...(department && current?.department && String(current.department) !== department ? { designation: '' } : {}) });
    };
    const pickDesignation = (designation: string) => {
        const d = designations.find((x) => String(x.id) === designation);
        set({ designation, ...(d?.department ? { department: String(d.department) } : {}), ...(d?.level ? { level: String(d.level) } : {}), ...(Number(d?.basic_pay) ? { basic_salary: String(d!.basic_pay) } : {}) });
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        const body = new FormData();
        const before = toForm(employee || {});
        // An emptied field is sent too, so it is cleared; a new employee only sends what was filled in
        FIELDS.forEach((k) => (editing ? form[k] !== before[k] : form[k].trim()) && body.append(k, form[k].trim()));
        if (form.password) body.append('password', form.password);
        if (form.reporting_manager !== before.reporting_manager) {
            const level = managers.find((m) => String(m.id) === form.reporting_manager)?.level;
            if (level || editing) body.append('reporting_level', level ? String(level) : '');
        }
        Object.entries(files).forEach(([k, f]) => f && body.append(k, f));
        try {
            const saved = await apiRequest(`/app/employee/${editing ? `${id}/` : ''}`, { method: editing ? 'PATCH' : 'POST', body });
            notifySuccess(editing ? 'Changes saved' : 'Employee added');
            navigate(saved?.id || id ? `/admin/employee-register/${saved?.id || id}` : '/admin/employee-register');
        } catch (err: any) {
            notifyError(err.message, editing ? 'Your changes were not saved' : 'The employee was not added');
        } finally {
            setSaving(false);
        }
    };

    const text = (key: Key, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: ReactNode; wide?: boolean } = {}) => {
        const { hint, wide, ...input } = props;
        return (
            <FormField label={label} htmlFor={key} required={input.required} wide={wide}>
                <input id={key} className="form-input" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...input} />
                {hint}
            </FormField>
        );
    };
    const money = (key: Key, label: string) => text(key, label, { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' });
    const choice = (key: Key, label: string, options: Option[], onChange: (v: string) => void = (v) => set({ [key]: v }), empty = 'Not set') => (
        <FormField label={label} htmlFor={key}>
            <select id={key} className="form-select" value={form[key]} onChange={(e) => onChange(e.target.value)}>
                <option value="">{empty}</option>
                {/* Older records can hold a value that is no longer offered */}
                {form[key] && !options.some(([v]) => v === form[key]) && <option value={form[key]}>{Number(form[key]) ? 'Current choice' : form[key]}</option>}
                {options.map(([v, l]) => (
                    <option key={v} value={v}>
                        {l}
                    </option>
                ))}
            </select>
        </FormField>
    );
    const upload = (key: FileKey, label: string, accept: string) => (
        <FormField label={label} htmlFor={key}>
            <FilePicker id={key} accept={accept} file={files[key] || null} onPick={(f) => setFiles((all) => ({ ...all, [key]: f }))} hint={employee?.[key] ? 'Choose a file to replace the current one' : 'No file uploaded yet'} />
            {employee?.[key] && (
                <a className="mt-2 inline-block text-sm font-semibold text-brand hover:underline" href={new URL(employee[key], API_BASE_URL).href} target="_blank" rel="noreferrer">
                    Open current file
                </a>
            )}
        </FormField>
    );
    const back = editing ? `/admin/employee-register/${id}` : '/admin/employee-register';

    if (editing && !employee)
        return (
            <AdminPage>
                <SectionCard flush>
                    {error ? (
                        <EmptyState
                            title="This employee could not be loaded"
                            description={error}
                            action={
                                <Link to="/admin/employee-register" className={masterButton()}>
                                    Back to employees
                                </Link>
                            }
                        />
                    ) : (
                        <p className="py-20 text-center text-sm text-slate-500">Loading the employee…</p>
                    )}
                </SectionCard>
            </AdminPage>
        );

    return (
        <AdminPage description={editing ? `${[employee.first_name, employee.last_name].filter(Boolean).join(' ')}, ${employee.employee_id}` : 'Only the name, email and password are needed now. The rest can be added later.'}>
            <form onSubmit={save} className="master-form space-y-5">
                <SectionCard title="Personal">
                    <FormGrid>
                        {text('first_name', 'First name', { required: true, maxLength: 100, autoFocus: !editing })}
                        {text('middle_name', 'Middle name', { maxLength: 100 })}
                        {text('last_name', 'Last name', { maxLength: 100 })}
                        {choice('gender', 'Gender', [
                            ['male', 'Male'],
                            ['female', 'Female'],
                            ['other', 'Other'],
                        ])}
                        {text('email', 'Email', { type: 'email', required: true, maxLength: 50, autoComplete: 'off' })}
                        {!editing && (
                            <FormField label="Password" htmlFor="password" required hint="The employee signs in with this password.">
                                <input id="password" type="password" className="form-input" required autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} />
                            </FormField>
                        )}
                        {text('mobile', 'Mobile', { type: 'tel', maxLength: 11 })}
                        {text('date_of_birth', 'Date of birth', { type: 'date', hint: <DobPasswordHint dob={form.date_of_birth} /> })}
                        {text('temporary_address', 'Current address', { maxLength: 255, wide: true })}
                        {text('permanent_address', 'Permanent address', { maxLength: 255, wide: true })}
                        {text('guardian_name', 'Guardian name', { maxLength: 100 })}
                        {text('guardian_mobile', 'Guardian mobile', { type: 'tel', maxLength: 100 })}
                    </FormGrid>
                </SectionCard>
                <SectionCard title="Work">
                    <FormGrid>
                        {choice('department', 'Department', departments.map((d) => [String(d.id), d.department_name]), pickDepartment)}
                        {choice('designation', 'Designation', inDepartment.map((d) => [String(d.id), d.designation_name]), pickDesignation)}
                        {choice('level', 'Level', levels.map((l) => [String(l.id), l.level_name]))}
                        {choice('reporting_manager', 'Reporting manager', managers.filter((m) => String(m.id) !== id).map((m) => [String(m.id), [m.first_name, m.last_name].filter(Boolean).join(' ')]), undefined, 'Nobody')}
                        {text('date_of_joining', 'Joining date', { type: 'date' })}
                        {text('category', 'Category', { maxLength: 100 })}
                        {choice('source_of_employment', 'How they found us', [
                            ['internalreference', 'Internal reference'],
                            ['linkedin', 'LinkedIn'],
                            ['walkin', 'Walk in'],
                            ['socialmedia', 'Social media'],
                        ])}
                        {text('who_referred', 'Referred by', { maxLength: 100 })}
                        {text('previous_employer', 'Previous employer', { maxLength: 100 })}
                        {text('previous_designation_name', 'Previous designation', { maxLength: 100 })}
                        {money('previous_salary', 'Previous salary')}
                    </FormGrid>
                </SectionCard>
                <SectionCard title="Salary and bank">
                    <FormGrid>
                        {money('basic_salary', 'Basic salary')}
                        {money('gross_salary', 'Gross salary')}
                        {money('ctc', 'CTC')}
                        {choice('payment_method', 'Payment method', [
                            ['bank', 'Bank'],
                            ['cash', 'Cash'],
                        ])}
                        {text('bank_name', 'Bank', { maxLength: 100 })}
                        {text('account_no', 'Account number', { maxLength: 20 })}
                        {text('ifsc_code', 'IFSC', { maxLength: 20 })}
                        {choice('epf_status', 'Has EPF', YES_NO)}
                        {text('uan', 'UAN', { maxLength: 50 })}
                        {choice('esic_status', 'Has ESIC', YES_NO)}
                        {text('esic_no', 'ESIC number', { maxLength: 50 })}
                    </FormGrid>
                </SectionCard>
                <SectionCard title="Photo and documents">
                    <FormGrid>
                        {upload('photo', 'Photo', 'image/*')}
                        <span className="hidden sm:block" />
                        {text('aadhar_no', 'Aadhaar number', { maxLength: 100 })}
                        {text('pan_no', 'PAN', { maxLength: 100 })}
                        {upload('aadhar_card', 'Aadhaar card', 'image/*,.pdf')}
                        {upload('pan_card', 'PAN card', 'image/*,.pdf')}
                    </FormGrid>
                </SectionCard>
                <div className="sticky bottom-3 z-10 flex justify-end gap-2.5 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
                    <Link to={back} className={masterButton('secondary')}>
                        Cancel
                    </Link>
                    <Button type="submit" loading={saving}>
                        {editing ? 'Save changes' : 'Add employee'}
                    </Button>
                </div>
            </form>
        </AdminPage>
    );
};

export default EmployeeForm;
