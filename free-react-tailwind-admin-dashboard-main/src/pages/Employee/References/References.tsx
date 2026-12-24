import { useState } from 'react';
import IconUsersGroup from '../../../components/Icon/IconUsersGroup';
import { AdminPage, Button, Column, EditDelete, FilePicker, FilterSelect, formatDate, FormField, FormGrid, FormModal, ServerTable, useCrud, usePage, useServerTable } from '../../../components/Master';
import { DOCUMENTS, fileFits, FileLink, StatusCell, statusOptions } from '../../../components/MyWork';

type Referral = { id: number; name: string; designation: string; contact_number: string; email: string; resume: string | null; status: string; admin_comment: string | null; submitted_at: string };
const BLANK = { name: '', designation: '', contact_number: '', email: '' };
const ENDPOINT = '/employee/employeereference/';

const References = () => {
    usePage('Referrals');
    const table = useServerTable<Referral>({ endpoint: ENDPOINT, filters: { status: '' } });
    const crud = useCrud<Referral, typeof BLANK>({ endpoint: ENDPOINT, blank: BLANK, toForm: ({ name, designation, contact_number, email }) => ({ name, designation, contact_number, email }), noun: 'referral', onSaved: table.reload });
    const [resume, setResume] = useState<File | null>(null);
    const start = (row?: Referral) => {
        setResume(null);
        row ? crud.edit(row) : crud.add();
    };
    const save = () => {
        if (!fileFits(resume)) return;
        const body = new FormData();
        Object.entries(crud.form).forEach(([k, v]) => body.append(k, v.trim()));
        if (resume) body.append('resume', resume);
        crud.save(body);
    };
    const field = (key: keyof typeof BLANK, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <FormField label={label} htmlFor={`ref-${key}`} required>
            <input id={`ref-${key}`} className="form-input" required maxLength={100} value={crud.form[key]} onChange={(e) => crud.set(key, e.target.value)} {...props} />
        </FormField>
    );
    const columns: Column<Referral>[] = [
        {
            key: 'name',
            header: 'Candidate',
            render: (r) => (
                <>
                    <span className="block font-semibold text-slate-900">{r.name}</span>
                    <span className="block text-[13px] text-slate-500">{r.designation}</span>
                </>
            ),
        },
        {
            key: 'contact',
            header: 'Contact',
            render: (r) => (
                <span className="break-all">
                    {r.email}
                    <span className="block text-[13px] text-slate-500">{r.contact_number}</span>
                </span>
            ),
        },
        { key: 'resume', header: 'Resume', render: (r) => <FileLink href={r.resume}>Open resume</FileLink> },
        { key: 'date', header: 'Sent', hideBelow: 'lg', render: (r) => formatDate(r.submitted_at) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <>
                    <StatusCell status={r.status} />
                    {r.admin_comment && <p className="mt-1.5 max-w-xs break-words text-[13px] text-slate-600">{r.admin_comment}</p>}
                </>
            ),
        },
        { key: 'actions', header: 'Actions', align: 'right', render: (r) => r.status === 'Pending' && <EditDelete name={r.name} onEdit={() => start(r)} onDelete={() => crud.remove(r, `your referral of ${r.name}`, 'HR will no longer see this candidate.')} /> },
    ];
    const add = <Button onClick={() => start()}>Refer someone</Button>;
    return (
        <AdminPage description="Suggest people you know for a job here. HR reviews each one." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(r) => r.id}
                noun="referrals"
                title="My referrals"
                searchPlaceholder="Name, job or email"
                filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={statusOptions('Pending', 'Approved', 'Rejected')} />}
                emptyIcon={<IconUsersGroup />}
                emptyTitle="You have not referred anyone yet"
                emptyDescription="Know someone who would fit in? Send their details to HR."
                emptyAction={add}
            />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={crud.editing ? 'Change referral' : 'Refer someone'} description="Ask the person first whether you may share their details." saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Send referral'} onSubmit={save}>
                <FormGrid>
                    {field('name', 'Full name')}
                    {field('designation', 'Job they would fit')}
                    {field('email', 'Email', { type: 'email', maxLength: 254 })}
                    {field('contact_number', 'Phone', { type: 'tel', maxLength: 20, pattern: '[0-9+() \\-]{7,20}', title: '7 to 20 digits' })}
                    <FormField label="Resume" htmlFor="ref-resume" hint="Optional" wide>
                        <FilePicker id="ref-resume" accept={DOCUMENTS} file={resume} onPick={setResume} hint={crud.editing?.resume ? 'Choose a file to replace the saved one' : 'PDF, image or Word, up to 10 MB'} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

export default References;
