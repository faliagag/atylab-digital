'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCLP, formatDay, todayIso } from '@atylab/validation';
import { api, type Paginated } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { useActiveClients } from './pickers';
import type { Invoice } from './types';

const METHODS = [
  ['TRANSFERENCIA', 'Transferencia'],
  ['CHEQUE', 'Cheque'],
  ['EFECTIVO', 'Efectivo'],
  ['TARJETA', 'Tarjeta'],
  ['OTRO', 'Otro'],
];

/** Registro de pago con aplicación a documentos abiertos del cliente. */
export function PaymentDialog({
  open,
  onOpenChange,
  clientId: fixedClient,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  clientId?: string;
  onDone: () => void;
}) {
  const clients = useActiveClients().data ?? [];
  const [clientId, setClientId] = React.useState(fixedClient ?? '');
  const [paidAt, setPaidAt] = React.useState(todayIso());
  const [amount, setAmount] = React.useState('');
  const [method, setMethod] = React.useState('TRANSFERENCIA');
  const [reference, setReference] = React.useState('');
  const [alloc, setAlloc] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setClientId(fixedClient ?? '');
      setAmount('');
      setReference('');
      setAlloc({});
      setPaidAt(todayIso());
    }
  }, [open, fixedClient]);
  const openDocs = useQuery({
    queryKey: ['invoices', 'open', clientId],
    queryFn: async () => {
      const [a, b] = await Promise.all(
        ['EMITIDA', 'PAGADA_PARCIAL'].map((status) =>
          api<Paginated<Invoice>>('/finance/invoices', {
            query: { clientId, status, pageSize: 100, sort: 'dueDate:asc' },
          }),
        ),
      );
      return [...a.data, ...b.data];
    },
    enabled: open && !!clientId,
  });
  const docs = openDocs.data ?? [];
  const allocated = Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0);
  const total = Number(amount) || 0;
  const overDoc = docs.some((d) => (Number(alloc[d.id]) || 0) > Number(d.total) - Number(d.paid));
  const valid = !!clientId && total > 0 && allocated <= total && !overDoc && paidAt <= todayIso();

  /** Aplica el monto a los documentos más antiguos primero. */
  function autoAllocate() {
    let left = total;
    const next: Record<string, string> = {};
    for (const d of docs) {
      if (left <= 0) break;
      const take = Math.min(left, Number(d.total) - Number(d.paid));
      next[d.id] = String(take);
      left -= take;
    }
    setAlloc(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title="Registrar pago"
        description="El pago se aplica a documentos de cobro emitidos. El monto no aplicado queda como saldo a favor del cliente."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!fixedClient && (
            <div className="sm:col-span-2">
              <Field label="Cliente" htmlFor="pm-client">
                <NativeSelect
                  id="pm-client"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setAlloc({});
                  }}
                >
                  <option value="">Seleccione…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          )}
          <Field label="Fecha de pago" htmlFor="pm-date">
            <Input
              id="pm-date"
              type="date"
              max={todayIso()}
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
            />
          </Field>
          <Field label="Monto (CLP)" htmlFor="pm-amount">
            <Input
              id="pm-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="Medio de pago" htmlFor="pm-method">
            <NativeSelect id="pm-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Referencia" htmlFor="pm-ref" hint="N° de transferencia, cheque, etc.">
            <Input
              id="pm-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={120}
            />
          </Field>
        </div>
        {clientId && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-semibold text-primary">Documentos pendientes</h4>
              <Button
                size="sm"
                variant="outline"
                onClick={autoAllocate}
                disabled={!total || !docs.length}
              >
                Aplicar a los más antiguos
              </Button>
            </div>
            {docs.length === 0 ? (
              <p className="text-sm text-muted">El cliente no tiene documentos pendientes.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-border">
                    <th className="py-2">Folio</th>
                    <th className="py-2">Vencimiento</th>
                    <th className="py-2 text-right">Saldo</th>
                    <th className="w-40 py-2 text-right">Aplicar</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => {
                    const bal = Number(d.total) - Number(d.paid);
                    return (
                      <tr key={d.id} className="border-b border-border/60">
                        <td className="py-2 font-mono text-xs">{d.folio}</td>
                        <td className="py-2">{formatDay(d.dueDate)}</td>
                        <td className="py-2 text-right tabular-nums">{formatCLP(bal)}</td>
                        <td className="py-1 text-right">
                          <Input
                            aria-label={`Aplicar a ${d.folio}`}
                            inputMode="numeric"
                            className="ml-auto w-36 text-right"
                            aria-invalid={(Number(alloc[d.id]) || 0) > bal}
                            value={alloc[d.id] ?? ''}
                            onChange={(e) =>
                              setAlloc({ ...alloc, [d.id]: e.target.value.replace(/\D/g, '') })
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p
              className={`mt-2 text-right text-sm ${allocated > total ? 'text-danger' : 'text-muted'}`}
            >
              Aplicado {formatCLP(allocated)} de {formatCLP(total)}
              {total > allocated && ` · saldo a favor ${formatCLP(total - allocated)}`}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!valid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api('/finance/payments', {
                  method: 'POST',
                  body: {
                    clientId,
                    paidAt,
                    amount: total,
                    method,
                    reference: reference.trim() || null,
                    allocations: Object.entries(alloc)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([invoiceId, v]) => ({ invoiceId, amount: Number(v) })),
                  },
                });
                onOpenChange(false);
                onDone();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Registrar pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
