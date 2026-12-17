import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { Trim, TrimToNull } from '../../common/http/dto-helpers';

export class AssignDto {
  @ApiPropertyOptional({ description: 'null para quitar la asignación' })
  @IsOptional()
  @IsUUID()
  assignedToId: string | null;
  @ApiProperty() @IsInt() @Min(1) version: number;
}
export class RunDataDto {
  @ApiProperty({ example: { masa: '12.50' }, description: 'Valores como texto decimal con punto' })
  @IsObject()
  inputs: Record<string, string>;
  @ApiPropertyOptional({ description: 'Condiciones ambientales u operativas' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(1000)
  conditions?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) observations?:
    | string
    | null;
  @ApiPropertyOptional({
    description:
      'Equipos usados; al registrar deben estar aptos (calibración y verificación vigentes)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  equipmentIds?: string[];
  @ApiPropertyOptional({
    description: 'true = registrar para revisión (calcula y bloquea la edición)',
  })
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}
export class ReviewDto {
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(1000) note?:
    | string
    | null;
  @ApiProperty() @IsInt() @Min(1) version: number;
}
export class RunReasonDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(1000)
  reason: string;
  @ApiProperty() @IsInt() @Min(1) version: number;
}
const RUN_STATUSES = [
  'PENDIENTE',
  'EN_PROCESO',
  'REGISTRADO',
  'APROBADO',
  'RECHAZADO',
  'ANULADO',
] as const;
export class RunQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: RUN_STATUSES })
  @IsOptional()
  @IsIn(RUN_STATUSES)
  status?: (typeof RUN_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsUUID() sampleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() methodId?: string;
  @ApiPropertyOptional({ description: 'Sólo asignados a mí' })
  @IsOptional()
  @IsIn(['true', 'false'])
  mine?: string;
}
