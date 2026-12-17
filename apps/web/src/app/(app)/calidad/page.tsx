'use client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ComplaintsTab } from '@/features/quality/complaints-tab';
import { ReviewsTab } from '@/features/quality/reviews-tab';
import { SummaryTab } from '@/features/quality/summary-tab';

const TABS = ['resumen', 'quejas', 'revision'] as const;

function QualityTabs() {
  const params = useSearchParams();
  const router = useRouter();
  const requested = params.get('tab');
  const tab = TABS.includes(requested as never) ? (requested as string) : 'resumen';
  return (
    <Tabs value={tab} onValueChange={(t) => router.replace(`/calidad?tab=${t}`)}>
      <TabsList className="mb-4">
        <TabsTrigger value="resumen">Resumen</TabsTrigger>
        <TabsTrigger value="quejas">Quejas</TabsTrigger>
        <TabsTrigger value="revision">Revisión por la dirección</TabsTrigger>
      </TabsList>
      <TabsContent value="resumen">
        <SummaryTab />
      </TabsContent>
      <TabsContent value="quejas">
        <ComplaintsTab />
      </TabsContent>
      <TabsContent value="revision">
        <ReviewsTab />
      </TabsContent>
    </Tabs>
  );
}

export default function QualityPage() {
  return (
    <RequirePermission code="calidad:ver">
      <PageHeader
        title="Calidad ISO/IEC 17025"
        description="Indicadores del sistema de gestión, quejas y revisión por la dirección."
      />
      <React.Suspense>
        <QualityTabs />
      </React.Suspense>
    </RequirePermission>
  );
}
