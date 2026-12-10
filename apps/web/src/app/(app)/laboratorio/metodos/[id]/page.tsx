'use client';
import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, FilePen, Power, PowerOff } from 'lucide-react';
import { formatDateTime } from '@atylab/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BackLink, Facts, MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';
import { cleanDefinition, DefinitionEditor, PreviewPanel } from '@/features/lab/definition-editor';
import type { Definition, MethodVersion, TestMethod } from '@/features/lab/types';

const EMPTY: Definition = {
  inputs: [{ key: '', label: '', unit: '', required: true }],
  outputs: [
    { key: '', label: '', unit: '', formula: '', decimals: 2, rounding: 'HALF_UP', reported: true },
  ],
};

export default function MethodDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const { data: m } = useQuery({
    queryKey: ['test-methods', id],
    queryFn: () => api<TestMethod>(`/test-methods/${id}`),
  });
  const [editing, setEditing] = React.useState(false);
  const [def, setDef] = React.useState<Definition>(EMPTY);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['test-methods'] });
  if (!m) return <Skeleton className="h-64" />;
  const versions = m.versions ?? [];
  const draft = versions.find((v) => v.status === 'BORRADOR');
  const current = versions.find((v) => v.status === 'VIGENTE');
  const admin = can('ensayos:administrar', 'global');

  function startEdit() {
    const base = draft ?? current;
    setDef(base ? structuredClone(base.definition) : EMPTY);
    setReason(draft?.changeReason ?? '');
    setEditing(true);
  }
  async function saveDraft() {
    setBusy(true);
    try {
      await api(`/test-methods/${id}/draft`, {
        method: 'POST',
        body: { definition: cleanDefinition(def), changeReason: reason.trim() || null },
      });
      toast.success('Borrador guardado');
      setEditing(false);
      await refresh();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  async function publish(v: MethodVersion) {
    try {
      await api(`/test-methods/${id}/versions/${v.id}/publish`, { method: 'POST' });
      toast.success(`Versión ${v.number} publicada`);
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }
  async function toggle() {
    try {
      await api(`/test-methods/${id}`, {
        method: 'PATCH',
        body: { active: !m!.active, version: m!.version },
      });
      await refresh();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <RequirePermission code="ensayos:ver">
      <BackLink href="/laboratorio">Laboratorio</BackLink>
      <PageHeader
        title={`${m.code} · ${m.name}`}
        description={m.normReference ?? 'Sin referencia normativa registrada'}
        actions={
          admin &&
          !editing && (
            <>
              <Button variant="outline" onClick={toggle}>
                {m.active ? <PowerOff /> : <Power />} {m.active ? 'Desactivar' : 'Activar'}
              </Button>
              <Button onClick={startEdit}>
                <FilePen /> {draft ? 'Editar borrador' : 'Nueva versión'}
              </Button>
            </>
          )
        }
      />
      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {draft
                ? `Borrador v${draft.number}`
                : `Nueva versión v${(versions[0]?.number ?? 0) + 1}`}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <DefinitionEditor value={def} onChange={setDef} />
            <PreviewPanel definition={def} />
            {current && (
              <Field
                label="Motivo del cambio"
                htmlFor="chg"
                hint="Obligatorio: queda en el historial del método."
              >
                <Textarea
                  id="chg"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={1000}
                />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <Button loading={busy} onClick={saveDraft}>
                Guardar borrador
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          <Card>
            <CardContent className="pt-5">
              <Facts
                items={[
                  ['Área', m.area],
                  [
                    'Estado',
                    <Badge key="s" tone={m.active ? 'success' : 'neutral'}>
                      {m.active ? 'Activo' : 'Inactivo'}
                    </Badge>,
                  ],
                  ['Versión vigente', current ? `v${current.number}` : 'Sin versión vigente'],
                  ['Descripción', m.description],
                ]}
              />
            </CardContent>
          </Card>
          {versions.length === 0 ? (
            <Card>
              <CardContent className="pt-5 text-sm text-muted">
                Aún no hay versiones. Use «Nueva versión» para definir los datos y fórmulas.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Versiones</CardTitle>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue={String((draft ?? current ?? versions[0]).number)}>
                  <TabsList className="mb-3">
                    {versions.map((v) => (
                      <TabsTrigger key={v.id} value={String(v.number)}>
                        v{v.number}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {versions.map((v) => (
                    <TabsContent key={v.id} value={String(v.number)} className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm">
                          <StatusPill status={v.status} />
                          <span className="text-muted">
                            Redactada por {v.createdByName ?? '—'} el {formatDateTime(v.createdAt)}
                            {v.approvedAt &&
                              ` · aprobada por ${v.approvedByName ?? '—'} el ${formatDateTime(v.approvedAt)}`}
                            {v._count && ` · ${v._count.testRuns} ensayo(s)`}
                          </span>
                        </div>
                        {v.status === 'BORRADOR' && can('ensayos:aprobar', 'global') && (
                          <Button
                            size="sm"
                            onClick={() => publish(v)}
                            disabled={v.createdById === me?.id}
                            title={
                              v.createdById === me?.id
                                ? 'Debe aprobarla una persona distinta de quien la redactó'
                                : undefined
                            }
                          >
                            <CheckCircle2 /> Aprobar y publicar
                          </Button>
                        )}
                      </div>
                      {v.changeReason && (
                        <p className="text-sm">
                          <span className="text-muted">Motivo del cambio:</span> {v.changeReason}
                        </p>
                      )}
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div>
                          <h4 className="mb-1 text-sm font-semibold text-primary">
                            Datos de entrada
                          </h4>
                          <MiniTable
                            rows={v.definition.inputs}
                            empty="—"
                            cols={[
                              ['Identificador', (i) => <code className="text-xs">{i.key}</code>],
                              ['Nombre', (i) => i.label],
                              ['Unidad', (i) => i.unit ?? '—'],
                              [
                                'Rango admisible',
                                (i) =>
                                  i.min || i.max ? `${i.min ?? '−∞'} a ${i.max ?? '∞'}` : '—',
                              ],
                            ]}
                          />
                        </div>
                        <div>
                          <h4 className="mb-1 text-sm font-semibold text-primary">Resultados</h4>
                          <MiniTable
                            rows={v.definition.outputs}
                            empty="—"
                            cols={[
                              [
                                'Resultado',
                                (o) => (
                                  <span>
                                    {o.label} {o.reported === false && <Badge>intermedio</Badge>}
                                  </span>
                                ),
                              ],
                              [
                                'Fórmula',
                                (o) => (
                                  <code className="text-xs">
                                    {o.key} = {o.formula}
                                  </code>
                                ),
                              ],
                              ['Unidad', (o) => o.unit ?? '—'],
                              ['Decimales', (o) => o.decimals],
                            ]}
                          />
                        </div>
                      </div>
                      <PreviewPanel definition={v.definition} />
                    </TabsContent>
                  ))}
                </Tabs>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </RequirePermission>
  );
}
