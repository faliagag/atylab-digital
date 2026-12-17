'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Plus } from 'lucide-react';
import { formatDateTime, formatDay } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { LongText, todayIso, useForm, useSend } from './common';
import type { Review } from './types';

export function ReviewsTab() {
  const { can } = useAuth();
  const [open, setOpen] = React.useState<Review | 'new' | null>(null);
  const reviews = useQuery({
    queryKey: ['quality-reviews'],
    queryFn: () => api<Review[]>('/quality/reviews'),
  });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Registro de las revisiones por la dirección (§8.9). Al aprobarla se guardan los
          indicadores de calidad de ese momento.
        </p>
        {can('calidad:crear') && (
          <Button onClick={() => setOpen('new')}>
            <Plus /> Nueva revisión
          </Button>
        )}
      </div>
      <Card>
        <CardContent className="pt-5">
          {reviews.isLoading ? (
            <Skeleton className="h-24" />
          ) : (
            <MiniTable
              rows={reviews.data ?? []}
              empty="Sin revisiones registradas."
              cols={[
                [
                  'Folio',
                  (r) => (
                    <button
                      className="font-medium text-secondary hover:underline"
                      onClick={() => setOpen(r)}
                    >
                      {r.code}
                    </button>
                  ),
                ],
                ['Fecha', (r) => formatDay(r.reviewDate)],
                ['Participantes', (r) => <span className="line-clamp-1">{r.participants}</span>],
                ['Redactó', (r) => r.createdBy?.fullName ?? '—'],
                ['Aprobó', (r) => r.approvedBy?.fullName ?? '—'],
                ['Estado', (r) => <StatusPill status={r.status} />],
              ]}
            />
          )}
        </CardContent>
      </Card>
      {open && <ReviewDialog review={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ReviewDialog({ review, onClose }: { review: Review | null; onClose: () => void }) {
  const { can, me } = useAuth();
  const send = useSend();
  const editable = !review || (review.status === 'BORRADOR' && can('calidad:editar'));
  const { v, set } = useForm({
    reviewDate: review?.reviewDate.slice(0, 10) ?? todayIso(),
    participants: review?.participants ?? '',
    inputs: review?.inputs ?? '',
    outputs: review?.outputs ?? '',
  });
  const [busy, setBusy] = React.useState(false);
  const valid =
    v.participants.trim().length >= 3 &&
    v.inputs.trim().length >= 10 &&
    v.outputs.trim().length >= 10;
  const sameAuthor = review?.createdBy?.id === me?.id;
  async function save() {
    setBusy(true);
    const ok = review
      ? await send(
          `/quality/reviews/${review.id}`,
          { ...v, version: review.version },
          'Revisión guardada',
          'PATCH',
        )
      : await send('/quality/reviews', v, 'Revisión registrada');
    setBusy(false);
    if (ok) onClose();
  }
  const ind = review?.indicators;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title={review ? `Revisión ${review.code}` : 'Nueva revisión por la dirección'}
        description="Entradas según §8.9.2 y salidas (decisiones y acciones) según §8.9.3."
      >
        {editable ? (
          <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
            <Field label="Fecha" htmlFor="rv-date">
              <Input id="rv-date" type="date" value={v.reviewDate} onChange={set('reviewDate')} />
            </Field>
            <Field label="Participantes" htmlFor="rv-part">
              <Input id="rv-part" value={v.participants} onChange={set('participants')} />
            </Field>
            <div className="sm:col-span-2">
              <Field
                label="Entradas revisadas"
                htmlFor="rv-in"
                hint="Cambios internos y externos, cumplimiento de objetivos, auditorías, acciones correctivas, quejas, riesgos, recursos, etc."
              >
                <Textarea id="rv-in" rows={6} value={v.inputs} onChange={set('inputs')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field
                label="Decisiones y acciones"
                htmlFor="rv-out"
                hint="Eficacia del sistema, mejoras, recursos y cambios necesarios"
              >
                <Textarea id="rv-out" rows={6} value={v.outputs} onChange={set('outputs')} />
              </Field>
            </div>
          </div>
        ) : (
          review && (
            <div className="grid gap-4">
              <Facts
                items={[
                  ['Estado', <StatusPill key="s" status={review.status} />],
                  ['Fecha', formatDay(review.reviewDate)],
                  ['Participantes', review.participants],
                  ['Redactó', review.createdBy?.fullName],
                  [
                    'Aprobó',
                    review.approvedAt &&
                      `${review.approvedBy?.fullName ?? '—'} · ${formatDateTime(review.approvedAt)}`,
                  ],
                ]}
              />
              <LongText label="Entradas revisadas" value={review.inputs} />
              <LongText label="Decisiones y acciones" value={review.outputs} />
              {ind && (
                <div className="rounded-md border border-border p-3 text-sm">
                  <div className="mb-1 text-xs text-muted">
                    Indicadores al aprobar ({formatDateTime(ind.generatedAt)})
                  </div>
                  <ul className="grid gap-1 sm:grid-cols-2">
                    <li>No conformidades abiertas: {ind.nonconformities.open}</li>
                    <li>No conformidades cerradas: {ind.nonconformities.closed}</li>
                    <li>
                      Acciones abiertas: {ind.correctiveActions.open} (
                      {ind.correctiveActions.overdue} vencidas)
                    </li>
                    <li>Quejas sin cerrar: {ind.complaints.open}</li>
                    <li>
                      Riesgos abiertos: {ind.risks.open} ({ind.risks.reviewOverdue} con revisión
                      vencida)
                    </li>
                    <li>Auditorías por realizar: {ind.audits.upcoming.length}</li>
                  </ul>
                </div>
              )}
            </div>
          )
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {editable && (
            <Button
              variant={review ? 'outline' : 'default'}
              loading={busy}
              disabled={!valid}
              onClick={save}
            >
              Guardar
            </Button>
          )}
          {review?.status === 'BORRADOR' && can('calidad:aprobar') && (
            <Button
              disabled={sameAuthor}
              title={sameAuthor ? 'La aprueba una persona distinta de quien la redactó' : undefined}
              onClick={async () => {
                if (
                  await send(
                    `/quality/reviews/${review.id}/approve`,
                    { version: review.version },
                    `Revisión ${review.code} aprobada`,
                  )
                )
                  onClose();
              }}
            >
              <CheckCircle2 /> Aprobar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
