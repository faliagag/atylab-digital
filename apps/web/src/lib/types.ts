import type { GrantedPermission } from '@atylab/permissions';

export interface Me {
  id: string;
  email: string;
  fullName: string;
  rut: string | null;
  phone: string | null;
  position: string | null;
  type: 'INTERNO' | 'CLIENTE';
  organizationId: string;
  organization: { legalName: string; tradeName: string | null };
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  branches: { id: string; code: string; name: string }[];
  roles: { id: string; key: string; name: string }[];
  permissions: GrantedPermission[];
}

export type UserStatus = 'ACTIVO' | 'INACTIVO' | 'BLOQUEADO';

export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  rut: string | null;
  phone: string | null;
  position: string | null;
  type: 'INTERNO' | 'CLIENTE';
  status: UserStatus;
  organization: { id: string; legalName: string; kind: string };
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  temporarilyLocked: boolean;
  blockedReason: string | null;
  version: number;
  createdAt: string;
  roles: { id: string; key: string; name: string }[];
  branches: { id: string; code: string; name: string }[];
}

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isExternal: boolean;
  active: boolean;
  version: number;
  userCount: number;
  permissionCount: number;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  commune: string | null;
  city: string | null;
  region: string | null;
  phone: string | null;
  active: boolean;
  version: number;
  userCount: number;
}

export interface AuditLogRow {
  id: string;
  sequence: string;
  occurredAt: string;
  user: { id: string; fullName: string; email: string } | null;
  ip: string | null;
  module: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  result: 'EXITO' | 'FALLIDO' | 'DENEGADO';
  correlationId: string | null;
  hash: string;
}

export interface LoginEventRow {
  id: string;
  email: string;
  result: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}
