import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

/** Lista de pares etiqueta/valor para fichas de detalle. */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 break-words">{v || v === 0 ? v : '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"
    >
      <ArrowLeft className="size-4" /> {children}
    </Link>
  );
}

/** Tabla simple para listas relacionadas dentro de una ficha. */
export function MiniTable<T>({
  rows,
  cols,
  empty,
  rowHref,
}: {
  rows: T[];
  cols: [string, (r: T) => React.ReactNode, string?][];
  empty: string;
  rowHref?: (r: T) => string;
}) {
  if (!rows.length) return <p className="py-4 text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-border">
            {cols.map(([h, , cls]) => (
              <th key={h} className={`py-2 pr-3 ${cls ?? ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/60">
              {cols.map(([h, render, cls], j) => (
                <td key={h} className={`py-2 pr-3 ${cls ?? ''}`}>
                  {j === 0 && rowHref ? (
                    <Link className="font-medium text-secondary hover:underline" href={rowHref(r)}>
                      {render(r)}
                    </Link>
                  ) : (
                    render(r)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
