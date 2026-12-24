import { useState } from 'react';
import { AdminPage, Badge, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, PeopleSplit, Person, PersonBar } from '../../../components/Performance';
import { DeadlineNotice, NoCycle, ReviewSheet, Target, useMyCycle, useTargets } from '../../../components/Performance/MyCycle';

const TEXT = {
    peer: { title: 'Peer reviews', description: 'Colleagues HR asked you to review. They see the answers. Only HR sees who wrote them.', none: 'No peer reviews for you', hint: 'HR chooses who reviews whom. When it is your turn, your colleagues appear here.' },
    manager: { title: 'Team reviews', description: 'Review the people who report to you. They can read your answers.', none: 'No team reviews for you', hint: 'People who report to you appear here when a cycle has questions for managers.' },
};

export const ReviewPeople = ({ role }: { role: 'peer' | 'manager' }) => {
    const text = TEXT[role];
    usePage(text.title);
    const mine = useMyCycle(role);
    const found = useTargets(mine.cycle);
    const [id, setId] = useState(0);
    const targets = (found.data?.targets || []).filter((t) => t.relation === role);
    const people: (Person & { target: Target })[] = targets.map((t) => ({ id: t.id, full_name: t.name, designation_name: t.designation, department_name: t.department, target: t }));
    const person = people.find((p) => p.id === id) || null;
    const done = targets.filter((t) => t.already_submitted).length;
    const error = mine.error || found.error;
    // Keep the open form on screen while the list refreshes after sending
    const loading = mine.loading || (found.loading && !found.data);
    return (
        <AdminPage description={`${text.description}${targets.length ? ` ${done} of ${targets.length} done.` : ''}`} actions={mine.picker || undefined}>
            {error ? (
                <SectionCard>
                    <LoadError message={error} onRetry={() => (mine.reload(), found.reload())} />
                </SectionCard>
            ) : loading ? (
                <Loading rows={5} />
            ) : !mine.cycle ? (
                <NoCycle />
            ) : !targets.length ? (
                <NoCycle title={text.none} description={text.hint} />
            ) : (
                <>
                    <DeadlineNotice mine={mine} />
                    <PeopleSplit people={{ data: people, loading: false, error: '', reload: found.reload }} selected={person} onSelect={(p) => setId(p?.id || 0)} purpose="write your review" aside={(p) => <Badge tone={p.target.already_submitted ? 'success' : 'warning'}>{p.target.already_submitted ? 'Done' : 'To do'}</Badge>}>
                        {person && (
                            <>
                                <PersonBar person={person} />
                                <ReviewSheet key={`${mine.cycle.id}-${person.id}`} mine={mine} target={person.target} onSent={found.reload} />
                            </>
                        )}
                    </PeopleSplit>
                </>
            )}
        </AdminPage>
    );
};
