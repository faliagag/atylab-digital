'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { formatCLP, formatDay, formatRut, todayIso } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MiniTable } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { PaymentDialog } from '@/features/commercial/payment-dialog';
import { useActiveClients } from '@/features/commercial/pickers';
import { StatusPill, STATUS_LABEL } from '@/features/commercial/status';
import type { Invoice } from '@/features/commercial/types';

interface PaymentRow {
  id: string;
  paidAt: string;
  amount: string;
  method: string;
  reference: string | null;
  client: { id: string; legalName: string };
  allocations: { amount: string; invoice: { id: string; folio: string } }[];
}
type Bucket = 'vigente' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90_mas';
interface Receivables {
  asOf: string;
  totals: Record<Bucket | 'total', string>;
  clients: {
    clientId: string;
    legalName: string;
    rut: string;
    documents: number;
    balance: string;
    buckets: Record<Bucket, string>;
  }[];
}
const BUCKETS: [Bucket, string][] = [
  ['vigente', 'Por vencer'],
  ['d1_30', '1–30 días'],
  ['d31_60', '31–60 días'],
  ['d61_90', '61–90 días'],
  ['d90_mas', 'Más de 90 días'],
];

export default function FinancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [creating, setCreating] = React.useState(false);
  const [paying, setPaying] = React.useState(false);
  return (
    <RequirePermission code="finanzas:ver">
      <PageHeader
        title="Finanzas"
        description="Documentos de cobro internos, pagos recibidos y cuentas por cobrar."
        actions={
          <>
            {can('finanzas:crear', 'global') && (
              <Button variant="outline" onClick={() => setPaying(true)}>
                <Wallet /> Registrar pago
              </Button>
            )}
            {can('finanzas:crear', 'global') && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> Nuevo documento de cobro
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 rounded-md border border-border bg-blue-50/60 p-3 text-sm text-secondary">
        Los documentos de cobro de ATYLAB DIGITAL son internos y{' '}
        <strong>no son documentos tributarios electrónicos</strong>. La factura electrónica se emite
        en el SII o en un proveedor autorizado y su folio se registra aquí para la trazabilidad.
      </div>
      <Tabs defaultValue="documentos">
        <TabsList className="mb-4">
          <TabsTrigger value="documentos">Documentos de cobro</TabsTrigger>
          <TabsTrigger value="pagos">Pagos</TabsTrigger>
          <TabsTrigger value="cxc">Cuentas por cobrar</TabsTrigger>
        </TabsList>
        <TabsContent value="documentos">
          <Invoices />
        </TabsContent>
        <TabsContent value="pagos">
          <Payments />
        </TabsContent>
        <TabsContent value="cxc">
          <Aging />
        </TabsContent>
      </Tabs>
      <NewInvoiceDialog open={creating} onOpenChange={setCreating} />
      <PaymentDialog
        open={paying}
        onOpenChange={setPaying}
        onDone={async () => {
          toast.success('Pago registrado');
          await qc.invalidateQueries();
        }}
      />
    </RequirePermission>
  );
}

function Invoices() {
  const router = useRouter();
  const [status, setStatus] = React.useState('');
  const list = useList<Invoice>('invoices', '/finance/invoices', {
    sort: [{ id: 'createdAt', desc: true }],
    filters: { status },
  });
  const cols: ColumnDef<Invoice, unknown>[] = [
    {
      accessorKey: 'folio',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.folio}</span>,
    },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => <span className="font-medium">{row.original.client.legalName}</span>,
    },
    {
      id: 'ot',
      header: 'OT',
      enableSorting: false,
      cell: ({ row }) => row.original.workOrder?.folio ?? '—',
    },
    {
      accessorKey: 'issueDate',
      header: 'Emisión',
      cell: ({ row }) => formatDay(row.original.issueDate) || '—',
    },
    {
      accessorKey: 'dueDate',
      header: 'Vencimiento',
      cell: ({ row }) => formatDay(row.original.dueDate) || '—',
    },
    {
      id: 'dte',
      header: 'DTE',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.dteNumber ? `${row.original.dteType} N° ${row.original.dteNumber}` : '—',
    },
    { accessorKey: 'total', header: 'Total', cell: ({ row }) => formatCLP(row.original.total) },
    {
      id: 'saldo',
      header: 'Saldo',
      enableSorting: false,
      cell: ({ row }) => formatCLP(Number(row.original.total) - Number(row.original.paid)),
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
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por folio, folio DTE o cliente"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar documentos"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {['BORRADOR', 'EMITIDA', 'PAGADA_PARCIAL', 'PAGADA', 'ANULADA'].map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL(s)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataTable
        columns={cols}
        {...list.table}
        onRowClick={(i) => router.push(`/finanzas/documentos/${i.id}`)}
        emptyTitle="Sin documentos de cobro"
        emptyDescription="Cree uno desde una OT aprobada o con «Nuevo documento de cobro»."
      />
    </>
  );
}

function Payments() {
  const list = useList<PaymentRow>('payments', '/finance/payments', {
    sort: [{ id: 'paidAt', desc: true }],
  });
  const METHOD: Record<string, string> = {
    TRANSFERENCIA: 'Transferencia',
    CHEQUE: 'Cheque',
    EFECTIVO: 'Efectivo',
    TARJETA: 'Tarjeta',
    OTRO: 'Otro',
  };
  const cols: ColumnDef<PaymentRow, unknown>[] = [
    { accessorKey: 'paidAt', header: 'Fecha', cell: ({ row }) => formatDay(row.original.paidAt) },
    {
      id: 'cliente',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => row.original.client.legalName,
    },
    {
      id: 'medio',
      header: 'Medio',
      enableSorting: false,
      cell: ({ row }) => METHOD[row.original.method] ?? row.original.method,
    },
    {
      id: 'ref',
      header: 'Referencia',
      enableSorting: false,
      cell: ({ row }) => row.original.reference ?? '—',
    },
    { accessorKey: 'amount', header: 'Monto', cell: ({ row }) => formatCLP(row.original.amount) },
    {
      id: 'aplicado',
      header: 'Aplicado a',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.allocations
          .map((a) => `${a.invoice.folio} (${formatCLP(a.amount)})`)
          .join(', ') || 'Saldo a favor',
    },
  ];
  return (
    <>
      <Input
        className="mb-4 max-w-md"
        placeholder="Buscar por referencia"
        value={list.q}
        onChange={(e) => list.setQ(e.target.value)}
        aria-label="Buscar pagos"
      />
      <DataTable columns={cols} {...list.table} emptyTitle="Sin pagos registrados" />
    </>
  );
}

function Aging() {
  const { data } = useQuery({
    queryKey: ['receivables'],
    queryFn: () => api<Receivables>('/finance/receivables'),
  });
  if (!data) return null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[...BUCKETS, ['total', 'Total por cobrar'] as const].map(([k, label]) => (
          <Card key={k}>
            <CardContent className="pt-4">
              <p className="text-xs text-muted">{label}</p>
              <p
                className={`mt-1 text-lg font-semibold tabular-nums ${k === 'd90_mas' && Number(data.totals[k]) > 0 ? 'text-danger' : 'text-primary'}`}
              >
                {formatCLP(data.totals[k as Bucket | 'total'])}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="pt-4">
          <p className="mb-2 text-xs text-muted">
            Antigüedad calculada al {formatDay(data.asOf)} según la fecha de vencimiento.
          </p>
          <MiniTable
            rows={data.clients}
            empty="No hay saldos pendientes."
            cols={[
              [
                'Cliente',
                (r) => (
                  <span>
                    {r.legalName} <span className="text-xs text-muted">{formatRut(r.rut)}</span>
                  </span>
                ),
              ],
              ['Docs.', (r) => r.documents, 'text-right'],
              ...BUCKETS.map(
                ([k, l]) =>
                  [
                    l,
                    (r: Receivables['clients'][number]) => formatCLP(r.buckets[k]),
                    'text-right tabular-nums',
                  ] as [string, (r: Receivables['clients'][number]) => React.ReactNode, string],
              ),
              ['Saldo', (r) => <strong>{formatCLP(r.balance)}</strong>, 'text-right tabular-nums'],
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}

interface ManualLine {
  key: number;
  description: string;
  quantity: string;
  unitPrice: string;
}
let lk = 0;
const blank = (): ManualLine => ({ key: ++lk, description: '', quantity: '1', unitPrice: '' });

function NewInvoiceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const clients = useActiveClients().data ?? [];
  const [clientId, setClientId] = React.useState('');
  const [dueDate, setDueDate] = React.useState(todayIso(30));
  const [taxExempt, setTaxExempt] = React.useState(false);
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<ManualLine[]>([blank()]);
  const [busy, setBusy] = React.useState(false);
  const set = (key: number, p: Partial<ManualLine>) =>
    setLines(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const valid =
    !!clientId &&
    lines.every(
      (l) =>
        l.description.trim().length >= 2 &&
        /^\d{1,9}(\.\d{1,3})?$/.test(l.quantity) &&
        Number(l.quantity) > 0 &&
        l.unitPrice !== '',
    );
  const net = lines.reduce(
    (s, l) => s + Math.round(Number(l.quantity || 0) * Number(l.unitPrice || 0)),
    0,
  );
  const tax = taxExempt ? 0 : Math.round(net * 0.19);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title="Nuevo documento de cobro"
        description="Para cobrar una orden de trabajo use el botón «Documento de cobro» en la OT: se copian sus ítems."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label="Cliente" htmlFor="ni-client">
              <NativeSelect
                id="ni-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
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
          <Field label="Vencimiento" htmlFor="ni-due">
            <Input
              id="ni-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-4 space-y-2">
          {lines.map((l, i) => (
            <div key={l.key} className="grid grid-cols-[1fr_90px_140px_auto] gap-2">
              <Input
                aria-label={`Descripción ${i + 1}`}
                placeholder="Descripción"
                value={l.description}
                onChange={(e) => set(l.key, { description: e.target.value })}
              />
              <Input
                aria-label={`Cantidad ${i + 1}`}
                inputMode="decimal"
                value={l.quantity}
                onChange={(e) => set(l.key, { quantity: e.target.value })}
              />
              <Input
                aria-label={`Precio ${i + 1}`}
                inputMode="numeric"
                placeholder="Precio neto"
                value={l.unitPrice}
                onChange={(e) => set(l.key, { unitPrice: e.target.value.replace(/\D/g, '') })}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Quitar línea ${i + 1}`}
                disabled={lines.length === 1}
                onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex items-start justify-between">
            <Button size="sm" variant="outline" onClick={() => setLines([...lines, blank()])}>
              <Plus /> Agregar línea
            </Button>
            <div className="text-right text-sm">
              <div>Neto {formatCLP(net)}</div>
              <div className="text-muted">IVA {formatCLP(tax)}</div>
              <div className="font-semibold">Total {formatCLP(net + tax)}</div>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={taxExempt}
              onCheckedChange={(v) => setTaxExempt(v === true)}
              aria-label="Exento de IVA"
            />{' '}
            Exento de IVA
          </label>
          <Field label="Notas" htmlFor="ni-notes">
            <Textarea
              id="ni-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </Field>
        </div>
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
                const inv = await api<Invoice>('/finance/invoices', {
                  method: 'POST',
                  body: {
                    clientId,
                    dueDate,
                    taxExempt,
                    notes: notes.trim() || null,
                    items: lines.map((l) => ({
                      description: l.description.trim(),
                      quantity: l.quantity,
                      unitPrice: Number(l.unitPrice),
                    })),
                  },
                });
                toast.success(`Documento ${inv.folio} creado en borrador`);
                onOpenChange(false);
                router.push(`/finanzas/documentos/${inv.id}`);
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Crear borrador
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
