'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Ban, CheckCircle2, Pencil, Play, Plus } from 'lucide-react';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { AuditForm } from '@/features/quality/audit-form';
import { FINDING_TYPE, LongText, useForm, useSend } from '@/features/quality/common';
import type { AuditDetail } from '@/features/quality/types';

type DialogKind = 'edit' | 'finding' | 'close' | 'cancel' | null;

export default function AuditDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const send = useSend();
  const [dialog, setDialog] = React.useState<DialogKind>(null);
  const { data: a } = useQuery({
    queryKey: ['quality-audits', id],
    queryFn: () => api<AuditDetail>(`/quality/audits/${id}`),
  });
  if (!a) return <Skeleton className="h-64" />;
  const ncs = a.findings.filter((f) => f.type === 'NO_CONFORMIDAD').length;
  return (
    <RequirePermission code="auditorias:ver">
      <BackLink href="/auditorias">Auditorías internas</BackLink>
      <PageHeader
        title={a.title}
        description={`${a.code} · ${formatDay(a.plannedDate)}`}
        actions={
          <>
            {['PLANIFICADA', 'EN_EJECUCION'].includes(a.status) && can('auditorias:anular') && (
              <Button variant="outline" onClick={() => setDialog('cancel')}>
                <Ban /> Anular
              </Button>
            )}
            {a.status === 'PLANIFICADA' && can('auditorias:editar') && (
              <>
                <Button variant="outline" onClick={() => setDialog('edit')}>
                  <Pencil /> Editar plan
                </Button>
                <Button
                  onClick={() =>
                    send(
                      `/quality/audits/${a.id}/start`,
                      { version: a.version },
                      'Auditoría iniciada',
                    )
                  }
                >
                  <Play /> Iniciar
                </Button>
              </>
            )}
            {a.status === 'EN_EJECUCION' && (
              <>
                {can('auditorias:editar') && (
                  <Button variant="outline" onClick={() => setDialog('finding')}>
                    <Plus /> Hallazgo
                  </Button>
                )}
                {can('auditorias:aprobar') && (
                  <Button onClick={() => setDialog('close')}>
                    <CheckCircle2 /> Cerrar auditoría
                  </Button>
                )}
              </>
            )}
          </>
        }
      />
      <div className="grid gap-4">
        <Card>
          <CardContent className="grid gap-4 pt-5">
            <Facts
              items={[
                ['Estado', <StatusPill key="s" status={a.status} />],
                ['Fecha planificada', formatDay(a.plannedDate)],
                ['Área auditada', a.area],
                ['Auditor líder', a.leadAuditor.fullName],
                ['Responsable del área', a.auditee?.fullName],
                ['Equipo auditor', a.team],
                ['Inicio', a.startedAt && formatDateTime(a.startedAt)],
                [
                  'Cierre',
                  a.closedAt && `${a.closedBy?.fullName ?? '—'} · ${formatDateTime(a.closedAt)}`,
                ],
                ['Motivo de anulación', a.cancelReason],
              ]}
            />
            <LongText label="Alcance" value={a.scope} />
            <LongText label="Criterios" value={a.criteria} />
            {a.conclusions && <LongText label="Conclusiones" value={a.conclusions} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              Hallazgos {ncs > 0 && <Badge tone="danger">{ncs} no conformidades</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={a.findings}
              empty={
                a.status === 'PLANIFICADA'
                  ? 'Los hallazgos se registran una vez iniciada la auditoría.'
                  : 'Sin hallazgos registrados.'
              }
              cols={[
                ['N°', (f) => f.number],
                ['Tipo', (f) => FINDING_TYPE[f.type]],
                ['Cláusula', (f) => (f.clause ? `§${f.clause}` : '—')],
                [
                  'Descripción',
                  (f) => (
                    <div>
                      <div className="whitespace-pre-wrap">{f.description}</div>
                      {f.evidence && (
                        <div className="text-xs text-muted">Evidencia: {f.evidence}</div>
                      )}
                    </div>
                  ),
                ],
                [
                  'No conformidad',
                  (f) =>
                    f.nonconformity ? (
                      <Link
                        className="text-secondary hover:underline"
                        href={`/no-conformidades/${f.nonconformity.id}`}
                      >
                        {f.nonconformity.code}
                      </Link>
                    ) : (
                      '—'
                    ),
                ],
                ['Registró', (f) => f.createdBy?.fullName ?? '—'],
              ]}
            />
            {a.status === 'EN_EJECUCION' && (
              <p className="mt-2 text-xs text-muted">
                Un hallazgo de tipo «No conformidad» abre automáticamente su registro de no
                conformidad para el tratamiento y las acciones correctivas.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent wide title={`Editar plan de ${a.code}`}>
          <AuditForm
            audit={a}
            onCancel={() => setDialog(null)}
            onSubmit={async (v) => {
              if (
                await send(
                  `/quality/audits/${a.id}`,
                  { ...v, version: a.version },
                  'Plan actualizado',
                  'PATCH',
                )
              )
                setDialog(null);
            }}
          />
        </DialogContent>
      </Dialog>
      {dialog === 'finding' && <FindingDialog audit={a} onClose={() => setDialog(null)} />}
      {dialog === 'close' && <CloseAuditDialog audit={a} onClose={() => setDialog(null)} />}
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Anular ${a.code}`}
        description="La auditoría queda anulada con su motivo en la bitácora."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          if (
            await send(
              `/quality/audits/${a.id}/cancel`,
              { version: a.version, reason },
              `${a.code} anulada`,
            )
          )
            setDialog(null);
        }}
      />
    </RequirePermission>
  );
}

function FindingDialog({ audit, onClose }: { audit: AuditDetail; onClose: () => void }) {
  const send = useSend();
  const { v, set } = useForm({ type: 'NO_CONFORMIDAD', clause: '', description: '', evidence: '' });
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title="Registrar hallazgo"
        description="Los hallazgos no se modifican una vez registrados."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo" htmlFor="f-type">
            <NativeSelect id="f-type" value={v.type} onChange={set('type')}>
              {Object.entries(FINDING_TYPE).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Cláusula / requisito" htmlFor="f-clause" hint="Ej.: 6.4.13">
            <Input id="f-clause" value={v.clause} onChange={set('clause')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción" htmlFor="f-desc" hint="Mínimo 10 caracteres">
              <Textarea id="f-desc" value={v.description} onChange={set('description')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Evidencia"
              htmlFor="f-ev"
              hint="Registros, documentos o entrevistas revisados"
            >
              <Textarea id="f-ev" value={v.evidence} onChange={set('evidence')} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={v.description.trim().length < 10}
            onClick={async () => {
              setBusy(true);
              const ok = await send(
                `/quality/audits/${audit.id}/findings`,
                v,
                v.type === 'NO_CONFORMIDAD'
                  ? 'Hallazgo registrado y no conformidad abierta'
                  : 'Hallazgo registrado',
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CloseAuditDialog({ audit, onClose }: { audit: AuditDetail; onClose: () => void }) {
  const send = useSend();
  const [conclusions, setConclusions] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Cerrar ${audit.code}`}
        description="Después del cierre no se agregan hallazgos. Las no conformidades siguen su propio tratamiento."
      >
        <Field label="Conclusiones" htmlFor="a-concl" hint="Mínimo 10 caracteres">
          <Textarea
            id="a-concl"
            value={conclusions}
            onChange={(e) => setConclusions(e.target.value)}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={conclusions.trim().length < 10}
            onClick={async () => {
              setBusy(true);
              const ok = await send(
                `/quality/audits/${audit.id}/close`,
                { version: audit.version, conclusions },
                `${audit.code} cerrada`,
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Cerrar auditoría
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
