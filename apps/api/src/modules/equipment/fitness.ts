/**
 * Aptitud de un equipo para usarse en ensayos (ISO/IEC 17025, 6.4).
 * Se calcula siempre a partir de los registros; nunca es una bandera editable.
 */

export interface FitnessInput {
  status: 'OPERATIVO' | 'FUERA_DE_SERVICIO' | 'DADO_DE_BAJA';
  requiresCalibration: boolean;
  requiresVerification: boolean;
  /** Última calibración APROBADA (por fecha de calibración) */
  lastCalibration?: { id: string; result: 'CONFORME' | 'NO_CONFORME'; dueAt: Date } | null;
  /** Última verificación intermedia (por fecha de ejecución) */
  lastVerification?: { result: 'CONFORME' | 'NO_CONFORME'; nextDueAt: Date | null } | null;
}

export interface Fitness {
  apto: boolean;
  motivos: string[];
  calibrationId: string | null;
  calibrationDueAt: Date | null;
  verificationDueAt: Date | null;
}

/** Fecha de hoy en Chile como fecha calendario (medianoche UTC), comparable con columnas DATE. */
export function chileToday(now = new Date()): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

const fmt = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('-');

/** Un vencimiento es válido hasta el mismo día de vencimiento, inclusive. */
export function evaluateFitness(e: FitnessInput, today: Date): Fitness {
  const motivos: string[] = [];
  if (e.status === 'DADO_DE_BAJA') motivos.push('Equipo dado de baja');
  if (e.status === 'FUERA_DE_SERVICIO') motivos.push('Equipo fuera de servicio');
  const cal = e.lastCalibration ?? null;
  if (e.requiresCalibration) {
    if (!cal) motivos.push('Sin calibración aprobada');
    else if (cal.result !== 'CONFORME') motivos.push('Última calibración no conforme');
    else if (cal.dueAt < today) motivos.push(`Calibración vencida el ${fmt(cal.dueAt)}`);
  }
  const ver = e.lastVerification ?? null;
  if (e.requiresVerification) {
    if (!ver) motivos.push('Sin verificación intermedia');
    else if (ver.result !== 'CONFORME') motivos.push('Última verificación no conforme');
    else if (ver.nextDueAt && ver.nextDueAt < today)
      motivos.push(`Verificación vencida el ${fmt(ver.nextDueAt)}`);
  }
  return {
    apto: motivos.length === 0,
    motivos,
    calibrationId: e.requiresCalibration && cal ? cal.id : null,
    calibrationDueAt: e.requiresCalibration && cal ? cal.dueAt : null,
    verificationDueAt: e.requiresVerification && ver ? ver.nextDueAt : null,
  };
}
