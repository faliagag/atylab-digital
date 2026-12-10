import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

export class InvoiceLineDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(500) description: string;
  @ApiProperty({ example: '1' })
  @Matches(/^\d{1,9}(\.\d{1,3})?$/, { message: 'Cantidad inválida' })
  quantity: string;
  @ApiProperty({ description: 'Precio unitario neto CLP' }) @IsInt() @Min(0) unitPrice: number;
}

class InvoiceFields {
  @ApiPropertyOptional({
    type: [InvoiceLineDto],
    description: 'Si se omite y hay OT, se copian los ítems de la OT',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineDto)
  items?: InvoiceLineDto[];
  @ApiPropertyOptional({ example: '2027-01-31' }) @IsOptional() @IsDateString() dueDate?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() taxExempt?: boolean;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}

export class CreateInvoiceDto extends InvoiceFields {
  @ApiProperty() @IsUUID() clientId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() workOrderId?: string | null;
}

export class UpdateInvoiceDto extends InvoiceFields {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class IssueInvoiceDto {
  @ApiProperty({ example: '2026-12-10' }) @IsDateString() issueDate: string;
  @ApiProperty({ example: '2027-01-09' }) @IsDateString() dueDate: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class CancelInvoiceDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(500)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class DteDto {
  @ApiProperty({
    enum: [33, 34],
    description:
      '33 factura electrónica, 34 factura exenta electrónica (emitida en el SII o en un proveedor autorizado)',
  })
  @IsIn([33, 34])
  dteType: number;
  @ApiProperty({ description: 'Folio del DTE emitido externamente' })
  @Matches(/^\d{1,18}$/, { message: 'Folio DTE inválido' })
  dteNumber: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

const INVOICE_STATUSES = ['BORRADOR', 'EMITIDA', 'PAGADA_PARCIAL', 'PAGADA', 'ANULADA'] as const;
export class InvoiceQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() workOrderId?: string;
  @ApiPropertyOptional({ enum: INVOICE_STATUSES })
  @IsOptional()
  @IsIn(INVOICE_STATUSES)
  status?: (typeof INVOICE_STATUSES)[number];
}

export class AllocationDto {
  @ApiProperty() @IsUUID() invoiceId: string;
  @ApiProperty() @IsInt() @Min(1) amount: number;
}

const METHODS = ['TRANSFERENCIA', 'CHEQUE', 'EFECTIVO', 'TARJETA', 'OTRO'] as const;
export class CreatePaymentDto {
  @ApiProperty() @IsUUID() clientId: string;
  @ApiProperty({ example: '2026-12-10' }) @IsDateString() paidAt: string;
  @ApiProperty({ description: 'Monto CLP' }) @IsInt() @Min(1) amount: number;
  @ApiProperty({ enum: METHODS }) @IsIn(METHODS) method: (typeof METHODS)[number];
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(120) reference?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) notes?:
    | string
    | null;
  @ApiProperty({ type: [AllocationDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations: AllocationDto[];
}

export class PaymentQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() clientId?: string;
}
