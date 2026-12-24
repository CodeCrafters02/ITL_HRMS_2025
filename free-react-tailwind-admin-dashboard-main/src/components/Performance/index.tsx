import { Combobox } from '@headlessui/react';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import IconSearch from '../Icon/IconSearch';
import IconUsersGroup from '../Icon/IconUsersGroup';
import { apiRequest, Avatar, Badge, Button, EmptyState, FilterSelect, MASTER_CARD, MASTER_FOCUS, QueryParams, SearchInput, Tone } from '../Master';

export interface Person {
    id: number;
    full_name: string;
    employee_id?: string;
    department?: number | null;
    department_name?: string | null;
    designation_name?: string | null;
    photo?: string | null;
}
export interface Question {
    id: number;
    question_text: string;
    question_type: string;
    max_score: number | null;
    role_type?: string;
    rating_score?: number | string | null;
    comment?: string;
}
export interface Cycle {
    id: number;
    name: string;
    start_date: string;
    end_date: string;
    self_appraisal_deadline: string | null;
    manager_eval_deadline: string | null;
    peer_deadline: string | null;
    status: string;
    question_count: number;
    self_count: number;
    manager_count: number;
    peer_count: number;
    hr_count: number;
}

export const ROLE_LABELS: Record<string, string> = { self: 'Self appraisal', manager: 'Manager review', peer: 'Peer review', hr: 'HR appraisal' };
export const CYCLE_STATUS: Record<string, { label: string; tone: Tone }> = {
    draft: { label: 'Draft', tone: 'neutral' },
    active: { label: 'Open', tone: 'success' },
    completed: { label: 'Completed', tone: 'primary' },
    closed: { label: 'Completed', tone: 'primary' },
};
const EVALUATION_STATUS: Record<string, { label: string; tone: Tone }> = {
    draft: { label: 'Not submitted', tone: 'neutral' },
    self_pending: { label: 'Waiting for self appraisal', tone: 'warning' },
    submitted_self: { label: 'Self appraisal done', tone: 'info' },
    self_submitted: { label: 'Self appraisal done', tone: 'info' },
    manager_pending: { label: 'Waiting for manager', tone: 'warning' },
    submitted_manager: { label: 'Manager review done', tone: 'info' },
    completed: { label: 'Completed', tone: 'success' },
};
export const evaluationStatus = (s: string) => EVALUATION_STATUS[s]?.label ?? 'In progress';
export const EvaluationBadge = ({ status }: { status: string }) => <Badge tone={EVALUATION_STATUS[status]?.tone ?? 'neutral'}>{evaluationStatus(status)}</Badge>;
export const CycleBadge = ({ status }: { status: string }) => <Badge tone={CYCLE_STATUS[status]?.tone ?? 'neutral'}>{CYCLE_STATUS[status]?.label ?? status}</Badge>;
export const isFinished = (c: { status: string }) => c.status === 'completed' || c.status === 'closed';

export const CATEGORIES = [
    { value: 'appreciation', label: 'Appreciation' },
    { value: 'peer_recognition', label: 'Peer recognition' },
    { value: 'manager_coaching', label: 'Coaching' },
    { value: 'constructive', label: 'Constructive' },
    { value: 'goal_progress', label: 'Goal progress' },
];
export const VISIBILITY = [
    { value: 'private', label: 'Only the two of us and HR' },
    { value: 'team', label: 'Their manager too' },
];

