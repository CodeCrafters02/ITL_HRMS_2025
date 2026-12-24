import { useCallback, useEffect, useState } from 'react';
import IconPaperclip from '../../components/Icon/IconPaperclip';
import IconPlus from '../../components/Icon/IconPlus';
import IconServer from '../../components/Icon/IconServer';
import {
    AdminPage, API_BASE_URL, apiRequest, Badge, Button, Column, confirmDanger, Decide, DetailGrid, EditDelete, fetchOptions, FilePicker, FilterSelect, formatDate, FormField, FormGrid, FormModal,
    IconButton, Identity, MasterModal, ModalBody, notifyError, notifySuccess, Segmented, ServerTable, Tone, useCrud, usePage, useServerTable,
} from '../../components/Master';

type View = 'requests' | 'equipment' | 'supplies';
type DocTarget = { field: 'fixed_asset' | 'supply_item'; id: number; label: string };
type Props = { onDocs: (d: DocTarget) => void; tabs: JSX.Element };
type Option = { value: string; label: string };
const money = (v: any) => (v === null || v === undefined || v === '' ? 'Not set' : `₹${Number(v).toLocaleString('en-IN')}`);
const opts = (map: Record<string, string>): Option[] => Object.entries(map).map(([value, label]) => ({ value, label }));
const CATEGORY = { laptop: 'Laptop', monitor: 'Monitor', server: 'Server', furniture: 'Furniture', other: 'Other' } as Record<string, string>;
const ASSET_STATUS: Record<string, [string, Tone]> = { available: ['Available', 'success'], in_use: ['In use', 'primary'], repair: ['In repair', 'warning'], scrapped: ['Scrapped', 'neutral'] };
const KIND = { peripherals: 'Peripherals', stationery: 'Stationery', swag: 'Swag', cables: 'Cables', other: 'Other' } as Record<string, string>;
const UNIT = { pcs: 'Pieces', box: 'Box', pack: 'Pack', meters: 'Metres' } as Record<string, string>;
const DECISION: Record<string, [string, Tone]> = { pending: ['Waiting', 'warning'], approved: ['Approved', 'success'], rejected: ['Rejected', 'danger'], mixed: ['Partly decided', 'violet'] };
const nameOf = (e: any) => [e.first_name, e.last_name].filter(Boolean).join(' ').trim() || e.employee_id || 'No name';

const Select = ({ id, value, onChange, options, empty, ...rest }: { id: string; value: string; onChange: (v: string) => void; options: Option[]; empty?: string; required?: boolean }) => (
    <select id={id} className="form-select" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (
            <option key={o.value} value={o.value}>
                {o.label}
            </option>
        ))}
    </select>
);

const AdminAssetsInventory = () => {
    usePage('Assets and inventory');
    const [view, setView] = useState<View>('requests');
    const [docs, setDocs] = useState<DocTarget | null>(null);
    const tabs = (
        <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
                { value: 'requests', label: 'Requests' },
                { value: 'equipment', label: 'Equipment' },
                { value: 'supplies', label: 'Supplies' },
            ]}
        />
    );
    const View = view === 'requests' ? Requests : view === 'equipment' ? Equipment : Supplies;
    return (
        <>
            <View tabs={tabs} onDocs={setDocs} />
            {docs && <Documents target={docs} onClose={() => setDocs(null)} />}
        </>
    );
};

/* ───────── Equipment: things with a tag, given to one person ───────── */
const BLANK_ASSET = { asset_tag: '', serial_number: '', category: 'laptop', model_brand: '', purchase_date: '', cost_price: '', assigned_to: '', assignment_date: '', warranty_expiry: '', status: 'available', notes: '' };

