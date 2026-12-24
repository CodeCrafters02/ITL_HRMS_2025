import { useEffect, useMemo, useRef, useState } from 'react';
import { Arc, Group, Layer, Rect, Stage, Text, Transformer } from 'react-konva';

export interface MapElement {
    id: string;
    type: 'seat' | 'door' | 'zone' | 'room' | 'label';
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    name: string;
    color: string;
    capacity?: number;
}

interface Props {
    elements: MapElement[];
    selectedId?: string | null;
    onSelect: (id: string | null) => void;
    /** Elements that react to a click. The others are only drawn. */
    active: (el: MapElement) => boolean;
    /** Fill colour of a seat or room. Defaults to the colour saved with the element. */
    colorOf?: (el: MapElement) => string;
    /** Second line inside a room */
    noteOf?: (el: MapElement) => string;
    /** When given, active elements can be dragged, resized and turned */
    onChange?: (id: string, patch: Partial<MapElement>) => void;
}

const SELECTED = '#0f172a';

/** Floor plan drawn on a canvas. Shrinks to fit its box when it is only looked at. */
export const FloorMap = ({ elements, selectedId, onSelect, active, colorOf, noteOf, onChange }: Props) => {
    const box = useRef<HTMLDivElement>(null);
    const stage = useRef<any>(null);
    const transformer = useRef<any>(null);
    const [width, setWidth] = useState(0);
    const editing = !!onChange;

    useEffect(() => {
        if (!box.current) return;
        const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
        observer.observe(box.current);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const node = editing && selectedId ? stage.current?.findOne(`#${CSS.escape(selectedId)}`) : null;
        transformer.current?.nodes(node ? [node] : []);
    }, [selectedId, elements, editing, width]);

    const bounds = useMemo(() => ({ right: Math.max(320, ...elements.map((e) => e.x + e.width)) + 40, bottom: Math.max(320, ...elements.map((e) => e.y + e.height)) + 40 }), [elements]);
    const scale = editing ? 1 : Math.min(1.4, Math.max(0.55, width / bounds.right));
    const size = editing ? { width: Math.max(width, bounds.right + 160), height: Math.max(560, bounds.bottom + 160) } : { width: Math.max(width, bounds.right * scale), height: Math.max(320, bounds.bottom * scale) };
    const cursor = (value: string) => (e: any) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = value;
    };

    return (
        <div ref={box} className="min-w-0 overflow-auto rounded-2xl border border-slate-200 bg-white" style={{ maxHeight: 'max(420px, calc(100dvh - 260px))', backgroundImage: 'radial-gradient(#dbe2ea 1px, transparent 1px)', backgroundSize: '18px 18px' }}>
            {width > 0 && (
                <Stage
                    ref={stage}
                    width={size.width}
                    height={size.height}
                    scaleX={scale}
                    scaleY={scale}
                    onMouseDown={(e: any) => e.target === e.target.getStage() && onSelect(null)}
                    onTap={(e: any) => e.target === e.target.getStage() && onSelect(null)}
                >
                    <Layer>
                        {elements.map((el) => {
                            const on = active(el);
                            const selected = el.id === selectedId;
                            const pick = on ? () => onSelect(el.id) : undefined;
                            const drag = editing && on;
                            return (
                                <Group
                                    key={el.id}
                                    id={el.id}
                                    x={el.x}
                                    y={el.y}
                                    rotation={el.rotation}
                                    listening={on}
                                    opacity={editing && !on ? 0.35 : 1}
                                    onClick={pick}
                                    onTap={pick}
                                    onMouseEnter={cursor(drag ? 'move' : 'pointer')}
                                    onMouseLeave={cursor('default')}
                                    draggable={drag}
                                    dragBoundFunc={(pos) => ({ x: Math.max(0, pos.x), y: Math.max(0, pos.y) })}
                                    onDragStart={pick}
                                    onDragEnd={(e) => onChange?.(el.id, { x: e.target.x(), y: e.target.y() })}
                                    onTransformEnd={(e) => {
                                        const node = e.target;
                                        const [sx, sy] = [node.scaleX(), node.scaleY()];
                                        node.scale({ x: 1, y: 1 });
                                        onChange?.(el.id, { x: node.x(), y: node.y(), width: Math.max(20, el.width * sx), height: Math.max(20, el.height * sy), rotation: node.rotation() });
                                    }}
                                >
                                    <Shape el={el} color={colorOf?.(el) || el.color} note={noteOf?.(el)} selected={selected} />
                                </Group>
                            );
                        })}
                        {editing && <Transformer ref={transformer} rotateEnabled />}
                    </Layer>
                </Stage>
            )}
        </div>
    );
};

const Shape = ({ el, color, note, selected }: { el: MapElement; color: string; note?: string; selected: boolean }) => {
    const { width: w, height: h } = el;
    if (el.type === 'seat')
        return (
            <>
                <Rect width={w} height={h} fill={color} cornerRadius={8} stroke={selected ? SELECTED : '#ffffff'} strokeWidth={selected ? 3 : 1} />
                <Text width={w} height={h} text={el.name} fontSize={12} fontStyle="bold" fill="#ffffff" align="center" verticalAlign="middle" />
            </>
        );
    if (el.type === 'room')
        return (
            <>
                <Rect width={w} height={h} fill={`${color}22`} stroke={selected ? SELECTED : color} strokeWidth={selected ? 4 : 2} cornerRadius={12} />
                <Text text={el.name} width={w} padding={12} fontSize={15} fontStyle="bold" fill="#0f172a" align="center" />
                {note && <Text text={note} y={h - 32} width={w} fontSize={13} fill="#334155" align="center" />}
            </>
        );
    if (el.type === 'zone')
        return (
            <>
                <Rect width={w} height={h} fill={`${color}14`} stroke={color} strokeWidth={selected ? 3 : 1.5} dash={[6, 5]} cornerRadius={8} />
                <Text text={el.name} fontSize={13} fontStyle="bold" fill={color} padding={8} />
            </>
        );
    if (el.type === 'label') return <Text text={el.name} width={w} fontSize={16} fontStyle="bold" fill={color || '#334155'} align="center" />;
    return (
        <>
            <Rect width={w} height={w} y={-w} fill="transparent" />
            <Rect width={w} height={4} y={-2} fill="#94a3b8" opacity={0.5} />
            <Rect width={4} height={w} y={-w} fill="#94a3b8" />
            <Arc x={0} y={0} innerRadius={w - 1} outerRadius={w} angle={90} rotation={-90} fill="#94a3b8" />
        </>
    );
};
