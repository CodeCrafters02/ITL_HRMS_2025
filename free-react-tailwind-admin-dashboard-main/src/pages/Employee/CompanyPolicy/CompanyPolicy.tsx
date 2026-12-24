import { useEffect, useRef, useState } from 'react';
import PdfCanvasViewer from '../../../components/Common/PdfCanvasViewer';
import IconFile from '../../../components/Icon/IconFile';
import { AdminPage, Button, formatDate, MasterModal, ModalFooter, notifyError, ServerTable, usePage, useServerTable } from '../../../components/Master';
import { CompanyPolicy, fetchPolicyFile } from './api';

const typeOf = (p: CompanyPolicy) => (p.file_name || '').split('.').pop()?.toLowerCase() || '';
const about = (p: CompanyPolicy) => `Version ${p.version || '1.0'}, published ${p.published_at ? formatDate(p.published_at) : 'on an unknown date'}`;
const save = (blob: Blob, p: CompanyPolicy) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = p.file_name || p.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

const CompanyPolicyPage = () => {
    usePage('Company policies');
    const table = useServerTable<CompanyPolicy>({ endpoint: '/employee/employee-companypolicies/', pageSize: 12 });
    const [viewing, setViewing] = useState<CompanyPolicy | null>(null);
    const [busy, setBusy] = useState<number | null>(null);
    const download = async (p: CompanyPolicy) => {
        setBusy(p.id);
        try {
            save(await fetchPolicyFile(p.id), p);
        } catch (e: any) {
            notifyError(e.message, 'The policy was not downloaded');
        } finally {
            setBusy(null);
        }
    };
    return (
        <AdminPage description="The rules and guides that apply to everyone here. You always see the latest version.">
            <ServerTable
                table={table}
                columns={[]}
                rowKey={(p) => p.id}
                noun="policies"
                title="Policies"
                searchPlaceholder="Policy name"
                emptyIcon={<IconFile />}
                emptyTitle="No policies yet"
                emptyDescription="Policies appear here once HR publishes them."
                renderCard={(p) => (
                    <article className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 p-5">
                        <div className="mb-4 flex items-start gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand" aria-hidden="true">
                                <IconFile className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                                <h3 className="break-words text-base font-extrabold text-slate-900">{p.name}</h3>
                                <p className="mt-0.5 text-[13px] text-slate-600">{about(p)}</p>
                            </div>
                        </div>
                        {p.document ? (
                            <div className="mt-auto grid grid-cols-2 gap-2">
                                <Button variant="outline" onClick={() => setViewing(p)} aria-label={`Read ${p.name}`}>
                                    Read
                                </Button>
                                <Button variant="secondary" loading={busy === p.id} onClick={() => download(p)} aria-label={`Download ${p.name}`}>
                                    Download
                                </Button>
                            </div>
                        ) : (
                            <p className="mt-auto text-sm text-amber-800">The document is missing. Ask HR to upload it again.</p>
                        )}
                    </article>
                )}
            />
            {viewing && <Reader policy={viewing} onClose={() => setViewing(null)} />}
        </AdminPage>
    );
};

const Reader = ({ policy, onClose }: { policy: CompanyPolicy; onClose: () => void }) => {
    const [blob, setBlob] = useState<Blob | null>(null);
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const page = useRef<HTMLDivElement>(null);
    const type = typeOf(policy);

    useEffect(() => {
        let stop = false;
        fetchPolicyFile(policy.id)
            .then(async (file) => {
                if (type === 'txt') setText(await file.text());
                if (type === 'docx') {
                    const { renderAsync } = await import('docx-preview');
                    if (stop || !page.current) return;
                    await renderAsync(file, page.current, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: false });
                }
                if (!stop) setBlob(type === 'pdf' ? new Blob([file], { type: 'application/pdf' }) : file);
            })
            .catch((e) => !stop && setError(e.message || 'The document could not be opened.'));
        return () => {
            stop = true;
        };
    }, [policy.id, type]);

    return (
        <MasterModal open onClose={onClose} dismissible size="xl" icon={<IconFile />} title={policy.name} description={about(policy)}>
            <div className="h-[60dvh] overflow-auto bg-slate-50">
                {error ? (
                    <p className="p-10 text-center text-sm font-semibold text-rose-700">{error}</p>
                ) : !blob ? (
                    <p className="p-10 text-center text-sm text-slate-600">Opening the document…</p>
                ) : type === 'pdf' ? (
                    <PdfCanvasViewer blob={blob} />
                ) : type === 'txt' ? (
                    <pre className="whitespace-pre-wrap break-words p-5 font-sans text-sm leading-relaxed text-slate-800">{text}</pre>
                ) : type !== 'docx' ? (
                    <p className="p-10 text-center text-sm text-slate-600">This kind of file cannot be shown here. Download it to read it.</p>
                ) : null}
                <div ref={page} className={type === 'docx' && !error ? '' : 'hidden'} />
            </div>
            <ModalFooter>
                <Button variant="secondary" onClick={onClose}>
                    Close
                </Button>
                <Button disabled={!blob} onClick={() => blob && save(blob, policy)}>
                    Download
                </Button>
            </ModalFooter>
        </MasterModal>
    );
};

export default CompanyPolicyPage;
