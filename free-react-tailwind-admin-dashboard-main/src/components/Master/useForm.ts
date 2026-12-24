import { useState } from 'react';
import { apiRequest, confirmDanger, notifyError, notifySuccess } from './api';

/** Open, edit and save state for an add/edit dialog, plus delete with a confirmation. */
export function useCrud<T extends { id: number }, F extends object>({ endpoint, blank, toForm, noun, onSaved }: { endpoint: string; blank: F; toForm: (row: T) => F; noun: string; onSaved: () => void }) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<T | null>(null);
    const [form, setForm] = useState<F>(blank);
    const [saving, setSaving] = useState(false);
    const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);

    const set = <K extends keyof F>(key: K, value: F[K]) => setForm((f) => ({ ...f, [key]: value }));
    const add = () => {
        setEditing(null);
        setForm(blank);
        setOpen(true);
    };
    const edit = (row: T) => {
        setEditing(row);
        setForm(toForm(row));
        setOpen(true);
    };
    const save = async (body: Record<string, unknown> | FormData) => {
        setSaving(true);
        try {
            await apiRequest(editing ? `${endpoint}${editing.id}/` : endpoint, { method: editing ? 'PATCH' : 'POST', body });
            setOpen(false);
            notifySuccess(editing ? `${Noun} updated` : `${Noun} added`);
            onSaved();
        } catch (err: any) {
            notifyError(err?.message, `${Noun} was not saved`);
        } finally {
            setSaving(false);
        }
    };
    const remove = async (row: T, name: string, consequence = 'This cannot be undone.') => {
        if (!(await confirmDanger(`Delete ${name}?`, consequence, `Delete ${noun}`))) return;
        try {
            await apiRequest(`${endpoint}${row.id}/`, { method: 'DELETE' });
            notifySuccess(`${Noun} deleted`);
            onSaved();
        } catch (err: any) {
            notifyError(err?.message, `${Noun} was not deleted`);
        }
    };
    return { open, close: () => setOpen(false), editing, form, setForm, set, saving, add, edit, save, remove };
}
