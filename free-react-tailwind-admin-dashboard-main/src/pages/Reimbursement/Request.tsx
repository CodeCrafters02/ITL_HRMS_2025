import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AdminPage, apiRequest, Button, FilePicker, FormField, FormGrid, masterButton, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';
import { count, DOCUMENTS, fileFits } from '../../components/MyWork';
import { useFetch } from '../../components/Performance';

type Category = { id: number; name: string; description: string | null; min_tenure_months: number };
const BLANK = { category: '', custom_category: '', amount: '', description: '' };

const Request = () => {
    usePage('Claim an expense');
    const navigate = useNavigate();
    const kinds = useFetch<Category[]>('/app/reimbursement-categories/?page_size=100', []);
    const [form, setForm] = useState(BLANK);
    const [bill, setBill] = useState<File | null>(null);
    const [saving, setSaving] = useState(false);
    const set = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const other = form.category === 'other';
    const kind = kinds.data.find((c) => String(c.id) === form.category);

    const send = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!fileFits(bill)) return;
        const body = new FormData();
        body.append(other ? 'custom_category' : 'category', other ? form.custom_category.trim() : form.category);
        body.append('amount', form.amount);
        body.append('description', form.description.trim());
        if (bill) body.append('bill_attachment', bill);
        setSaving(true);
        try {
            await apiRequest('/app/reimbursement-requests/', { method: 'POST', body });
            notifySuccess('Claim sent');
            navigate('/employee/reimbursement/status');
        } catch (err: any) {
            notifyError(err.message, 'Your claim was not sent');
            setSaving(false);
        }
    };
    return (
        <AdminPage
            description="Ask the company to pay back money you spent for work."
            actions={
                <Link to="/employee/reimbursement/status" className={masterButton('secondary')}>
                    See my claims
                </Link>
            }
        >
            <SectionCard className="max-w-3xl">
                <form onSubmit={send} className="space-y-6">
                    <FormGrid>
                        <FormField label="What was it for?" htmlFor="claim-kind" required hint={kind?.min_tenure_months ? `For people with at least ${count(kind.min_tenure_months, 'month')} in the company` : kind?.description || undefined}>
                            <select id="claim-kind" className="form-select" required value={form.category} onChange={set('category')}>
                                <option value="">Choose a category</option>
                                {kinds.data.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                                <option value="other">Something else</option>
                            </select>
                        </FormField>
                        <FormField label="Amount in rupees" htmlFor="claim-amount" required>
                            <input id="claim-amount" type="number" inputMode="decimal" min={0.01} max={99999999} step="0.01" required className="form-input" value={form.amount} onChange={set('amount')} />
                        </FormField>
                        {other && (
                            <FormField label="Name the expense" htmlFor="claim-other" required wide>
                                <input id="claim-other" className="form-input" required maxLength={100} value={form.custom_category} onChange={set('custom_category')} />
                            </FormField>
                        )}
                        <FormField label="Details" htmlFor="claim-text" required wide hint="Where, when and why, so it can be approved without questions">
                            <textarea id="claim-text" className="form-textarea" rows={4} required maxLength={2000} value={form.description} onChange={set('description')} />
                        </FormField>
                        <FormField label="Bill or receipt" htmlFor="claim-bill" wide hint="Optional, but claims without one are often sent back">
                            <FilePicker id="claim-bill" accept={DOCUMENTS} file={bill} onPick={setBill} hint="PDF, image or Word, up to 10 MB" />
                        </FormField>
                    </FormGrid>
                    <div className="flex justify-end max-sm:pb-16">
                        <Button type="submit" loading={saving} className="max-sm:w-full">
                            Send claim
                        </Button>
                    </div>
                </form>
            </SectionCard>
        </AdminPage>
    );
};

export default Request;
