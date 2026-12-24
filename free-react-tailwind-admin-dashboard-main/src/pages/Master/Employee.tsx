import { ChangeEvent, FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import IconCreditCard from '../../components/Icon/IconCreditCard';
import IconLock from '../../components/Icon/IconLock';
import IconHome from '../../components/Icon/IconHome';
import IconBox from '../../components/Icon/IconBox';
import IconUser from '../../components/Icon/IconUser';
import IconServer from '../../components/Icon/IconServer';
import IconMinusCircle from '../../components/Icon/IconMinusCircle';
import IconCircleCheck from '../../components/Icon/IconCircleCheck';
import { setPageTitle } from '../../store/themeConfigSlice';
import IconPlus from '../../components/Icon/IconPlus';
import IconPencil from '../../components/Icon/IconPencil';
import IconTrashLines from '../../components/Icon/IconTrashLines';
import IconEye from '../../components/Icon/IconEye';
import IconUsers from '../../components/Icon/IconUsers';
import {
    apiRequest,
    Avatar,
    Badge,
    Column,
    confirmDanger,
    FilterSelect,
    FilePicker,
    formatDate,
    IconButton,
    MasterModal,
    MasterPage,
    ModalBody,
    ModalFooter,
    notifyError,
    notifySuccess,
    ServerTable,
    ToggleRow,
    StatusBadge,
    useServerTable,
} from '../../components/Master';
import Button from '../../components/Master/Button';
import { openPrivateFile } from '../../utils/secureFiles';

const ENDPOINT = '/app/employee/';

type Lookup = { id: number; [key: string]: any };

interface Lookups {
    departments: Lookup[];
    designations: Lookup[];
    levels: Lookup[];
    shifts: Lookup[];
    managers: Lookup[];
}

const NO_LOOKUPS: Lookups = { departments: [], designations: [], levels: [], shifts: [], managers: [] };

const EMPTY_FORM: Record<string, any> = {
    first_name: '',
    middle_name: '',
    last_name: '',
    email: '',
    mobile: '',
    gender: 'male',
    date_of_birth: '',
    temporary_address: '',
    permanent_address: '',
    aadhar_no: '',
    aadhar_card: null,
    pan_no: '',
    pan_card: null,
    photo: null,
    guardian_name: '',
    guardian_mobile: '',
    category: '',
    company: '',
    department: '',
    designation: '',
    level: '',
    reporting_manager: '',
    reporting_level: '',
    shift_assigned_id: '',
    payment_method: '',
    account_no: '',
    ifsc_code: '',
    bank_name: '',
    source_of_employment: '',
    who_referred: '',
    date_of_joining: '',
    previous_employer: '',
    date_of_releaving: '',
    previous_designation_name: '',
    previous_salary: '',
    ctc: '',
    gross_salary: '',
    epf_status: '',
    uan: '',
    esic_status: '',
    esic_no: '',
    is_active: true,
};

const FILE_FIELDS = ['photo', 'aadhar_card', 'pan_card'];

/** Form values of an existing employee */
const toForm = (employee: any) => {
    const next: Record<string, any> = {};
    Object.keys(EMPTY_FORM).forEach((key) => {
        if (FILE_FIELDS.includes(key)) next[key] = null;
        else if (key === 'shift_assigned_id') next[key] = employee.shift_assigned?.id ?? '';
        else next[key] = employee[key] ?? '';
    });
    return next;
};

const SECTIONS = [
    { id: 'basic', label: 'Basic', text: 'Name, contact, company', icon: <IconUser /> },
    { id: 'job', label: 'Job', text: 'Role, manager, shift', icon: <IconBox /> },
    { id: 'personal', label: 'Personal', text: 'Family and address', icon: <IconHome /> },
    { id: 'compliance', label: 'Compliance', text: 'Aadhaar, PAN, EPF, ESIC', icon: <IconLock /> },
    { id: 'finance', label: 'Finance', text: 'Bank and salary', icon: <IconCreditCard /> },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

const listOf = (d: any) => (Array.isArray(d) ? d : d?.results || []);
const fullName = (e: any) => [e.first_name, e.middle_name, e.last_name].filter(Boolean).join(' ') || e.email || '—';
const shiftLabel = (s: any) => (s ? `${s.shift_type || 'Shift'} · ${String(s.checkin || '').slice(0, 5)}–${String(s.checkout || '').slice(0, 5)}` : '—');

const FIELD_LABEL = 'mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-300';

/** The label wraps its control, so tapping the text focuses the field. `group` is for content that has its own label. */
const Field = ({ label, children, wide, group, required }: { label: string; children: ReactNode; wide?: boolean; group?: boolean; required?: boolean }) => {
    const Tag = group ? 'div' : 'label';
    return (
        <Tag className={`mb-0 block min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
            <span className={FIELD_LABEL}>
                {label}
                {required && <span className="ml-0.5 text-rose-500">*</span>}
            </span>
            {children}
        </Tag>
    );
};

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;

const Info = ({ label, value }: { label: string; value: ReactNode }) => (
    <div className="min-w-0">
        <dt className="text-[13px] text-slate-500 dark:text-slate-400">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-medium text-slate-800 dark:text-slate-200">{value || <span className="text-slate-400">—</span>}</dd>
    </div>
);

const MasterEmployee = () => {
    const dispatch = useDispatch();
    const table = useServerTable<any>({ endpoint: ENDPOINT, filters: { company: '', is_active: '' }, ordering: 'employee_id' });
    const { reload } = table;

    const [companies, setCompanies] = useState<Lookup[]>([]);
    const [lookups, setLookups] = useState<Lookups>(NO_LOOKUPS);
    const [pending, setPending] = useState<(keyof Lookups)[]>([]);
    const [counts, setCounts] = useState<{ total: number; active: number; inactive: number } | null>(null);

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<any | null>(null);
    const [form, setForm] = useState<Record<string, any>>(EMPTY_FORM);
    const [section, setSection] = useState<SectionId>('basic');
    const tabsRef = useRef<HTMLDivElement>(null);
    const [saving, setSaving] = useState(false);

    // On narrow phones the tabs scroll sideways: keep the open one in view
    useEffect(() => {
        const tabs = tabsRef.current;
        const tab = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (tabs && tab) tabs.scrollLeft = tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
    }, [section]);

    const [viewing, setViewing] = useState<any | null>(null);

    const loadCounts = useCallback(() => {
        const count = (params: Record<string, string>) => apiRequest<any>(ENDPOINT, { params: { ...params, page_size: 1 } }).then((d) => (Array.isArray(d) ? d.length : (d?.count ?? 0)));
        Promise.all([count({}), count({ is_active: 'true' }), count({ is_active: 'false' })])
            .then(([total, active, inactive]) => setCounts({ total, active, inactive }))
            .catch(() => setCounts(null));
    }, []);

    useEffect(() => {
        dispatch(setPageTitle('Employee Management'));
        loadCounts();
        apiRequest<any>('/app/company-with-admin/', { params: { page_size: 1000, ordering: 'name' } })
            .then((d) => setCompanies(listOf(d)))
            .catch(() => setCompanies([]));
    }, [dispatch, loadCounts]);

    // Departments, designations, levels, shifts and managers all belong to one company: reload them when it changes
    useEffect(() => {
        if (!formOpen || !form.company) {
            setLookups(NO_LOOKUPS);
            return;
        }
        // The API caps a page at 100 rows: keep reading pages until there is no "next"
        const get = async (path: string) => {
            const rows: Lookup[] = [];
            try {
                for (let page = 1; page <= 50; page++) {
                    const d = await apiRequest<any>(path, { params: { company: form.company, page_size: 100, page } });
                    rows.push(...listOf(d));
                    if (Array.isArray(d) || !d?.next) break;
                }
            } catch {
                /* a missing list just leaves that dropdown empty */
            }
            return rows;
        };
        let alive = true;
        const sources: Record<keyof Lookups, string> = {
            departments: '/app/departments/',
            designations: '/app/designations/',
            levels: '/app/levels/',
            shifts: '/app/shift-policies/',
            managers: ENDPOINT,
        };
        setLookups(NO_LOOKUPS);
        setPending(Object.keys(sources) as (keyof Lookups)[]);
        // Each list fills in as soon as it arrives, so a slow one does not hold back the rest
        (Object.keys(sources) as (keyof Lookups)[]).forEach((key) =>
            get(sources[key]).then((rows) => {
                if (!alive) return;
                setLookups((current) => ({ ...current, [key]: rows }));
                setPending((current) => current.filter((k) => k !== key));
            }),
        );
        return () => {
            alive = false;
        };
    }, [formOpen, form.company]);

    const companyOptions = useMemo(() => companies.map((c) => ({ value: String(c.id), label: c.name })), [companies]);

    const designationChoices = useMemo(
        () => (form.department ? lookups.designations.filter((d) => String(d.department) === String(form.department)) : lookups.designations),
        [lookups.designations, form.department],
    );
    const managerChoices = useMemo(
        () => lookups.managers.filter((m) => m.id !== editing?.id && (!form.reporting_level || String(m.level) === String(form.reporting_level))),
        [lookups.managers, editing, form.reporting_level],
    );

    const set = (name: string, value: any) =>
        setForm((current) => {
            const next = { ...current, [name]: value };
            // Choices that depend on the company / department / level are cleared when those change
            if (name === 'company') Object.assign(next, { department: '', designation: '', level: '', reporting_manager: '', reporting_level: '', shift_assigned_id: '' });
            if (name === 'department' && current.designation && !lookups.designations.some((d) => String(d.id) === String(current.designation) && String(d.department) === String(value)))
                next.designation = '';
            if (name === 'reporting_level') next.reporting_manager = '';
            if (name === 'source_of_employment' && value !== 'internalreference') next.who_referred = '';
            return next;
        });

    const onInput = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const target = e.target as HTMLInputElement;
        set(target.name, target.value);
    };

    const openAdd = () => {
        setEditing(null);
        setForm({ ...EMPTY_FORM, company: table.filters.company || '' });
        setSection('basic');
        setFormOpen(true);
    };

    const openEdit = (employee: any) => {
        setEditing(employee);
        setForm(toForm(employee));
        setSection('basic');
        setViewing(null);
        setFormOpen(true);
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!form.first_name.trim()) return (setSection('basic'), notifyError('First name is required.', 'Check the form'));
        if (!form.email.trim()) return (setSection('basic'), notifyError('Email is required.', 'Check the form'));
        if (!form.company) return (setSection('basic'), notifyError('Choose the company this employee belongs to.', 'Check the form'));

        const data = new FormData();
        const original = editing ? toForm(editing) : {};
        Object.entries(form).forEach(([key, value]) => {
            if (FILE_FIELDS.includes(key)) {
                if (value instanceof File) data.append(key, value);
                return;
            }
            if (typeof value === 'boolean') return data.append(key, String(value));
            const text = value === null || value === undefined ? '' : String(value);
            // New records omit empty values; an edit sends only what changed, and "" clears the field
            if (editing ? key !== 'company' && text === String(original[key] ?? '') : text === '') return;
            data.append(key, text);
        });

        setSaving(true);
        try {
            await apiRequest(editing ? `${ENDPOINT}${editing.id}/` : ENDPOINT, { method: editing ? 'PATCH' : 'POST', body: data });
            notifySuccess(editing ? 'Employee updated.' : 'Employee added.');
            setFormOpen(false);
            reload();
            loadCounts();
        } catch (err: any) {
            notifyError(err?.message, editing ? 'Could not update the employee' : 'Could not add the employee');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (employee: any) => {
        if (!(await confirmDanger(`Delete ${fullName(employee)}?`, 'The employee record is removed permanently. To keep their history, mark them inactive instead.'))) return;
        try {
            await apiRequest(`${ENDPOINT}${employee.id}/`, { method: 'DELETE' });
            notifySuccess('Employee deleted.');
            setViewing(null);
            reload();
            loadCounts();
        } catch (err: any) {
            notifyError(err?.message, 'Could not delete the employee');
        }
    };

    const columns: Column<any>[] = [
        {
            key: 'employee',
            header: 'Employee',
            sortKey: 'first_name',
            render: (e) => (
                <button
                    type="button"
                    onClick={() => setViewing(e)}
                    className="flex min-w-0 max-w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/25"
                >
                    <Avatar name={fullName(e)} src={e.photo} />
                    <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900 hover:text-brand dark:text-white">{fullName(e)}</span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-semibold text-brand">{e.employee_id || '—'}</span>
                            <span className="hidden sm:inline"> · {e.email}</span>
                        </span>
                    </span>
                </button>
            ),
        },
        { key: 'company', header: 'Company', sortKey: 'company__name', hideBelow: 'xl', render: (e) => e.company_name || <span className="text-slate-400">—</span> },
        { key: 'department', header: 'Department', sortKey: 'department__department_name', hideBelow: '2xl', render: (e) => e.department_name || <span className="text-slate-400">—</span> },
        {
            key: 'designation',
            header: 'Designation',
            sortKey: 'designation__designation_name',
            hideBelow: 'md',
            render: (e) => (
                <>
                    {e.designation_name ? <Badge tone="primary">{e.designation_name}</Badge> : <span className="text-slate-400">—</span>}
                    {/* Stands in for the Department column while that is hidden */}
                    {e.department_name && <span className="mt-1 hidden pl-2.5 text-xs text-slate-500 md:block 2xl:hidden">{e.department_name}</span>}
                </>
            ),
        },
        { key: 'status', header: 'Status', sortKey: 'is_active', hideBelow: 'xl', render: (e) => <StatusBadge active={!!e.is_active} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <div className="flex items-center justify-end gap-1">
                    <IconButton label={`View ${fullName(e)}`} onClick={() => setViewing(e)}>
                        <IconEye className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={`Edit ${fullName(e)}`} onClick={() => openEdit(e)}>
                        <IconPencil className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={`Delete ${fullName(e)}`} tone="danger" onClick={() => handleDelete(e)}>
                        <IconTrashLines className="h-4 w-4" />
                    </IconButton>
                </div>
            ),
        },
    ];

    const fileNote = (key: 'photo' | 'aadhar_card' | 'pan_card') =>
        editing?.[key] && !(form[key] instanceof File) ? (
            <button type="button" onClick={() => openPrivateFile(editing[key])} className="mb-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
                <IconEye className="h-3.5 w-3.5" /> View current file
            </button>
        ) : null;

    const companyName = companies.find((c) => String(c.id) === String(form.company))?.name;
    const noCompany = !form.company;
    const hint = noCompany ? 'Choose a company on the Basic tab first' : undefined;

    return (
        <MasterPage
            description="The employee register across every company: profiles, job details, reporting lines and documents."
            actions={
                <Button type="button" onClick={openAdd}>
                    <IconPlus className="h-4 w-4" />
                    Add employee
                </Button>
            }
            stats={[
                { label: 'All employees', value: counts?.total, sub: 'every company', icon: <IconUsers />, onClick: () => table.setFilter('is_active', ''), active: !table.filters.is_active },
                {
                    label: 'Active',
                    value: counts?.active,
                    sub: counts?.total ? `${Math.round(((counts.active || 0) / counts.total) * 100)}% of the register` : 'currently employed',
                    icon: <IconCircleCheck />,
                    tone: 'success',
                    onClick: () => table.setFilter('is_active', 'true'),
                    active: table.filters.is_active === 'true',
                },
                {
                    label: 'Inactive',
                    value: counts?.inactive,
                    sub: 'no longer active',
                    icon: <IconMinusCircle />,
                    tone: 'danger',
                    onClick: () => table.setFilter('is_active', 'false'),
                    active: table.filters.is_active === 'false',
                },
                { label: 'Companies', value: companies.length || (counts ? 0 : undefined), sub: 'on the platform', icon: <IconServer />, tone: 'violet' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(e) => e.id}
                noun="employees"
                title="Employee register"
                searchPlaceholder="Search name, ID, email or role"
                filters={
                    <>
                        <FilterSelect label="Company" value={table.filters.company} onChange={(v) => table.setFilter('company', v)} options={companyOptions} allLabel="All companies" />
                        <FilterSelect
                            label="Status"
                            value={table.filters.is_active}
                            onChange={(v) => table.setFilter('is_active', v)}
                            options={[
                                { value: 'true', label: 'Active' },
                                { value: 'false', label: 'Inactive' },
                            ]}
                            allLabel="Any status"
                        />
                    </>
                }
                emptyIcon={<IconUsers className="h-6 w-6" />}
                emptyTitle={table.hasActiveFilters ? 'No employees match these filters' : 'No employees yet'}
                emptyDescription={table.hasActiveFilters ? 'Try a different search term or clear the filters.' : 'Add the first employee to start the register.'}
            />

            {/* Add / edit */}
            <MasterModal
                open={formOpen}
                icon={<IconUser />}
                onClose={() => setFormOpen(false)}
                size="xl"
                title={editing ? `Edit ${fullName(editing)}` : 'Add employee'}
                description={editing ? `${editing.employee_id || ''}${companyName ? ` · ${companyName}` : ''}` : 'Fields marked * are required. Everything else can be filled in later.'}
            >
                <form onSubmit={handleSubmit} noValidate>
                    <div className="md:flex">
                        {/* Tabs across the top on phones, a side rail from md */}
                        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white dark:border-white/5 dark:bg-[#0e1726] md:static md:w-60 md:shrink-0 md:border-b-0 md:border-r">
                            <div ref={tabsRef} role="tablist" aria-label="Employee sections" className="flex justify-between gap-0.5 overflow-x-auto px-3 py-2 md:sticky md:top-0 md:flex-col md:gap-1.5 md:p-4">
                                {SECTIONS.map((s) => (
                                    <button
                                        key={s.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={section === s.id}
                                        onClick={() => setSection(s.id)}
                                        className={`flex min-h-[44px] shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-2.5 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 md:px-3 md:py-2.5 [&>svg]:hidden [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0 md:[&>svg]:block ${section === s.id ? 'bg-brand/10 text-brand' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5'}`}
                                    >
                                        {s.icon}
                                        <span>
                                            <span className="block text-[13px] font-bold md:text-sm">{s.label}</span>
                                            <span className="hidden text-xs font-normal text-slate-500 dark:text-slate-400 md:block">{s.text}</span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="min-w-0 flex-1 md:min-h-[430px]">
                            <ModalBody>
                                <div hidden={section !== 'basic'}>
                                    <Grid>
                                        <Field label="First name" required>
                                            <input name="first_name" className="form-input" required value={form.first_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Middle name">
                                            <input name="middle_name" className="form-input" value={form.middle_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Last name">
                                            <input name="last_name" className="form-input" value={form.last_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Work email" required>
                                            <input name="email" type="email" className="form-input" required value={form.email} onChange={onInput} />
                                        </Field>
                                        <Field label="Mobile">
                                            <input name="mobile" type="tel" className="form-input" value={form.mobile} onChange={onInput} />
                                        </Field>
                                        <Field label="Company" required>
                                            <select name="company" className="form-select" required value={form.company} onChange={onInput}>
                                                <option value="">Select a company</option>
                                                {companies.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Gender">
                                            <select name="gender" className="form-select" value={form.gender} onChange={onInput}>
                                                <option value="">Not set</option>
                                                <option value="male">Male</option>
                                                <option value="female">Female</option>
                                                <option value="other">Other</option>
                                            </select>
                                        </Field>
                                        <Field label="Date of birth">
                                            <input name="date_of_birth" type="date" className="form-input" value={form.date_of_birth} onChange={onInput} />
                                        </Field>
                                        <Field label="Profile photo" group wide>
                                            {fileNote('photo')}
                                            <FilePicker id="employee_photo" accept="image/*" file={form.photo} onPick={(file) => set('photo', file)} hint="PNG or JPG" currentImage={editing?.photo} />
                                        </Field>
                                        <div className="sm:col-span-2">
                                            <ToggleRow
                                                title="Currently employed"
                                                text="Turn this off for people who have left. Their record stays in the register."
                                                checked={!!form.is_active}
                                                onChange={(checked) => set('is_active', checked)}
                                            />
                                        </div>
                                    </Grid>
                                </div>

                                <div hidden={section !== 'job'}>
                                    {noCompany && (
                                        <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                                            Choose the company on the Basic tab first — the lists below only show that company's departments, levels, shifts and people.
                                        </p>
                                    )}
                                    <Grid>
                                        <Field label="Department">
                                            <select
                                                name="department"
                                                className="form-select"
                                                disabled={noCompany || pending.includes('departments')}
                                                title={hint}
                                                value={form.department}
                                                onChange={onInput}
                                            >
                                                <option value="">{pending.includes('departments') ? 'Loading…' : 'Select a department'}</option>
                                                {lookups.departments.map((d) => (
                                                    <option key={d.id} value={d.id}>
                                                        {d.department_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Designation">
                                            <select
                                                name="designation"
                                                className="form-select"
                                                disabled={noCompany || pending.includes('designations')}
                                                title={hint}
                                                value={form.designation}
                                                onChange={onInput}
                                            >
                                                <option value="">{pending.includes('designations') ? 'Loading…' : 'Select a designation'}</option>
                                                {designationChoices.map((d) => (
                                                    <option key={d.id} value={d.id}>
                                                        {d.designation_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Level">
                                            <select name="level" className="form-select" disabled={noCompany || pending.includes('levels')} title={hint} value={form.level} onChange={onInput}>
                                                <option value="">{pending.includes('levels') ? 'Loading…' : 'Select a level'}</option>
                                                {lookups.levels.map((l) => (
                                                    <option key={l.id} value={l.id}>
                                                        {l.level_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Reporting level">
                                            <select
                                                name="reporting_level"
                                                className="form-select"
                                                disabled={noCompany || pending.includes('levels')}
                                                title={hint}
                                                value={form.reporting_level}
                                                onChange={onInput}
                                            >
                                                <option value="">{pending.includes('levels') ? 'Loading…' : 'Any level'}</option>
                                                {lookups.levels.map((l) => (
                                                    <option key={l.id} value={l.id}>
                                                        {l.level_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Reporting manager">
                                            <select
                                                name="reporting_manager"
                                                className="form-select"
                                                disabled={noCompany || pending.includes('managers')}
                                                title={hint}
                                                value={form.reporting_manager}
                                                onChange={onInput}
                                            >
                                                <option value="">{pending.includes('managers') ? 'Loading…' : 'No manager'}</option>
                                                {managerChoices.map((m) => (
                                                    <option key={m.id} value={m.id}>
                                                        {fullName(m)}
                                                        {m.employee_id ? ` (${m.employee_id})` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Shift">
                                            <select
                                                name="shift_assigned_id"
                                                className="form-select"
                                                disabled={noCompany || pending.includes('shifts')}
                                                title={hint}
                                                value={form.shift_assigned_id}
                                                onChange={onInput}
                                            >
                                                <option value="">{pending.includes('shifts') ? 'Loading…' : 'No shift'}</option>
                                                {lookups.shifts.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {shiftLabel(s)}
                                                    </option>
                                                ))}
                                            </select>
                                        </Field>
                                        <Field label="Date of joining">
                                            <input name="date_of_joining" type="date" className="form-input" value={form.date_of_joining} onChange={onInput} />
                                        </Field>
                                        <Field label="Source of hire">
                                            <select name="source_of_employment" className="form-select" value={form.source_of_employment} onChange={onInput}>
                                                <option value="">Select a source</option>
                                                <option value="internalreference">Internal reference</option>
                                                <option value="linkedin">LinkedIn</option>
                                                <option value="walkin">Walk-in</option>
                                                <option value="socialmedia">Social media</option>
                                            </select>
                                        </Field>
                                        <Field label="Referred by">
                                            <input
                                                name="who_referred"
                                                className="form-input"
                                                disabled={form.source_of_employment !== 'internalreference'}
                                                placeholder={form.source_of_employment === 'internalreference' ? '' : 'Only for internal references'}
                                                value={form.who_referred}
                                                onChange={onInput}
                                            />
                                        </Field>
                                    </Grid>
                                </div>

                                <div hidden={section !== 'personal'}>
                                    <Grid>
                                        <Field label="Guardian name">
                                            <input name="guardian_name" className="form-input" value={form.guardian_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Guardian mobile">
                                            <input name="guardian_mobile" type="tel" className="form-input" value={form.guardian_mobile} onChange={onInput} />
                                        </Field>
                                        <Field label="Category">
                                            <input name="category" className="form-input" value={form.category} onChange={onInput} />
                                        </Field>
                                        <Field label="Current address" wide>
                                            <textarea name="temporary_address" rows={2} className="form-textarea" value={form.temporary_address} onChange={onInput} />
                                        </Field>
                                        <Field label="Permanent address" wide>
                                            <textarea name="permanent_address" rows={2} className="form-textarea" value={form.permanent_address} onChange={onInput} />
                                        </Field>
                                    </Grid>
                                </div>

                                <div hidden={section !== 'compliance'}>
                                    <Grid>
                                        <Field label="Aadhaar number">
                                            <input name="aadhar_no" inputMode="numeric" className="form-input" value={form.aadhar_no} onChange={onInput} />
                                        </Field>
                                        <Field label="Aadhaar card" group>
                                            {fileNote('aadhar_card')}
                                            <FilePicker id="employee_aadhar_card" accept=".pdf,image/*" file={form.aadhar_card} onPick={(file) => set('aadhar_card', file)} hint="PDF or image" />
                                        </Field>
                                        <Field label="PAN">
                                            <input name="pan_no" className="form-input uppercase" value={form.pan_no} onChange={onInput} />
                                        </Field>
                                        <Field label="PAN card" group>
                                            {fileNote('pan_card')}
                                            <FilePicker id="employee_pan_card" accept=".pdf,image/*" file={form.pan_card} onPick={(file) => set('pan_card', file)} hint="PDF or image" />
                                        </Field>
                                        <Field label="EPF">
                                            <select name="epf_status" className="form-select" value={form.epf_status} onChange={onInput}>
                                                <option value="">Not set</option>
                                                <option value="yes">Yes</option>
                                                <option value="no">No</option>
                                            </select>
                                        </Field>
                                        <Field label="UAN">
                                            <input name="uan" className="form-input" value={form.uan} onChange={onInput} />
                                        </Field>
                                        <Field label="ESIC">
                                            <select name="esic_status" className="form-select" value={form.esic_status} onChange={onInput}>
                                                <option value="">Not set</option>
                                                <option value="yes">Yes</option>
                                                <option value="no">No</option>
                                            </select>
                                        </Field>
                                        <Field label="ESIC number">
                                            <input name="esic_no" className="form-input" value={form.esic_no} onChange={onInput} />
                                        </Field>
                                    </Grid>
                                </div>

                                <div hidden={section !== 'finance'}>
                                    <Grid>
                                        <Field label="Payment method">
                                            <select name="payment_method" className="form-select" value={form.payment_method} onChange={onInput}>
                                                <option value="">Not set</option>
                                                <option value="bank">Bank transfer</option>
                                                <option value="cash">Cash</option>
                                            </select>
                                        </Field>
                                        <Field label="Bank name">
                                            <input name="bank_name" className="form-input" value={form.bank_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Account number">
                                            <input name="account_no" inputMode="numeric" className="form-input" value={form.account_no} onChange={onInput} />
                                        </Field>
                                        <Field label="IFSC">
                                            <input name="ifsc_code" className="form-input uppercase" value={form.ifsc_code} onChange={onInput} />
                                        </Field>
                                        <Field label="CTC (yearly)">
                                            <input name="ctc" type="number" min={0} className="form-input" value={form.ctc} onChange={onInput} />
                                        </Field>
                                        <Field label="Gross salary (monthly)">
                                            <input name="gross_salary" type="number" min={0} className="form-input" value={form.gross_salary} onChange={onInput} />
                                        </Field>
                                        <Field label="Previous employer">
                                            <input name="previous_employer" className="form-input" value={form.previous_employer} onChange={onInput} />
                                        </Field>
                                        <Field label="Previous designation">
                                            <input name="previous_designation_name" className="form-input" value={form.previous_designation_name} onChange={onInput} />
                                        </Field>
                                        <Field label="Previous salary">
                                            <input name="previous_salary" type="number" min={0} className="form-input" value={form.previous_salary} onChange={onInput} />
                                        </Field>
                                        <Field label="Relieving date (previous job)">
                                            <input name="date_of_releaving" type="date" className="form-input" value={form.date_of_releaving} onChange={onInput} />
                                        </Field>
                                    </Grid>
                                </div>
                            </ModalBody>
                        </div>
                    </div>
                    <ModalFooter
                        start={
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                                Step {SECTIONS.findIndex((s) => s.id === section) + 1} of {SECTIONS.length}
                            </span>
                        }
                    >
                        <Button type="button" variant="secondary" onClick={() => setFormOpen(false)} disabled={saving} className="max-sm:hidden">
                            Cancel
                        </Button>
                        {section !== SECTIONS[SECTIONS.length - 1].id && (
                            <Button type="button" variant="outline" onClick={() => setSection(SECTIONS[SECTIONS.findIndex((s) => s.id === section) + 1].id)} disabled={saving}>
                                Next
                            </Button>
                        )}
                        <Button type="submit" loading={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add employee'}
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>

            {/* Profile */}
            <MasterModal open={!!viewing} onClose={() => setViewing(null)} size="xl" dismissible title="Employee profile">
                {viewing && (
                    <>
                        <ModalBody>
                            <div className="flex flex-col items-center gap-5 rounded-3xl bg-brand-50 p-5 text-center dark:bg-white/5 sm:p-6 sm:flex-row sm:text-left">
                                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-brand/10 ring-4 ring-white dark:ring-white/10">
                                    {viewing.photo ? (
                                        <img src={viewing.photo} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                        <span className="flex h-full w-full items-center justify-center text-2xl font-extrabold text-brand">
                                            {(viewing.first_name?.[0] || '').toUpperCase()}
                                            {(viewing.last_name?.[0] || '').toUpperCase()}
                                        </span>
                                    )}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h3 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{fullName(viewing)}</h3>
                                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                                        {viewing.designation_name || 'No designation'}
                                        {viewing.department_name ? ` · ${viewing.department_name}` : ''}
                                    </p>
                                    <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                                        <Badge tone="primary">{viewing.employee_id || 'No ID'}</Badge>
                                        {viewing.company_name && <Badge tone="neutral">{viewing.company_name}</Badge>}
                                        <StatusBadge active={!!viewing.is_active} />
                                    </div>
                                </div>
                            </div>

                            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                                <section>
                                    <h4 className="mb-3 text-[15px] font-bold text-slate-900 dark:text-white">Contact</h4>
                                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <Info label="Email" value={viewing.email} />
                                        <Info label="Mobile" value={viewing.mobile} />
                                        <Info label="Gender" value={viewing.gender && <span className="capitalize">{viewing.gender}</span>} />
                                        <Info label="Date of birth" value={formatDate(viewing.date_of_birth)} />
                                    </dl>
                                </section>
                                <section>
                                    <h4 className="mb-3 text-[15px] font-bold text-slate-900 dark:text-white">Work</h4>
                                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <Info label="Joined" value={formatDate(viewing.date_of_joining)} />
                                        <Info label="Shift" value={viewing.shift_assigned ? shiftLabel(viewing.shift_assigned) : null} />
                                        <Info label="Reporting manager" value={viewing.reporting_manager_name} />
                                        <Info label="Reporting level" value={viewing.reporting_level_name} />
                                    </dl>
                                </section>
                                <section className="lg:col-span-2">
                                    <h4 className="mb-3 text-[15px] font-bold text-slate-900 dark:text-white">Identity & address</h4>
                                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                        <Info label="Aadhaar" value={viewing.aadhar_no} />
                                        <Info label="PAN" value={viewing.pan_no} />
                                        <Info label="UAN" value={viewing.uan} />
                                        <Info label="Current address" value={viewing.temporary_address} />
                                        <Info label="Permanent address" value={viewing.permanent_address} />
                                        <Info label="Guardian" value={viewing.guardian_name && `${viewing.guardian_name}${viewing.guardian_mobile ? ` · ${viewing.guardian_mobile}` : ''}`} />
                                    </dl>
                                    {(viewing.aadhar_card || viewing.pan_card) && (
                                        <div className="mt-4 flex flex-wrap gap-2">
                                            {viewing.aadhar_card && (
                                                <Button size="sm" variant="outline" onClick={() => openPrivateFile(viewing.aadhar_card)}>
                                                    View Aadhaar card
                                                </Button>
                                            )}
                                            {viewing.pan_card && (
                                                <Button size="sm" variant="outline" onClick={() => openPrivateFile(viewing.pan_card)}>
                                                    View PAN card
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </section>
                            </div>
                        </ModalBody>
                        <ModalFooter
                            start={
                                <Button
                                    type="button"
                                    variant="outline-danger"
                                    onClick={() => {
                                        const target = viewing;
                                        setViewing(null);
                                        handleDelete(target);
                                    }}
                                >
                                    Delete
                                </Button>
                            }
                        >
                            <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
                                Close
                            </Button>
                            <Button type="button" onClick={() => openEdit(viewing)}>
                                Edit employee
                            </Button>
                        </ModalFooter>
                    </>
                )}
            </MasterModal>
        </MasterPage>
    );
};

export default MasterEmployee;
