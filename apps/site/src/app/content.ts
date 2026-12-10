/**
 * Contenido institucional tomado del sitio vigente de ATYLAB (atylab.cl, consultado el
 * 10-12-2026). Cualquier cambio de textos, teléfonos o acreditaciones debe validarlo ATYLAB.
 */
export const INTRANET_URL = process.env.NEXT_PUBLIC_INTRANET_URL ?? 'https://app.atylab.cl';
// Hoy el webmail cuelga de www.atylab.cl/webmail (hosting actual). Si www pasa al VPS,
// definir aquí la dirección propia del webmail del proveedor de correo.
export const WEBMAIL_URL = process.env.NEXT_PUBLIC_WEBMAIL_URL ?? 'https://www.atylab.cl/webmail';

export const AREAS = [
  { le: 'LE 565', name: 'Mecánica de Suelos', icon: 'Mountain' },
  { le: 'LE 566', name: 'Hormigón y Mortero', icon: 'Building2' },
  { le: 'LE 567', name: 'Asfalto y Mezclas Asfálticas', icon: 'Route' },
  { le: 'LE 568', name: 'Elementos y Componentes', icon: 'Boxes' },
] as const;

export const SEDES = [
  {
    name: 'Sede Central — Talca',
    address: 'Cuatro Norte 160, Talca, Región del Maule',
    phones: [
      { label: '71 222 9536', tel: '+56712229536' },
      { label: '+56 9 7659 2599', tel: '+56976592599', wa: '56976592599' },
    ],
    email: 'contacto@atylab.cl',
  },
  {
    name: 'Linares',
    phones: [{ label: '+56 9 9309 2180', tel: '+56993092180', wa: '56993092180' }],
    email: 'linares@atylab.cl',
  },
  {
    name: 'San Fernando',
    phones: [{ label: '+56 9 6667 7812', tel: '+56966677812', wa: '56966677812' }],
    email: 'contactosanfernando@atylab.cl',
  },
] as const;

export const CORREOS = [
  { area: 'Administración', email: 'administracion@atylab.cl' },
  { area: 'Calidad', email: 'calidad@atylab.cl' },
  { area: 'Cobranzas', email: 'cobranzas@atylab.cl' },
] as const;
