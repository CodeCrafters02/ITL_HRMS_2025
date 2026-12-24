import { useState } from 'react';

/** Column sorting done by the server: send `ordering` with the request and spread `sortProps` on the DataTable. */
export const useSort = (onChange?: () => void) => {
    const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' } | null>(null);
    return {
        ordering: sort ? `${sort.dir === 'desc' ? '-' : ''}${sort.field}` : '',
        sortProps: {
            sortField: sort?.field,
            sortDirection: sort?.dir,
            onSortChange: (field: string, dir: 'asc' | 'desc') => {
                setSort({ field, dir });
                onChange?.();
            },
        },
    };
};
