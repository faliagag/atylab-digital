import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { Trim } from '../../common/http/dto-helpers';

export class TrustAnchorUploadDto {
  @ApiProperty({ description: 'Nombre descriptivo (p. ej. "PSC X — CA raíz 2024")' })
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name: string;
}

export class UpdateTrustAnchorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiProperty() @IsInt() @Min(1) version: number;
}

export class ReviewDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000) reason?: string;
}

export class ReasonReviewDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
  @ApiProperty()
  @Trim()
  @IsString()
  @MinLength(5, { message: 'Indique el motivo (al menos 5 caracteres)' })
  @MaxLength(1000)
  reason: string;
}
