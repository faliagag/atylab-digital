import { describe, expect, it } from 'vitest';
import {
  allPermissions,
  BASE_ROLES,
  effectiveScope,
  hasPermission,
  isValidPermission,
  mergeGrants,
  MODULES,
  NAVIGATION,
} from './index';

describe('Catálogo de permisos', () => {
  it('no tiene códigos duplicados', () => {
    const codes = allPermissions().map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('incluye los 14 roles base exigidos', () => {
    expect(BASE_ROLES).toHaveLength(14);
    expect(BASE_ROLES.map((r) => r.name)).toEqual([
      'Superadministrador',
      'Gerencia',
      'Administrador general',
      'Jefe de laboratorio',
      'Laboratorista',
      'Revisor técnico',
      'Aprobador de informes',
      'Firmante',
      'Encargado de calidad',
      'Encargado de equipos',
      'Administración y finanzas',
      'Comercial',
      'Cliente',
      'Auditor',
    ]);
  });
  it('todos los permisos de los roles base existen en el catálogo', () => {
    for (const role of BASE_ROLES)
      for (const g of role.grants)
        expect(isValidPermission(g.code), `${role.key} ${g.code}`).toBe(true);
  });
  it('cada ítem del menú corresponde a un módulo del catálogo', () => {
    const keys = new Set(MODULES.map((m) => m.key));
    for (const item of NAVIGATION) expect(keys.has(item.key)).toBe(true);
  });
  it('el rol Cliente no tiene permisos globales ni de administración', () => {
    const cliente = BASE_ROLES.find((r) => r.key === 'cliente')!;
    expect(cliente.grants.every((g) => g.scope === 'propio')).toBe(true);
    expect(cliente.grants.some((g) => g.code.startsWith('usuarios:'))).toBe(false);
  });
  it('el Auditor es de sólo lectura', () => {
    const auditor = BASE_ROLES.find((r) => r.key === 'auditor')!;
    expect(auditor.grants.every((g) => g.code.endsWith(':ver'))).toBe(true);
  });
  it('sólo el rol Firmante puede firmar (ni siquiera el Superadministrador)', () => {
    const signers = BASE_ROLES.filter((r) => r.grants.some((g) => g.code === 'firma:firmar')).map(
      (r) => r.key,
    );
    expect(signers.sort()).toEqual(['firmante']);
  });
});

describe('Evaluación de permisos', () => {
  const grants = [
    { code: 'muestras:ver', scope: 'propio' as const },
    { code: 'muestras:ver', scope: 'sucursal' as const },
    { code: 'resultados:crear', scope: 'propio' as const },
  ];
  it('toma el alcance más amplio entre roles', () => {
    expect(effectiveScope(grants, 'muestras:ver')).toBe('sucursal');
    expect(mergeGrants(grants)).toHaveLength(2);
  });
  it('respeta el alcance mínimo requerido', () => {
    expect(hasPermission(grants, 'muestras:ver', 'sucursal')).toBe(true);
    expect(hasPermission(grants, 'muestras:ver', 'global')).toBe(false);
    expect(hasPermission(grants, 'usuarios:crear')).toBe(false);
  });
});
