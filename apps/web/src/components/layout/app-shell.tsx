'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth, useMe } from '@/lib/auth';
import { Header } from './header';
import { Sidebar } from './sidebar';

function Shell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  React.useEffect(() => setCollapsed(localStorage.getItem('atylab:sidebar') === '1'), []);
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem('atylab:sidebar', c ? '0' : '1');
      return !c;
    });
  return (
    <div className="flex h-screen overflow-hidden">
      <div className="hidden md:block">
        <Sidebar collapsed={collapsed} onToggle={toggle} />
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <Sidebar collapsed={false} onToggle={() => setMobileOpen(false)} />
          <button
            className="flex-1 bg-slate-900/40"
            aria-label="Cerrar menú"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { data, error, isLoading } = useMe();
  const router = useRouter();
  React.useEffect(() => {
    if (error?.status === 401) router.replace('/login');
    else if (data?.mustChangePassword) router.replace('/cambiar-clave');
    else if (data?.type === 'CLIENTE') router.replace('/login?portal=1');
  }, [data, error, router]);
  if (isLoading || !data || data.mustChangePassword || data.type === 'CLIENTE')
    return (
      <div className="flex h-screen items-center justify-center text-muted">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  return <>{children}</>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Gate>
        <Shell>{children}</Shell>
      </Gate>
    </AuthProvider>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-primary">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function RequirePermission({ code, children }: { code: string; children: React.ReactNode }) {
  const { can } = useAuth();
  if (!can(code as never))
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center">
        <p className="font-medium">Acceso no autorizado</p>
        <p className="mt-1 text-sm text-muted">
          Su perfil no tiene el permiso requerido ({code}). Solicítelo al administrador.
        </p>
      </div>
    );
  return <>{children}</>;
}
