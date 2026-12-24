import { useEffect, useState } from 'react';
import IconCashBanknotes from '../../components/Icon/IconCashBanknotes';
import { AdminPage, apiRequest, Button, Column, DetailGrid, EmptyState, FilePicker, formatDate, FormField, FormGrid, FormModal, Notice, notifyError, notifySuccess, SectionCard, ServerTable, usePage, useServerTable } from '../../components/Master';
import { count, DOCUMENTS, fileFits, money, StatusCell, withdraw } from '../../components/MyWork';
import { LoadError, Loading, useFetch } from '../../components/Performance';

type Category = { id: number; name: string; description: string | null; min_tenure_months: number; max_repayment_months: number; max_loan_limit: string; is_active: boolean };
type Loan = { id: number; category_name: string; requested_amount: string; repayment_months: number; interest_rate: string; emi_amount: string; status: string; admin_remarks: string | null; created_at: string; repayment_end_month?: string };
type Check = { eligible: boolean; reason?: string; interest_rate?: number };

const LoanApplication = () => {
    usePage('Loans');
    const kinds = useFetch<Category[]>('/app/loan-categories/?page_size=100', []);
    const table = useServerTable<Loan>({ endpoint: '/app/loan-applications/', params: { mine: true } });
    const [kind, setKind] = useState<Category | null>(null);
    const running = table.rows.some((l) => ['PENDING', 'MANAGER_APPROVED', 'APPROVED'].includes(l.status));
    const offers = kinds.data.filter((c) => c.is_active);

    const columns: Column<Loan>[] = [
        { key: 'kind', header: 'Loan', render: (l) => <span className="font-semibold text-slate-900">{l.category_name}</span> },
        { key: 'amount', header: 'Amount', render: (l) => money(l.requested_amount) },
        { key: 'emi', header: 'Monthly payment', render: (l) => `${money(l.emi_amount)} for ${count(l.repayment_months, 'month')}` },
        { key: 'end', header: 'Last payment', hideBelow: 'lg', render: (l) => (l.status === 'APPROVED' && l.repayment_end_month) || 'Not set' },
        { key: 'date', header: 'Applied', hideBelow: 'md', render: (l) => formatDate(l.created_at) },
        { key: 'status', header: 'Status', render: (l) => <StatusCell status={l.status} reason={l.admin_remarks} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (l) =>
                l.status === 'PENDING' && (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await withdraw(`/app/loan-applications/${l.id}/`, `Withdraw your ${l.category_name} application?`, 'You can apply again at any time.', 'Withdraw application', 'Application withdrawn')) && table.reload()}>
                        Withdraw
                    </Button>
                ),
        },
    ];
    return (
        <AdminPage description="See which company loans you can take, apply for one, and follow your application.">
            {running && (
                <Notice tone="info" title="One loan at a time">
                    You already have an application or loan running. You can apply again once it is repaid, rejected or withdrawn.
                </Notice>
            )}
            <SectionCard title="Loans you can ask for">
                {kinds.error ? (
                    <LoadError message={kinds.error} onRetry={kinds.reload} />
                ) : kinds.loading ? (
                    <Loading rows={2} />
                ) : offers.length ? (
                    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                        {offers.map((c) => (
                            <li key={c.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 p-5">
                                <h3 className="break-words text-lg font-extrabold text-slate-900">{c.name}</h3>
                                {c.description && <p className="mt-1 break-words text-sm text-slate-600">{c.description}</p>}
                                <dl className="mb-5 mt-4 space-y-2 text-sm">
                                    {[
                                        ['Up to', money(c.max_loan_limit)],
                                        ['Pay back within', count(c.max_repayment_months, 'month')],
                                        ['Time in the company', c.min_tenure_months ? `At least ${count(c.min_tenure_months, 'month')}` : 'No minimum'],
                                    ].map(([k, v]) => (
                                        <div key={k} className="flex justify-between gap-3">
                                            <dt className="text-slate-600">{k}</dt>
                                            <dd className="text-right font-bold text-slate-900">{v}</dd>
                                        </div>
                                    ))}
                                </dl>
                                <Button className="mt-auto" disabled={running || table.loading} onClick={() => setKind(c)}>
                                    Apply for this loan
                                </Button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconCashBanknotes />} title="No loans are offered yet" description="Loan types appear here once HR adds them." />
                )}
            </SectionCard>
            <ServerTable table={table} columns={columns} rowKey={(l) => l.id} noun="applications" title="My applications" searchPlaceholder="Loan type" emptyIcon={<IconCashBanknotes />} emptyTitle="You have not applied for a loan" emptyDescription="Your applications and their status appear here." />
            {kind && <Apply kind={kind} onClose={() => setKind(null)} onSent={table.reload} />}
        </AdminPage>
    );
};

const Apply = ({ kind, onClose, onSent }: { kind: Category; onClose: () => void; onSent: () => void }) => {
    const [amount, setAmount] = useState('');
    const [months, setMonths] = useState(String(kind.max_repayment_months));
    const [reason, setReason] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [check, setCheck] = useState<Check | null>(null);
    const [saving, setSaving] = useState(false);
    const [a, m] = [Number(amount), Number(months)];

    useEffect(() => {
        setCheck(null);
        if (!(a > 0)) return;
        const stop = new AbortController();
        const timer = setTimeout(() => {
            apiRequest<Check>('/app/loan-applications/check_eligibility/', { method: 'POST', body: { category_id: kind.id, amount: a }, signal: stop.signal })
                .then(setCheck)
                .catch((e) => !stop.signal.aborted && setCheck({ eligible: false, reason: e.message }));
        }, 400);
        return () => {
            clearTimeout(timer);
            stop.abort();
        };
    }, [a, kind.id]);

    const send = async () => {
        if (!fileFits(file)) return;
        const body = new FormData();
        Object.entries({ category: kind.id, requested_amount: amount, repayment_months: months, reason: reason.trim() }).forEach(([k, v]) => body.append(k, String(v)));
        if (file) body.append('supporting_document', file);
        setSaving(true);
        try {
            await apiRequest('/app/loan-applications/', { method: 'POST', body });
            notifySuccess('Application sent');
            onSent();
            onClose();
        } catch (e: any) {
            notifyError(e.message, 'Your application was not sent');
        } finally {
            setSaving(false);
        }
    };
    const rate = check?.interest_rate || 0;
    const interest = (a * rate * m) / 1200;
    return (
        <FormModal open onClose={onClose} size="lg" title={`Apply for ${kind.name}`} description={`Up to ${money(kind.max_loan_limit)}, paid back within ${count(kind.max_repayment_months, 'month')}.`} saving={saving} submitLabel="Send application" onSubmit={send}>
            <FormGrid>
                <FormField label="Amount in rupees" htmlFor="loan-amount" required>
                    <input id="loan-amount" type="number" inputMode="decimal" className="form-input" min={1} max={Number(kind.max_loan_limit)} step="any" required value={amount} onChange={(e) => setAmount(e.target.value)} />
                </FormField>
                <FormField label="Months to pay back" htmlFor="loan-months" required>
                    <input id="loan-months" type="number" inputMode="numeric" className="form-input" min={1} max={kind.max_repayment_months} required value={months} onChange={(e) => setMonths(e.target.value)} />
                </FormField>
                <FormField label="Reason" htmlFor="loan-reason" required wide>
                    <textarea id="loan-reason" className="form-textarea" rows={3} required maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
                </FormField>
                <FormField label="Supporting document" htmlFor="loan-file" hint="Optional" wide>
                    <FilePicker id="loan-file" accept={DOCUMENTS} file={file} onPick={setFile} hint="PDF, image or Word, up to 10 MB" />
                </FormField>
            </FormGrid>
            <div className="mt-5" aria-live="polite">
                {check && !check.eligible && (
                    <Notice tone="danger" title="You cannot take this loan">
                        {check.reason}
                    </Notice>
                )}
                {check?.eligible && m > 0 && (
                    <DetailGrid
                        items={[
                            ['Interest per year', `${rate}%`],
                            ['Total interest', money(Math.round(interest))],
                            ['Monthly payment', money(Math.round((a + interest) / m))],
                            ['You pay back', money(Math.round(a + interest))],
                        ]}
                    />
                )}
            </div>
        </FormModal>
    );
};

export default LoanApplication;
