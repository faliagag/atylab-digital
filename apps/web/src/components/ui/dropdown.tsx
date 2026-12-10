'use client';
import * as React from 'react';
import { DropdownMenu as DM } from 'radix-ui';
import { cn } from '@/lib/utils';

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;

export function DropdownMenuContent({
  children,
  align = 'end',
}: {
  children: React.ReactNode;
  align?: 'start' | 'end' | 'center';
}) {
  return (
    <DM.Portal>
      <DM.Content
        align={align}
        sideOffset={4}
        className="z-50 min-w-48 rounded-md border border-border bg-surface p-1 shadow-lg"
      >
        {children}
      </DM.Content>
    </DM.Portal>
  );
}

export function DropdownMenuItem({
  className,
  danger,
  ...props
}: React.ComponentProps<typeof DM.Item> & { danger?: boolean }) {
  return (
    <DM.Item
      className={cn(
        'flex cursor-pointer select-none items-center gap-2 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-background data-[disabled]:opacity-50 [&_svg]:size-4',
        danger && 'text-danger',
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator() {
  return <DM.Separator className="my-1 h-px bg-border" />;
}

export function DropdownMenuLabel({ children }: { children: React.ReactNode }) {
  return <DM.Label className="px-2 py-1.5 text-xs font-semibold text-muted">{children}</DM.Label>;
}
