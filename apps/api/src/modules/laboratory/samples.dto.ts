import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

export class ReceiveSampleDto {
  @ApiProperty() @IsUUID() workOrderId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() workOrderItemId?: string | null;
  @ApiProperty() @IsUUID() sampleTypeId: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(1000) description: string;
  @ApiPropertyOptional({ description: 'Identificación del cliente (rótulo, elemento, eje, etc.)' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(120)
  clientReference?: string | null;
  @ApiProperty({ example: '3' })
  @Matches(/^\d{1,9}(\.\d{1,3})?$/, { message: 'Cantidad inválida' })
  quantity: string;
  @ApiProperty({ example: 'probeta' })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() samplingDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(300) samplingLocation?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(160) sampledBy?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(160) deliveredBy?:
    | string
    | null;
  @ApiProperty({ enum: ['ADECUADA', 'CON_OBSERVACIONES', 'NO_ADECUADA'] })
  @IsIn(['ADECUADA', 'CON_OBSERVACIONES', 'NO_ADECUADA'])
  condition: 'ADECUADA' | 'CON_OBSERVACIONES' | 'NO_ADECUADA';
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) conditionNotes?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(120) storageLocation?:
    | string
    | null;
  @ApiPropertyOptional({
    description: 'Métodos a ejecutar (se usa la versión vigente de cada uno)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('all', { each: true })
  methodIds?: string[];
}

export class AddTestsDto {
  @ApiProperty() @IsArray() @ArrayMaxSize(30) @IsUUID('all', { each: true }) methodIds: string[];
}

export class SampleEventDto {
  @ApiProperty({ enum: ['TRASLADO', 'ALMACENAMIENTO', 'OBSERVACION'] })
  @IsIn(['TRASLADO', 'ALMACENAMIENTO', 'OBSERVACION'])
  type: 'TRASLADO' | 'ALMACENAMIENTO' | 'OBSERVACION';
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(120) location?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) notes?:
    | string
    | null;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class SampleReasonDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

const SAMPLE_STATUSES = ['RECIBIDA', 'EN_ENSAYO', 'ENSAYADA', 'DESCARTADA', 'ANULADA'] as const;
export class SampleQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() workOrderId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sampleTypeId?: string;
  @ApiPropertyOptional({ enum: SAMPLE_STATUSES })
  @IsOptional()
  @IsIn(SAMPLE_STATUSES)
  status?: (typeof SAMPLE_STATUSES)[number];
}
