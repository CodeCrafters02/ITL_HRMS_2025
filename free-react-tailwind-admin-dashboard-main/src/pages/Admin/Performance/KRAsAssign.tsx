import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, Button, EditDelete, EmptyState, FormField, FormGrid, FormModal, Notice, SectionCard, useCrud, usePage } from '../../../components/Master';
import { LoadError, Loading, PeopleSplit, Person, PersonBar, PersonSelect, ProgressBar, useFetch, usePeople } from '../../../components/Performance';
import { EmployeeKra } from '../../../components/Performance/KraScores';
import { Kra } from './KRARegistry';

type Form = { kra_master: string; weightage: string; reviewer: number | null; target_description: string };
const URL = '/employee/employee-kra/';

const KRAsAssign = () => {
    usePage('Assign KRAs');
    const people = usePeople();
    const library = useFetch<Kra[]>('/employee/kra-master/', []);
    const [person, setPerson] = useState<Person | null>(null);
    const assigned = useFetch<EmployeeKra[]>(person ? `${URL}?employee_id=${person.id}` : '', []);
    const [reviewer, setReviewer] = useState<number | null>(null);
    const used = assigned.data.reduce((s, k) => s + k.weightage, 0);
    const crud = useCrud<EmployeeKra, Form>({
        endpoint: URL,
        blank: { kra_master: '', weightage: String(Math.max(1, Math.min(25, 100 - used))), reviewer, target_description: '' },
        toForm: (k) => ({ kra_master: String(k.kra_master), weightage: String(k.weightage), reviewer: k.reviewer, target_description: k.target_description || '' }),
        noun: 'KRA',
        onSaved: assigned.reload,
    });
    const { form, set, editing } = crud;
    // The next KRA usually has the same reviewer as the last one
    useEffect(() => setReviewer([...assigned.data].reverse().find((k) => k.reviewer)?.reviewer ?? null), [assigned.data]);

    const taken = new Set(assigned.data.map((k) => k.kra_master));
    const options = library.data.filter((k) => k.status === 'active' && !taken.has(k.id) && (!k.departments.length || !person?.department || k.departments.includes(person.department)));
    const left = 100 - used + (editing?.weightage || 0);
    const chosen = library.data.find((k) => String(k.id) === form.kra_master);
    const add = (
        <Button onClick={crud.add} disabled={used >= 100 || !options.length}>
            <IconPlus /> Assign KRA
        </Button>
    );
    return (
        <AdminPage
            description="Give each person the results they are responsible for. Weights add up to 100%."
            actions={
                <Link to="/admin/performance/kra-registry" className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand hover:underline">
                    Open the KRA library
                </Link>
            }
        >
            {!library.loading && !library.error && !library.data.length && <Notice title="The KRA library is empty">Add KRAs to the library first, then assign them here.</Notice>}
            <PeopleSplit people={people} selected={person} onSelect={setPerson} purpose="assign KRAs">
                {person && <PersonBar person={person}>{add}</PersonBar>}
                {assigned.error ? (
                    <SectionCard>
                        <LoadError message={assigned.error} onRetry={assigned.reload} />
                    </SectionCard>
                ) : assigned.loading && !assigned.data.length ? (
                    <Loading rows={4} />
                ) : (
                    <SectionCard flush title="Assigned KRAs">
                        <div className="px-5 pb-5 sm:px-6">
                            <p className="mb-2 text-sm text-slate-700">
                                <b className="font-bold text-slate-900">{used}%</b> of 100% assigned{used < 100 ? `, ${100 - used}% left` : ''}
                            </p>
                            <ProgressBar value={used} label="Weight assigned" over={used > 100} />
                        </div>
                        {assigned.data.length ? (
                            <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                {assigned.data.map((k) => (
                                    <li key={k.id} className="flex items-start justify-between gap-4 p-5 sm:px-6">
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900">{k.kra_title}</p>
                                            <p className="text-sm text-slate-600">
                                                {k.weightage}% of the total. {k.reviewer_name ? `Scored by ${k.reviewer_name}.` : 'No reviewer, so only an admin or the manager can score it.'}
                                                {k.self_mapped ? ' Added by the employee.' : ''}
                                            </p>
                                            {k.target_description && <p className="mt-1.5 whitespace-pre-line text-pretty text-sm text-slate-700">Target: {k.target_description}</p>}
                                        </div>
                                        <EditDelete name={k.kra_title} onEdit={() => crud.edit(k)} onDelete={() => crud.remove(k, `${k.kra_title} for ${person?.full_name}`, k.evaluation ? 'Its score and remarks are deleted too.' : 'The KRA stays in the library.')} />
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState icon={<IconListCheck />} title="Nothing assigned yet" description={options.length ? `Assign the first KRA to ${person?.full_name}.` : 'The library has no active KRA for this department.'} action={options.length ? add : undefined} />
                        )}
                    </SectionCard>
                )}
            </PeopleSplit>
            <FormModal
                open={crud.open}
                onClose={crud.close}
                size="lg"
                title={editing ? 'Edit assigned KRA' : `Assign a KRA to ${person?.full_name}`}
                saving={crud.saving}
                submitLabel={editing ? 'Save changes' : 'Assign KRA'}
                onSubmit={() => crud.save({ weightage: Number(form.weightage), reviewer: form.reviewer, target_description: form.target_description.trim(), ...(editing ? {} : { employee: person?.id, kra_master: Number(form.kra_master) }) })}
            >
                <FormGrid>
                    <FormField label="KRA" htmlFor="kra_master" required wide hint={chosen?.description}>
                        <select id="kra_master" required disabled={!!editing} className="form-select" value={form.kra_master} onChange={(e) => set('kra_master', e.target.value)}>
                            <option value="">Choose a KRA</option>
                            {(editing ? library.data.filter((k) => k.id === editing.kra_master) : options).map((k) => (
                                <option key={k.id} value={k.id}>
                                    {k.title}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Weight (%)" htmlFor="kra_weight" required hint={`${left}% is available.`}>
                        <input id="kra_weight" type="number" min={1} max={left} required className="form-input" value={form.weightage} onChange={(e) => set('weightage', e.target.value)} />
                    </FormField>
                    <FormField label="Reviewer" htmlFor="kra_reviewer" hint="Scores this KRA. The reporting manager and admins can always score it.">
                        <PersonSelect id="kra_reviewer" people={people.data.filter((p) => p.id !== person?.id)} value={form.reviewer} onChange={(v) => set('reviewer', v)} />
                    </FormField>
                    <FormField label="Target" htmlFor="kra_target" wide hint="What counts as done, with numbers where possible.">
                        <textarea id="kra_target" rows={3} className="form-textarea" placeholder="Close 15 support tickets a week" value={form.target_description} onChange={(e) => set('target_description', e.target.value)} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

export default KRAsAssign;
