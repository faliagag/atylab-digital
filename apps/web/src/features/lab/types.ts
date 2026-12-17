export interface InputDef {
  key: string;
  label: string;
  unit?: string | null;
  min?: string | null;
  max?: string | null;
  required?: boolean;
}
export interface OutputDef {
  key: string;
  label: string;
  unit?: string | null;
  formula: string;
  decimals: number;
  rounding?: 'HALF_UP' | 'HALF_EVEN';
  reported?: boolean;
}
export interface Definition {
  inputs: InputDef[];
  outputs: OutputDef[];
}

export interface SampleType {
  id: string;
  code: string;
  name: string;
  material: string;
  description: string | null;
  requirements: string | null;
  active: boolean;
  version: number;
}

export interface MethodVersion {
  id: string;
  number: number;
  status: 'BORRADOR' | 'VIGENTE' | 'OBSOLETA';
  definition: Definition;
  changeReason: string | null;
  createdAt: string;
  approvedAt: string | null;
  createdById: string | null;
  createdByName?: string | null;
  approvedByName?: string | null;
  _count?: { testRuns: number };
}

export interface TestMethod {
  id: string;
  code: string;
  name: string;
  area: string;
  normReference: string | null;
  description: string | null;
  active: boolean;
  version: number;
  currentVersion?: { id: string; number: number } | null;
  hasDraft?: boolean;
  versions?: MethodVersion[];
}

export interface ResultRow {
  id: string;
  key: string;
  label: string;
  unit: string | null;
  value: string;
  decimals: number;
  reported: boolean;
}

export interface TestRun {
  id: string;
  code: string;
  status: string;
  version: number;
  inputs: Record<string, string> | null;
  trace: { key: string; formula: string; raw: string; value: string }[] | null;
  conditions: string | null;
  observations: string | null;
  reviewNote: string | null;
  startedAt: string | null;
  recordedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  sample: {
    id: string;
    code: string;
    description?: string;
    clientReference?: string | null;
    status?: string;
    client: { id?: string; legalName: string };
    sampleType?: { name: string };
    workOrder?: { id: string; folio: string };
  };
  methodVersion: {
    id?: string;
    number: number;
    definition?: Definition;
    method: {
      id?: string;
      code: string;
      name: string;
      normReference?: string | null;
      area?: string;
    };
  };
  assignedTo: { id: string; fullName: string } | null;
  performedBy: { id: string; fullName: string } | null;
  reviewedBy?: { id: string; fullName: string } | null;
  results?: ResultRow[];
  equipmentUsed?: {
    calibrationDueAt: string | null;
    verificationDueAt: string | null;
    equipment: { id: string; code: string; name: string; category: string };
    calibration: { id: string; certificateNumber: string } | null;
  }[];
  supersedes?: { id: string; code: string } | null;
  supersededBy?: { id: string; code: string } | null;
}

export interface SampleEvent {
  id: string;
  type: string;
  location: string | null;
  notes: string | null;
  occurredAt: string;
  user: { fullName: string } | null;
}

export interface Sample {
  id: string;
  code: string;
  description: string;
  clientReference: string | null;
  quantity: string;
  unit: string;
  samplingDate: string | null;
  samplingLocation: string | null;
  sampledBy: string | null;
  deliveredBy: string | null;
  receivedAt: string;
  condition: 'ADECUADA' | 'CON_OBSERVACIONES' | 'NO_ADECUADA';
  conditionNotes: string | null;
  storageLocation: string | null;
  status: string;
  version: number;
  client: { id: string; legalName: string; rut?: string };
  workOrder: { id: string; folio: string; status?: string };
  workOrderItem?: { id: string; position: number; description: string } | null;
  project?: { id: string; code: string; name: string } | null;
  branch?: { id: string; name: string } | null;
  sampleType: { id: string; name: string; code?: string; material?: string };
  receivedBy?: { id: string; fullName: string };
  events?: SampleEvent[];
  testRuns?: TestRun[];
  _count?: { testRuns: number };
}

export const EVENT_LABEL: Record<string, string> = {
  RECEPCION: 'Recepción',
  TRASLADO: 'Traslado',
  INICIO_ENSAYO: 'Inicio de ensayos',
  FIN_ENSAYO: 'Fin de ensayos',
  ALMACENAMIENTO: 'Almacenamiento',
  DESCARTE: 'Descarte',
  ANULACION: 'Anulación',
  OBSERVACION: 'Observación',
};
export const CONDITION_LABEL = {
  ADECUADA: 'Adecuada',
  CON_OBSERVACIONES: 'Con observaciones',
  NO_ADECUADA: 'No adecuada',
} as const;
