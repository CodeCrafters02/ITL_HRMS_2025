import { Link } from 'react-router-dom';
import IconMessageDots from '../../../components/Icon/IconMessageDots';
import { AdminPage, EditDelete, EmptyState, FormModal, masterButton, SectionCard, useCrud, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import { BLANK_NOTE, FeedbackCard, Note, NoteFields, noteForm, NoteForm } from '../../../components/Performance/FeedbackCard';

const FeedbackProvided = () => {
    usePage('Feedback given');
    const me = useFetch<{ id: number } | null>('/employee/employee-id/', null);
    const notes = useFetch<Note[]>(me.data ? `/employee/continuous-feedback/?sender=${me.data.id}` : '', []);
    const team = useFetch<{ id: number }[]>('/employee/continuous-feedback/my_reportees/', []);
    const crud = useCrud<Note, NoteForm>({ endpoint: '/employee/continuous-feedback/', blank: BLANK_NOTE, toForm: noteForm, noun: 'feedback', onSaved: notes.reload });
    const error = me.error || notes.error;
    const give = team.data.length > 0 && (
        <Link to="/employee/performance/manager-direct-feedback" className={masterButton('primary', 'md')}>
            Give feedback
        </Link>
    );
    return (
        <AdminPage description="Feedback you wrote to others. You can correct or delete it." actions={give}>
            <SectionCard flush title="Feedback">
                {error ? (
                    <LoadError message={error} onRetry={() => (me.reload(), notes.reload())} />
                ) : (me.loading || notes.loading) && !notes.data.length ? (
                    <div className="p-5">
                        <Loading />
                    </div>
                ) : notes.data.length ? (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {notes.data.map((n) => (
                            <FeedbackCard key={n.id} note={n} who={`To ${n.receiver_name}`}>
                                <EditDelete name={`your feedback to ${n.receiver_name}`} onEdit={() => crud.edit(n)} onDelete={() => crud.remove(n, `your feedback to ${n.receiver_name}`, 'They can no longer read it, and its rating no longer counts.')} />
                            </FeedbackCard>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconMessageDots />} title="You have not written feedback yet" description={give ? 'Tell someone in your team what went well, or what to change.' : 'Managers write feedback to their team here. To review a colleague, open Peer reviews.'} action={give || undefined} />
                )}
            </SectionCard>
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={`Feedback to ${crud.editing?.receiver_name || ''}`} saving={crud.saving} submitLabel="Save changes" onSubmit={() => crud.save({ ...crud.form, feedback_text: crud.form.feedback_text.trim() })}>
                <NoteFields form={crud.form} set={crud.set} />
            </FormModal>
        </AdminPage>
    );
};

export default FeedbackProvided;
