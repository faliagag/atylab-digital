'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay, formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { ProjectForm } from '@/features/commercial/project-form';
import { StatusPill } from '@/features/commercial/status';
import type { Project } from '@/features/commercial/types';

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const { data: p } = useQuery({
    queryKey: ['projects', id],
    queryFn: () => api<Project>(`/projects/${id}`),
  });
  async function save(v: Record<string, unknown>) {
    try {
      await api(`/projects/${id}`, { method: 'PATCH', body: { ...v, version: p!.version } });
      toast.success('Obra actualizada');
      setEditing(false);
      await qc.invalidateQueries({ queryKey: ['projects'] });
    } catch (e) {
      toastError(e);
    }
  }
  if (!p) return <Skeleton className="h-64" />;
  return (
    <RequirePermission code="obras:ver">
      <BackLink href="/obras">Obras y proyectos</BackLink>
      <PageHeader
        title={p.name}
        description={p.code}
        actions={
          can('obras:editar') && (
            <Button onClick={() => setEditing(true)}>
              <Pencil /> Editar
            </Button>
          )
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="pt-5">
            <Facts
              items={[
                [
                  'Cliente',
                  <Link
                    key="c"
                    className="text-secondary hover:underline"
                    href={`/clientes/${p.client.id}`}
                  >
                    {p.client.legalName}
                    {p.client.rut ? ` (${formatRut(p.client.rut)})` : ''}
                  </Link>,
                ],
                ['Estado', <StatusPill key="s" status={p.status} />],
                ['Mandante', p.principal],
                ['Constructora', p.contractor],
                ['Dirección', [p.address, p.commune, p.region].filter(Boolean).join(', ')],
                ['Responsable', p.responsible?.fullName],
                ['Inicio', formatDay(p.startDate)],
                ['Término estimado', formatDay(p.endDate)],
                ['Observaciones', p.notes],
              ]}
            />
          </CardContent>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Cotizaciones</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={p.quotations ?? []}
                empty="Sin cotizaciones."
                rowHref={(r) => `/comercial/cotizaciones/${r.id}`}
                cols={[
                  ['Folio', (r) => r.folio],
                  ['Fecha', (r) => formatDateTime(r.createdAt)],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Órdenes de trabajo</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={p.workOrders ?? []}
                empty="Sin órdenes de trabajo."
                rowHref={(r) => `/ordenes-trabajo/${r.id}`}
                cols={[
                  ['Folio', (r) => r.folio],
                  ['Fecha', (r) => formatDateTime(r.createdAt)],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                ]}
              />
            </CardContent>
          </Card>
        </div>
      </div>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent wide title="Editar obra">
          <ProjectForm initial={p} onSubmit={save} onCancel={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
