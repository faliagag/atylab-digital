import { Badge } from '@/components/ui/badge';
import type { UserRow } from '@/lib/types';

export function StatusBadge({ user }: { user: Pick<UserRow, 'status' | 'temporarilyLocked'> }) {
  if (user.status === 'BLOQUEADO') return <Badge tone="danger">Bloqueado</Badge>;
  if (user.status === 'INACTIVO') return <Badge>Inactivo</Badge>;
  if (user.temporarilyLocked) return <Badge tone="warning">Bloqueo temporal</Badge>;
  return <Badge tone="success">Activo</Badge>;
}