/** Reads a whole list once and searches, sorts and pages it here, for endpoints that do not page. Everything read stays in `meta.all`. */
export const localList =
    <T,>(path: string, text: (row: T) => string, { params, match }: { params?: QueryParams; match?: (row: T, q: QueryParams) => boolean } = {}) =>
    async (q: QueryParams, signal: AbortSignal) => {
        const data = await apiRequest<any>(path, { signal, params });
        const all: T[] = Array.isArray(data) ? data : data?.results || [];
        const words = String(q.search || '').toLowerCase().split(/\s+/).filter(Boolean);
        const rows = all.filter((r) => (!match || match(r, q)) && words.every((w) => text(r).toLowerCase().includes(w)));
        const order = String(q.ordering || '');
        if (order) {
            const key = order.replace('-', '') as keyof T;
            const by = (r: T) => (r[key] ?? '') as string | number;
            rows.sort((a, b) => (typeof by(a) === 'number' && typeof by(b) === 'number' ? Number(by(a)) - Number(by(b)) : String(by(a)).localeCompare(String(by(b)), undefined, { numeric: true })) * (order[0] === '-' ? -1 : 1));
        }
        const size = Number(q.page_size) || 10;
        const last = Math.max(1, Math.ceil(rows.length / size));
        const start = (Math.min(Number(q.page) || 1, last) - 1) * size;
        return { results: rows.slice(start, start + size), count: rows.length, all, found: rows };
    };

/** One GET with loading, error and reload. An empty path waits. */
export function useFetch<T>(path: string, fallback: T) {
    const [data, setData] = useState<T>(fallback);
    const [failed, setFailed] = useState('');
    const [settled, setSettled] = useState('');
    const [key, setKey] = useState(0);
    const blank = useRef(fallback);
    const last = useRef(path);
    // Worked out while rendering, so a new path never shows as loaded before its request starts
    const token = `${key}|${path}`;
    const loading = !!path && settled !== token;
    useEffect(() => {
        const stop = new AbortController();
        if (last.current !== path) setData(blank.current);
        last.current = path;
        if (path)
            apiRequest<any>(path, { signal: stop.signal })
                .then((d) => {
                    if (stop.signal.aborted) return;
                    setData(Array.isArray(blank.current) && !Array.isArray(d) ? d?.results || [] : d);
                    setFailed('');
                    setSettled(token);
                })
                .catch((e) => {
                    if (stop.signal.aborted) return;
                    setFailed(e?.message || 'This could not be loaded.');
                    setSettled(token);
                });
        return () => stop.abort();
    }, [path, token]);
    const reload = useCallback(() => setKey((k) => k + 1), []);
    return { data, loading, error: loading ? '' : failed, reload };
}

export const usePeople = () => useFetch<Person[]>('/employee/all-employees-list/', []);

export const Loading = ({ rows = 3 }: { rows?: number }) => (
    <div className="space-y-3" role="status" aria-label="Loading">
        {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-100 motion-reduce:animate-none" />
        ))}
    </div>
);
export const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
    <EmptyState title="Could not load this" description={message} action={<Button variant="outline" onClick={onRetry}>Try again</Button>} />
);

