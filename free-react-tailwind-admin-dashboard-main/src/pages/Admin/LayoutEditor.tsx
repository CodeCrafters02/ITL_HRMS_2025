import { useEffect, useState } from 'react';
import { FloorMap, FloorPicker, MapElement, useFloors } from '../../components/Office';
import IconPlus from '../../components/Icon/IconPlus';
import { AdminPage, apiRequest, Button, confirmDanger, EmptyState, FormField, FormModal, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';

type Kind = MapElement['type'];
type Room = { id: number; layout_element_id: string; name: string; capacity: number; is_active?: boolean };

const SIZE: Record<Kind, [number, number]> = { seat: [44, 44], zone: [220, 160], label: [140, 40], door: [60, 60], room: [250, 180] };
const COLOR: Record<Kind, string> = { seat: '#047857', zone: '#2563eb', label: '#334155', door: '#94a3b8', room: '#475569' };
const NAME: Record<Kind, string> = { seat: 'Seat', zone: 'Zone', label: 'Label', door: 'Door', room: 'Room' };

interface Props {
    pageTitle: string;
    description: string;
    /** What can be added and moved. Everything else on the floor is shown faded. */
    kinds: Kind[];
}

/** Draws the floor plan of an office: seats, zones, labels and doors, or conference rooms. */
export const LayoutEditor = ({ pageTitle, description, kinds }: Props) => {
    usePage(pageTitle);
    const state = useFloors();
    const { floor, floorId, officeId } = state;
    const forRooms = kinds.includes('room');
    const [elements, setElements] = useState<MapElement[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [adding, setAdding] = useState<'office' | 'floor' | null>(null);
    const [form, setForm] = useState({ name: '', address: '' });
    const active = (el: MapElement) => kinds.includes(el.type);
    const selected = elements.find((e) => e.id === selectedId);

    useEffect(() => {
        setElements(floor?.layout_data?.elements || []);
        setSelectedId(null);
        setDirty(false);
        // Only when another floor is opened; saving updates the floor in place
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [floorId]);

    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const change = (next: MapElement[]) => {
        setElements(next);
        setDirty(true);
    };
    const patch = (id: string, values: Partial<MapElement>) => change(elements.map((e) => (e.id === id ? { ...e, ...values } : e)));
    const leave = async (go: () => void) => {
        if (dirty && !(await confirmDanger('Leave without saving?', 'Your changes to this floor will be lost.', 'Leave'))) return;
        go();
    };

    const add = (type: Kind) => {
        const taken = new Set(elements.map((e) => e.name));
        let n = elements.filter((e) => e.type === type).length + 1;
        const title = () => (type === 'seat' ? `S-${n}` : type === 'room' ? `Room ${n}` : NAME[type]);
        while ((type === 'seat' || type === 'room') && taken.has(title())) n += 1;
        const [width, height] = SIZE[type];
        const step = (elements.length % 8) * 24;
        const el: MapElement = { id: `${type}-${Date.now()}`, type, x: 60 + step, y: (type === 'door' ? 120 : 60) + step, width, height, rotation: 0, name: title(), color: COLOR[type], ...(type === 'room' ? { capacity: 10 } : {}) };
        change([...elements, el]);
        setSelectedId(el.id);
    };

    /** Creates, updates or switches off the bookable rooms so they match the plan */
    const syncRooms = async () => {
        const data = await apiRequest('/app/conference-rooms/', { params: { floor: floorId, page_size: 1000 } });
        const existing: Room[] = data.results || data;
        const drawn = elements.filter((e) => e.type === 'room');
        const byElement = new Map(existing.map((r) => [r.layout_element_id, r]));
        await Promise.all([
            ...drawn.map((el) => {
                const room = byElement.get(el.id);
                const body = { name: el.name, capacity: el.capacity || 0, layout_element_id: el.id, floor: floorId };
                return apiRequest(`/app/conference-rooms/${room ? `${room.id}/` : ''}`, { method: room ? 'PATCH' : 'POST', body });
            }),
            ...existing.filter((r) => r.is_active !== false && !drawn.some((el) => el.id === r.layout_element_id)).map((r) => apiRequest(`/app/conference-rooms/${r.id}/`, { method: 'PATCH', body: { is_active: false } })),
        ]);
    };

    const save = async () => {
        const seen = new Set<string>();
        for (const el of elements.filter((e) => e.type === 'seat' || e.type === 'room')) {
            const name = el.name.trim();
            if (!name) return notifyError('Every seat and room needs a name.', 'A name is missing');
            if (seen.has(`${el.type}:${name}`)) return notifyError(`“${name}” is used more than once. Give each one its own name.`, 'Names must be different');
            seen.add(`${el.type}:${name}`);
        }
        const before = (floor?.layout_data?.elements || []).filter((e) => e.type === 'seat').map((e) => e.name);
        const lost = forRooms ? [] : before.filter((n) => !seen.has(`seat:${n}`));
        if (lost.length && !(await confirmDanger(`Remove ${lost.length === 1 ? `seat ${lost[0]}` : `${lost.length} seats`}?`, 'Bookings for removed or renamed seats are deleted too.', 'Remove and save'))) return;
        setSaving(true);
        try {
            await apiRequest(`/app/office-floors/${floorId}/`, { method: 'PATCH', body: { layout_data: { elements } } });
            state.setFloors((all) => all.map((f) => (f.id === floorId ? { ...f, layout_data: { elements } } : f)));
            if (forRooms) await syncRooms();
            setDirty(false);
            notifySuccess('Floor plan saved');
        } catch (e: any) {
            notifyError(e.message, 'The floor plan was not fully saved');
        } finally {
            setSaving(false);
        }
    };

    const create = async () => {
        setSaving(true);
        try {
            if (adding === 'office') {
                const office = await apiRequest('/app/office-locations/', { method: 'POST', body: { name: form.name.trim(), address: form.address.trim() } });
                state.setOffices((all) => [...all, office]);
                state.setOfficeId(office.id);
            } else {
                const created = await apiRequest('/app/office-floors/', { method: 'POST', body: { name: form.name.trim(), floor_number: Math.max(0, ...state.floors.map((f) => f.floor_number)) + 1, location: officeId } });
                state.setFloors((all) => [...all, created]);
                state.setFloorId(created.id);
            }
            notifySuccess(adding === 'office' ? 'Office added' : 'Floor added');
            setAdding(null);
        } catch (e: any) {
            notifyError(e.message, adding === 'office' ? 'The office was not added' : 'The floor was not added');
        } finally {
            setSaving(false);
        }
    };
    const open = (what: 'office' | 'floor') =>
        leave(() => {
            setForm({ name: '', address: '' });
            setAdding(what);
        });

    return (
        <AdminPage
            description={description}
            actions={
                <Button onClick={save} loading={saving && !adding} disabled={!dirty}>
                    Save floor plan
                </Button>
            }
        >
            <SectionCard>
                <div className="flex flex-wrap items-center gap-2.5">
                    <FloorPicker state={state} onOffice={(id) => leave(() => state.setOfficeId(id))} onFloor={(id) => leave(() => state.setFloorId(id))} />
                    <Button size="sm" variant="outline" onClick={() => open('office')}>
                        <IconPlus /> Add office
                    </Button>
                    <Button size="sm" variant="outline" disabled={!officeId} onClick={() => open('floor')}>
                        <IconPlus /> Add floor
                    </Button>
                </div>

                {state.error ? (
                    <EmptyState title="Offices could not be loaded" description={state.error} action={<Button onClick={state.reload}>Try again</Button>} />
                ) : !floor ? (
                    <EmptyState title={state.loading ? 'Loading floors…' : state.offices.length ? 'This office has no floors' : 'No offices yet'} description={state.loading ? undefined : state.offices.length ? 'Add a floor, then draw it here.' : 'Add your first office, then its floors.'} />
                ) : (
                    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
                        <div className="min-w-0">
                            <div className="mb-3 flex flex-wrap items-center gap-2">
                                {kinds.map((k) => (
                                    <Button key={k} size="sm" variant="secondary" onClick={() => add(k)}>
                                        <IconPlus /> {NAME[k]}
                                    </Button>
                                ))}
                                <span className="text-[13px] text-slate-500">Drag to move. Pull the corners to resize.</span>
                            </div>
                            <FloorMap elements={elements} selectedId={selectedId} onSelect={setSelectedId} active={active} onChange={patch} noteOf={(el) => (el.capacity ? `${el.capacity} people` : '')} />
                        </div>
                        <aside className="master-form space-y-4">
                            <FormField label="Selected item" htmlFor="item">
                                <select id="item" className="form-select" value={selectedId || ''} onChange={(e) => setSelectedId(e.target.value || null)}>
                                    <option value="">Nothing selected</option>
                                    {elements.filter(active).map((e) => (
                                        <option key={e.id} value={e.id}>
                                            {NAME[e.type]}: {e.name}
                                        </option>
                                    ))}
                                </select>
                            </FormField>
                            {selected ? (
                                <>
                                    <FormField label="Name" htmlFor="el-name">
                                        <input id="el-name" className="form-input" value={selected.name} onChange={(e) => patch(selected.id, { name: e.target.value })} />
                                    </FormField>
                                    {selected.type === 'room' && (
                                        <FormField label="People it holds" htmlFor="el-capacity">
                                            <input id="el-capacity" type="number" min={1} className="form-input" value={selected.capacity || ''} onChange={(e) => patch(selected.id, { capacity: Number(e.target.value) })} />
                                        </FormField>
                                    )}
                                    {['room', 'zone', 'label'].includes(selected.type) && (
                                        <FormField label="Colour" htmlFor="el-color">
                                            <input id="el-color" type="color" className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" value={selected.color} onChange={(e) => patch(selected.id, { color: e.target.value })} />
                                        </FormField>
                                    )}
                                    <Button
                                        variant="outline-danger"
                                        className="w-full"
                                        onClick={() => {
                                            change(elements.filter((e) => e.id !== selected.id));
                                            setSelectedId(null);
                                        }}
                                    >
                                        Remove {NAME[selected.type].toLowerCase()}
                                    </Button>
                                </>
                            ) : (
                                <p className="text-sm text-slate-500">Select something on the floor plan to rename or remove it.</p>
                            )}
                        </aside>
                    </div>
                )}
            </SectionCard>
            <FormModal open={!!adding} onClose={() => setAdding(null)} title={adding === 'office' ? 'Add office' : 'Add floor'} saving={saving} submitLabel={adding === 'office' ? 'Add office' : 'Add floor'} onSubmit={create}>
                <div className="space-y-4">
                    <FormField label="Name" htmlFor="new-name" required>
                        <input id="new-name" className="form-input" required autoFocus placeholder={adding === 'office' ? 'Head office' : 'First floor'} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </FormField>
                    {adding === 'office' && (
                        <FormField label="Address" htmlFor="new-address">
                            <textarea id="new-address" className="form-textarea min-h-[90px]" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                        </FormField>
                    )}
                </div>
            </FormModal>
        </AdminPage>
    );
};
