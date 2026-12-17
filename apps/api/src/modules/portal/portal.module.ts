import { Module } from '@nestjs/common';
import { QuotationsModule } from '../quotations/quotations.module';
import { SignaturesModule } from '../signatures/signatures.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';
import { ServiceRequestsController } from './service-requests.controller';
import { ServiceRequestsService } from './service-requests.service';

@Module({
  imports: [QuotationsModule, SignaturesModule],
  controllers: [PortalController, ServiceRequestsController],
  providers: [PortalService, ServiceRequestsService],
})
export class PortalModule {}
