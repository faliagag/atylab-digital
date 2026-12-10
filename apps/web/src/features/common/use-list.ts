'use client';
import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { SortingState } from '@tanstack/react-table';
import { api, type Paginated } from '@/lib/api';

/** Estado de listado paginado con búsqueda diferida, filtros y orden del servidor. */
export function useList<T>(
  key: string,
  path: string,
  opts: {
    sort?: SortingState;
    filters?: Record<string, string | undefined>;
    enabled?: boolean;
  } = {},
) {
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [sorting, setSorting] = React.useState<SortingState>(opts.sort ?? []);
  const filters = opts.filters ?? {};
  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const filterKey = JSON.stringify(filters);
  React.useEffect(() => setPage(1), [filterKey]);
  const sort = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : undefined;
  const query = useQuery({
    queryKey: [key, { page, search, sort, ...filters }],
    queryFn: () =>
      api<Paginated<T>>(path, { query: { page, pageSize: 20, q: search, sort, ...filters } }),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });
  return {
    q,
    setQ,
    table: {
      data: query.data?.data ?? [],
      loading: query.isLoading,
      page,
      total: query.data?.meta.total,
      onPageChange: setPage,
      sorting,
      onSortingChange: (s: SortingState) => {
        setSorting(s);
        setPage(1);
      },
    },
  };
}
