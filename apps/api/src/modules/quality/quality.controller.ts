import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import { NonconformitiesService } from './nonconformities.service';
import {
  AuditCloseDto,
  AuditDto,
  AuditQueryDto,
  CaDto,
  CaImplementDto,
  CaQueryDto,
  CaVerifyDto,
  ComplaintDto,
  ComplaintQueryDto,
  ComplaintTreatDto,
  FindingDto,
  NcCloseDto,
  NcDto,
  NcQueryDto,
  NcTreatDto,
  ReasonDto,
  ReviewDto,
  RiskDto,
  RiskQueryDto,
  UpdateAuditDto,
  UpdateReviewDto,
  UpdateRiskDto,
  VersionDto,
} from './quality.dto';
import { QualityService } from './quality.service';

type Id = string;
const uuid = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('Calidad')
@ApiCookieAuth()
@Controller('nonconformities')
export class NonconformitiesController {
  constructor(private readonly svc: NonconformitiesService) {}

  @Get()
  @RequirePermission('no_conformidades:ver')
  @ApiOperation({ summary: 'No conformidades y trabajo no conforme' })
  list(@Query() q: NcQueryDto, @Req() req: AppRequest) {
    return this.svc.list(q, actionContext(req));
  }

  @Get('people')
  @RequirePermission('no_conformidades:ver')
  @ApiOperation({ summary: 'Personal activo (responsables, auditores)' })
  people() {
    return this.svc.people();
  }

  @Get(':id')
  @RequirePermission('no_conformidades:ver')
  get(@uuid('id') id: Id, @Req() req: AppRequest) {
    return this.svc.get(id, actionContext(req));
  }

