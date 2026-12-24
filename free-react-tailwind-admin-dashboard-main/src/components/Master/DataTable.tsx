import { ReactNode } from 'react';
import Button from './Button';
import { SearchInput } from './Toolbar';
import { MASTER_CARD } from './Layout';
import type { useServerTable } from './useServerTable';
import { EmptyState, IconButton } from './Bits';
import IconRefresh from '../Icon/IconRefresh';

export interface Column<T> {
    key: string;
    header: string;
    render: (row: T) => ReactNode;
    /** Backend ordering field. When set, the header becomes a sort toggle. */
    sortKey?: string;
    align?: 'left' | 'center' | 'right';
    className?: string;
    /** Hide this column below a breakpoint (keeps tables readable on phones) */
    hideBelow?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

interface DataTableProps<T> {
    columns: Column<T>[];
    rows: T[];
    rowKey: (row: T) => string | number;
    loading?: boolean;
    error?: string;
    onRetry?: () => void;
    /** Current backend ordering, e.g. `name` or `-name` */
    ordering?: string;
    onOrderingChange?: (ordering: string) => void;
    emptyTitle?: string;
    emptyDescription?: string;
    emptyIcon?: ReactNode;
    emptyAction?: ReactNode;
    skeletonRows?: number;
    /** Renders the pagination bar under the table. Page changes are requested from the server. */
    pagination?: PaginationProps;
    /** Show the records as cards instead of table rows */
    renderCard?: (row: T) => ReactNode;
}

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell', '2xl': 'hidden 2xl:table-cell' };
const hide = (h?: keyof typeof HIDE) => (h ? HIDE[h] : '');

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };

const SortIcon = ({ state }: { state: 'asc' | 'desc' | 'none' }) => (
    <svg className="h-3 w-3 shrink-0" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
        <path d="M6 1.5 9.5 5h-7L6 1.5Z" opacity={state === 'asc' ? 1 : 0.3} />
        <path d="M6 10.5 2.5 7h7L6 10.5Z" opacity={state === 'desc' ? 1 : 0.3} />
    </svg>
);

