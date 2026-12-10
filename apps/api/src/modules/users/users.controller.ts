import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { clientIp, type AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  CreateUserDto,
  ReasonDto,
  SetBranchesDto,
  SetRolesDto,
  UpdateUserDto,
  UserQueryDto,
} from './dto/user.dto';
import { UsersService, type ActionContext } from './users.service';

function ctx(req: AppRequest): ActionContext {
  return {
    actor: req.user!,
    scope: req.permissionScope ?? 'propio',
    ip: clientIp(req),
    correlationId: req.correlationId,
  };
}

@ApiTags('Usuarios')
@ApiCookieAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Listar usuarios (paginado, filtros y orden)' })
  list(@Query() q: UserQueryDto, @Req() req: AppRequest) {
    return this.users.list(q, ctx(req));
  }

  @Get(':id')
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Obtener un usuario' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.users.get(id, ctx(req));
  }

  @Post()
  @RequirePermission('usuarios:crear', 'global')
  @ApiOperation({
    summary: 'Crear usuario. Devuelve una contraseña temporal que se muestra una sola vez.',
  })
  create(@Body() dto: CreateUserDto, @Req() req: AppRequest) {
    return this.users.create(dto, ctx(req));
  }

  @Patch(':id')
  @RequirePermission('usuarios:editar')
  @ApiOperation({ summary: 'Editar datos del usuario (requiere versión vigente)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: AppRequest,
  ) {
    return this.users.update(id, dto, ctx(req));
  }

  @Put(':id/roles')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Asignar roles (reemplaza la asignación actual)' })
  setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolesDto,
    @Req() req: AppRequest,
  ) {
    return this.users.setRoles(id, dto.roleIds, ctx(req));
  }

  @Put(':id/branches')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Asignar sucursales' })
  setBranches(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetBranchesDto,
    @Req() req: AppRequest,
  ) {
    return this.users.setBranches(id, dto.branchIds, ctx(req));
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermission('usuarios:editar', 'global')
  @ApiOperation({ summary: 'Reactivar usuario inactivo' })
  activate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.users.changeStatus(id, 'activar', dto.reason, ctx(req));
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermission('usuarios:anular', 'global')
  @ApiOperation({ summary: 'Desactivar usuario (cierra sus sesiones; se conserva el historial)' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.users.changeStatus(id, 'desactivar', dto.reason, ctx(req));
  }

  @Post(':id/block')
  @HttpCode(200)
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Bloquear usuario (cierra sus sesiones)' })
  block(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.users.changeStatus(id, 'bloquear', dto.reason, ctx(req));
  }

  @Post(':id/unblock')
  @HttpCode(200)
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Desbloquear usuario (bloqueo administrativo o por intentos fallidos)' })
  unblock(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.users.changeStatus(id, 'desbloquear', dto.reason, ctx(req));
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Restablecer contraseña: genera una temporal y obliga a cambiarla' })
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.users.resetPassword(id, dto.reason, ctx(req));
  }

  @Post(':id/reset-mfa')
  @HttpCode(200)
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Restablecer MFA (pérdida del dispositivo)' })
  resetMfa(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.users.resetMfa(id, dto.reason, ctx(req));
  }

  @Get(':id/activity')
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Actividad del usuario: accesos, acciones y sesiones activas' })
  activity(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.users.activity(id, ctx(req));
  }

  @Post(':id/revoke-sessions')
  @HttpCode(200)
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Cerrar todas las sesiones del usuario' })
  revokeSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.users.revokeSessions(id, dto.reason, ctx(req));
  }
}
