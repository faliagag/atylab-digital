import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsJWT, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'usuario@atylab.cl' })
  @IsEmail({}, { message: 'Correo electrónico inválido' })
  @MaxLength(254)
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Ingrese su contraseña' })
  @MaxLength(128)
  password: string;
}

export class MfaLoginDto {
  @ApiProperty({ description: 'Token temporal entregado por /auth/login cuando se requiere MFA' })
  @IsJWT()
  mfaToken: string;

  @ApiProperty({ description: 'Código TOTP de 6 dígitos o código de recuperación XXXX-XXXX' })
  @Matches(/^(\d{6}|[A-Z0-9]{4}-[A-Z0-9]{4})$/, { message: 'Código inválido' })
  code: string;
}

export class MfaCodeDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos' })
  code: string;
}

export class DisableMfaDto extends MfaCodeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  password: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({ description: 'Mínimo 12 caracteres con mayúscula, minúscula, número y símbolo' })
  @IsString()
  @MaxLength(128)
  newPassword: string;
}
