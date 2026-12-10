import { effectiveScope, type PermissionCode } from '@atylab/permissions';
import type { Prisma } from '../../generated/prisma/client';
import type { AuthUser } from '../../common/http/request-context';

/** Visibilidad de muestras según alcance: global, sucursales del usuario o recibidas por él. */
export function sampleScope(
  actor: AuthUser,
  code: PermissionCode = 'muestras:ver',
): Prisma.SampleWhereInput | null {
  const s = effectiveScope(actor.grants, code);
  if (!s) return null;
  if (s === 'global') return {};
  if (s === 'sucursal')
    return { OR: [{ branchId: { in: actor.branchIds } }, { receivedById: actor.id }] };
  return { receivedById: actor.id };
}

/** Visibilidad de ensayos: global, sucursal de la muestra, o asignados/ejecutados por el usuario. */
export function runScope(actor: AuthUser, code: PermissionCode): Prisma.TestRunWhereInput | null {
  const s = effectiveScope(actor.grants, code);
  if (!s) return null;
  if (s === 'global') return {};
  const own: Prisma.TestRunWhereInput[] = [{ assignedToId: actor.id }, { performedById: actor.id }];
  if (s === 'sucursal') return { OR: [...own, { sample: { branchId: { in: actor.branchIds } } }] };
  return { OR: own };
}

export const NONE = { id: { in: [] as string[] } };
