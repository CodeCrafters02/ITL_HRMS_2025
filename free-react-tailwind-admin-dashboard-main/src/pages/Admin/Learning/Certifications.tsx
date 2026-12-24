import { useEffect, useState } from 'react';
import IconAward from '../../../components/Icon/IconAward';
import IconPlus from '../../../components/Icon/IconPlus';
import { Certificate, Course, LearningBadge } from '../../../components/Learning';
import { AdminPage, Button, Column, EditDelete, fetchOptions, FilePicker, FilterSelect, FormField, FormGrid, FormModal, formatDate, Identity, notifyError, ServerTable, useCrud, usePage, useServerTable } from '../../../components/Master';
import { PersonSelect, usePeople } from '../../../components/Performance';

const URL = '/employee/certificates/';
type Form = { employee: number | null; course: string; certificate_name: string; issuing_authority: string; certificate_number: string; issue_date: string; expiry_date: string; status: string; file: File | null };

const Certifications = () => {
    usePage('Certificates');
    const people = usePeople();
    const [courses, setCourses] = useState<Course[]>([]);
    useEffect(() => void fetchOptions<Course>('/employee/courses/').then(setCourses), []);
    const table = useServerTable<Certificate>({ endpoint: URL, filters: { source: '', status: '' } });
    const crud = useCrud<Certificate, Form>({
        endpoint: URL,
        blank: { employee: null, course: '', certificate_name: '', issuing_authority: '', certificate_number: '', issue_date: '', expiry_date: '', status: 'valid', file: null },
        toForm: (c) => ({ employee: c.employee, course: c.course ? String(c.course) : '', certificate_name: c.certificate_name, issuing_authority: c.issuing_authority, certificate_number: c.certificate_number, issue_date: c.issue_date, expiry_date: c.expiry_date || '', status: c.status, file: null }),
        noun: 'certificate',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const save = () => {
        if (!form.employee) return notifyError('Choose an employee from the list.', 'No employee chosen');
        if (form.expiry_date && form.expiry_date < form.issue_date) return notifyError('The expiry date must be after the issue date.', 'Check the dates');
        const d = new FormData();
        d.append('employee', String(form.employee));
        d.append('course', form.course);
        d.append('certificate_name', form.certificate_name.trim());
        d.append('issuing_authority', form.issuing_authority.trim());
        d.append('certificate_number', form.certificate_number.trim());
        d.append('issue_date', form.issue_date);
        d.append('expiry_date', form.expiry_date);
        // An expired certificate with a new date is valid again; the server marks past ones expired
        d.append('status', form.status === 'revoked' ? 'revoked' : 'valid');
        if (!editing) d.append('source', 'external');
        if (form.file) d.append('certificate_file', form.file);
        return crud.save(d);
    };
    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add certificate
        </Button>
    );
    const columns: Column<Certificate>[] = [
        { key: 'employee', header: 'Employee', render: (c) => <Identity name={c.employee_name} secondary={c.employee_id} /> },
        {
            key: 'name',
            header: 'Certificate',
            render: (c) => (
                <span className="block">
                    <span className="block text-pretty font-semibold text-slate-900">{c.certificate_name}</span>
                    <span className="block text-[13px] text-slate-600">{c.source === 'internal' ? 'Earned in a course' : c.issuing_authority || 'Added by hand'}</span>
                </span>
            ),
        },
        { key: 'number', header: 'Number', hideBelow: '2xl', render: (c) => c.certificate_number },
        { key: 'issued', header: 'Issued', render: (c) => formatDate(c.issue_date) },
        { key: 'expires', header: 'Expires', hideBelow: 'xl', render: (c) => (c.expiry_date ? formatDate(c.expiry_date) : 'Never') },
        { key: 'status', header: 'Status', render: (c) => <LearningBadge status={c.status} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
                <div className="flex items-center justify-end gap-1">
                    {c.certificate_file_url && (
                        <a href={c.certificate_file_url} target="_blank" rel="noreferrer" aria-label={`Open ${c.certificate_name} of ${c.employee_name}`} className="inline-flex min-h-[40px] items-center rounded-xl px-3 text-sm font-bold text-brand hover:bg-brand/10">
                            Open
                        </a>
                    )}
                    <EditDelete name={`${c.certificate_name} of ${c.employee_name}`} onEdit={() => crud.edit(c)} onDelete={() => crud.remove(c, c.certificate_name, `${c.employee_name} loses it from their profile. To keep a record, set it to revoked instead.`)} />
                </div>
            ),
        },
    ];
    return (
        <AdminPage description="Certificates earned in courses appear here on their own. Add the ones people got elsewhere." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(c) => c.id}
                noun="certificates"
                title="Certificates"
                searchPlaceholder="Search name, certificate or number"
                filters={
                    <>
                        <FilterSelect label="Source" allLabel="All sources" value={table.filters.source} onChange={(v) => table.setFilter('source', v)} options={[{ value: 'internal', label: 'Earned in a course' }, { value: 'external', label: 'Added by hand' }]} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={[{ value: 'valid', label: 'Valid' }, { value: 'expired', label: 'Expired' }, { value: 'revoked', label: 'Revoked' }]} />
                    </>
                }
                emptyIcon={<IconAward />}
                emptyTitle="No certificates yet"
                emptyDescription="They appear when someone finishes a course and passes its quizzes."
                emptyAction={add}
            />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit certificate' : 'Add certificate'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add certificate'} onSubmit={save}>
                <div className="space-y-5">
                    <FormGrid>
                        <FormField label="Employee" htmlFor="cert_employee" required>
                            <PersonSelect id="cert_employee" required people={people.data} value={form.employee} onChange={(v) => set('employee', v)} />
                        </FormField>
                        <FormField label="Certificate name" htmlFor="cert_name" required>
                            <input id="cert_name" required maxLength={255} className="form-input" value={form.certificate_name} onChange={(e) => set('certificate_name', e.target.value)} />
                        </FormField>
                        <FormField label="Issued by" htmlFor="cert_authority">
                            <input id="cert_authority" maxLength={255} className="form-input" value={form.issuing_authority} onChange={(e) => set('issuing_authority', e.target.value)} />
                        </FormField>
                        <FormField label="Certificate number" htmlFor="cert_number" required>
                            <input id="cert_number" required maxLength={50} className="form-input" value={form.certificate_number} onChange={(e) => set('certificate_number', e.target.value)} />
                        </FormField>
                        <FormField label="Issued on" htmlFor="cert_issued" required>
                            <input id="cert_issued" type="date" required className="form-input" value={form.issue_date} onChange={(e) => set('issue_date', e.target.value)} />
                        </FormField>
                        <FormField label="Expires on" htmlFor="cert_expires" hint="Leave empty if it never expires.">
                            <input id="cert_expires" type="date" min={form.issue_date} className="form-input" value={form.expiry_date} onChange={(e) => set('expiry_date', e.target.value)} />
                        </FormField>
                        <FormField label="Related course" htmlFor="cert_course">
                            <select id="cert_course" className="form-select" value={form.course} onChange={(e) => set('course', e.target.value)}>
                                <option value="">None</option>
                                {courses.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.title}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        {editing && (
                            <FormField label="Status" htmlFor="cert_status" hint="Expiry is worked out from the date.">
                                <select id="cert_status" className="form-select" value={form.status === 'revoked' ? 'revoked' : 'valid'} onChange={(e) => set('status', e.target.value)}>
                                    <option value="valid">In force</option>
                                    <option value="revoked">Revoked</option>
                                </select>
                            </FormField>
                        )}
                    </FormGrid>
                    <div>
                        <p className="mb-1.5 text-[13px] font-semibold text-slate-700">File</p>
                        <FilePicker id="cert_file" accept=".pdf,image/png,image/jpeg" file={form.file} onPick={(f) => set('file', f)} hint={editing?.certificate_file_url ? 'A file is saved. Choose another to replace it.' : 'PDF, JPG or PNG'} />
                    </div>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default Certifications;
