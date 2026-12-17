import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

const text = (max: number, min = 3) => [Trim(), IsString(), MinLength(min), MaxLength(max)];
const optText = (max: number) => [IsOptional(), TrimToNull(), IsString(), MaxLength(max)];
const apply =
  (...ds: PropertyDecorator[]): PropertyDecorator =>
  (t, k) =>
    ds.forEach((d) => d(t, k));

export class VersionDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
}
export class ReasonDto extends VersionDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique el motivo (al menos 5 caracteres)' })
  @MaxLength(1000)
  reason: string;
}

// ───────────── No conformidades ─────────────

export const NC_SOURCES = [
  'TRABAJO_NO_CONFORME',
  'QUEJA',
  'AUDITORIA_INTERNA',
  'AUDITORIA_EXTERNA',
  'CONTROL_CALIDAD',
  'OTRO',
] as const;
export const NC_STATUSES = ['ABIERTA', 'EN_TRATAMIENTO', 'CERRADA', 'ANULADA'] as const;

export class NcQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: NC_STATUSES }) @IsOptional() @IsIn(NC_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: NC_SOURCES }) @IsOptional() @IsIn(NC_SOURCES) source?: string;
}

export class NcDto {
  @ApiProperty({ enum: NC_SOURCES }) @IsIn(NC_SOURCES) source: (typeof NC_SOURCES)[number];
  @ApiProperty() @apply(...text(200, 5)) title: string;
  @ApiProperty() @apply(...text(4000, 10)) description: string;
  @ApiPropertyOptional() @apply(...optText(80)) area?: string | null;
  @ApiProperty({ example: '2026-12-17' }) @IsISO8601({ strict: true }) detectedAt: string;
  @ApiPropertyOptional() @apply(...optText(4000)) containment?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() workSuspended?: boolean;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  reportIds?: string[];
}

/** Tratamiento: contención, evaluación de impacto, causa raíz y necesidad de acción correctiva. */
export class NcTreatDto extends VersionDto {
  @ApiPropertyOptional() @apply(...optText(4000)) containment?: string | null;
  @ApiPropertyOptional() @apply(...optText(4000)) impact?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() workSuspended?: boolean;
  @ApiPropertyOptional() @apply(...optText(4000)) rootCause?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requiresCorrectiveAction?: boolean;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  reportIds?: string[];
}

export class NcCloseDto extends VersionDto {
  @ApiProperty() @apply(...text(2000, 5)) closeNote: string;
}

// ───────────── Acciones correctivas ─────────────

export const CA_STATUSES = ['PENDIENTE', 'IMPLEMENTADA', 'EFICAZ', 'NO_EFICAZ', 'ANULADA'] as const;

export class CaQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: CA_STATUSES }) @IsOptional() @IsIn(CA_STATUSES) status?: string;
  @ApiPropertyOptional({ description: 'true: sólo vencidas' })
  @IsOptional()
  @IsIn(['true', 'false'])
  overdue?: string;
  @ApiPropertyOptional({ description: 'true: sólo las mías' })
  @IsOptional()
  @IsIn(['true', 'false'])
  mine?: string;
}

export class CaDto {
  @ApiProperty() @apply(...text(2000, 5)) description: string;
  @ApiProperty() @IsUUID() responsibleId: string;
  @ApiProperty({ example: '2027-01-31' }) @IsISO8601({ strict: true }) dueDate: string;
}

export class CaImplementDto extends VersionDto {
  @ApiProperty({ description: 'Qué se hizo y dónde está la evidencia' })
  @apply(...text(2000, 5))
  implementationNote: string;
}

export class CaVerifyDto extends VersionDto {
  @ApiProperty({ description: '¿La acción eliminó la causa?' }) @IsBoolean() effective: boolean;
  @ApiProperty() @apply(...text(2000, 5)) verificationNote: string;
}

// ───────────── Quejas ─────────────

export const COMPLAINT_STATUSES = ['RECIBIDA', 'EN_TRATAMIENTO', 'CERRADA'] as const;

export class ComplaintQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: COMPLAINT_STATUSES })
  @IsOptional()
  @IsIn(COMPLAINT_STATUSES)
  status?: string;
}

export class ComplaintDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string | null;
  @ApiProperty() @apply(...text(160)) complainantName: string;
  @ApiPropertyOptional() @apply(...optText(200)) contact?: string | null;
  @ApiProperty({ example: 'Correo' }) @apply(...text(60, 2)) channel: string;
  @ApiProperty({ example: '2026-12-17' }) @IsISO8601({ strict: true }) receivedAt: string;
  @ApiProperty() @apply(...text(4000, 10)) description: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() reportId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() handlerId?: string | null;
}

export class ComplaintTreatDto extends VersionDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() handlerId?: string | null;
  @ApiPropertyOptional({ description: 'Fecha del acuse de recibo al reclamante' })
  @IsOptional()
  @IsISO8601({ strict: true })
  acknowledgedAt?: string | null;
  @ApiPropertyOptional() @apply(...optText(4000)) investigation?: string | null;
  @ApiPropertyOptional({ enum: ['PROCEDENTE', 'NO_PROCEDENTE'] })
  @IsOptional()
  @IsIn(['PROCEDENTE', 'NO_PROCEDENTE'])
  outcome?: 'PROCEDENTE' | 'NO_PROCEDENTE' | null;
  @ApiPropertyOptional() @apply(...optText(4000)) response?: string | null;
}

