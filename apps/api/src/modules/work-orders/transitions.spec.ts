import { allowedTargets, pendingItems, transitionRule } from './transitions';

describe('máquina de estados de OT', () => {
  it('permite el flujo normal', () => {
    expect(transitionRule('BORRADOR', 'PENDIENTE_APROBACION')?.action).toBe('editar');
    expect(transitionRule('PENDIENTE_APROBACION', 'APROBADA')?.action).toBe('aprobar');
    expect(transitionRule('EN_REVISION', 'FINALIZADA')?.action).toBe('aprobar');
    expect(transitionRule('FINALIZADA', 'CERRADA')?.action).toBe('aprobar');
  });
  it('rechaza saltos y estados terminales', () => {
    expect(transitionRule('BORRADOR', 'EN_EJECUCION')).toBeUndefined();
    expect(transitionRule('APROBADA', 'CERRADA')).toBeUndefined();
    expect(allowedTargets('CERRADA')).toEqual([]);
    expect(allowedTargets('ANULADA')).toEqual([]);
  });
  it('exige motivo al anular y al devolver a ejecución', () => {
    expect(transitionRule('EN_EJECUCION', 'ANULADA')?.reasonRequired).toBe(true);
    expect(transitionRule('EN_REVISION', 'EN_EJECUCION')?.reasonRequired).toBe(true);
  });
  it('detecta ítems pendientes para el cierre', () => {
    expect(pendingItems([{ status: 'COMPLETADO' }, { status: 'ANULADO' }])).toHaveLength(0);
    expect(pendingItems([{ status: 'COMPLETADO' }, { status: 'EN_PROCESO' }])).toHaveLength(1);
  });
});
