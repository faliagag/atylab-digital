import { MODULES, NAVIGATION, type ModuleKey } from '@atylab/permissions';

/** Módulos con pantallas operativas en esta versión. El resto se muestra deshabilitado con su fase. */
export const IMPLEMENTED_MODULES = new Set<ModuleKey>([
  'inicio',
  'administracion',
  'comercial',
  'clientes',
  'solicitudes',
  'obras',
  'ordenes_trabajo',
  'laboratorio',
  'muestras',
  'ensayos',
  'resultados',
  'equipos',
  'calibraciones',
  'personal',
  'informes',
  'firma',
  'calidad',
  'documentos',
  'auditorias',
  'no_conformidades',
  'acciones_correctivas',
  'riesgos',
  'finanzas',
  'reportes',
  'usuarios',
  'bitacora',
  'configuracion',
]);

export const MODULE_PHASE = Object.fromEntries(MODULES.map((m) => [m.key, m.phase])) as Record<
  ModuleKey,
  number
>;

export const NAV_BY_HREF = NAVIGATION;
