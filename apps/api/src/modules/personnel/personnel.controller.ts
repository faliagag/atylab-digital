import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  AuthorizationActionDto,
  AuthorizationDto,
  AuthorizationQueryDto,
  TrainingDto,
} from './personnel.dto';
import { PersonnelService } from './personnel.service';

@ApiTags('Personal y competencias')
@ApiCookieAuth()
@Controller('personnel')
export class PersonnelController {
  constructor(private readonly svc: PersonnelService) {}

  @Get()
  @RequirePermission('personal:ver')
  @ApiOperation({ summary: 'Personal interno con resumen de autorizaciones y formación' })
  people() {
    return this.svc.people();
  }

  @Get('matrix')
  @RequirePermission('personal:ver')
  @ApiOperation({ summary: 'Matriz de autorizaciones (personas × métodos)' })
  matrix() {
    return this.svc.matrix();
  }

  @Get('authorizations')
  @RequirePermission('personal:ver')
  @ApiOperation({ summary: 'Autorizaciones para ejecutar métodos' })
  authorizations(@Query() q: AuthorizationQueryDto) {
    return this.svc.listAuthorizations(q);
  }

  @Post('authorizations')
  @RequirePermission('personal:aprobar', 'global')
  @ApiOperation({ summary: 'Otorgar autorización (no a uno mismo)' })
  grant(@Body() dto: AuthorizationDto, @Req() req: AppRequest) {
    return this.svc.grant(dto, actionContext(req));
  }

  @Post('authorizations/:id/suspend')
  @RequirePermission('personal:aprobar', 'global')
  @ApiOperation({ summary: 'Suspender autorización (con motivo)' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AuthorizationActionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.act(id, 'suspend', dto, actionContext(req));
  }

  @Post('authorizations/:id/reactivate')
  @RequirePermission('personal:aprobar', 'global')
  @ApiOperation({ summary: 'Reactivar autorización suspendida (con motivo)' })
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AuthorizationActionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.act(id, 'reactivate', dto, actionContext(req));
  }

  @Post('authorizations/:id/revoke')
  @RequirePermission('personal:aprobar', 'global')
  @ApiOperation({ summary: 'Revocar autorización (definitivo, con motivo)' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AuthorizationActionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.act(id, 'revoke', dto, actionContext(req));
  }

  @Post('trainings')
  @RequirePermission('personal:crear')
  @ApiOperation({ summary: 'Registrar formación' })
  addTraining(@Body() dto: TrainingDto, @Req() req: AppRequest) {
    return this.svc.addTraining(dto, actionContext(req));
  }

  @Get(':id')
  @RequirePermission('personal:ver')
  @ApiOperation({ summary: 'Ficha de competencias de una persona' })
  person(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.person(id);
  }
}
