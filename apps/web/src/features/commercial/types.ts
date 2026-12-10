export interface Ref {
  id: string;
  legalName?: string;
  fullName?: string;
  name?: string;
  code?: string;
  folio?: string;
}

export interface ClientRow {
  id: string;
  rut: string;
  legalName: string;
  tradeName: string | null;
  businessActivity: string | null;
  address: string | null;
  commune: string | null;
  city: string | null;
  region: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  status: 'ACTIVO' | 'INACTIVO';
  version: number;
  _count?: { projects: number; quotations: number; workOrders: number; invoices?: number };
  contacts?: ContactRow[];
}

export interface ContactRow {
  id: string;
  fullName: string;
  position: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
  active: boolean;
}

export interface ServiceRow {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  description: string | null;
  estimatedDays: number | null;
  methodReference: string | null;
  status: 'ACTIVO' | 'INACTIVO';
  version: number;
  currentPrice?: string | null;
  prices?: { id: string; price: string; validFrom: string; createdAt: string }[];
}

export interface Line {
  id?: string;
  position: number;
  serviceId: string | null;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  discountPct?: string;
  lineTotal: string;
  status?: string;
}

export interface QuotationVersion {
  id: string;
  number: number;
  subtotal: string;
  discountTotal: string;
  net: string;
  taxRate: string;
  tax: string;
  total: string;
  conditions: string | null;
  notes: string | null;
  changeReason: string | null;
  createdAt: string;
  items: Line[];
}

export interface Quotation {
  id: string;
  folio: string;
  status: string;
  currentVersion: number;
  validUntil: string;
  sentAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  version: number;
  createdAt: string;
  net?: string | null;
  total?: string | null;
  client: { id: string; legalName: string; rut?: string };
  project: { id: string; code: string; name: string } | null;
  contact?: { id: string; fullName: string; email: string | null } | null;
  createdBy?: { id: string; fullName: string } | null;
  workOrder?: { id: string; folio: string; status: string } | null;
  versions?: QuotationVersion[];
}

export interface WorkOrder {
  id: string;
  folio: string;
  status: string;
  description: string | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  closedAt: string | null;
  closeExceptionReason: string | null;
  net: string;
  version: number;
  createdAt: string;
  client: { id: string; legalName: string; rut?: string };
  project: { id: string; code: string; name: string } | null;
  quotation?: { id: string; folio: string; currentVersion: number } | null;
  branch: { id: string; name: string; code?: string } | null;
  responsible: { id: string; fullName: string } | null;
  items?: Line[];
  history?: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    changedAt: string;
  }[];
  invoices?: { id: string; folio: string; status: string; total: string }[];
  allowedTransitions?: string[];
  _count?: { items: number };
}

export interface Invoice {
  id: string;
  folio: string;
  status: string;
  issueDate: string | null;
  dueDate: string | null;
  dteType: number | null;
  dteNumber: string | null;
  net: string;
  taxRate: string;
  tax: string;
  total: string;
  paid: string;
  notes: string | null;
  cancelReason: string | null;
  version: number;
  createdAt: string;
  client: { id: string; legalName: string; rut?: string };
  workOrder: { id: string; folio: string; status?: string } | null;
  items?: {
    id: string;
    position: number;
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  }[];
  allocations?: {
    id: string;
    amount: string;
    payment: {
      id: string;
      paidAt: string;
      method: string;
      reference: string | null;
      amount: string;
    };
  }[];
}

export interface Project {
  id: string;
  code: string;
  name: string;
  principal: string | null;
  contractor: string | null;
  address: string | null;
  commune: string | null;
  region: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  notes: string | null;
  version: number;
  client: { id: string; legalName: string; rut?: string };
  responsible: { id: string; fullName: string } | null;
  _count?: { workOrders: number; quotations: number };
  quotations?: { id: string; folio: string; status: string; createdAt: string }[];
  workOrders?: { id: string; folio: string; status: string; createdAt: string }[];
}
