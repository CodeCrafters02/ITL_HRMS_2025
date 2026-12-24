import IconListCheck from '../../../components/Icon/IconListCheck';
import { AdminPage, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import { KraScores } from '../../../components/Performance/KraScores';

const KRAReview = () => {
    usePage('Score KRAs');
    const me = useFetch<{ id: number } | null>('/employee/employee-id/', null);
    return (
        <AdminPage description="Score the KRAs of your team and of anyone you review. They can read the score and your remarks.">
            {me.error ? (
                <SectionCard>
                    <LoadError message={me.error} onRetry={me.reload} />
                </SectionCard>
            ) : me.data ? (
                <KraScores path="/employee/employee-kra/" showEmployee skip={me.data.id} emptyIcon={<IconListCheck />} emptyText="KRAs appear here when someone reports to you or your admin makes you their reviewer." />
            ) : (
                <Loading rows={4} />
            )}
        </AdminPage>
    );
};

export default KRAReview;
