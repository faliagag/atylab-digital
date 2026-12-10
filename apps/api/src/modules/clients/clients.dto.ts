import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  Validate,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { PHONE_REGEX, RutConstraint, Trim, TrimToNull } from '../../common/http/dto-helpers';

export class CreateClientDto {
  @ApiProperty({ example: 'Constructora Andes SpA' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  legalName: string;
  @ApiProperty({ example: '76.086.428-5' }) @Validate(RutConstraint) @IsString() rut: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) tradeName?:
    | string
    | null;
  @ApiPropertyOptional({ description: 'Giro' })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(200)
  businessActivity?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) address?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) commune?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) city?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(80) region?:
    | string
    | null;
  @ApiPropertyOptional({ default: 'Chile' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(60)
  country?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @Matches(PHONE_REGEX, { message: 'Teléfono inválido' })
  phone?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @IsEmail({}, { message: 'Correo inválido' })
  email?: string | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(200) website?:
    | string
    | null;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(2000) notes?:
    | string
    | null;
}

export class UpdateClientDto extends PartialType(CreateClientDto) {
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO'])
  status?: 'ACTIVO' | 'INACTIVO';
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ContactDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(160) fullName: string;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(120) position?:
    | string
    | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @IsEmail({}, { message: 'Correo inválido' })
  email?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @TrimToNull()
  @Matches(PHONE_REGEX, { message: 'Teléfono inválido' })
  phone?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiPropertyOptional() @IsOptional() @TrimToNull() @IsString() @MaxLength(500) notes?:
    | string
    | null;
}

export class ClientQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO'])
  status?: 'ACTIVO' | 'INACTIVO';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) region?: string;
}
