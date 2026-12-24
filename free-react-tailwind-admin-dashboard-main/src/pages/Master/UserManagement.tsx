import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useLocation } from 'react-router-dom';
import IconCircleCheck from '../../components/Icon/IconCircleCheck';
import IconSettings from '../../components/Icon/IconSettings';
import IconUser from '../../components/Icon/IconUser';
import { setPageTitle } from '../../store/themeConfigSlice';
import IconPlus from '../../components/Icon/IconPlus';
import IconPencil from '../../components/Icon/IconPencil';
import IconTrashLines from '../../components/Icon/IconTrashLines';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import {
    apiRequest,
    Column,
    confirmDanger,
    ServerTable,
    FilterSelect,
    FormField,
    FormGrid,
    FormSectionTitle,
    IconButton,
    Identity,
    MasterModal,
    MasterPage,
    ModalBody,
    ModalFooter,
    notifyError,
    notifySuccess,
    RoleBadge,
    ToggleRow,
    useServerTable,
} from '../../components/Master';
import Button from '../../components/Master/Button';

interface User {
    id: number;
    username: string;
    email: string;
    role: string;
    is_active: boolean;
    first_name: string;
    last_name: string;
    company: number | null;
    company_name: string | null;
    designation: string | null;
}

interface Summary {
    total: number;
    active: number;
    inactive: number;
    masters: number;
    admins: number;
    employees: number;
}

const ENDPOINT = '/app/usermanagement/';

const ROLE_OPTIONS = [
    { value: 'employee', label: 'Employee', text: 'Uses the employee portal' },
    { value: 'admin', label: 'Admin', text: 'Manages one company' },
    { value: 'master', label: 'Master', text: 'Manages every company' },
];

const STATUS_OPTIONS = [
    { value: 'true', label: 'Active' },
    { value: 'false', label: 'Inactive' },
];

const EMPTY_FORM = { username: '', email: '', first_name: '', last_name: '', role: 'employee', company: '', password: '', confirmPassword: '', is_active: true };

