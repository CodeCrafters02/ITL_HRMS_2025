import { useEffect, useState } from 'react';
import IconBox from '../../components/Icon/IconBox';
import { AdminPage, apiRequest, Badge, Button, Column, EmptyState, FilePicker, FilterSelect, formatDate, FormField, FormGrid, FormModal, notifyError, notifySuccess, SearchInput, SectionCard, Segmented, ServerTable, usePage, useServerTable } from '../../components/Master';
import { count, fileFits, money, StatusCell, statusOptions, withdraw } from '../../components/MyWork';
import { LoadError, Loading, useFetch } from '../../components/Performance';

type Request = { id: number; item_name: string; requested_quantity: number | null; remarks: string | null; approval_status: string; image_url: string | null; related_supply_item: number | null; related_fixed_asset: number | null; created_at: string; admin_action_type?: string | null; employee_payment_amount?: string | null };
type Supply = { id: number; item_name: string; sub_category: string | null; unit_price: string | null; image: string | null; available_quantity: number; max_per_order: number | null };
type Asset = { id: number; asset_tag: string; model_brand: string | null; category?: string | null };
const ACTIONS: Record<string, string> = { repair: 'It will be repaired', change: 'It will be replaced' };
type Kind = 'core' | 'supply';

const AssetRequests = () => {
    usePage('Assets and supplies');
    const [kind, setKind] = useState<Kind>('core');
    const [ask, setAsk] = useState<Kind | null>(null);
    const [assetId, setAssetId] = useState('');
    const [version, setVersion] = useState(0);
    const assets = useFetch<Asset[]>('/app/fixed-assets/?page_size=100', []);
    const report = (id = '') => {
        setAssetId(id);
        setAsk('core');
    };
    const sent = (k: Kind) => {
        setAsk(null);
        setKind(k);
        setVersion((v) => v + 1);
    };
    return (
        <AdminPage
            description="Report a problem with your equipment, ask for something new, or order office supplies."
            actions={
                <>
                    <Button variant="secondary" onClick={() => report()}>
                        Ask for equipment
                    </Button>
                    <Button onClick={() => setAsk('supply')}>Order supplies</Button>
                </>
            }
        >
            <SectionCard title="Equipment you have">
                {assets.error ? (
                    <LoadError message={assets.error} onRetry={assets.reload} />
                ) : assets.loading ? (
                    <Loading rows={2} />
                ) : assets.data.length ? (
                    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                        {assets.data.map((a) => (
                            <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-slate-200 p-4">
                                <div className="min-w-0 flex-1 basis-40">
                                    <p className="break-words font-bold text-slate-900">{a.model_brand || a.category || 'Equipment'}</p>
                                    <p className="break-words text-[13px] text-slate-600">{a.asset_tag}</p>
                                </div>
                                <Button size="sm" variant="outline" onClick={() => report(String(a.id))} aria-label={`Report a problem with ${a.asset_tag}`}>
                                    Report a problem
                                </Button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-slate-600">No equipment is registered to you.</p>
                )}
            </SectionCard>
            <Segmented
                label="Requests"
                value={kind}
                onChange={setKind}
                options={[
                    { value: 'core', label: 'Equipment' },
                    { value: 'supply', label: 'Supplies' },
                ]}
            />
            <Requests key={`${kind}${version}`} kind={kind} onAsk={() => (kind === 'core' ? report() : setAsk('supply'))} />
            {ask === 'core' && <EquipmentForm assets={assets.data} start={assetId} onClose={() => setAsk(null)} onSent={() => sent('core')} />}
            {ask === 'supply' && <Shop onClose={() => setAsk(null)} onSent={() => sent('supply')} />}
        </AdminPage>
    );
};

const Requests = ({ kind, onAsk }: { kind: Kind; onAsk: () => void }) => {
    const table = useServerTable<Request>({ endpoint: '/app/asset-requests/', params: { kind }, filters: { approval_status: '' } });
    const supply = kind === 'supply';
    const columns: Column<Request>[] = [
        {
            key: 'item',
            header: supply ? 'Item' : 'About',
            render: (r) => (
                <div className="min-w-0">
                    <span className="block break-words font-semibold text-slate-900">{r.related_supply_item || r.related_fixed_asset ? r.item_name : 'New equipment'}</span>
                    {supply && <span className="block text-[13px] text-slate-500">Quantity {r.requested_quantity ?? 1}</span>}
                </div>
            ),
        },
        { key: 'text', header: supply ? 'Note' : 'What you wrote', render: (r) => <span className="line-clamp-2 max-w-sm break-words">{r.remarks || 'Nothing'}</span> },
        { key: 'date', header: 'Sent', render: (r) => formatDate(r.created_at) },
        {
            key: 'status',
            header: 'Status',
            render: (r) => (
                <>
                    <StatusCell status={r.approval_status} />
                    {r.approval_status === 'approved' && ACTIONS[(r.admin_action_type || '').toLowerCase()] && <p className="mt-1.5 text-[13px] text-slate-600">{ACTIONS[r.admin_action_type!.toLowerCase()]}</p>}
                    {Number(r.employee_payment_amount) > 0 && <p className="mt-1 text-[13px] text-slate-600">You pay {money(r.employee_payment_amount)}</p>}
                </>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) =>
                r.approval_status === 'pending' && (
                    <Button size="sm" variant="outline-danger" onClick={async () => (await withdraw(`/app/asset-requests/${r.id}/`, 'Withdraw this request?', supply ? `${r.item_name} goes back to stock.` : 'HR will no longer see it.')) && table.reload()}>
                        Withdraw
                    </Button>
                ),
        },
    ];
    return (
        <ServerTable
            table={table}
            columns={columns}
            rowKey={(r) => r.id}
            noun="requests"
            title={supply ? 'Supplies you ordered' : 'Equipment requests'}
            searchPlaceholder={supply ? 'Item or note' : 'Equipment or text'}
            filters={<FilterSelect label="Status" allLabel="All statuses" value={table.filters.approval_status} onChange={(v) => table.setFilter('approval_status', v)} options={statusOptions('pending', 'approved', 'rejected')} />}
            emptyIcon={<IconBox />}
            emptyTitle={supply ? 'No supplies ordered yet' : 'No equipment requests yet'}
            emptyDescription={supply ? 'Choose what you need from the office stock.' : 'Something broken or missing? Tell HR about it.'}
            emptyAction={<Button onClick={onAsk}>{supply ? 'Order supplies' : 'Ask for equipment'}</Button>}
        />
    );
};

const EquipmentForm = ({ assets, start, onClose, onSent }: { assets: Asset[]; start: string; onClose: () => void; onSent: () => void }) => {
    const [asset, setAsset] = useState(start);
    const [text, setText] = useState('');
    const [photo, setPhoto] = useState<File | null>(null);
    const [saving, setSaving] = useState(false);
    const send = async () => {
        if (!fileFits(photo)) return;
        const body = new FormData();
        if (asset) body.append('related_fixed_asset', asset);
        body.append('remarks', text.trim());
        if (photo) body.append('image', photo);
        setSaving(true);
        try {
            await apiRequest('/app/asset-requests/', { method: 'POST', body });
            notifySuccess('Request sent to HR');
            onSent();
        } catch (e: any) {
            notifyError(e.message, 'Your request was not sent');
            setSaving(false);
        }
    };
    return (
        <FormModal open onClose={onClose} title={asset ? 'Report a problem' : 'Ask for equipment'} description="HR checks the request and tells you what happens next." icon={<IconBox />} saving={saving} submitLabel="Send request" onSubmit={send}>
            <FormGrid>
                <FormField label="Which equipment?" htmlFor="asset-id" wide>
                    <select id="asset-id" className="form-select" value={asset} onChange={(e) => setAsset(e.target.value)}>
                        <option value="">Something I do not have yet</option>
                        {assets.map((a) => (
                            <option key={a.id} value={a.id}>
                                {a.asset_tag} {a.model_brand ? `(${a.model_brand})` : ''}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField label={asset ? 'What is wrong?' : 'What do you need, and why?'} htmlFor="asset-text" required wide>
                    <textarea id="asset-text" className="form-textarea" rows={4} required maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
                </FormField>
                <FormField label="Photo" htmlFor="asset-photo" hint="Optional" wide>
                    <FilePicker id="asset-photo" accept="image/png,image/jpeg,image/webp" file={photo} onPick={setPhoto} hint="PNG or JPG, up to 10 MB" />
                </FormField>
            </FormGrid>
        </FormModal>
    );
};

const Shop = ({ onClose, onSent }: { onClose: () => void; onSent: () => void }) => {
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [cart, setCart] = useState<Record<number, { item: Supply; n: number }>>({});
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const stock = useFetch<Supply[]>(`/app/supply-items/?page_size=100&search=${encodeURIComponent(query)}`, []);
    useEffect(() => {
        const t = setTimeout(() => setQuery(search.trim()), 350);
        return () => clearTimeout(t);
    }, [search]);
    const lines = Object.values(cart);
    const pieces = lines.reduce((n, l) => n + l.n, 0);
    const total = lines.reduce((n, l) => n + l.n * Number(l.item.unit_price || 0), 0);
    const put = (item: Supply, n: number) =>
        setCart((c) => {
            const { [item.id]: _, ...rest } = c;
            return n > 0 ? { ...c, [item.id]: { item, n } } : rest;
        });
    const send = async () => {
        if (!lines.length) return notifyError('Choose at least one item from the list.', 'Your order is empty');
        setSaving(true);
        try {
            await apiRequest('/app/asset-requests/order/', { method: 'POST', body: { items: lines.map((l) => ({ id: l.item.id, quantity: l.n })), remarks: note.trim() } });
            notifySuccess(`Ordered ${count(pieces, 'item')}`);
            onSent();
        } catch (e: any) {
            notifyError(e.message, 'Nothing was ordered');
            stock.reload();
            setSaving(false);
        }
    };
    return (
        <FormModal open onClose={onClose} size="xl" title="Order supplies" description={lines.length ? `${count(pieces, 'item')}${total ? `, worth ${money(total)}` : ''}` : 'Choose what you need. HR approves the order.'} icon={<IconBox />} saving={saving} submitLabel="Send order" onSubmit={send}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search the stock" />
            <div className="mt-4" aria-live="polite">
                {stock.error ? (
                    <LoadError message={stock.error} onRetry={stock.reload} />
                ) : stock.loading && !stock.data.length ? (
                    <Loading />
                ) : stock.data.length ? (
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {stock.data.map((s) => {
                            const n = cart[s.id]?.n || 0;
                            const max = Math.min(s.available_quantity, s.max_per_order || s.available_quantity);
                            return (
                                <li key={s.id} className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 ${n ? 'border-brand bg-brand/[0.04]' : 'border-slate-200'}`}>
                                    {s.image ? (
                                        <img src={s.image} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                                    ) : (
                                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500" aria-hidden="true">
                                            <IconBox className="h-6 w-6" />
                                        </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="break-words text-sm font-bold text-slate-900">{s.item_name}</p>
                                        <p className="text-[13px] text-slate-600">{max > 0 ? `${s.available_quantity} in stock, up to ${max} each time` : 'Out of stock'}</p>
                                    </div>
                                    {max > 0 ? (
                                        n ? (
                                            <div className="flex shrink-0 items-center rounded-xl border border-slate-200 bg-white">
                                                <Step label={`One less ${s.item_name}`} onClick={() => put(s, n - 1)}>
                                                    −
                                                </Step>
                                                <span className="w-6 text-center text-sm font-bold tabular-nums">{n}</span>
                                                <Step label={`One more ${s.item_name}`} disabled={n >= max} onClick={() => put(s, n + 1)}>
                                                    +
                                                </Step>
                                            </div>
                                        ) : (
                                            <Button size="sm" variant="outline" type="button" onClick={() => put(s, 1)} aria-label={`Add ${s.item_name}`}>
                                                Add
                                            </Button>
                                        )
                                    ) : (
                                        <Badge tone="neutral">None left</Badge>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <EmptyState icon={<IconBox />} title={query ? 'Nothing found' : 'The stock is empty'} description={query ? 'Try a shorter or different word.' : 'Items appear here once HR adds them.'} />
                )}
            </div>
            <div className="mt-5">
                <FormField label="Note for HR" htmlFor="order-note" hint="Optional">
                    <textarea id="order-note" className="form-textarea" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                </FormField>
            </div>
        </FormModal>
    );
};

const Step = ({ label, ...props }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" aria-label={label} className="flex h-11 w-10 items-center justify-center rounded-xl text-lg font-bold text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:opacity-40" {...props} />;

export default AssetRequests;
