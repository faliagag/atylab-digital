'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Download, Eye, FileCheck2, Pencil, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDecimal, formatRut } from '@atylab/validation';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { RunPicker } from '@/features/reports/run-picker';
import type { ReportDetail } from '@/features/reports/types';
import { SignaturePanel } from '@/features/signatures/signature-panel';

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<'edit' | 'issue' | 'revise' | 'cancel' | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const { data: r } = useQuery({
    queryKey: ['reports', id],
    queryFn: () => api<ReportDetail>(`/reports/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['reports'] });
  async function post<T>(path: string, body: object, ok: string) {
    try {
      const res = await api<T>(`/reports/${id}/${path}`, {
        method: 'POST',
        body: { ...body, version: r!.version },
      });
      toast.success(ok);
      setDialog(null);
      await refresh();
      return res;
    } catch (e) {
      toastError(e);
      return null;
    }
  }
  async function file(path: string, label: string) {
    setBusy(label);
    try {
      await downloadFile(`/reports/${id}/${path}`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }
  if (!r) return <Skeleton className="h-64" />;
  const draft = r.status === 'BORRADOR';
  const selfIssue = r.preparedBy?.id === me?.id;
  return (
    <RequirePermission code="informes:ver">
      <BackLink href="/informes">Informes de ensayo</BackLink>
      <PageHeader
        title={`Informe ${r.code} rev. ${r.revision}`}
        description={r.title}
        actions={
          <>
            {draft && (
              <Button
                variant="outline"
                loading={busy === 'preview'}
                onClick={() => file('preview', 'preview')}
              >
                <Eye /> Vista previa
              </Button>
            )}
            {draft && can('informes:editar') && (
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Editar
              </Button>
            )}
            {draft && can('informes:aprobar') && (
              <Button
                disabled={selfIssue}
                title={selfIssue ? 'Lo emite una persona distinta de quien lo preparó' : undefined}
                onClick={() => setDialog('issue')}
              >
                <FileCheck2 /> Emitir
              </Button>
            )}
            {r.file && can('informes:descargar') && (
              <Button loading={busy === 'pdf'} onClick={() => file('pdf', 'pdf')}>
                <Download /> Descargar PDF
              </Button>
            )}
            {r.status === 'EMITIDO' && !r.supersededBy && can('informes:crear') && (
              <Button variant="outline" onClick={() => setDialog('revise')}>
                <RotateCcw /> Nueva revisión
              </Button>
            )}
            {['BORRADOR', 'EMITIDO'].includes(r.status) && can('informes:anular') && (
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
                [
                  'Estado',
                  <span key="s" className="inline-flex flex-wrap gap-1">
                    <StatusPill status={r.status} />
                    {r.supersededBy && (
                      <Link href={`/informes/${r.supersededBy.id}`}>
                        <Badge tone="warning">
                          Revisión {r.supersededBy.revision} ({r.supersededBy.status.toLowerCase()})
                        </Badge>
                      </Link>
                    )}
                  </span>,
                ],
                [
                  'Cliente',
                  `${r.workOrder.client.legalName}${r.workOrder.client.rut ? ` (${formatRut(r.workOrder.client.rut)})` : ''}`,
                ],
                ['Obra', r.workOrder.project?.name],
                [
                  'Orden de trabajo',
                  <Link
                    key="wo"
                    className="text-secondary hover:underline"
                    href={`/ordenes-trabajo/${r.workOrder.id}`}
                  >
                    {r.workOrder.folio}
                  </Link>,
                ],
                [
                  'Preparado por',
                  `${r.preparedBy?.fullName ?? '—'} · ${formatDateTime(r.preparedAt)}`,
                ],
                [
                  'Emitido por',
                  r.issuedBy ? `${r.issuedBy.fullName} · ${formatDateTime(r.issuedAt)}` : null,
                ],
                [
                  'Reemplaza a',
                  r.supersedes ? (
                    <Link
                      key="sp"
                      className="text-secondary hover:underline"
                      href={`/informes/${r.supersedes.id}`}
                    >
                      {r.supersedes.code} rev. {r.supersedes.revision}
                    </Link>
                  ) : null,
                ],
                ['Motivo de la revisión', r.revisionReason],
                [
                  'Código de verificación',
                  <span key="vc" className="font-mono">
                    {r.verificationCode}
                  </span>,
                ],
                [
                  'Huella SHA-256 del PDF',
                  r.sha256 ? (
                    <span key="h" className="break-all font-mono text-xs">
                      {r.sha256}
                    </span>
                  ) : null,
                ],
                [
                  'Anulación',
                  r.cancelledAt
                    ? `${r.cancelledBy?.fullName ?? ''} · ${formatDateTime(r.cancelledAt)} · ${r.cancelReason}`
                    : null,
                ],
                ['Observaciones', r.observations],
              ]}
            />
            {r.status !== 'BORRADOR' && (
              <p className="mt-4 text-xs text-muted">
                El PDF emitido es inmutable. Las firmas electrónicas se agregan sobre él sin
                alterarlo, y cualquiera puede verificarlo en{' '}
                <Link
                  className="underline"
                  href={`/verificar/${r.verificationCode}`}
                  target="_blank"
                >
                  /verificar
                </Link>{' '}
                con su código.
              </p>
            )}
          </CardContent>
        </Card>
        {r.status !== 'BORRADOR' && <SignaturePanel reportId={r.id} />}
        <Card>
          <CardHeader>
            <CardTitle>Ensayos incluidos ({r.runs.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={r.runs}
              empty="Sin ensayos."
              rowHref={(x) => `/ensayos/${x.testRun.id}`}
              cols={[
                ['Ensayo', (x) => x.testRun.code],
                [
                  'Muestra',
                  (x) =>
                    `${x.testRun.sample.code}${x.testRun.sample.clientReference ? ` · ${x.testRun.sample.clientReference}` : ''}`,
                ],
                [
                  'Método',
                  (x) =>
                    `${x.testRun.methodVersion.method.code} (v${x.testRun.methodVersion.number})`,
                ],
                [
                  'Resultados informados',
                  (x) =>
                    x.testRun.results
                      .filter((v) => v.reported)
                      .map(
                        (v) => `${v.label}: ${formatDecimal(v.value, v.decimals)} ${v.unit ?? ''}`,
                      )
                      .join(' · '),
                ],
              ]}
            />
          </CardContent>
        </Card>
      </div>
      {dialog === 'edit' && (
        <EditDialog report={r} onClose={() => setDialog(null)} onSaved={refresh} />
      )}
      <Dialog open={dialog === 'issue'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent
          title="Emitir informe"
          description="Se revalidan los ensayos, se genera el PDF definitivo y queda guardado con su huella. Después no se puede modificar: sólo emitir una nueva revisión."
        >
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              loading={busy === 'issue'}
              onClick={async () => {
                setBusy('issue');
                await post('issue', {}, 'Informe emitido');
                setBusy(null);
              }}
            >
              Emitir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ReasonDialog
        open={dialog === 'revise'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Nueva revisión"
        description="Se crea un borrador con los mismos ensayos. Al emitirlo, este informe queda reemplazado. El motivo aparece en el nuevo informe."
        confirmLabel="Crear revisión"
        onConfirm={async (reason) => {
          const n = await post<{ id: string }>('revise', { reason }, 'Revisión creada en borrador');
          if (n) router.push(`/informes/${n.id}`);
        }}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Anular informe"
        description="El informe y su PDF se conservan marcados como anulados."
        confirmLabel="Anular"
        danger
        onConfirm={async (reason) => {
          await post('cancel', { reason }, 'Informe anulado');
        }}
      />
    </RequirePermission>
  );
}

function EditDialog({
  report,
  onClose,
  onSaved,
}: {
  report: ReportDetail;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [title, setTitle] = React.useState(report.title);
  const [observations, setObservations] = React.useState(report.observations ?? '');
  const [runs, setRuns] = React.useState(report.runs.map((x) => x.testRun.id));
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Editar borrador">
        <div className="space-y-4">
          <Field label="Asunto del informe" htmlFor="ed-title">
            <Input id="ed-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium">Ensayos incluidos</p>
            <RunPicker workOrderId={report.workOrder.id} value={runs} onChange={setRuns} />
          </div>
          <Field label="Observaciones" htmlFor="ed-obs">
            <Textarea
              id="ed-obs"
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
            disabled={title.trim().length < 5 || !runs.length}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/reports/${report.id}`, {
                  method: 'PATCH',
                  body: {
                    title,
                    observations: observations.trim() || null,
                    testRunIds: runs,
                    version: report.version,
                  },
                });
                toast.success('Borrador actualizado');
                await onSaved();
                onClose();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
