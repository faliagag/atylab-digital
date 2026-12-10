'use client';
import * as React from 'react';
import { Checkbox as C, Tooltip as T } from 'radix-ui';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Checkbox({ className, checked, ...props }: React.ComponentProps<typeof C.Root>) {
  return (
    <C.Root
      checked={checked}
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded border border-slate-400 bg-surface data-[state=checked]:border-secondary data-[state=checked]:bg-secondary data-[state=indeterminate]:bg-secondary text-white disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <C.Indicator>
        {checked === 'indeterminate' ? <Minus className="size-3" /> : <Check className="size-3" />}
      </C.Indicator>
    </C.Root>
  );
}

export function Tooltip({
  content,
  children,
  side = 'right',
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'right' | 'top' | 'bottom' | 'left';
}) {
  return (
    <T.Provider delayDuration={200}>
      <T.Root>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content
            side={side}
            sideOffset={6}
            className="z-50 rounded bg-primary px-2 py-1 text-xs text-white shadow"
          >
            {content}
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded bg-slate-200', className)} />;
}

export function EmptyState({
  title,
  description,
  icon,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      {icon && <div className="text-muted [&_svg]:size-8">{icon}</div>}
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-md text-sm text-muted">{description}</p>}
    </div>
  );
}
