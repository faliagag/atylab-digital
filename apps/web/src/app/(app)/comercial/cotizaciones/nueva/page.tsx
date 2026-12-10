'use client';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { toastError } from '@/lib/errors';
import { PageHeader, RequirePermission } from '@/components/layout/app-shell';
import { BackLink } from '@/features/common/detail';
import { QuotationEditor } from '@/features/commercial/quotation-editor';
import type { Quotation } from '@/features/commercial/types';

export default function NewQuotationPage() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <RequirePermission code="comercial:crear">
      <BackLink href="/comercial">Comercial</BackLink>
      <PageHeader
        title="Nueva cotización"
        description="El folio ATY-COT se asigna al guardar. La cotización queda en borrador hasta marcarla como enviada."
      />
      <QuotationEditor
        onCancel={() => router.push('/comercial')}
        onSubmit={async (body) => {
          try {
            const q = await api<Quotation>('/quotations', { method: 'POST', body });
            toast.success(`Cotización ${q.folio} creada`);
            await qc.invalidateQueries({ queryKey: ['quotations'] });
            router.push(`/comercial/cotizaciones/${q.id}`);
          } catch (e) {
            toastError(e);
          }
        }}
      />
    </RequirePermission>
  );
}