  @Post()
  @RequirePermission('no_conformidades:crear')
  @ApiOperation({ summary: 'Registrar una no conformidad' })
  create(@Body() dto: NcDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id/treatment')
  @RequirePermission('no_conformidades:editar')
  @ApiOperation({ summary: 'Contención, impacto, informes afectados y causa raíz' })
  treat(@uuid('id') id: Id, @Body() dto: NcTreatDto, @Req() req: AppRequest) {
    return this.svc.treat(id, dto, actionContext(req));
  }

  @Post(':id/close')
  @RequirePermission('no_conformidades:aprobar')
  @ApiOperation({ summary: 'Cerrar (persona distinta de quien la registró)' })
  close(@uuid('id') id: Id, @Body() dto: NcCloseDto, @Req() req: AppRequest) {
    return this.svc.close(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('no_conformidades:anular')
  cancel(@uuid('id') id: Id, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.cancel(id, dto, actionContext(req));
  }

  @Post(':id/actions')
  @RequirePermission('acciones_correctivas:crear')
  @ApiOperation({ summary: 'Agregar acción correctiva con responsable y plazo' })
  addAction(@uuid('id') id: Id, @Body() dto: CaDto, @Req() req: AppRequest) {
    return this.svc.addAction(id, dto, actionContext(req));
  }
}

@ApiTags('Calidad')
@ApiCookieAuth()
@Controller('corrective-actions')
export class CorrectiveActionsController {
  constructor(private readonly svc: NonconformitiesService) {}

  @Get()
  @RequirePermission('acciones_correctivas:ver')
  list(@Query() q: CaQueryDto, @Req() req: AppRequest) {
    return this.svc.listActions(q, actionContext(req));
  }

  @Post(':id/implement')
  @RequirePermission('acciones_correctivas:editar')
  @ApiOperation({ summary: 'Registrar la implementación (sólo el responsable)' })
  implement(@uuid('id') id: Id, @Body() dto: CaImplementDto, @Req() req: AppRequest) {
    return this.svc.implement(id, dto, actionContext(req));
  }

  @Post(':id/verify')
  @RequirePermission('acciones_correctivas:aprobar')
  @ApiOperation({ summary: 'Verificar la eficacia (persona distinta del responsable)' })
  verify(@uuid('id') id: Id, @Body() dto: CaVerifyDto, @Req() req: AppRequest) {
    return this.svc.verify(id, dto, actionContext(req));
  }

  @Post(':id/cancel')
  @RequirePermission('acciones_correctivas:anular')
  cancel(@uuid('id') id: Id, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.cancelAction(id, dto, actionContext(req));
  }
}

@ApiTags('Calidad')
@ApiCookieAuth()
@Controller('quality')
export class QualityController {
  constructor(private readonly svc: QualityService) {}

  @Get('summary')
  @RequirePermission('calidad:ver')
  @ApiOperation({ summary: 'Indicadores del sistema de gestión' })
  summary() {
    return this.svc.summary();
  }

  @Get('upcoming-actions')
  @RequirePermission('calidad:ver')
  upcoming() {
    return this.svc.upcomingActions();
  }

  // Quejas
  @Get('complaints')
  @RequirePermission('calidad:ver')
  complaints(@Query() q: ComplaintQueryDto) {
    return this.svc.listComplaints(q);
  }
  @Get('complaints/:id')
  @RequirePermission('calidad:ver')
  complaint(@uuid('id') id: Id) {
    return this.svc.getComplaint(id);
  }
  @Post('complaints')
  @RequirePermission('calidad:crear')
  @ApiOperation({ summary: 'Registrar una queja' })
  createComplaint(@Body() dto: ComplaintDto, @Req() req: AppRequest) {
    return this.svc.createComplaint(dto, actionContext(req));
  }
  @Patch('complaints/:id')
  @RequirePermission('calidad:editar')
  @ApiOperation({ summary: 'Tratamiento: acuse, investigación, decisión y respuesta' })
  treatComplaint(@uuid('id') id: Id, @Body() dto: ComplaintTreatDto, @Req() req: AppRequest) {
    return this.svc.treatComplaint(id, dto, actionContext(req));
  }
  @Post('complaints/:id/nonconformity')
  @RequirePermission('no_conformidades:crear')
  @ApiOperation({ summary: 'Abrir una no conformidad a partir de la queja' })
  complaintNc(@uuid('id') id: Id, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.complaintNc(id, dto, actionContext(req));
  }
  @Post('complaints/:id/close')
  @RequirePermission('calidad:aprobar')
  @ApiOperation({ summary: 'Cerrar (persona distinta de quien la trató)' })
  closeComplaint(@uuid('id') id: Id, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.closeComplaint(id, dto, actionContext(req));
  }

  // Riesgos
  @Get('risks')
  @RequirePermission('riesgos:ver')
  risks(@Query() q: RiskQueryDto) {
    return this.svc.listRisks(q);
  }
  @Post('risks')
  @RequirePermission('riesgos:crear')
  createRisk(@Body() dto: RiskDto, @Req() req: AppRequest) {
    return this.svc.createRisk(dto, actionContext(req));
  }
  @Patch('risks/:id')
  @RequirePermission('riesgos:editar')
  updateRisk(@uuid('id') id: Id, @Body() dto: UpdateRiskDto, @Req() req: AppRequest) {
    return this.svc.updateRisk(id, dto, actionContext(req));
  }

  // Auditorías internas
  @Get('audits')
  @RequirePermission('auditorias:ver')
  audits(@Query() q: AuditQueryDto) {
    return this.svc.listAudits(q);
  }
  @Get('audits/:id')
  @RequirePermission('auditorias:ver')
  auditDetail(@uuid('id') id: Id) {
    return this.svc.getAudit(id);
  }
  @Post('audits')
  @RequirePermission('auditorias:crear')
  @ApiOperation({ summary: 'Planificar una auditoría interna' })
  createAudit(@Body() dto: AuditDto, @Req() req: AppRequest) {
    return this.svc.createAudit(dto, actionContext(req));
  }
  @Patch('audits/:id')
  @RequirePermission('auditorias:editar')
  updateAudit(@uuid('id') id: Id, @Body() dto: UpdateAuditDto, @Req() req: AppRequest) {
    return this.svc.updateAudit(id, dto, actionContext(req));
  }
  @Post('audits/:id/start')
  @RequirePermission('auditorias:editar')
  startAudit(@uuid('id') id: Id, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.startAudit(id, dto, actionContext(req));
  }
  @Post('audits/:id/findings')
  @RequirePermission('auditorias:editar')
  @ApiOperation({ summary: 'Registrar hallazgo (una no conformidad abre su NC)' })
  addFinding(@uuid('id') id: Id, @Body() dto: FindingDto, @Req() req: AppRequest) {
    return this.svc.addFinding(id, dto, actionContext(req));
  }
  @Post('audits/:id/close')
  @RequirePermission('auditorias:aprobar')
  closeAudit(@uuid('id') id: Id, @Body() dto: AuditCloseDto, @Req() req: AppRequest) {
    return this.svc.closeAudit(id, dto, actionContext(req));
  }
  @Post('audits/:id/cancel')
  @RequirePermission('auditorias:anular')
  cancelAudit(@uuid('id') id: Id, @Body() dto: ReasonDto, @Req() req: AppRequest) {
    return this.svc.cancelAudit(id, dto, actionContext(req));
  }

  // Revisión por la dirección
  @Get('reviews')
  @RequirePermission('calidad:ver')
  reviews() {
    return this.svc.listReviews();
  }
  @Get('reviews/:id')
  @RequirePermission('calidad:ver')
  review(@uuid('id') id: Id) {
    return this.svc.getReview(id);
  }
  @Post('reviews')
  @RequirePermission('calidad:crear')
  createReview(@Body() dto: ReviewDto, @Req() req: AppRequest) {
    return this.svc.createReview(dto, actionContext(req));
  }
  @Patch('reviews/:id')
  @RequirePermission('calidad:editar')
  updateReview(@uuid('id') id: Id, @Body() dto: UpdateReviewDto, @Req() req: AppRequest) {
    return this.svc.updateReview(id, dto, actionContext(req));
  }
  @Post('reviews/:id/approve')
  @RequirePermission('calidad:aprobar')
  @ApiOperation({ summary: 'Aprobar (persona distinta): congela los indicadores' })
  approveReview(@uuid('id') id: Id, @Body() dto: VersionDto, @Req() req: AppRequest) {
    return this.svc.approveReview(id, dto, actionContext(req));
  }
}