// ───────────── Riesgos ─────────────

export const RISK_KINDS = ['RIESGO', 'OPORTUNIDAD'] as const;
export const RISK_CATEGORIES = [
  'IMPARCIALIDAD',
  'CONFIDENCIALIDAD',
  'TECNICO',
  'OPERACIONAL',
  'LEGAL',
  'OTRO',
] as const;
export const RISK_STATUSES = ['ABIERTO', 'EN_TRATAMIENTO', 'CERRADO'] as const;

export class RiskQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: RISK_STATUSES }) @IsOptional() @IsIn(RISK_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: RISK_CATEGORIES })
  @IsOptional()
  @IsIn(RISK_CATEGORIES)
  category?: string;
  @ApiPropertyOptional({ enum: RISK_KINDS }) @IsOptional() @IsIn(RISK_KINDS) kind?: string;
}

const scale = () => [IsInt(), Min(1), Max(5)];
export class RiskDto {
  @ApiProperty({ enum: RISK_KINDS }) @IsIn(RISK_KINDS) kind: (typeof RISK_KINDS)[number];
  @ApiProperty({ enum: RISK_CATEGORIES })
  @IsIn(RISK_CATEGORIES)
  category: (typeof RISK_CATEGORIES)[number];
  @ApiProperty() @apply(...text(200, 5)) title: string;
  @ApiProperty() @apply(...text(4000, 10)) description: string;
  @ApiProperty({ minimum: 1, maximum: 5 }) @apply(...scale()) likelihood: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) @apply(...scale()) impact: number;
  @ApiPropertyOptional() @apply(...optText(4000)) treatment?: string | null;
  @ApiPropertyOptional() @IsOptional() @apply(...scale()) residualLikelihood?: number | null;
  @ApiPropertyOptional() @IsOptional() @apply(...scale()) residualImpact?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) reviewDate?: string | null;
  @ApiPropertyOptional({ enum: RISK_STATUSES })
  @IsOptional()
  @IsIn(RISK_STATUSES)
  status?: (typeof RISK_STATUSES)[number];
}
export class UpdateRiskDto extends PartialType(RiskDto) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

// ───────────── Auditorías internas ─────────────

export const AUDIT_STATUSES = ['PLANIFICADA', 'EN_EJECUCION', 'CERRADA', 'ANULADA'] as const;
export const FINDING_TYPES = ['NO_CONFORMIDAD', 'OBSERVACION', 'OPORTUNIDAD_MEJORA'] as const;

export class AuditQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: AUDIT_STATUSES })
  @IsOptional()
  @IsIn(AUDIT_STATUSES)
  status?: string;
}

export class AuditDto {
  @ApiProperty() @apply(...text(200, 5)) title: string;
  @ApiProperty() @apply(...text(2000, 5)) scope: string;
  @ApiProperty({ description: 'Criterios (p. ej. cláusulas de la norma, procedimientos)' })
  @apply(...text(1000, 3))
  criteria: string;
  @ApiPropertyOptional() @apply(...optText(80)) area?: string | null;
  @ApiProperty({ example: '2027-02-15' }) @IsISO8601({ strict: true }) plannedDate: string;
  @ApiProperty() @IsUUID() leadAuditorId: string;
  @ApiPropertyOptional({ description: 'Responsable del área auditada' })
  @IsOptional()
  @IsUUID()
  auditeeId?: string | null;
  @ApiPropertyOptional() @apply(...optText(500)) team?: string | null;
}
export class UpdateAuditDto extends PartialType(AuditDto) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class FindingDto {
  @ApiProperty({ enum: FINDING_TYPES }) @IsIn(FINDING_TYPES) type: (typeof FINDING_TYPES)[number];
  @ApiPropertyOptional({ example: '6.4' }) @apply(...optText(60)) clause?: string | null;
  @ApiProperty() @apply(...text(4000, 10)) description: string;
  @ApiPropertyOptional() @apply(...optText(4000)) evidence?: string | null;
}

export class AuditCloseDto extends VersionDto {
  @ApiProperty() @apply(...text(4000, 10)) conclusions: string;
}

// ───────────── Revisión por la dirección ─────────────

export class ReviewDto {
  @ApiProperty({ example: '2027-03-01' }) @IsISO8601({ strict: true }) reviewDate: string;
  @ApiProperty() @apply(...text(1000, 3)) participants: string;
  @ApiProperty({ description: 'Entradas revisadas (§8.9.2)' })
  @apply(...text(8000, 10))
  inputs: string;
  @ApiProperty({ description: 'Decisiones y acciones (§8.9.3)' })
  @apply(...text(8000, 10))
  outputs: string;
}
export class UpdateReviewDto extends PartialType(ReviewDto) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}
