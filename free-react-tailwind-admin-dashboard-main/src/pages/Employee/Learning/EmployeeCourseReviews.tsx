import { useState } from 'react';
import IconPlus from '../../../components/Icon/IconPlus';
import IconStar from '../../../components/Icon/IconStar';
import { Enrollment } from '../../../components/Learning';
import { AdminPage, Button, EditDelete, EmptyState, FormField, FormModal, formatDate, notifyError, SectionCard, useCrud, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';
import { StarInput } from './shared';

type Review = { id: number; course: number; course_title: string; rating: number; review_text: string; created_at: string };
const URL = '/employee/course-reviews/';

const EmployeeCourseReviews = () => {
    usePage('Course reviews');
    const reviews = useFetch<Review[]>(`${URL}?mine=true&limit=100`, []);
    const courses = useFetch<Enrollment[]>('/employee/enrollments/?mine=true&status=completed&limit=100', []);
    const crud = useCrud<Review, { course: string; rating: number; text: string }>({ endpoint: URL, blank: { course: '', rating: 0, text: '' }, toForm: (r) => ({ course: String(r.course), rating: r.rating, text: r.review_text || '' }), noun: 'review', onSaved: reviews.reload });
    const { form, set, editing } = crud;
    const open = courses.data.filter((c) => !reviews.data.some((r) => r.course === c.course));
    const save = () => {
        if (!form.rating) return notifyError('Choose 1 to 5 stars.', 'No rating chosen');
        return crud.save({ course: Number(form.course), rating: form.rating, review_text: form.text.trim() });
    };
    const add = open.length > 0 && (
        <Button onClick={crud.add}>
            <IconPlus /> Review a course
        </Button>
    );
    return (
        <AdminPage description="Rate the courses you finished. Your admin reads the reviews to improve them." actions={add}>
            <SectionCard flush title="My reviews">
                {reviews.error ? (
                    <LoadError message={reviews.error} onRetry={reviews.reload} />
                ) : reviews.loading && !reviews.data.length ? (
                    <div className="p-5">
                        <Loading />
                    </div>
                ) : reviews.data.length ? (
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {reviews.data.map((r) => (
                            <li key={r.id} className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6">
                                <div className="min-w-0">
                                    <p className="text-pretty font-bold text-slate-900">{r.course_title}</p>
                                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
                                        <span className="flex" role="img" aria-label={`${r.rating} of 5 stars`}>
                                            {[1, 2, 3, 4, 5].map((n) => (
                                                <IconStar key={n} className={`h-4 w-4 ${n <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} />
                                            ))}
                                        </span>
                                        {formatDate(r.created_at)}
                                    </p>
                                    {r.review_text && <p className="mt-2 max-w-3xl whitespace-pre-line text-pretty text-[15px] text-slate-800">{r.review_text}</p>}
                                </div>
                                <EditDelete name={`your review of ${r.course_title}`} onEdit={() => crud.edit(r)} onDelete={() => crud.remove(r, `your review of ${r.course_title}`, 'You can write a new one later.')} />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <EmptyState icon={<IconStar />} title="No reviews yet" description={open.length ? 'Tell others what you thought of a course you finished.' : 'You can review a course once you finish it.'} action={add || undefined} />
                )}
            </SectionCard>
            <FormModal open={crud.open} onClose={crud.close} title={editing ? 'Edit review' : 'Review a course'} description={editing?.course_title} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Post review'} onSubmit={save}>
                <div className="space-y-5">
                    {!editing && (
                        <FormField label="Course" htmlFor="rv_course" required>
                            <select id="rv_course" required className="form-select" value={form.course} onChange={(e) => set('course', e.target.value)}>
                                <option value="">Choose a finished course</option>
                                {open.map((c) => (
                                    <option key={c.id} value={c.course}>
                                        {c.course_title}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                    )}
                    <StarInput value={form.rating} onChange={(n) => set('rating', n)} />
                    <FormField label="Comment" htmlFor="rv_text">
                        <textarea id="rv_text" rows={4} className="form-textarea" value={form.text} onChange={(e) => set('text', e.target.value)} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default EmployeeCourseReviews;
