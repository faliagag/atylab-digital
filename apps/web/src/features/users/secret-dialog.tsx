'use client';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';

/** Muestra una única vez una contraseña temporal. No se vuelve a poder consultar. */
export function SecretDialog({
  secret,
  email,
  onClose,
}: {
  secret: string | null;
  email?: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!secret} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Contraseña temporal"
        description="Se muestra una sola vez. Entréguela al usuario por un canal seguro; deberá cambiarla en su primer ingreso."
      >
        {email && (
          <p className="mb-2 text-sm text-muted">
            Usuario: <span className="font-medium text-foreground">{email}</span>
          </p>
        )}
        <div className="flex items-center gap-2 rounded-md border border-border bg-background p-3 font-mono text-lg tracking-wider">
          <span className="flex-1 select-all">{secret}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Copiar"
            onClick={async () => {
              await navigator.clipboard.writeText(secret ?? '');
              toast.success('Copiada al portapapeles');
            }}
          >
            <Copy />
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Entendido</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
