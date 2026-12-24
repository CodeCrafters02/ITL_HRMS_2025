import React, { useEffect, useMemo } from 'react';

export interface PaginationProps {
    page: number;
    pageSize: number;
    totalCount: number; // total rows on the SERVER for the current search/filters
    pageSizeOptions?: number[];
    onPageChange: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;
    entityLabel?: string;
    loading?: boolean;
    className?: string;
}

const pageBtn =
    'inline-flex h-11 min-w-[2.75rem] items-center justify-center rounded-xl px-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:min-w-[2.25rem]';
const idleBtn = 'text-slate-600 enabled:hover:bg-slate-100';

/** Backend-driven pager: shows ‹ Prev  … 4 5 6 …  Next ›. It never slices data; it only reports the requested page. */
export const Pagination: React.FC<PaginationProps> = ({ page, pageSize, totalCount, pageSizeOptions = [10, 25, 50, 100], onPageChange, onPageSizeChange, entityLabel = 'entries', loading, className = '' }) => {
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const current = Math.min(Math.max(1, page), totalPages);
    const from = totalCount === 0 ? 0 : (current - 1) * pageSize + 1;
    const to = Math.min(current * pageSize, totalCount);

    // If the current page no longer exists on the server (e.g. last row deleted), step back
    useEffect(() => {
        if (!loading && page > totalPages) onPageChange(totalPages);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, page, totalPages]);

    const items = useMemo(() => {
        const out: (number | 'left' | 'right')[] = [];
        const start = Math.max(1, Math.min(current - 1, totalPages - 2));
        const end = Math.min(totalPages, start + 2);
        if (start > 1) out.push('left');
        for (let i = start; i <= end; i++) out.push(i);
        if (end < totalPages) out.push('right');
        return out;
    }, [current, totalPages]);

    if (totalCount <= 0) return null;

    return (
        <div className={`flex flex-col gap-3 border-t border-slate-100 px-4 py-4 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:px-6 ${className}`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-slate-500">
                <span className="whitespace-nowrap">
                    Showing <b className="font-semibold text-slate-900">{from}</b>–<b className="font-semibold text-slate-900">{to}</b> of <b className="font-semibold text-slate-900">{totalCount.toLocaleString('en-IN')}</b> {entityLabel}
                </span>
                {onPageSizeChange && (
                    <label className="mb-0 hidden items-center gap-2 whitespace-nowrap font-normal sm:flex">
                        Rows per page
                        <select className="form-select h-9 w-[4.75rem] rounded-xl border-slate-200 py-0 pl-3 pr-8 text-[13px] font-semibold" value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
                            {Array.from(new Set([...pageSizeOptions, pageSize]))
                                .sort((a, b) => a - b)
                                .map((opt) => (
                                    <option key={opt} value={opt}>
                                        {opt}
                                    </option>
                                ))}
                        </select>
                    </label>
                )}
            </div>

            {totalPages > 1 && (
                <nav className="flex items-center justify-between gap-1 sm:justify-end" aria-label="Pagination">
                    <button type="button" onClick={() => onPageChange(current - 1)} disabled={current <= 1} className={`${pageBtn} ${idleBtn}`}>
                        Previous
                    </button>
                    {items.map((it) =>
                        it === 'left' || it === 'right' ? (
                            <button key={it} type="button" aria-label={it === 'left' ? 'Earlier pages' : 'Later pages'} title={it === 'left' ? 'Earlier pages' : 'Later pages'} onClick={() => onPageChange(it === 'left' ? Math.max(1, current - 3) : Math.min(totalPages, current + 3))} className={`${pageBtn} ${idleBtn}`}>
                                …
                            </button>
                        ) : (
                            <button key={it} type="button" onClick={() => onPageChange(it)} aria-current={it === current ? 'page' : undefined} className={`${pageBtn} ${it === current ? 'bg-brand text-white' : idleBtn}`}>
                                {it}
                            </button>
                        )
                    )}
                    <button type="button" onClick={() => onPageChange(current + 1)} disabled={current >= totalPages} className={`${pageBtn} ${idleBtn}`}>
                        Next
                    </button>
                </nav>
            )}
        </div>
    );
};

export default Pagination;
