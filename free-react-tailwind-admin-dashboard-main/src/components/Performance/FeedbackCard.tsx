import { ReactNode } from 'react';
import { Badge, Button, formatDate, FormField } from '../Master';
import { CATEGORIES, RatingInput, VISIBILITY } from '.';

export interface Note {
    id: number;
    sender: number | null;
    receiver: number;
    sender_name: string;
    receiver_name: string;
    feedback_text: string;
    category: string;
    category_display: string;
    rating: number | null;
    visibility: string;
    acknowledged: boolean;
    created_at: string;
}
export const categoryLabel = (c: string, fallback = '') => CATEGORIES.find((x) => x.value === c)?.label || fallback || c;

export const FeedbackCard = ({ note, who, children }: { note: Note; who: string; children?: ReactNode }) => (
    <li className="p-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-slate-600">
                <b className="font-bold text-slate-900">{who}</b> on {formatDate(note.created_at)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <Badge tone={note.category === 'constructive' ? 'warning' : 'primary'}>{categoryLabel(note.category, note.category_display)}</Badge>
                <Badge tone={note.acknowledged ? 'success' : 'neutral'}>{note.acknowledged ? 'Read' : 'Not read yet'}</Badge>
            </div>
        </div>
        <p className="mt-2.5 max-w-3xl whitespace-pre-line text-pretty text-[15px] leading-relaxed text-slate-800">{note.feedback_text}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-slate-600">
                {note.rating ? `Rated ${note.rating} of 5. ` : ''}
                {note.visibility === 'private' ? 'Private.' : 'Their manager can see this.'}
            </p>
            {children && <div className="flex flex-wrap gap-2">{children}</div>}
        </div>
    </li>
);

export type NoteForm = { feedback_text: string; category: string; rating: number | null; visibility: string };
export const BLANK_NOTE: NoteForm = { feedback_text: '', category: 'appreciation', rating: null, visibility: 'private' };
export const noteForm = (n: Note): NoteForm => ({ feedback_text: n.feedback_text, category: n.category, rating: n.rating, visibility: n.visibility === 'private' ? 'private' : 'team' });

export const NoteFields = ({ form, set }: { form: NoteForm; set: <K extends keyof NoteForm>(key: K, value: NoteForm[K]) => void }) => (
    <div className="space-y-4">
        <FormField label="Feedback" htmlFor="note_text" required hint="Describe what happened and the effect it had.">
            <textarea id="note_text" required rows={5} className="form-textarea" value={form.feedback_text} onChange={(e) => set('feedback_text', e.target.value)} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Type" htmlFor="note_category">
                <select id="note_category" className="form-select" value={form.category} onChange={(e) => set('category', e.target.value)}>
                    {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                            {c.label}
                        </option>
                    ))}
                </select>
            </FormField>
            <FormField label="Who can read it" htmlFor="note_visibility">
                <select id="note_visibility" className="form-select" value={form.visibility} onChange={(e) => set('visibility', e.target.value)}>
                    {VISIBILITY.map((c) => (
                        <option key={c.value} value={c.value}>
                            {c.label}
                        </option>
                    ))}
                </select>
            </FormField>
        </div>
        <div>
            <div className="mb-1.5 flex min-h-[36px] items-center justify-between">
                <p className="text-[13px] font-semibold text-slate-700">Rating (optional)</p>
                {form.rating !== null && (
                    <Button size="sm" variant="ghost" onClick={() => set('rating', null)}>
                        Clear rating
                    </Button>
                )}
            </div>
            <RatingInput name="note_rating" legend="Rating" value={form.rating} onChange={(v) => set('rating', v)} />
        </div>
    </div>
);
