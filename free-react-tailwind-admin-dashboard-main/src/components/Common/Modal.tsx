import React, { Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';

export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    subtitle?: React.ReactNode;
    icon?: React.ReactNode;
    size?: ModalSize;
    footer?: React.ReactNode; // right-aligned action row, pinned to the bottom
    hideClose?: boolean;
    dismissible?: boolean; // false = backdrop click / Esc do not close
    bodyClassName?: string;
    children?: React.ReactNode;
}

const widths: Record<ModalSize, string> = {
    sm: 'sm:max-w-sm',
    md: 'sm:max-w-md',
    lg: 'sm:max-w-lg',
    xl: 'sm:max-w-xl',
    '2xl': 'sm:max-w-2xl',
    '3xl': 'sm:max-w-3xl',
    '4xl': 'sm:max-w-4xl',
    '5xl': 'sm:max-w-5xl',
};

/** Dialog on larger screens, bottom sheet on phones. The body scrolls; title and buttons stay in view. */
export const Modal: React.FC<ModalProps> = ({ open, onClose, title, subtitle, icon, size = 'md', footer, hideClose = false, dismissible = true, bodyClassName = '', children }) => (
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
                    <Dialog.Panel className={`master-form flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white text-slate-800 shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:rounded-[28px] ${widths[size]}`}>
                        {(title || !hideClose) && (
                            <div className="flex shrink-0 items-start justify-between gap-4 bg-gradient-to-b from-brand-50 to-white px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
                                {icon && <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_12px_24px_-12px_rgb(var(--brand)/0.8)] sm:flex [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
                                <div className="min-w-0 flex-1 self-center">
                                    {title && <Dialog.Title className="text-pretty text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">{title}</Dialog.Title>}
                                    {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
                                </div>
                                {!hideClose && (
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        aria-label="Close"
                                        className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white hover:text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 sm:h-10 sm:w-10"
                                    >
                                        <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                            <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                        )}

                        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100 px-5 py-5 sm:px-7 ${bodyClassName}`}>{children}</div>

                        {footer && (
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-white px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] max-sm:[&>button]:flex-1 sm:px-7">{footer}</div>
                        )}
                    </Dialog.Panel>
                </Transition.Child>
            </div>
        </Dialog>
    </Transition>
);

export default Modal;
