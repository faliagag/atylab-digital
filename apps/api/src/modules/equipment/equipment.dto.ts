import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

const DATE = { strict: true } as const;
const DATE_MSG = { message: 'Fecha con formato AAAA-MM-DD' };

export class EquipmentDto {
  @ApiProperty({ example: 'BAL-001', description: 'Código interno de inventario' })
  @Matches(/^[A-Z0-9][A-Z0-9.\-/]{1,29}$/, {
    message: 'Código: mayúsculas, números, punto, guion o barra (2 a 30)',
  })
  code: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) name: string;
  @ApiProperty({ example: 'Balanza' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  category: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) brand?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) model?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) serialNumber?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) measuringRange?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) resolution?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(120) location?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() responsibleId?: string | null;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() requiresCalibration?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) calibrationIntervalDays?:
    | number
    | null;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresVerification?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) verificationIntervalDays?:
    | number
    | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) maintenanceIntervalDays?:
    | number
    | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(2000)
  acceptanceCriteria?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}

export class UpdateEquipmentDto extends PartialType(EquipmentDto) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export const EQUIPMENT_STATUSES = ['OPERATIVO', 'FUERA_DE_SERVICIO', 'DADO_DE_BAJA'] as const;
export class EquipmentStatusDto {
  @ApiProperty({ enum: EQUIPMENT_STATUSES })
  @IsIn(EQUIPMENT_STATUSES)
  status: (typeof EQUIPMENT_STATUSES)[number];
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class EquipmentQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: EQUIPMENT_STATUSES })
  @IsOptional()
  @IsIn(EQUIPMENT_STATUSES)
  status?: (typeof EQUIPMENT_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ description: 'Sólo aptos (true) o no aptos (false)' })
  @IsOptional()
  @IsIn(['true', 'false'])
  apto?: string;
}

export class DueQueryDto {
  @ApiPropertyOptional({ default: 30, description: 'Días hacia adelante' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  days = 30;
}

const RESULTS = ['CONFORME', 'NO_CONFORME'] as const;

export class CalibrationDto {
  @ApiProperty() @Trim() @IsString() @MinLength(1) @MaxLength(80) certificateNumber: string;
  @ApiProperty({ description: 'Laboratorio de calibración o responsable interno' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  provider: string;
  @ApiProperty({ example: '2026-12-01' }) @IsISO8601(DATE, DATE_MSG) calibratedAt: string;
  @ApiPropertyOptional({
    example: '2027-12-01',
    description: 'Si se omite, se calcula con el intervalo de calibración del equipo',
  })
  @IsOptional()
  @IsISO8601(DATE, DATE_MSG)
  dueAt?: string;
  @ApiProperty({ enum: RESULTS }) @IsIn(RESULTS) result: (typeof RESULTS)[number];
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) evaluation?:
    | string
    | null;
}

export class CalibrationReviewDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
}
export class CalibrationCancelDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class VerificationDto {
  @ApiProperty({ example: '2026-12-15' }) @IsISO8601(DATE, DATE_MSG) performedAt: string;
  @ApiPropertyOptional({ description: 'Si se omite, se calcula con el intervalo del equipo' })
  @IsOptional()
  @IsISO8601(DATE, DATE_MSG)
  nextDueAt?: string;
  @ApiProperty({ enum: RESULTS }) @IsIn(RESULTS) result: (typeof RESULTS)[number];
  @ApiProperty({ description: 'Patrón usado, lecturas y conclusión' })
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  details: string;
}

const MAINT = ['PREVENTIVA', 'CORRECTIVA'] as const;
export class MaintenanceDto {
  @ApiProperty({ enum: MAINT }) @IsIn(MAINT) type: (typeof MAINT)[number];
  @ApiProperty() @IsISO8601(DATE, DATE_MSG) performedAt: string;
  @ApiProperty({ description: 'Empresa o persona que lo ejecutó' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  performedBy: string;
  @ApiProperty() @Trim() @IsString() @MinLength(5) @MaxLength(2000) description: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601(DATE, DATE_MSG) nextDueAt?: string;
}
