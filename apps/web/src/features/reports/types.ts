type Person = { id: string; fullName: string } | null;

export interface ReportRow {
  id: string;
  code: string;
  revision: number;
  status: string;
  title: string;
  createdAt: string;
  issuedAt: string | null;
  workOrder: { id: string; folio: string; client: { legalName: string } };
  preparedBy: Person;
  issuedBy: Person;
  _count: { runs: number };
}

export interface ReportDetail {
  id: string;
  code: string;
  revision: number;
  status: string;
  title: string;
  observations: string | null;
  verificationCode: string;
  sha256: string | null;
  preparedAt: string;
  issuedAt: string | null;
  revisionReason: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  version: number;
  workOrder: {
    id: string;
    folio: string;
    client: { id: string; legalName: string; rut: string | null };
    project: { id: string; name: string } | null;
  };
  preparedBy: Person;
  issuedBy: Person;
  cancelledBy: Person;
  supersedes: { id: string; code: string; revision: number; status: string } | null;
  supersededBy: { id: string; code: string; revision: number; status: string } | null;
  file: { id: string; size: number; sha256: string } | null;
  runs: {
    position: number;
    testRun: {
      id: string;
      code: string;
      sample: { code: string; description: string; clientReference: string | null };
      methodVersion: { number: number; method: { code: string; name: string } };
      results: {
        key: string;
        label: string;
        value: string;
        decimals: number;
        unit: string | null;
        reported: boolean;
      }[];
    };
  }[];
}

export interface Candidate {
  id: string;
  code: string;
  sample: { code: string; description: string; clientReference: string | null };
  method: { code: string; name: string };
  reviewedAt: string | null;
  reportedIn: string[];
}
