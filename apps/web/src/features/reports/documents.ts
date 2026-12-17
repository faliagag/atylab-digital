export const DOC_TYPE: Record<string, string> = {
  MANUAL: 'Manual',
  PROCEDIMIENTO: 'Procedimiento',
  INSTRUCTIVO: 'Instructivo',
  FORMULARIO: 'Formulario',
  REGISTRO: 'Registro',
  EXTERNO: 'Documento externo',
};

type Person = { id: string; fullName: string } | null;

export interface DocumentRow {
  id: string;
  code: string;
  title: string;
  type: string;
  area: string | null;
  active: boolean;
  reviewMonths: number | null;
  version: number;
  owner: Person;
  current: { id: string; number: number; effectiveAt: string | null } | null;
  pendingDrafts: number;
  reviewDue: string | null;
  reviewOverdue: boolean;
}

export interface DocumentDetail
  extends Omit<DocumentRow, 'current' | 'pendingDrafts' | 'reviewDue' | 'reviewOverdue'> {
  versions: {
    id: string;
    number: number;
    status: string;
    changeSummary: string;
    createdAt: string;
    approvedAt: string | null;
    effectiveAt: string | null;
    obsoletedAt: string | null;
    rejectReason: string | null;
    version: number;
    file: { originalName: string; size: number; sha256: string };
    createdBy: Person;
    approvedBy: Person;
  }[];
}
