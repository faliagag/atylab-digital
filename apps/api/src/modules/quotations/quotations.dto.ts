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
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

export class LineDto {
  @ApiPropertyOptional({
    description: 'Servicio del catálogo (toma descripción, unidad y precio vigente)',
  })
  @IsOptional()
  @IsUUID()
  serviceId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  description?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(30) unit?: string;
  @ApiProperty({ example: '2', description: 'Cantidad (decimal con hasta 3 decimales)' })
  @Matches(/^\d{1,9}(\.\d{1,3})?$/, { message: 'Cantidad inválida' })
  quantity: string;
  @ApiPropertyOptional({
    description:
      'Precio unitario neto CLP. Si difiere del catálogo requiere permiso de aprobación comercial.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  unitPrice?: number;
  @ApiPropertyOptional({ example: '0', description: 'Descuento % (0–100)' })
  @IsOptional()
  @IsNumberString()
  discountPct?: string;
}

export class QuotationBodyDto {
  @ApiProperty({ type: [LineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Agregue al menos un ítem' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  items: LineDto[];
  @ApiProperty({ example: '2027-01-31' }) @IsDateString() validUntil: string;
  @ApiPropertyOptional({ description: 'Documento exento de IVA' })
  @IsOptional()
  @IsBoolean()
  taxExempt?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() contactId?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(4000) conditions?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}

export class CreateQuotationDto extends QuotationBodyDto {
  @ApiProperty() @IsUUID() clientId: string;
}

export class UpdateQuotationDto extends QuotationBodyDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class DecisionDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000) note?: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ReasonVersionDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ConvertDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() responsibleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() plannedStart?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() plannedEnd?: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

const STATUSES = ['BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA', 'ANULADA', 'CONVERTIDA'] as const;
export class QuotationQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}
