import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidRut } from '@atylab/validation';
import { PageQueryDto } from '../../../common/http/pagination';

@ValidatorConstraint({ name: 'rut' })
export class RutConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return (
      value === undefined ||
      value === null ||
      value === '' ||
      (typeof value === 'string' && isValidRut(value))
    );
  }
  defaultMessage() {
    return 'RUT inválido';
  }
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateUserDto {
  @ApiProperty({ example: 'jperez@atylab.cl' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Correo electrónico inválido' })
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Juan Pérez Soto' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  fullName: string;

  @ApiPropertyOptional({ example: '12.345.678-5' })
  @IsOptional()
  @Validate(RutConstraint)
  rut?: string;

  @ApiPropertyOptional({ example: '+56 9 1234 5678' })
  @IsOptional()
  @Matches(/^[+\d\s()-]{6,30}$/, { message: 'Teléfono inválido' })
  phone?: string;

  @ApiPropertyOptional({ example: 'Laboratorista' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  position?: string;

  @ApiPropertyOptional({ enum: ['INTERNO', 'CLIENTE'], default: 'INTERNO' })
  @IsOptional()
  @IsIn(['INTERNO', 'CLIENTE'])
  type?: 'INTERNO' | 'CLIENTE';

  @ApiPropertyOptional({ description: 'Organización (obligatoria para usuarios CLIENTE)' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  roleIds: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  branchIds?: string[];
}

export class UpdateUserDto extends PartialType(
  PickType(CreateUserDto, ['fullName', 'rut', 'phone', 'position'] as const),
) {
  @ApiProperty({ description: 'Versión del registro (control de concurrencia optimista)' })
  @IsInt()
  @Min(1)
  version: number;
}

export class SetRolesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  roleIds: string[];
}

export class SetBranchesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  branchIds: string[];
}

export class ReasonDto {
  @ApiProperty({ description: 'Motivo (queda en la bitácora)' })
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Indique un motivo de al menos 5 caracteres' })
  @MaxLength(500)
  reason: string;
}

export class UserQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO', 'BLOQUEADO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO', 'BLOQUEADO'])
  status?: 'ACTIVO' | 'INACTIVO' | 'BLOQUEADO';

  @ApiPropertyOptional({ enum: ['INTERNO', 'CLIENTE'] })
  @IsOptional()
  @IsIn(['INTERNO', 'CLIENTE'])
  type?: 'INTERNO' | 'CLIENTE';

  @ApiPropertyOptional() @IsOptional() @IsUUID() roleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}
