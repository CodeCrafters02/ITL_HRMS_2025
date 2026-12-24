import { useState } from 'react';
import IconMessageDots from '../../../components/Icon/IconMessageDots';
import IconPlus from '../../../components/Icon/IconPlus';
import { AdminPage, Button, EditDelete, EmptyState, FilterSelect, FormModal, SectionCard, useCrud, usePage } from '../../../components/Master';
import { CATEGORIES, LoadError, Loading, PeopleSplit, Person, PersonBar, useFetch, usePeople } from '../../../components/Performance';
import { BLANK_NOTE, FeedbackCard, Note, NoteFields, noteForm, NoteForm } from '../../../components/Performance/FeedbackCard';

const URL = '/employee/continuous-feedback/';

const TrackFeedback = () => {
    usePage('Feedback');
    const people = usePeople();
    const [person, setPerson] = useState<Person | null>(null);
    const [category, setCategory] = useState('');
    const notes = useFetch<Note[]>(person ? `${URL}?receiver=${person.id}` : '', []);
    const crud = useCrud<Note, NoteForm>({ endpoint: URL, blank: BLANK_NOTE, toForm: noteForm, noun: 'feedback', onSaved: notes.reload });
    const shown = notes.data.filter((n) => !category || n.category === category);
    const rated = notes.data.filter((n) => n.rating);
    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Give feedback
        </Button>
    );
    return (
        <AdminPage description="Feedback people have received through the year, from colleagues, managers and HR.">
            <PeopleSplit people={people} selected={person} onSelect={setPerson} purpose="read or give feedback">
                {person && <PersonBar person={person}>{add}</PersonBar>}
                {notes.error ? (
                    <SectionCard>
                        <LoadError message={notes.error} onRetry={notes.reload} />
                    </SectionCard>
                ) : notes.loading && !notes.data.length ? (
                    <Loading rows={4} />
                ) : (
                    <SectionCard
                        flush
                        title="Feedback received"
                        description={`${notes.data.length} in total${rated.length ? `, average rating ${(rated.reduce((s, n) => s + n.rating!, 0) / rated.length).toFixed(1)} of 5` : ''}`}
                        action={notes.data.length > 0 && <FilterSelect label="Type" allLabel="All types" value={category} onChange={setCategory} options={CATEGORIES} />}
                    >
                        {shown.length ? (
                            <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                {shown.map((n) => (
                                    <FeedbackCard key={n.id} note={n} who={n.sender_name}>
                                        <EditDelete name={`feedback from ${n.sender_name}`} onEdit={() => crud.edit(n)} onDelete={() => crud.remove(n, 'this feedback')} />
                                    </FeedbackCard>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState icon={<IconMessageDots />} title={notes.data.length ? 'None of this type' : 'No feedback yet'} description={notes.data.length ? 'Choose another type.' : `Be the first to tell ${person?.full_name} how they are doing.`} />
                        )}
                    </SectionCard>
                )}
            </PeopleSplit>
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={crud.editing ? 'Edit feedback' : `Feedback for ${person?.full_name}`} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Send feedback'} onSubmit={() => crud.save({ ...crud.form, feedback_text: crud.form.feedback_text.trim(), ...(crud.editing ? {} : { receiver: person?.id }) })}>
                <NoteFields form={crud.form} set={crud.set} />
            </FormModal>
        </AdminPage>
    );
};

export default TrackFeedback;
