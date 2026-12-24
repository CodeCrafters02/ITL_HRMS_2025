import { useMemo, useState } from 'react';
import IconMessageDots from '../../../components/Icon/IconMessageDots';
import IconPlus from '../../../components/Icon/IconPlus';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, Button, EditDelete, EmptyState, FormModal, SectionCard, useCrud, usePage } from '../../../components/Master';
import { LoadError, Loading, PeopleSplit, Person, PersonBar, useFetch } from '../../../components/Performance';
import { BLANK_NOTE, FeedbackCard, Note, NoteFields, noteForm, NoteForm } from '../../../components/Performance/FeedbackCard';

const URL = '/employee/continuous-feedback/';

const ManagerDirectFeedback = () => {
    usePage('My team’s feedback');
    const me = useFetch<{ id: number } | null>('/employee/employee-id/', null);
    const team = useFetch<{ id: number; name: string; designation: string; department: string }[]>(`${URL}my_reportees/`, []);
    const people = useMemo<Person[]>(() => team.data.map((t) => ({ id: t.id, full_name: t.name, designation_name: t.designation, department_name: t.department })), [team.data]);
    const [person, setPerson] = useState<Person | null>(null);
    const notes = useFetch<Note[]>(person ? `${URL}?receiver=${person.id}` : '', []);
    const crud = useCrud<Note, NoteForm>({ endpoint: URL, blank: BLANK_NOTE, toForm: noteForm, noun: 'feedback', onSaved: notes.reload });
    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Give feedback
        </Button>
    );
    return (
        <AdminPage description="Write feedback to the people who report to you, and read what others shared about them.">
            {team.error || (!team.loading && !people.length) ? (
                <SectionCard>{team.error ? <LoadError message={team.error} onRetry={team.reload} /> : <EmptyState icon={<IconUsersGroup />} title="Nobody reports to you" description="This page is for managers. Your admin sets who reports to whom." />}</SectionCard>
            ) : (
                <PeopleSplit people={{ ...team, data: people }} selected={person} onSelect={setPerson} purpose="read and give feedback">
                    {person && <PersonBar person={person}>{add}</PersonBar>}
                    <SectionCard flush title="Feedback">
                        {notes.error ? (
                            <LoadError message={notes.error} onRetry={notes.reload} />
                        ) : notes.loading && !notes.data.length ? (
                            <div className="p-5">
                                <Loading />
                            </div>
                        ) : notes.data.length ? (
                            <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                {notes.data.map((n) => (
                                    <FeedbackCard key={n.id} note={n} who={n.sender === me.data?.id ? 'You' : n.sender === n.receiver ? `${n.sender_name} (own note)` : n.sender_name}>
                                        {n.sender === me.data?.id && <EditDelete name={`your feedback to ${n.receiver_name}`} onEdit={() => crud.edit(n)} onDelete={() => crud.remove(n, `your feedback to ${n.receiver_name}`, 'They can no longer read it, and its rating no longer counts.')} />}
                                    </FeedbackCard>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState icon={<IconMessageDots />} title="No feedback yet" description={`Be the first to write to ${person?.full_name}.`} />
                        )}
                    </SectionCard>
                </PeopleSplit>
            )}
            <FormModal
                open={crud.open}
                onClose={crud.close}
                size="lg"
                title={`Feedback to ${crud.editing?.receiver_name || person?.full_name || ''}`}
                saving={crud.saving}
                submitLabel={crud.editing ? 'Save changes' : 'Give feedback'}
                onSubmit={() => crud.save({ ...crud.form, feedback_text: crud.form.feedback_text.trim(), ...(crud.editing ? {} : { receiver: person?.id }) })}
            >
                <NoteFields form={crud.form} set={crud.set} />
            </FormModal>
        </AdminPage>
    );
};

export default ManagerDirectFeedback;
