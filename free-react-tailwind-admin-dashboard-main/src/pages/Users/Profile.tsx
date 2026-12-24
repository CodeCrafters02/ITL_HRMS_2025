import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AdminPage, apiRequest, Avatar, Badge, DetailGrid, EmptyState, formatDate, masterButton, MASTER_CARD, MASTER_FOCUS, MasterModal, ModalBody,
    notifyError, notifySuccess, SearchInput, SectionCard, Segmented, usePage,
} from '../../components/Master';
import { Loading, LoadError, useFetch } from '../../components/Performance';
import IconCamera from '../../components/Icon/IconCamera';
import IconUsersGroup from '../../components/Icon/IconUsersGroup';
import { presenceDotClass, presenceText, type TeamsPresenceFields } from '../../utils/teamsPresence';
import { PresenceDetailsBody, type Summary } from '../Employee/PresenceCard';
import { hasRecord, last4, PROFILE_CHANGED, UserProfile } from './profileData';

type Node = TeamsPresenceFields & {
    id: number;
    user_id: number | null;
    name: string;
    designation: string;
    photo: string | null;
    email: string | null;
    mobile: string | null;
    employee_id: string | null;
    department: string | null;
    status?: string | null;
    children: Node[];
};
type Tab = 'details' | 'organisation' | 'line';

const walk = (nodes: Node[], seen: (n: Node, path: Node[]) => void, path: Node[] = []) =>
    nodes.forEach((n) => {
        seen(n, path);
        walk(n.children || [], seen, [...path, n]);
    });

const Profile = () => {
    usePage('My profile');
    const me = useFetch<UserProfile | null>('/app/user-profile/', null);
    const [tab, setTab] = useState<Tab>('details');
    if (me.error) return <LoadError message={me.error} onRetry={me.reload} />;
    if (!me.data) return <Loading rows={4} />;
    const user = me.data;
    const inCompany = hasRecord(user);
    return (
        <AdminPage>
            <IdentityCard user={user} canChangePhoto={inCompany} onChanged={me.reload} />
            {inCompany && (
                <Segmented
                    label="Show"
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: 'details', label: 'Details' },
                        { value: 'organisation', label: 'Organisation' },
                        { value: 'line', label: 'Reporting line' },
                    ]}
                />
            )}
            {tab === 'details' ? <Details user={user} inCompany={inCompany} /> : <People key={tab} user={user} line={tab === 'line'} />}
        </AdminPage>
    );
};

