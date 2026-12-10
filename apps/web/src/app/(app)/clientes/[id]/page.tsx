'use client';
import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus, Power, PowerOff, Star } from 'lucide-react';
import { formatCLP, formatDateTime, formatDay, formatRut } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EntityForm, emptyToNull, type FieldSpec } from '@/features/common/entity-form';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { ClientForm } from '@/features/commercial/client-form';
import { StatusPill } from '@/features/commercial/status';
import type { ClientRow, ContactRow } from '@/features/commercial/types';

const contactSchema = z.object({
  fullName: z.string().trim().min(2, 'Indique el nombre').max(160),
  position: z.string().trim().max(120),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[+\d\s()-]{6,30}$/.test(v), 'Teléfono inválido'),
  isPrimary: z.enum(['si', 'no']),
});
const CONTACT_FIELDS: FieldSpec<z.input<typeof contactSchema>>[] = [
  { name: 'fullName', label: 'Nombre completo', full: true },
  { name: 'position', label: 'Cargo' },
  {
    name: 'isPrimary',
    label: 'Contacto principal',
    type: 'select',
    options: [
      { value: 'no', label: 'No' },
      { value: 'si', label: 'Sí' },
    ],
  },
  { name: 'email', label: 'Correo', type: 'email' },
  { name: 'phone', label: 'Teléfono' },
];

