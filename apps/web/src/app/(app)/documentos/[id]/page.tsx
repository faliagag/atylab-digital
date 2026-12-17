'use client';
import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, Pencil, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api, downloadFile, uploadFile } from '@/lib/api';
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
import { DocumentForm } from '@/features/reports/document-form';
import { DOC_TYPE, type DocumentDetail } from '@/features/reports/documents';

type Version = DocumentDetail['versions'][number];
const kb = (n: number) =>
  n < 1024 * 1024
    ? `${Math.ceil(n / 1024)} KB`
    : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<'edit' | 'upload' | 'retire' | null>(null);
  const [rejecting, setRejecting] = React.useState<Version | null>(null);
  const [approving, setApproving] = React.useState<Version | null>(null);
  const { data: d } = useQuery({
    queryKey: ['documents', id],
    queryFn: () => api<DocumentDetail>(`/documents/${id}`),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['documents'] });
  async function send(path: string, body: object, ok: string, method: 'POST' | 'PATCH' = 'POST') {
    try {
      await api(path, { method, body });
      toast.success(ok);
      setDialog(null);
      await refresh();
      return true;
    } catch (e) {
      toastError(e);
      return false;
    }
  }
  if (!d) return <Skeleton className="h-64" />;
  const current = d.versions.find((v) => v.status === 'VIGENTE');
  const pending = d.versions.find((v) => v.status === 'BORRADOR');
  return (
    <RequirePermission code="documentos:ver">
      <BackLink href="/documentos">Gestión documental</BackLink>
      <PageHeader
        title={`${d.code} · ${d.title}`}
        description={[DOC_TYPE[d.type], d.area].filter(Boolean).join(' · ')}
        actions={
          <>
            {current && (
              <Button
                onClick={() =>
                  downloadFile(`/documents/versions/${current.id}/file`).catch(toastError)
                }
              >
                <Download /> Versión vigente
              </Button>
            )}
            {d.active && !pending && can('documentos:crear') && (
              <Button variant="outline" onClick={() => setDialog('upload')}>
                <Upload /> Nueva versión
              </Button>
            )}
            {d.active && can('documentos:editar') && (
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Editar
              </Button>
            )}
            {d.active && can('documentos:anular') && (
              <Button variant="ghost" onClick={() => setDialog('retire')}>
                <Archive /> Retirar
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
                  'Situación',
                  d.active ? (
                    current ? (
                      `Vigente: versión ${current.number}`
                    ) : (
                      'Sin versión vigente'
                    )
                  ) : (
                    <Badge key="r">Retirado</Badge>
                  ),
                ],
                ['Vigente desde', current ? formatDay(current.effectiveAt) : null],
                ['Responsable', d.owner?.fullName],
                ['Revisión periódica', d.reviewMonths ? `Cada ${d.reviewMonths} meses` : null],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Historial de versiones</CardTitle>
          </CardHeader>
          <CardContent>
            <MiniTable
              rows={d.versions}
              empty="Aún no se ha subido ninguna versión."
              cols={[
                ['Versión', (v) => <span className="font-medium">v{v.number}</span>],
                ['Estado', (v) => <StatusPill status={v.status} />],
                [
                  'Cambio',
                  (v) => (
                    <span className="text-xs">
                      {v.changeSummary}
                      {v.rejectReason && (
                        <span className="block text-danger">Rechazo: {v.rejectReason}</span>
                      )}
                    </span>
                  ),
                ],
                [
                  'Archivo',
                  (v) => (
                    <span className="text-xs">
                      {v.file.originalName} · {kb(v.file.size)}
                      <span className="block font-mono text-muted" title={v.file.sha256}>
                        SHA-256 {v.file.sha256.slice(0, 12)}…
                      </span>
                    </span>
                  ),
                ],
                [
                  'Subida / aprobación',
                  (v) => (
                    <span className="text-xs text-muted">
                      {v.createdBy?.fullName} · {formatDateTime(v.createdAt)}
                      {v.approvedBy && (
                        <>
                          <br />
                          Aprobó {v.approvedBy.fullName} · vigente desde {formatDay(v.effectiveAt)}
                        </>
                      )}
                    </span>
                  ),
                ],
                [
                  '',
                  (v) => (
                    <span className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Descargar v${v.number}`}
                        onClick={() =>
                          downloadFile(`/documents/versions/${v.id}/file`).catch(toastError)
                        }
                      >
                        <Download />
                      </Button>
                      {v.status === 'BORRADOR' && can('documentos:aprobar') && (
                        <>
                          <Button
                            size="sm"
                            disabled={v.createdBy?.id === me?.id}
                            title={
                              v.createdBy?.id === me?.id
                                ? 'La aprueba una persona distinta de quien la subió'
                                : undefined
                            }
                            onClick={() => setApproving(v)}
                          >
                            Aprobar
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setRejecting(v)}>
                            Rechazar
                          </Button>
                        </>
                      )}
                    </span>
                  ),
                  'text-right',
                ],
              ]}
            />
          </CardContent>
        </Card>
      </div>
      <Dialog open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent wide title="Editar documento">
          <DocumentForm
            initial={d}
            onCancel={() => setDialog(null)}
            onSubmit={(v) =>
              send(
                `/documents/${id}`,
                { ...v, version: d.version },
                'Documento actualizado',
                'PATCH',
              )
            }
          />
        </DialogContent>
      </Dialog>
      {dialog === 'upload' && (
        <UploadDialog docId={id} onClose={() => setDialog(null)} onDone={refresh} />
      )}
      {approving && (
        <ApproveDialog
          v={approving}
          onClose={() => setApproving(null)}
          onConfirm={async (effectiveAt) => {
            if (
              await send(
                `/documents/versions/${approving.id}/approve`,
                { version: approving.version, ...(effectiveAt ? { effectiveAt } : {}) },
                `Versión ${approving.number} aprobada`,
              )
            )
              setApproving(null);
          }}
        />
      )}
      <ReasonDialog
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title="Rechazar versión"
        description="La versión queda registrada como rechazada con el motivo indicado."
        confirmLabel="Rechazar"
        danger
        onConfirm={async (reason) => {
          if (
            await send(
              `/documents/versions/${rejecting!.id}/reject`,
              { reason, version: rejecting!.version },
              'Versión rechazada',
            )
          )
            setRejecting(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'retire'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Retirar documento"
        description="La versión vigente pasa a obsoleta. El historial se conserva."
        confirmLabel="Retirar"
        danger
        onConfirm={async (reason) => {
          await send(
            `/documents/${id}/retire`,
            { reason, version: d.version },
            'Documento retirado',
          );
        }}
      />
    </RequirePermission>
  );
}

function UploadDialog({
  docId,
  onClose,
  onDone,
}: {
  docId: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [summary, setSummary] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Subir nueva versión"
        description="PDF, Word, Excel, PowerPoint, PNG o JPG, hasta 20 MB. Queda en borrador hasta que otra persona la apruebe."
      >
        <div className="space-y-4">
          <Field label="Archivo" htmlFor="up-file">
            <Input
              id="up-file"
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <Field
            label="Descripción del cambio"
            htmlFor="up-sum"
            hint="Qué cambia respecto de la versión anterior"
          >
            <Textarea
              id="up-sum"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={1000}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={!file || summary.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              try {
                const v = await uploadFile<{ number: number }>(
                  `/documents/${docId}/versions`,
                  file!,
                  { changeSummary: summary.trim() },
                );
                toast.success(`Versión ${v.number} subida para aprobación`);
                await onDone();
                onClose();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Subir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ApproveDialog({
  v,
  onClose,
  onConfirm,
}: {
  v: Version;
  onClose: () => void;
  onConfirm: (effectiveAt: string) => Promise<void>;
}) {
  const [effectiveAt, setEffectiveAt] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Aprobar versión ${v.number}`}
        description="Pasa a vigente y la versión vigente anterior queda obsoleta."
      >
        <Field label="Vigente desde" htmlFor="ap-date" hint="Vacío: hoy">
          <Input
            id="ap-date"
            type="date"
            value={effectiveAt}
            onChange={(e) => setEffectiveAt(e.target.value)}
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(effectiveAt).finally(() => setBusy(false));
            }}
          >
            Aprobar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
