import { useEffect, useState } from 'react';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, Badge, Button, Column, EditDelete, fetchOptions, FilterSelect, FormField, FormGrid, FormModal, Segmented, ServerTable, ToggleRow, useCrud, usePage, useServerTable } from '../../../components/Master';
import { localList } from '../../../components/Performance';
import { Choice } from '../LeaveCount';

export type Kra = { id: number; title: string; description: string; departments: number[]; department_names: string[]; status: string };
type Kpi = { id: number; name: string; description: string; kra_master: number | null; kra_title?: string; departments: number[]; department_names: string[]; measurement_unit: string; target_value: string | null; status: string };
type Department = { id: number; department_name: string };
const inDept = (r: { departments: number[] }, q: any) => !q.dept || !r.departments.length || r.departments.includes(Number(q.dept));

const DepartmentPicker = ({ departments, value, onChange }: { departments: Department[]; value: number[]; onChange: (v: number[]) => void }) => (
    <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Used by</legend>
        <div className="flex flex-wrap gap-2">
            <Choice label="All departments" checked={!value.length} onChange={() => onChange([])} />
            {departments.map((d) => (
                <Choice key={d.id} label={d.department_name} checked={value.includes(d.id)} onChange={(on) => onChange(on ? [...value, d.id] : value.filter((x) => x !== d.id))} />
            ))}
        </div>
    </fieldset>
);
const Status = ({ on }: { on: boolean }) => <Badge tone={on ? 'success' : 'neutral'}>{on ? 'Active' : 'Inactive'}</Badge>;

