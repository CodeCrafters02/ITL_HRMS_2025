import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import IconBook from '../../../components/Icon/IconBook';
import IconPlus from '../../../components/Icon/IconPlus';
import { Course as CourseRow, CourseImage, hours, LearningBadge, levelLabel, LEVELS, plural } from '../../../components/Learning';
import { AdminPage, Badge, Button, Column, EditDelete, fetchOptions, FilePicker, FilterSelect, FormField, FormGrid, FormModal, ServerTable, ToggleRow, useCrud, usePage, useServerTable } from '../../../components/Master';
import { useFetch } from '../../../components/Performance';
import { CourseDetail } from './CourseDetail';

type Form = { title: string; description: string; category: string; difficulty_level: string; duration_hours: string; language: string; is_compliance: boolean; compliance_due_days: string; thumbnail: File | null };
type Category = { id: number; name: string };
const URL = '/employee/courses/';

/** Add/edit dialog for a course, shared by the list and the course's own page */
export const useCourseForm = (onSaved: () => void) => {
    const [categories, setCategories] = useState<Category[]>([]);
    useEffect(() => void fetchOptions<Category>('/employee/course-categories/').then(setCategories), []);
    const crud = useCrud<CourseRow, Form>({
        endpoint: URL,
        blank: { title: '', description: '', category: '', difficulty_level: 'beginner', duration_hours: '', language: 'English', is_compliance: false, compliance_due_days: '', thumbnail: null },
        toForm: (c) => ({ title: c.title, description: c.description || '', category: c.category ? String(c.category) : '', difficulty_level: c.difficulty_level, duration_hours: Number(c.duration_hours) ? String(Number(c.duration_hours)) : '', language: c.language || '', is_compliance: c.is_compliance, compliance_due_days: c.compliance_due_days ? String(c.compliance_due_days) : '', thumbnail: null }),
        noun: 'course',
        onSaved,
    });
    const { form, set, editing } = crud;
    const save = () => {
        const d = new FormData();
        d.append('title', form.title.trim());
        d.append('description', form.description.trim());
        d.append('category', form.category);
        d.append('difficulty_level', form.difficulty_level);
        d.append('duration_hours', form.duration_hours || '0');
        d.append('language', form.language.trim() || 'English');
        d.append('is_compliance', String(form.is_compliance));
        d.append('compliance_due_days', form.is_compliance ? form.compliance_due_days : '');
        if (form.thumbnail) d.append('thumbnail', form.thumbnail);
        return crud.save(d);
    };
    const dialog = (
        <FormModal open={crud.open} onClose={crud.close} size="lg" title={editing ? 'Edit course' : 'New course'} description={editing ? undefined : 'It starts as a draft. Add lessons, then publish it.'} saving={crud.saving} submitLabel={editing ? 'Save changes' : 'Create course'} onSubmit={save}>
            <div className="space-y-5">
                <FormGrid>
                    <FormField label="Title" htmlFor="course_title" required wide>
                        <input id="course_title" required autoFocus maxLength={255} className="form-input" placeholder="Workplace safety basics" value={form.title} onChange={(e) => set('title', e.target.value)} />
                    </FormField>
                    <FormField label="What people will learn" htmlFor="course_description" wide>
                        <textarea id="course_description" rows={4} className="form-textarea" value={form.description} onChange={(e) => set('description', e.target.value)} />
                    </FormField>
                    <FormField label="Category" htmlFor="course_category">
                        <select id="course_category" className="form-select" value={form.category} onChange={(e) => set('category', e.target.value)}>
                            <option value="">No category</option>
                            {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Level" htmlFor="course_level">
                        <select id="course_level" className="form-select" value={form.difficulty_level} onChange={(e) => set('difficulty_level', e.target.value)}>
                            {LEVELS.map((l) => (
                                <option key={l.value} value={l.value}>
                                    {l.label}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Length in hours" htmlFor="course_hours">
                        <input id="course_hours" type="number" min={0} max={9999} step={0.25} className="form-input" value={form.duration_hours} onChange={(e) => set('duration_hours', e.target.value)} />
                    </FormField>
                    <FormField label="Language" htmlFor="course_language">
                        <input id="course_language" maxLength={50} className="form-input" value={form.language} onChange={(e) => set('language', e.target.value)} />
                    </FormField>
                </FormGrid>
                <div>
                    <p className="mb-1.5 text-[13px] font-semibold text-slate-700">Picture</p>
                    <FilePicker id="course_thumbnail" accept="image/png,image/jpeg,image/webp" file={form.thumbnail} onPick={(f) => set('thumbnail', f)} hint="JPG, PNG or WebP, wider than tall" currentImage={editing?.thumbnail_url} />
                </div>
                <ToggleRow title="Required training" text="Marks the course as mandatory. Choose who must take it in Required training." checked={form.is_compliance} onChange={(v) => set('is_compliance', v)} />
                {form.is_compliance && (
                    <FormField label="Days to finish it" htmlFor="course_due" hint="Suggested as the due date when you assign it.">
                        <input id="course_due" type="number" min={1} max={3650} className="form-input" value={form.compliance_due_days} onChange={(e) => set('compliance_due_days', e.target.value)} />
                    </FormField>
                )}
            </div>
        </FormModal>
    );
    return { ...crud, dialog, categories };
};

const Courses = () => {
    usePage('Courses');
    const [params, setParams] = useSearchParams();
    const id = Number(params.get('id')) || 0;
    const summary = useFetch<{ total: number; published: number; draft: number; compliance: number } | null>(id ? '' : `${URL}summary/`, null);
    const table = useServerTable<CourseRow>({ endpoint: URL, filters: { status: '', category: '', difficulty_level: '', is_compliance: '' } });
    const course = useCourseForm(() => {
        table.reload();
        summary.reload();
    });
    if (id)
        return (
            <CourseDetail
                key={id}
                id={id}
                onBack={() => {
                    setParams({});
                    table.reload();
                }}
            />
        );
    const add = (
        <Button onClick={course.add}>
            <IconPlus /> New course
        </Button>
    );
    const s = summary.data;
    const by = (status: string, compliance = '') => {
        const on = table.filters.status === status && table.filters.is_compliance === compliance;
        table.setFilter('status', on ? '' : status);
        table.setFilter('is_compliance', on ? '' : compliance);
    };
    const active = (status: string, compliance = '') => table.filters.status === status && table.filters.is_compliance === compliance;
    const columns: Column<CourseRow>[] = [
        {
            key: 'title',
            header: 'Course',
            render: (c) => (
                <span className="flex items-center gap-3.5">
                    <CourseImage src={c.thumbnail_url} className="h-12 w-16 rounded-xl" />
                    <span className="min-w-0">
                        <span className="block text-pretty font-semibold text-slate-900">{c.title}</span>
                        <span className="block text-[13px] text-slate-600">{[c.category_name, levelLabel(c.difficulty_level), hours(c.duration_hours)].filter(Boolean).join(', ')}</span>
                    </span>
                </span>
            ),
        },
        { key: 'lessons', header: 'Lessons', render: (c) => c.contents.length || 'None yet' },
        { key: 'learners', header: 'Learners', render: (c) => c.enrollments_count },
        {
            key: 'status',
            header: 'Status',
            render: (c) => (
                <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start">
                    <LearningBadge status={c.status} />
                    {c.is_compliance && <Badge tone="warning">Required</Badge>}
                </span>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
                <div className="flex items-center justify-end gap-1">
                    <Button size="sm" variant="outline" aria-label={`Open ${c.title}`} onClick={() => setParams({ id: String(c.id) })}>
                        Open
                    </Button>
                    <EditDelete name={c.title} onEdit={() => course.edit(c)} onDelete={() => course.remove(c, c.title, `Its ${plural(c.contents.length, 'lesson')} and quizzes are deleted too. Courses with learners can only be archived.`)} />
                </div>
            ),
        },
    ];
    return (
        <AdminPage
            description="Build courses from lessons and quizzes. Employees see a course once it is published."
            actions={add}
            stats={[
                { label: 'All courses', value: s?.total, onClick: () => by(''), active: false },
                { label: 'Published', value: s?.published, onClick: () => by('published'), active: active('published') },
                { label: 'Drafts', value: s?.draft, onClick: () => by('draft'), active: active('draft') },
                { label: 'Required training', value: s?.compliance, onClick: () => by('', 'true'), active: active('', 'true') },
            ]}
        >
            <ServerTable
                table={table}
                columns={columns}
                rowKey={(c) => c.id}
                noun="courses"
                title="Courses"
                searchPlaceholder="Search courses"
                filters={
                    <>
                        <FilterSelect label="Category" allLabel="All categories" value={table.filters.category} onChange={(v) => table.setFilter('category', v)} options={course.categories.map((c) => ({ value: String(c.id), label: c.name }))} />
                        <FilterSelect label="Level" allLabel="All levels" value={table.filters.difficulty_level} onChange={(v) => table.setFilter('difficulty_level', v)} options={LEVELS} />
                        <FilterSelect label="Status" allLabel="All statuses" value={table.filters.status} onChange={(v) => table.setFilter('status', v)} options={['draft', 'published', 'archived'].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) }))} />
                    </>
                }
                emptyIcon={<IconBook />}
                emptyTitle="No courses yet"
                emptyDescription="Create a course, add lessons and publish it."
                emptyAction={add}
            />
            {course.dialog}
        </AdminPage>
    );
};

export default Courses;
