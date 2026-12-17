export type SignatureResult = 'VALIDA' | 'INVALIDA' | 'NO_CONCLUYENTE';
export type CheckStatus = 'OK' | 'FALLA' | 'NO_VERIFICADO';

export interface ValidationCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ValidationReport {
  result: SignatureResult;
  checks: ValidationCheck[];
  signer: { subject: string; issuer: string; serialNumber: string; validTo: string } | null;
  claimedSigningTime: string | null;
  signatureCount: number;
  validatedAt: string;
}

export interface ReportSignature {
  id: string;
  sequence: number;
  result: SignatureResult;
  sha256: string;
  baseSha256: string;
  certificateSubject: string | null;
  claimedSigningTime: string | null;
  validatedAt: string;
  createdAt: string;
  checks: ValidationReport;
  signer: { id: string; fullName: string };
}

export interface ReportSignaturesInfo {
  report: { id: string; code: string; revision: number; status: string };
  official: { sha256: string; signatures: number } | null;
  signatures: ReportSignature[];
  me: { canSign: boolean; approvedCertificates: number; signed: boolean };
}

export interface SignerCertificate {
  id: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprint: string;
  validFrom: string;
  validTo: string;
  status: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'REVOCADO';
  reason: string | null;
  reviewedAt: string | null;
  version: number;
  createdAt: string;
  user: { id: string; fullName: string };
  reviewedBy: { id: string; fullName: string } | null;
}

export interface TrustAnchor {
  id: string;
  name: string;
  fingerprint: string;
  subject: string;
  validFrom: string;
  validTo: string;
  active: boolean;
  version: number;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
}

export interface SignableReport {
  id: string;
  code: string;
  revision: number;
  title: string;
  issuedAt: string;
  workOrder: { folio: string; client: { legalName: string } };
  signatures: { sequence: number; result: SignatureResult; signer: { fullName: string } }[];
  signedByMe: boolean;
  pending: boolean;
}

export const RESULT_LABEL: Record<SignatureResult, string> = {
  VALIDA: 'Firma válida',
  INVALIDA: 'Firma inválida',
  NO_CONCLUYENTE: 'Validación no concluyente',
};
export const RESULT_TONE = {
  VALIDA: 'success',
  INVALIDA: 'danger',
  NO_CONCLUYENTE: 'warning',
} as const;

export const CERT_LABEL: Record<SignerCertificate['status'], string> = {
  PENDIENTE: 'Pendiente de aprobación',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
  REVOCADO: 'Revocado',
};
export const CERT_TONE = {
  PENDIENTE: 'warning',
  APROBADO: 'success',
  RECHAZADO: 'danger',
  REVOCADO: 'neutral',
} as const;

/** Nombre común (CN) de un sujeto X.509 "CN=…, O=…". */
export const commonName = (subject: string | null | undefined) =>
  subject ? (/(?:^|,\s*)CN=([^,]+)/.exec(subject)?.[1]?.trim() ?? subject) : '—';
