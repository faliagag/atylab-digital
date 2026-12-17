export type PersonRef = { id: string; fullName: string } | null;

export interface NcRow {
  id: string;
  code: string;
  source: string;
  title: string;
  area: string | null;
  detectedAt: string;
  status: string;
  workSuspended: boolean;
  createdBy: PersonRef;
  actionsTotal: number;
  actionsOpen: number;
  actionsOverdue: number;
}

export interface CorrectiveAction {
  id: string;
  code: string;
  description: string;
  dueDate: string;
  status: string;
  implementationNote: string | null;
  implementedAt: string | null;
  verificationNote: string | null;
  verifiedAt: string | null;
  cancelReason: string | null;
  version: number;
  overdue?: boolean;
  responsible: { id: string; fullName: string };
  verifiedBy: PersonRef;
  createdBy: PersonRef;
  nonconformity: { id: string; code: string; title: string; status: string };
}

export interface NcDetail extends Omit<NcRow, 'actionsTotal' | 'actionsOpen' | 'actionsOverdue'> {
  description: string;
  containment: string | null;
  impact: string | null;
  rootCause: string | null;
  requiresCorrectiveAction: boolean | null;
  closeNote: string | null;
  closedAt: string | null;
  closedBy: PersonRef;
  cancelReason: string | null;
  createdAt: string;
  version: number;
  reports: {
    report: { id: string; code: string; revision: number; status: string; title: string };
  }[];
  actions: CorrectiveAction[];
  complaint: { id: string; code: string } | null;
  finding: {
    id: string;
    number: number;
    audit: { id: string; code: string; title: string };
  } | null;
}

export interface Complaint {
  id: string;
  code: string;
  complainantName: string;
  contact: string | null;
  channel: string;
  receivedAt: string;
  description: string;
  acknowledgedAt: string | null;
  investigation: string | null;
  outcome: 'PROCEDENTE' | 'NO_PROCEDENTE' | null;
  response: string | null;
  status: string;
  closedAt: string | null;
  createdAt: string;
  version: number;
  client: { id: string; legalName: string } | null;
  report?: { id: string; code: string; revision: number } | null;
  handler: PersonRef;
  closedBy?: PersonRef;
  createdBy?: PersonRef;
  nonconformity?: { id: string; code: string; status: string } | null;
}

export interface Risk {
  id: string;
  code: string;
  kind: 'RIESGO' | 'OPORTUNIDAD';
  category: string;
  title: string;
  description: string;
  likelihood: number;
  impact: number;
  score: number;
  treatment: string | null;
  residualLikelihood: number | null;
  residualImpact: number | null;
  residualScore: number | null;
  reviewDate: string | null;
  reviewOverdue: boolean;
  status: string;
  version: number;
  owner: PersonRef;
}

export interface AuditRow {
  id: string;
  code: string;
  title: string;
  area: string | null;
  plannedDate: string;
  status: string;
  leadAuditor: { id: string; fullName: string };
  auditee: PersonRef;
  _count: { findings: number };
}

export interface Finding {
  id: string;
  number: number;
  type: string;
  clause: string | null;
  description: string;
  evidence: string | null;
  createdAt: string;
  createdBy: PersonRef;
  nonconformity: { id: string; code: string; status: string } | null;
}

export interface AuditDetail extends Omit<AuditRow, '_count'> {
  scope: string;
  criteria: string;
  team: string | null;
  startedAt: string | null;
  conclusions: string | null;
  closedAt: string | null;
  closedBy: PersonRef;
  cancelReason: string | null;
  createdBy: PersonRef;
  version: number;
  findings: Finding[];
}

export interface Review {
  id: string;
  code: string;
  reviewDate: string;
  participants: string;
  inputs: string;
  outputs: string;
  indicators: Summary | null;
  status: 'BORRADOR' | 'APROBADA';
  approvedAt: string | null;
  approvedBy: PersonRef;
  createdBy: PersonRef;
  version: number;
}

export interface Summary {
  nonconformities: { open: number; closed: number; bySource: Record<string, number> };
  correctiveActions: { open: number; overdue: number };
  complaints: { open: number };
  risks: {
    open: number;
    reviewOverdue: number;
    top: {
      id: string;
      code: string;
      title: string;
      category: string;
      score: number;
      reviewDate: string | null;
    }[];
  };
  audits: {
    upcoming: { id: string; code: string; title: string; plannedDate: string; status: string }[];
  };
  lastReview: { id: string; code: string; reviewDate: string } | null;
  generatedAt: string;
}
