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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { MAX_UPLOAD_BYTES } from '../../common/storage/storage.service';
import { Req, RequirePermission } from '../auth/decorators';
import {
  ReasonReviewDto,
  ReviewDto,
  TrustAnchorUploadDto,
  UpdateTrustAnchorDto,
} from './signatures.dto';
import { SignaturesService } from './signatures.service';

const pdf = (f: { filename: string; buffer: Buffer }) =>
  new StreamableFile(f.buffer, {
    type: 'application/pdf',
    disposition: `attachment; filename="${f.filename}"`,
    length: f.buffer.length,
  });

const upload = (maxBytes: number) =>
  UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: maxBytes, files: 1 } }),
  );

const FILE_BODY = {
  schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
};

@ApiTags('Firma electrónica')
@ApiCookieAuth()
@Controller('signatures')
export class SignaturesController {
  constructor(private readonly svc: SignaturesService) {}

  // Autoridades de confianza
  @Get('trust-anchors')
  @RequirePermission('firma:ver')
  @ApiOperation({ summary: 'Autoridades de confianza (CA de los PSC) registradas' })
  anchors() {
    return this.svc.listAnchors();
  }

  @Post('trust-anchors')
  @RequirePermission('firma:administrar', 'global')
  @upload(64 * 1024)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' }, name: { type: 'string' } },
    },
  })
  @ApiOperation({ summary: 'Registrar una autoridad (certificado público raíz o intermedio)' })
  addAnchor(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: TrustAnchorUploadDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addAnchor(file?.buffer, dto, actionContext(req));
  }

  @Patch('trust-anchors/:id')
  @RequirePermission('firma:administrar', 'global')
  @ApiOperation({ summary: 'Renombrar, activar o desactivar una autoridad' })
  updateAnchor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTrustAnchorDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.updateAnchor(id, dto, actionContext(req));
  }

  // Certificados de firmantes
  @Get('certificates')
  @RequirePermission('firma:ver')
  @ApiOperation({ summary: 'Certificados de firma (propios, o todos para el administrador)' })
  certificates(@Query('status') status: string | undefined, @Req() req: AppRequest) {
    return this.svc.listCertificates(actionContext(req), status);
  }

  @Post('certificates')
  @RequirePermission('firma:firmar')
  @upload(64 * 1024)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Registrar mi certificado público de firma (nunca la clave privada)' })
  register(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: AppRequest) {
    return this.svc.registerCertificate(file?.buffer, actionContext(req));
  }

  @Post('certificates/:id/approve')
  @RequirePermission('firma:administrar', 'global')
  @ApiOperation({ summary: 'Aprobar el certificado de otra persona' })
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto, @Req() req: AppRequest) {
    return this.svc.approveCertificate(id, dto, actionContext(req));
  }

  @Post('certificates/:id/reject')
  @RequirePermission('firma:administrar', 'global')
  @ApiOperation({ summary: 'Rechazar un certificado con motivo' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonReviewDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.rejectCertificate(id, dto, actionContext(req));
  }

  @Post('certificates/:id/revoke')
  @RequirePermission('firma:ver')
  @ApiOperation({ summary: 'Revocar un certificado aprobado (su titular o el administrador)' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonReviewDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.revokeCertificate(id, dto, actionContext(req));
  }

  // Firma de informes
  @Get('reports')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Informes emitidos con el estado de sus firmas' })
  reports(@Req() req: AppRequest) {
    return this.svc.reports(actionContext(req));
  }

  @Get('reports/:id')
  @RequirePermission('informes:ver')
  @ApiOperation({ summary: 'Firmas de un informe y documento oficial vigente' })
  reportSignatures(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.reportSignatures(id, actionContext(req));
  }

  @Get('reports/:id/document')
  @RequirePermission('informes:descargar')
  @ApiOperation({ summary: 'Descargar el PDF oficial vigente (el que se debe firmar)' })
  async document(@Param('id', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return pdf(await this.svc.document(id, actionContext(req)));
  }

  @Post('reports/:id')
  @RequirePermission('firma:firmar')
  @upload(MAX_UPLOAD_BYTES)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({ summary: 'Subir el PDF firmado con mi certificado y validarlo' })
  sign(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: AppRequest,
  ) {
    return this.svc.sign(id, file, actionContext(req));
  }

  @Post(':signatureId/revalidate')
  @RequirePermission('firma:ver')
  @ApiOperation({ summary: 'Revalidar una firma con resultado no concluyente' })
  revalidate(@Param('signatureId', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return this.svc.revalidate(id, actionContext(req));
  }

  @Get(':signatureId/file')
  @RequirePermission('informes:descargar')
  @ApiOperation({ summary: 'Descargar el PDF de una firma (verifica su huella)' })
  async file(@Param('signatureId', ParseUUIDPipe) id: string, @Req() req: AppRequest) {
    return pdf(await this.svc.signedFile(id, actionContext(req)));
  }
}
