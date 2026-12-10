'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, KeyRound, LogOut, Menu, UserCircle } from 'lucide-react';
import { NAVIGATION } from '@atylab/permissions';
import { useAuth } from '@/lib/auth';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown';

const EXTRA_CRUMBS: Record<string, string> = {
  roles: 'Roles y permisos',
  'mi-cuenta': 'Mi cuenta',
  sucursales: 'Sucursales',
  cotizaciones: 'Cotizaciones',
  nueva: 'Nueva',
  documentos: 'Documentos de cobro',
  metodos: 'Métodos',
};
/** Rutas intermedias sin página propia: el enlace apunta al listado del módulo. */
const CRUMB_HREF: Record<string, string> = {
  '/comercial/cotizaciones': '/comercial',
  '/finanzas/documentos': '/finanzas',
  '/laboratorio/metodos': '/laboratorio',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function useBreadcrumbs() {
  const pathname = usePathname();
  const parts = pathname.split('/').filter(Boolean);
  const crumbs: { label: string; href: string }[] = [{ label: 'Inicio', href: '/inicio' }];
  let href = '';
  for (const p of parts) {
    if (p === 'inicio') continue;
    href += `/${p}`;
    const nav = NAVIGATION.find((n) => n.href === href);
    crumbs.push({
      label: nav?.label ?? EXTRA_CRUMBS[p] ?? (UUID.test(p) ? 'Detalle' : p),
      href: CRUMB_HREF[href] ?? href,
    });
  }
  return crumbs;
}

export function Header({ onMenu }: { onMenu: () => void }) {
  const { me, logout } = useAuth();
  const crumbs = useBreadcrumbs();
  const initials = me?.fullName
    .split(' ')
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();

  return (
    <header className="flex h-14 items-center gap-3 border-b border-border bg-surface px-4">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={onMenu}
        aria-label="Abrir menú"
      >
        <Menu />
      </Button>
      <nav
        aria-label="Ruta de navegación"
        className="flex min-w-0 items-center gap-1 text-sm text-muted"
      >
        {crumbs.map((c, i) => (
          <span key={c.href} className="flex items-center gap-1 truncate">
            {i > 0 && <ChevronRight className="size-3.5 shrink-0" />}
            {i === crumbs.length - 1 ? (
              <span className="truncate font-medium text-foreground">{c.label}</span>
            ) : (
              <Link className="hover:text-foreground" href={c.href}>
                {c.label}
              </Link>
            )}
          </span>
        ))}
      </nav>
      <div className="ml-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-background">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                {initials}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-sm font-medium">{me?.fullName}</span>
                <span className="block text-xs text-muted">
                  {me?.roles.map((r) => r.name).join(', ')}
                </span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>{me?.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/mi-cuenta">
                <UserCircle /> Mi cuenta
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/mi-cuenta?tab=seguridad">
                <KeyRound /> Contraseña y MFA
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem danger onSelect={() => void logout()}>
              <LogOut /> Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
