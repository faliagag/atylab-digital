'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, FileSearch, XCircle } from 'lucide-react';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api, ApiError } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { Facts } from '@/features/common/detail';
import { RESULT_LABEL, RESULT_TONE, type SignatureResult } from '@/features/signatures/types';

interface Verification {
  code: string;
  revision: number;
  title: string;
  status: 'EMITIDO' | 'REEMPLAZADO' | 'ANULADO';
  issuedAt: string;
  issuedBy: string | null;
  cancelledAt: string | null;
  laboratory: string | null;
  client: string | null;
  supersededBy: { code: string; revision: number; issuedAt: string | null } | null;
  issuedSha256: string;
  officialSha256: string;
  knownFiles: { kind: string; sha256: string }[];
  signatures: {
    sequence: number;
    signer: string;
    certificate: string | null;
    result: SignatureResult;
    claimedSigningTime: string | null;
    validatedAt: string;
  }[];
  downloadAllowed: boolean;
}

const STATUS = {
  EMITIDO: { label: 'Vigente', tone: 'success' as const, icon: CheckCircle2 },
  REEMPLAZADO: {
    label: 'Reemplazado por una revisión',
    tone: 'warning' as const,
    icon: AlertTriangle,
  },
  ANULADO: { label: 'Anulado', tone: 'danger' as const, icon: XCircle },
};

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compara un PDF con las huellas publicadas. El archivo no sale del navegador. */
function FileCheck({ v }: { v: Verification }) {
  const [res, setRes] = React.useState<{ name: string; match: string | null } | null>(null);
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSearch className="size-5" /> Comparar su copia
        </CardTitle>
        <CardDescription>
          Seleccione el PDF que recibió. Su huella SHA-256 se calcula en este navegador (el archivo
          no se envía) y se compara con las versiones legítimas del informe.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          type="file"
          accept="application/pdf,.pdf"
          aria-label="PDF a comparar"
          className="block text-sm"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            const h = await sha256Hex(f);
            const k = v.knownFiles.find((x) => x.sha256 === h);
            setRes({ name: f.name, match: k ? k.kind : null });
            setBusy(false);
          }}
        />
        {res &&
          (res.match ? (
            <p className="flex items-start gap-2 text-sm text-success">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>
                «{res.name}» es idéntico{' '}
                {res.match === 'EMITIDO'
                  ? 'al PDF emitido por el laboratorio'
                  : `a la versión con la firma n.º ${res.match.replace('FIRMA_', '')}`}
                .
                {v.officialSha256 !== v.knownFiles.find((x) => x.kind === res.match)?.sha256 &&
                  ' Existe una versión posterior con más firmas.'}
              </span>
            </p>
          ) : (
            <p className="flex items-start gap-2 text-sm text-danger">
              <XCircle className="mt-0.5 size-4 shrink-0" />«{res.name}» no coincide con ninguna
              versión de este informe: puede haber sido modificado o corresponder a otro documento.
            </p>
          ))}
      </CardContent>
    </Card>
  );
}

export default function VerifyPage() {
  const { code } = useParams<{ code: string }>();
  const { data, error, isLoading } = useQuery({
    queryKey: ['verification', code],
    queryFn: () => api<Verification>(`/public/verification/${encodeURIComponent(code)}`),
    retry: false,
  });
  if (isLoading) return <Skeleton className="h-64" />;
  if (error || !data)
    return (
      <Card>
        <CardContent className="space-y-3 pt-6 text-center">
          <XCircle className="mx-auto size-10 text-danger" />
          <p className="font-medium">
            {error instanceof ApiError && error.status === 404
              ? 'No existe un informe emitido con ese código de verificación.'
              : error instanceof ApiError && error.status === 429
                ? 'Demasiadas consultas. Intente nuevamente en un minuto.'
                : 'No se pudo consultar el informe.'}
          </p>
          <p className="font-mono text-sm text-muted">{decodeURIComponent(code).toUpperCase()}</p>
          <Link href="/verificar" className="text-sm text-secondary underline">
            Ingresar otro código
          </Link>
        </CardContent>
      </Card>
    );
  const st = STATUS[data.status];
  const Icon = st.icon;
  const valid = data.signatures.filter((s) => s.result === 'VALIDA');
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <Icon
              className={`size-8 shrink-0 ${data.status === 'EMITIDO' ? 'text-success' : data.status === 'ANULADO' ? 'text-danger' : 'text-warning'}`}
            />
            <div>
              <CardTitle>
                Informe {data.code} · revisión {data.revision}
              </CardTitle>
              <CardDescription>
                {data.status === 'EMITIDO'
                  ? `Informe auténtico emitido${data.laboratory ? ` por ${data.laboratory}` : ''} y vigente.`
                  : data.status === 'ANULADO'
                    ? 'Este informe fue anulado por el laboratorio y no tiene validez.'
                    : 'Este informe fue reemplazado por una revisión posterior.'}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Facts
            items={[
              [
                'Estado',
                <Badge key="s" tone={st.tone}>
                  {st.label}
                </Badge>,
              ],
              ['Asunto', data.title],
              ['Laboratorio', data.laboratory],
              ['Cliente', data.client],
              ['Fecha de emisión', formatDay(data.issuedAt)],
              ['Emitido por', data.issuedBy],
              ['Anulado el', data.cancelledAt ? formatDay(data.cancelledAt) : null],
              [
                'Reemplazado por',
                data.supersededBy
                  ? `${data.supersededBy.code} revisión ${data.supersededBy.revision}${data.supersededBy.issuedAt ? ` (${formatDay(data.supersededBy.issuedAt)})` : ' (en preparación)'}`
                  : null,
              ],
              [
                'Firmas electrónicas',
                valid.length ? `${valid.length} firma(s) válida(s)` : 'Sin firmas electrónicas',
              ],
              [
                'Huella SHA-256 del PDF oficial',
                <span key="h" className="break-all font-mono text-xs">
                  {data.officialSha256}
                </span>,
              ],
            ]}
          />
          {data.downloadAllowed && (
            <Button asChild variant="outline">
              <a href={`/api/v1/public/verification/${encodeURIComponent(code)}/pdf`}>
                <Download /> Descargar PDF oficial
              </a>
            </Button>
          )}
        </CardContent>
      </Card>
      {data.signatures.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Firmas</CardTitle>
            <CardDescription>
              Validadas por la plataforma al recibir el PDF firmado: integridad, cadena de
              confianza, vigencia, revocación e identidad del firmante.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-md border text-sm">
              {data.signatures.map((s) => (
                <li key={s.sequence} className="flex flex-wrap items-center gap-2 p-3">
                  <span className="font-medium">
                    {s.sequence}. {s.signer}
                  </span>
                  <Badge tone={RESULT_TONE[s.result]}>{RESULT_LABEL[s.result]}</Badge>
                  <span className="text-xs text-muted">
                    {s.certificate ? `Certificado: ${s.certificate} · ` : ''}validada{' '}
                    {formatDateTime(s.validatedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <FileCheck v={data} />
      <p className="text-center text-xs text-muted">
        <Link href="/verificar" className="underline">
          Verificar otro informe
        </Link>
      </p>
    </div>
  );
}