const Equipment = ({ onDocs, tabs }: Props) => {
    const ENDPOINT = '/app/fixed-assets/';
    const table = useServerTable<any>({ endpoint: ENDPOINT });
    const [people, setPeople] = useState<any[]>([]);
    useEffect(() => {
        fetchOptions('/app/employee/').then(setPeople);
    }, []);
    const crud = useCrud<any, typeof BLANK_ASSET>({
        endpoint: ENDPOINT,
        blank: BLANK_ASSET,
        toForm: (r) => Object.fromEntries(Object.keys(BLANK_ASSET).map((k) => [k, String((k === 'assigned_to' && r[k] && typeof r[k] === 'object' ? r[k].id : r[k]) ?? '')])) as typeof BLANK_ASSET,
        noun: 'equipment',
        onSaved: table.reload,
    });
    const { form, set } = crud;
    const save = () => {
        if (form.status === 'in_use' && !form.assigned_to) return notifyError('Equipment that is in use needs a person. Choose who has it, or change the status.', 'Who is using it?');
        return crud.save({ ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null])), cost_price: form.cost_price ? Number(form.cost_price) : null, assigned_to: form.assigned_to ? Number(form.assigned_to) : null });
    };
    const text = (key: keyof typeof BLANK_ASSET, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <FormField label={label} htmlFor={key} required={props.required}>
            <input id={key} className="form-input" value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
        </FormField>
    );
    const add = (
        <Button onClick={crud.add}>
            <IconPlus /> Add equipment
        </Button>
    );
    const columns: Column<any>[] = [
        { key: 'tag', header: 'Equipment', sortKey: 'asset_tag', render: (r) => <Identity square name={r.model_brand || CATEGORY[r.category] || r.asset_tag} secondary={r.asset_tag} /> },
        { key: 'category', header: 'Category', sortKey: 'category', render: (r) => CATEGORY[r.category] || r.category },
        { key: 'status', header: 'Status', sortKey: 'status', render: (r) => <Badge tone={ASSET_STATUS[r.status]?.[1]}>{ASSET_STATUS[r.status]?.[0] || r.status}</Badge> },
        {
            key: 'person',
            header: 'Given to',
            render: (r) =>
                r.assigned_to_name ? (
                    <span>
                        {r.assigned_to_name}
                        {r.assignment_date && <span className="block text-[13px] text-slate-500">Since {formatDate(r.assignment_date)}</span>}
                    </span>
                ) : (
                    'Nobody'
                ),
        },
        { key: 'cost', header: 'Cost', hideBelow: 'xl', render: (r) => money(r.cost_price) },
        { key: 'warranty', header: 'Warranty until', hideBelow: 'xl', render: (r) => formatDate(r.warranty_expiry) || 'Not set' },
        { key: 'actions', header: 'Actions', align: 'right', render: (r) => <RowButtons name={r.asset_tag} onDocs={() => onDocs({ field: 'fixed_asset', id: r.id, label: r.asset_tag })} onEdit={() => crud.edit(r)} onDelete={() => crud.remove(r, r.asset_tag, 'Its documents are deleted too.')} /> },
    ];
    return (
        <AdminPage description="Laptops, monitors, furniture and other items with their own tag." actions={<>{tabs}{add}</>}>
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="items" title="Equipment" searchPlaceholder="Tag, serial number or model" emptyIcon={<IconServer />} emptyTitle="No equipment yet" emptyDescription="Add the items your company owns and who is using them." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={crud.editing ? 'Edit equipment' : 'Add equipment'} saving={crud.saving} submitLabel={crud.editing ? 'Save changes' : 'Add equipment'} onSubmit={save}>
                <FormGrid>
                    {text('asset_tag', 'Tag', { required: true, autoFocus: true, placeholder: 'LAP-014' })}
                    {text('serial_number', 'Serial number')}
                    <FormField label="Category" htmlFor="category">
                        <Select id="category" value={form.category} onChange={(v) => set('category', v)} options={opts(CATEGORY)} />
                    </FormField>
                    {text('model_brand', 'Model or brand')}
                    <FormField label="Given to" htmlFor="assigned_to">
                        <Select
                            id="assigned_to"
                            value={form.assigned_to}
                            empty="Nobody"
                            onChange={(v) => {
                                set('assigned_to', v);
                                // Repair and scrapped stay as they are
                                if (['available', 'in_use'].includes(form.status)) set('status', v ? 'in_use' : 'available');
                            }}
                            options={people.map((p) => ({ value: String(p.id), label: nameOf(p) }))}
                        />
                    </FormField>
                    {text('assignment_date', 'Given on', { type: 'date' })}
                    <FormField label="Status" htmlFor="status">
                        <Select id="status" value={form.status} onChange={(v) => set('status', v)} options={Object.entries(ASSET_STATUS).map(([value, [label]]) => ({ value, label }))} />
                    </FormField>
                    {text('cost_price', 'Cost in rupees', { type: 'number', min: 0, step: '0.01' })}
                    {text('purchase_date', 'Bought on', { type: 'date' })}
                    {text('warranty_expiry', 'Warranty until', { type: 'date' })}
                    <FormField label="Notes" htmlFor="notes" wide>
                        <textarea id="notes" className="form-textarea min-h-[80px]" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

/* ───────── Supplies: things counted in stock ───────── */
const BLANK_SUPPLY = { item_code: '', item_name: '', sub_category: 'peripherals', total_stock: '0', available_quantity: '0', reorder_level: '0', max_per_order: '10', unit_price: '', unit_of_measure: 'pcs', last_restocked: '', vendor_details: '', notes: '' };

const Supplies = ({ onDocs, tabs }: Props) => {
    const ENDPOINT = '/app/supply-items/';
    const table = useServerTable<any>({ endpoint: ENDPOINT });
    const [image, setImage] = useState<File | null>(null);
    const crud = useCrud<any, typeof BLANK_SUPPLY>({
        endpoint: ENDPOINT,
        blank: BLANK_SUPPLY,
        toForm: (r) => Object.fromEntries(Object.keys(BLANK_SUPPLY).map((k) => [k, String(r[k] ?? '')])) as typeof BLANK_SUPPLY,
        noun: 'item',
        onSaved: table.reload,
    });
    const { form, set, editing } = crud;
    const start = (open: () => void) => {
        setImage(null);
        open();
    };
    const save = async () => {
        if (Number(form.available_quantity) > Number(form.total_stock)) return notifyError('The available number cannot be higher than the total stock.', 'Check the stock');
        const data = new FormData();
        Object.entries(form).forEach(([k, v]) => (v !== '' || editing) && data.append(k, v.trim()));
        if (image) data.append('image', image);
        return crud.save(data);
    };
    const text = (key: keyof typeof BLANK_SUPPLY, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
        const { hint, ...input } = props;
        return (
            <FormField label={label} htmlFor={key} required={input.required} hint={hint}>
                <input id={key} className="form-input" value={form[key]} onChange={(e) => set(key, e.target.value)} {...input} />
            </FormField>
        );
    };
    const number = { type: 'number', min: 0, required: true } as const;
    const add = (
        <Button onClick={() => start(crud.add)}>
            <IconPlus /> Add item
        </Button>
    );
    const src = (r: any) => (r?.image ? new URL(r.image, API_BASE_URL).href : undefined);
    const columns: Column<any>[] = [
        { key: 'item', header: 'Item', sortKey: 'item_name', render: (r) => <Identity square name={r.item_name} secondary={r.item_code} src={src(r)} /> },
        { key: 'kind', header: 'Category', sortKey: 'sub_category', render: (r) => KIND[r.sub_category] || r.sub_category },
        {
            key: 'stock',
            header: 'In stock',
            sortKey: 'available_quantity',
            render: (r) => (
                <span className="flex flex-wrap items-center gap-2">
                    <span>
                        <b className="text-slate-900">{r.available_quantity}</b> of {r.total_stock}
                    </span>
                    {r.available_quantity === 0 ? <Badge tone="danger">Out of stock</Badge> : r.reorder_level > 0 && r.available_quantity <= r.reorder_level && <Badge tone="warning">Running low</Badge>}
                </span>
            ),
        },
        { key: 'price', header: 'Unit price', render: (r) => money(r.unit_price) },
        { key: 'max', header: 'Most per order', hideBelow: 'xl', render: (r) => r.max_per_order },
        { key: 'restocked', header: 'Last restocked', hideBelow: 'xl', render: (r) => formatDate(r.last_restocked) || 'Not set' },
        { key: 'actions', header: 'Actions', align: 'right', render: (r) => <RowButtons name={r.item_name} onDocs={() => onDocs({ field: 'supply_item', id: r.id, label: r.item_name })} onEdit={() => start(() => crud.edit(r))} onDelete={() => crud.remove(r, r.item_name, 'Its documents are deleted too.')} /> },
    ];
    return (
        <AdminPage description="Items employees can order from stock." actions={<>{tabs}{add}</>}>
            <ServerTable table={table} columns={columns} rowKey={(r) => r.id} noun="items" title="Supplies" searchPlaceholder="Code, name or vendor" emptyIcon={<IconServer />} emptyTitle="No supplies yet" emptyDescription="Add items such as headsets or notebooks so employees can order them." emptyAction={add} />
            <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit item' : 'Add item'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Add item'} onSubmit={save}>
                <FormGrid>
                    {text('item_name', 'Name', { required: true, autoFocus: true })}
                    {text('item_code', 'Code', { required: true, placeholder: 'HS-01' })}
                    <FormField label="Category" htmlFor="sub_category">
                        <Select id="sub_category" value={form.sub_category} onChange={(v) => set('sub_category', v)} options={opts(KIND)} />
                    </FormField>
                    <FormField label="Counted in" htmlFor="unit_of_measure">
                        <Select id="unit_of_measure" value={form.unit_of_measure} onChange={(v) => set('unit_of_measure', v)} options={opts(UNIT)} />
                    </FormField>
                    {text('total_stock', 'Total stock', number)}
                    {text('available_quantity', 'Available now', number)}
                    {text('reorder_level', 'Warn when stock falls to', number)}
                    {text('max_per_order', 'Most per order', { ...number, min: 1 })}
                    {text('unit_price', 'Unit price in rupees', { type: 'number', min: 0, step: '0.01' })}
                    {text('last_restocked', 'Last restocked', { type: 'date' })}
                    <FormField label="Vendor" htmlFor="vendor_details" wide>
                        <textarea id="vendor_details" className="form-textarea min-h-[70px]" value={form.vendor_details} onChange={(e) => set('vendor_details', e.target.value)} />
                    </FormField>
                    <FormField label="Notes" htmlFor="notes" wide>
                        <textarea id="notes" className="form-textarea min-h-[70px]" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
                    </FormField>
                    <FormField label="Picture" htmlFor="image" wide>
                        <FilePicker id="image" accept="image/*" file={image} onPick={setImage} currentImage={src(editing)} />
                    </FormField>
                </FormGrid>
            </FormModal>
        </AdminPage>
    );
};

