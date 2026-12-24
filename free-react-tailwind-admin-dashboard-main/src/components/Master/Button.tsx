import { ButtonHTMLAttributes, forwardRef } from 'react';

export type MasterButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'outline-danger' | 'ghost';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: MasterButtonVariant;
    size?: 'sm' | 'md';
    loading?: boolean;
}

const BASE =
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-bold transition-colors duration-150 focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-55 [&>svg]:shrink-0';

/** 44px tall, comfortable to tap. */
const SIZES = { sm: 'h-10 px-3 text-[13px] sm:h-9', md: 'h-11 px-5 text-sm' };

const VARIANTS: Record<MasterButtonVariant, string> = {
    primary: 'bg-brand text-white shadow-[0_12px_24px_-12px_rgb(var(--brand)/0.75)] hover:bg-brand-700 active:bg-brand-800 focus-visible:ring-brand/30',
    secondary: 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-slate-300/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10',
    outline: 'bg-brand/10 text-brand hover:bg-brand/[0.17] focus-visible:ring-brand/20 dark:bg-brand/25 dark:text-brand-200 dark:hover:bg-brand/35',
    danger: 'bg-rose-600 text-white shadow-[0_12px_24px_-12px_rgba(225,29,72,0.75)] hover:bg-rose-700 focus-visible:ring-rose-500/30',
    'outline-danger': 'bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20',
    ghost: 'text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-300/50 dark:text-slate-300 dark:hover:bg-white/5',
};

export const masterButton = (variant: MasterButtonVariant = 'primary', size: 'sm' | 'md' = 'md') => `${BASE} ${SIZES[size]} ${VARIANTS[variant]}`;

/** Button used across the Master Console. */
export const Button = forwardRef<HTMLButtonElement, Props>(({ variant, size, loading, disabled, className = '', type = 'button', children, ...rest }, ref) => (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={`${masterButton(variant, size)} ${className}`} {...rest}>
        {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
        {children}
    </button>
));
Button.displayName = 'MasterButton';

export default Button;
