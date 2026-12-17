export interface Fitness {
  apto: boolean;
  motivos: string[];
  calibrationId: string | null;
  calibrationDueAt: string | null;
  verificationDueAt: string | null;
}

export interface EquipmentRow {
  id: string;
  code: string;
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  measuringRange: string | null;
  resolution: string | null;
  location: string | null;
  status: string;
  statusReason: string | null;
  requiresCalibration: boolean;
  calibrationIntervalDays: number | null;
  requiresVerification: boolean;
  verificationIntervalDays: number | null;
  maintenanceIntervalDays: number | null;
  acceptanceCriteria: string | null;
  notes: string | null;
  version: number;
  branch: { id: string; name: string } | null;
  responsible: { id: string; fullName: string } | null;
  fitness: Fitness;
}

type Person = { id: string; fullName: string } | null;

export interface Calibration {
  id: string;
  certificateNumber: string;
  provider: string;
  calibratedAt: string;
  dueAt: string;
  result: string;
  evaluation: string | null;
  status: string;
  recordedBy: Person;
  recordedAt: string;
  approvedBy: Person;
  approvedAt: string | null;
  cancelReason: string | null;
  version: number;
}

export interface EquipmentDetail extends EquipmentRow {
  calibrations: Calibration[];
  verifications: {
    id: string;
    performedAt: string;
    nextDueAt: string | null;
    result: string;
    details: string;
    performedBy: Person;
  }[];
  maintenances: {
    id: string;
    type: string;
    performedAt: string;
    performedBy: string;
    description: string;
    nextDueAt: string | null;
    recordedBy: Person;
  }[];
  usage: {
    calibrationDueAt: string | null;
    testRun: {
      id: string;
      code: string;
      status: string;
      recordedAt: string | null;
      sample: { code: string };
    };
  }[];
  nextMaintenanceAt: string | null;
}

export interface DueItem {
  equipmentId: string;
  code: string;
  name: string;
  branch: string | null;
  responsible: string | null;
  kind: 'CALIBRACION' | 'VERIFICACION' | 'MANTENIMIENTO';
  dueAt: string | null;
  overdue: boolean;
}

export const DUE_KIND: Record<DueItem['kind'], string> = {
  CALIBRACION: 'Calibración',
  VERIFICACION: 'Verificación intermedia',
  MANTENIMIENTO: 'Mantenimiento',
};

export interface Authorization {
  id: string;
  status: string;
  basis: string;
  authorizedAt: string;
  validUntil: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  version: number;
  user: { id: string; fullName: string };
  method: { id: string; code: string; name: string };
  grantedBy: Person;
  revokedBy: Person;
}
