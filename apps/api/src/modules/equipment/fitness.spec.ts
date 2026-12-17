import { describe, expect, it } from 'vitest';
import { addDays, chileToday, evaluateFitness } from './fitness';

const today = new Date('2026-12-17T00:00:00.000Z');
const base = {
  status: 'OPERATIVO' as const,
  requiresCalibration: true,
  requiresVerification: false,
};

describe('aptitud de equipos', () => {
  it('apto con calibración conforme vigente (vence hoy inclusive)', () => {
    const f = evaluateFitness(
      { ...base, lastCalibration: { id: 'c1', result: 'CONFORME', dueAt: today } },
      today,
    );
    expect(f.apto).toBe(true);
    expect(f.calibrationId).toBe('c1');
  });
  it('no apto sin calibración, vencida o no conforme', () => {
    expect(evaluateFitness(base, today).motivos).toEqual(['Sin calibración aprobada']);
    expect(
      evaluateFitness(
        { ...base, lastCalibration: { id: 'c', result: 'CONFORME', dueAt: addDays(today, -1) } },
        today,
      ).motivos,
    ).toEqual(['Calibración vencida el 16-12-2026']);
    expect(
      evaluateFitness(
        { ...base, lastCalibration: { id: 'c', result: 'NO_CONFORME', dueAt: addDays(today, 30) } },
        today,
      ).apto,
    ).toBe(false);
  });
  it('fuera de servicio o dado de baja nunca es apto', () => {
    const cal = { id: 'c', result: 'CONFORME' as const, dueAt: addDays(today, 30) };
    expect(
      evaluateFitness({ ...base, status: 'FUERA_DE_SERVICIO', lastCalibration: cal }, today).apto,
    ).toBe(false);
    expect(
      evaluateFitness({ ...base, status: 'DADO_DE_BAJA', lastCalibration: cal }, today).apto,
    ).toBe(false);
  });
  it('exige verificación intermedia vigente cuando corresponde', () => {
    const e = { ...base, requiresCalibration: false, requiresVerification: true };
    expect(evaluateFitness(e, today).motivos).toEqual(['Sin verificación intermedia']);
    expect(
      evaluateFitness(
        { ...e, lastVerification: { result: 'CONFORME', nextDueAt: addDays(today, -3) } },
        today,
      ).apto,
    ).toBe(false);
    expect(
      evaluateFitness(
        { ...e, lastVerification: { result: 'CONFORME', nextDueAt: addDays(today, 3) } },
        today,
      ).apto,
    ).toBe(true);
  });
  it('equipo sin requisitos metrológicos es apto si está operativo', () => {
    expect(evaluateFitness({ ...base, requiresCalibration: false }, today).apto).toBe(true);
  });
  it('fecha de hoy según hora de Chile', () => {
    // 02:00 UTC del 18 es todavía 17 en Chile (UTC-3)
    expect(chileToday(new Date('2026-12-18T02:00:00Z')).toISOString()).toBe(
      '2026-12-17T00:00:00.000Z',
    );
  });
});
