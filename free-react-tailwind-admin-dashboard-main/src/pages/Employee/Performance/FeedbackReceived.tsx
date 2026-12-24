import { useState } from 'react';
import IconMessageDots from '../../../components/Icon/IconMessageDots';
import { AdminPage, apiRequest, Button, EmptyState, FilterSelect, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { CATEGORIES, LoadError, Loading, useFetch } from '../../../components/Performance';
import { FeedbackCard, Note } from '../../../components/Performance/FeedbackCard';

const FeedbackReceived = () => {
    usePage('Feedback received');
    const { data, loading, error, reload } = useFetch<Note[]>('/employee/continuous-feedback/?mine=true', []);
    const [category, setCategory] = useState('');
    const [busy, setBusy] = useState(0);
    const rows = data.filter((n) => !category || n.category === category).sort((a, b) => Number(a.acknowledged) - Number(b.acknowledged) || (a.created_at < b.created_at ? 1 : -1));
    const rated = data.filter((n) => n.rating);
    const unread = data.filter((n) => !n.acknowledged).length;
    const read = async (n: Note) => {
        setBusy(n.id);
        try {
            await apiRequest(`/employee/continuous-feedback/${n.id}/`, { method: 'PATCH', body: { acknowledged: true } });
            notifySuccess('Marked as read');
            reload();
        } catch (e: any) {
            notifyError(e?.message, 'It was not saved');
        } finally {
            setBusy(0);
        }
    };
    return (
        <AdminPage
            description="What your manager, colleagues and HR wrote to you."
            stats={[
                { label: 'Received', value: loading ? undefined : data.length },
                { label: 'Not read yet', value: loading ? undefined : unread },
                { label: 'Average rating', value: loading ? undefined : rated.length ? (rated.reduce((s, n) => s + n.rating!, 0) / rated.length).toFixed(1) : 'None yet', sub: rated.length ? 'of 5' : undefined },
            ]}
        >
            <SectionCard flush title="Feedback" action={data.length > 0 && <FilterSelect label="Type" allLabel="All types" value={category} onChange={setCategory} options={CATEGORIES} />}>
                {error ? (
                    <LoadError message={error} onRetry={reload} />
                ) : loading && !data.length ? (
                    <div className="p-5">
                        <Loading />
                    </div>
                ) : rows.length ? (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {rows.map((n) => (
                            <FeedbackCard key={n.id} note={n} who={n.sender_name}>
                                {!n.acknowledged && (
                                    <Button size="sm" variant="outline" loading={busy === n.id} aria-label={`Mark the feedback from ${n.sender_name} as read`} onClick={() => read(n)}>
                                        Mark as read
                                    </Button>
                                )}
                            </FeedbackCard>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconMessageDots />} title={data.length ? 'None of this type' : 'No feedback yet'} description={data.length ? 'Choose another type to see more.' : 'Feedback people write to you appears here.'} />
                )}
            </SectionCard>
        </AdminPage>
    );
};

export default FeedbackReceived;
