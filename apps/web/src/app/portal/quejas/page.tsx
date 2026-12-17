'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDay } from '@atylab/validation';
import { api, type Paginated } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import type { PortalComplaint, PortalReport } from '@/features/portal/types';

export default function PortalComplaints() {
  const [creating, setCreating] = React.useState(false);
  const list = useQuery({
    queryKey: ['portal', 'complaints'],
    queryFn: () => api<PortalComplaint[]>('/portal/complaints'),
  });
  return (
    <>
      <PageHeader
        title="Quejas"
        description="Si algo no salió como esperaba, cuéntenos. Cada queja se investiga y se le responde."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nueva queja
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-5">
          {list.isLoading ? (
            <Skeleton className="h-24" />
          ) : (
            <MiniTable
              rows={list.data ?? []}
              empty="No ha ingresado quejas."
              cols={[
                ['Folio', (c) => <span className="font-mono text-xs">{c.code}</span>],
                ['Fecha', (c) => formatDay(c.receivedAt)],
                [
                  'Descripción',
                  (c) => <span className="whitespace-pre-wrap">{c.description}</span>,
                ],
                ['Informe', (c) => (c.report ? `${c.report.code} rev. ${c.report.revision}` : '—')],
                ['Acuse', (c) => formatDay(c.acknowledgedAt) || '—'],
                ['Estado', (c) => <StatusPill status={c.status} />],
                [
                  'Respuesta',
                  (c) => <span className="whitespace-pre-wrap text-xs">{c.response ?? '—'}</span>,
                ],
              ]}
            />
          )}
        </CardContent>
      </Card>
      {creating && <NewComplaint onClose={() => setCreating(false)} />}
    </>
  );
}

function NewComplaint({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const reports = useQuery({
    queryKey: ['portal', 'reports-picker'],
    queryFn: () => api<Paginated<PortalReport>>('/portal/reports', { query: { pageSize: 100 } }),
    select: (r) => r.data,
  }).data;
  const [description, setDescription] = React.useState('');
  const [reportId, setReport] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  async function submit() {
    setBusy(true);
    try {
      const q = await api<{ code: string }>('/portal/complaints', {
        method: 'POST',
        body: { description, reportId: reportId || null },
      });
      toast.success(`Queja ${q.code} recibida`);
      await qc.invalidateQueries({ queryKey: ['portal', 'complaints'] });
      onClose();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Nueva queja"
        description="El área de calidad le acusará recibo y le informará el resultado."
      >
        <div className="grid gap-4">
          <Field label="Informe relacionado" htmlFor="c-rep">
            <NativeSelect id="c-rep" value={reportId} onChange={(e) => setReport(e.target.value)}>
              <option value="">Ninguno</option>
              {reports?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} rev. {r.revision} · {r.title}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Descripción" htmlFor="c-desc" hint="Mínimo 10 caracteres">
            <Textarea
              id="c-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} disabled={description.trim().length < 10} onClick={submit}>
            Enviar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
