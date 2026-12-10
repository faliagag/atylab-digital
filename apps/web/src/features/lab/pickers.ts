'use client';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import type { WorkOrder } from '@/features/commercial/types';
import type { SampleType, TestMethod } from './types';

/** OT en las que se pueden recibir muestras (aprobadas o en ejecución). */
export function useReceivableWorkOrders(enabled = true) {
  return useQuery({
    queryKey: ['work-orders', 'receivable'],
    queryFn: async () => {
      const r = await Promise.all(
        ['APROBADA', 'EN_EJECUCION'].map((status) =>
          api<Paginated<WorkOrder>>('/work-orders', {
            query: { status, pageSize: 100, sort: 'createdAt:desc' },
          }),
        ),
      );
      return r.flatMap((x) => x.data);
    },
    enabled,
  });
}

export function useActiveSampleTypes() {
  return useQuery({
    queryKey: ['sample-types'],
    queryFn: () => api<SampleType[]>('/sample-types'),
    select: (r) => r.filter((t) => t.active),
  });
}

/** Métodos activos con versión vigente (los únicos que se pueden asignar a una muestra). */
export function useUsableMethods(enabled = true) {
  return useQuery({
    queryKey: ['test-methods', 'usable'],
    queryFn: () =>
      api<Paginated<TestMethod>>('/test-methods', { query: { pageSize: 100, sort: 'code:asc' } }),
    select: (r) => r.data.filter((m) => m.active && m.currentVersion),
    enabled,
  });
}
