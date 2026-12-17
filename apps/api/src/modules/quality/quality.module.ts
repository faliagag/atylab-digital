import { Module } from '@nestjs/common';
import {
  CorrectiveActionsController,
  NonconformitiesController,
  QualityController,
} from './quality.controller';
import { NonconformitiesService } from './nonconformities.service';
import { QualityService } from './quality.service';

@Module({
  controllers: [NonconformitiesController, CorrectiveActionsController, QualityController],
  providers: [NonconformitiesService, QualityService],
})
export class QualityModule {}