interface History {
  quotations: {
    id: string;
    folio: string;
    status: string;
    createdAt: string;
    versions: { total: string; number: number }[];
  }[];
  workOrders: { id: string; folio: string; status: string; createdAt: string; net: string }[];
  invoices: {
    id: string;
    folio: string;
    status: string;
    total: string;
    paid: string;
    issueDate: string | null;
    dueDate: string | null;
  }[];
  events: {
    id: string;
    occurredAt: string;
    action: string;
    reason: string | null;
    user: { fullName: string } | null;
  }[];
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [contact, setContact] = React.useState<ContactRow | 'new' | null>(null);
  const { data: c, isLoading } = useQuery({
    queryKey: ['clients', id],
    queryFn: () => api<ClientRow>(`/clients/${id}`),
  });
  const history = useQuery({
    queryKey: ['clients', id, 'history'],
    queryFn: () => api<History>(`/clients/${id}/history`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['clients'] });
  const canEdit = can('clientes:editar');

  async function save(v: Record<string, unknown>) {
    try {
      await api(`/clients/${id}`, { method: 'PATCH', body: { ...v, version: c!.version } });
      toast.success('Cliente actualizado');
      setEditing(false);
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  async function toggle() {
    try {
      await api(`/clients/${id}`, {
        method: 'PATCH',
        body: { status: c!.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO', version: c!.version },
      });
      toast.success(c!.status === 'ACTIVO' ? 'Cliente desactivado' : 'Cliente reactivado');
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  async function saveContact(v: z.output<typeof contactSchema>) {
    const body = {
      ...emptyToNull({
        fullName: v.fullName,
        position: v.position,
        email: v.email,
        phone: v.phone,
      }),
      isPrimary: v.isPrimary === 'si',
    };
    try {
      if (contact === 'new') await api(`/clients/${id}/contacts`, { method: 'POST', body });
      else await api(`/clients/${id}/contacts/${contact!.id}`, { method: 'PATCH', body });
      toast.success('Contacto guardado');
      setContact(null);
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  async function toggleContact(ct: ContactRow) {
    try {
      await api(`/clients/${id}/contacts/${ct.id}`, {
        method: 'PATCH',
        body: { fullName: ct.fullName, active: !ct.active },
      });
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }

  if (isLoading || !c) return <Skeleton className="h-64" />;
  const h = history.data;
  return (
    <RequirePermission code="clientes:ver">
      <BackLink href="/clientes">Clientes</BackLink>
      <PageHeader
        title={c.legalName}
        description={`RUT ${formatRut(c.rut)}${c.tradeName ? ` · ${c.tradeName}` : ''}`}
        actions={
          canEdit && (
            <>
              <Button variant="outline" onClick={toggle}>
                {c.status === 'ACTIVO' ? <PowerOff /> : <Power />}{' '}
                {c.status === 'ACTIVO' ? 'Desactivar' : 'Reactivar'}
              </Button>
              <Button onClick={() => setEditing(true)}>
                <Pencil /> Editar
              </Button>
            </>
          )
        }
      />
      <Tabs defaultValue="datos">
        <TabsList className="mb-4">
          <TabsTrigger value="datos">Datos</TabsTrigger>
          <TabsTrigger value="contactos">Contactos ({c.contacts?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="historial">Historial comercial</TabsTrigger>
        </TabsList>
        <TabsContent value="datos">
          <Card>
            <CardContent className="pt-5">
              <Facts
                items={[
                  ['Estado', <StatusPill key="s" status={c.status} />],
                  ['Giro', c.businessActivity],
                  ['Dirección', [c.address, c.commune, c.city].filter(Boolean).join(', ')],
                  ['Región', c.region],
                  ['Teléfono', c.phone],
                  ['Correo', c.email],
                  ['Sitio web', c.website],
                  ['Observaciones', c.notes],
                ]}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="contactos">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Contactos</CardTitle>
              {canEdit && (
                <Button size="sm" onClick={() => setContact('new')}>
                  <Plus /> Agregar contacto
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={c.contacts ?? []}
                empty="Sin contactos registrados."
                cols={[
                  [
                    'Nombre',
                    (r) => (
                      <span className="inline-flex items-center gap-1">
                        {r.fullName}{' '}
                        {r.isPrimary && (
                          <Star
                            className="size-3.5 fill-amber-400 text-amber-400"
                            aria-label="Principal"
                          />
                        )}
                      </span>
                    ),
                  ],
                  ['Cargo', (r) => r.position ?? '—'],
                  ['Correo', (r) => r.email ?? '—'],
                  ['Teléfono', (r) => r.phone ?? '—'],
                  [
                    'Estado',
                    (r) => (
                      <Badge tone={r.active ? 'success' : 'neutral'}>
                        {r.active ? 'Activo' : 'Inactivo'}
                      </Badge>
                    ),
                  ],
                  [
                    '',
                    (r) =>
                      canEdit && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setContact(r)}>
                            Editar
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => toggleContact(r)}>
                            {r.active ? 'Desactivar' : 'Activar'}
                          </Button>
                        </div>
                      ),
                    'text-right',
                  ],
                ]}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="historial" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Cotizaciones</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={h?.quotations ?? []}
                empty="Sin cotizaciones."
                rowHref={(r) => `/comercial/cotizaciones/${r.id}`}
                cols={[
                  ['Folio', (r) => r.folio],
                  ['Fecha', (r) => formatDateTime(r.createdAt)],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                  [
                    'Total',
                    (r) => (r.versions[0] ? formatCLP(r.versions[0].total) : '—'),
                    'text-right',
                  ],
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
                rows={h?.workOrders ?? []}
                empty="Sin órdenes de trabajo."
                rowHref={(r) => `/ordenes-trabajo/${r.id}`}
                cols={[
                  ['Folio', (r) => r.folio],
                  ['Fecha', (r) => formatDateTime(r.createdAt)],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                  ['Neto', (r) => formatCLP(r.net), 'text-right'],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Documentos de cobro</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={h?.invoices ?? []}
                empty="Sin documentos de cobro."
                rowHref={
                  can('finanzas:ver', 'global') ? (r) => `/finanzas/documentos/${r.id}` : undefined
                }
                cols={[
                  ['Folio', (r) => r.folio],
                  ['Vence', (r) => formatDay(r.dueDate) || '—'],
                  ['Estado', (r) => <StatusPill status={r.status} />],
                  ['Saldo', (r) => formatCLP(Number(r.total) - Number(r.paid)), 'text-right'],
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Cambios en la ficha</CardTitle>
            </CardHeader>
            <CardContent>
              <MiniTable
                rows={h?.events ?? []}
                empty="Sin registros."
                cols={[
                  ['Fecha', (r) => formatDateTime(r.occurredAt)],
                  ['Acción', (r) => r.action],
                  ['Usuario', (r) => r.user?.fullName ?? 'Sistema'],
                ]}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent wide title="Editar cliente">
          <ClientForm initial={c} onSubmit={save} onCancel={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={!!contact} onOpenChange={(o) => !o && setContact(null)}>
        <DialogContent title={contact === 'new' ? 'Nuevo contacto' : 'Editar contacto'}>
          {contact && (
            <EntityForm
              schema={contactSchema}
              fields={CONTACT_FIELDS}
              defaultValues={
                contact === 'new'
                  ? { fullName: '', position: '', email: '', phone: '', isPrimary: 'no' }
                  : {
                      fullName: contact.fullName,
                      position: contact.position ?? '',
                      email: contact.email ?? '',
                      phone: contact.phone ?? '',
                      isPrimary: contact.isPrimary ? 'si' : 'no',
                    }
              }
              onSubmit={saveContact}
              onCancel={() => setContact(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </RequirePermission>
  );
}
