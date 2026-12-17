'use client';
import { Download } from 'lucide-react';
import { formatDay } from '@atylab/validation';
import { downloadFile } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import type { PortalReport } from './types';

export function ReportTable({ rows, empty }: { rows: PortalReport[]; empty: string }) {
  return (
    <MiniTable
      rows={rows}
      empty={empty}
      cols={[
        [
          'Informe',
          (r) => (
            <span className="font-medium">
              {r.code} rev. {r.revision}
            </span>
          ),
        ],
        [
          'Título',
          (r) => (
            <div>
              <div>{r.title}</div>
              <div className="text-xs text-muted">
                {[r.workOrder.folio, r.workOrder.project?.name].filter(Boolean).join(' · ')}
              </div>
            </div>
          ),
        ],
        ['Emisión', (r) => formatDay(r.issuedAt)],
        [
          'Estado',
          (r) => (
            <span className="flex flex-wrap items-center gap-1" title={r.cancelReason ?? undefined}>
              <StatusPill status={r.status} />
              {r._count.signatures > 0 && <Badge tone="primary">Firmado</Badge>}
            </span>
          ),
        ],
        ['Verificación', (r) => <span className="font-mono text-xs">{r.verificationCode}</span>],
        [
          '',
          (r) => (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadFile(`/portal/reports/${r.id}/pdf`).catch((e) => toastError(e))
              }
            >
              <Download /> PDF
            </Button>
          ),
        ],
      ]}
    />
  );
}
