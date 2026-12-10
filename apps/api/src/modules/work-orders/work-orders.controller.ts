import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  CreateWorkOrderDto,
  ItemStatusDto,
  TransitionDto,
  UpdateWorkOrderDto,
  WorkOrderQueryDto,
} from './work-orders.dto';
import { WorkOrdersService } from './work-orders.service';

@ApiTags('Órdenes de trabajo')
@ApiCookieAuth()
@Controller('work-orders')
export class WorkOrdersController {
  constructor(private readonly svc: WorkOrdersService) {}

  @Get()
  @RequirePermission('ordenes_trabajo:ver')
  @ApiOperation({ summary: 'Listar órdenes de trabajo (según alcance)' })
  list(@Query() q: WorkOrderQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get(':id')
  @RequirePermission('ordenes_trabajo:ver')
  @ApiOperation({ summary: 'Detalle con ítems, historial y transiciones permitidas' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post()
  @RequirePermission('ordenes_trabajo:crear')
  @ApiOperation({ summary: 'Crear OT manual (folio ATY-OT-AAAA-NNNN)' })
  create(@Body() dto: CreateWorkOrderDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('ordenes_trabajo:editar')
  @ApiOperation({ summary: 'Editar OT en borrador' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkOrderDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.update(id, dto, actionContext(req));
  }

  @Post(':id/transition')
  @RequirePermission('ordenes_trabajo:ver')
  @ApiOperation({ summary: 'Cambiar estado (el permiso requerido depende de la transición)' })
  transition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.transition(id, dto, actionContext(req));
  }

  @Patch(':id/items/:itemId')
  @RequirePermission('ordenes_trabajo:editar')
  @ApiOperation({ summary: 'Registrar avance de un ítem' })
  setItemStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: ItemStatusDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.setItemStatus(id, itemId, dto, actionContext(req));
  }
}