const IdentityCard = ({ user, canChangePhoto, onChanged }: { user: UserProfile; canChangePhoto: boolean; onChanged: () => void }) => {
    const [saving, setSaving] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const name = `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username;
    const upload = async (file?: File) => {
        if (!file) return;
        const body = new FormData();
        body.append('photo', file);
        setSaving(true);
        try {
            await apiRequest('/app/updateusernamepassword/', { method: 'PUT', body });
            notifySuccess('Photo updated');
            window.dispatchEvent(new Event(PROFILE_CHANGED));
            onChanged();
        } catch (e: any) {
            notifyError(e.message, 'The photo was not saved');
        } finally {
            setSaving(false);
            if (input.current) input.current.value = '';
        }
    };
    return (
        <section className={`${MASTER_CARD} flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6`}>
            <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-6">
                <div className="relative shrink-0">
                    <div className="[&>*]:h-24 [&>*]:w-24 [&>*]:text-3xl sm:[&>*]:h-28 sm:[&>*]:w-28">
                        <Avatar name={name} src={user.photo} />
                    </div>
                    {canChangePhoto && (
                        <label className="absolute -bottom-1 -right-1 mb-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-4 border-white bg-brand text-white hover:bg-brand-700 focus-within:ring-4 focus-within:ring-brand/30" title="Change photo">
                            {saving ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <IconCamera className="h-[18px] w-[18px]" />}
                            <input ref={input} type="file" accept=".png,.jpg,.jpeg,.webp" aria-label="Change photo" disabled={saving} className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
                        </label>
                    )}
                </div>
                <div className="min-w-0">
                    <h2 className="break-words text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{name}</h2>
                    <p className="mt-0.5 text-sm text-slate-600">{[user.designation, user.department_name].filter(Boolean).join(', ')}</p>
                    <div className="mt-2.5 flex flex-col gap-1 text-sm">
                        <a href={`mailto:${user.email}`} className="break-all font-semibold text-brand hover:underline">{user.email}</a>
                        {user.mobile && <a href={`tel:${user.mobile}`} className="font-semibold text-brand hover:underline">{user.mobile}</a>}
                    </div>
                </div>
            </div>
            <Link to="/users/user-account-settings" className={`${masterButton('primary')} shrink-0`}>
                Edit my details
            </Link>
        </section>
    );
};

const GENDERS: Record<string, string> = { male: 'Male', female: 'Female', other: 'Other' };

const Details = ({ user, inCompany }: { user: UserProfile; inCompany: boolean }) => {
    const [show, setShow] = useState(false);
    const secret = (v?: string | null) => (show ? v : last4(v));
    const doc = (url: string | null, label: string): ReactNode =>
        url && (
            <a href={url} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                Open {label}
            </a>
        );
    if (!inCompany)
        return (
            <SectionCard title="Account">
                <DetailGrid items={[['Username', user.username], ['Email', user.email], ['Role', user.role.charAt(0).toUpperCase() + user.role.slice(1)]]} />
            </SectionCard>
        );
    return (
        <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
            <SectionCard title="Employment">
                <DetailGrid
                    items={[
                        ['Employee ID', user.employee_id],
                        ['Joined on', formatDate(user.date_of_joining)],
                        ['Department', user.department_name],
                        ['Designation', user.designation],
                        ['Reports to', user.reporting_manager_name || 'Nobody'],
                        ['Company', user.company_name],
                    ]}
                />
            </SectionCard>
            <SectionCard title="Personal">
                <DetailGrid
                    items={[
                        ['Date of birth', formatDate(user.date_of_birth)],
                        ['Gender', GENDERS[user.gender || '']],
                        ['Permanent address', user.address],
                        ['Current address', user.location],
                        ['Guardian', user.guardian_name],
                        ['Guardian mobile', user.guardian_mobile],
                    ]}
                />
            </SectionCard>
            <SectionCard
                className="xl:col-span-2"
                title="Identity and bank"
                description="Only you, HR and payroll can see these."
                action={
                    <button type="button" aria-pressed={show} onClick={() => setShow(!show)} className={`-my-2 min-h-[44px] rounded-xl px-3 font-bold hover:bg-brand/10 ${MASTER_FOCUS}`}>
                        {show ? 'Hide numbers' : 'Show numbers'}
                    </button>
                }
            >
                <DetailGrid
                    items={[
                        ['Aadhaar number', secret(user.aadhar_no)],
                        ['PAN', secret(user.pan_no)],
                        ['Aadhaar card', doc(user.aadhar_card, 'Aadhaar card')],
                        ['PAN card', doc(user.pan_card, 'PAN card')],
                        ['Bank', user.bank_name],
                        ['Account number', secret(user.account_no)],
                        ['IFSC code', user.ifsc_code],
                        ['Salary is paid by', user.payment_method === 'cash' ? 'Cash' : user.payment_method === 'bank' ? 'Bank transfer' : ''],
                    ]}
                />
            </SectionCard>
        </div>
    );
};

const People = ({ user, line }: { user: UserProfile; line: boolean }) => {
    const tree = useFetch<Node[]>(line ? '/app/personal-reporting-line/' : '/app/organization-hierarchy/', []);
    const org = useFetch<Node[]>(line ? '/app/organization-hierarchy/' : '', []);
    const [open, setOpen] = useState<Set<number> | null>(null);
    const [search, setSearch] = useState('');
    const [person, setPerson] = useState<Node | null>(null);

    const { all, mine, below } = useMemo(() => {
        const list: { node: Node; path: Node[] }[] = [];
        const ownPath = new Set<number>();
        const team = new Set<number>();
        walk(tree.data, (node, path) => {
            list.push({ node, path });
            if (node.user_id === user.id) [...path, node].forEach((n) => ownPath.add(n.id));
            else if (line) ownPath.add(node.id);
        });
        walk(line ? org.data : tree.data, (node, path) => path.some((p) => p.user_id === user.id) && team.add(node.id));
        // Nobody to follow down to: show the first level
        if (!ownPath.size) tree.data.forEach((n) => ownPath.add(n.id));
        return { all: list, mine: ownPath, below: team };
    }, [tree.data, org.data, line, user.id]);
    const opened = open || mine;
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length ? all.filter(({ node }) => words.every((w) => `${node.name} ${node.designation} ${node.department || ''} ${node.employee_id || ''}`.toLowerCase().includes(w))) : [];
    const toggle = (id: number) => {
        const next = new Set(opened);
        if (!next.delete(id)) next.add(id);
        setOpen(next);
    };

    const branch = (nodes: Node[], depth = 0) => (
        <ul className={depth ? 'ml-[21px] border-l border-slate-200 pl-1.5 sm:pl-4' : 'space-y-1'}>
            {nodes.map((n) => (
                <li key={n.id}>
                    <div className="flex items-center">
                        {n.children.length > 0 ? (
                            <button type="button" aria-expanded={opened.has(n.id)} aria-label={`${opened.has(n.id) ? 'Hide' : 'Show'} the ${n.children.length} people under ${n.name}`} onClick={() => toggle(n.id)} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 ${MASTER_FOCUS}`}>
                                <svg viewBox="0 0 20 20" className={`h-5 w-5 transition-transform motion-reduce:transition-none ${opened.has(n.id) ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="m8 5 5 5-5 5" />
                                </svg>
                            </button>
                        ) : (
                            <span className="w-3 shrink-0 sm:w-11" />
                        )}
                        <PersonRow node={n} you={n.user_id === user.id} team={n.children.length} onOpen={() => setPerson(n)} />
                    </div>
                    {n.children.length > 0 && opened.has(n.id) && branch(n.children, depth + 1)}
                </li>
            ))}
        </ul>
    );

    return (
        <SectionCard title={line ? 'Who you report to and who reports to you' : 'Everyone in the company'} description="Choose a person to see how to reach them.">
            {tree.loading ? (
                <Loading rows={5} />
            ) : tree.error ? (
                <LoadError message={tree.error} onRetry={tree.reload} />
            ) : !all.length ? (
                <EmptyState icon={<IconUsersGroup />} title="Nobody to show yet" description="People appear here once HR has set who reports to whom." />
            ) : (
                <>
                    {!line && (
                        <div className="mb-4 max-w-md">
                            <SearchInput value={search} onChange={setSearch} placeholder="Name, department or role" />
                        </div>
                    )}
                    {!words.length ? (
                        branch(tree.data)
                    ) : found.length ? (
                        <ul className="space-y-1">
                            {found.map(({ node, path }) => (
                                <li key={node.id}>
                                    <PersonRow node={node} you={node.user_id === user.id} under={path[path.length - 1]?.name} onOpen={() => setPerson(node)} />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState title="Nobody matches" description="Check the spelling or search for a department." />
                    )}
                </>
            )}
            {person && <PersonDialog node={person} teams={below.has(person.id)} onClose={() => setPerson(null)} />}
        </SectionCard>
    );
};

const PersonRow = ({ node, you, team, under, onOpen }: { node: Node; you: boolean; team?: number; under?: string; onOpen: () => void }) => (
    <button type="button" onClick={onOpen} className={`flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1.5 text-left ${you ? 'bg-brand/10' : 'hover:bg-slate-50'} ${MASTER_FOCUS}`}>
        <span className="relative shrink-0">
            <Avatar name={node.name} src={node.photo} />
            {node.status && <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${presenceDotClass(node.teams_key, node.status)}`} title={presenceText(node, node.status)} />}
        </span>
        <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-bold leading-snug text-slate-900">
                {node.name}
                {you && <span className="font-semibold text-brand"> (you)</span>}
            </span>
            <span className="block break-words text-[13px] leading-snug text-slate-600">
                {node.designation}
                {under ? `, reports to ${under}` : ''}
            </span>
        </span>
        {node.out_of_office && <span className="hidden shrink-0 sm:block"><Badge tone="violet">Out of office</Badge></span>}
        {!!team && <span className="hidden shrink-0 text-[13px] text-slate-600 sm:block">{team === 1 ? '1 person' : `${team} people`}</span>}
    </button>
);

