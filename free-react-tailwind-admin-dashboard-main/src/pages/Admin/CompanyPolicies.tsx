import { useEffect, useRef, useState } from 'react';
import IconClock from '../../components/Icon/IconClock';
import IconDownload from '../../components/Icon/IconDownload';
import IconEye from '../../components/Icon/IconEye';
import IconPlus from '../../components/Icon/IconPlus';
import IconTxtFile from '../../components/Icon/IconTxtFile';
import PdfCanvasViewer from '../../components/Common/PdfCanvasViewer';
import { localISO } from '../../utils/dates';
import { AdminPage, API_BASE_URL, Badge, Button, Column, EditDelete, FilePicker, FilterSelect, formatDate, FormField, FormGrid, FormModal, IconButton, MasterModal, ModalBody, ModalFooter, notifyError, ServerTable, StatusBadge, ToggleRow, useCrud, usePage, useServerTable } from '../../components/Master';

type Version = { id: number; version: string; published_at: string; change_note?: string; uploaded_by_name?: string | null; file_name?: string | null };
type Policy = { id: number; name: string; document?: string | null; is_active: boolean; version?: string; published_at?: string; versions?: Version[] };
type Form = { name: string; active: boolean; date: string; note: string };
const ENDPOINT = '/app/policies/';

/** Mirrors the server: 1.0, 1.1, 1.2, 1.3, 2.0 */
const nextVersion = (v?: string) => {
    const [major = 1, minor = 0] = (v || '1.0').split('.').map((n) => parseInt(n, 10) || 0);
    return minor >= 3 ? `${major + 1}.0` : `${major}.${minor + 1}`;
};

const AdminCompanyPolicies = () => {
    usePage('Company policies');
    const table = useServerTable<Policy>({ endpoint: ENDPOINT, filters: { is_active: '' } });
    const [file, setFile] = useState<File | null>(null);
    const [history, setHistory] = useState<Policy | null>(null);
    const [viewing, setViewing] = useState<{ policy: Policy; version?: number } | null>(null);
    const crud = useCrud<Policy, Form>({
        endpoint: ENDPOINT,
        blank: { name: '', active: true, date: localISO(), note: '' },
        toForm: (p) => ({ name: p.name, active: p.is_active, date: localISO(), note: '' }),
        noun: 'policy',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const start = (open: () => void) => {
        setFile(null);
        open();
    };
    const view = (policy: Policy, version = policy.versions?.[0]?.id) => {
        setHistory(null);
        setViewing({ policy, version });
    };
    const save = () => {
        if (!editing && !file) return notifyError('Choose the policy document to upload.', 'The document is missing');
        const data = new FormData();
        data.append('name', form.name.trim());
        data.append('is_active', String(form.active));
        if (file) {
            data.append('document', file);
            data.append('published_at', form.date);
            data.append('change_note', form.note.trim());
        }
        return crud.save(data);
    };

    const add = (
        <Button onClick={() => start(crud.add)}>
            <IconPlus /> Add policy
        </Button>
    );
    const columns: Column<Policy>[] = [
        { key: 'name', header: 'Policy', render: (p) => <span className="font-semibold text-slate-900">{p.name}</span> },
        { key: 'version', header: 'Version', render: (p) => <Badge tone="primary">{p.version || '1.0'}</Badge> },
        { key: 'published', header: 'Published', render: (p) => <span className="whitespace-nowrap">{formatDate(p.published_at)}</span> },
        { key: 'status', header: 'Status', render: (p) => <StatusBadge active={p.is_active} /> },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) => (
                <div className="flex justify-end">
                    <IconButton label={`Read ${p.name}`} disabled={!p.document} onClick={() => view(p)}>
                        <IconEye />
                    </IconButton>
                    <IconButton label={`Earlier versions of ${p.name}`} onClick={() => setHistory(p)}>
                        <IconClock />
                    </IconButton>
                    <EditDelete name={p.name} onEdit={() => start(() => crud.edit(p))} onDelete={() => crud.remove(p, p.name, 'The document and all its earlier versions are deleted.')} />
                </div>
            ),
        },
    ];

    return (
        <AdminPage description="Documents every employee can read. Each new file is kept as a new version." actions={add}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(p) => p.id}
                noun="policies"
                title="Policies"
                searchPlaceholder="Name or version"
                filters={
                    <FilterSelect
                        label="Status"
                        allLabel="All statuses"
                        value={table.filters.is_active}
                        onChange={(v) => table.setFilter('is_active', v)}
                        options={[
                            { value: 'true', label: 'Active' },
                            { value: 'false', label: 'Inactive' },
                        ]}
                    />
                }
                emptyIcon={<IconTxtFile />}
                emptyTitle="No policies yet"
                emptyDescription="Upload your first policy so employees can read it."
                emptyAction={add}
            />

            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit policy' : 'Add policy'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add policy'} onSubmit={save}>
                <div className="space-y-5">
                    <FormField label="Policy name" htmlFor="name" required>
                        <input id="name" className="form-input" required autoFocus placeholder="Leave policy" value={form.name} onChange={(e) => set('name', e.target.value)} />
                    </FormField>
                    <FormField label={editing ? 'New version of the document' : 'Document'} htmlFor="document" required={!editing} hint={editing ? `Leave empty to keep version ${editing.version || '1.0'}.` : undefined}>
                        <FilePicker id="document" accept=".pdf,.doc,.docx,.txt" file={file} onPick={setFile} hint="PDF, Word or text file" />
                    </FormField>
                    {file && (
                        <FormGrid>
                            <FormField label="Published on" htmlFor="date" required hint={`Saved as version ${editing ? nextVersion(editing.version) : '1.0'}.`}>
                                <input id="date" type="date" className="form-input" required value={form.date} onChange={(e) => set('date', e.target.value)} />
                            </FormField>
                            <FormField label="What changed" htmlFor="note">
                                <input id="note" className="form-input" maxLength={500} value={form.note} onChange={(e) => set('note', e.target.value)} />
                            </FormField>
                        </FormGrid>
                    )}
                    <ToggleRow title="Active" text="Employees can see this policy." checked={form.active} onChange={(v) => set('active', v)} />
                </div>
            </FormModal>

            <MasterModal open={!!history} onClose={() => setHistory(null)} dismissible title="Versions" description={history?.name}>
                <ul className="divide-y divide-slate-100 px-5 sm:px-7">
                    {history?.versions?.map((v, i) => (
                        <li key={v.id} className="flex items-center justify-between gap-4 py-4">
                            <div className="min-w-0 text-sm">
                                <p className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                                    Version {v.version}
                                    {i === 0 && <Badge tone="success">Current</Badge>}
                                </p>
                                <p className="mt-0.5 text-slate-600">
                                    Published {formatDate(v.published_at)}
                                    {v.uploaded_by_name ? ` by ${v.uploaded_by_name}` : ''}
                                </p>
                                {v.change_note && <p className="mt-0.5 text-slate-600">{v.change_note}</p>}
                            </div>
                            <Button size="sm" variant="outline" onClick={() => view(history, v.id)}>
                                Read
                            </Button>
                        </li>
                    ))}
                    {!history?.versions?.length && <li className="py-12 text-center text-sm text-slate-500">No document has been uploaded for this policy.</li>}
                </ul>
            </MasterModal>

            {viewing && <PolicyViewer key={`${viewing.policy.id}-${viewing.version}`} policy={viewing.policy} version={viewing.version} onVersion={(version) => setViewing({ ...viewing, version })} onClose={() => setViewing(null)} />}
        </AdminPage>
    );
};

