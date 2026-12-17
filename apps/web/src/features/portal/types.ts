export interface PortalReport {
  id: string;
  code: string;
  revision: number;
  title: string;
  status: string;
  issuedAt: string | null;
  cancelReason: string | null;
  verificationCode: string;
  workOrder: { id: string; folio: string; project: { name: string } | null };
  _count: { signatures: number };
}

export interface PortalSummary {
  client: { legalName: string; rut: string };
  quotationsPending: number;
  workOrdersActive: number;
  reportsIssued: number;
  requestsOpen: number;
  latestReports: PortalReport[];
}

export interface PortalQuotation {
  id: string;
  folio: string;
  status: string;
  validUntil: string;
  sentAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  version: number;
  total: string | null;
  project: { name: string } | null;
}

export interface PortalQuotationDetail extends Omit<PortalQuotation, 'total'> {
  expired: boolean;
  contact: { fullName: string } | null;
  current: {
    number: number;
    net: string;
    taxRate: string;
    tax: string;
    total: string;
    subtotal: string;
    discountTotal: string;
    conditions: string | null;
    notes: string | null;
    items: {
      position: number;
      description: string;
      unit: string;
      quantity: string;
      unitPrice: string;
      discountPct: string;
      lineTotal: string;
    }[];
  };
}

export interface PortalWorkOrder {
  id: string;
  folio: string;
  status: string;
  description: string | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  createdAt: string;
  project: { name: string } | null;
  _count: { samples: number };
}

export interface PortalWorkOrderDetail extends Omit<PortalWorkOrder, '_count' | 'project'> {
  startedAt: string | null;
  finishedAt: string | null;
  project: { name: string; address: string | null; commune: string | null } | null;
  items: {
    position: number;
    description: string;
    unit: string;
    quantity: string;
    status: string;
  }[];
  samples: {
    id: string;
    code: string;
    description: string;
    clientReference: string | null;
    receivedAt: string;
    status: string;
    testRuns: { code: string; method: string; progress: 'TERMINADO' | 'EN_PROCESO' }[];
  }[];
  reports: PortalReport[];
}

export interface ServiceRequest {
  id: string;
  code: string;
  title: string;
  description: string;
  sampleEstimate: number | null;
  desiredDate: string | null;
  siteAddress: string | null;
  contactPhone: string | null;
  status: string;
  responseNote: string | null;
  reviewedAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  version: number;
  client: { id: string; legalName: string; rut: string };
  project: { id: string; code: string; name: string } | null;
  quotation: { id: string; folio: string; status: string } | null;
  createdBy: { id: string; fullName: string; email: string };
  reviewedBy: { id: string; fullName: string } | null;
}

export interface PortalComplaint {
  id: string;
  code: string;
  receivedAt: string;
  description: string;
  status: string;
  response: string | null;
  acknowledgedAt: string | null;
  report: { code: string; revision: number } | null;
}
