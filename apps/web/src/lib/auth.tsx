'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { hasPermission, type PermissionCode, type Scope } from '@atylab/permissions';
import { api, ApiError } from './api';
import type { Me } from './types';

interface AuthState {
  me: Me | undefined;
  loading: boolean;
  /** Sólo para mostrar u ocultar opciones; la autorización real siempre ocurre en la API. */
  can: (code: PermissionCode, scope?: Scope) => boolean;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthState | null>(null);

export function useMe() {
  return useQuery<Me, ApiError>({
    queryKey: ['me'],
    queryFn: () => api<Me>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data, isLoading } = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const value = React.useMemo<AuthState>(
    () => ({
      me: data,
      loading: isLoading,
      can: (code, scope = 'propio') => !!data && hasPermission(data.permissions, code, scope),
      logout: async () => {
        await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
        qc.clear();
        router.replace('/login');
      },
    }),
    [data, isLoading, qc, router],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
