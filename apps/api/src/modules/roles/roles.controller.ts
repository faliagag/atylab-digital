import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ACTIONS, MODULES, SCOPES } from '@atylab/permissions';
import { clientIp, type AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import { CreateRoleDto, SetPermissionsDto, UpdateRoleDto } from './dto/role.dto';
import { RolesService } from './roles.service';

function ctx(req: AppRequest) {
  return {
    actor: req.user!,
    scope: req.permissionScope ?? ('propio' as const),
    ip: clientIp(req),
    correlationId: req.correlationId,
  };
}

@ApiTags('Roles y permisos')
@ApiCookieAuth()
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Catálogo de módulos, acciones, alcances y permisos del sistema' })
  permissions() {
    return {
      modules: MODULES,
      actions: ACTIONS,
      scopes: SCOPES,
      permissions: this.roles.catalog(),
    };
  }

  @Get('roles')
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Listar roles' })
  list() {
    return this.roles.list();
  }

  @Get('roles/:id')
  @RequirePermission('usuarios:ver')
  @ApiOperation({ summary: 'Detalle de rol con permisos y usuarios' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.roles.get(id);
  }

  @Post('roles')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Crear rol adicional' })
  create(@Body() dto: CreateRoleDto, @Req() req: AppRequest) {
    return this.roles.create(dto, ctx(req));
  }

  @Patch('roles/:id')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Editar rol' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: AppRequest,
  ) {
    return this.roles.update(id, dto, ctx(req));
  }

  @Put('roles/:id/permissions')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Reemplazar permisos del rol (módulo, acción y alcance)' })
  setPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPermissionsDto,
    @Req() req: AppRequest,
  ) {
    return this.roles.setPermissions(id, dto.grants, dto.version, ctx(req));
  }

  @Delete('roles/:id')
  @RequirePermission('usuarios:administrar', 'global')
  @ApiOperation({ summary: 'Eliminar rol adicional sin usuarios asignados' })
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.roles.remove(id, ctx(req));
  }
}
