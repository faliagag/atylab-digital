import { allPermissions, type ModuleKey, type PermissionCode, type Scope } from './catalog';

export interface RoleGrant {
  code: PermissionCode;
  scope: Scope;
}

export interface BaseRole {
  key: string;
  name: string;
  description: string;
  /** Los roles de sistema no pueden eliminarse; sus permisos sí pueden ajustarse (salvo superadmin). */
  system: true;
  /** Rol destinado a usuarios externos (clientes). */
  external?: boolean;
  grants: RoleGrant[];
}

function g(scope: Scope, ...codes: PermissionCode[]): RoleGrant[] {
  return codes.map((code) => ({ code, scope }));
}

function moduleAll(module: ModuleKey, scope: Scope, exclude: string[] = []): RoleGrant[] {
  return allPermissions()
    .filter((p) => p.module === module && !exclude.includes(p.action))
    .map((p) => ({ code: p.code, scope }));
}

function viewOf(scope: Scope, ...modules: ModuleKey[]): RoleGrant[] {
  return modules.map((m) => ({ code: `${m}:ver` as PermissionCode, scope }));
}

const LAB_MODULES: ModuleKey[] = ['laboratorio', 'muestras', 'ensayos', 'resultados'];
const QUALITY_MODULES: ModuleKey[] = [
  'calidad',
  'auditorias',
  'no_conformidades',
  'acciones_correctivas',
  'riesgos',
];

/**
 * Roles iniciales exigidos por el requerimiento (sección 6.2).
 * Son una propuesta base: el Superadministrador puede ajustarlos desde la interfaz.
 */
