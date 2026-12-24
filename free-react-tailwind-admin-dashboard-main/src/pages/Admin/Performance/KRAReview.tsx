import { useState } from 'react';
import IconListCheck from '../../../components/Icon/IconListCheck';
import { AdminPage, usePage } from '../../../components/Master';
import { PeopleSplit, Person, PersonBar, usePeople } from '../../../components/Performance';
import { KraScores } from '../../../components/Performance/KraScores';

const AdminKRAReview = () => {
    usePage('KRA scores');
    const people = usePeople();
    const [person, setPerson] = useState<Person | null>(null);
    return (
        <AdminPage description="Score how well each person met their key result areas. Scores feed their performance rating.">
            <PeopleSplit people={people} selected={person} onSelect={setPerson} purpose="score their KRAs">
                {person && (
                    <>
                        <PersonBar person={person} />
                        <KraScores key={person.id} path={`/employee/employee-kra/?employee_id=${person.id}`} emptyIcon={<IconListCheck />} emptyText="Assign KRAs to this person first, in Assign KRAs." />
                    </>
                )}
            </PeopleSplit>
        </AdminPage>
    );
};

export default AdminKRAReview;
