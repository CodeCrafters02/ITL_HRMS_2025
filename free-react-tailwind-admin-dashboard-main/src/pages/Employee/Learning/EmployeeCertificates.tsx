import IconAward from '../../../components/Icon/IconAward';
import { Certificate, LearningBadge } from '../../../components/Learning';
import { AdminPage, EmptyState, formatDate, MASTER_CARD, masterButton, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';

const EmployeeCertificates = () => {
    usePage('Certificates');
    const { data, loading, error, reload } = useFetch<Certificate[]>('/employee/certificates/?mine=true&limit=100', []);
    return (
        <AdminPage description="Certificates you earned in courses, and others your admin added for you.">
            {error || (!loading && !data.length) ? (
                <SectionCard>{error ? <LoadError message={error} onRetry={reload} /> : <EmptyState icon={<IconAward />} title="No certificates yet" description="Finish a course and pass its quiz to earn your first one." />}</SectionCard>
            ) : loading && !data.length ? (
                <Loading rows={3} />
            ) : (
                <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 xl:grid-cols-3">
                    {data.map((c) => (
                        <li key={c.id} className={`${MASTER_CARD} flex flex-col p-5 sm:p-6`}>
                            <div className="flex items-start justify-between gap-3">
                                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                                    <IconAward className="h-6 w-6" />
                                </span>
                                <LearningBadge status={c.status} />
                            </div>
                            <h2 className="mt-4 text-pretty text-base font-extrabold leading-snug text-slate-900">{c.certificate_name}</h2>
                            {c.issuing_authority && <p className="mt-1 text-sm text-slate-600">{c.issuing_authority}</p>}
                            <dl className="mt-4 space-y-1.5 text-sm">
                                {[
                                    ['Issued', formatDate(c.issue_date)],
                                    ['Expires', c.expiry_date ? formatDate(c.expiry_date) : 'Never'],
                                    ['Number', c.certificate_number],
                                ].map(([k, v]) => (
                                    <div key={k} className="flex justify-between gap-4">
                                        <dt className="text-slate-600">{k}</dt>
                                        <dd className="break-all text-right font-semibold text-slate-900">{v}</dd>
                                    </div>
                                ))}
                            </dl>
                            <div className="mt-auto pt-5">
                                {c.certificate_file_url ? (
                                    <a href={c.certificate_file_url} target="_blank" rel="noreferrer" aria-label={`Open ${c.certificate_name}`} className={`${masterButton('outline', 'md')} w-full`}>
                                        Open certificate
                                    </a>
                                ) : (
                                    <p className="text-sm text-slate-600">No file was added.</p>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </AdminPage>
    );
};

export default EmployeeCertificates;