/* ───────── Requests: everything ordered together is decided together ───────── */
type Order = { id: string; batch: string | null; items: any[]; status: string; total: number };
const BLANK_REQUEST = { requested_by: '', item: '', quantity: '1', remarks: '' };

const Requests = ({ tabs }: Props) => {
    // Orders are grouped here, so whole orders are paged: an order is never cut in two
    const table = useServerTable<Order>({
        endpoint: 'orders',
        filters: { approval_status: 'pending' },
        load: async ({ page, page_size, search, approval_status }, signal) => {
            const data = await apiRequest('/app/asset-requests/', { params: { search, approval_status, page_size: 1000 }, signal });
            const orders = new Map<string, any[]>();
            (data.results || data).forEach((r: any) => {
                const key = r.batch_id || String(r.id);
                orders.set(key, [...(orders.get(key) || []), r]);
            });
            const all: Order[] = [...orders].map(([id, items]) => ({
                id,
                batch: items[0].batch_id,
                items,
                status: items.every((i) => i.approval_status === items[0].approval_status) ? items[0].approval_status : 'mixed',
                total: items.reduce((sum, i) => sum + (i.item_price || 0) * (i.requested_quantity || 1), 0),
            }));
            const from = (Number(page) - 1) * Number(page_size);
            return { count: all.length, results: all.slice(from, from + Number(page_size)) };
        },
    });
    const [opened, setOpened] = useState<Order | null>(null);
    const [approving, setApproving] = useState<Order | null>(null);
    const [approval, setApproval] = useState({ admin_action_type: 'other', employee_payment_amount: '0' });
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(false);
    const [form, setForm] = useState(BLANK_REQUEST);
    const [image, setImage] = useState<File | null>(null);
    const [people, setPeople] = useState<any[]>([]);
    const [assets, setAssets] = useState<any[]>([]);
    const [supplies, setSupplies] = useState<any[]>([]);
    const who = (o: Order) => o.items[0].requested_by_name;

    const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
        setBusy(true);
        try {
            await work();
            notifySuccess(done);
            setApproving(null);
            setOpened(null);
            setAdding(false);
        } catch (e: any) {
            notifyError(e.message, failed);
        } finally {
            setBusy(false);
            table.reload();
        }
    };
    const decide = (o: Order, status: string, extra = {}) => apiRequest('/app/asset-requests/batch-action/', { method: 'POST', body: { batch_id: o.id, status, ...extra } });
    const approve = (o: Order) => {
        setApproval({ admin_action_type: o.items.some((i) => i.related_fixed_asset) ? 'repair' : 'other', employee_payment_amount: String(o.total) });
        setApproving(o);
    };
    const reject = async (o: Order) => {
        if (await confirmDanger(`Reject the request of ${who(o)}?`, 'The items go back into stock.', 'Reject request')) run(() => decide(o, 'rejected'), 'Request rejected', 'Your decision was not saved');
    };
    const removeItem = async (item: any) => {
        if (await confirmDanger(`Remove ${item.item_name} from this request?`, 'It goes back into stock unless it was rejected.', 'Remove item')) run(() => apiRequest(`/app/asset-requests/${item.id}/`, { method: 'DELETE' }), 'Item removed', 'The item was not removed');
    };
    const start = () => {
        setForm(BLANK_REQUEST);
        setImage(null);
        setAdding(true);
        if (people.length) return;
        fetchOptions('/app/employee/').then(setPeople);
        fetchOptions('/app/fixed-assets/').then(setAssets);
        fetchOptions('/app/supply-items/').then(setSupplies);
    };
    const create = () => {
        const [kind, id] = form.item.split(':');
        const data = new FormData();
        data.append('requested_by', form.requested_by);
        if (id) data.append(kind, id);
        data.append('requested_quantity', kind === 'related_supply_item' ? form.quantity : '1');
        if (form.remarks.trim()) data.append('remarks', form.remarks.trim());
        if (image) data.append('image', image);
        run(() => apiRequest('/app/asset-requests/', { method: 'POST', body: data }), 'Request added', 'The request was not added');
    };
    const canDecide = (o: Order) => o.items.some((i) => i.approval_status === 'pending');
    const buttons = (o: Order) => <Decide busy={busy} onApprove={() => approve(o)} onReject={() => reject(o)} />;

    const add = (
        <Button onClick={start}>
            <IconPlus /> Add request
        </Button>
    );
    const columns: Column<Order>[] = [
        { key: 'who', header: 'Employee', render: (o) => <Identity name={who(o)} secondary={o.items[0].requester_emp_id} /> },
        {
            key: 'items',
            header: 'Items',
            render: (o) => (
                <button type="button" className="text-left font-semibold text-brand hover:underline" onClick={() => setOpened(o)}>
                    {o.items.length === 1 ? `${o.items[0].item_name}${o.items[0].requested_quantity > 1 ? `, ${o.items[0].requested_quantity}` : ''}` : `${o.items.length} items`}
                </button>
            ),
        },
        { key: 'total', header: 'Value', render: (o) => (o.total ? money(o.total) : 'Not priced') },
        { key: 'note', header: 'Note', hideBelow: 'lg', render: (o) => <span className="line-clamp-2 max-w-xs">{o.items.find((i) => i.remarks)?.remarks || 'None'}</span> },
        { key: 'date', header: 'Asked on', hideBelow: 'lg', render: (o) => <span className="whitespace-nowrap">{formatDate(o.items[0].created_at)}</span> },
        { key: 'status', header: 'Status', render: (o) => <Badge tone={DECISION[o.status][1]}>{DECISION[o.status][0]}</Badge> },
        { key: 'decision', header: 'Decision', align: 'right', render: (o) => (canDecide(o) ? buttons(o) : null) },
    ];
    return (
        <AdminPage description="What employees have asked for. Items ordered together are decided together." actions={<>{tabs}{add}</>}>
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(o) => o.id}
                noun="requests"
                title="Requests"
                searchPlaceholder="Employee or note"
                filters={
                    <FilterSelect
                        label="Status"
                        allLabel="All statuses"
                        value={table.filters.approval_status}
                        onChange={(v) => table.setFilter('approval_status', v)}
                        options={['pending', 'approved', 'rejected'].map((s) => ({ value: s, label: DECISION[s][0] }))}
                    />
                }
                emptyIcon={<IconServer />}
                emptyTitle="No requests are waiting"
                emptyDescription="Requests from employees appear here for your decision."
            />

            <MasterModal open={!!opened} onClose={() => setOpened(null)} dismissible title={opened ? `Request of ${who(opened)}` : ''} description={opened ? `Asked on ${formatDate(opened.items[0].created_at)}${opened.batch ? `, order ${opened.batch}` : ''}` : undefined}>
                {opened && (
                    <ModalBody>
                        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                            {opened.items.map((i) => (
                                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3.5">
                                    <div className="min-w-0 flex-1">
                                        <Identity square name={i.item_name} src={i.item_image || i.image_url} secondary={`${i.requested_quantity || 1} at ${i.item_price ? money(i.item_price) : 'no price'}`} />
                                        {i.remarks && <p className="mt-1.5 text-sm text-slate-600">{i.remarks}</p>}
                                    </div>
                                    <Badge tone={DECISION[i.approval_status][1]}>{DECISION[i.approval_status][0]}</Badge>
                                    <Button size="sm" variant="ghost" onClick={() => removeItem(i)}>
                                        Remove
                                    </Button>
                                </li>
                            ))}
                        </ul>
                        <div className="mt-5">
                            <DetailGrid
                                items={[
                                    ['Total value', money(opened.total)],
                                    ...(opened.status === 'approved' ? ([['Employee pays', money(opened.items.reduce((s, i) => s + Number(i.employee_payment_amount || 0), 0))]] as [string, string][]) : []),
                                ]}
                            />
                        </div>
                        {canDecide(opened) && <div className="mt-5 flex justify-end">{buttons(opened)}</div>}
                    </ModalBody>
                )}
            </MasterModal>

            <FormModal open={!!approving} onClose={() => setApproving(null)} title="Approve request" saving={busy} submitLabel="Approve request" onSubmit={() => run(() => decide(approving!, 'approved', { ...approval, employee_payment_amount: Number(approval.employee_payment_amount || 0) }), 'Request approved', 'Your decision was not saved')}>
                <div className="space-y-4">
                    <FormField label="What happens next" htmlFor="action">
                        <Select
                            id="action"
                            value={approval.admin_action_type}
                            onChange={(v) => setApproval({ ...approval, admin_action_type: v })}
                            options={[
                                { value: 'repair', label: 'The item is repaired' },
                                { value: 'change', label: 'The item is replaced' },
                                { value: 'other', label: 'Something else' },
                            ]}
                        />
                    </FormField>
                    <FormField label="The employee pays, in rupees" htmlFor="payment" hint="For the whole request. Enter 0 if the company pays.">
                        <input id="payment" type="number" min={0} step="0.01" required className="form-input" value={approval.employee_payment_amount} onChange={(e) => setApproval({ ...approval, employee_payment_amount: e.target.value })} />
                    </FormField>
                </div>
            </FormModal>

            <FormModal open={adding} onClose={() => setAdding(false)} title="Add request" description="Record a request on behalf of an employee." saving={busy} submitLabel="Add request" onSubmit={create}>
                <div className="space-y-4">
                    <FormField label="Employee" htmlFor="requested_by" required>
                        <Select id="requested_by" required empty="Choose an employee" value={form.requested_by} onChange={(v) => setForm({ ...form, requested_by: v })} options={people.map((p) => ({ value: String(p.id), label: nameOf(p) }))} />
                    </FormField>
                    <FormField label="Item" htmlFor="item">
                        <select id="item" className="form-select" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })}>
                            <option value="">Not in the list</option>
                            <optgroup label="Supplies">
                                {supplies.map((s) => (
                                    <option key={s.id} value={`related_supply_item:${s.id}`} disabled={!s.available_quantity}>
                                        {s.item_name} ({s.available_quantity ? `${s.available_quantity} left` : 'out of stock'})
                                    </option>
                                ))}
                            </optgroup>
                            <optgroup label="Equipment">
                                {assets.map((a) => (
                                    <option key={a.id} value={`related_fixed_asset:${a.id}`}>
                                        {[a.asset_tag, a.model_brand].filter(Boolean).join(', ')}
                                    </option>
                                ))}
                            </optgroup>
                        </select>
                    </FormField>
                    {form.item.startsWith('related_supply_item') && (
                        <FormField label="How many" htmlFor="quantity" required>
                            <input id="quantity" type="number" min={1} required className="form-input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                        </FormField>
                    )}
                    <FormField label="Note" htmlFor="remarks" required={!form.item} hint={form.item ? undefined : 'Describe what they need.'}>
                        <textarea id="remarks" required={!form.item} className="form-textarea min-h-[90px]" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                    </FormField>
                    <FormField label="Picture" htmlFor="request-image">
                        <FilePicker id="request-image" accept="image/*" file={image} onPick={setImage} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

