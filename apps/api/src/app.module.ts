import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CoreModule } from './common/prisma/prisma.module';
import { CorrelationIdMiddleware } from './common/http/correlation-id.middleware';
import { AllExceptionsFilter } from './common/http/http-exception.filter';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { AuthGuard } from './modules/auth/guards/auth.guard';
import { CsrfGuard } from './modules/auth/guards/csrf.guard';
import { PermissionsGuard } from './modules/auth/guards/permissions.guard';
import { BranchesModule } from './modules/branches/branches.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { RolesModule } from './modules/roles/roles.module';
import { SettingsModule } from './modules/settings/settings.module';
import { UsersModule } from './modules/users/users.module';

import { ClientsModule } from './modules/clients/clients.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ServicesModule } from './modules/services/services.module';
import { QuotationsModule } from './modules/quotations/quotations.module';
import { WorkOrdersModule } from './modules/work-orders/work-orders.module';
import { FinanceModule } from './modules/finance/finance.module';
import { LaboratoryModule } from './modules/laboratory/laboratory.module';
import { EquipmentModule } from './modules/equipment/equipment.module';
import { PersonnelModule } from './modules/personnel/personnel.module';
import { ReportsModule } from './modules/reports/reports.module';
import { QualityModule } from './modules/quality/quality.module';
import { PortalModule } from './modules/portal/portal.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { SignaturesModule } from './modules/signatures/signatures.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { StorageModule } from './common/storage/storage.service';

@Module({
  imports: [
    CoreModule,
    // Límite general por IP; los endpoints sensibles (login, MFA) tienen límites propios más estrictos.
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 300) },
    ]),
    AuditModule,
    AuthModule,
    UsersModule,
    RolesModule,
    BranchesModule,
    SettingsModule,
    DashboardModule,
    HealthModule,
    ClientsModule,
    SuppliersModule,
    ProjectsModule,
    ServicesModule,
    QuotationsModule,
    WorkOrdersModule,
    FinanceModule,
    LaboratoryModule,
    EquipmentModule,
    PersonnelModule,
    StorageModule,
    ReportsModule,
    DocumentsModule,
    SignaturesModule,
    QualityModule,
    PortalModule,
    AnalyticsModule,
  ],
  providers: [
    // Orden de evaluación: límite de tasa → CSRF → autenticación → autorización RBAC.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: CsrfGuard },
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*path');
  }
}
