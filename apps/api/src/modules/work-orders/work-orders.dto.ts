import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';
import { LineDto } from '../quotations/quotations.dto';

export const WO_STATUSES = [
  'BORRADOR',
  'PENDIENTE_APROBACION',
  'APROBADA',
  'EN_EJECUCION',
  'EN_REVISION',
  'FINALIZADA',
  'CERRADA',
  'ANULADA',
] as const;
export const WO_ITEM_STATUSES = ['PENDIENTE', 'EN_PROCESO', 'COMPLETADO', 'ANULADO'] as const;

class WorkOrderFields {
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() responsibleId?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) description?:
    | string
    | null;
  @ApiPropertyOptional({ example: '2026-12-15' }) @IsOptional() @IsDateString() plannedStart?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() plannedEnd?: string | null;
  @ApiProperty({ type: [LineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Agregue al menos un ítem' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  items: LineDto[];
}

export class CreateWorkOrderDto extends WorkOrderFields {
  @ApiProperty() @IsUUID() clientId: string;
}

export class UpdateWorkOrderDto extends WorkOrderFields {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class TransitionDto {
  @ApiProperty({ enum: WO_STATUSES }) @IsIn(WO_STATUSES) to: (typeof WO_STATUSES)[number];
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason?: string;
  @ApiPropertyOptional({
    description:
      'Cerrar con ítems pendientes (excepción autorizada; requiere aprobación global y motivo)',
  })
  @IsOptional()
  @IsBoolean()
  closeException?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ItemStatusDto {
  @ApiProperty({ enum: WO_ITEM_STATUSES })
  @IsIn(WO_ITEM_STATUSES)
  status: (typeof WO_ITEM_STATUSES)[number];
  @ApiProperty({ description: 'Versión de la OT' }) @IsInt() @Min(1) version: number;
}

export class WorkOrderQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ enum: WO_STATUSES })
  @IsOptional()
  @IsIn(WO_STATUSES)
  status?: (typeof WO_STATUSES)[number];
}
