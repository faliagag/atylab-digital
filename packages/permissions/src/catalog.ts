/**
 * Catálogo central de permisos de ATYLAB DIGITAL.
 *
 * Un permiso se compone de MÓDULO + ACCIÓN y se asigna a un rol con un ALCANCE.
 * El backend valida siempre estos permisos (guard RBAC); el frontend sólo los usa
 * para ocultar opciones que el usuario no puede ejecutar.
 */

export const ACTIONS = {
  ver: 'Ver',
  crear: 'Crear',
  editar: 'Editar',
  anular: 'Eliminar o anular',
  aprobar: 'Aprobar',
  firmar: 'Firmar',
  descargar: 'Descargar',
  exportar: 'Exportar',
  administrar: 'Administrar',
} as const;
export type Action = keyof typeof ACTIONS;

/**
 * Alcance del permiso:
 * - propio: sólo registros creados o asignados al usuario.
 * - sucursal: registros de las sucursales del usuario.
 * - global: todos los registros de la organización ATYLAB.
 * Los usuarios de tipo CLIENTE están además restringidos siempre a su propia organización.
 */
export const SCOPES = { propio: 'Propio', sucursal: 'Sucursal', global: 'Global' } as const;
export type Scope = keyof typeof SCOPES;
export const SCOPE_RANK: Record<Scope, number> = { propio: 1, sucursal: 2, global: 3 };

export interface ModuleDefinition {
  key: string;
  label: string;
  actions: readonly Action[];
  /** Fase del plan de desarrollo en que el módulo queda operativo. */
  phase: number;
}

const CRUD: readonly Action[] = ['ver', 'crear', 'editar', 'anular', 'exportar'];

export const MODULES = [
  { key: 'inicio', label: 'Inicio', actions: ['ver'], phase: 1 },
  { key: 'administracion', label: 'Administración', actions: [...CRUD, 'administrar'], phase: 2 },
  { key: 'comercial', label: 'Comercial', actions: [...CRUD, 'aprobar', 'descargar'], phase: 2 },
  { key: 'clientes', label: 'Clientes', actions: CRUD, phase: 2 },
  { key: 'obras', label: 'Obras y proyectos', actions: CRUD, phase: 2 },
  { key: 'solicitudes', label: 'Solicitudes', actions: [...CRUD, 'aprobar'], phase: 2 },
  { key: 'ordenes_trabajo', label: 'Órdenes de trabajo', actions: [...CRUD, 'aprobar'], phase: 2 },
  { key: 'laboratorio', label: 'Laboratorio', actions: ['ver', 'administrar'], phase: 3 },
  { key: 'muestras', label: 'Muestras', actions: [...CRUD, 'aprobar'], phase: 3 },
  { key: 'ensayos', label: 'Ensayos', actions: [...CRUD, 'aprobar', 'administrar'], phase: 3 },
  { key: 'resultados', label: 'Resultados', actions: [...CRUD, 'aprobar'], phase: 3 },
  { key: 'informes', label: 'Informes', actions: [...CRUD, 'aprobar', 'descargar'], phase: 5 },
  { key: 'firma', label: 'Firma electrónica', actions: ['ver', 'firmar', 'administrar'], phase: 6 },
  { key: 'equipos', label: 'Equipos', actions: [...CRUD, 'aprobar'], phase: 4 },
  { key: 'calibraciones', label: 'Calibraciones', actions: [...CRUD, 'aprobar'], phase: 4 },
  { key: 'personal', label: 'Personal y competencias', actions: [...CRUD, 'aprobar'], phase: 4 },
  { key: 'calidad', label: 'Calidad ISO 17025', actions: [...CRUD, 'aprobar'], phase: 7 },
  {
    key: 'documentos',
    label: 'Gestión documental',
    actions: [...CRUD, 'aprobar', 'descargar'],
    phase: 5,
  },
  { key: 'auditorias', label: 'Auditorías', actions: [...CRUD, 'aprobar'], phase: 7 },
  { key: 'no_conformidades', label: 'No conformidades', actions: [...CRUD, 'aprobar'], phase: 7 },
  {
    key: 'acciones_correctivas',
    label: 'Acciones correctivas',
    actions: [...CRUD, 'aprobar'],
    phase: 7,
  },
  { key: 'riesgos', label: 'Riesgos', actions: [...CRUD, 'aprobar'], phase: 7 },
  { key: 'finanzas', label: 'Finanzas', actions: [...CRUD, 'aprobar', 'descargar'], phase: 2 },
  { key: 'reportes', label: 'Reportes', actions: ['ver', 'exportar'], phase: 9 },
  {
    key: 'usuarios',
    label: 'Usuarios y permisos',
    actions: ['ver', 'crear', 'editar', 'anular', 'administrar'],
    phase: 1,
  },
  { key: 'bitacora', label: 'Bitácora de auditoría', actions: ['ver', 'exportar'], phase: 1 },
  {
    key: 'configuracion',
    label: 'Configuración',
    actions: ['ver', 'editar', 'administrar'],
    phase: 1,
  },
] as const satisfies readonly ModuleDefinition[];

export type ModuleKey = (typeof MODULES)[number]['key'];

export type PermissionCode = `${ModuleKey}:${Action}`;

export function permissionCode(module: ModuleKey, action: Action): PermissionCode {
  return `${module}:${action}`;
}

/** Lista plana de todos los permisos válidos del sistema. */
export function allPermissions(): {
  code: PermissionCode;
  module: ModuleKey;
  action: Action;
  description: string;
}[] {
  return MODULES.flatMap((m) =>
    m.actions.map((a) => ({
      code: permissionCode(m.key, a),
      module: m.key,
      action: a,
      description: `${ACTIONS[a]} — ${m.label}`,
    })),
  );
}

export function isValidPermission(code: string): code is PermissionCode {
  return allPermissions().some((p) => p.code === code);
}
