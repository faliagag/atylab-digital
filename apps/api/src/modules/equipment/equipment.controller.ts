import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  CalibrationCancelDto,
  CalibrationDto,
  CalibrationReviewDto,
  DueQueryDto,
  EquipmentDto,
  EquipmentQueryDto,
  EquipmentStatusDto,
  MaintenanceDto,
  UpdateEquipmentDto,
  VerificationDto,
} from './equipment.dto';
import { EquipmentService } from './equipment.service';

@ApiTags('Equipos')
@ApiCookieAuth()
@Controller('equipment')
export class EquipmentController {
  constructor(private readonly svc: EquipmentService) {}

  @Get()
  @RequirePermission('equipos:ver')
  @ApiOperation({ summary: 'Inventario de equipos con su aptitud calculada' })
  list(@Query() q: EquipmentQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get('categories')
  @RequirePermission('equipos:ver')
  @ApiOperation({ summary: 'Categorías usadas en el inventario' })
  categories() {
    return this.svc.categories();
  }

  @Get('due')
  @RequirePermission('equipos:ver')
  @ApiOperation({ summary: 'Calibraciones, verificaciones y mantenimientos vencidos o por vencer' })
  due(@Query() q: DueQueryDto, @Req() req: AppRequest) {
    return this.svc.due(q.days, actionContext(req));
  }

  @Get(':id')
  @RequirePermission('equipos:ver')
  @ApiOperation({ summary: 'Hoja de vida del equipo' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post()
  @RequirePermission('equipos:crear')
  @ApiOperation({ summary: 'Registrar equipo' })
  create(@Body() dto: EquipmentDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('equipos:editar')
  @ApiOperation({ summary: 'Editar ficha del equipo' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEquipmentDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.update(id, dto, actionContext(req));
  }

  @Post(':id/status')
  @RequirePermission('equipos:editar')
  @ApiOperation({
    summary: 'Poner fuera de servicio, volver a operación o dar de baja (con motivo)',
  })
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EquipmentStatusDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.changeStatus(id, dto, actionContext(req));
  }

  @Post(':id/calibrations')
  @RequirePermission('calibraciones:crear')
  @ApiOperation({ summary: 'Registrar calibración (queda pendiente de aprobación)' })
  addCalibration(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CalibrationDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addCalibration(id, dto, actionContext(req));
  }

  @Post(':id/verifications')
  @RequirePermission('calibraciones:crear')
  @ApiOperation({ summary: 'Registrar verificación intermedia' })
  addVerification(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerificationDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addVerification(id, dto, actionContext(req));
  }

  @Post(':id/maintenances')
  @RequirePermission('equipos:editar')
  @ApiOperation({ summary: 'Registrar mantenimiento preventivo o correctivo' })
  addMaintenance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MaintenanceDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addMaintenance(id, dto, actionContext(req));
  }
}

@ApiTags('Calibraciones')
@ApiCookieAuth()
@Controller('calibrations')
export class CalibrationsController {
  constructor(private readonly svc: EquipmentService) {}

  @Get('pending')
  @RequirePermission('calibraciones:ver')
  @ApiOperation({ summary: 'Calibraciones registradas pendientes de aprobación' })
  pending(@Req() req: AppRequest) {
    return this.svc.pendingCalibrations(actionContext(req));
  }

  @Post(':id/approve')
  @RequirePermission('calibraciones:aprobar')
  @ApiOperation({ summary: 'Aprobar calibración (persona distinta de quien la registró)' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CalibrationReviewDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.approveCalibration(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('calibraciones:anular')
  @ApiOperation({ summary: 'Anular calibración registrada (con motivo)' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CalibrationCancelDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.cancelCalibration(id, dto, actionContext(req));
  }
}
