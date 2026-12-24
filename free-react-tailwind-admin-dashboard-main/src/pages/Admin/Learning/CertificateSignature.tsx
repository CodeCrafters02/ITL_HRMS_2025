import { Button, EmptyState, FilePicker, FormField, FormGrid, FormModal, notifyError, SectionCard, useCrud } from '../../../components/Master';
import IconPencilPaper from '../../../components/Icon/IconPencilPaper';
import { LoadError, Loading, useFetch } from '../../../components/Performance';

type Signature = { id: number; signature_image_url: string | null; signatory_name: string; signatory_title: string };
const URL = '/employee/certificate-signatures/';

const CertificateSignature = () => {
    const { data, loading, error, reload } = useFetch<Signature[]>(URL, []);
    const crud = useCrud<Signature, { name: string; title: string; file: File | null }>({ endpoint: URL, blank: { name: '', title: '', file: null }, toForm: (s) => ({ name: s.signatory_name || '', title: s.signatory_title || '', file: null }), noun: 'signature', onSaved: reload });
    const row = data[0];
    const save = () => {
        if (!crud.editing && !crud.form.file) return notifyError('Choose a picture of the signature.', 'No picture chosen');
        const d = new FormData();
        d.append('signatory_name', crud.form.name.trim());
        d.append('signatory_title', crud.form.title.trim());
        if (crud.form.file) d.append('signature_image', crud.form.file);
        return crud.save(d);
    };
    return (
        <SectionCard title="Certificate signature" description="Printed on every new course certificate. Older certificates keep theirs.">
            {error ? (
                <LoadError message={error} onRetry={reload} />
            ) : loading && !row ? (
                <Loading rows={1} />
            ) : row ? (
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    <span className="flex h-28 w-full items-center justify-center rounded-2xl border border-slate-200 bg-white p-3 sm:w-64">{row.signature_image_url && <img src={row.signature_image_url} alt={`Signature of ${row.signatory_name}`} className="max-h-full max-w-full object-contain" />}</span>
                    <div>
                        <p className="font-bold text-slate-900">{row.signatory_name || 'No name'}</p>
                        <p className="text-sm text-slate-600">{row.signatory_title}</p>
                        <div className="mt-4 flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => crud.edit(row)}>
                                Change signature
                            </Button>
                            <Button size="sm" variant="outline-danger" onClick={() => crud.remove(row, 'the signature', 'New certificates show a plain signature line until you add another.')}>
                                Delete
                            </Button>
                        </div>
                    </div>
                </div>
            ) : (
                <EmptyState icon={<IconPencilPaper />} title="No signature yet" description="Certificates show a plain signature line until you add one." action={<Button onClick={crud.add}>Add signature</Button>} />
            )}
            <FormModal open={crud.open} onClose={crud.close} title={crud.editing ? 'Change signature' : 'Add signature'} saving={crud.saving} submitLabel="Save signature" onSubmit={save}>
                <div className="space-y-5">
                    <FormGrid>
                        <FormField label="Name" htmlFor="sig_name" required>
                            <input id="sig_name" required maxLength={150} className="form-input" value={crud.form.name} onChange={(e) => crud.set('name', e.target.value)} />
                        </FormField>
                        <FormField label="Job title" htmlFor="sig_title">
                            <input id="sig_title" maxLength={150} className="form-input" value={crud.form.title} onChange={(e) => crud.set('title', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    <FilePicker id="sig_file" accept="image/png,image/jpeg" file={crud.form.file} onPick={(f) => crud.set('file', f)} hint="PNG with a clear background looks best" currentImage={crud.editing?.signature_image_url} />
                </div>
            </FormModal>
        </SectionCard>
    );
};

export default CertificateSignature;
