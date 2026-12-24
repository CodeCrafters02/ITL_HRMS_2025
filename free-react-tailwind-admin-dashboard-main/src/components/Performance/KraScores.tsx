import { ReactNode, useState } from 'react';
import { apiRequest, Button, EmptyState, FormField, FormModal, formatDate, MASTER_CARD, notifyError, notifySuccess, SectionCard } from '../Master';
import { LoadError, Loading, Score, useFetch } from '.';

export interface EmployeeKra {
    id: number;
    employee: number;
    employee_name: string;
    employee_designation: string;
    kra_master: number;
    kra_title: string;
    kra_description?: string;
    reviewer: number | null;
    reviewer_name: string | null;
    weightage: number;
    target_description: string;
    self_mapped: boolean;
    created_at: string;
    evaluation: { id: number; score: number; remarks: string; evaluated_at: string } | null;
}

/** KRAs with their scores. The person looking must be allowed to score them; the server checks it. */
export const KraScores = ({ path, showEmployee, skip, emptyIcon, emptyText }: { path: string; showEmployee?: boolean; /** Leave out this employee's own KRAs */ skip?: number; emptyIcon?: ReactNode; emptyText: string }) => {
    const { data: all, loading, error, reload } = useFetch<EmployeeKra[]>(path, []);
    const data = skip ? all.filter((k) => k.employee !== skip) : all;
    const [open, setOpen] = useState<EmployeeKra | null>(null);
    const [form, setForm] = useState({ score: '', remarks: '' });
    const [saving, setSaving] = useState(false);
    const start = (k: EmployeeKra) => {
        setForm({ score: k.evaluation ? String(k.evaluation.score) : '', remarks: k.evaluation?.remarks || '' });
        setOpen(k);
    };
    const save = async () => {
        if (!open) return;
        setSaving(true);
        try {
            await apiRequest('/employee/kra-evaluations/', { method: 'POST', body: { employee_kra: open.id, score: Number(form.score), remarks: form.remarks.trim() } });
            notifySuccess('Score saved');
            setOpen(null);
            reload();
        } catch (e: any) {
            notifyError(e?.message, 'The score was not saved');
        } finally {
            setSaving(false);
        }
    };
    const scored = data.filter((k) => k.evaluation);
    const weight = scored.reduce((s, k) => s + k.weightage, 0);

    if (loading && !data.length) return <Loading rows={4} />;
    if (error)
        return (
            <SectionCard>
                <LoadError message={error} onRetry={reload} />
            </SectionCard>
        );
    if (!data.length)
        return (
            <div className={MASTER_CARD}>
                <EmptyState icon={emptyIcon} title="No KRAs to score" description={emptyText} />
            </div>
        );
    return (
        <SectionCard flush title="Key result areas" description={`${scored.length} of ${data.length} scored${weight && !showEmployee ? `, weighted average ${(scored.reduce((s, k) => s + k.evaluation!.score * k.weightage, 0) / weight).toFixed(2)} of 5` : ''}`}>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {data.map((k) => (
                    <li key={k.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-6">
                        <div className="min-w-0">
                            {showEmployee && <p className="text-[13px] font-semibold text-brand">{[k.employee_name, k.employee_designation].filter(Boolean).join(', ')}</p>}
                            <h3 className="text-[15px] font-bold text-slate-900">{k.kra_title}</h3>
                            <p className="mt-0.5 text-sm text-slate-600">{k.weightage}% of the total</p>
                            {k.target_description && <p className="mt-2 max-w-2xl whitespace-pre-line text-pretty text-sm text-slate-700">Target: {k.target_description}</p>}
                            {k.evaluation?.remarks && <p className="mt-2 max-w-2xl whitespace-pre-line text-pretty rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">{k.evaluation.remarks}</p>}
                        </div>
                        <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-2.5">
                            <span className="sm:text-right">
                                <Score value={k.evaluation?.score} empty="Not scored" />
                                {k.evaluation && <span className="block text-[13px] text-slate-600">{formatDate(k.evaluation.evaluated_at)}</span>}
                            </span>
                            <Button size="sm" variant={k.evaluation ? 'outline' : 'primary'} aria-label={`${k.evaluation ? 'Change score' : 'Add score'} for ${k.kra_title}`} onClick={() => start(k)}>
                                {k.evaluation ? 'Change score' : 'Add score'}
                            </Button>
                        </div>
                    </li>
                ))}
            </ul>
            <FormModal open={!!open} onClose={() => setOpen(null)} title={open?.kra_title || ''} description={open ? `${showEmployee ? `${open.employee_name}, ` : ''}${open.weightage}% of the total` : ''} saving={saving} submitLabel="Save score" onSubmit={save}>
                <div className="space-y-4">
                    {open?.target_description && <p className="whitespace-pre-line rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">Target: {open.target_description}</p>}
                    <FormField label="Score" htmlFor="kra_score" required hint="From 0 (not met) to 5 (far exceeded). Decimals such as 3.5 are fine.">
                        <input id="kra_score" type="number" min={0} max={5} step={0.1} required autoFocus className="form-input" value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })} />
                    </FormField>
                    <FormField label="Remarks" htmlFor="kra_remarks" hint="The employee can read this.">
                        <textarea id="kra_remarks" rows={4} className="form-textarea" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                    </FormField>
                </div>
            </FormModal>
        </SectionCard>
    );
};
