import { useSearchParams } from 'react-router-dom';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, apiRequest, Button, Column, FilterSelect, Identity, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { Person } from '../../../components/Performance';
import { ProfileView } from '../../../components/Performance/ProfileView';

const SearchProfile = () => {
    usePage('Employee profiles');
    const [params, setParams] = useSearchParams();
    const id = Number(params.get('id')) || 0;
    const table = useServerTable<Person>({
        endpoint: '',
        filters: { department: '' },
        load: async (q, signal) => {
            const d = await apiRequest('/employee/all-employees-list/', { signal, params: q });
            return { results: d.results, count: d.total_records, departments: d.departments };
        },
    });
    const columns: Column<Person>[] = [
        { key: 'name', header: 'Employee', render: (p) => <Identity name={p.full_name} secondary={p.employee_id} src={p.photo} /> },
        { key: 'designation', header: 'Designation', render: (p) => p.designation_name || 'Not set' },
        { key: 'department', header: 'Department', render: (p) => p.department_name || 'Not set' },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) => (
                <Button size="sm" variant="outline" aria-label={`Open the profile of ${p.full_name}`} onClick={() => setParams({ id: String(p.id) })}>
                    Open profile
                </Button>
            ),
        },
    ];
    if (id)
        return (
            <AdminPage>
                <ProfileView
                    key={id}
                    id={id}
                    actions={
                        <Button variant="secondary" onClick={() => setParams({})}>
                            All employees
                        </Button>
                    }
                />
            </AdminPage>
        );
    return (
        <AdminPage description="Everything known about one person’s performance: ratings, KRAs, skills, appraisals and feedback.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(p) => p.id}
                noun="employees"
                title="Employees"
                searchPlaceholder="Name, ID or designation"
                filters={<FilterSelect label="Department" allLabel="All departments" value={table.filters.department} onChange={(v) => table.setFilter('department', v)} options={(table.meta.departments || []).map((d: string) => ({ value: d, label: d }))} />}
                emptyIcon={<IconUsersGroup />}
                emptyTitle="No employees yet"
                emptyDescription="Add employees in HR management and they appear here."
            />
        </AdminPage>
    );
};

export default SearchProfile;