export const BASE_ROLES: BaseRole[] = [
  {
    key: 'superadministrador',
    name: 'Superadministrador',
    description:
      'Administración total de la aplicación. No puede borrar ni alterar registros de auditoría, firma ni emisión.',
    system: true,
    // La firma es un acto personal del titular del certificado: no se otorga por administración.
    grants: allPermissions()
      .filter((p) => p.code !== 'firma:firmar')
      .map((p) => ({ code: p.code, scope: 'global' as Scope })),
  },
  {
    key: 'gerencia',
    name: 'Gerencia',
    description: 'Visión global de la operación, indicadores y aprobaciones gerenciales.',
    system: true,
    grants: [
      ...allPermissions()
        .filter((p) => ['ver', 'exportar', 'descargar'].includes(p.action))
        .map((p) => ({ code: p.code, scope: 'global' as Scope })),
      ...g('global', 'comercial:aprobar', 'finanzas:aprobar', 'calidad:aprobar'),
    ],
  },
  {
    key: 'administrador_general',
    name: 'Administrador general',
    description: 'Administración de usuarios, configuración y datos maestros administrativos.',
    system: true,
    grants: [
      ...moduleAll('usuarios', 'global'),
      ...moduleAll('configuracion', 'global'),
      ...moduleAll('administracion', 'global'),
      ...moduleAll('clientes', 'global'),
      ...moduleAll('obras', 'global'),
      ...g('global', 'bitacora:ver', 'inicio:ver'),
    ],
  },
  {
    key: 'jefe_laboratorio',
    name: 'Jefe de laboratorio',
    description: 'Planificación y supervisión técnica del laboratorio.',
    system: true,
    grants: [
      ...LAB_MODULES.flatMap((m) => moduleAll(m, 'global')),
      ...moduleAll('equipos', 'global'),
      ...moduleAll('calibraciones', 'global'),
      ...moduleAll('personal', 'global'),
      ...moduleAll('informes', 'global', ['anular']),
      ...viewOf(
        'global',
        'inicio',
        'clientes',
        'obras',
        'solicitudes',
        'ordenes_trabajo',
        'documentos',
        'reportes',
      ),
      ...g('global', 'ordenes_trabajo:editar'),
      // Reporta y trata trabajo no conforme; implementa las acciones que se le asignan.
      ...g('global', 'no_conformidades:ver', 'no_conformidades:crear', 'no_conformidades:editar'),
      ...g('propio', 'acciones_correctivas:ver', 'acciones_correctivas:editar'),
    ],
  },
  {
    key: 'laboratorista',
    name: 'Laboratorista',
    description: 'Recepción de muestras y ejecución de ensayos autorizados según competencias.',
    system: true,
    grants: [
      ...viewOf('sucursal', 'inicio', 'laboratorio', 'ordenes_trabajo', 'equipos', 'documentos'),
      ...g('sucursal', 'muestras:ver', 'muestras:crear', 'muestras:editar'),
      ...g('propio', 'ensayos:ver', 'resultados:ver', 'resultados:crear', 'resultados:editar'),
      // Puede reportar un trabajo no conforme y ve los que reportó.
      ...g('propio', 'no_conformidades:ver', 'no_conformidades:crear'),
      ...g('propio', 'acciones_correctivas:ver', 'acciones_correctivas:editar'),
    ],
  },
  {
    key: 'revisor_tecnico',
    name: 'Revisor técnico',
    description: 'Revisión independiente de datos, cálculos y evidencias de ensayos.',
    system: true,
    grants: [
      ...viewOf(
        'global',
        'inicio',
        'laboratorio',
        'muestras',
        'ensayos',
        'equipos',
        'calibraciones',
        'personal',
        'documentos',
      ),
      ...g('global', 'resultados:ver', 'resultados:aprobar', 'informes:ver'),
    ],
  },
  {
    key: 'aprobador_informes',
    name: 'Aprobador de informes',
    description: 'Aprobación técnica de informes antes de la firma.',
    system: true,
    grants: [
      ...viewOf('global', 'inicio', 'muestras', 'ensayos', 'resultados', 'documentos'),
      ...g('global', 'informes:ver', 'informes:aprobar', 'informes:descargar'),
    ],
  },
  {
    key: 'firmante',
    name: 'Firmante',
    description: 'Firma de informes con su propio certificado de firma electrónica avanzada.',
    system: true,
    grants: [
      ...viewOf('global', 'inicio', 'resultados'),
      ...g('global', 'informes:ver', 'informes:descargar'),
      ...g('propio', 'firma:ver', 'firma:firmar'),
    ],
  },
  {
    key: 'encargado_calidad',
    name: 'Encargado de calidad',
    description: 'Gestión del sistema de calidad ISO/IEC 17025.',
    system: true,
    grants: [
      ...QUALITY_MODULES.flatMap((m) => moduleAll(m, 'global')),
      ...moduleAll('documentos', 'global'),
      ...viewOf(
        'global',
        'inicio',
        'equipos',
        'calibraciones',
        'personal',
        'informes',
        'reportes',
        'bitacora',
      ),
    ],
  },
  {
    key: 'encargado_equipos',
    name: 'Encargado de equipos',
    description: 'Inventario, calibraciones, verificaciones y mantenimiento de equipos.',
    system: true,
    grants: [
      ...moduleAll('equipos', 'global'),
      ...moduleAll('calibraciones', 'global'),
      ...viewOf('global', 'inicio', 'documentos'),
    ],
  },
  {
    key: 'administracion_finanzas',
    name: 'Administración y finanzas',
    description: 'Facturación, pagos y cuentas por cobrar.',
    system: true,
    grants: [
      ...moduleAll('finanzas', 'global'),
      ...viewOf('global', 'inicio', 'clientes', 'comercial', 'ordenes_trabajo', 'reportes'),
      ...moduleAll('administracion', 'global', ['anular']),
    ],
  },
  {
    key: 'comercial',
    name: 'Comercial',
    description: 'Clientes, obras, solicitudes y cotizaciones.',
    system: true,
    grants: [
      ...moduleAll('clientes', 'global', ['anular']),
      ...moduleAll('obras', 'global', ['anular']),
      ...moduleAll('solicitudes', 'global', ['anular', 'aprobar']),
      ...moduleAll('comercial', 'global', ['anular', 'aprobar']),
      ...viewOf('global', 'inicio', 'ordenes_trabajo'),
    ],
  },
  {
    key: 'cliente',
    name: 'Cliente',
    description:
      'Usuario externo del portal de clientes. Acceso limitado a su propia organización.',
    system: true,
    external: true,
    grants: [
      ...viewOf('propio', 'solicitudes', 'comercial', 'ordenes_trabajo', 'muestras', 'informes'),
      ...g('propio', 'informes:descargar', 'comercial:aprobar'),
    ],
  },
  {
    key: 'auditor',
    name: 'Auditor',
    description: 'Acceso de sólo lectura para auditorías internas o externas.',
    system: true,
    grants: allPermissions()
      .filter((p) => p.action === 'ver' && p.module !== 'configuracion')
      .map((p) => ({ code: p.code, scope: 'global' as Scope })),
  },
];
