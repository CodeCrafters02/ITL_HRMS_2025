import { ReactNode } from 'react';
import IconStar from '../../../components/Icon/IconStar';
import { CourseImage } from '../../../components/Learning';
import { MASTER_CARD } from '../../../components/Master';

export const LEARN = '/employee/learning-management';
export const player = (id: number) => `${LEARN}/course-player/${id}`;

export interface Required {
    id: number;
    course: number;
    course_title: string;
    employee: number;
    due_date: string;
    status: string;
    completed_at: string | null;
}
export interface Wish {
    id: number;
    course: number;
    course_title: string;
    course_image_url: string | null;
}

export const CourseCard = ({ title, image, meta, badge, children, footer }: { title: string; image?: string | null; meta?: string; badge?: ReactNode; children?: ReactNode; footer: ReactNode }) => (
    <li className={`${MASTER_CARD} flex flex-col overflow-hidden`}>
        <CourseImage src={image} className="h-36 w-full">
            {badge && <span className="absolute right-3 top-3">{badge}</span>}
        </CourseImage>
        <div className="flex flex-1 flex-col p-5">
            <h2 className="text-pretty text-base font-extrabold leading-snug text-slate-900">{title}</h2>
            {meta && <p className="mt-1 text-[13px] text-slate-600">{meta}</p>}
            {children}
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-5 [&>*:first-child]:flex-1">{footer}</div>
        </div>
    </li>
);
export const CourseGrid = ({ children }: { children: ReactNode }) => <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 xl:grid-cols-3">{children}</ul>;

/** 1 to 5 stars as a set of radio buttons */
export const StarInput = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
    <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-slate-700">Your rating</legend>
        <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer rounded-xl p-2 focus-within:ring-4 focus-within:ring-brand/25">
                    <input type="radio" name="course_rating" className="sr-only" checked={value === n} onChange={() => onChange(n)} aria-label={`${n} of 5`} />
                    <IconStar className={`h-7 w-7 ${n <= value ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} />
                </label>
            ))}
        </div>
    </fieldset>
);
