import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRoleDto {
  @ApiProperty({
    example: 'supervisor_terreno',
    description: 'Identificador estable (minúsculas y guion bajo)',
  })
  @Matches(/^[a-z][a-z0-9_]{2,59}$/, {
    message: 'La clave debe usar minúsculas, números y guion bajo (3 a 60 caracteres)',
  })
  key: string;

  @ApiProperty({ example: 'Supervisor de terreno' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Rol para usuarios externos (portal de clientes)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isExternal?: boolean;
}

export class UpdateRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class GrantDto {
  @ApiProperty({ example: 'muestras:ver' })
  @Matches(/^[a-z_]+:[a-z]+$/)
  code: string;

  @ApiProperty({ enum: ['propio', 'sucursal', 'global'] })
  @IsIn(['propio', 'sucursal', 'global'])
  scope: 'propio' | 'sucursal' | 'global';
}

export class SetPermissionsDto {
  @ApiProperty({ type: [GrantDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => GrantDto)
  grants: GrantDto[];

  @ApiProperty() @IsInt() @Min(1) version: number;
}