/* ───────── Shared ───────── */
const RowButtons = ({ name, onDocs, onEdit, onDelete }: { name: string; onDocs: () => void; onEdit: () => void; onDelete: () => void }) => (
    <div className="flex justify-end">
        <IconButton label={`Documents of ${name}`} onClick={onDocs}>
            <IconPaperclip />
        </IconButton>
        <EditDelete name={name} onEdit={onEdit} onDelete={onDelete} />
    </div>
);

const Documents = ({ target, onClose }: { target: DocTarget; onClose: () => void }) => {
    const ENDPOINT = '/app/asset-documents/';
    const [list, setList] = useState<any[] | null>(null);
    const [title, setTitle] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => {
        fetchOptions(ENDPOINT, { [target.field]: target.id }).then(setList);
    }, [target]);
    useEffect(load, [load]);
    const upload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file) return notifyError('Choose the file to upload.', 'No file chosen');
        const data = new FormData();
        data.append('file', file);
        if (title.trim()) data.append('title', title.trim());
        data.append(target.field, String(target.id));
        setBusy(true);
        try {
            await apiRequest(ENDPOINT, { method: 'POST', body: data });
            notifySuccess('Document uploaded');
            setTitle('');
            setFile(null);
            load();
        } catch (err: any) {
            notifyError(err.message, 'The document was not uploaded');
        } finally {
            setBusy(false);
        }
    };
    const remove = async (d: any) => {
        if (!(await confirmDanger(`Delete ${d.title || 'this document'}?`, 'The file cannot be recovered.', 'Delete document'))) return;
        try {
            await apiRequest(`${ENDPOINT}${d.id}/`, { method: 'DELETE' });
            load();
        } catch (err: any) {
            notifyError(err.message, 'The document was not deleted');
        }
    };
    return (
        <MasterModal open onClose={onClose} title="Documents" description={target.label}>
            <ModalBody>
                {!list ? (
                    <p className="py-6 text-center text-sm text-slate-500">Loading documents…</p>
                ) : list.length ? (
                    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                        {list.map((d) => (
                            <li key={d.id} className="flex items-center justify-between gap-3 py-1.5 pl-4 pr-2">
                                <a className="min-w-0 truncate text-sm font-semibold text-brand hover:underline" href={d.file_url} target="_blank" rel="noreferrer">
                                    {d.title || String(d.file || 'Document').split('/').pop()?.split('?')[0]}
                                </a>
                                <Button size="sm" variant="ghost" onClick={() => remove(d)}>
                                    Delete
                                </Button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">No documents yet. Add a bill, warranty card or manual.</p>
                )}
                <form onSubmit={upload} className="master-form mt-6 space-y-4 border-t border-slate-100 pt-5">
                    <FormField label="Name" htmlFor="doc-title">
                        <input id="doc-title" className="form-input" placeholder="Warranty card" value={title} onChange={(e) => setTitle(e.target.value)} />
                    </FormField>
                    <FilePicker id="doc-file" accept="*" file={file} onPick={setFile} hint="Choose a file" />
                    <div className="flex justify-end">
                        <Button type="submit" loading={busy}>
                            Upload document
                        </Button>
                    </div>
                </form>
            </ModalBody>
        </MasterModal>
    );
};

export default AdminAssetsInventory;