const KRARegistry = () => {
    usePage('KRA library');
    const [tab, setTab] = useState<'kra' | 'kpi'>('kra');
    const [departments, setDepartments] = useState<Department[]>([]);
    const kras = useServerTable<Kra>({ endpoint: '', filters: { dept: '' }, load: localList<Kra>('/employee/kra-master/', (k) => `${k.title} ${k.description}`, { match: inDept }) });
    const kpis = useServerTable<Kpi>({ endpoint: '', filters: { dept: '' }, load: localList<Kpi>('/employee/kpi-master/', (k) => `${k.name} ${k.kra_title} ${k.description}`, { match: inDept }) });
    useEffect(() => void fetchOptions<Department>('/app/departments/').then(setDepartments), []);

    const kra = useCrud<Kra, { title: string; description: string; departments: number[]; active: boolean }>({
        endpoint: '/employee/kra-master/',
        blank: { title: '', description: '', departments: [], active: true },
        toForm: (k) => ({ title: k.title, description: k.description || '', departments: k.departments, active: k.status === 'active' }),
        noun: 'KRA',
        onSaved: () => {
            kras.reload();
            kpis.reload();
        },
    });
    const kpi = useCrud<Kpi, { name: string; description: string; kra_master: string; departments: number[]; measurement_unit: string; target_value: string; active: boolean }>({
        endpoint: '/employee/kpi-master/',
        blank: { name: '', description: '', kra_master: '', departments: [], measurement_unit: '', target_value: '', active: true },
        toForm: (k) => ({ name: k.name, description: k.description || '', kra_master: k.kra_master ? String(k.kra_master) : '', departments: k.departments, measurement_unit: k.measurement_unit || '', target_value: k.target_value || '', active: k.status === 'active' }),
        noun: 'KPI',
        onSaved: kpis.reload,
    });
    const measures = (id: number) => ((kpis.meta.all || []) as Kpi[]).filter((k) => k.kra_master === id).length;
    const add = tab === 'kra' ? <Button onClick={kra.add}><IconPlus /> Add KRA</Button> : <Button onClick={kpi.add}><IconPlus /> Add KPI</Button>;
    const depts = (names: string[]) => <span className="line-clamp-2 max-w-xs">{names.length ? names.join(', ') : 'All departments'}</span>;

    const kraColumns: Column<Kra>[] = [
        { key: 'title', header: 'KRA', sortKey: 'title', render: (k) => <TwoLine main={k.title} sub={k.description} /> },
        { key: 'departments', header: 'Used by', render: (k) => depts(k.department_names) },
        { key: 'kpis', header: 'KPIs', render: (k) => measures(k.id) || 'None' },
        { key: 'status', header: 'Status', sortKey: 'status', render: (k) => <Status on={k.status === 'active'} /> },
        { key: 'actions', header: 'Actions', align: 'right', render: (k) => <EditDelete name={k.title} onEdit={() => kra.edit(k)} onDelete={() => kra.remove(k, k.title, 'A KRA can only be deleted when it is assigned to nobody. Its KPIs stay in the library.')} /> },
    ];
    const kpiColumns: Column<Kpi>[] = [
        { key: 'name', header: 'KPI', sortKey: 'name', render: (k) => <TwoLine main={k.name} sub={k.description} /> },
        { key: 'kra', header: 'Measures', sortKey: 'kra_title', render: (k) => k.kra_title || 'No KRA' },
        { key: 'target', header: 'Target', render: (k) => [k.target_value, k.measurement_unit].filter(Boolean).join(' ') || 'Not set' },
        { key: 'departments', header: 'Used by', hideBelow: 'xl', render: (k) => depts(k.department_names) },
        { key: 'status', header: 'Status', sortKey: 'status', render: (k) => <Status on={k.status === 'active'} /> },
        { key: 'actions', header: 'Actions', align: 'right', render: (k) => <EditDelete name={k.name} onEdit={() => kpi.edit(k)} onDelete={() => kpi.remove(k, k.name)} /> },
    ];
    const filter = (t: typeof kras | typeof kpis) => <FilterSelect label="Department" allLabel="All departments" value={t.filters.dept} onChange={(v) => t.setFilter('dept', v)} options={departments.map((d) => ({ value: String(d.id), label: d.department_name }))} />;

    return (
        <AdminPage description="Key result areas (KRAs) say what a role must achieve. Key performance indicators (KPIs) say how it is measured." actions={add}>
            <Segmented<'kra' | 'kpi'>
                label="Library"
                value={tab}
                onChange={setTab}
                options={[
                    { value: 'kra', label: 'KRAs' },
                    { value: 'kpi', label: 'KPIs' },
                ]}
            />
            {tab === 'kra' ? (
                <ServerTable table={kras} columns={kraColumns} rowKey={(k) => k.id} noun="KRAs" title="KRAs" searchPlaceholder="Search KRAs" filters={filter(kras)} emptyIcon={<IconListCheck />} emptyTitle="No KRAs yet" emptyDescription="Add the results your teams are responsible for." emptyAction={add} />
            ) : (
                <ServerTable table={kpis} columns={kpiColumns} rowKey={(k) => k.id} noun="KPIs" title="KPIs" searchPlaceholder="Search KPIs" filters={filter(kpis)} emptyIcon={<IconListCheck />} emptyTitle="No KPIs yet" emptyDescription="Add the numbers that show whether a KRA was met." emptyAction={add} />
            )}
            <FormModal open={kra.open} onClose={kra.close} size="lg" title={kra.editing ? 'Edit KRA' : 'Add KRA'} saving={kra.saving} submitLabel={kra.editing ? 'Save changes' : 'Add KRA'} onSubmit={() => kra.save({ title: kra.form.title.trim(), description: kra.form.description.trim(), departments: kra.form.departments, status: kra.form.active ? 'active' : 'inactive' })}>
                <div className="space-y-5">
                    <FormField label="Title" htmlFor="kra_title" required>
                        <input id="kra_title" required autoFocus maxLength={255} className="form-input" placeholder="Customer satisfaction" value={kra.form.title} onChange={(e) => kra.set('title', e.target.value)} />
                    </FormField>
                    <FormField label="Description" htmlFor="kra_description">
                        <textarea id="kra_description" rows={3} className="form-textarea" value={kra.form.description} onChange={(e) => kra.set('description', e.target.value)} />
                    </FormField>
                    <DepartmentPicker departments={departments} value={kra.form.departments} onChange={(v) => kra.set('departments', v)} />
                    <ToggleRow title="Active" text="Inactive KRAs can’t be assigned to anyone new." checked={kra.form.active} onChange={(v) => kra.set('active', v)} />
                </div>
            </FormModal>
            <FormModal
                open={kpi.open}
                onClose={kpi.close}
                size="lg"
                title={kpi.editing ? 'Edit KPI' : 'Add KPI'}
                saving={kpi.saving}
                submitLabel={kpi.editing ? 'Save changes' : 'Add KPI'}
                onSubmit={() => kpi.save({ name: kpi.form.name.trim(), description: kpi.form.description.trim(), kra_master: kpi.form.kra_master ? Number(kpi.form.kra_master) : null, departments: kpi.form.departments, measurement_unit: kpi.form.measurement_unit.trim(), target_value: kpi.form.target_value.trim(), status: kpi.form.active ? 'active' : 'inactive' })}
            >
                <div className="space-y-5">
                    <FormGrid>
                        <FormField label="Name" htmlFor="kpi_name" required wide>
                            <input id="kpi_name" required autoFocus maxLength={255} className="form-input" placeholder="Average satisfaction rating" value={kpi.form.name} onChange={(e) => kpi.set('name', e.target.value)} />
                        </FormField>
                        <FormField label="KRA it measures" htmlFor="kpi_kra" wide>
                            <select id="kpi_kra" className="form-select" value={kpi.form.kra_master} onChange={(e) => kpi.set('kra_master', e.target.value)}>
                                <option value="">None</option>
                                {((kras.meta.all || []) as Kra[]).map((k) => (
                                    <option key={k.id} value={k.id}>
                                        {k.title}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <FormField label="Target" htmlFor="kpi_target">
                            <input id="kpi_target" maxLength={100} className="form-input" placeholder="95" value={kpi.form.target_value} onChange={(e) => kpi.set('target_value', e.target.value)} />
                        </FormField>
                        <FormField label="Unit" htmlFor="kpi_unit">
                            <input id="kpi_unit" maxLength={50} className="form-input" placeholder="%" value={kpi.form.measurement_unit} onChange={(e) => kpi.set('measurement_unit', e.target.value)} />
                        </FormField>
                        <FormField label="Description" htmlFor="kpi_description" wide>
                            <textarea id="kpi_description" rows={2} className="form-textarea" value={kpi.form.description} onChange={(e) => kpi.set('description', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    <DepartmentPicker departments={departments} value={kpi.form.departments} onChange={(v) => kpi.set('departments', v)} />
                    <ToggleRow title="Active" text="Inactive KPIs stay in the library but are not in use." checked={kpi.form.active} onChange={(v) => kpi.set('active', v)} />
                </div>
            </FormModal>
        </AdminPage>
    );
};

export const TwoLine = ({ main, sub }: { main: string; sub?: string | null }) => (
    <span className="block min-w-0">
        <span className="block font-semibold text-slate-900">{main}</span>
        {sub && <span className="mt-0.5 line-clamp-1 block max-w-md text-[13px] text-slate-600">{sub}</span>}
    </span>
);

export default KRARegistry;
