import { ReactNode, useState } from 'react';
import { Badge, DateRangeFilter, EmptyState, formatDate, SectionCard, Segmented } from '../Master';
import IconAward from '../Icon/IconAward';
import IconClipboardText from '../Icon/IconClipboardText';
import IconListCheck from '../Icon/IconListCheck';
import IconMessageDots from '../Icon/IconMessageDots';
import { AnswerList, EvaluationBadge, LoadError, Loading, Person, PersonBar, ProgressBar, Question, ROLE_LABELS, Score, useFetch } from '.';
import { categoryLabel } from './FeedbackCard';
import { BOXES, boxOf, NineBox } from './NineBox';

type Part = { score: number | null; weight: number; items: Record<string, any>[] };
interface Profile {
    employee_details: Person & { reporting_manager_name?: string | null };
    kras: { id: number; kra_name: string; weightage: number; target_description: string; created_at: string }[];
    skills: { id: number; skill_name: string; category: string; proficiency_level: string; source: string }[];
    certificates: { id: number; certificate_name: string; course_name: string | null; issuing_authority: string; certificate_file: string | null; issue_date: string; expiry_date: string | null; status: string }[];
    evaluations: { id: number; cycle_name: string; cycle_start: string; cycle_end: string; self_rating: number | null; manager_rating: number | null; final_rating: number | null; status: string; answers: Question[] }[];
    feedbacks: { id: number; feedback_type: string; feedback_text: string; rating: number | null; given_by_name: string | null; created_at: string }[];
    nine_box: { has_scores: boolean; performance_score: number; potential_score: number; performance_label: string; potential_label: string; perf_breakdown: Record<string, Part>; pot_breakdown: Record<string, Part> };
}
const PARTS: Record<string, string> = {
    kra: 'KRA scores',
    appraisal: 'Appraisals by manager or HR',
    feedback: 'Feedback ratings from others',
    skills: 'Skills',
    self_appraisal: 'Self appraisal',
    self_feedback: 'Own notes',
    manager_feedback: 'Feedback from the manager',
    kra_review: 'KRA scores',
};
type Tab = 'overview' | 'kras' | 'skills' | 'appraisals' | 'feedback';

const Breakdown = ({ title, score, parts }: { title: string; score: number | null; parts: Record<string, Part> }) => (
    <SectionCard title={title} action={<Score value={score} />} description="Parts without a score are left out of the average.">
        <ul className="space-y-4">
            {Object.entries(parts).map(([key, p]) => (
                <li key={key}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-4 text-sm">
                        <span className="font-semibold text-slate-900">
                            {PARTS[key] || key} <span className="font-normal text-slate-600">({p.weight}%)</span>
                        </span>
                        <span className="shrink-0 font-bold tabular-nums text-slate-900">{p.score === null ? <span className="font-normal text-slate-600">No score</span> : p.score}</span>
                    </div>
                    <ProgressBar value={((p.score || 0) / 5) * 100} label={PARTS[key] || key} />
                </li>
            ))}
        </ul>
    </SectionCard>
);

