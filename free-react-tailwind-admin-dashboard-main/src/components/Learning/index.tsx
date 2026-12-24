import { ReactNode } from 'react';
import IconOpenBook from '../Icon/IconOpenBook';
import { Badge, Tone } from '../Master';

export interface Lesson {
    id: number;
    course: number;
    title: string;
    content_type: string;
    file: string | null;
    file_url: string | null;
    filename: string | null;
    external_url: string | null;
    duration_minutes: number;
    sequence: number;
}
export interface Course {
    id: number;
    title: string;
    description: string;
    category: number | null;
    category_name?: string | null;
    difficulty_level: string;
    duration_hours: string;
    language: string;
    thumbnail_url: string | null;
    is_compliance: boolean;
    compliance_due_days: number | null;
    status: string;
    contents: Lesson[];
    enrollments_count: number;
}
export interface Quiz {
    id: number;
    course: number;
    course_title: string;
    title: string;
    pass_marks: number;
    time_limit_minutes: number | null;
    max_attempts: number;
    questions_count: number;
    attempts_count: number;
}
export interface Enrollment {
    id: number;
    course: number;
    course_title: string;
    course_description: string;
    course_image_url: string | null;
    course_difficulty: string;
    course_estimated_hours: string;
    employee: number;
    employee_name: string;
    employee_code: string;
    department_name: string | null;
    enrolled_at: string;
    status: string;
    enrolled_by: string;
    progress_percentage: number;
    completed_at: string | null;
}
export interface Certificate {
    id: number;
    employee: number;
    employee_name: string;
    employee_id: string;
    course: number | null;
    course_title: string | null;
    certificate_name: string;
    issuing_authority: string;
    source: string;
    certificate_number: string;
    certificate_file_url: string | null;
    issue_date: string;
    expiry_date: string | null;
    status: string;
}
export interface TrainingRequest {
    id: number;
    employee: number;
    employee_name: string;
    employee_id: string;
    course: number | null;
    course_title: string | null;
    custom_course_title: string;
    reason: string;
    manager_name: string | null;
    manager_status: string;
    manager_remarks: string;
    admin_status: string;
    admin_remarks: string;
    final_status: 'pending' | 'approved' | 'rejected';
    decided_by: string | null;
    budget_required: boolean;
    budget_status: string;
    created_at: string;
}

export const LEVELS = [
    { value: 'beginner', label: 'Beginner' },
    { value: 'intermediate', label: 'Intermediate' },
    { value: 'advanced', label: 'Advanced' },
];
export const levelLabel = (v: string) => LEVELS.find((l) => l.value === v)?.label || v;
export const LESSON_TYPES = [
    { value: 'video', label: 'Video', accept: 'video/*' },
    { value: 'pdf', label: 'PDF', accept: '.pdf' },
    { value: 'ppt', label: 'Presentation', accept: '.ppt,.pptx' },
    { value: 'audio', label: 'Audio', accept: 'audio/*' },
    { value: 'scorm', label: 'SCORM package', accept: '.zip' },
    { value: 'link', label: 'Web link', accept: '' },
];
export const lessonType = (v: string) => LESSON_TYPES.find((l) => l.value === v)?.label || v;

const STATUS: Record<string, { label: string; tone: Tone }> = {
    draft: { label: 'Draft', tone: 'neutral' },
    published: { label: 'Published', tone: 'success' },
    archived: { label: 'Archived', tone: 'neutral' },
    enrolled: { label: 'Not started', tone: 'neutral' },
    in_progress: { label: 'In progress', tone: 'info' },
    completed: { label: 'Completed', tone: 'success' },
    waitlisted: { label: 'Waiting list', tone: 'warning' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
    pending: { label: 'Waiting', tone: 'warning' },
    approved: { label: 'Approved', tone: 'success' },
    rejected: { label: 'Rejected', tone: 'danger' },
    overdue: { label: 'Overdue', tone: 'danger' },
    valid: { label: 'Valid', tone: 'success' },
    expired: { label: 'Expired', tone: 'danger' },
    revoked: { label: 'Revoked', tone: 'danger' },
};
export const statusLabel = (s: string) => STATUS[s]?.label || s;
export const LearningBadge = ({ status }: { status: string }) => <Badge tone={STATUS[status]?.tone || 'neutral'}>{statusLabel(status)}</Badge>;

export const minutes = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
export const hours = (v: string | number) => {
    const n = Number(v);
    return n ? `${+n.toFixed(1)} ${n === 1 ? 'hour' : 'hours'}` : '';
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Course picture, or a book on a brand tint when there is none */
export const CourseImage = ({ src, className = '', children }: { src?: string | null; className?: string; children?: ReactNode }) => (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-100 to-brand-50 text-brand ${className}`}>
        {src ? <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <IconOpenBook className="h-2/5 w-2/5" />}
        {children}
    </span>
);
