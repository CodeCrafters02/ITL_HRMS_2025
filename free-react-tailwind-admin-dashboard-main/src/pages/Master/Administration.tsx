import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import IconUserPlus from '../../components/Icon/IconUserPlus';
import IconCircleCheck from '../../components/Icon/IconCircleCheck';
import IconSettings from '../../components/Icon/IconSettings';
import { Link } from 'react-router-dom';
import { setPageTitle } from '../../store/themeConfigSlice';
import IconPlus from '../../components/Icon/IconPlus';
import IconPencil from '../../components/Icon/IconPencil';
import IconListCheck from '../../components/Icon/IconListCheck';
import {
    apiRequest,
    Badge,
    Column,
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
    useServerTable,
} from '../../components/Master';
import Button from '../../components/Master/Button';

interface Admin {
    id: number;
    username: string;
    email: string;
    first_name: string;
    last_name: string;
    company_name?: string | null;
    is_active?: boolean;
}

const ENDPOINT = '/app/admin-register/';

const ASSIGNMENT_OPTIONS = [
    { value: 'true', label: 'Assigned' },
    { value: 'false', label: 'Unassigned' },
];

const EMPTY_FORM = { username: '', email: '', first_name: '', last_name: '', password: '', confirmPassword: '' };

const countOf = (params: Record<string, string>) => apiRequest<any>(ENDPOINT, { params: { ...params, page_size: 1 } }).then((d) => (Array.isArray(d) ? d.length : d?.count ?? 0));

