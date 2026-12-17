'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { RunPicker } from '@/features/reports/run-picker';
import type { ReportRow } from '@/features/reports/types';

export default function ReportsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const [status, setStatus] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const list = useList<ReportRow>('reports', '/reports', {
    sort: [{ id: 'createdAt', desc: true }],
    filters: { status },
  });
  const columns: ColumnDef<ReportRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Informe',
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {row.original.code} rev. {row.original.revision}
        </span>
      ),
    },
    {
      id: 'titulo',
      header: 'Asunto',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.title}</div>
          <div className="text-xs text-muted">
            {row.original.workOrder.folio} · {row.original.workOrder.client.legalName}
          </div>
        </div>
      ),
    },
    {
      id: 'ensayos',
      header: 'Ensayos',
      enableSorting: false,
      cell: ({ row }) => row.original._count.runs,
    },
    {
      accessorKey: 'issuedAt',
      header: 'Emisión',
      cell: ({ row }) =>
        row.original.issuedAt
          ? `${formatDateTime(row.original.issuedAt)} · ${row.original.issuedBy?.fullName ?? ''}`
          : '—',
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <RequirePermission code="informes:ver">
      <PageHeader
        title="Informes de ensayo"
        description="Informes con ensayos aprobados. Los emite una persona distinta de quien los prepara y quedan con su huella digital."
        actions={
          can('informes:crear') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nuevo informe
            </Button>
          )
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input
          placeholder="Buscar por código, asunto, OT o cliente"
          value={list.q}
          onChange={(e) => list.setQ(e.target.value)}
          aria-label="Buscar informes"
        />
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="BORRADOR">Borrador</option>
          <option value="EMITIDO">Emitido</option>
          <option value="REEMPLAZADO">Reemplazado</option>
          <option value="ANULADO">Anulado</option>
        </NativeSelect>
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(r) => router.push(`/informes/${r.id}`)}
        emptyTitle="Sin informes"
        emptyDescription="Cree un informe a partir de los ensayos aprobados de una orden de trabajo."
      />
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </RequirePermission>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const wos = useQuery({
    queryKey: ['reports', 'work-orders'],
    queryFn: () =>
      api<
        {
          id: string;
          folio: string;
          client: { legalName: string };
          project: { name: string } | null;
        }[]
      >('/reports/work-orders'),
  });
  const [workOrderId, setWorkOrderId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [observations, setObservations] = React.useState('');
  const [runs, setRuns] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  async function create() {
    setBusy(true);
    try {
      const r = await api<{ id: string; code: string }>('/reports', {
        method: 'POST',
        body: { workOrderId, title, observations: observations.trim() || null, testRunIds: runs },
      });
      toast.success(`Informe ${r.code} creado en borrador`);
      await qc.invalidateQueries({ queryKey: ['reports'] });
      router.push(`/informes/${r.id}`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title="Nuevo informe de ensayo"
        description="Sólo se pueden incluir ensayos aprobados y vigentes."
      >
        <div className="space-y-4">
          <Field label="Orden de trabajo" htmlFor="rp-wo">
            <NativeSelect
              id="rp-wo"
              value={workOrderId}
              onChange={(e) => {
                setWorkOrderId(e.target.value);
                setRuns([]);
              }}
            >
              <option value="">Seleccione…</option>
              {(wos.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.folio} · {w.client.legalName}
                  {w.project ? ` · ${w.project.name}` : ''}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Asunto del informe" htmlFor="rp-title">
            <Input
              id="rp-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ensayos de compresión de probetas de hormigón"
            />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium">Ensayos incluidos</p>
            <RunPicker workOrderId={workOrderId} value={runs} onChange={setRuns} />
          </div>
          <Field label="Observaciones (opcional)" htmlFor="rp-obs">
            <Textarea
              id="rp-obs"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              maxLength={4000}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={!workOrderId || title.trim().length < 5 || !runs.length}
            onClick={create}
          >
            Crear borrador
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
