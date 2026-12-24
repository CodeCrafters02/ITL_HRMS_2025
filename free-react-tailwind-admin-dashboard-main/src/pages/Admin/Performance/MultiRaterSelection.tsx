import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, apiRequest, Avatar, Badge, Button, confirmDanger, EmptyState, FormField, Notice, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { Cycle, isFinished, LoadError, Loading, PeopleSplit, Person, PersonBar, PersonSelect, useFetch, usePeople } from '../../../components/Performance';

export interface Mapping {
    id: number;
    employee: number;
    reviewer: number;
    cycle: number;
    status: string;
    created_at: string;
    reviewer_name: string;
    reviewer_designation: string;
    employee_name: string;
    employee_designation: string;
    employee_department: string;
    cycle_name: string;
}
export const ReviewBadge = ({ status }: { status: string }) => <Badge tone={status === 'completed' ? 'success' : 'warning'}>{status === 'completed' ? 'Review sent' : 'Waiting'}</Badge>;
const URL = '/employee/multirater/';

const MultiRaterSelection = () => {
    usePage('Peer reviewers');
    const people = usePeople();
    const cycles = useFetch<Cycle[]>('/employee/appraisal-cycles/', []);
    const open = cycles.data.filter((c) => !isFinished(c));
    const [cycleId, setCycleId] = useState('');
    const maps = useFetch<Mapping[]>(cycleId ? `${URL}?cycle_id=${cycleId}` : '', []);
    const [person, setPerson] = useState<Person | null>(null);
    const [next, setNext] = useState<number | null>(null);
    const [busy, setBusy] = useState(0);
    const cycle = cycles.data.find((c) => String(c.id) === cycleId);
    useEffect(() => {
        if (!cycleId && open.length) setCycleId(String((open.find((c) => c.status === 'active') || open[0]).id));
    }, [cycleId, open]);
    useEffect(() => setNext(null), [person]);

    const mine = maps.data.filter((m) => m.employee === person?.id);
    const load = (id: number) => maps.data.filter((m) => m.reviewer === id).length;
    const peers = people.data.filter((p) => p.id !== person?.id && p.department === person?.department && !mine.some((m) => m.reviewer === p.id));

    const add = async () => {
        if (!person || !next) return;
        setBusy(-1);
        try {
            await apiRequest(URL, { method: 'POST', body: { employee: person.id, reviewer: next, cycle: Number(cycleId) } });
            notifySuccess('Reviewer added');
            setNext(null);
            maps.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The reviewer was not added');
        } finally {
            setBusy(0);
        }
    };
    const remove = async (m: Mapping) => {
        if (!(await confirmDanger(`Remove ${m.reviewer_name}?`, `They will no longer review ${m.employee_name} in this cycle.`, 'Remove reviewer'))) return;
        setBusy(m.id);
        try {
            await apiRequest(`${URL}${m.id}/`, { method: 'DELETE' });
            notifySuccess('Reviewer removed');
            maps.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The reviewer was not removed');
        } finally {
            setBusy(0);
        }
    };

    return (
        <AdminPage
            description="Choose which colleagues review each person in a cycle. Reviewers come from the same department."
            actions={
                open.length > 0 && (
                    <label className="mb-0 flex w-full items-center gap-2.5 text-sm font-semibold text-slate-700 sm:w-auto">
                        Cycle
                        <select className="form-select h-11 min-w-0 flex-1 sm:w-64" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
                            {open.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )
            }
        >
            {cycles.error ? (
                <SectionCard>
                    <LoadError message={cycles.error} onRetry={cycles.reload} />
                </SectionCard>
            ) : !cycles.loading && !open.length ? (
                <SectionCard>
                    <EmptyState
                        icon={<IconUsersGroup />}
                        title="No open cycle"
                        description="Peer reviewers belong to an appraisal cycle that has not finished."
                        action={
                            <Link to="/admin/performance/appraisal-cycles" className="font-bold text-brand hover:underline">
                                Go to appraisal cycles
                            </Link>
                        }
                    />
                </SectionCard>
            ) : (
                <>
                    {cycle && !cycle.peer_count && <Notice title="This cycle has no peer questions">Reviewers have nothing to answer until you add peer questions to {cycle.name}.</Notice>}
                    <PeopleSplit people={people} selected={person} onSelect={setPerson} purpose="choose their reviewers" aside={(p) => <span className="shrink-0 text-[13px] text-slate-600">{maps.data.filter((m) => m.employee === p.id).length || 'None'}</span>}>
                        {person && <PersonBar person={person} />}
                        {maps.error ? (
                            <SectionCard>
                                <LoadError message={maps.error} onRetry={maps.reload} />
                            </SectionCard>
                        ) : maps.loading && !maps.data.length ? (
                            <Loading />
                        ) : (
                            <SectionCard title="Reviewers" description={cycle?.name}>
                                {mine.length ? (
                                    <ul className="mb-6 divide-y divide-slate-100">
                                        {mine.map((m) => (
                                            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <Avatar name={m.reviewer_name} />
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-bold text-slate-900">{m.reviewer_name}</p>
                                                        <p className="text-[13px] text-slate-600">
                                                            {m.reviewer_designation || 'No designation'}, {load(m.reviewer)} {load(m.reviewer) === 1 ? 'review' : 'reviews'} in total
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2.5">
                                                    <ReviewBadge status={m.status} />
                                                    {m.status !== 'completed' && (
                                                        <Button size="sm" variant="outline-danger" loading={busy === m.id} aria-label={`Remove ${m.reviewer_name}`} onClick={() => remove(m)}>
                                                            Remove
                                                        </Button>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="mb-6 text-sm text-slate-600">Nobody has been chosen to review {person?.full_name} yet.</p>
                                )}
                                {peers.length ? (
                                    <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-end">
                                        <div className="flex-1">
                                            <FormField label="Add a reviewer" htmlFor="new_reviewer">
                                                <PersonSelect id="new_reviewer" people={peers} value={next} onChange={setNext} />
                                            </FormField>
                                        </div>
                                        <Button disabled={!next} loading={busy === -1} onClick={add}>
                                            Add reviewer
                                        </Button>
                                    </div>
                                ) : (
                                    <p className="border-t border-slate-100 pt-5 text-sm text-slate-600">No other colleagues in this department.</p>
                                )}
                            </SectionCard>
                        )}
                    </PeopleSplit>
                </>
            )}
        </AdminPage>
    );
};

export default MultiRaterSelection;
