import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import { AcceptRequestDto, ReasonDto, RequestQueryDto, VersionDto } from './portal.dto';
import { ServiceRequestsService } from './service-requests.service';

const Id = () => Param('id', new ParseUUIDPipe());

/** Bandeja interna de solicitudes de servicio recibidas desde el portal. */
@ApiTags('Solicitudes de servicio')
@ApiCookieAuth()
@Controller('service-requests')
export class ServiceRequestsController {
  constructor(private readonly svc: ServiceRequestsService) {}

  @Get()
  @RequirePermission('solicitudes:ver', 'global')
  list(@Query() q: RequestQueryDto) {
    return this.svc.list(q);
  }

  @Get(':id')
  @RequirePermission('solicitudes:ver', 'global')
  get(@Id() id: string) {
    return this.svc.get(id);
  }

  @Post(':id/review')
  @RequirePermission('solicitudes:editar', 'global')
  review(@Id() id: string, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.review(id, dto.version, actionContext(req));
  }

  @Post(':id/accept')
  @RequirePermission('solicitudes:aprobar', 'global')
  accept(@Id() id: string, @Body() dto: AcceptRequestDto, @Req() req: AppRequest) {
    return this.svc.accept(id, dto, actionContext(req));
  }

  @Post(':id/reject')
  @RequirePermission('solicitudes:aprobar', 'global')
  reject(@Id() id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.reject(id, dto, actionContext(req));
  }
}
