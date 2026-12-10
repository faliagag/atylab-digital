import { SCOPE_RANK, type PermissionCode, type Scope } from './catalog';

export interface GrantedPermission {
  code: string;
  scope: Scope;
}

/**
 * Resuelve el alcance efectivo de un permiso cuando el usuario tiene varios roles:
 * se toma el alcance más amplio. Devuelve null si el usuario no tiene el permiso.
 */
export function effectiveScope(grants: GrantedPermission[], code: PermissionCode): Scope | null {
  let best: Scope | null = null;
  for (const g of grants) {
    if (g.code !== code) continue;
    if (!best || SCOPE_RANK[g.scope] > SCOPE_RANK[best]) best = g.scope;
  }
  return best;
}

export function hasPermission(
  grants: GrantedPermission[],
  code: PermissionCode,
  minimumScope: Scope = 'propio',
): boolean {
  const scope = effectiveScope(grants, code);
  return scope !== null && SCOPE_RANK[scope] >= SCOPE_RANK[minimumScope];
}

/** Combina permisos de varios roles quedándose con el alcance más amplio de cada código. */
export function mergeGrants(grants: GrantedPermission[]): GrantedPermission[] {
  const map = new Map<string, Scope>();
  for (const g of grants) {
    const current = map.get(g.code);
    if (!current || SCOPE_RANK[g.scope] > SCOPE_RANK[current]) map.set(g.code, g.scope);
  }
  return [...map.entries()]
    .map(([code, scope]) => ({ code, scope }))
    .sort((a, b) => a.code.localeCompare(b.code));
}
