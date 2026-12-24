import React, { useEffect, useState } from 'react';
import IconRefresh from '../Icon/IconRefresh';
import { EmptyState } from '../Master/Bits';
import { MASTER_CARD, MASTER_FOCUS } from '../Master/Layout';
import { SearchInput } from '../Master/Toolbar';
import Button from './Button';
import Pagination from './Pagination';

export interface Column<T = any> {
    key: string;
    header?: string | React.ReactNode;
    title?: string | React.ReactNode; // Alias for header
    label?: string | React.ReactNode; // Alias for header
    accessor?: keyof T | ((row: T, index: number) => React.ReactNode);
    render?: (value: any, row: T, index: number) => React.ReactNode;
    className?: string;
    headerClassName?: string;
    sortable?: boolean;
    align?: 'left' | 'center' | 'right';
    width?: string;
    sticky?: boolean; // pin column to the left while scrolling horizontally
    hideBelow?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'; // hide column on smaller viewports
}

export interface DataTableProps<T = any> {
    // Columns & Data
    columns: Column<T>[];
    data: T[];
    rowKey?: (row: T, index: number) => string | number;

    // Backend Pagination
    page?: number;
    pageSize?: number;
    totalCount?: number;
    pageSizeOptions?: number[];
    onPageChange?: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;

    // Search
    search?: string;
    searchValue?: string; // Alias for search
    onSearchChange?: (search: string) => void;
    searchPlaceholder?: string;
    showSearch?: boolean;

    // Sorting
    sortField?: string;
    sortDirection?: 'asc' | 'desc';
    onSortChange?: (field: string, direction: 'asc' | 'desc') => void;

    // States
    loading?: boolean;
    /** Message when the list could not be loaded; shown instead of the empty state */
    error?: string | null;
    onRetry?: () => void;
    emptyMessage?: string;
    emptySubtitle?: string;
    emptyIcon?: React.ReactNode;

    // Toolbar Slots
    title?: string | React.ReactNode;
    subtitle?: string;
    actions?: React.ReactNode;
    actionButton?: React.ReactNode; // Alias for actions
    filters?: React.ReactNode;
    onRefresh?: () => void | Promise<void>;

    // Styling & Callbacks
    onRowClick?: (row: T) => void;
    rowClassName?: (row: T, index: number) => string;
    renderSubRow?: (row: T, index: number) => React.ReactNode;
    className?: string;
    compact?: boolean;
    striped?: boolean;
    bordered?: boolean;
    stickyHeader?: boolean;
    maxHeight?: string; // e.g. '60vh' -> table body scrolls, header stays pinned
    entityLabel?: string; // 'entries' by default (e.g. 'employees')
}

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell', '2xl': 'hidden 2xl:table-cell' };
const hide = (h?: Column['hideBelow']) => (h ? HIDE[h] : '');
const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };
const PHONE = '(max-width: 767px)';

const usePhone = () => {
    const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
    useEffect(() => {
        const mq = window.matchMedia(PHONE);
        const sync = () => setPhone(mq.matches);
        mq.addEventListener('change', sync);
        return () => mq.removeEventListener('change', sync);
    }, []);
    return phone;
};

const SortIcon = ({ state }: { state: 'asc' | 'desc' | 'none' }) => (
    <svg className="h-3 w-3 shrink-0" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
        <path d="M6 1.5 9.5 5h-7L6 1.5Z" opacity={state === 'asc' ? 1 : 0.3} />
        <path d="M6 10.5 2.5 7h7L6 10.5Z" opacity={state === 'desc' ? 1 : 0.3} />
    </svg>
);

const headerOf = (col: Column) => col.header ?? col.title ?? col.label;
const isActions = (col: Column) => /^actions?$/i.test(col.key);
const isIndex = (col: Column) => headerOf(col) === '#';

