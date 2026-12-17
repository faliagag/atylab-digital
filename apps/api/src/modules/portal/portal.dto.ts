import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

export const REQUEST_STATUSES = [
  'RECIBIDA',
  'EN_REVISION',
  'ACEPTADA',
  'RECHAZADA',
  'ANULADA',
] as const;

export class RequestQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: REQUEST_STATUSES })
  @IsOptional()
  @IsIn(REQUEST_STATUSES)
  status?: (typeof REQUEST_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
}

export class PortalQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) status?: string;
}

export class ServiceRequestDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string | null;
  @ApiProperty() @Trim() @IsString() @MinLength(5) @MaxLength(200) title: string;
  @ApiProperty({ description: 'Ensayos requeridos, materiales y normas técnicas solicitadas' })
  @Trim()
  @IsString()
  @MinLength(10, { message: 'Describa el servicio (al menos 10 caracteres)' })
  @MaxLength(4000)
  description: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100000) sampleEstimate?: number | null;
  @ApiPropertyOptional({ example: '2027-01-15' })
  @IsOptional()
  @IsISO8601({ strict: true })
  desiredDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) siteAddress?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(30) contactPhone?:
    | string
    | null;
}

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

export class AcceptRequestDto extends VersionDto {
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) note?:
    | string
    | null;
  @ApiPropertyOptional({ description: 'Cotización emitida para la solicitud' })
  @IsOptional()
  @IsUUID()
  quotationId?: string | null;
}

export class PortalComplaintDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(10, { message: 'Describa la queja (al menos 10 caracteres)' })
  @MaxLength(4000)
  description: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() reportId?: string | null;
}

export class PortalDecisionDto extends VersionDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000) note?: string;
}