const PersonDialog = ({ node, teams, onClose }: { node: Node; teams: boolean; onClose: () => void }) => {
    const [day, setDay] = useState<Summary | null>(null);
    const [failed, setFailed] = useState('');
    useEffect(() => {
        if (!teams) return;
        const stop = new AbortController();
        apiRequest<Summary>('/employee/presence-summary/', { params: { target: node.id }, signal: stop.signal })
            .then(setDay)
            .catch((e) => !stop.signal.aborted && setFailed(e.message));
        return () => stop.abort();
    }, [teams, node.id]);
    return (
        <MasterModal open onClose={onClose} dismissible title={node.name} description={node.designation} icon={<Avatar name={node.name} src={node.photo} />}>
            <ModalBody>
                <DetailGrid
                    items={[
                        ['Department', node.department],
                        ['Employee ID', node.employee_id],
                        ['Email', node.email && <a href={`mailto:${node.email}`} className="break-all text-brand hover:underline">{node.email}</a>],
                        ['Mobile', node.mobile && <a href={`tel:${node.mobile}`} className="text-brand hover:underline">{node.mobile}</a>],
                        ['Right now', presenceText(node, node.status)],
                        ...(node.out_of_office ? ([['Out of office', node.ooo_message || 'Yes']] as [string, string][]) : []),
                    ]}
                />
            </ModalBody>
            {teams && (
                <div className="border-t border-slate-100">
                    <h3 className="px-5 pt-5 text-base font-bold text-slate-900 sm:px-7">Teams status today</h3>
                    {day ? <PresenceDetailsBody s={day} /> : <p className="px-5 py-6 text-sm text-slate-600 sm:px-7">{failed || 'Loading…'}</p>}
                </div>
            )}
        </MasterModal>
    );
};

export default Profile;
