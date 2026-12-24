import { useState } from 'react';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { fetchMyReportees, Reportee } from '../Employee/Reportees/api';
import { OutOfOfficeNote, presenceBadgeClass, presenceText } from '../../utils/teamsPresence';
import { AdminPage, Avatar, Badge, Column, DetailGrid, Identity, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';

const Presence = ({ r }: { r: Reportee }) => <span className={`badge ${presenceBadgeClass(r.teams_presence?.teams_key, r.status)}`}>{presenceText(r.teams_presence, r.status)}</span>;
const CheckedIn = ({ r }: { r: Reportee }) => (
    <Badge tone={r.is_checked_in ? 'success' : 'neutral'} dot>
        {r.is_checked_in ? 'Checked in' : 'Not checked in'}
    </Badge>
);

const AdminReportees = () => {
    usePage('Reportees');
    const [view, setView] = useState<'cards' | 'table'>('cards');
    const table = useServerTable<Reportee>({ endpoint: 'reportees', pageSize: 20, load: (p) => fetchMyReportees({ page: Number(p.page), page_size: Number(p.page_size), search: String(p.search || '') }) });

    const columns: Column<Reportee>[] = [
        { key: 'name', header: 'Employee', render: (r) => <Identity name={r.full_name} secondary={r.employee_id} src={r.photo} /> },
        { key: 'department', header: 'Department', render: (r) => r.department_name || 'Not set' },
        { key: 'designation', header: 'Designation', render: (r) => r.designation_name || 'Not set' },
        {
            key: 'status',
            header: 'Teams status',
            render: (r) => (
                <span className="flex flex-wrap items-center gap-1.5">
                    <Presence r={r} />
                    <OutOfOfficeNote p={r.teams_presence} compact />
                </span>
            ),
        },
        { key: 'attendance', header: 'Today', render: (r) => <CheckedIn r={r} /> },
    ];

    return (
        <AdminPage description="The people who report to you, with their status right now.">
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="people"
                title="Your team"
                searchPlaceholder="Name, department or designation"
                filters={
                    <Segmented
                        label="View"
                        value={view}
                        onChange={setView}
                        options={[
                            { value: 'cards', label: 'Cards' },
                            { value: 'table', label: 'Table' },
                        ]}
                    />
                }
                renderCard={
                    view === 'cards'
                        ? (r) => (
                              <article className="flex h-full flex-col gap-4 rounded-2xl border border-slate-200/80 p-4">
                                  <div className="flex items-center gap-3">
                                      <Avatar name={r.full_name} src={r.photo} />
                                      <div className="min-w-0">
                                          <h3 className="truncate font-bold text-slate-900">{r.full_name}</h3>
                                          <p className="truncate text-[13px] text-slate-500">{r.employee_id}</p>
                                      </div>
                                  </div>
                                  <DetailGrid
                                      items={[
                                          ['Department', r.department_name],
                                          ['Designation', r.designation_name],
                                      ]}
                                  />
                                  <OutOfOfficeNote p={r.teams_presence} />
                                  <div className="mt-auto flex flex-wrap gap-2">
                                      <Presence r={r} />
                                      <CheckedIn r={r} />
                                  </div>
                              </article>
                          )
                        : undefined
                }
                emptyIcon={<IconUsersGroup />}
                emptyTitle="Nobody reports to you"
                emptyDescription="Employees appear here when you are set as their reporting manager."
            />
        </AdminPage>
    );
};

export default AdminReportees;