interface SplitProps<P extends Person> {
    people: { data: P[]; loading: boolean; error: string; reload: () => void };
    selected: P | null;
    onSelect: (person: P | null) => void;
    /** Small status on the right of each name */
    aside?: (person: P) => ReactNode;
    /** What to do once a person is chosen, e.g. "score their KRAs" */
    purpose: string;
    children: ReactNode;
}
/** People on the left, the chosen person's work on the right. Phones show one at a time. */
export function PeopleSplit<P extends Person>({ people, selected, onSelect, aside, purpose, children }: SplitProps<P>) {
    const [search, setSearch] = useState('');
    const [dept, setDept] = useState('');
    const departments = useMemo(() => [...new Set(people.data.map((p) => p.department_name).filter(Boolean) as string[])].sort(), [people.data]);
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = people.data.filter((p) => (!dept || p.department_name === dept) && words.every((w) => `${p.full_name} ${p.employee_id} ${p.designation_name}`.toLowerCase().includes(w)));
    return (
        <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[330px_minmax(0,1fr)]">
            <section aria-label="Employees" className={`${MASTER_CARD} overflow-hidden lg:sticky lg:top-24 ${selected ? 'max-lg:hidden' : ''}`}>
                <div className="flex flex-wrap gap-2.5 border-b border-slate-100 p-4 [&>div]:!w-full [&_label]:!w-full [&_label]:!basis-full [&_select]:!w-full [&_select]:!max-w-none">
                    <SearchInput value={search} onChange={setSearch} placeholder="Search employees" />
                    {departments.length > 1 && <FilterSelect label="Department" allLabel="All departments" value={dept} onChange={setDept} options={departments.map((d) => ({ value: d, label: d }))} />}
                </div>
                {people.loading && !people.data.length ? (
                    <div className="p-4">
                        <Loading rows={6} />
                    </div>
                ) : people.error ? (
                    <LoadError message={people.error} onRetry={people.reload} />
                ) : !shown.length ? (
                    <p className="px-5 py-10 text-center text-sm text-slate-600">{people.data.length ? 'No employees match. Try another name.' : 'There are no active employees yet.'}</p>
                ) : (
                    <ul className="p-2 lg:max-h-[calc(100vh-17rem)] lg:overflow-y-auto">
                        {shown.map((p) => (
                            <li key={p.id}>
                                <button type="button" aria-pressed={selected?.id === p.id} onClick={() => onSelect(p)} className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${MASTER_FOCUS} ${selected?.id === p.id ? 'bg-brand/10' : 'hover:bg-slate-50'}`}>
                                    <Avatar name={p.full_name} src={p.photo} />
                                    <span className="min-w-0 flex-1">
                                        <span className={`block truncate text-sm font-bold ${selected?.id === p.id ? 'text-brand' : 'text-slate-900'}`}>{p.full_name}</span>
                                        <span className="block truncate text-[13px] text-slate-600">{p.designation_name || p.department_name || 'No designation'}</span>
                                    </span>
                                    {aside?.(p)}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <div className={`min-w-0 space-y-4 sm:space-y-6 ${selected ? '' : 'max-lg:hidden'}`}>
                {selected ? (
                    <>
                        <Button variant="secondary" className="lg:hidden" onClick={() => onSelect(null)}>
                            Back to employees
                        </Button>
                        {children}
                    </>
                ) : (
                    <div className={MASTER_CARD}>
                        <EmptyState icon={<IconUsersGroup />} title="Choose an employee" description={`Pick someone from the list to ${purpose}.`} />
                    </div>
                )}
            </div>
        </div>
    );
}

/** Name, role and department of the chosen person, with buttons on the right */
export const PersonBar = ({ person, children }: { person: Person; children?: ReactNode }) => (
    <section className={`${MASTER_CARD} flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5`}>
        <div className="flex min-w-0 items-center gap-3.5">
            <Avatar name={person.full_name} src={person.photo} />
            <div className="min-w-0">
                <h2 className="truncate text-lg font-extrabold tracking-tight text-slate-900">{person.full_name}</h2>
                <p className="truncate text-sm text-slate-600">{[person.designation_name, person.department_name].filter(Boolean).join(', ') || 'No designation or department'}</p>
            </div>
        </div>
        {children && <div className="flex shrink-0 flex-wrap items-center gap-2.5 max-sm:[&>button]:flex-1">{children}</div>}
    </section>
);

/** Searchable choice of one person */
export function PersonSelect({ id, people, value, onChange, placeholder = 'Search by name', required }: { id: string; people: Person[]; value: number | null; onChange: (id: number | null) => void; placeholder?: string; required?: boolean }) {
    const [query, setQuery] = useState('');
    const chosen = people.find((p) => p.id === value) || null;
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = people.filter((p) => words.every((w) => `${p.full_name} ${p.designation_name} ${p.department_name}`.toLowerCase().includes(w))).slice(0, 50);
    return (
        <Combobox value={chosen} onChange={(p: Person | null) => onChange(p?.id ?? null)} nullable>
            <div className="relative">
                <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Combobox.Input id={id} required={required} autoComplete="off" className="form-input !pl-10" placeholder={placeholder} displayValue={(p: Person | null) => p?.full_name || ''} onChange={(e) => setQuery(e.target.value)} onFocus={(e) => e.target.select()} />
                <Combobox.Button className="absolute inset-y-0 right-0 w-11 rounded-r-xl text-slate-500" aria-label="Show people">
                    <svg className="mx-auto h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </Combobox.Button>
                <Combobox.Options className="absolute z-20 mt-1.5 max-h-60 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl focus:outline-none">
                    {!shown.length && <p className="px-3 py-3 text-sm text-slate-600">Nobody matches</p>}
                    {shown.map((p) => (
                        <Combobox.Option key={p.id} value={p} className={({ active }) => `cursor-pointer rounded-xl px-3 py-2 ${active ? 'bg-brand/10' : ''}`}>
                            <span className="block text-sm font-semibold text-slate-900">{p.full_name}</span>
                            <span className="block text-[13px] text-slate-600">{[p.designation_name, p.department_name].filter(Boolean).join(', ')}</span>
                        </Combobox.Option>
                    ))}
                </Combobox.Options>
            </div>
        </Combobox>
    );
}

export const num = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? null : Number(v));

/** A rating out of five as text and a bar */
export const Score = ({ value, max = 5, empty = 'Not rated' }: { value: number | string | null | undefined; max?: number; empty?: string }) => {
    const n = num(value);
    if (n === null) return <span className="text-[13px] text-slate-600">{empty}</span>;
    return (
        <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
            </span>
            <span className="text-sm tabular-nums text-slate-600">
                <b className="font-bold text-slate-900">{+n.toFixed(2)}</b> of {max}
            </span>
        </span>
    );
};

export const ProgressBar = ({ value, label, over }: { value: number; label: string; over?: boolean }) => (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full ${over ? 'bg-rose-500' : 'bg-brand'}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
);

export const answerText = (q: Pick<Question, 'question_type' | 'max_score' | 'rating_score'>) => {
    const n = num(q.rating_score);
    return n === null ? 'Not answered' : q.question_type === 'yes_no' ? (n ? 'Yes' : 'No') : `${n} of ${q.max_score || 5}`;
};

/** Number or yes/no buttons for one question */
export const RatingInput = ({ name, legend, yesNo, max = 5, value, onChange }: { name: string; legend: string; yesNo?: boolean; max?: number; value: number | null; onChange: (value: number) => void }) => (
    <fieldset>
        <legend className="sr-only">{legend}</legend>
        <div className="flex flex-wrap gap-2">
            {(yesNo ? [1, 0] : Array.from({ length: max }, (_, i) => i + 1)).map((n) => (
                <label key={n} className={`mb-0 inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-bold transition-colors focus-within:ring-4 focus-within:ring-brand/25 ${value === n ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand/60'}`}>
                    <input type="radio" className="sr-only" name={name} checked={value === n} onChange={() => onChange(n)} />
                    {yesNo ? (n ? 'Yes' : 'No') : n}
                </label>
            ))}
        </div>
        {!yesNo && (
            <p className="mt-1.5 text-[13px] text-slate-600">
                1 is the lowest, {max} the highest
            </p>
        )}
    </fieldset>
);

type Answers = { question_id: number; rating_score: number | null; comment: string }[];
interface QuestionFormProps {
    questions: Question[];
    submitLabel: string;
    /** Return true when saved */
    onSubmit: (answers: Answers) => Promise<unknown>;
    onDraft?: (answers: Answers) => Promise<unknown>;
}
/** All questions of one review, answered on one page. Unanswered ones are pointed out before sending. */
export const QuestionForm = ({ questions, submitLabel, onSubmit, onDraft }: QuestionFormProps) => {
    const start = () => Object.fromEntries(questions.map((q) => [q.id, { rating: num(q.rating_score), comment: q.comment || '' }]));
    const [values, setValues] = useState<Record<number, { rating: number | null; comment: string }>>(start);
    const [missing, setMissing] = useState(false);
    const [busy, setBusy] = useState('');
    const set = (id: number, part: Partial<{ rating: number; comment: string }>) => setValues((v) => ({ ...v, [id]: { ...v[id], ...part } }));
    const answers = (): Answers => questions.map((q) => ({ question_id: q.id, rating_score: values[q.id]?.rating ?? null, comment: values[q.id]?.comment.trim() || '' }));
    const done = questions.filter((q) => values[q.id]?.rating != null).length;
    const run = async (kind: string, action: (a: Answers) => Promise<unknown>) => {
        setBusy(kind);
        await action(answers());
        setBusy('');
    };
    const send = () => {
        if (done === questions.length) return run('submit', onSubmit);
        setMissing(true);
        document.getElementById(`question-${questions.find((q) => values[q.id]?.rating == null)?.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    return (
        <section className={`${MASTER_CARD} overflow-clip max-sm:mb-20`}>
            <ol className="divide-y divide-slate-100">
                {questions.map((q, i) => {
                    const lacking = missing && values[q.id]?.rating == null;
                    return (
                        <li key={q.id} id={`question-${q.id}`} className={`space-y-4 p-5 sm:p-6 ${lacking ? 'bg-rose-50/60' : ''}`}>
                            <p className="max-w-3xl text-pretty text-[15px] font-bold text-slate-900">
                                {i + 1}. {q.question_text}
                            </p>
                            <RatingInput name={`q-${q.id}`} legend={q.question_text} yesNo={q.question_type === 'yes_no'} max={q.max_score || 5} value={values[q.id]?.rating ?? null} onChange={(rating) => set(q.id, { rating })} />
                            {lacking && (
                                <p role="alert" className="text-[13px] font-semibold text-rose-700">
                                    Choose an answer
                                </p>
                            )}
                            <div>
                                <label htmlFor={`comment-${q.id}`} className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                                    Comment (optional)
                                </label>
                                <textarea id={`comment-${q.id}`} rows={2} className="form-textarea" value={values[q.id]?.comment ?? ''} onChange={(e) => set(q.id, { comment: e.target.value })} />
                            </div>
                        </li>
                    );
                })}
            </ol>
            {/* Room on the right for the floating Chat button; on phones the bar ends above it */}
            <div className="flex flex-col gap-3 border-t border-slate-100 bg-white p-4 sm:sticky sm:bottom-0 sm:min-h-[88px] sm:flex-row sm:items-center sm:justify-between sm:pl-6 sm:pr-40">
                <p className="text-sm text-slate-600" aria-live="polite">
                    {done} of {questions.length} answered
                </p>
                <div className="flex gap-2.5 max-sm:[&>button]:flex-1">
                    {onDraft && (
                        <Button variant="secondary" disabled={!!busy} loading={busy === 'draft'} onClick={() => run('draft', onDraft)}>
                            Save draft
                        </Button>
                    )}
                    <Button disabled={!!busy} loading={busy === 'submit'} onClick={send}>
                        {submitLabel}
                    </Button>
                </div>
            </div>
        </section>
    );
};

/** Questions with the answers that were given */
export const AnswerList = ({ answers }: { answers: Question[] }) => (
    <ol className="divide-y divide-slate-100">
        {answers.map((a, i) => (
            <li key={a.id ?? i} className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:justify-between sm:gap-6">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{a.question_text}</p>
                    {a.comment && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.comment}</p>}
                </div>
                <p className="shrink-0 text-sm font-bold text-slate-900">{answerText(a)}</p>
            </li>
        ))}
    </ol>
);

/** An ISO time as the value of a datetime-local field, in this browser's time zone */
export const toInput = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const fromInput = (value: string) => (value ? new Date(value).toISOString() : null);
export const formatDateTime = (iso?: string | null) => {
    if (!iso) return 'Not set';
    const d = new Date(iso.replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};
export const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
