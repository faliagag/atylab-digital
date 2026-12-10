import type { ModuleKey } from './catalog';

export interface NavItem {
  key: ModuleKey;
  label: string;
  href: string;
  /** Nombre del ícono Lucide */
  icon: string;
  group: 'General' | 'Comercial' | 'Laboratorio' | 'Metrología' | 'Calidad' | 'Gestión' | 'Sistema';
}

/** Menú lateral (sección 5.3). Sólo se muestran los ítems para los que el usuario tiene permiso "ver". */
export const NAVIGATION: NavItem[] = [
  { key: 'inicio', label: 'Inicio', href: '/inicio', icon: 'LayoutDashboard', group: 'General' },
  {
    key: 'administracion',
    label: 'Administración',
    href: '/administracion',
    icon: 'Building2',
    group: 'General',
  },
  {
    key: 'comercial',
    label: 'Comercial',
    href: '/comercial',
    icon: 'Briefcase',
    group: 'Comercial',
  },
  { key: 'clientes', label: 'Clientes', href: '/clientes', icon: 'Users', group: 'Comercial' },
  { key: 'obras', label: 'Obras y proyectos', href: '/obras', icon: 'HardHat', group: 'Comercial' },
  {
    key: 'solicitudes',
    label: 'Solicitudes',
    href: '/solicitudes',
    icon: 'Inbox',
    group: 'Comercial',
  },
  {
    key: 'ordenes_trabajo',
    label: 'Órdenes de trabajo',
    href: '/ordenes-trabajo',
    icon: 'ClipboardList',
    group: 'Comercial',
  },
  {
    key: 'laboratorio',
    label: 'Laboratorio',
    href: '/laboratorio',
    icon: 'FlaskConical',
    group: 'Laboratorio',
  },
  { key: 'muestras', label: 'Muestras', href: '/muestras', icon: 'TestTube', group: 'Laboratorio' },
  { key: 'ensayos', label: 'Ensayos', href: '/ensayos', icon: 'Microscope', group: 'Laboratorio' },
  {
    key: 'resultados',
    label: 'Resultados',
    href: '/resultados',
    icon: 'Calculator',
    group: 'Laboratorio',
  },
  { key: 'informes', label: 'Informes', href: '/informes', icon: 'FileText', group: 'Laboratorio' },
  {
    key: 'firma',
    label: 'Firma electrónica',
    href: '/firma',
    icon: 'FileSignature',
    group: 'Laboratorio',
  },
  { key: 'equipos', label: 'Equipos', href: '/equipos', icon: 'Gauge', group: 'Metrología' },
  {
    key: 'calibraciones',
    label: 'Calibraciones',
    href: '/calibraciones',
    icon: 'Ruler',
    group: 'Metrología',
  },
  {
    key: 'personal',
    label: 'Personal y competencias',
    href: '/personal',
    icon: 'IdCard',
    group: 'Metrología',
  },
  {
    key: 'calidad',
    label: 'Calidad ISO 17025',
    href: '/calidad',
    icon: 'ShieldCheck',
    group: 'Calidad',
  },
  {
    key: 'documentos',
    label: 'Gestión documental',
    href: '/documentos',
    icon: 'FolderOpen',
    group: 'Calidad',
  },
  {
    key: 'auditorias',
    label: 'Auditorías',
    href: '/auditorias',
    icon: 'ClipboardCheck',
    group: 'Calidad',
  },
  {
    key: 'no_conformidades',
    label: 'No conformidades',
    href: '/no-conformidades',
    icon: 'AlertOctagon',
    group: 'Calidad',
  },
  {
    key: 'acciones_correctivas',
    label: 'Acciones correctivas',
    href: '/acciones-correctivas',
    icon: 'Wrench',
    group: 'Calidad',
  },
  { key: 'riesgos', label: 'Riesgos', href: '/riesgos', icon: 'TriangleAlert', group: 'Calidad' },
  { key: 'finanzas', label: 'Finanzas', href: '/finanzas', icon: 'Wallet', group: 'Gestión' },
  { key: 'reportes', label: 'Reportes', href: '/reportes', icon: 'BarChart3', group: 'Gestión' },
  {
    key: 'usuarios',
    label: 'Usuarios y permisos',
    href: '/usuarios',
    icon: 'UserCog',
    group: 'Sistema',
  },
  {
    key: 'bitacora',
    label: 'Bitácora de auditoría',
    href: '/bitacora',
    icon: 'ScrollText',
    group: 'Sistema',
  },
  {
    key: 'configuracion',
    label: 'Configuración',
    href: '/configuracion',
    icon: 'Settings',
    group: 'Sistema',
  },
];
