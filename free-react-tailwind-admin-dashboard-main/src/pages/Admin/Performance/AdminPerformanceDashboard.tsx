import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import IconAward from '../../../components/Icon/IconAward';
import IconHelpCircle from '../../../components/Icon/IconHelpCircle';
import IconInfoTriangle from '../../../components/Icon/IconInfoTriangle';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, Button, Column, FilterSelect, Identity, Pagination, DataTable, SearchInput, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, Score, useFetch } from '../../../components/Performance';
import { BOXES, boxOf, NineBox } from '../../../components/Performance/NineBox';

type Row = { id: number; name: string; designation: string; department: string; performance: string; potential: string; performanceScore: number; potentialScore: number; has_scores: boolean };
type Data = { employees: Row[]; departments: string[]; designations: string[] };

const AdminPerformanceDashboard = () => {
    usePage('Performance');
    const navigate = useNavigate();
    const { data, loading, error, reload } = useFetch<Data>('/employee/performance-dashboard/', { employees: [], departments: [], designations: [] });
    const [box, setBox] = useState('');
    const [search, setSearch] = useState('');
    const [dept, setDept] = useState('');
    const [desig, setDesig] = useState('');
    const [page, setPage] = useState(1);
    const [size, setSize] = useState(10);
    const pick = <V,>(set: (v: V) => void) => (v: V) => {
        set(v);
        setPage(1);
    };

    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const people = data.employees.filter((e) => (!dept || e.department === dept) && (!desig || e.designation === desig) && words.every((w) => `${e.name} ${e.designation}`.toLowerCase().includes(w)));
    const rated = people.filter((e) => e.has_scores);
    const counts: Record<string, number> = {};
    rated.forEach((e) => (counts[boxOf(e.performance, e.potential)] = (counts[boxOf(e.performance, e.potential)] || 0) + 1));
    const shown = (box === 'none' ? people.filter((e) => !e.has_scores) : box ? rated.filter((e) => boxOf(e.performance, e.potential) === box) : people).sort((a, b) => b.performanceScore + b.potentialScore - a.performanceScore - a.potentialScore);
    const toggle = (key: string) => pick(setBox)(box === key ? '' : key);
    const value = (n: number) => (loading && !data.employees.length ? undefined : n);

    const columns: Column<Row>[] = [
        { key: 'name', header: 'Employee', render: (e) => <Identity name={e.name} secondary={[e.designation, e.department].filter(Boolean).join(', ')} /> },
        { key: 'performance', header: 'Performance', render: (e) => <Score value={e.has_scores ? e.performanceScore / 20 : null} /> },
        { key: 'potential', header: 'Potential', render: (e) => <Score value={e.has_scores ? e.potentialScore / 20 : null} /> },
        { key: 'box', header: 'Group', hideBelow: '2xl', render: (e) => (e.has_scores ? BOXES[boxOf(e.performance, e.potential)].name : 'Not rated yet') },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (e) => (
                <Button size="sm" variant="outline" aria-label={`Open the profile of ${e.name}`} onClick={() => navigate(`/admin/performance/search-profile?id=${e.id}`)}>
                    Open profile
                </Button>
            ),
        },
    ];

    return (
        <AdminPage
            description="Where everyone stands, from their KRA scores, appraisals, feedback and skills."
            stats={[
                { label: 'Rated', value: value(rated.length), sub: `of ${data.employees.length} employees`, icon: <IconUsersGroup />, onClick: () => toggle(''), active: false },
                { label: 'Star performers', value: value(counts['high-high'] || 0), sub: 'Strong on both', icon: <IconAward />, tone: 'success', onClick: () => toggle('high-high'), active: box === 'high-high' },
                { label: 'At risk', value: value(counts['low-low'] || 0), sub: 'Needs support', icon: <IconInfoTriangle />, tone: 'danger', onClick: () => toggle('low-low'), active: box === 'low-low' },
                { label: 'Not rated yet', value: value(people.length - rated.length), sub: 'No scores recorded', icon: <IconHelpCircle />, tone: 'neutral', onClick: () => toggle('none'), active: box === 'none' },
            ]}
        >
            {error ? (
                <SectionCard>
                    <LoadError message={error} onRetry={reload} />
                </SectionCard>
            ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 sm:gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                    <SectionCard title="Performance and potential" description="Choose a group to see who is in it.">
                        {loading && !data.employees.length ? <Loading rows={4} /> : <NineBox counts={counts} active={box} onPick={toggle} />}
                        {BOXES[box] && <p className="mt-4 text-pretty rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">{BOXES[box].hint}</p>}
                    </SectionCard>
                    <SectionCard title={box === 'none' ? 'Not rated yet' : BOXES[box]?.name || 'Everyone'} description={`${shown.length} ${shown.length === 1 ? 'employee' : 'employees'}`} flush action={box && <Button size="sm" variant="ghost" onClick={() => toggle(box)}>Show everyone</Button>}>
                        <div className="flex flex-wrap gap-2.5 px-4 pb-4 sm:px-6">
                            <SearchInput value={search} onChange={pick(setSearch)} placeholder="Search name or designation" />
                            <FilterSelect label="Department" allLabel="All departments" value={dept} onChange={pick(setDept)} options={data.departments.map((d) => ({ value: d, label: d }))} />
                            <FilterSelect label="Designation" allLabel="All designations" value={desig} onChange={pick(setDesig)} options={data.designations.map((d) => ({ value: d, label: d }))} />
                        </div>
                        <DataTable columns={columns} rows={shown.slice((page - 1) * size, page * size)} rowKey={(e) => e.id} loading={loading} emptyIcon={<IconUsersGroup />} emptyTitle="Nobody here" emptyDescription={data.employees.length ? 'Choose another group or clear the filters.' : 'Employees appear here once they are added in HR management.'} />
                        <Pagination page={page} pageSize={size} total={shown.length} onPageChange={setPage} onPageSizeChange={pick(setSize)} noun="employees" />
                    </SectionCard>
                </div>
            )}
        </AdminPage>
    );
};

export default AdminPerformanceDashboard;
