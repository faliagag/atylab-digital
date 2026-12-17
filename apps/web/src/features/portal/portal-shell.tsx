'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { KeyRound, Loader2, LogOut, Menu, X } from 'lucide-react';
import { AuthProvider, useAuth, useMe } from '@/lib/auth';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/portal', label: 'Inicio' },
  { href: '/portal/cotizaciones', label: 'Cotizaciones' },
  { href: '/portal/ordenes', label: 'Órdenes de trabajo' },
  { href: '/portal/informes', label: 'Informes' },
  { href: '/portal/solicitudes', label: 'Solicitudes' },
  { href: '/portal/quejas', label: 'Quejas' },
];

function Gate({ children }: { children: React.ReactNode }) {
  const { data, error, isLoading } = useMe();
  const router = useRouter();
  React.useEffect(() => {
    if (error?.status === 401) router.replace('/login');
    else if (data?.mustChangePassword) router.replace('/cambiar-clave');
    else if (data && data.type !== 'CLIENTE') router.replace('/inicio');
  }, [data, error, router]);
  if (isLoading || !data || data.mustChangePassword || data.type !== 'CLIENTE')
    return (
      <div className="flex h-screen items-center justify-center text-muted">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  return <>{children}</>;
}

function Bar() {
  const pathname = usePathname();
  const { me, logout } = useAuth();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(false), [pathname]);
  const active = (href: string) =>
    href === '/portal' ? pathname === href : pathname.startsWith(href);
  return (
    <header className="bg-primary text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/portal" className="flex items-center gap-3">
          <Logo />
          <span className="hidden border-l border-white/20 pl-3 text-sm text-white/80 sm:inline">
            Portal de clientes
          </span>
        </Link>
        <div className="ml-auto hidden items-center gap-3 text-sm md:flex">
          <span className="text-white/80">{me?.fullName}</span>
          <Link
            href="/cambiar-clave"
            className="flex items-center gap-1 text-white/80 hover:text-white"
            title="Cambiar contraseña"
          >
            <KeyRound className="size-4" />
          </Link>
          <Button
            size="sm"
            variant="ghost"
            className="text-white hover:bg-white/10"
            onClick={() => logout()}
          >
            <LogOut /> Salir
          </Button>
        </div>
        <button
          className="ml-auto rounded p-1 md:hidden"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      <nav
        aria-label="Menú del portal"
        className={cn('mx-auto max-w-6xl px-4 pb-2 md:block', open ? 'block' : 'hidden')}
      >
        <ul className="flex flex-col gap-1 md:flex-row md:gap-2">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                className={cn(
                  'block rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10 hover:text-white',
                  active(n.href) && 'bg-white/15 font-medium text-white',
                )}
              >
                {n.label}
              </Link>
            </li>
          ))}
          <li className="md:hidden">
            <button
              className="block w-full rounded-md px-3 py-1.5 text-left text-sm text-white/80"
              onClick={() => logout()}
            >
              Salir
            </button>
          </li>
        </ul>
      </nav>
    </header>
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Gate>
        <div className="min-h-screen bg-background">
          <Bar />
          <main className="mx-auto max-w-6xl p-4 md:p-6">{children}</main>
          <footer className="mx-auto max-w-6xl px-4 pb-6 text-xs text-muted">
            ATYLAB · Portal de clientes. Los resultados oficiales son los de los informes emitidos;
            su autenticidad se puede comprobar en{' '}
            <Link className="text-secondary hover:underline" href="/verificar">
              /verificar
            </Link>
            .
          </footer>
        </div>
      </Gate>
    </AuthProvider>
  );
}
