import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

export class PeriodDto {
  @ApiPropertyOptional({
    example: '2026-01-01',
    description: 'Desde (incluido). Por defecto, 12 meses atrás',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
  @ApiPropertyOptional({ example: '2026-12-31', description: 'Hasta (incluido). Por defecto, hoy' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
  @ApiPropertyOptional({ description: 'Filtrar por sucursal (operación)' })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}
