import { useState } from 'react';
import IconFile from '../../components/Icon/IconFile';
import { AdminPage, API_BASE_URL, Button, EmptyState, FilterSelect, masterButton, Notice, notifyError, SectionCard, usePage } from '../../components/Master';
import { LoadError, Loading, useFetch } from '../../components/Performance';
import { authFetch } from '../../utils/authFetch';

type Payslip = { id: number; payslip_id: string; month: number; year: number; file: string | null };
const monthName = (m: number) => new Date(2000, m - 1, 1).toLocaleDateString('en-IN', { month: 'long' });

const MyPayslips = () => {
    usePage('My payslips');
    const slips = useFetch<Payslip[]>('/app/payslips/?page_size=100', []);
    const me = useFetch<{ date_of_birth?: string | null } | null>('/app/user-profile/', null);
    const [year, setYear] = useState('');
    const [busy, setBusy] = useState<number | null>(null);
    const years = [...new Set(slips.data.map((p) => p.year))].sort((a, b) => b - a);
    const shown = slips.data.filter((p) => !year || p.year === Number(year));

    const download = async (p: Payslip) => {
        const url = p.file!.startsWith('http') ? p.file! : `${API_BASE_URL}${p.file}`;
        setBusy(p.id);
        try {
            const res = await authFetch(url);
            if (!res.ok) throw new Error();
            const link = document.createElement('a');
            link.href = URL.createObjectURL(await res.blob());
            link.download = `Payslip ${monthName(p.month)} ${p.year}.pdf`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        } catch {
            notifyError('Open it with View, or try again in a moment.', 'The payslip was not downloaded');
        } finally {
            setBusy(null);
        }
    };
    return (
        <AdminPage description="Your salary statement for each month, as published by payroll." actions={years.length > 1 && <FilterSelect label="Year" allLabel="All years" value={year} onChange={setYear} options={years.map((y) => ({ value: String(y), label: String(y) }))} />}>
            {me.data && slips.data.length > 0 && (
                <Notice tone="info" title={me.data.date_of_birth ? 'Your payslips open with a password' : 'Your payslips open without a password'}>
                    {me.data.date_of_birth
                        ? 'The password is your date of birth as eight digits: day, month, year. For 15 August 1995 it is 15081995.'
                        : 'Your date of birth is not on record. Add it in your profile, or ask HR. Payslips published after that are protected with it.'}
                </Notice>
            )}
            <SectionCard>
                {slips.error ? (
                    <LoadError message={slips.error} onRetry={slips.reload} />
                ) : slips.loading ? (
                    <Loading />
                ) : shown.length ? (
                    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {shown.map((p) => (
                            <li key={p.id} className="min-w-0 rounded-2xl border border-slate-200 p-5">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand" aria-hidden="true">
                                        <IconFile className="h-5 w-5" />
                                    </span>
                                    <div className="min-w-0">
                                        <h3 className="text-base font-extrabold text-slate-900">
                                            {monthName(p.month)} {p.year}
                                        </h3>
                                        <p className="truncate text-[13px] text-slate-500">{p.payslip_id}</p>
                                    </div>
                                </div>
                                {p.file ? (
                                    <div className="mt-4 grid grid-cols-2 gap-2">
                                        <a href={p.file.startsWith('http') ? p.file : `${API_BASE_URL}${p.file}`} target="_blank" rel="noreferrer" className={masterButton('outline')} aria-label={`View payslip for ${monthName(p.month)} ${p.year}`}>
                                            View
                                        </a>
                                        <Button loading={busy === p.id} onClick={() => download(p)} aria-label={`Download payslip for ${monthName(p.month)} ${p.year}`}>
                                            Download
                                        </Button>
                                    </div>
                                ) : (
                                    <p className="mt-4 text-sm text-slate-600">The file is not available. Ask HR to publish it again.</p>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconFile />} title="No payslips yet" description="Each payslip appears here as soon as payroll publishes it." />
                )}
            </SectionCard>
        </AdminPage>
    );
};

export default MyPayslips;
