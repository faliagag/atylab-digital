'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, FileCheck2, Hash, Wallet } from 'lucide-react';
import { formatCLP, formatDateTime, formatDay, formatRut, todayIso } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { LinesTable } from '@/features/commercial/line-editor';
import { PaymentDialog } from '@/features/commercial/payment-dialog';
import { StatusPill } from '@/features/commercial/status';
import type { Invoice } from '@/features/commercial/types';

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<'issue' | 'cancel' | 'dte' | 'pay' | null>(null);
  const { data: inv } = useQuery({
    queryKey: ['invoices', id],
    queryFn: () => api<Invoice>(`/finance/invoices/${id}`),
  });
  const refresh = () => qc.invalidateQueries();
  async function post(path: string, body: object, ok: string) {
    try {
      await api(`/finance/invoices/${id}/${path}`, {
        method: 'POST',
        body: { ...body, version: inv!.version },
      });
      toast.success(ok);
      await refresh();
      setDialog(null);
    } catch (e) {
      toastError(e);
      throw e;
    }
  }
  if (!inv) return <Skeleton className="h-64" />;
  const s = inv.status;
  const balance = Number(inv.total) - Number(inv.paid);
  return (
    <RequirePermission code="finanzas:ver">
      <BackLink href="/finanzas">Finanzas</BackLink>
      <PageHeader
        title={`Documento de cobro ${inv.folio}`}
        description={`${inv.client.legalName}${inv.client.rut ? ` · RUT ${formatRut(inv.client.rut)}` : ''}`}
        actions={
          <>
            {s === 'BORRADOR' && can('finanzas:aprobar', 'global') && (
              <Button onClick={() => setDialog('issue')}>
                <FileCheck2 /> Emitir
              </Button>
            )}
            {['EMITIDA', 'PAGADA_PARCIAL'].includes(s) && can('finanzas:crear', 'global') && (
              <Button onClick={() => setDialog('pay')}>
                <Wallet /> Registrar pago
              </Button>
            )}
            {['EMITIDA', 'PAGADA_PARCIAL', 'PAGADA'].includes(s) &&
              can('finanzas:editar', 'global') && (
                <Button variant="outline" onClick={() => setDialog('dte')}>
                  <Hash /> {inv.dteNumber ? 'Corregir folio DTE' : 'Registrar folio DTE'}
                </Button>
              )}
            {['BORRADOR', 'EMITIDA'].includes(s) &&
              Number(inv.paid) === 0 &&
              can('finanzas:anular', 'global') && (
                <Button variant="ghost" onClick={() => setDialog('cancel')}>
                  <Ban /> Anular
                </Button>
              )}
          </>
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={s} />],
                [
                  'Cliente',
                  <Link
                    key="c"
                    className="text-secondary hover:underline"
                    href={`/clientes/${inv.client.id}`}
                  >
                    {inv.client.legalName}
                  </Link>,
                ],
                [
                  'Orden de trabajo',
                  inv.workOrder ? (
                    <Link
                      key="w"
                      className="text-secondary hover:underline"
                      href={`/ordenes-trabajo/${inv.workOrder.id}`}
                    >
                      {inv.workOrder.folio}
                    </Link>
                  ) : null,
                ],
                ['Emisión', formatDay(inv.issueDate)],
                ['Vencimiento', formatDay(inv.dueDate)],
                [
                  'DTE (emitido externamente)',
                  inv.dteNumber
                    ? `${inv.dteType === 34 ? 'Factura exenta' : 'Factura'} electrónica N° ${inv.dteNumber}`
                    : 'No registrado',
                ],
                ['Pagado', formatCLP(inv.paid)],
                ['Saldo', <strong key="b">{formatCLP(balance)}</strong>],
                ['Motivo de anulación', inv.cancelReason],
                ['Notas', inv.notes],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Detalle</CardTitle>
          </CardHeader>
          <CardContent>
            <LinesTable
              showDiscount={false}
              items={inv.items ?? []}
              totals={[
                { label: 'Neto', value: inv.net },
                { label: Number(inv.taxRate) === 0 ? 'IVA (exento)' : 'IVA 19 %', value: inv.tax },
                { label: 'Total', value: inv.total, strong: true },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Pagos aplicados</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={inv.allocations ?? []}
              empty="Sin pagos aplicados."
              cols={[
                ['Fecha', (a) => formatDay(a.payment.paidAt)],
                ['Medio', (a) => a.payment.method],
                ['Referencia', (a) => a.payment.reference ?? '—'],
                ['Monto aplicado', (a) => formatCLP(a.amount), 'text-right'],
              ]}
            />
          </CardContent>
        </Card>
        <p className="text-xs text-muted">
          Creado el {formatDateTime(inv.createdAt)}. Documento interno: no reemplaza la factura
          electrónica del SII.
        </p>
      </div>

      {dialog === 'issue' && (
        <IssueDialog
          onClose={() => setDialog(null)}
          initialDue={inv.dueDate?.slice(0, 10)}
          onConfirm={(b) => post('issue', b, 'Documento emitido')}
        />
      )}
      {dialog === 'dte' && (
        <DteDialog
          onClose={() => setDialog(null)}
          initial={inv}
          onConfirm={(b) => post('dte', b, 'Folio DTE registrado')}
        />
      )}
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Anular documento de cobro"
        description="El documento quedará anulado y fuera de cuentas por cobrar."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          await post('cancel', { reason }, 'Documento anulado');
        }}
      />
      <PaymentDialog
        open={dialog === 'pay'}
        onOpenChange={(o) => !o && setDialog(null)}
        clientId={inv.client.id}
        onDone={async () => {
          toast.success('Pago registrado');
          await refresh();
        }}
      />
    </RequirePermission>
  );
}

