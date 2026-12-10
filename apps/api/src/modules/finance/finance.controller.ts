import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { actionContext } from '../../common/http/action-context';
import type { AppRequest } from '../../common/http/request-context';
import { Req, RequirePermission } from '../auth/decorators';
import {
  CancelInvoiceDto,
  CreateInvoiceDto,
  CreatePaymentDto,
  DteDto,
  InvoiceQueryDto,
  IssueInvoiceDto,
  PaymentQueryDto,
  UpdateInvoiceDto,
} from './finance.dto';
import { FinanceService } from './finance.service';

@ApiTags('Finanzas')
@ApiCookieAuth()
@Controller('finance')
export class FinanceController {
  constructor(private readonly svc: FinanceService) {}

  @Get('invoices')
  @RequirePermission('finanzas:ver', 'global')
  @ApiOperation({ summary: 'Documentos de cobro internos' })
  listInvoices(@Query() q: InvoiceQueryDto) {
    return this.svc.listInvoices(q);
  }

  @Get('invoices/:id')
  @RequirePermission('finanzas:ver', 'global')
  @ApiOperation({ summary: 'Detalle de documento de cobro' })
  getInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.getInvoice(id);
  }

  @Post('invoices')
  @RequirePermission('finanzas:crear', 'global')
  @ApiOperation({ summary: 'Crear documento de cobro (borrador, folio ATY-COB)' })
  createInvoice(@Body() dto: CreateInvoiceDto, @Req() req: AppRequest) {
    return this.svc.createInvoice(dto, actionContext(req));
  }

  @Patch('invoices/:id')
  @RequirePermission('finanzas:editar', 'global')
  @ApiOperation({ summary: 'Editar borrador' })
  updateInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvoiceDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.updateInvoice(id, dto, actionContext(req));
  }

  @Post('invoices/:id/issue')
  @RequirePermission('finanzas:aprobar', 'global')
  @ApiOperation({ summary: 'Emitir documento interno (no es DTE)' })
  issue(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IssueInvoiceDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.issueInvoice(id, dto, actionContext(req));
  }

  @Post('invoices/:id/cancel')
  @RequirePermission('finanzas:anular', 'global')
  @ApiOperation({ summary: 'Anular documento sin pagos' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelInvoiceDto,
    @Req() req: AppRequest,
  ) {
    return this.svc.cancelInvoice(id, dto, actionContext(req));
  }

  @Post('invoices/:id/dte')
  @RequirePermission('finanzas:editar', 'global')
  @ApiOperation({ summary: 'Registrar folio de DTE emitido externamente' })
  dte(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DteDto, @Req() req: AppRequest) {
    return this.svc.registerDte(id, dto, actionContext(req));
  }

  @Get('payments')
  @RequirePermission('finanzas:ver', 'global')
  @ApiOperation({ summary: 'Pagos recibidos' })
  listPayments(@Query() q: PaymentQueryDto) {
    return this.svc.listPayments(q);
  }

  @Post('payments')
  @RequirePermission('finanzas:crear', 'global')
  @ApiOperation({ summary: 'Registrar pago y aplicarlo a documentos' })
  createPayment(@Body() dto: CreatePaymentDto, @Req() req: AppRequest) {
    return this.svc.createPayment(dto, actionContext(req));
  }

  @Get('receivables')
  @RequirePermission('finanzas:ver', 'global')
  @ApiOperation({ summary: 'Cuentas por cobrar por antigüedad' })
  receivables() {
    return this.svc.receivables();
  }
}
