'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSignature, RefreshCw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime } from '@atylab/validation';
import { api, ApiError, downloadFile, uploadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChecksList } from './checks-list';
import {
  commonName,
  RESULT_LABEL,
  RESULT_TONE,
  type ReportSignaturesInfo,
  type ValidationReport,
} from './types';

/**
 * Firmas electrónicas de un informe emitido. La plataforma no firma: el titular descarga el
 * PDF oficial, lo firma con su propio certificado (dispositivo o servicio de su PSC) y sube el
 * PDF firmado, que aquí se valida.
 */
export function SignaturePanel({ reportId }: { reportId: string }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [rejected, setRejected] = React.useState<ValidationReport | null>(null);
  const { data } = useQuery({
    queryKey: ['signatures', 'report', reportId],
    queryFn: () => api<ReportSignaturesInfo>(`/signatures/reports/${reportId}`),
  });
  if (!data || !data.official) return null;
  const emitted = data.report.status === 'EMITIDO';
  const pending = data.signatures.some((s) => s.result === 'NO_CONCLUYENTE');
  const refresh = () => qc.invalidateQueries({ queryKey: ['signatures'] });

  async function download(path: string, key: string) {
    setBusy(key);
    try {
      await downloadFile(path);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }
  async function upload(file: File) {
    setBusy('upload');
    setRejected(null);
    try {
      const r = await uploadFile<{ result: string }>(`/signatures/reports/${reportId}`, file, {});
      if (r.result === 'VALIDA') toast.success('Firma válida: el PDF firmado es ahora el oficial');
      else toast.warning('Firma guardada con validación no concluyente: revalídela más tarde');
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'FIRMA_INVALIDA')
        setRejected(e.body.details as ValidationReport);
      toastError(e);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }
  async function revalidate(id: string) {
    setBusy(`re-${id}`);
    try {
      const r = await api<{ result: string }>(`/signatures/${id}/revalidate`, { method: 'POST' });
      toast.message(`Resultado: ${RESULT_LABEL[r.result as keyof typeof RESULT_LABEL]}`);
      await refresh();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  }

  const canSign = emitted && data.me.canSign && !data.me.signed && !pending;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSignature className="size-5" /> Firma electrónica
        </CardTitle>
        <CardDescription>
          {data.official.signatures
            ? `Documento oficial: PDF con ${data.official.signatures} firma(s) válida(s).`
            : 'Documento oficial: PDF emitido, aún sin firmas electrónicas.'}{' '}
          Huella SHA-256 <span className="break-all font-mono text-xs">{data.official.sha256}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {can('informes:descargar') && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              loading={busy === 'doc'}
              onClick={() => download(`/signatures/reports/${reportId}/document`, 'doc')}
            >
              <Download /> {data.official.signatures ? 'PDF oficial firmado' : 'PDF para firmar'}
            </Button>
            {canSign && (
              <>
                <input
                  ref={input}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  aria-label="PDF firmado"
                  onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                />
                <Button
                  loading={busy === 'upload'}
                  disabled={!data.me.approvedCertificates}
                  title={
                    data.me.approvedCertificates
                      ? undefined
                      : 'Registre su certificado en Firma electrónica y espere su aprobación'
                  }
                  onClick={() => input.current?.click()}
                >
                  <Upload /> Subir PDF firmado
                </Button>
              </>
            )}
          </div>
        )}
        {emitted && data.me.canSign && !data.me.signed && (
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>Descargue el PDF {data.official.signatures ? 'oficial' : 'para firmar'}.</li>
            <li>
              Fírmelo con su propio certificado de firma electrónica avanzada (aplicación o
              dispositivo de su proveedor), sin modificar el documento.
            </li>
            <li>Suba el PDF firmado: la plataforma valida la firma y la registra.</li>
            {!data.me.approvedCertificates && (
              <li className="text-warning">
                Antes debe registrar su certificado público en{' '}
                <Link href="/firma" className="underline">
                  Firma electrónica
                </Link>{' '}
                y esperar su aprobación.
              </li>
            )}
          </ol>
        )}
        {pending && (
          <p className="text-sm text-warning">
            Hay una firma con validación no concluyente: revalídela antes de agregar otra.
          </p>
        )}
        {rejected && (
          <div className="rounded-md border border-red-200 bg-red-50/50 p-3">
            <p className="mb-2 text-sm font-medium text-danger">
              La firma no es válida y no se registró
            </p>
            <ChecksList checks={rejected.checks} />
          </div>
        )}
        {data.signatures.length > 0 && (
          <ul className="divide-y rounded-md border">
            {data.signatures.map((s) => (
              <li key={s.id} className="space-y-2 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {s.sequence}. {s.signer.fullName}
                  </span>
                  <Badge tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</Badge>
                  <span className="text-xs text-muted">
                    Certificado: {commonName(s.certificateSubject)} · validada{' '}
                    {formatDateTime(s.validatedAt)}
                    {s.claimedSigningTime &&
                      ` · fecha declarada de firma ${formatDateTime(s.claimedSigningTime)}`}
                  </span>
                  <span className="ml-auto flex gap-1">
                    {s.result === 'NO_CONCLUYENTE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy === `re-${s.id}`}
                        onClick={() => revalidate(s.id)}
                      >
                        <RefreshCw /> Revalidar
                      </Button>
                    )}
                    {can('informes:descargar') && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busy === `f-${s.id}`}
                        onClick={() => download(`/signatures/${s.id}/file`, `f-${s.id}`)}
                      >
                        <Download /> PDF
                      </Button>
                    )}
                  </span>
                </div>
                <ChecksList checks={s.checks.checks} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
