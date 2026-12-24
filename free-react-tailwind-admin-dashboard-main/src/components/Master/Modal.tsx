import { Fragment, ReactNode, useEffect, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';

interface MasterModalProps {
    open: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    icon?: ReactNode;
    size?: 'md' | 'lg' | 'xl';
    /** Let Esc and a click outside close it. Off by default so a half-filled form is never lost. */
    dismissible?: boolean;
    children: ReactNode;
}

const SIZES = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' } as const;

/** Dialog on larger screens, bottom sheet on phones. The body scrolls; the header and ModalFooter stay in view. */
export const MasterModal = ({ open, onClose, title, description, icon, size = 'lg', dismissible = false, children }: MasterModalProps) => (
    <Transition appear show={open} as={Fragment}>
        <Dialog as="div" onClose={dismissible ? onClose : () => undefined} className="relative z-[60]">
            <Transition.Child as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                <div className="fixed inset-0 bg-brand-950/45" />
            </Transition.Child>
            <div className="fixed inset-0 flex items-end justify-center sm:items-center sm:p-6">
                <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-200 motion-reduce:duration-0"
                    enterFrom="opacity-0 translate-y-6 sm:translate-y-2"
                    enterTo="opacity-100 translate-y-0"
                    leave="ease-in duration-150 motion-reduce:duration-0"
                    leaveFrom="opacity-100 translate-y-0"
                    leaveTo="opacity-0 translate-y-6 sm:translate-y-2"
                >
                    <Dialog.Panel className={`master-form flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white text-slate-800 shadow-2xl dark:bg-[#0e1726] dark:text-slate-200 sm:max-h-[calc(100dvh-3rem)] sm:rounded-[28px] ${SIZES[size]}`}>
                        <div className="flex shrink-0 items-start justify-between gap-4 bg-gradient-to-b from-brand-50 to-white px-5 pb-4 pt-5 dark:from-transparent dark:to-transparent sm:px-7 sm:pb-5 sm:pt-7">
                            {icon && <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_12px_24px_-12px_rgb(var(--brand)/0.8)] sm:flex [&>svg]:h-6 [&>svg]:w-6">{icon}</span>}
                            <div className="min-w-0 flex-1">
                                <Dialog.Title className="text-pretty text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{title}</Dialog.Title>
                                {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Close"
                                className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white hover:text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white sm:h-10 sm:w-10"
                            >
                                <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                    <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                                </svg>
                            </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100 dark:border-white/5">{children}</div>
                    </Dialog.Panel>
                </Transition.Child>
            </div>
        </Dialog>
    </Transition>
);

export const ModalBody = ({ children }: { children: ReactNode }) => <div className="px-5 py-5 sm:px-7 sm:py-6">{children}</div>;

/** Button row, always visible at the bottom of a modal. `start` holds a secondary action on the left (e.g. Back). */
export const ModalFooter = ({ start, children }: { start?: ReactNode; children: ReactNode }) => (
    <div className="sticky bottom-0 z-10 flex flex-col gap-2.5 border-t border-slate-100 bg-white px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] dark:border-white/5 dark:bg-[#0e1726] sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-4">
        {start ? <div className="max-sm:[&>button]:w-full">{start}</div> : <span className="hidden sm:block" />}
        <div className="flex items-center gap-2.5 max-sm:[&>button]:min-w-0 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2">{children}</div>
    </div>
);

interface FormFieldProps {
    label: string;
    htmlFor: string;
    required?: boolean;
    hint?: string;
    /** Span both columns of a FormGrid */
    wide?: boolean;
    children: ReactNode;
}

export const FormField = ({ label, htmlFor, required, hint, wide, children }: FormFieldProps) => (
    <div className={wide ? 'sm:col-span-2' : ''}>
        <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
            {label}
            {required && <span className="ml-0.5 text-rose-500">*</span>}
        </label>
        {children}
        {hint && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
);

export const FormGrid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 sm:gap-x-5">{children}</div>;

export const FormSectionTitle = ({ children }: { children: ReactNode }) => <h3 className="mb-4 text-base font-extrabold tracking-tight text-slate-900 dark:text-white">{children}</h3>;

/** Step indicator for multi-step forms. */
export const Steps = ({ steps, current }: { steps: string[]; current: number }) => (
    <ol className="mb-5 flex items-center gap-3">
        {steps.map((step, index) => {
            const state = index + 1 === current ? 'current' : index + 1 < current ? 'done' : 'todo';
            return (
                <li key={step} className="flex flex-1 items-center gap-2">
                    <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            state === 'todo' ? 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400' : 'bg-brand text-white'
                        }`}
                    >
                        {state === 'done' ? '✓' : index + 1}
                    </span>
                    <span className={`truncate text-[13px] font-semibold ${state === 'todo' ? 'text-slate-500' : 'text-slate-900 dark:text-white'}`}>{step}</span>
                    {index < steps.length - 1 && <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />}
                </li>
            );
        })}
    </ol>
);

/** On/off setting with a title and an explanation. */
export const ToggleRow = ({ title, text, checked, disabled, onChange }: { title: string; text: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) => (
    <label className={`mb-0 flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4 dark:bg-white/5 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
        <span className="min-w-0">
            <span className="block text-sm font-bold text-slate-900 dark:text-white">{title}</span>
            <span className="mt-0.5 block text-[13px] font-normal text-slate-600 dark:text-slate-400">{text}</span>
        </span>
        <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <span className="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-emerald-500 peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-brand/25 dark:bg-slate-600" aria-hidden="true" />
    </label>
);

interface FilePickerProps {
    id: string;
    accept: string;
    file: File | null;
    onPick: (file: File | null) => void;
    /** Shown before a file is chosen, e.g. "PNG or JPG" */
    hint?: string;
    /** Image already saved on the record */
    currentImage?: string | null;
}

/** File field with a preview of the chosen image and a way to undo the choice. */
export const FilePicker = ({ id, accept, file, onPick, hint, currentImage }: FilePickerProps) => {
    const [preview, setPreview] = useState('');
    useEffect(() => {
        if (!file || !file.type.startsWith('image/')) {
            setPreview('');
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);
    const image = preview || (!file && currentImage) || '';
    return (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 p-2 transition-colors focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 hover:border-brand/60 hover:bg-brand-50/50 dark:border-white/15">
            <label htmlFor={id} className="mb-0 flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand/10 text-brand">
                    {image ? (
                        <img src={image} alt="" className="h-full w-full object-cover" />
                    ) : (
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
                        </svg>
                    )}
                </span>
                <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-200">{file ? file.name : currentImage ? 'Replace file' : 'Choose a file'}</span>
                    <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">{file ? `${Math.max(1, Math.round(file.size / 1024)).toLocaleString('en-IN')} KB` : hint}</span>
                </span>
            </label>
            {/* The key clears the native value, so the same file can be picked again after removing it */}
            <input key={file ? 'set' : 'empty'} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])} />
            {file && (
                <button type="button" onClick={() => onPick(null)} className="h-11 shrink-0 rounded-lg px-3 text-[13px] font-bold text-slate-600 hover:bg-white hover:text-rose-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
                    Remove
                </button>
            )}
        </div>
    );
};
