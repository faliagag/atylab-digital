export interface Period {
  from: string;
  to: string;
  months: string[];
}
export interface Operations {
  period: Period;
  monthly: { month: string; samples: number; testsApproved: number; reportsIssued: number }[];
  totals: { samples: number; testsApproved: number; reportsIssued: number };
  turnaround: {
    reports: number;
    averageDays: number | null;
    medianDays: number | null;
    p90Days: number | null;
  };
  backlog: Record<'PENDIENTE' | 'EN_PROCESO' | 'REGISTRADO' | 'RECHAZADO', number>;
  topMethods: { code: string; name: string; tests: number }[];
}
export interface Commercial {
  period: Period;
  monthly: { month: string; quotationsSent: number; approvedAmount: number }[];
  quotations: {
    sent: number;
    approved: number;
    rejected: number;
    approvedAmount: number;
    winRate: number | null;
  };
  topClients: { id: string; legalName: string; invoiced: number; documents: number }[];
  requests: Record<string, number>;
}
export interface Finance {
  period: Period;
  monthly: { month: string; invoiced: number; collected: number }[];
  totals: { invoiced: number; collected: number };
  receivables: {
    asOf: string;
    buckets: Record<string, number>;
    topDebtors: { clientId: string; legalName: string; balance: number; documents: number }[];
  };
}
export interface Quality {
  period: Period;
  monthly: { month: string; ncOpened: number; ncClosed: number; complaints: number }[];
  totals: { ncOpened: number; ncClosed: number; complaints: number };
  ncBySource: { source: string; count: number }[];
  correctiveActions: { verified: number; onTimePct: number | null; effectivePct: number | null };
  complaintCloseDays: { closed: number; medianDays: number | null };
}