const MasterAdministration = () => {
    const dispatch = useDispatch();
    const table = useServerTable<Admin>({ endpoint: ENDPOINT, filters: { assigned: '' } });
    const { reload } = table;

    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<Admin | null>(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [counts, setCounts] = useState<{ total: number; assigned: number; unassigned: number } | null>(null);

    const loadCounts = useCallback(() => {
        Promise.all([countOf({}), countOf({ assigned: 'true' }), countOf({ assigned: 'false' })])
            .then(([total, assigned, unassigned]) => setCounts({ total, assigned, unassigned }))
            .catch(() => setCounts(null));
    }, []);

    useEffect(() => {
        dispatch(setPageTitle('Administrators'));
        loadCounts();
    }, [dispatch, loadCounts]);

    const setField = (name: keyof typeof EMPTY_FORM, value: string) => setForm((current) => ({ ...current, [name]: value }));

    const openAdd = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setModalOpen(true);
    };

    const openEdit = (admin: Admin) => {
        setEditing(admin);
        setForm({ ...EMPTY_FORM, username: admin.username || '', email: admin.email || '', first_name: admin.first_name || '', last_name: admin.last_name || '' });
        setModalOpen(true);
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if ((form.password || form.confirmPassword || !editing) && form.password !== form.confirmPassword) return notifyError('Password and confirm password do not match.', 'Check the passwords');

        const body: Record<string, unknown> = { username: form.username.trim(), email: form.email.trim(), first_name: form.first_name.trim(), last_name: form.last_name.trim() };
        if (form.password) body.password = form.password;

        setSaving(true);
        try {
            await apiRequest(editing ? `${ENDPOINT}${editing.id}/` : ENDPOINT, { method: editing ? 'PATCH' : 'POST', body });
            notifySuccess(editing ? 'Administrator updated.' : 'Administrator added. Assign them to a company from the Companies page.');
            setModalOpen(false);
            reload();
            loadCounts();
        } catch (err: any) {
            notifyError(err?.message, editing ? 'Could not update the administrator' : 'Could not add the administrator');
        } finally {
            setSaving(false);
        }
    };

    const columns: Column<Admin>[] = [
        {
            key: 'admin',
            header: 'Administrator',
            sortKey: 'username',
            render: (admin) => <Identity name={[admin.first_name, admin.last_name].filter(Boolean).join(' ') || admin.username} secondary={admin.username.includes('@') ? admin.username : `@${admin.username}`} />,
        },
        { key: 'email', header: 'Email', sortKey: 'email', hideBelow: 'md', render: (admin) => <span className="break-all">{admin.email}</span> },
        {
            key: 'company',
            header: 'Company',
            sortKey: 'company__name',
            render: (admin) =>
                admin.company_name ? (
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{admin.company_name}</span>
                ) : (
                    <Link to="/master/company" title="Assign from the Companies page">
                        <Badge tone="warning" dot>
                            Unassigned
                        </Badge>
                    </Link>
                ),
        },
        {
            key: 'status',
            header: 'Status',
            hideBelow: 'lg',
            render: (admin) => (
                <Badge tone={admin.is_active === false ? 'danger' : 'success'} dot>
                    {admin.is_active === false ? 'Inactive' : 'Active'}
                </Badge>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (admin) => (
                <IconButton label={`Edit ${admin.username}`} onClick={() => openEdit(admin)}>
                    <IconPencil className="h-4 w-4" />
                </IconButton>
            ),
        },
    ];

    return (
        <MasterPage
            description="Company administrator accounts. Create an administrator here, then assign them to a company from the Companies page."
            actions={
                <Button type="button" onClick={openAdd}>
                    <IconPlus className="h-4 w-4" />
                    Add administrator
                </Button>
            }
            stats={[
                { label: 'Administrators', value: counts?.total, sub: 'all admin accounts', icon: <IconSettings />, onClick: () => table.setFilter('assigned', ''), active: !table.filters.assigned },
                { label: 'Assigned', value: counts?.assigned, sub: 'manage a company', icon: <IconCircleCheck />, tone: 'success', onClick: () => table.setFilter('assigned', 'true'), active: table.filters.assigned === 'true' },
                { label: 'Unassigned', value: counts?.unassigned, sub: counts?.unassigned ? 'ready to assign' : 'none waiting', icon: <IconUserPlus />, tone: 'warning', onClick: () => table.setFilter('assigned', 'false'), active: table.filters.assigned === 'false' },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(admin) => admin.id}
                noun="administrators"
                title="All administrators"
                searchPlaceholder="Search name, email or company"
                filters={<FilterSelect label="Company" value={table.filters.assigned} onChange={(value) => table.setFilter('assigned', value)} options={ASSIGNMENT_OPTIONS} allLabel="Assigned or not" />}
                emptyIcon={<IconListCheck className="h-6 w-6" />}
                emptyTitle={table.hasActiveFilters ? 'No administrators match these filters' : 'No administrators yet'}
                emptyDescription={table.hasActiveFilters ? 'Try a different search term or clear the filters.' : 'Add an administrator, then assign them to a company.'}
            />

            <MasterModal
                open={modalOpen}
                icon={<IconSettings />}
                onClose={() => setModalOpen(false)}
                title={editing ? 'Edit administrator' : 'Add administrator'}
                description={editing ? 'Update the account details. Leave the password empty to keep the current one.' : 'Create a company administrator account.'}
            >
                <form onSubmit={handleSubmit}>
                    <ModalBody>
                        <FormSectionTitle>Account</FormSectionTitle>
                        <FormGrid>
                            <FormField label="First name" htmlFor="admin_first_name">
                                <input id="admin_first_name" type="text" className="form-input" autoComplete="given-name" value={form.first_name} onChange={(e) => setField('first_name', e.target.value)} />
                            </FormField>
                            <FormField label="Last name" htmlFor="admin_last_name">
                                <input id="admin_last_name" type="text" className="form-input" autoComplete="family-name" value={form.last_name} onChange={(e) => setField('last_name', e.target.value)} />
                            </FormField>
                            <FormField label="Username" htmlFor="admin_username" required>
                                <input id="admin_username" type="text" className="form-input" required autoComplete="off" value={form.username} onChange={(e) => setField('username', e.target.value)} />
                            </FormField>
                            <FormField label="Email" htmlFor="admin_email" required>
                                <input id="admin_email" type="email" className="form-input" required placeholder="name@company.com" value={form.email} onChange={(e) => setField('email', e.target.value)} />
                            </FormField>
                        </FormGrid>
                        <div className="mt-6">
                            <FormSectionTitle>{editing ? 'Reset password (optional)' : 'Password'}</FormSectionTitle>
                            <FormGrid>
                                <FormField label={editing ? 'New password' : 'Password'} htmlFor="admin_password" required={!editing}>
                                    <input id="admin_password" type="password" className="form-input" required={!editing} autoComplete="new-password" value={form.password} onChange={(e) => setField('password', e.target.value)} />
                                </FormField>
                                <FormField label="Confirm password" htmlFor="admin_confirm_password" required={!editing}>
                                    <input id="admin_confirm_password" type="password" className="form-input" required={!editing} autoComplete="new-password" value={form.confirmPassword} onChange={(e) => setField('confirmPassword', e.target.value)} />
                                </FormField>
                            </FormGrid>
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add administrator'}
                        </Button>
                    </ModalFooter>
                </form>
            </MasterModal>
        </MasterPage>
    );
};

export default MasterAdministration;
