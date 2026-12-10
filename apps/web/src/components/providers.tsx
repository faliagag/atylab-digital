'use client';
import * as React from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { api } from '@/lib/api';

/** Aplica la identidad visual configurada (Configuración → Identidad visual) como variables CSS. */
function ThemeLoader() {
  const { data } = useQuery({
    queryKey: ['settings', 'public'],
    queryFn: () => api<{ identidad_visual?: Record<string, string> }>('/settings/public'),
    staleTime: 5 * 60_000,
  });
  React.useEffect(() => {
    const v = data?.identidad_visual;
    if (!v) return;
    for (const [k, value] of Object.entries(v))
      document.documentElement.style.setProperty(`--brand-${k === 'text' ? 'text' : k}`, value);
  }, [data]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: (count, err) =>
              count < 1 &&
              (err as { status?: number }).status !== 401 &&
              (err as { status?: number }).status !== 403,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ThemeLoader />
      {children}
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}
