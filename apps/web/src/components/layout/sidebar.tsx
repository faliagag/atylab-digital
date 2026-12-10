'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { NAVIGATION } from '@atylab/permissions';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Logo } from '../logo';
import { Tooltip } from '../ui/misc';
import { NAV_ICONS } from './nav-icons';
import { IMPLEMENTED_MODULES, MODULE_PHASE } from './modules';

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { can } = useAuth();
  const pathname = usePathname();
  // Sólo los módulos con permiso "ver" para el usuario (la API vuelve a validarlo en cada solicitud).
  const items = NAVIGATION.filter((i) => can(`${i.key}:ver` as never));
  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <aside
      className={cn(
        'flex h-screen flex-col bg-primary text-white transition-[width] duration-200',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className="flex h-14 items-center border-b border-white/10 px-4">
        <Logo collapsed={collapsed} />
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-4" aria-label="Menú principal">
        {groups.map((group) => (
          <div key={group}>
            {!collapsed && (
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                {group}
              </div>
            )}
            <ul className="space-y-0.5">
              {items
                .filter((i) => i.group === group)
                .map((item) => {
                  const Icon = NAV_ICONS[item.icon];
                  const enabled = IMPLEMENTED_MODULES.has(item.key);
                  const active =
                    item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                  const content = (
                    <span
                      className={cn(
                        'flex items-center gap-3 rounded-md px-2 py-2 text-sm',
                        active
                          ? 'bg-white/15 font-medium'
                          : enabled
                            ? 'hover:bg-white/10'
                            : 'cursor-not-allowed opacity-45',
                        collapsed && 'justify-center',
                      )}
                    >
                      {Icon && <Icon className="size-4 shrink-0" />}
                      {!collapsed && <span className="truncate">{item.label}</span>}
                      {!collapsed && !enabled && (
                        <span className="ml-auto rounded bg-white/10 px-1.5 text-[10px]">
                          Fase {MODULE_PHASE[item.key]}
                        </span>
                      )}
                    </span>
                  );
                  const label = enabled
                    ? item.label
                    : `${item.label} — disponible en la Fase ${MODULE_PHASE[item.key]}`;
                  return (
                    <li key={item.key}>
                      {enabled ? (
                        collapsed ? (
                          <Tooltip content={label}>
                            <Link href={item.href} aria-label={item.label}>
                              {content}
                            </Link>
                          </Tooltip>
                        ) : (
                          <Link href={item.href}>{content}</Link>
                        )
                      ) : (
                        <Tooltip content={label}>
                          <span aria-disabled="true" aria-label={label}>
                            {content}
                          </span>
                        </Tooltip>
                      )}
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>
      <button
        onClick={onToggle}
        className="flex h-10 cursor-pointer items-center justify-center border-t border-white/10 text-white/70 hover:bg-white/10"
        aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
      >
        {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
      </button>
    </aside>
  );
}
