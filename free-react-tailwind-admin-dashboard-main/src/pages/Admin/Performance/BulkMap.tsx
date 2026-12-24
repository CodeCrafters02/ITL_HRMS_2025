import { useMemo, useState } from 'react';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, apiRequest, Avatar, Button, EmptyState, FilterSelect, FormField, MASTER_CARD, Notice, notifyError, notifySuccess, SearchInput, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, people as count, PersonSelect, useFetch, usePeople } from '../../../components/Performance';
import { EmployeeKra } from '../../../components/Performance/KraScores';
import { Kra } from './KRARegistry';

const BulkMap = () => {
    usePage('Assign KRAs in bulk');
    const people = usePeople();
    const library = useFetch<Kra[]>('/employee/kra-master/', []);
    const assigned = useFetch<EmployeeKra[]>('/employee/employee-kra/', []);
    const [kraId, setKraId] = useState('');
    const [weight, setWeight] = useState('20');
    const [reviewer, setReviewer] = useState<number | null>(null);
    const [target, setTarget] = useState('');
    const [search, setSearch] = useState('');
    const [dept, setDept] = useState('');
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [saving, setSaving] = useState(0);
    const [failed, setFailed] = useState<{ name: string; reason: string }[]>([]);

    const kra = library.data.find((k) => String(k.id) === kraId);
    const used = useMemo(() => {
        const m: Record<number, number> = {};
        assigned.data.forEach((k) => (m[k.employee] = (m[k.employee] || 0) + k.weightage));
        return m;
    }, [assigned.data]);
    const why = (id: number) => {
        if (assigned.data.some((k) => k.employee === id && String(k.kra_master) === kraId)) return 'Already has this KRA';
        if (reviewer === id) return 'Is the reviewer';
        const left = 100 - (used[id] || 0);
        return Number(weight) > left ? `Only ${Math.max(0, left)}% left` : '';
    };
    const fits = people.data.filter((p) => !kra?.departments.length || (p.department && kra.departments.includes(p.department)));
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = fits.filter((p) => (!dept || p.department_name === dept) && words.every((w) => `${p.full_name} ${p.designation_name}`.toLowerCase().includes(w)));
    const free = shown.filter((p) => !why(p.id));
    const chosen = fits.filter((p) => picked.has(p.id) && !why(p.id));
    const allOn = free.length > 0 && free.every((p) => picked.has(p.id));
    const toggle = (ids: number[], on: boolean) =>
        setPicked((s) => {
            const next = new Set(s);
            ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
            return next;
        });

    const save = async () => {
        setFailed([]);
        const errors: typeof failed = [];
        let done = 0;
        for (const p of chosen) {
            setSaving(done + errors.length + 1);
            await apiRequest('/employee/employee-kra/', { method: 'POST', body: { employee: p.id, kra_master: Number(kraId), weightage: Number(weight), reviewer, target_description: target.trim() } })
                .then(() => done++)
                .catch((e) => errors.push({ name: p.full_name, reason: e?.message }));
        }
        setSaving(0);
        setFailed(errors);
        setPicked(new Set());
        assigned.reload();
        if (done) notifySuccess(`KRA assigned to ${count(done)}`);
        else notifyError('See the reasons above the list.', 'The KRA was not assigned');
    };

    const loading = people.loading || library.loading || assigned.loading;
    const error = people.error || library.error || assigned.error;
    if (error)
        return (
            <AdminPage>
                <SectionCard>
                    <LoadError message={error} onRetry={() => [people, library, assigned].forEach((x) => x.error && x.reload())} />
                </SectionCard>
            </AdminPage>
        );
    return (
        <AdminPage description="Give the same KRA, weight and target to many people at once.">
            {failed.length > 0 && (
                <Notice tone="danger" title={`Not assigned to ${count(failed.length)}`}>
                    <ul>
                        {failed.map((f) => (
                            <li key={f.name}>
                                {f.name}: {f.reason}
                            </li>
                        ))}
                    </ul>
                </Notice>
            )}
            <form
                className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[360px_minmax(0,1fr)]"
                onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }}
            >
                <SectionCard title="What to assign" className="lg:sticky lg:top-24">
                    <div className="space-y-4">
                        <FormField label="KRA" htmlFor="bulk_kra" required hint={kra && (kra.department_names.length ? `For ${kra.department_names.join(', ')}.` : 'For all departments.')}>
                            <select id="bulk_kra" required className="form-select" value={kraId} onChange={(e) => setKraId(e.target.value)}>
                                <option value="">Choose a KRA</option>
                                {library.data
                                    .filter((k) => k.status === 'active')
                                    .map((k) => (
                                        <option key={k.id} value={k.id}>
                                            {k.title}
                                        </option>
                                    ))}
                            </select>
                        </FormField>
                        <FormField label="Weight (%)" htmlFor="bulk_weight" required>
                            <input id="bulk_weight" type="number" min={1} max={100} required className="form-input" value={weight} onChange={(e) => setWeight(e.target.value)} />
                        </FormField>
                        <FormField label="Reviewer" htmlFor="bulk_reviewer" hint="Leave empty to let each person’s manager score it.">
                            <PersonSelect id="bulk_reviewer" people={people.data} value={reviewer} onChange={setReviewer} />
                        </FormField>
                        <FormField label="Target" htmlFor="bulk_target" hint="The same for everyone. You can change it per person later.">
                            <textarea id="bulk_target" rows={3} className="form-textarea" value={target} onChange={(e) => setTarget(e.target.value)} />
                        </FormField>
                        <Button type="submit" className="w-full" loading={!!saving} disabled={!kraId || !chosen.length || !Number(weight)}>
                            {saving ? `Assigning ${saving} of ${chosen.length}` : chosen.length ? `Assign to ${count(chosen.length)}` : 'Assign KRA'}
                        </Button>
                    </div>
                </SectionCard>
                {!kraId ? (
                    <div className={MASTER_CARD}>
                        <EmptyState icon={<IconUsersGroup />} title="Choose a KRA first" description="Then the people it can be assigned to appear here." />
                    </div>
                ) : (
                    <SectionCard flush title="Who gets it" description={`${chosen.length} chosen of ${free.length} available`}>
                        <div className="flex flex-wrap items-center gap-2.5 px-5 pb-4 sm:px-6">
                            <SearchInput value={search} onChange={setSearch} placeholder="Search employees" />
                            <FilterSelect label="Department" allLabel="All departments" value={dept} onChange={setDept} options={[...new Set(fits.map((p) => p.department_name).filter(Boolean) as string[])].sort().map((d) => ({ value: d, label: d }))} />
                        </div>
                        {loading && !people.data.length ? (
                            <div className="p-5">
                                <Loading rows={5} />
                            </div>
                        ) : !shown.length ? (
                            <EmptyState icon={<IconUsersGroup />} title="No employees match" description="Change the search, the department or the KRA." />
                        ) : (
                            <>
                                <label className="mb-0 flex min-h-[48px] cursor-pointer items-center gap-3.5 border-y border-slate-100 bg-slate-50 px-5 text-sm font-bold text-slate-900 sm:px-6">
                                    <input type="checkbox" className="form-checkbox h-5 w-5" checked={allOn} disabled={!free.length} onChange={(e) => toggle(free.map((p) => p.id), e.target.checked)} />
                                    Choose everyone shown
                                </label>
                                <ul className="divide-y divide-slate-100 lg:max-h-[60vh] lg:overflow-y-auto">
                                    {shown.map((p) => {
                                        const no = why(p.id);
                                        return (
                                            <li key={p.id}>
                                                <label className={`mb-0 flex min-h-[64px] items-center gap-3.5 px-5 py-2.5 sm:px-6 ${no ? '' : 'cursor-pointer hover:bg-brand-50/60'}`}>
                                                    <input type="checkbox" className="form-checkbox h-5 w-5" checked={picked.has(p.id) && !no} disabled={!!no || !!saving} onChange={(e) => toggle([p.id], e.target.checked)} />
                                                    <Avatar name={p.full_name} src={p.photo} size="sm" />
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-bold text-slate-900">{p.full_name}</span>
                                                        <span className="block truncate text-[13px] font-normal text-slate-600">{[p.designation_name, p.department_name].filter(Boolean).join(', ')}</span>
                                                    </span>
                                                    <span className={`shrink-0 text-[13px] ${no ? 'font-semibold text-amber-700' : 'font-normal text-slate-600'}`}>{no || `${100 - (used[p.id] || 0)}% free`}</span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </>
                        )}
                    </SectionCard>
                )}
            </form>
        </AdminPage>
    );
};

export default BulkMap;
