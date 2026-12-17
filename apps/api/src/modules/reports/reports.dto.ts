import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

export class ReportDto {
  @ApiProperty() @IsUUID() workOrderId: string;
  @ApiProperty({ example: 'Ensayos de compresión de probetas de hormigón' })
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  title: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(4000) observations?:
    | string
    | null;
  @ApiProperty({ type: [String], description: 'Ensayos aprobados que incluye el informe' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Seleccione al menos un ensayo aprobado' })
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  testRunIds: string[];
}

export class UpdateReportDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  title?: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(4000) observations?:
    | string
    | null;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Seleccione al menos un ensayo aprobado' })
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  testRunIds?: string[];
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class VersionDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ReasonDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

const STATUSES = ['BORRADOR', 'EMITIDO', 'REEMPLAZADO', 'ANULADO'] as const;
export class ReportQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsUUID() workOrderId?: string;
}
