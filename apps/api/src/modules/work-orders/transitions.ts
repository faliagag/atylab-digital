import type { Action } from '@atylab/permissions';

export type WoStatus =
  | 'BORRADOR'
  | 'PENDIENTE_APROBACION'
  | 'APROBADA'
  | 'EN_EJECUCION'
  | 'EN_REVISION'
  | 'FINALIZADA'
  | 'CERRADA'
  | 'ANULADA';

export interface TransitionRule {
  action: Action;
  reasonRequired?: boolean;
}

/** Máquina de estados de la orden de trabajo: transición → permiso requerido sobre ordenes_trabajo. */
export const WO_TRANSITIONS: Record<WoStatus, Partial<Record<WoStatus, TransitionRule>>> = {
  BORRADOR: {
    PENDIENTE_APROBACION: { action: 'editar' },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  PENDIENTE_APROBACION: {
    APROBADA: { action: 'aprobar' },
    BORRADOR: { action: 'aprobar', reasonRequired: true },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  APROBADA: {
    EN_EJECUCION: { action: 'editar' },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  EN_EJECUCION: {
    EN_REVISION: { action: 'editar' },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  EN_REVISION: {
    EN_EJECUCION: { action: 'editar', reasonRequired: true },
    FINALIZADA: { action: 'aprobar' },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  FINALIZADA: {
    CERRADA: { action: 'aprobar' },
    ANULADA: { action: 'anular', reasonRequired: true },
  },
  CERRADA: {},
  ANULADA: {},
};

export function transitionRule(from: WoStatus, to: WoStatus): TransitionRule | undefined {
  return WO_TRANSITIONS[from][to];
}

export function allowedTargets(from: WoStatus): WoStatus[] {
  return Object.keys(WO_TRANSITIONS[from]) as WoStatus[];
}

/** Ítems que impiden el cierre: los que no están completados ni anulados. */
export function pendingItems<T extends { status: string }>(items: T[]): T[] {
  return items.filter((i) => i.status !== 'COMPLETADO' && i.status !== 'ANULADO');
}
