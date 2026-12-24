import { ReactNode } from 'react';
import IconSearch from '../Icon/IconSearch';
import IconX from '../Icon/IconX';

interface SearchInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}

export const SearchInput = ({ value, onChange, placeholder = 'Search...' }: SearchInputProps) => (
    <div className="relative w-full sm:w-72 2xl:w-80">
        <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input type="text" className="form-input h-11 w-full rounded-xl border-slate-200 !pl-10 !pr-9 font-medium placeholder:font-normal placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15 dark:border-white/10 sm:h-10" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
        {value && (
            <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white" onClick={() => onChange('')} aria-label="Clear search">
                <IconX className="h-4 w-4" />
            </button>
        )}
    </div>
);

/** Two date fields used as a from/to filter. Values are YYYY-MM-DD. */
export const DateRangeFilter = ({ from, to, onChange }: { from: string; to: string; onChange: (key: 'from_date' | 'to_date', value: string) => void }) => {
    const cls = 'form-input h-11 w-full min-w-0 rounded-xl border-slate-200 px-3 text-sm font-semibold text-slate-600 focus:border-brand focus:ring-4 focus:ring-brand/15 sm:h-10 sm:w-[9.5rem]';
    return (
        <div className="flex w-full items-center gap-2 sm:w-auto">
            <input type="date" aria-label="From date" title="From date" className={cls} value={from} max={to || undefined} onChange={(e) => onChange('from_date', e.target.value)} />
            <span className="text-[13px] text-slate-500">to</span>
            <input type="date" aria-label="To date" title="To date" className={cls} value={to} min={from || undefined} onChange={(e) => onChange('to_date', e.target.value)} />
        </div>
    );
};

export interface FilterOption {
    value: string;
    label: string;
}

interface FilterSelectProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: FilterOption[];
    /** Text of the "no filter" option. Defaults to `All`. */
    allLabel?: string;
}

/** Dropdown filter. The empty value means "no filter". */
export const FilterSelect = ({ label, value, onChange, options, allLabel = 'All' }: FilterSelectProps) => (
    <label className="mb-0 block min-w-0 flex-1 basis-[calc(50%-0.625rem)] max-[359px]:basis-full sm:flex-none sm:basis-auto">
        <span className="sr-only">{label}</span>
        <select
            className={`form-select h-11 w-full truncate rounded-xl py-0 pl-3.5 pr-9 text-sm font-semibold focus:ring-4 focus:ring-brand/15 sm:h-10 sm:w-auto sm:min-w-[9rem] sm:max-w-[15rem] ${value ? '!border-brand/50 !bg-brand/5 !text-brand dark:!text-brand-200' : 'border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300'}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
        >
            <option value="">{allLabel}</option>
            {options.map((option) => (
                <option key={option.value} value={option.value}>
                    {option.label}
                </option>
            ))}
        </select>
    </label>
);

interface SegmentedProps<V extends string> {
    label: string;
    value: V;
    onChange: (value: V) => void;
    options: { value: V; label: string; count?: number }[];
}

/** Switch between a few views of the same page */
export function Segmented<V extends string>({ label, value, onChange, options }: SegmentedProps<V>) {
    return (
        <div className="flex w-full rounded-xl bg-slate-100 p-1 sm:w-fit" role="group" aria-label={label}>
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={`min-h-[40px] flex-1 whitespace-nowrap rounded-lg px-3 text-[13px] font-bold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 sm:min-h-[36px] sm:px-4 ${value === o.value ? 'bg-white text-brand shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                >
                    {o.label}
                    {!!o.count && <span className="ml-2 rounded-full bg-brand px-1.5 py-0.5 text-xs text-white">{o.count}</span>}
                </button>
            ))}
        </div>
    );
}
