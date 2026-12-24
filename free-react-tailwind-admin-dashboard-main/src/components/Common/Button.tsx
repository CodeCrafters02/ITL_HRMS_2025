import React from 'react';

export type ButtonVariant = 'primary' | 'outline' | 'secondary' | 'danger' | 'outline-danger' | 'success' | 'outline-success' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    leftIcon?: React.ReactNode;
    rightIcon?: React.ReactNode;
    fullWidth?: boolean;
}

const base =
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors duration-150 focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-55 [&>svg]:shrink-0';

const sizes: Record<ButtonSize, string> = {
    xs: 'h-8 rounded-lg px-2.5 text-xs [&>svg]:h-3 [&>svg]:w-3',
    sm: 'h-10 rounded-xl px-3 text-[13px] sm:h-9 [&>svg]:h-3.5 [&>svg]:w-3.5',
    md: 'h-11 rounded-xl px-4 text-sm sm:h-10 [&>svg]:h-4 [&>svg]:w-4',
    lg: 'h-11 rounded-xl px-6 text-sm [&>svg]:h-5 [&>svg]:w-5',
};

const variants: Record<ButtonVariant, string> = {
    primary: 'bg-brand text-white shadow-[0_12px_24px_-12px_rgb(var(--brand)/0.75)] hover:bg-brand-700 active:bg-brand-800 focus-visible:ring-brand/30',
    secondary: 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-slate-300/40 dark:border-slate-700 dark:bg-[#121e32] dark:text-slate-200 dark:hover:bg-slate-800',
    outline: 'bg-brand/10 text-brand hover:bg-brand/[0.17] focus-visible:ring-brand/20 dark:border-brand-400/40 dark:text-brand-300 dark:hover:bg-brand-500 dark:hover:text-white',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500/30',
    'outline-danger': 'bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:ring-rose-500/20 dark:text-rose-400',
    success: 'bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-500/30',
    'outline-success': 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 focus-visible:ring-emerald-500/20 dark:text-emerald-400',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-300/40 dark:text-slate-300 dark:hover:bg-slate-800',
};

/** Same look as <Button> for anchors / router Links: <a className={buttonClasses('outline', 'sm')}>. */
export const buttonClasses = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') => `${base} ${sizes[size]} ${variants[variant]} ${extra}`.trim();

const Spinner = () => <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ variant = 'primary', size = 'md', loading = false, leftIcon, rightIcon, fullWidth, className = '', disabled, children, type = 'button', ...rest }, ref) => (
        <button
            ref={ref}
            type={type}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={`${base} ${sizes[size]} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
            {...rest}
        >
            {loading ? <Spinner /> : leftIcon}
            {children}
            {!loading && rightIcon}
        </button>
    )
);
Button.displayName = 'Button';

/* Compact square icon button for table rows / toolbars */
export type IconButtonTone = 'primary' | 'danger' | 'success' | 'warning' | 'neutral';

const tones: Record<IconButtonTone, string> = {
    primary: 'text-slate-500 hover:bg-brand/10 hover:text-brand dark:text-brand-300',
    danger: 'text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-rose-400',
    success: 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400',
    warning: 'text-amber-700 hover:bg-amber-50 dark:text-amber-400',
    neutral: 'text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white',
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    tone?: IconButtonTone;
    size?: 'sm' | 'md';
    label?: string; // accessible name; also used as tooltip
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(({ tone = 'primary', size = 'md', label, title, className = '', type = 'button', children, ...rest }, ref) => (
    <button
        ref={ref}
        type={type}
        aria-label={label || (typeof title === 'string' ? title : undefined)}
        title={title || label}
        className={`inline-flex items-center justify-center rounded-xl transition-colors duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-40 ${
            size === 'sm' ? 'h-9 w-9 [&>svg]:h-4 [&>svg]:w-4' : 'h-11 w-11 md:h-9 md:w-9 [&>svg]:h-[18px] [&>svg]:w-[18px]'
        } ${tones[tone]} ${className}`}
        {...rest}
    >
        {children}
    </button>
));
IconButton.displayName = 'IconButton';

export default Button;
