import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditBase, actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { AuditService } from '../audit/audit.service';
import { Req, RequirePermission } from '../auth/decorators';
import { PeriodDto } from './analytics.dto';
import { AnalyticsService } from './analytics.service';

@ApiTags('Reportes')
@ApiCookieAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly svc: AnalyticsService,
    private readonly audit: AuditService,
  ) {}

  @Get('operations')
  @RequirePermission('reportes:ver', 'global')
  @ApiOperation({ summary: 'Producción, plazos de entrega y carga del laboratorio' })
  operations(@Query() q: PeriodDto) {
    return this.svc.operations(q);
  }

  @Get('commercial')
  @RequirePermission('reportes:ver', 'global')
  commercial(@Query() q: PeriodDto) {
    return this.svc.commercial(q);
  }

  @Get('finance')
  @RequirePermission('reportes:ver', 'global')
  finance(@Query() q: PeriodDto) {
    return this.svc.finances(q);
  }

  @Get('quality')
  @RequirePermission('reportes:ver', 'global')
  quality(@Query() q: PeriodDto) {
    return this.svc.quality(q);
  }

  @Get(':dataset/export')
  @RequirePermission('reportes:exportar', 'global')
  @ApiOperation({ summary: 'Serie mensual en CSV (queda en la bitácora)' })
  async export(@Param('dataset') dataset: string, @Query() q: PeriodDto, @Req() req: AppRequest) {
    const f = await this.svc.exportCsv(dataset, q);
    await this.audit.record({
      ...auditBase(actionContext(req)),
      module: 'reportes',
      action: 'exportar',
      entity: 'analytics',
      entityId: dataset,
      after: { filename: f.filename },
    });
    return new StreamableFile(f.buffer, {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${f.filename}"`,
      length: f.buffer.length,
    });
  }
}