/** Table with built-in pagination. Sorting and paging only report what was requested; the data itself comes from the server. */
export function DataTable<T>({
    columns,
    rows,
    rowKey,
    loading,
    error,
    onRetry,
    ordering = '',
    onOrderingChange,
    emptyTitle = 'Nothing to show',
    emptyDescription,
    emptyIcon,
    emptyAction,
    skeletonRows = 6,
    pagination,
    renderCard,
}: DataTableProps<T>) {
    const sortState = (sortKey: string) => (ordering === sortKey ? 'asc' : ordering === `-${sortKey}` ? 'desc' : 'none');
    const toggleSort = (sortKey: string) => {
        const state = sortState(sortKey);
        onOrderingChange?.(state === 'none' ? sortKey : state === 'asc' ? `-${sortKey}` : '');
    };

    if (error) {
        return (
            <EmptyState
                title="Could not load this list"
                description={error}
                action={
                    onRetry && (
                        <Button variant="outline" onClick={onRetry}>
                            Try again
                        </Button>
                    )
                }
            />
        );
    }

    if (!loading && rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} icon={emptyIcon} action={emptyAction} />;

    const showSkeleton = loading && rows.length === 0;

    if (renderCard) {
        return (
            <>
                <ul className={`grid gap-4 border-t border-slate-100 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-3 ${loading && !showSkeleton ? 'opacity-50' : ''}`}>
                    {showSkeleton ? Array.from({ length: 6 }).map((_, i) => <li key={i} className="h-44 animate-pulse rounded-2xl bg-slate-100 motion-reduce:animate-none" />) : rows.map((row) => <li key={rowKey(row)}>{renderCard(row)}</li>)}
                </ul>
                {pagination && <Pagination {...pagination} />}
            </>
        );
    }

    const [lead, ...rest] = columns;
    const actions = rest.find((c) => c.key === 'actions');
    const details = rest.filter((c) => c.key !== 'actions');

    return (
        <>
            {/* Phones: one block per record, with every field visible and no sideways scrolling */}
            <ul className={`divide-y divide-slate-100 border-t border-slate-100 dark:divide-white/5 dark:border-white/5 md:hidden ${loading && !showSkeleton ? 'opacity-50' : ''}`}>
                {showSkeleton
                    ? Array.from({ length: 4 }).map((_, i) => (
                          <li key={i} className="space-y-3 p-4">
                              <div className="h-10 w-2/3 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none dark:bg-white/5" />
                              <div className="h-4 w-full animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-white/5" />
                          </li>
                      ))
                    : rows.map((row) => (
                          <li key={rowKey(row)} className="p-4">
                              <div className="flex items-start justify-between gap-2 max-[359px]:flex-wrap">
                                  <div className="min-w-0 flex-1 max-[359px]:basis-full">{lead.render(row)}</div>
                                  {actions && <div className="-mr-2 -mt-0.5 shrink-0 max-[359px]:ml-auto">{actions.render(row)}</div>}
                              </div>
                              <dl className="mt-3 space-y-2">
                                  {details.map((column) => (
                                      <div key={column.key} className="flex items-center justify-between gap-4 text-sm">
                                          <dt className="shrink-0 text-slate-500 dark:text-slate-400">{column.header}</dt>
                                          <dd className="min-w-0 text-right font-medium text-slate-800 dark:text-slate-200">{column.render(row)}</dd>
                                      </div>
                                  ))}
                              </dl>
                          </li>
                      ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-sm">
                    <thead>
                        <tr className="border-y border-slate-200/70 !bg-brand-50/50 dark:border-white/5 dark:!bg-white/[0.02]">
                            {columns.map((column) => {
                                const state = column.sortKey ? sortState(column.sortKey) : 'none';
                                return (
                                    <th
                                        key={column.key}
                                        scope="col"
                                        aria-sort={state === 'asc' ? 'ascending' : state === 'desc' ? 'descending' : undefined}
                                        className={`whitespace-nowrap !bg-transparent !px-4 !py-3.5 text-[13px] !font-bold text-slate-600 first:!pl-6 last:!pr-6 dark:text-slate-400 ${ALIGN[column.align || 'left']} ${hide(column.hideBelow)}`}
                                    >
                                        {column.sortKey && onOrderingChange ? (
                                            <button
                                                type="button"
                                                className={`inline-flex items-center gap-1.5 rounded hover:text-brand focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25 ${state !== 'none' ? 'text-brand' : ''}`}
                                                onClick={() => toggleSort(column.sortKey!)}
                                            >
                                                {column.header}
                                                <SortIcon state={state} />
                                            </button>
                                        ) : (
                                            column.header
                                        )}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody className={`divide-y divide-slate-100 dark:divide-white/5 ${loading && !showSkeleton ? 'opacity-50 transition-opacity' : ''}`}>
                        {showSkeleton
                            ? Array.from({ length: skeletonRows }).map((_, index) => (
                                  <tr key={index}>
                                      {columns.map((column) => (
                                          <td key={column.key} className={`!px-4 !py-5 first:!pl-6 ${hide(column.hideBelow)}`}>
                                              <div className="h-4 animate-pulse rounded bg-slate-100 dark:bg-white/5" style={{ width: `${55 + ((index + column.key.length) % 4) * 12}%` }} />
                                          </td>
                                      ))}
                                  </tr>
                              ))
                            : rows.map((row) => (
                                  <tr key={rowKey(row)} className="transition-colors hover:bg-brand-50/60 dark:hover:bg-white/[0.03]">
                                      {columns.map((column) => (
                                          <td key={column.key} className={`!px-4 !py-3.5 align-middle first:!pl-6 last:!pr-6 text-slate-700 dark:text-slate-300 ${ALIGN[column.align || 'left']} ${hide(column.hideBelow)} ${column.className || ''}`}>
                                              {column.render(row)}
                                          </td>
                                      ))}
                                  </tr>
                              ))}
                    </tbody>
                </table>
            </div>
            {pagination && <Pagination {...pagination} />}
        </>
    );
}

interface PaginationProps {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
    pageSizeOptions?: number[];
    /** Plural noun for the count text, e.g. "users" */
    noun?: string;
}

const WINDOW_SIZE = 3;

/** Sliding window of page numbers around the current page: … 4 5 6 … */
const pageWindow = (page: number, totalPages: number) => {
    const start = Math.max(1, Math.min(page - Math.floor(WINDOW_SIZE / 2), totalPages - WINDOW_SIZE + 1));
    const end = Math.min(totalPages, start + WINDOW_SIZE - 1);
    return { start, end, pages: Array.from({ length: end - start + 1 }, (_, index) => start + index) };
};

const IDLE_PAGE = 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5';

const PAGE_BUTTON = 'inline-flex h-11 min-w-[2.75rem] sm:h-9 sm:min-w-[2.25rem] items-center justify-center rounded-xl px-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';

/** "1 request" but "2 requests" */
const counted = (n: number, noun: string) => (n !== 1 ? noun : noun.replace(/quizzes$/, 'quiz').replace(/ies$/, 'y').replace(/(ch|sh|ss|x)es$/, '$1').replace(/([^s])s$/, '$1').replace(/^people$/, 'person'));

export const Pagination = ({ page, pageSize, total, onPageChange, onPageSizeChange, pageSizeOptions = [10, 20, 50, 100], noun = 'results' }: PaginationProps) => {
    if (total === 0) return null;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const from = (page - 1) * pageSize + 1;
    const to = Math.min(page * pageSize, total);
    const windowed = pageWindow(page, totalPages);

    return (
        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 dark:border-white/5 sm:flex-row sm:px-6 sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-slate-500 dark:text-slate-400">
                <span>
                    Showing <span className="font-semibold text-slate-900 dark:text-white">{from}</span>–<span className="font-semibold text-slate-900 dark:text-white">{to}</span> of{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">{total}</span> {counted(total, noun)}
                </span>
                <label className="mb-0 hidden items-center gap-2 font-normal sm:flex">
                    Rows per page
                    <select className="form-select h-9 w-[4.75rem] rounded-xl border-slate-200 py-0 pl-3 pr-8 text-[13px] font-semibold" value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
                        {pageSizeOptions.map((size) => (
                            <option key={size} value={size}>
                                {size}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <nav className="flex items-center justify-between gap-1 sm:justify-end" aria-label="Pagination">
                <button
                    type="button"
                    className={`${PAGE_BUTTON} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5`}
                    onClick={() => onPageChange(page - 1)}
                    disabled={page <= 1}
                >
                    Previous
                </button>
                {windowed.start > 1 && (
                    <button type="button" className={`${PAGE_BUTTON} ${IDLE_PAGE}`} title="Earlier pages" aria-label="Earlier pages" onClick={() => onPageChange(Math.max(1, page - WINDOW_SIZE))}>
                        …
                    </button>
                )}
                {windowed.pages.map((item) => (
                    <button key={item} type="button" aria-current={item === page ? 'page' : undefined} className={`${PAGE_BUTTON} ${item === page ? 'bg-brand text-white' : IDLE_PAGE}`} onClick={() => onPageChange(item)}>
                        {item}
                    </button>
                ))}
                {windowed.end < totalPages && (
                    <button type="button" className={`${PAGE_BUTTON} ${IDLE_PAGE}`} title="Later pages" aria-label="Later pages" onClick={() => onPageChange(Math.min(totalPages, page + WINDOW_SIZE))}>
                        …
                    </button>
                )}
                <button
                    type="button"
                    className={`${PAGE_BUTTON} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5`}
                    onClick={() => onPageChange(page + 1)}
                    disabled={page >= totalPages}
                >
                    Next
                </button>
            </nav>
        </div>
    );
};


type ServerTableState<T> = ReturnType<typeof useServerTable<T>>;

interface ServerTableProps<T> {
    /** State returned by useServerTable: search, filters, sorting and paging all go to the backend */
    table: ServerTableState<T>;
    columns: Column<T>[];
    rowKey: (row: T) => string | number;
    /** Plural noun for the footer, e.g. "users" */
    noun: string;
    searchPlaceholder?: string;
    /** Filter controls (FilterSelect) shown next to the search box */
    filters?: ReactNode;
    actions?: ReactNode;
    emptyIcon?: ReactNode;
    emptyTitle: string;
    emptyDescription?: string;
    emptyAction?: ReactNode;
    /** Heading in the table's top bar */
    title?: ReactNode;
    subtitle?: string;
    /** Show the records as cards instead of table rows */
    renderCard?: (row: T) => ReactNode;
}

/** Card with title, search, filters and the table, driven by a useServerTable state. */
export function ServerTable<T>({ table, columns, rowKey, noun, searchPlaceholder, filters, actions, emptyIcon, emptyTitle, emptyDescription, emptyAction, title, subtitle, renderCard }: ServerTableProps<T>) {
    return (
        <section className={`${MASTER_CARD} overflow-hidden`} aria-busy={table.loading}>
            <div className="flex flex-col gap-4 p-4 sm:p-6 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        {title && <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h2>}
                        <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400" aria-live="polite">
                            {subtitle ?? (table.loading ? 'Loading…' : `${table.total.toLocaleString('en-IN')} ${counted(table.total, noun)}${table.hasActiveFilters ? ' found' : ''}`)}
                        </p>
                    </div>
                    {actions}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                    <SearchInput value={table.search} onChange={table.setSearch} placeholder={searchPlaceholder} />
                    {filters}
                    {table.hasActiveFilters && (
                        <Button variant="ghost" onClick={table.reset}>
                            Clear
                        </Button>
                    )}
                    <IconButton label="Refresh" className="max-sm:hidden" onClick={table.reload}>
                        <IconRefresh className={table.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
                    </IconButton>
                </div>
            </div>
            <DataTable
                columns={columns}
                renderCard={renderCard}
                rows={table.rows}
                rowKey={rowKey}
                loading={table.loading}
                error={table.error}
                onRetry={table.reload}
                ordering={table.ordering}
                onOrderingChange={table.setOrdering}
                emptyTitle={table.hasActiveFilters ? `No ${noun} match` : emptyTitle}
                emptyDescription={table.hasActiveFilters ? 'Try a different search or clear the filters.' : emptyDescription}
                emptyIcon={emptyIcon}
                emptyAction={
                    table.hasActiveFilters ? (
                        <Button variant="outline" onClick={table.reset}>
                            Clear filters
                        </Button>
                    ) : (
                        emptyAction
                    )
                }
                pagination={{ page: table.page, pageSize: table.pageSize, total: table.total, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, noun }}
            />
        </section>
    );
}
