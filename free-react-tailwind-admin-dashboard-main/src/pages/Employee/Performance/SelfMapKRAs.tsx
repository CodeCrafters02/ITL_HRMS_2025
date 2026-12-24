import { useState } from 'react';
import IconListCheck from '../../../components/Icon/IconListCheck';
import { AdminPage, apiRequest, Button, confirmDanger, EmptyState, FormField, FormModal, notifyError, notifySuccess, SearchInput, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';
import { EmployeeKra } from '../../../components/Performance/KraScores';
import { useMyKras } from './KRAs';

type Kra = { id: number; title: string; description: string; status: string; department_names: string[] };

const SelfMapKRAs = () => {
    usePage('Choose KRAs');
    const mine = useMyKras();
    const library = useFetch<Kra[]>('/employee/kra-master/', []);
    const [query, setQuery] = useState('');
    const [adding, setAdding] = useState<Kra | null>(null);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ weightage: '', target: '' });
    const free = 100 - mine.data.reduce((s, k) => s + k.weightage, 0);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = library.data.filter((k) => k.status === 'active' && !mine.data.some((m) => m.kra_master === k.id) && words.every((w) => `${k.title} ${k.description} ${k.department_names.join(' ')}`.toLowerCase().includes(w)));

    const save = async () => {
        if (!adding) return;
        setSaving(true);
        try {
            await apiRequest('/employee/employee-kra/', { method: 'POST', body: { employee: mine.me, kra_master: adding.id, weightage: Number(form.weightage), target_description: form.target.trim() } });
            notifySuccess('KRA added');
            setOpen(false);
            mine.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The KRA was not added');
        } finally {
            setSaving(false);
        }
    };
    const remove = async (k: EmployeeKra) => {
        if (!(await confirmDanger(`Remove ${k.kra_title}?`, 'You can add it again later.', 'Remove KRA'))) return;
        try {
            await apiRequest(`/employee/employee-kra/${k.id}/`, { method: 'DELETE' });
            notifySuccess('KRA removed');
            mine.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The KRA was not removed');
        }
    };
    const error = mine.error || library.error;
    if (error)
        return (
            <AdminPage>
                <SectionCard>
                    <LoadError message={error} onRetry={() => (mine.reload(), library.reload())} />
                </SectionCard>
            </AdminPage>
        );
    return (
        <AdminPage description="Add key result areas from your company’s library to your own list. Your manager reviews them.">
            <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                <SectionCard flush title="My KRAs" className="xl:sticky xl:top-24">
                    <div className="px-5 pb-5 sm:px-6">
                        <ProgressBar value={100 - free} label="Weight given" />
                        <p className="mt-1.5 text-sm text-slate-600">{free > 0 ? `${free}% of 100% is free` : 'All 100% is given'}</p>
                    </div>
                    {mine.loading && !mine.data.length ? (
                        <div className="p-5">
                            <Loading />
                        </div>
                    ) : (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {mine.data.map((k) => (
                                <li key={k.id} className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
                                    <span className="min-w-0">
                                        <span className="block text-pretty text-sm font-bold text-slate-900">{k.kra_title}</span>
                                        <span className="block text-[13px] text-slate-600">
                                            {k.weightage}%, {k.self_mapped ? 'chosen by you' : 'given by your admin'}
                                        </span>
                                    </span>
                                    {k.self_mapped && !k.evaluation && (
                                        <Button size="sm" variant="ghost" aria-label={`Remove ${k.kra_title}`} onClick={() => remove(k)}>
                                            Remove
                                        </Button>
                                    )}
                                </li>
                            ))}
                            {!mine.data.length && <li className="px-5 py-6 text-sm text-slate-600 sm:px-6">You have no KRAs yet. Add one from the library.</li>}
                        </ul>
                    )}
                </SectionCard>
                <SectionCard flush title="KRA library">
                    <div className="px-5 pb-4 sm:px-6">
                        <SearchInput value={query} onChange={setQuery} placeholder="Search KRAs" />
                    </div>
                    {library.loading && !library.data.length ? (
                        <div className="p-5">
                            <Loading />
                        </div>
                    ) : shown.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {shown.map((k) => (
                                <li key={k.id} className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6">
                                    <span className="min-w-0">
                                        <span className="block text-pretty text-sm font-bold text-slate-900">{k.title}</span>
                                        {k.description && <span className="mt-0.5 block text-pretty text-sm text-slate-700">{k.description}</span>}
                                        <span className="mt-0.5 block text-[13px] text-slate-600">{k.department_names.join(', ') || 'All departments'}</span>
                                    </span>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={free <= 0}
                                        aria-label={`Add ${k.title}`}
                                        onClick={() => {
                                            setAdding(k);
                                            setForm({ weightage: '', target: '' });
                                            setOpen(true);
                                        }}
                                    >
                                        Add
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState icon={<IconListCheck />} title={query ? 'No KRA matches' : 'Nothing left to add'} description={query ? 'Try other words.' : 'Your admin adds KRAs to the library.'} />
                    )}
                </SectionCard>
            </div>
            <FormModal open={open} onClose={() => setOpen(false)} title={adding?.title || 'Add KRA'} description={adding?.description || undefined} saving={saving} submitLabel="Add KRA" onSubmit={save}>
                <div className="space-y-5">
                    <FormField label="Weight (%)" htmlFor="mk_weight" required hint={`How much of your work it covers. ${free}% is free.`}>
                        <input id="mk_weight" type="number" min={1} max={Math.max(free, 1)} required autoFocus className="form-input" value={form.weightage} onChange={(e) => setForm({ ...form, weightage: e.target.value })} />
                    </FormField>
                    <FormField label="Target" htmlFor="mk_target" hint="What you want to reach, with a number or a date if you can.">
                        <textarea id="mk_target" rows={4} className="form-textarea" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default SelfMapKRAs;
