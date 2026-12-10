import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import { ClientQueryDto, ContactDto, CreateClientDto, UpdateClientDto } from './clients.dto';
import { ClientsService } from './clients.service';

@ApiTags('Clientes')
@ApiCookieAuth()
@Controller('clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @RequirePermission('clientes:ver')
  @ApiOperation({ summary: 'Listar clientes' })
  list(@Query() q: ClientQueryDto) {
    return this.clients.list(q);
  }

  @Get(':id')
  @RequirePermission('clientes:ver')
  @ApiOperation({ summary: 'Ficha de cliente con contactos' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.clients.get(id);
  }

  @Get(':id/history')
  @RequirePermission('clientes:ver')
  @ApiOperation({ summary: 'Historial comercial del cliente' })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.clients.history(id);
  }

  @Post()
  @RequirePermission('clientes:crear')
  @ApiOperation({ summary: 'Crear cliente (valida RUT)' })
  create(@Body() dto: CreateClientDto, @Req() req: AppRequest) {
    return this.clients.create(dto, actionContext(req));
  }

  @Patch(':id')
  @RequirePermission('clientes:editar')
  @ApiOperation({ summary: 'Editar cliente (requiere versión)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
    @Req() req: AppRequest,
  ) {
    return this.clients.update(id, dto, actionContext(req));
  }

  @Post(':id/contacts')
  @RequirePermission('clientes:editar')
  @ApiOperation({ summary: 'Agregar contacto' })
  addContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ContactDto,
    @Req() req: AppRequest,
  ) {
    return this.clients.addContact(id, dto, actionContext(req));
  }

  @Patch(':id/contacts/:contactId')
  @RequirePermission('clientes:editar')
  @ApiOperation({ summary: 'Editar contacto' })
  updateContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body() dto: ContactDto,
    @Req() req: AppRequest,
  ) {
    return this.clients.updateContact(id, contactId, dto, actionContext(req));
  }
}