/** Card with title, search, filters, table and pager. The server does the searching, sorting and paging. On phones each row becomes a card. */
export function DataTable<T = any>({
    columns,
    data = [],
    rowKey,
    page = 1,
    pageSize = 10,
    totalCount,
    pageSizeOptions = [10, 25, 50, 100],
    onPageChange,
    onPageSizeChange,
    search,
    searchValue,
    onSearchChange,
    searchPlaceholder = 'Search',
    showSearch = true,
    sortField,
    sortDirection,
    onSortChange,
    loading = false,
    error,
    onRetry,
    emptyMessage,
    emptySubtitle,
    emptyIcon,
    title,
    subtitle,
    actions,
    actionButton,
    filters,
    onRefresh,
    onRowClick,
    rowClassName,
    renderSubRow,
    className = '',
    compact = false,
    striped = false,
    maxHeight,
    entityLabel = 'entries',
}: DataTableProps<T>) {
    const phone = usePhone();
    const activeSearch = searchValue !== undefined ? searchValue : search;
    const activeActions = actionButton !== undefined ? actionButton : actions;
    const canSearch = showSearch && !!onSearchChange;

    const [localSearch, setLocalSearch] = useState(activeSearch ?? '');
    useEffect(() => {
        if (activeSearch !== undefined) setLocalSearch(activeSearch);
    }, [activeSearch]);
    const typeSearch = (value: string) => {
        setLocalSearch(value);
        onSearchChange?.(value);
    };

    const total = totalCount !== undefined ? totalCount : data.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(1, page), totalPages);
    const rows = data || [];
    const firstLoad = loading && rows.length === 0;

    const cell = (col: Column<T>, row: T, index: number): React.ReactNode => {
        const raw = col.key ? (row as any)[col.key] : undefined;
        if (col.render) return col.render(raw !== undefined ? raw : row, row, index);
        if (typeof col.accessor === 'function') return col.accessor(row, index);
        return (col.accessor ? (row as any)[col.accessor] : raw) ?? '-';
    };
    const keyOf = (row: T, i: number) => (rowKey ? rowKey(row, i) : (row as any)?.id ?? i);
    const sortState = (col: Column<T>) => (sortField !== col.key ? 'none' : sortDirection === 'desc' ? 'desc' : 'asc');

    const message = error ? (
        <EmptyState
            title="This list could not be loaded"
            description={error}
            action={
                (onRetry || onRefresh) && (
                    <Button variant="outline" onClick={() => (onRetry || onRefresh)?.()}>
                        Try again
                    </Button>
                )
            }
        />
    ) : !loading && rows.length === 0 ? (
        localSearch ? (
            <EmptyState
                title={`Nothing matches \u201c${localSearch}\u201d`}
                description="Check the spelling or search for something shorter."
                action={
                    <Button variant="outline" onClick={() => typeSearch('')}>
                        Clear search
                    </Button>
                }
            />
        ) : (
            <EmptyState icon={emptyIcon} title={emptyMessage || `No ${entityLabel === 'entries' ? 'records' : entityLabel} yet`} description={emptySubtitle} />
        )
    ) : null;

    const lead = columns.find((c) => !isActions(c) && !isIndex(c)) || columns[0];
    const rowActions = columns.find(isActions);
    const details = columns.filter((c) => c !== lead && c !== rowActions && !isIndex(c));

    return (
        <section className={`relative isolate z-0 w-full overflow-hidden ${MASTER_CARD} ${className}`} aria-busy={loading}>
            {(title || canSearch || filters || activeActions || onRefresh) && (
                <div className={`flex flex-col gap-4 p-4 sm:p-6 ${title ? 'xl:flex-row xl:items-center xl:justify-between' : ''}`}>
                    {title && (
                        <div className="min-w-0">
                            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">{title}</h2>
                            {subtitle && <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p>}
                        </div>
                    )}
                    <div className={`flex flex-wrap items-center gap-2.5 ${title ? 'xl:justify-end' : ''}`}>
                        {canSearch && <SearchInput value={localSearch} onChange={typeSearch} placeholder={searchPlaceholder} />}
                        {filters}
                        {(activeActions || onRefresh) && (
                            <div className={`flex flex-wrap items-center gap-2.5 ${title ? '' : 'sm:ml-auto'}`}>
                                {activeActions}
                                {onRefresh && (
                                    <button
                                        type="button"
                                        onClick={() => onRefresh()}
                                        className={`flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-brand/40 hover:text-brand sm:h-10 sm:w-10 ${MASTER_FOCUS}`}
                                        title="Refresh"
                                        aria-label="Refresh"
                                    >
                                        <IconRefresh className={`h-4 w-4 ${loading ? 'animate-spin text-brand motion-reduce:animate-none' : ''}`} />
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {message ? (
                <div className="border-t border-slate-100">{message}</div>
            ) : phone ? (
                <ul className={`divide-y divide-slate-100 border-t border-slate-100 ${loading && !firstLoad ? 'opacity-50' : ''}`}>
                    {firstLoad
                        ? Array.from({ length: 4 }).map((_, i) => (
                              <li key={i} className="space-y-3 p-4">
                                  <div className="h-9 w-2/3 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
                                  <div className="h-4 w-full animate-pulse rounded bg-slate-100 motion-reduce:animate-none" />
                              </li>
                          ))
                        : rows.map((row, i) => {
                              const index = (current - 1) * pageSize + i;
                              const sub = renderSubRow?.(row, index);
                              return (
                                  <li key={keyOf(row, i)} className={`p-4 ${onRowClick ? 'cursor-pointer active:bg-brand-50/60' : ''}`} onClick={() => onRowClick?.(row)}>
                                      <div className="text-sm font-semibold text-slate-900">{cell(lead, row, index)}</div>
                                      <dl className="mt-3 space-y-2">
                                          {details.map((col) => (
                                              <div key={col.key} className="flex items-center justify-between gap-4 text-sm">
                                                  <dt className="shrink-0 text-slate-500">{headerOf(col)}</dt>
                                                  <dd className="flex min-w-0 flex-col items-end break-words text-right font-medium text-slate-800">{cell(col, row, index)}</dd>
                                              </div>
                                          ))}
                                      </dl>
                                      {rowActions && <div className="mt-3 flex justify-end border-t border-slate-100 pt-2">{cell(rowActions, row, index)}</div>}
                                      {sub && <div className="mt-3 rounded-2xl bg-slate-50 p-3">{sub}</div>}
                                  </li>
                              );
                          })}
                </ul>
            ) : (
                <div style={maxHeight ? { maxHeight } : undefined} className={`relative w-full overflow-x-auto ${maxHeight ? 'overflow-y-auto' : ''}`}>
                    <table className="w-full border-collapse text-sm">
                        <thead className="sticky top-0 z-10">
                            <tr className="border-y border-slate-200/70 !bg-brand-50">
                                {columns.map((col, i) => {
                                    const state = sortState(col);
                                    const canSort = col.sortable && !!onSortChange;
                                    return (
                                        <th
                                            key={col.key || i}
                                            scope="col"
                                            style={col.width ? { width: col.width } : undefined}
                                            aria-sort={state === 'asc' ? 'ascending' : state === 'desc' ? 'descending' : undefined}
                                            className={`whitespace-nowrap !bg-brand-50 !px-4 !py-3 text-[13px] !font-bold text-slate-600 first:!pl-6 last:!pr-6 ${ALIGN[col.align || 'left']} ${hide(col.hideBelow)} ${col.sticky ? 'sticky left-0 z-20' : ''} ${col.headerClassName || ''}`}
                                        >
                                            {canSort ? (
                                                <button type="button" onClick={() => onSortChange!(col.key, state === 'asc' ? 'desc' : 'asc')} className={`inline-flex items-center gap-1.5 rounded hover:text-brand ${MASTER_FOCUS} ${state !== 'none' ? 'text-brand' : ''}`}>
                                                    {headerOf(col)}
                                                    <SortIcon state={state} />
                                                </button>
                                            ) : (
                                                headerOf(col)
                                            )}
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody className={`divide-y divide-slate-100 ${loading && !firstLoad ? 'pointer-events-none opacity-50 transition-opacity' : ''}`}>
                            {firstLoad
                                ? Array.from({ length: Math.min(pageSize, 6) }).map((_, r) => (
                                      <tr key={r}>
                                          {columns.map((col, c) => (
                                              <td key={c} className={`!px-4 !py-5 first:!pl-6 last:!pr-6 ${hide(col.hideBelow)}`}>
                                                  <div className="h-4 animate-pulse rounded bg-slate-100 motion-reduce:animate-none" style={{ width: `${50 + ((r + c) % 4) * 12}%` }} />
                                              </td>
                                          ))}
                                      </tr>
                                  ))
                                : rows.map((row, i) => {
                                      const index = (current - 1) * pageSize + i;
                                      const sub = renderSubRow?.(row, index);
                                      return (
                                          <React.Fragment key={keyOf(row, i)}>
                                              <tr onClick={() => onRowClick?.(row)} className={`transition-colors hover:!bg-brand-50/60 ${striped ? 'even:bg-slate-50/40' : ''} ${onRowClick ? 'cursor-pointer' : ''} ${rowClassName?.(row, i) || ''}`}>
                                                  {columns.map((col, c) => (
                                                      <td
                                                          key={c}
                                                          className={`!px-4 align-middle text-slate-700 first:!pl-6 last:!pr-6 ${compact ? '!py-2.5' : '!py-3.5'} ${ALIGN[col.align || 'left']} ${hide(col.hideBelow)} ${col.sticky ? 'sticky left-0 z-[1] bg-white' : ''} ${col.className || ''}`}
                                                      >
                                                          {cell(col, row, index)}
                                                      </td>
                                                  ))}
                                              </tr>
                                              {sub && (
                                                  <tr className="bg-slate-50/70">
                                                      <td colSpan={columns.length} className="!p-4 sm:!p-6">
                                                          {sub}
                                                      </td>
                                                  </tr>
                                              )}
                                          </React.Fragment>
                                      );
                                  })}
                        </tbody>
                    </table>
                </div>
            )}

            {onPageChange && !error && total > 0 && (
                <Pagination page={page} pageSize={pageSize} totalCount={total} pageSizeOptions={pageSizeOptions} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} entityLabel={entityLabel} loading={loading} />
            )}
        </section>
    );
}

export default DataTable;
