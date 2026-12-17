import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  AddTestsDto,
  ReceiveSampleDto,
  SampleEventDto,
  SampleQueryDto,
  SampleReasonDto,
} from './samples.dto';
import { SamplesService } from './samples.service';
import { AssignDto, ReviewDto, RunDataDto, RunQueryDto, RunReasonDto } from './test-runs.dto';
import { TestRunsService } from './test-runs.service';

class AddTestsVersionDto extends AddTestsDto {
  @ApiProperty() @IsInt() @Min(1) version: number;
}

@ApiTags('Laboratorio: muestras')
@ApiCookieAuth()
@Controller('samples')
export class SamplesController {
  constructor(private readonly svc: SamplesService) {}

  @Get()
  @RequirePermission('muestras:ver')
  @ApiOperation({ summary: 'Listar muestras (según alcance)' })
  list(@Query() q: SampleQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get(':id')
  @RequirePermission('muestras:ver')
  @ApiOperation({ summary: 'Ficha con cadena de custodia y ensayos' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post()
  @RequirePermission('muestras:crear')
  @ApiOperation({ summary: 'Recepcionar muestra (código ATY-M-AAAA-NNNNN)' })
  receive(@Body() dto: ReceiveSampleDto, @Req() req: AppRequest) {
    return this.svc.receive(dto, actionContext(req));
  }

  @Post(':id/tests')
  @RequirePermission('muestras:editar')
  @ApiOperation({ summary: 'Agregar ensayos a la muestra' })
  addTests(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTestsVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addTests(id, dto, actionContext(req));
  }

  @Post(':id/events')
  @RequirePermission('muestras:editar')
  @ApiOperation({ summary: 'Registrar movimiento u observación de custodia' })
  addEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SampleEventDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addEvent(id, dto, actionContext(req));
  }

  @Post(':id/discard')
  @RequirePermission('muestras:anular')
  @ApiOperation({ summary: 'Descartar muestra ensayada' })
  discard(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SampleReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.discard(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('muestras:anular')
  @ApiOperation({ summary: 'Anular recepción' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SampleReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.cancel(id, dto, actionContext(req));
  }
}

@ApiTags('Laboratorio: resultados')
@ApiCookieAuth()
@Controller('test-results')
export class TestResultsController {
  constructor(private readonly svc: TestRunsService) {}

  @Get()
  @RequirePermission('resultados:ver')
  @ApiOperation({ summary: 'Resultados aprobados vigentes' })
  list(@Query() q: RunQueryDto, @Req() req: AppRequest) {
    return this.svc.approvedResults(q, actionContext(req));
  }
}

@ApiTags('Laboratorio: ensayos')
@ApiCookieAuth()
@Controller('test-runs')
export class TestRunsController {
  constructor(private readonly svc: TestRunsService) {}

  @Get()
  @RequirePermission('ensayos:ver')
  @ApiOperation({ summary: 'Bandeja de ensayos' })
  list(@Query() q: RunQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get('assignees')
  @RequirePermission('ensayos:editar')
  @ApiOperation({
    summary:
      'Usuarios internos activos que pueden registrar resultados (y si están autorizados para el método)',
  })
  assignees(@Query('methodId', new ParseUUIDPipe({ optional: true })) methodId?: string) {
    return this.svc.assignees(methodId);
  }

  @Get('equipment-options')
  @RequirePermission('ensayos:ver')
  @ApiOperation({ summary: 'Equipos operativos con su aptitud, para seleccionar en un ensayo' })
  equipmentOptions() {
    return this.svc.equipmentOptions();
  }

  @Get(':id')
  @RequirePermission('ensayos:ver')
  @ApiOperation({ summary: 'Ensayo con definición del método, datos, resultados y traza' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post(':id/assign')
  @RequirePermission('ensayos:editar')
  @ApiOperation({ summary: 'Asignar laboratorista' })
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto, @Req() req: AppRequest) {
    return this.svc.assign(id, dto, actionContext(req));
  }

  @Put(':id/data')
  @RequirePermission('resultados:editar')
  @ApiOperation({ summary: 'Guardar datos o registrar para revisión (submit=true)' })
  saveData(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RunDataDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.saveData(id, dto, actionContext(req));
  }

  @Post(':id/approve')
  @RequirePermission('resultados:aprobar')
  @ApiOperation({ summary: 'Aprobar (revisor distinto del ejecutor)' })
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto, @Req() req: AppRequest) {
    return this.svc.approve(id, dto, actionContext(req));
  }

  @Post(':id/reject')
  @RequirePermission('resultados:aprobar')
  @ApiOperation({ summary: 'Devolver con observaciones' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RunReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.reject(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('ensayos:anular')
  @ApiOperation({ summary: 'Anular ensayo no aprobado' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RunReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.cancel(id, dto, actionContext(req));
  }

  @Post(':id/correct')
  @RequirePermission('ensayos:ver')
  @ApiOperation({
    summary:
      'Registrar corrección de un ensayo aprobado (crea uno nuevo; requiere ensayos:editar global)',
  })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RunReasonDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.correct(id, dto, actionContext(req));
  }
}