const fullName = (u: User) => [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username;

/** Accessible on/off switch for a row's account status. */
const StatusSwitch = ({ user, disabled, busy, onToggle }: { user: User; disabled: boolean; busy: boolean; onToggle: () => void }) => (
    <button
        type="button"
        role="switch"
        aria-checked={user.is_active}
        aria-label={`${user.is_active ? 'Deactivate' : 'Activate'} ${user.username}`}
        title={disabled ? 'You cannot deactivate your own account' : user.is_active ? 'Active — click to deactivate' : 'Inactive — click to activate'}
        disabled={disabled || busy}
        onClick={onToggle}
        className="group inline-flex items-center gap-2 rounded-full mb-0 min-h-[36px] pr-1 text-[13px] font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-60"
    >
        <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${user.is_active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
            <span className={`absolute h-4 w-4 rounded-full bg-white shadow transition-transform ${user.is_active ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
        </span>
        <span className={user.is_active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}>{user.is_active ? 'Active' : 'Inactive'}</span>
    </button>
);

const MasterUserManagement = () => {
    const dispatch = useDispatch();
    const table = useServerTable<User>({ endpoint: ENDPOINT, filters: { role: '', company: '', is_active: '' } });
    const { reload, setFilter } = table;
    const wantedStatus = (useLocation().state as { is_active?: string } | null)?.is_active;

    useEffect(() => {
        if (wantedStatus) setFilter('is_active', wantedStatus);
    }, [wantedStatus, setFilter]);

    const [summary, setSummary] = useState<Summary | null>(null);
    const [companies, setCompanies] = useState<{ id: number; name: string }[]>([]);
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<User | null>(null);
    const [saving, setSaving] = useState(false);
    const [toggling, setToggling] = useState<number | null>(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const currentUserId = Number(localStorage.getItem('user_id'));

    const loadSummary = useCallback(() => {
        apiRequest<Summary>(`${ENDPOINT}summary/`)
            .then(setSummary)
            .catch(() => setSummary(null));
    }, []);

    useEffect(() => {
        dispatch(setPageTitle('User Management'));
        loadSummary();
        apiRequest<any>('/app/company-with-admin/', { params: { page_size: 1000, ordering: 'name' } })
            .then((data) => setCompanies(data?.results || data || []))
            .catch(() => setCompanies([]));
    }, [dispatch, loadSummary]);

    const companyOptions = useMemo(() => [{ value: 'none', label: 'No company' }, ...companies.map((company) => ({ value: String(company.id), label: company.name }))], [companies]);

    const setField = (name: keyof typeof EMPTY_FORM, value: string | boolean) => setForm((current) => ({ ...current, [name]: value }));

    const openAdd = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setModalOpen(true);
    };

    const openEdit = (user: User) => {
        setEditing(user);
        setForm({
            ...EMPTY_FORM,
            username: user.username || '',
            email: user.email || '',
            first_name: user.first_name || '',
            last_name: user.last_name || '',
            role: user.role || 'employee',
            company: user.company ? String(user.company) : '',
            is_active: user.is_active,
        });
        setModalOpen(true);
    };

    const refresh = () => {
        reload();
        loadSummary();
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if ((form.password || form.confirmPassword || !editing) && form.password !== form.confirmPassword) return notifyError('Password and confirm password do not match.', 'Check the passwords');
        if (form.role !== 'master' && !form.company) return notifyError('Choose the company this account belongs to.', 'Company missing');

        const body: Record<string, unknown> = {
            username: form.username.trim(),
            email: form.email.trim(),
            first_name: form.first_name.trim(),
            last_name: form.last_name.trim(),
            role: form.role,
            is_active: form.is_active,
            company: form.role === 'master' ? null : Number(form.company),
        };
        if (form.password) body.password = form.password;

        setSaving(true);
        try {
            await apiRequest(editing ? `${ENDPOINT}${editing.id}/` : ENDPOINT, { method: editing ? 'PATCH' : 'POST', body });
            notifySuccess(editing ? 'User updated.' : 'User added.');
            setModalOpen(false);
            refresh();
        } catch (err: any) {
            notifyError(err?.message, editing ? 'Could not update the user' : 'Could not add the user');
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async (user: User) => {
        if (user.is_active && !(await confirmDanger(`Deactivate ${fullName(user)}?`, 'They will no longer be able to sign in. You can turn the account back on at any time.', 'Deactivate'))) return;
        setToggling(user.id);
        try {
            await apiRequest(`${ENDPOINT}${user.id}/`, { method: 'PATCH', body: { is_active: !user.is_active } });
            notifySuccess(user.is_active ? 'Account deactivated.' : 'Account activated.');
            refresh();
        } catch (err: any) {
            notifyError(err?.message, 'Could not change the status');
        } finally {
            setToggling(null);
        }
    };

    const handleDelete = async (user: User) => {
        if (!(await confirmDanger('Delete this user?', `"${user.username}" will be removed permanently. This cannot be undone. To block sign-in but keep their records, deactivate the account instead.`))) return;
        try {
            await apiRequest(`${ENDPOINT}${user.id}/`, { method: 'DELETE' });
            notifySuccess('User deleted.');
            refresh();
        } catch (err: any) {
            notifyError(err?.message, 'Could not delete the user');
        }
    };

    /** Stat cards act as quick filters */
    const quick = (role: string, isActive: string) => {
        table.setFilter('role', role);
        table.setFilter('is_active', isActive);
    };

    const columns: Column<User>[] = [
        { key: 'user', header: 'User', sortKey: 'username', render: (user) => <Identity name={fullName(user)} secondary={user.email} /> },
        { key: 'company', header: 'Company', sortKey: 'company__name', hideBelow: 'md', render: (user) => user.company_name || <span className="text-slate-400">–</span> },
        { key: 'role', header: 'Role', sortKey: 'role', render: (user) => <RoleBadge role={user.role} /> },
        {
            key: 'designation',
            header: 'Designation',
            hideBelow: 'xl',
            render: (user) => (user.designation && user.designation.toLowerCase() !== user.role ? user.designation : <span className="text-slate-400">–</span>),
        },
        {
            key: 'status',
            header: 'Status',
            sortKey: 'is_active',
            hideBelow: 'sm',
            render: (user) => <StatusSwitch user={user} disabled={user.id === currentUserId} busy={toggling === user.id} onToggle={() => toggleActive(user)} />,
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (user) => (
                <div className="flex items-center justify-end gap-1">
                    <IconButton label={`Edit ${user.username}`} onClick={() => openEdit(user)}>
                        <IconPencil className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={user.id === currentUserId ? 'You cannot delete your own account' : `Delete ${user.username}`} tone="danger" disabled={user.id === currentUserId} onClick={() => handleDelete(user)}>
                        <IconTrashLines className="h-4 w-4" />
                    </IconButton>
                </div>
            ),
        },
    ];

    const isSelf = editing?.id === currentUserId;

    return (
        <MasterPage
            description="Every account on the platform, across all companies and roles. Edit details, change roles, or switch sign-in on and off."
            actions={
                <Button type="button" onClick={openAdd}>
                    <IconPlus className="h-4 w-4" />
                    Add user
                </Button>
            }
            stats={[
                { label: 'All accounts', value: summary?.total, sub: 'every role and company', icon: <IconUsersGroup />, onClick: () => quick('', ''), active: !table.filters.role && !table.filters.is_active },
                { label: 'Active', value: summary?.active, sub: summary ? `${summary.inactive} inactive` : undefined, icon: <IconCircleCheck />, tone: 'success', onClick: () => quick('', 'true'), active: !table.filters.role && table.filters.is_active === 'true' },
                { label: 'Administrators', value: summary?.admins, sub: summary ? `plus ${summary.masters} master${summary.masters === 1 ? '' : 's'}` : undefined, icon: <IconSettings />, tone: 'violet', onClick: () => quick('admin', ''), active: table.filters.role === 'admin' && !table.filters.is_active },
                { label: 'Employees', value: summary?.employees, sub: 'employee accounts', icon: <IconUser />, tone: 'warning', onClick: () => quick('employee', ''), active: table.filters.role === 'employee' && !table.filters.is_active },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(user) => user.id}
                noun="users"
                title="All accounts"
                searchPlaceholder="Search name, email or company"
                filters={
                    <>
                        <FilterSelect label="Role" value={table.filters.role} onChange={(value) => table.setFilter('role', value)} options={ROLE_OPTIONS} allLabel="All roles" />
                        <FilterSelect label="Company" value={table.filters.company} onChange={(value) => table.setFilter('company', value)} options={companyOptions} allLabel="All companies" />
                        <FilterSelect label="Status" value={table.filters.is_active} onChange={(value) => table.setFilter('is_active', value)} options={STATUS_OPTIONS} allLabel="Any status" />
                    </>
                }
                emptyIcon={<IconUsersGroup className="h-6 w-6" />}
                emptyTitle={table.hasActiveFilters ? 'No users match these filters' : 'No users yet'}
                emptyDescription={table.hasActiveFilters ? 'Try a different search term or clear the filters.' : 'Add the first user to get started.'}
            />

            <MasterModal
                open={modalOpen}
                icon={<IconUser />}
                onClose={() => setModalOpen(false)}
                title={editing ? `Edit ${fullName(editing)}` : 'Add user'}
                description={editing ? 'Update the account. Leave the password empty to keep the current one.' : 'Create an account and choose its role and company.'}
            >
                <form onSubmit={handleSubmit}>
                    <ModalBody>
                        <FormSectionTitle>Account</FormSectionTitle>
                        <FormGrid>
                            <FormField label="First name" htmlFor="user_first_name">
                                <input id="user_first_name" type="text" className="form-input" autoComplete="given-name" value={form.first_name} onChange={(e) => setField('first_name', e.target.value)} />
                            </FormField>
                            <FormField label="Last name" htmlFor="user_last_name">
                                <input id="user_last_name" type="text" className="form-input" autoComplete="family-name" value={form.last_name} onChange={(e) => setField('last_name', e.target.value)} />
                            </FormField>
                            <FormField label="Username" htmlFor="user_username" required>
                                <input id="user_username" type="text" className="form-input" required autoComplete="off" value={form.username} onChange={(e) => setField('username', e.target.value)} />
                            </FormField>
                            <FormField label="Email" htmlFor="user_email" required>
                                <input id="user_email" type="email" className="form-input" required placeholder="name@company.com" value={form.email} onChange={(e) => setField('email', e.target.value)} />
                            </FormField>
                        </FormGrid>

                        <div className="mt-6">
                            <FormSectionTitle>Access</FormSectionTitle>
                            <fieldset className="mb-5" disabled={isSelf}>
                                <legend className="mb-1.5 text-[13px] font-semibold text-slate-700 dark:text-slate-300">Role</legend>
                                <div className="grid gap-2.5 sm:grid-cols-3">
                                    {ROLE_OPTIONS.map((option) => (
                                        <label
                                            key={option.value}
                                            className={`mb-0 flex gap-3 rounded-2xl border p-3.5 transition-colors focus-within:ring-4 focus-within:ring-brand/20 ${isSelf ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${form.role === option.value ? 'border-brand bg-brand-50/70 ring-1 ring-brand' : 'border-slate-200 hover:border-brand/40'}`}
                                        >
                                            <input type="radio" name="user_role" className="form-radio mt-0.5 shrink-0 text-brand" value={option.value} checked={form.role === option.value} onChange={() => setField('role', option.value)} />
                                            <span className="min-w-0">
                                                <span className="block text-sm font-bold text-slate-900 dark:text-white">{option.label}</span>
                                                <span className="mt-0.5 block text-xs font-normal leading-snug text-slate-600 dark:text-slate-400">{option.text}</span>
                                            </span>
                                        </label>
                                    ))}
                                </div>
                                {isSelf && <p className="mt-1.5 text-xs text-slate-500">You cannot change your own role.</p>}
                            </fieldset>
                            <FormGrid>
                                {form.role !== 'master' ? (
                                    <FormField label="Company" htmlFor="user_company" required wide>
                                        <select id="user_company" className="form-select" required value={form.company} onChange={(e) => setField('company', e.target.value)}>
                                            <option value="">Select a company</option>
                                            {companies.map((company) => (
                                                <option key={company.id} value={company.id}>
                                                    {company.name}
                                                </option>
                                            ))}
                                        </select>
                                    </FormField>
                                ) : (
                                    <FormField label="Company" wide htmlFor="user_company_none" hint="Masters manage every company.">
                                        <input id="user_company_none" type="text" className="form-input" value="All companies" disabled />
                                    </FormField>
                                )}
                                <FormField label={editing ? 'New password' : 'Password'} htmlFor="user_password" required={!editing} hint={editing ? 'Optional. Leave empty to keep the current password.' : undefined}>
                                    <input id="user_password" type="password" className="form-input" required={!editing} autoComplete="new-password" value={form.password} onChange={(e) => setField('password', e.target.value)} />
                                </FormField>
                                <FormField label="Confirm password" htmlFor="user_confirm_password" required={!editing}>
                                    <input id="user_confirm_password" type="password" className="form-input" required={!editing} autoComplete="new-password" value={form.confirmPassword} onChange={(e) => setField('confirmPassword', e.target.value)} />
                                </FormField>
                            </FormGrid>
                        </div>

                        <div className="mt-6">
                            <ToggleRow title="Account is active" text={isSelf ? 'You cannot deactivate your own account.' : 'Inactive accounts cannot sign in. Their records are kept.'} checked={form.is_active} disabled={isSelf} onChange={(checked) => setField('is_active', checked)} />
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add user'}
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>
        </MasterPage>
    );
};

export default MasterUserManagement;
