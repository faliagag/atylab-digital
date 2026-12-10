import { FlaskConical } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Marca provisional de ATYLAB DIGITAL; reemplazable por el logotipo oficial en /public/logo.svg. */
export function Logo({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-white">
        <FlaskConical className="size-5" />
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-wide text-white">ATYLAB</div>
          <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/70">
            Digital
          </div>
        </div>
      )}
    </div>
  );
}