export const ProfileView = ({ id, actions }: { id: number; actions?: ReactNode }) => {
    const [range, setRange] = useState({ from_date: '', to_date: '' });
    const [tab, setTab] = useState<Tab>('overview');
    const { data, loading, error, reload } = useFetch<Profile | null>(`/employee/performance-profile/${id}/?start_date=${range.from_date}&end_date=${range.to_date}`, null);
    const [kept, setKept] = useState<Profile | null>(null);
    if (data && data !== kept) setKept(data);
    if (error)
        return (
            <SectionCard>
                <LoadError message={error} onRetry={reload} />
            </SectionCard>
        );
    const p = data || kept;
    if (!p) return <Loading rows={5} />;
    const box = p.nine_box;
    const key = box.has_scores ? boxOf(box.performance_label, box.potential_label) : '';
    const kraScore = (title: string) => box.perf_breakdown.kra.items.find((i) => i.title === title);
    const empty = (icon: ReactNode, title: string, description: string) => <EmptyState icon={icon} title={title} description={range.from_date || range.to_date ? 'Nothing in these dates. Change or clear them.' : description} />;

    return (
        <div className={`space-y-4 sm:space-y-6 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
            <PersonBar person={p.employee_details}>{actions}</PersonBar>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="max-w-full overflow-x-auto">
                    <Segmented<Tab>
                        label="Part of the profile"
                        value={tab}
                        onChange={setTab}
                        options={[
                            { value: 'overview', label: 'Overview' },
                            { value: 'kras', label: 'KRAs' },
                            { value: 'skills', label: 'Skills' },
                            { value: 'appraisals', label: 'Appraisals' },
                            { value: 'feedback', label: 'Feedback' },
                        ]}
                    />
                </div>
                {['kras', 'appraisals', 'feedback'].includes(tab) && <DateRangeFilter from={range.from_date} to={range.to_date} onChange={(k, v) => setRange((r) => ({ ...r, [k]: v }))} />}
            </div>

            {tab === 'overview' && (
                <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                    <SectionCard title={key ? BOXES[key].name : 'Not rated yet'} description={key ? BOXES[key].hint : 'A position appears once there is a KRA score, an appraisal, feedback or a skill.'} className="xl:row-span-2">
                        <NineBox active={key} />
                    </SectionCard>
                    <Breakdown title="Performance" score={box.has_scores ? box.performance_score : null} parts={box.perf_breakdown} />
                    <Breakdown title="Potential" score={box.has_scores ? box.potential_score : null} parts={box.pot_breakdown} />
                </div>
            )}

            {tab === 'kras' && (
                <SectionCard flush title="Key result areas" description={`${p.kras.reduce((s, k) => s + k.weightage, 0)}% of 100% assigned`}>
                    {p.kras.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {p.kras.map((k) => (
                                <li key={k.id} className="flex flex-col gap-2 p-5 sm:flex-row sm:justify-between sm:gap-6 sm:px-6">
                                    <div className="min-w-0">
                                        <p className="font-bold text-slate-900">{k.kra_name}</p>
                                        <p className="text-sm text-slate-600">
                                            {k.weightage}% of the total, given on {formatDate(k.created_at)}
                                        </p>
                                        {k.target_description && <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">Target: {k.target_description}</p>}
                                        {kraScore(k.kra_name)?.remarks && <p className="mt-1.5 text-sm text-slate-700">Remarks: {kraScore(k.kra_name)!.remarks}</p>}
                                    </div>
                                    <Score value={kraScore(k.kra_name)?.score} empty="Not scored" />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        empty(<IconListCheck />, 'No KRAs assigned', 'Assigned key result areas appear here.')
                    )}
                </SectionCard>
            )}

            {tab === 'skills' && (
                <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                    <SectionCard title="Skills" description="Added by hand or proven by a certificate.">
                        {p.skills.length ? (
                            <ul className="divide-y divide-slate-100">
                                {p.skills.map((s) => (
                                    <li key={s.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-0">
                                            <p className="text-sm font-bold text-slate-900">{s.skill_name}</p>
                                            <p className="text-[13px] text-slate-600">{s.source === 'certificate' ? 'From a certificate' : s.category || 'Skill'}</p>
                                        </div>
                                        <Badge tone="primary">{s.proficiency_level.charAt(0).toUpperCase() + s.proficiency_level.slice(1)}</Badge>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState icon={<IconAward />} title="No skills yet" description="Finishing a course with a certificate adds its skill here." />
                        )}
                    </SectionCard>
                    <SectionCard title="Certificates">
                        {p.certificates.length ? (
                            <ul className="divide-y divide-slate-100">
                                {p.certificates.map((c) => (
                                    <li key={c.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-0">
                                            <p className="text-sm font-bold text-slate-900">{c.certificate_name || c.course_name}</p>
                                            <p className="text-[13px] text-slate-600">
                                                {c.issuing_authority ? `${c.issuing_authority}, ` : ''}
                                                {formatDate(c.issue_date)}
                                                {c.expiry_date ? `, valid until ${formatDate(c.expiry_date)}` : ''}
                                            </p>
                                        </div>
                                        {c.certificate_file && (
                                            <a href={c.certificate_file} target="_blank" rel="noreferrer" className="shrink-0 text-sm font-bold text-brand hover:underline" aria-label={`Open certificate ${c.certificate_name}`}>
                                                Open
                                            </a>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState icon={<IconAward />} title="No certificates yet" description="Certificates from courses and uploads appear here." />
                        )}
                    </SectionCard>
                </div>
            )}

            {tab === 'appraisals' &&
                (p.evaluations.length ? (
                    p.evaluations.map((e) => <AppraisalCard key={e.id} evaluation={e} />)
                ) : (
                    <SectionCard>{empty(<IconClipboardText />, 'No appraisals yet', 'Appraisals appear here once a cycle has started and someone has answered.')}</SectionCard>
                ))}

            {tab === 'feedback' && (
                <SectionCard flush title="Feedback received">
                    {p.feedbacks.length ? (
                        <ul className="divide-y divide-slate-100 border-t border-slate-100">
                            {p.feedbacks.map((f) => (
                                <li key={f.id} className="p-5 sm:px-6">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-sm text-slate-600">
                                            <b className="font-bold text-slate-900">{f.given_by_name || 'System'}</b> on {formatDate(f.created_at.replace(' ', 'T'))}
                                        </p>
                                        <Badge tone="primary">{categoryLabel(f.feedback_type.toLowerCase().replace(/ /g, '_'), f.feedback_type)}</Badge>
                                    </div>
                                    <p className="mt-2 max-w-3xl whitespace-pre-line text-pretty text-[15px] text-slate-800">{f.feedback_text}</p>
                                    {f.rating && <p className="mt-1.5 text-[13px] text-slate-600">Rated {f.rating} of 5</p>}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        empty(<IconMessageDots />, 'No feedback yet', 'Feedback from colleagues, managers and HR appears here.')
                    )}
                </SectionCard>
            )}
        </div>
    );
};

/** One cycle: ratings on top, answers per reviewer below */
export const AppraisalCard = ({ evaluation: e }: { evaluation: { cycle_name: string; cycle_start?: string; cycle_end?: string; self_rating: number | null; manager_rating: number | null; final_rating: number | null; status: string; answers: Question[] } }) => (
    <SectionCard title={e.cycle_name} description={e.cycle_start && `${formatDate(e.cycle_start)} to ${formatDate(e.cycle_end)}`} action={<EvaluationBadge status={e.status} />}>
        <dl className="grid gap-3 sm:grid-cols-3">
            {(
                [
                    ['Self', e.self_rating],
                    ['Manager', e.manager_rating],
                    ['Final', e.final_rating],
                ] as const
            ).map(([label, v]) => (
                <div key={label} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                    <dt className="text-sm font-semibold text-slate-700">{label}</dt>
                    <dd>
                        <Score value={v} />
                    </dd>
                </div>
            ))}
        </dl>
        {Object.keys(ROLE_LABELS)
            .filter((role) => e.answers.some((a) => a.role_type === role))
            .map((role) => (
                <details key={role} className="group mt-4 border-t border-slate-100 pt-4">
                    <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl text-sm font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
                        {ROLE_LABELS[role]}
                        <span className="text-brand">
                            <span className="group-open:hidden">Show answers</span>
                            <span className="hidden group-open:inline">Hide answers</span>
                        </span>
                    </summary>
                    <div className="pt-3">
                        <AnswerList answers={e.answers.filter((a) => a.role_type === role)} />
                    </div>
                </details>
            ))}
    </SectionCard>
);
