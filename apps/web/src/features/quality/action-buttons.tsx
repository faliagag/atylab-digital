'use client';
import * as React from 'react';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { ReasonDialog } from '@/features/users/reason-dialog';
import { PersonSelect, todayIso, useSend } from './common';
import type { CorrectiveAction } from './types';

/** Botones de una acción correctiva: implementar (responsable), verificar eficacia (otra persona) y anular. */
export function ActionButtons({ a }: { a: CorrectiveAction }) {
  const { can, me } = useAuth();
  const send = useSend();
  const [dialog, setDialog] = React.useState<'implement' | 'verify' | 'cancel' | null>(null);
  const [note, setNote] = React.useState('');
  const [effective, setEffective] = React.useState('true');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (dialog) {
      setNote('');
      setEffective('true');
    }
  }, [dialog]);
  const mine = a.responsible.id === me?.id;
  async function submit() {
    setBusy(true);
    const ok =
      dialog === 'implement'
        ? await send(
            `/corrective-actions/${a.id}/implement`,
            { version: a.version, implementationNote: note },
            `Acción ${a.code} implementada`,
          )
        : await send(
            `/corrective-actions/${a.id}/verify`,
            { version: a.version, effective: effective === 'true', verificationNote: note },
            `Eficacia de ${a.code} registrada`,
          );
    setBusy(false);
    if (ok) setDialog(null);
  }
  if (!['PENDIENTE', 'IMPLEMENTADA'].includes(a.status)) return null;
  return (
    <span className="flex justify-end gap-1">
      {a.status === 'PENDIENTE' && can('acciones_correctivas:editar') && mine && (
        <Button size="sm" onClick={() => setDialog('implement')}>
          Implementar
        </Button>
      )}
      {a.status === 'IMPLEMENTADA' && can('acciones_correctivas:aprobar') && (
        <Button
          size="sm"
          disabled={mine}
          title={mine ? 'La eficacia la verifica una persona distinta del responsable' : undefined}
          onClick={() => setDialog('verify')}
        >
          Verificar eficacia
        </Button>
      )}
      {can('acciones_correctivas:anular') && (
        <Button size="sm" variant="ghost" onClick={() => setDialog('cancel')}>
          Anular
        </Button>
      )}
      <Dialog
        open={dialog === 'implement' || dialog === 'verify'}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent
          title={
            dialog === 'implement' ? `Implementar ${a.code}` : `Verificar eficacia de ${a.code}`
          }
          description={a.description}
        >
          <div className="grid gap-4">
            {dialog === 'verify' && (
              <Field label="¿La acción eliminó la causa?" htmlFor="ca-eff">
                <NativeSelect
                  id="ca-eff"
                  value={effective}
                  onChange={(e) => setEffective(e.target.value)}
                >
                  <option value="true">Sí, es eficaz</option>
                  <option value="false">No es eficaz</option>
                </NativeSelect>
              </Field>
            )}
            <Field
              label={
                dialog === 'implement'
                  ? 'Qué se hizo y dónde está la evidencia'
                  : 'Evidencia de la verificación'
              }
              htmlFor="ca-note"
              hint="Mínimo 5 caracteres"
            >
              <Textarea id="ca-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {dialog === 'implement' && (
              <p className="text-xs text-muted">
                Luego otra persona verificará si la acción fue eficaz.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button loading={busy} disabled={note.trim().length < 5} onClick={submit}>
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Anular ${a.code}`}
        description="La acción queda anulada y no cuenta para el cierre de la no conformidad."
        confirmLabel="Anular acción"
        danger
        onConfirm={async (reason) => {
          if (
            await send(
              `/corrective-actions/${a.id}/cancel`,
              { version: a.version, reason },
              `Acción ${a.code} anulada`,
            )
          )
            setDialog(null);
        }}
      />
    </span>
  );
}

/** Diálogo para planificar una acción correctiva sobre una no conformidad. */
export function NewActionDialog({
  ncId,
  open,
  onOpenChange,
}: {
  ncId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const send = useSend();
  const [description, setDescription] = React.useState('');
  const [responsibleId, setResponsible] = React.useState('');
  const [dueDate, setDue] = React.useState(todayIso());
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setDescription('');
      setResponsible('');
      setDue(todayIso());
    }
  }, [open]);
  async function submit() {
    setBusy(true);
    const ok = await send(
      `/nonconformities/${ncId}/actions`,
      { description, responsibleId, dueDate },
      'Acción correctiva planificada',
    );
    setBusy(false);
    if (ok) onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Nueva acción correctiva"
        description="Debe atacar la causa raíz. El responsable la implementa y otra persona verifica su eficacia."
      >
        <div className="grid gap-4">
          <Field label="Acción" htmlFor="ca-desc" hint="Mínimo 5 caracteres">
            <Textarea
              id="ca-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Responsable" htmlFor="ca-resp">
              <PersonSelect id="ca-resp" value={responsibleId} onChange={setResponsible} />
            </Field>
            <Field label="Plazo" htmlFor="ca-due">
              <Input
                id="ca-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDue(e.target.value)}
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            loading={busy}
            disabled={description.trim().length < 5 || !responsibleId || !dueDate}
            onClick={submit}
          >
            Planificar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
