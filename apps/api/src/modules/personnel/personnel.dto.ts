import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

const DATE = { strict: true } as const;
const DATE_MSG = { message: 'Fecha con formato AAAA-MM-DD' };

export class AuthorizationDto {
  @ApiProperty() @IsUUID() userId: string;
  @ApiProperty() @IsUUID() methodId: string;
  @ApiProperty({
    description:
      'Evidencia de la competencia: formación, ensayos supervisados, resultados comparados',
  })
  @Trim()
  @IsString()
  @MinLength(10, { message: 'Describa la evidencia de competencia (al menos 10 caracteres)' })
  @MaxLength(2000)
  basis: string;
  @ApiPropertyOptional({ description: 'Por defecto, hoy' })
  @IsOptional()
  @IsISO8601(DATE, DATE_MSG)
  authorizedAt?: string;
  @ApiPropertyOptional({ description: 'Vigencia; sin fecha = indefinida hasta su revocación' })
  @IsOptional()
  @IsISO8601(DATE, DATE_MSG)
  validUntil?: string;
}

export class AuthorizationActionDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

const STATUSES = ['VIGENTE', 'SUSPENDIDA', 'REVOCADA'] as const;
export class AuthorizationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() methodId?: string;
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}

export class TrainingDto {
  @ApiProperty() @IsUUID() userId: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) title: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) provider?:
    | string
    | null;
  @ApiProperty() @IsISO8601(DATE, DATE_MSG) completedAt: string;
  @ApiPropertyOptional({ example: '8.0', description: 'Horas con punto decimal' })
  @IsOptional()
  @Matches(/^\d{1,4}(\.\d)?$/, { message: 'Horas: número con hasta un decimal' })
  hours?: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) notes?:
    | string
    | null;
}
