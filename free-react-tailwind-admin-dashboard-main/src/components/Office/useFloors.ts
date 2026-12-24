import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../Master';
import type { MapElement } from './FloorMap';

export type Office = { id: number; name: string; address?: string | null };
export type Floor = { id: number; name: string; floor_number: number; layout_data?: { elements?: MapElement[] } | null };
const list = (d: any) => (Array.isArray(d) ? d : d?.results || []);

/** The offices of the company and the floors of the chosen office. The first of each is chosen on load. */
export function useFloors() {
    const [offices, setOffices] = useState<Office[]>([]);
    const [officeId, setOfficeId] = useState<number | null>(null);
    const [floors, setFloors] = useState<Floor[]>([]);
    const [floorId, setFloorId] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(() => {
        setLoading(true);
        setError('');
        apiRequest('/app/office-locations/')
            .then((d) => {
                const found: Office[] = list(d);
                setOffices(found);
                setOfficeId((id) => id ?? found[0]?.id ?? null);
                if (!found.length) setLoading(false);
            })
            .catch((e) => {
                setError(e.message);
                setLoading(false);
            });
    }, []);
    useEffect(load, [load]);

    useEffect(() => {
        if (!officeId) return;
        const controller = new AbortController();
        setLoading(true);
        apiRequest('/app/office-floors/', { params: { location: officeId }, signal: controller.signal })
            .then((d) => {
                const found: Floor[] = list(d);
                setFloors(found);
                setFloorId(found[0]?.id ?? null);
                setLoading(false);
            })
            .catch((e) => {
                if (e.name === 'AbortError') return;
                setError(e.message);
                setLoading(false);
            });
        return () => controller.abort();
    }, [officeId]);

    return { offices, officeId, setOfficeId, floors, setFloors, floorId, setFloorId, floor: floors.find((f) => f.id === floorId) || null, setOffices, loading, error, reload: load };
}

export type FloorsState = ReturnType<typeof useFloors>;
