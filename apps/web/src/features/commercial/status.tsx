import { Badge } from '@/components/ui/badge';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'primary';
const MAP: Record<string, [string, Tone]> = {
  // Cotizaciones
  BORRADOR: ['Borrador', 'neutral'],
  ENVIADA: ['Enviada', 'info'],
  APROBADA: ['Aprobada', 'success'],
  RECHAZADA: ['Rechazada', 'danger'],
  ANULADA: ['Anulada', 'danger'],
  CONVERTIDA: ['Convertida en OT', 'primary'],
  // OT
  PENDIENTE_APROBACION: ['Pendiente de aprobación', 'warning'],
  EN_EJECUCION: ['En ejecución', 'info'],
  EN_REVISION: ['En revisión', 'warning'],
  FINALIZADA: ['Finalizada', 'success'],
  CERRADA: ['Cerrada', 'primary'],
  // Ítems OT
  PENDIENTE: ['Pendiente', 'neutral'],
  EN_PROCESO: ['En proceso', 'info'],
  COMPLETADO: ['Completado', 'success'],
  ANULADO: ['Anulado', 'danger'],
  // Cobro
  EMITIDA: ['Emitida', 'info'],
  PAGADA_PARCIAL: ['Pago parcial', 'warning'],
  PAGADA: ['Pagada', 'success'],
  // Laboratorio
  RECIBIDA: ['Recibida', 'info'],
  EN_ENSAYO: ['En ensayo', 'warning'],
  ENSAYADA: ['Ensayada', 'success'],
  DESCARTADA: ['Descartada', 'neutral'],
  REGISTRADO: ['Por revisar', 'warning'],
  APROBADO: ['Aprobado', 'success'],
  RECHAZADO: ['Devuelto', 'danger'],
  VIGENTE: ['Vigente', 'success'],
  OBSOLETA: ['Obsoleta', 'neutral'],
  // Maestros
  ACTIVO: ['Activo', 'success'],
  INACTIVO: ['Inactivo', 'neutral'],
  PLANIFICADA: ['Planificada', 'neutral'],
  ACTIVA: ['Activa', 'success'],
  SUSPENDIDA: ['Suspendida', 'warning'],
  // Equipos y competencias
  OPERATIVO: ['Operativo', 'success'],
  FUERA_DE_SERVICIO: ['Fuera de servicio', 'danger'],
  DADO_DE_BAJA: ['Dado de baja', 'neutral'],
  REGISTRADA: ['Por aprobar', 'warning'],
  CONFORME: ['Conforme', 'success'],
  NO_CONFORME: ['No conforme', 'danger'],
  REVOCADA: ['Revocada', 'neutral'],
  VENCIDA: ['Vencida', 'danger'],
  PREVENTIVA: ['Preventiva', 'info'],
  CORRECTIVA: ['Correctiva', 'warning'],
  // Informes y documentos
  EMITIDO: ['Emitido', 'success'],
  REEMPLAZADO: ['Reemplazado', 'neutral'],
  // Calidad
  ABIERTA: ['Abierta', 'warning'],
  EN_TRATAMIENTO: ['En tratamiento', 'info'],
  IMPLEMENTADA: ['Implementada, por verificar', 'warning'],
  EFICAZ: ['Eficaz', 'success'],
  NO_EFICAZ: ['No eficaz', 'danger'],
  ABIERTO: ['Abierto', 'warning'],
  CERRADO: ['Cerrado', 'primary'],
  // Portal
  ACEPTADA: ['Aceptada', 'success'],
  TERMINADO: ['Terminado', 'success'],
};

export const STATUS_LABEL = (s: string) => MAP[s]?.[0] ?? s;

export function StatusPill({ status }: { status: string }) {
  const [label, tone] = MAP[status] ?? [status, 'neutral'];
  return <Badge tone={tone}>{label}</Badge>;
}