const PolicyViewer = ({ policy, version, onVersion, onClose }: { policy: Policy; version?: number; onVersion: (id: number) => void; onClose: () => void }) => {
    const current = policy.versions?.find((v) => v.id === version);
    const fileName = current?.file_name || String(policy.document || '').split('/').pop()?.split('?')[0] || 'policy';
    const ext = fileName.split('.').pop()?.toLowerCase();
    const [blob, setBlob] = useState<Blob | null>(null);
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const docx = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let gone = false;
        (async () => {
            try {
                const res = await fetch(`${API_BASE_URL}${ENDPOINT}${policy.id}/file/${version ? `?version=${version}` : ''}`, { headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` } });
                if (!res.ok) throw new Error((await res.json().catch(() => null))?.detail || 'The document could not be loaded.');
                const file = await res.blob();
                if (ext === 'txt') setText(await file.text());
                if (gone) return;
                setBlob(file);
                if (ext === 'docx') {
                    const { renderAsync } = await import('docx-preview');
                    if (!gone && docx.current) await renderAsync(file, docx.current, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: false });
                }
            } catch (e: any) {
                if (!gone) setError(e.message);
            }
        })();
        return () => {
            gone = true;
        };
    }, [policy.id, version, ext]);

    const download = () => {
        const url = URL.createObjectURL(blob!);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <MasterModal open onClose={onClose} dismissible size="xl" title={policy.name} description={current ? `Version ${current.version}, published ${formatDate(current.published_at)}` : undefined}>
            <ModalBody>
                <div className="min-h-[50vh] overflow-x-auto">
                    {error ? (
                        <p className="py-20 text-center text-sm text-rose-700">{error}</p>
                    ) : !blob ? (
                        <p className="py-20 text-center text-sm text-slate-500">Loading the document…</p>
                    ) : ext === 'pdf' ? (
                        <PdfCanvasViewer blob={blob} />
                    ) : ext === 'txt' ? (
                        <pre className="whitespace-pre-wrap break-words bg-transparent p-0 text-sm text-slate-800">{text}</pre>
                    ) : ext !== 'docx' ? (
                        <p className="py-20 text-center text-sm text-slate-600">This file type cannot be shown here. Download it to read it.</p>
                    ) : null}
                    <div ref={docx} />
                </div>
            </ModalBody>
            <ModalFooter>
                {(policy.versions?.length || 0) > 1 && (
                    <select aria-label="Version" className="form-select mr-auto h-11 w-auto rounded-xl py-0 pr-9" value={version} onChange={(e) => onVersion(Number(e.target.value))}>
                        {policy.versions!.map((v) => (
                            <option key={v.id} value={v.id}>
                                Version {v.version}
                            </option>
                        ))}
                    </select>
                )}
                <Button disabled={!blob} onClick={download}>
                    <IconDownload /> Download
                </Button>
            </ModalFooter>
        </MasterModal>
    );
};

export default AdminCompanyPolicies;
