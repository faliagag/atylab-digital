'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatCLP, formatDateTime, formatDay, formatDecimal } from '@atylab/validation';
import { api } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { PageHeader } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Facts, MiniTable } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import type { PortalQuotation, PortalQuotationDetail } from '@/features/portal/types';

export default function PortalQuotations() {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const list = useList<PortalQuotation>('portal-quotations', '/portal/quotations');
  const columns: ColumnDef<PortalQuotation, unknown>[] = [
    {
      id: 'folio',
      header: 'Cotización',
      enableSorting: false,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.folio}</span>,
    },
    {
      id: 'obra',
      header: 'Obra',
      enableSorting: false,
      cell: ({ row }) => row.original.project?.name ?? '—',
    },
    {
      id: 'total',
      header: 'Total',
      enableSorting: false,
      cell: ({ row }) => (row.original.total ? formatCLP(row.original.total) : '—'),
    },
    {
      id: 'valid',
      header: 'Válida hasta',
      enableSorting: false,
      cell: ({ row }) => formatDay(row.original.validUntil),
    },
    {
      id: 'estado',
      header: 'Estado',
      enableSorting: false,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <>
      <PageHeader
        title="Cotizaciones"
        description="Revise las cotizaciones enviadas por ATYLAB y acéptelas o recházelas."
      />
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(q) => setOpenId(q.id)}
        emptyTitle="Sin cotizaciones"
        emptyDescription="Aquí aparecerán las cotizaciones que le envíe el laboratorio."
      />
      {openId && <QuotationDialog id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}

function QuotationDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const { data: q } = useQuery({
    queryKey: ['portal-quotations', id],
    queryFn: () => api<PortalQuotationDetail>(`/portal/quotations/${id}`),
  });
  const refresh = () =>
    qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('portal') });
  async function approve() {
    if (!q) return;
    setBusy(true);
    try {
      await api(`/portal/quotations/${id}/approve`, {
        method: 'POST',
        body: { version: q.version, note: note || undefined },
      });
      toast.success(`Cotización ${q.folio} aceptada`);
      await refresh();
      onClose();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title={q ? `Cotización ${q.folio}` : 'Cotización'}
        description={q?.project?.name}
      >
        {!q ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="grid gap-4">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={q.status} />],
                ['Versión', q.current.number],
                [
                  'Válida hasta',
                  <span key="v">
                    {formatDay(q.validUntil)} {q.expired && <Badge tone="danger">Vencida</Badge>}
                  </span>,
                ],
                ['Contacto', q.contact?.fullName],
                [
                  'Decisión',
                  q.decidedAt &&
                    `${formatDateTime(q.decidedAt)}${q.decisionNote ? ` · ${q.decisionNote}` : ''}`,
                ],
              ]}
            />
            <MiniTable
              rows={q.current.items}
              empty="Sin ítems."
              cols={[
                ['Servicio', (i) => i.description],
                ['Cantidad', (i) => `${formatDecimal(i.quantity)} ${i.unit}`, 'text-right'],
                ['Precio unitario', (i) => formatCLP(i.unitPrice), 'text-right'],
                ['Desc. %', (i) => formatDecimal(i.discountPct), 'text-right'],
                ['Total', (i) => formatCLP(i.lineTotal), 'text-right'],
              ]}
            />
            <dl className="ml-auto grid w-64 grid-cols-2 gap-1 text-sm">
              <dt className="text-muted">Neto</dt>
              <dd className="text-right">{formatCLP(q.current.net)}</dd>
              <dt className="text-muted">IVA ({formatDecimal(q.current.taxRate)} %)</dt>
              <dd className="text-right">{formatCLP(q.current.tax)}</dd>
              <dt className="font-semibold">Total</dt>
              <dd className="text-right font-semibold">{formatCLP(q.current.total)}</dd>
            </dl>
            {q.current.conditions && (
              <p className="whitespace-pre-wrap text-sm">
                <span className="text-xs text-muted">Condiciones: </span>
                {q.current.conditions}
              </p>
            )}
            {q.status === 'ENVIADA' && !q.expired && (
              <Field label="Comentario (opcional)" htmlFor="q-note">
                <Textarea id="q-note" value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            )}
            {q.expired && (
              <p className="text-sm text-danger">
                La cotización venció. Solicite una nueva versión al laboratorio.
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {q?.status === 'ENVIADA' && !q.expired && (
            <>
              <Button variant="outline" onClick={() => setRejecting(true)}>
                <XCircle /> Rechazar
              </Button>
              <Button loading={busy} onClick={approve}>
                <CheckCircle2 /> Aceptar cotización
              </Button>
            </>
          )}
        </DialogFooter>
        <ReasonDialog
          open={rejecting}
          onOpenChange={setRejecting}
          title="Rechazar cotización"
          description="Indique el motivo; el laboratorio podrá enviarle una nueva versión."
          confirmLabel="Rechazar"
          danger
          onConfirm={async (reason) => {
            try {
              await api(`/portal/quotations/${id}/reject`, {
                method: 'POST',
                body: { version: q!.version, reason },
              });
              toast.success('Cotización rechazada');
              await refresh();
              setRejecting(false);
              onClose();
            } catch (e) {
              toastError(e);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
