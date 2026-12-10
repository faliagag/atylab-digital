import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { APP_ENV, type AppEnv } from '../../config/env';
import { clientIp, type AppRequest, type AuthUser } from '../../common/http/request-context';
import { AuthService, type ClientMeta, type LoginOutcome } from './auth.service';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies';
import {
  AllowClientUsers,
  AllowPasswordChangePending,
  CurrentUser,
  Public,
  Req,
} from './decorators';
import {
  ChangePasswordDto,
  DisableMfaDto,
  LoginDto,
  MfaCodeDto,
  MfaLoginDto,
} from './dto/auth.dto';
import { SessionService } from './session.service';

function meta(req: AppRequest): ClientMeta {
  return {
    ip: clientIp(req),
    userAgent: req.header('user-agent'),
    correlationId: req.correlationId,
  };
}

@ApiTags('Autenticación')
@ApiCookieAuth()
@AllowClientUsers()
@AllowPasswordChangePending()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private async respond(outcome: LoginOutcome, res: Response) {
    if (outcome.kind === 'mfa') return { mfaRequired: true, mfaToken: outcome.mfaToken };
    setAuthCookies(res, this.env, outcome.accessToken, outcome.refreshToken);
    return { mfaRequired: false, user: await this.auth.me(outcome.userId) };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Iniciar sesión con correo y contraseña' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.login(dto.email, dto.password, meta(req)), res);
  }

  @Public()
  @Post('mfa/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Completar el inicio de sesión con el segundo factor (TOTP o código de recuperación)',
  })
  async verifyMfa(
    @Body() dto: MfaLoginDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.completeMfa(dto.mfaToken, dto.code, meta(req)), res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Renovar la sesión (rota el refresh token)' })
  async refresh(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException('Sesión no iniciada');
    try {
      const r = await this.auth.refresh(token, meta(req));
      setAuthCookies(res, this.env, r.accessToken, r.refreshToken);
      return { ok: true };
    } catch (e) {
      clearAuthCookies(res, this.env);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cerrar la sesión actual' })
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(user.id, user.sessionId, user.email, meta(req));
    clearAuthCookies(res, this.env);
    return { ok: true };
  }

  @Get('me')
  @ApiOperation({ summary: 'Perfil, roles y permisos efectivos del usuario autenticado' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Post('change-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cambiar la contraseña propia (cierra las demás sesiones)' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: AppRequest,
  ) {
    await this.auth.changePassword(
      user.id,
      dto.currentPassword,
      dto.newPassword,
      user.sessionId,
      meta(req),
    );
    return { ok: true };
  }

  @Post('mfa/setup')
  @HttpCode(200)
  @ApiOperation({ summary: 'Iniciar la configuración de MFA: entrega secreto y código QR' })
  setupMfa(@CurrentUser() user: AuthUser) {
    return this.auth.beginMfaSetup(user.id);
  }

  @Post('mfa/enable')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Confirmar MFA con un código válido; entrega códigos de recuperación (se muestran una sola vez)',
  })
  enableMfa(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto, @Req() req: AppRequest) {
    return this.auth.enableMfa(user.id, dto.code, meta(req));
  }

  @Post('mfa/disable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Desactivar MFA (requiere contraseña y código vigente)' })
  async disableMfa(
    @CurrentUser() user: AuthUser,
    @Body() dto: DisableMfaDto,
    @Req() req: AppRequest,
  ) {
    await this.auth.disableMfa(user.id, dto.password, dto.code, meta(req));
    return { ok: true };
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Listar mis sesiones activas' })
  async mySessions(@CurrentUser() user: AuthUser) {
    const rows = await this.sessions.listActive(user.id);
    return rows.map((s) => ({ ...s, current: s.id === user.sessionId }));
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Cerrar una de mis sesiones' })
  async closeSession(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!(await this.sessions.isActive(id, user.id)))
      throw new NotFoundException('Sesión no encontrada');
    await this.sessions.revoke(id, 'Cerrada por el usuario');
    return { ok: true };
  }
}
