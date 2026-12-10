'use client';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ClientRow, ContactRow, Project, ServiceRow } from './types';

/** Catálogos de apoyo para formularios (hasta 100 registros activos, ordenados). */
export function useActiveClients() {
  return useQuery({
    queryKey: ['clients', 'picker'],
    queryFn: () =>
      api<Paginated<ClientRow>>('/clients', {
        query: { status: 'ACTIVO', pageSize: 100, sort: 'legalName:asc' },
      }),
    select: (r) => r.data,
  });
}

export function useActiveServices() {
  return useQuery({
    queryKey: ['services', 'picker'],
    queryFn: () =>
      api<Paginated<ServiceRow>>('/service-catalog', {
        query: { status: 'ACTIVO', pageSize: 100, sort: 'code:asc' },
      }),
    select: (r) => r.data,
  });
}

export function useClientProjects(clientId?: string) {
  return useQuery({
    queryKey: ['projects', 'picker', clientId],
    queryFn: () => api<Paginated<Project>>('/projects', { query: { clientId, pageSize: 100 } }),
    select: (r) => r.data.filter((p) => p.status !== 'ANULADA'),
    enabled: !!clientId,
  });
}

export function useClientContacts(clientId?: string) {
  return useQuery({
    queryKey: ['clients', clientId, 'contacts'],
    queryFn: () => api<ClientRow>(`/clients/${clientId}`),
    select: (c) => (c.contacts ?? []).filter((x: ContactRow) => x.active),
    enabled: !!clientId,
  });
}

export function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: () => api<{ id: string; code: string; name: string; active: boolean }[]>('/branches'),
    retry: false,
  });
}

/** Usuarios internos activos (sólo si el perfil puede ver usuarios; si no, el campo se omite). */
export function useInternalUsers() {
  const { can } = useAuth();
  return useQuery({
    queryKey: ['users', 'picker'],
    queryFn: () =>
      api<Paginated<{ id: string; fullName: string; type: string }>>('/users', {
        query: { status: 'ACTIVO', pageSize: 100, sort: 'fullName:asc' },
      }),
    select: (r) => r.data.filter((u) => u.type === 'INTERNO'),
    enabled: can('usuarios:ver'),
  });
}
