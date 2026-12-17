'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MiniTable } from '@/features/common/detail';
import { StatusPill } from '@/features/commercial/status';

interface PersonRow {
  id: string;
  fullName: string;
  email: string;
  status: string;
  branches: string[];
  trainings: number;
  authorizedMethods: string[];
  expiredOrSuspended: number;
}
interface Matrix {
  methods: { id: string; code: string; name: string; area: string }[];
  people: { id: string; fullName: string; cells: Record<string, string> }[];
}

const CELL: Record<string, [string, 'success' | 'warning' | 'danger']> = {
  VIGENTE: ['✓', 'success'],
  SUSPENDIDA: ['S', 'warning'],
  VENCIDA: ['V', 'danger'],
};

export default function PersonnelPage() {
  const [q, setQ] = React.useState('');
  const people = useQuery({
    queryKey: ['personnel'],
    queryFn: () => api<PersonRow[]>('/personnel'),
  });
  const matrix = useQuery({
    queryKey: ['personnel', 'matrix'],
    queryFn: () => api<Matrix>('/personnel/matrix'),
  });
  const term = q.trim().toLowerCase();
  const rows = (people.data ?? []).filter(
    (p) => !term || p.fullName.toLowerCase().includes(term) || p.email.toLowerCase().includes(term),
  );
  return (
    <RequirePermission code="personal:ver">
      <PageHeader
        title="Personal y competencias"
        description="Autorizaciones por método de ensayo y registro de formación del personal."
      />
      <Tabs defaultValue="personas">
        <TabsList className="mb-4">
          <TabsTrigger value="personas">Personas</TabsTrigger>
          <TabsTrigger value="matriz">Matriz de autorizaciones</TabsTrigger>
        </TabsList>
        <TabsContent value="personas">
          <Input
            className="mb-4 max-w-md"
            placeholder="Buscar por nombre o correo"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar personas"
          />
          <Card>
            <CardContent className="pt-4">
              {people.isLoading ? (
                <Skeleton className="h-32" />
              ) : (
                <MiniTable
                  rows={rows}
                  empty="Sin personal interno."
                  rowHref={(p) => `/personal/${p.id}`}
                  cols={[
                    ['Nombre', (p) => p.fullName],
                    ['Sucursales', (p) => p.branches.join(', ') || '—'],
                    [
                      'Métodos autorizados',
                      (p) =>
                        p.authorizedMethods.length ? (
                          <span className="flex flex-wrap gap-1">
                            {p.authorizedMethods.map((m) => (
                              <Badge key={m} tone="success">
                                {m}
                              </Badge>
                            ))}
                          </span>
                        ) : (
                          <span className="text-muted">Ninguno</span>
                        ),
                    ],
                    [
                      'Observadas',
                      (p) =>
                        p.expiredOrSuspended ? (
                          <Badge tone="warning">
                            {p.expiredOrSuspended} vencidas o suspendidas
                          </Badge>
                        ) : (
                          '—'
                        ),
                    ],
                    ['Formaciones', (p) => p.trainings],
                    ['Usuario', (p) => <StatusPill status={p.status} />],
                  ]}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="matriz">
          <Card>
            <CardContent className="pt-4">
              {!matrix.data ? (
                <Skeleton className="h-32" />
              ) : !matrix.data.people.length ? (
                <p className="py-4 text-sm text-muted">Aún no hay autorizaciones registradas.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-muted">
                        <th className="py-2 pr-4 text-left">Persona</th>
                        {matrix.data.methods.map((m) => (
                          <th key={m.id} className="px-2 py-2 text-center" title={m.name}>
                            {m.code}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.data.people.map((p) => (
                        <tr key={p.id} className="border-b border-border/60">
                          <td className="py-2 pr-4">
                            <Link
                              className="font-medium text-secondary hover:underline"
                              href={`/personal/${p.id}`}
                            >
                              {p.fullName}
                            </Link>
                          </td>
                          {matrix.data.methods.map((m) => {
                            const c = p.cells[m.id];
                            return (
                              <td key={m.id} className="px-2 py-2 text-center">
                                {c ? (
                                  <Badge tone={CELL[c]![1]} title={c.toLowerCase()}>
                                    {CELL[c]![0]}
                                  </Badge>
                                ) : (
                                  <span className="text-muted">·</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-xs text-muted">
                    ✓ vigente · S suspendida · V vencida. Sólo una autorización vigente habilita a
                    ejecutar el método.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </RequirePermission>
  );
}
