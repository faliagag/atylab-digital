import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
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

export const DOCUMENT_TYPES = [
  'MANUAL',
  'PROCEDIMIENTO',
  'INSTRUCTIVO',
  'FORMULARIO',
  'REGISTRO',
  'EXTERNO',
] as const;

export class DocumentDto {
  @ApiProperty({ example: 'PG-01' })
  @Matches(/^[A-Z0-9][A-Z0-9.\-/]{1,29}$/, {
    message: 'Código: mayúsculas, números, punto, guion o barra (2 a 30)',
  })
  code: string;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) title: string;
  @ApiProperty({ enum: DOCUMENT_TYPES })
  @IsIn(DOCUMENT_TYPES)
  type: (typeof DOCUMENT_TYPES)[number];
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) area?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string | null;
  @ApiPropertyOptional({ description: 'Periodicidad de revisión en meses' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  reviewMonths?: number | null;
}

export class UpdateDocumentDto extends PartialType(DocumentDto) {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

/** Campos del formulario multipart que acompaña al archivo de una nueva versión. */
export class VersionUploadDto {
  @ApiProperty({ description: 'Qué cambia respecto de la versión anterior' })
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Describa el cambio (al menos 5 caracteres)' })
  @MaxLength(1000)
  changeSummary: string;
}

export class ApproveVersionDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) version: number;
  @ApiPropertyOptional({ description: 'Fecha de entrada en vigencia (por defecto, hoy)' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Fecha con formato AAAA-MM-DD' })
  effectiveAt?: string;
}

export class RejectVersionDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class DocumentQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: DOCUMENT_TYPES })
  @IsOptional()
  @IsIn(DOCUMENT_TYPES)
  type?: (typeof DOCUMENT_TYPES)[number];
  @ApiPropertyOptional({ description: 'true: vigentes; false: retirados' })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: string;
}
