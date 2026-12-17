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
  ApproveVersionDto,
  DocumentDto,
  DocumentQueryDto,
  RejectVersionDto,
  UpdateDocumentDto,
  VersionUploadDto,
} from './documents.dto';
import { DocumentsService } from './documents.service';

@ApiTags('Gestión documental')
@ApiCookieAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly svc: DocumentsService) {}

  @Get()
  @RequirePermission('documentos:ver')
  @ApiOperation({ summary: 'Listado maestro de documentos controlados' })
  list(@Query() q: DocumentQueryDto) {
    return this.svc.list(q);
  }

  @Get(':id')
  @RequirePermission('documentos:ver')
  @ApiOperation({ summary: 'Documento con su historial de versiones' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(id);
  }

  @Post()
  @RequirePermission('documentos:crear')
  @ApiOperation({ summary: 'Registrar documento controlado' })
  create(@Body() dto: DocumentDto, @Req() req: AppRequest) {
    return this.svc.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('documentos:editar')
  @ApiOperation({ summary: 'Editar datos del documento (el código no cambia)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.update(id, dto, actionContext(req));
  }

  @Post(':id/versions')
  @RequirePermission('documentos:crear')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' }, changeSummary: { type: 'string' } },
    },
  })
  @ApiOperation({ summary: 'Subir nueva versión en borrador (PDF, Office, PNG o JPG; máx. 20 MB)' })
  addVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: VersionUploadDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.addVersion(id, file, dto, actionContext(req));
  }

  @Post(':id/retire')
  @RequirePermission('documentos:anular')
  @ApiOperation({ summary: 'Retirar documento (la versión vigente queda obsoleta)' })
  retire(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.retire(id, dto, actionContext(req));
  }

  @Post('versions/:versionId/approve')
  @RequirePermission('documentos:aprobar')
  @ApiOperation({ summary: 'Aprobar versión (persona distinta de quien la subió)' })
  approve(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: ApproveVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.approve(versionId, dto, actionContext(req));
  }

  @Post('versions/:versionId/reject')
  @RequirePermission('documentos:aprobar')
  @ApiOperation({ summary: 'Rechazar versión con motivo' })
  reject(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: RejectVersionDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.reject(versionId, dto, actionContext(req));
  }

  @Get('versions/:versionId/file')
  @RequirePermission('documentos:ver')
  @ApiOperation({ summary: 'Descargar el archivo de una versión (verifica su huella)' })
  async download(@Param('versionId', ParseUUIDPipe) versionId: string, @Req() req: AppRequest) {
    const f = await this.svc.download(versionId, actionContext(req));
    return new StreamableFile(f.buffer, {
      type: f.mimeType,
      disposition: `attachment; filename="${f.filename}"`,
      length: f.buffer.length,
    });
  }
}
