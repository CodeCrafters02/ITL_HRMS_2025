import type { FloorsState } from './useFloors';

const CLS = 'form-select h-11 w-full min-w-0 rounded-xl border-slate-200 py-0 pl-3.5 pr-9 text-sm font-semibold sm:h-10 sm:w-48';

interface Props {
    state: FloorsState;
    onOffice?: (id: number) => void;
    onFloor?: (id: number) => void;
}

/** Office and floor dropdowns */
export const FloorPicker = ({ state, onOffice = state.setOfficeId, onFloor = state.setFloorId }: Props) => (
    <>
        <select aria-label="Office" className={CLS} value={state.officeId ?? ''} disabled={!state.offices.length} onChange={(e) => onOffice(Number(e.target.value))}>
            {!state.offices.length && <option value="">No offices yet</option>}
            {state.offices.map((o) => (
                <option key={o.id} value={o.id}>
                    {o.name}
                </option>
            ))}
        </select>
        <select aria-label="Floor" className={CLS} value={state.floorId ?? ''} disabled={!state.floors.length} onChange={(e) => onFloor(Number(e.target.value))}>
            {!state.floors.length && <option value="">No floors yet</option>}
            {state.floors.map((f) => (
                <option key={f.id} value={f.id}>
                    {f.name}
                </option>
            ))}
        </select>
    </>
);
