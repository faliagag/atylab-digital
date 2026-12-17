'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertOctagon, CheckCircle2, Plus } from 'lucide-react';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Facts } from '@/features/common/detail';
import { useList } from '@/features/common/use-list';
import { StatusPill } from '@/features/commercial/status';
import { useActiveClients } from '@/features/commercial/pickers';
import {
  LongText,
  OUTCOME,
  PersonSelect,
  todayIso,
  useForm,
  useIssuedReports,
  useSend,
} from './common';
import type { Complaint } from './types';

export function ComplaintsTab() {
  const { can } = useAuth();
  const [status, setStatus] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const list = useList<Complaint>('quality-complaints', '/quality/complaints', {
    filters: { status },
  });
  const columns: ColumnDef<Complaint, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Folio',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
    },
    {
      id: 'reclamante',
      header: 'Reclamante',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.complainantName}</div>
          <div className="text-xs text-muted">
            {[row.original.client?.legalName, row.original.channel].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'receivedAt',
      header: 'Recibida',
      cell: ({ row }) => formatDay(row.original.receivedAt),
    },
    {
      id: 'handler',
      header: 'A cargo',
      enableSorting: false,
      cell: ({ row }) => row.original.handler?.fullName ?? '—',
    },
    {
      id: 'outcome',
      header: 'Decisión',
      enableSorting: false,
      cell: ({ row }) => (row.original.outcome ? OUTCOME[row.original.outcome] : '—'),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Input
            className="w-72"
            placeholder="Buscar por folio, reclamante o cliente"
            value={list.q}
            onChange={(e) => list.setQ(e.target.value)}
            aria-label="Buscar quejas"
          />
          <NativeSelect
            className="w-48"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Estado"
          >
            <option value="">Todos los estados</option>
            <option value="RECIBIDA">Recibida</option>
            <option value="EN_TRATAMIENTO">En tratamiento</option>
            <option value="CERRADA">Cerrada</option>
          </NativeSelect>
        </div>
        {can('calidad:crear') && (
          <Button onClick={() => setCreating(true)}>
            <Plus /> Registrar queja
          </Button>
        )}
      </div>
      <DataTable
        columns={columns}
        {...list.table}
        onRowClick={(c) => setOpenId(c.id)}
        emptyTitle="Sin quejas"
        emptyDescription="Registre las quejas de clientes u otras partes (§7.9)."
      />
      {creating && <NewComplaintDialog onClose={() => setCreating(false)} onCreated={setOpenId} />}
      {openId && <ComplaintDialog id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}

function NewComplaintDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const send = useSend();
  const clients = useActiveClients().data ?? [];
  const reports = useIssuedReports() ?? [];
  const { v, set } = useForm({
    clientId: '',
    complainantName: '',
    contact: '',
    channel: 'Correo electrónico',
    receivedAt: todayIso(),
    description: '',
    reportId: '',
  });
  const [handlerId, setHandler] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const valid =
    v.complainantName.trim().length >= 3 &&
    v.description.trim().length >= 10 &&
    v.channel.trim().length >= 2;
  async function submit() {
    setBusy(true);
    const c = (await send(
      '/quality/complaints',
      {
        ...v,
        clientId: v.clientId || null,
        reportId: v.reportId || null,
        handlerId: handlerId || null,
      },
      'Queja registrada',
    )) as { id: string } | null;
    setBusy(false);
    if (c) {
      onClose();
      onCreated(c.id);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title="Registrar queja"
        description="Se acusa recibo al reclamante y se le informa el avance y el resultado (§7.9)."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reclamante" htmlFor="q-name">
            <Input id="q-name" value={v.complainantName} onChange={set('complainantName')} />
          </Field>
          <Field label="Contacto" htmlFor="q-contact" hint="Correo o teléfono">
            <Input id="q-contact" value={v.contact} onChange={set('contact')} />
          </Field>
          <Field label="Cliente" htmlFor="q-client">
            <NativeSelect id="q-client" value={v.clientId} onChange={set('clientId')}>
              <option value="">No es cliente / sin indicar</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Informe relacionado" htmlFor="q-report">
            <NativeSelect id="q-report" value={v.reportId} onChange={set('reportId')}>
              <option value="">Ninguno</option>
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} rev. {r.revision}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Canal" htmlFor="q-channel">
            <Input id="q-channel" value={v.channel} onChange={set('channel')} />
          </Field>
          <Field label="Fecha de recepción" htmlFor="q-date">
            <Input id="q-date" type="date" value={v.receivedAt} onChange={set('receivedAt')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción" htmlFor="q-desc" hint="Mínimo 10 caracteres">
              <Textarea id="q-desc" value={v.description} onChange={set('description')} />
            </Field>
          </div>
          <Field label="A cargo del tratamiento" htmlFor="q-handler">
            <PersonSelect
              id="q-handler"
              value={handlerId}
              onChange={setHandler}
              empty="Sin asignar"
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} disabled={!valid} onClick={submit}>
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ComplaintDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: c } = useQuery({
    queryKey: ['quality-complaints', id],
    queryFn: () => api<Complaint>(`/quality/complaints/${id}`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={c ? `Queja ${c.code}` : 'Queja'} description={c?.complainantName}>
        {c ? <ComplaintBody c={c} onClose={onClose} /> : <Skeleton className="h-48" />}
      </DialogContent>
    </Dialog>
  );
}

function ComplaintBody({ c, onClose }: { c: Complaint; onClose: () => void }) {
  const { can, me } = useAuth();
  const router = useRouter();
  const send = useSend();
  const closed = c.status === 'CERRADA';
  const { v, set } = useForm({
    acknowledgedAt: c.acknowledgedAt?.slice(0, 10) ?? '',
    investigation: c.investigation ?? '',
    outcome: c.outcome ?? '',
    response: c.response ?? '',
  });
  const [handlerId, setHandler] = React.useState(c.handler?.id ?? '');
  const [busy, setBusy] = React.useState(false);
  const missing = !c.acknowledgedAt || !c.outcome || !c.response;
  const isHandler = !!c.handler && c.handler.id === me?.id;
  async function save() {
    setBusy(true);
    await send(
      `/quality/complaints/${c.id}`,
      {
        version: c.version,
        handlerId: handlerId || null,
        acknowledgedAt: v.acknowledgedAt || null,
        investigation: v.investigation,
        outcome: v.outcome || null,
        response: v.response,
      },
      'Tratamiento guardado',
      'PATCH',
    );
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <Facts
        items={[
          ['Estado', <StatusPill key="s" status={c.status} />],
          ['Recibida', `${formatDay(c.receivedAt)} por ${c.channel}`],
          ['Contacto', c.contact],
          ['Cliente', c.client?.legalName],
          [
            'Informe',
            c.report && (
              <Link className="text-secondary hover:underline" href={`/informes/${c.report.id}`}>
                {c.report.code} rev. {c.report.revision}
              </Link>
            ),
          ],
          [
            'No conformidad',
            c.nonconformity && (
              <Link
                className="text-secondary hover:underline"
                href={`/no-conformidades/${c.nonconformity.id}`}
              >
                {c.nonconformity.code}
              </Link>
            ),
          ],
          ['Registró', c.createdBy && `${c.createdBy.fullName} · ${formatDateTime(c.createdAt)}`],
          [
            'Cierre',
            c.closedAt && `${c.closedBy?.fullName ?? '—'} · ${formatDateTime(c.closedAt)}`,
          ],
        ]}
      />
      <LongText label="Descripción" value={c.description} />
      {closed || !can('calidad:editar') ? (
        <>
          <Facts
            items={[
              ['A cargo', c.handler?.fullName],
              ['Acuse de recibo', formatDay(c.acknowledgedAt)],
              ['Decisión', c.outcome && OUTCOME[c.outcome]],
            ]}
          />
          <LongText label="Investigación" value={c.investigation} />
          <LongText label="Respuesta al reclamante" value={c.response} />
        </>
      ) : (
        <div className="grid gap-4 rounded-md border border-border p-4 sm:grid-cols-3">
          <Field label="A cargo" htmlFor="qt-handler">
            <PersonSelect
              id="qt-handler"
              value={handlerId}
              onChange={setHandler}
              empty="Sin asignar"
            />
          </Field>
          <Field label="Acuse de recibo" htmlFor="qt-ack">
            <Input
              id="qt-ack"
              type="date"
              value={v.acknowledgedAt}
              onChange={set('acknowledgedAt')}
            />
          </Field>
          <Field label="Decisión" htmlFor="qt-out">
            <NativeSelect id="qt-out" value={v.outcome} onChange={set('outcome')}>
              <option value="">Pendiente</option>
              <option value="PROCEDENTE">Procedente</option>
              <option value="NO_PROCEDENTE">No procedente</option>
            </NativeSelect>
          </Field>
          <div className="sm:col-span-3">
            <Field
              label="Investigación"
              htmlFor="qt-inv"
              hint="Información recopilada y verificada para validar la queja"
            >
              <Textarea id="qt-inv" value={v.investigation} onChange={set('investigation')} />
            </Field>
          </div>
          <div className="sm:col-span-3">
            <Field label="Respuesta al reclamante" htmlFor="qt-resp">
              <Textarea id="qt-resp" value={v.response} onChange={set('response')} />
            </Field>
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <Button variant="outline" loading={busy} onClick={save}>
              Guardar tratamiento
            </Button>
          </div>
        </div>
      )}
      {!closed && (
        <DialogFooter>
          {!c.nonconformity && can('no_conformidades:crear') && (
            <Button
              variant="outline"
              onClick={async () => {
                const nc = (await send(
                  `/quality/complaints/${c.id}/nonconformity`,
                  { version: c.version },
                  'No conformidad abierta desde la queja',
                )) as { id: string } | null;
                if (nc) router.push(`/no-conformidades/${nc.id}`);
              }}
            >
              <AlertOctagon /> Abrir no conformidad
            </Button>
          )}
          {can('calidad:aprobar') && (
            <Button
              disabled={isHandler || missing}
              title={
                isHandler
                  ? 'La cierra una persona distinta de quien la trató'
                  : missing
                    ? 'Guarde el acuse de recibo, la decisión y la respuesta antes de cerrar'
                    : undefined
              }
              onClick={async () => {
                if (
                  await send(
                    `/quality/complaints/${c.id}/close`,
                    { version: c.version },
                    `Queja ${c.code} cerrada`,
                  )
                )
                  onClose();
              }}
            >
              <CheckCircle2 /> Cerrar queja
            </Button>
          )}
        </DialogFooter>
      )}
    </div>
  );
}
