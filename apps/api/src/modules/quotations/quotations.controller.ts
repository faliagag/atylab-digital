import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  ConvertDto,
  CreateQuotationDto,
  DecisionDto,
  QuotationQueryDto,
  ReasonVersionDto,
  UpdateQuotationDto,
} from './quotations.dto';
import { QuotationsService } from './quotations.service';

@ApiTags('Comercial: cotizaciones')
@ApiCookieAuth()
@Controller('quotations')
export class QuotationsController {
  constructor(private readonly svc: QuotationsService) {}

  @Get()
  @RequirePermission('comercial:ver')
  @ApiOperation({ summary: 'Listar cotizaciones' })
  list(@Query() q: QuotationQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get(':id')
  @RequirePermission('comercial:ver')
  @ApiOperation({ summary: 'Detalle con todas las versiones' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post()
  @RequirePermission('comercial:crear')
  @ApiOperation({ summary: 'Crear cotización (folio ATY-COT-AAAA-NNNN)' })
  create(@Body() dto: CreateQuotationDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('comercial:editar')
  @ApiOperation({ summary: 'Editar borrador' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuotationDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.update(id, dto, actionContext(req));
  }

  @Post(':id/send')
  @RequirePermission('comercial:editar')
  @ApiOperation({ summary: 'Marcar como enviada al cliente (el envío por correo llega en Fase 5)' })
  send(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto, @Req() req: AppRequest) {
    return this.svc.send(id, dto, actionContext(req));
  }

  @Post(':id/approve')
  @RequirePermission('comercial:aprobar')
  @ApiOperation({ summary: 'Registrar aceptación del cliente' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.approve(id, dto, actionContext(req));
  }

  @Post(':id/reject')
  @RequirePermission('comercial:aprobar')
  @ApiOperation({ summary: 'Registrar rechazo (motivo obligatorio)' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.reject(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('comercial:anular')
  @ApiOperation({ summary: 'Anular (motivo obligatorio)' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.cancel(id, dto, actionContext(req));
  }

  @Post(':id/revise')
  @RequirePermission('comercial:editar')
  @ApiOperation({ summary: 'Crear nueva versión (vuelve a borrador)' })
  revise(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.revise(id, dto, actionContext(req));
  }

  @Post(':id/convert')
  @RequirePermission('ordenes_trabajo:crear')
  @ApiOperation({ summary: 'Convertir cotización aprobada en orden de trabajo' })
  convert(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertDto, @Req() req: AppRequest) {
    return this.svc.convert(id, dto, actionContext(req));
  }
}
