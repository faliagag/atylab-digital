import { Module } from '@nestjs/common';
import { SamplesController, TestRunsController } from './laboratory.controller';
import { SampleTypesController } from './sample-types.controller';
import { SamplesService } from './samples.service';
import { TestMethodsController } from './test-methods.controller';
import { TestRunsService } from './test-runs.service';

@Module({
  controllers: [
    SampleTypesController,
    TestMethodsController,
    SamplesController,
    TestRunsController,
  ],
  providers: [SamplesService, TestRunsService],
})
export class LaboratoryModule {}
