'use client';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChangePasswordForm } from '@/components/forms/change-password-form';

export default function ForcedChangePasswordPage() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-primary">Cambie su contraseña</h2>
        <p className="mt-1 text-sm text-muted">
          Por seguridad, debe reemplazar la contraseña temporal antes de continuar.
        </p>
      </div>
      <ChangePasswordForm
        onDone={async () => {
          toast.success('Contraseña actualizada');
          await qc.invalidateQueries({ queryKey: ['me'] });
          router.replace('/inicio');
        }}
      />
    </div>
  );
}