function IssueDialog({
  onClose,
  onConfirm,
  initialDue,
}: {
  onClose: () => void;
  onConfirm: (b: object) => Promise<void>;
  initialDue?: string;
}) {
  const [issueDate, setIssue] = React.useState(todayIso());
  const [dueDate, setDue] = React.useState(initialDue ?? todayIso(30));
  const [busy, setBusy] = React.useState(false);
  const invalid = dueDate < issueDate;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Emitir documento de cobro"
        description="Una vez emitido no se puede editar; queda en cuentas por cobrar."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fecha de emisión" htmlFor="is-date">
            <Input
              id="is-date"
              type="date"
              value={issueDate}
              onChange={(e) => setIssue(e.target.value)}
            />
          </Field>
          <Field
            label="Vencimiento"
            htmlFor="is-due"
            error={invalid ? 'No puede ser anterior a la emisión' : undefined}
          >
            <Input
              id="is-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDue(e.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={invalid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm({ issueDate, dueDate }).catch(() => undefined);
              setBusy(false);
            }}
          >
            Emitir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DteDialog({
  onClose,
  onConfirm,
  initial,
}: {
  onClose: () => void;
  onConfirm: (b: object) => Promise<void>;
  initial: Invoice;
}) {
  const [dteType, setType] = React.useState(
    String(initial.dteType ?? (Number(initial.taxRate) === 0 ? 34 : 33)),
  );
  const [dteNumber, setNumber] = React.useState(initial.dteNumber ?? '');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Registrar folio DTE"
        description="Registre el folio de la factura electrónica emitida en el SII o en su proveedor autorizado. ATYLAB DIGITAL no emite DTE."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de documento" htmlFor="dte-type">
            <NativeSelect id="dte-type" value={dteType} onChange={(e) => setType(e.target.value)}>
              <option value="33">33 · Factura electrónica</option>
              <option value="34">34 · Factura no afecta o exenta electrónica</option>
            </NativeSelect>
          </Field>
          <Field label="Folio" htmlFor="dte-num">
            <Input
              id="dte-num"
              inputMode="numeric"
              value={dteNumber}
              onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!dteNumber}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm({ dteType: Number(dteType), dteNumber }).catch(() => undefined);
              setBusy(false);
            }}
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
