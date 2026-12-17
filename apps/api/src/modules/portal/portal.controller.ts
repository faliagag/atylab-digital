import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { AllowClientUsers, Req, RequirePermission } from '../auth/decorators';
import {
  PortalComplaintDto,
  PortalDecisionDto,
  PortalQueryDto,
  ReasonDto,
  RequestQueryDto,
  ServiceRequestDto,
} from './portal.dto';
import { PortalService } from './portal.service';
import { ServiceRequestsService } from './service-requests.service';

const Id = () => Param('id', new ParseUUIDPipe());

/** API del portal de clientes: sólo usuarios CLIENTE y siempre limitada a su organización. */
@ApiTags('Portal de clientes')
@ApiCookieAuth()
@AllowClientUsers()
@Controller('portal')
export class PortalController {
  constructor(
    private readonly svc: PortalService,
    private readonly requests: ServiceRequestsService,
  ) {}

  @Get('summary')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Resumen del cliente: cotizaciones, órdenes, informes y solicitudes' })
  summary(@Req() req: AppRequest) {
    return this.svc.summary(actionContext(req));
  }

  @Get('projects')
  @RequirePermission('solicitudes:ver')
  projects(@Req() req: AppRequest) {
    return this.svc.projects(actionContext(req));
  }

  @Get('quotations')
  @RequirePermission('comercial:ver')
  quotations(@Query() q: PortalQueryDto, @Req() req: AppRequest) {
    return this.svc.quotationsList(q, actionContext(req));
  }

  @Get('quotations/:id')
  @RequirePermission('comercial:ver')
  quotation(@Id() id: string, @Req() req: AppRequest) {
    return this.svc.quotation(id, actionContext(req));
  }

  @Post('quotations/:id/approve')
  @RequirePermission('comercial:aprobar')
  @ApiOperation({ summary: 'El cliente acepta la cotización enviada' })
  approve(@Id() id: string, @Body() dto: PortalDecisionDto, @Req() req: AppRequest) {
    return this.svc.decideQuotation(id, 'approve', dto, actionContext(req));
  }

  @Post('quotations/:id/reject')
  @RequirePermission('comercial:aprobar')
  reject(@Id() id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.decideQuotation(id, 'reject', dto, actionContext(req));
  }

  @Get('work-orders')
  @RequirePermission('ordenes_trabajo:ver')
  workOrders(@Query() q: PortalQueryDto, @Req() req: AppRequest) {
    return this.svc.workOrders(q, actionContext(req));
  }

  @Get('work-orders/:id')
  @RequirePermission('ordenes_trabajo:ver')
  workOrder(@Id() id: string, @Req() req: AppRequest) {
    return this.svc.workOrder(id, actionContext(req));
  }

  @Get('reports')
  @RequirePermission('informes:ver')
  reports(@Query() q: PortalQueryDto, @Req() req: AppRequest) {
    return this.svc.reports(q, actionContext(req));
  }

  @Get('reports/:id/pdf')
  @RequirePermission('informes:descargar')
  @ApiOperation({ summary: 'PDF oficial vigente del informe (queda en la bitácora)' })
  async reportPdf(@Id() id: string, @Req() req: AppRequest) {
    const f = await this.svc.reportPdf(id, actionContext(req));
    return new StreamableFile(f.buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${f.filename}"`,
      length: f.buffer.length,
    });
  }

  @Get('requests')
  @RequirePermission('solicitudes:ver')
  async requestsList(@Query() q: RequestQueryDto, @Req() req: AppRequest) {
    const c = await this.svc.clientOf(actionContext(req));
    return this.requests.list(q, c.id);
  }

  @Get('requests/:id')
  @RequirePermission('solicitudes:ver')
  async request(@Id() id: string, @Req() req: AppRequest) {
    const c = await this.svc.clientOf(actionContext(req));
    return this.requests.get(id, c.id);
  }

  @Post('requests')
  @RequirePermission('solicitudes:ver')
  @ApiOperation({ summary: 'Nueva solicitud de servicio' })
  async createRequest(@Body() dto: ServiceRequestDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    const c = await this.svc.clientOf(ctx);
    return this.requests.create(c.id, dto, ctx);
  }

  @Post('requests/:id/cancel')
  @RequirePermission('solicitudes:ver')
  async cancelRequest(@Id() id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    const ctx = actionContext(req);
    const c = await this.svc.clientOf(ctx);
    return this.requests.cancel(id, c.id, dto, ctx);
  }

  @Get('complaints')
  @RequirePermission('informes:ver')
  complaints(@Req() req: AppRequest) {
    return this.svc.complaints(actionContext(req));
  }

  @Post('complaints')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Ingresar una queja (§7.9)' })
  complaint(@Body() dto: PortalComplaintDto, @Req() req: AppRequest) {
    return this.svc.complaint(dto, actionContext(req));
  }
}
