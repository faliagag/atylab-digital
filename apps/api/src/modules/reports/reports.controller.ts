import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import { ReasonDto, ReportDto, ReportQueryDto, UpdateReportDto, VersionDto } from './reports.dto';
import { ReportsService } from './reports.service';

const pdf = (f: { filename: string; buffer: Buffer }) =>
  new StreamableFile(f.buffer, {
    type: 'application/pdf',
    disposition: `attachment; filename="${f.filename}"`,
    length: f.buffer.length,
  });

@ApiTags('Informes')
@ApiCookieAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  @Get()
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Listar informes de ensayo' })
  list(@Query() q: ReportQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get('work-orders')
  @RequirePermission('informes:crear')
  @ApiOperation({ summary: 'OT con ensayos aprobados disponibles para informar' })
  workOrders() {
    return this.svc.workOrders();
  }

  @Get('candidates')
  @RequirePermission('informes:crear')
  @ApiOperation({ summary: 'Ensayos aprobados y vigentes de una OT para incluir en un informe' })
  candidates(@Query('workOrderId', ParseUUIDPipe) workOrderId: string) {
    return this.svc.candidates(workOrderId);
  }

  @Get(':id')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Detalle del informe' })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Get(':id/preview')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Vista previa en PDF del borrador (marca BORRADOR, no se almacena)' })
  async preview(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return pdf(await this.svc.preview(id, actionContext(req)));
  }

  @Get(':id/pdf')
  @RequirePermission('informes:descargar')
  @ApiOperation({ summary: 'Descargar el PDF emitido (verifica su huella SHA-256)' })
  async download(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return pdf(await this.svc.download(id, actionContext(req)));
  }

  @Post()
  @RequirePermission('informes:crear')
  @ApiOperation({ summary: 'Crear informe en borrador con ensayos aprobados de una OT' })
  create(@Body() dto: ReportDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('informes:editar')
  @ApiOperation({ summary: 'Editar un borrador' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReportDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.update(id, dto, actionContext(req));
  }

  @Post(':id/issue')
  @RequirePermission('informes:aprobar')
  @ApiOperation({
    summary: 'Emitir (persona distinta de quien lo preparó): genera y guarda el PDF',
  })
  issue(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.issue(id, dto, actionContext(req));
  }

  @Post(':id/revise')
  @RequirePermission('informes:crear')
  @ApiOperation({ summary: 'Crear una nueva revisión de un informe emitido' })
  revise(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.revise(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('informes:anular')
  @ApiOperation({ summary: 'Anular un informe con motivo' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.cancel(id, dto, actionContext(req));
  }
}
