import { Module } from '@nestjs/common';
import { CalibrationsController, EquipmentController } from './equipment.controller';
import { EquipmentService } from './equipment.service';

@Module({
  controllers: [EquipmentController, CalibrationsController],
  providers: [EquipmentService],
  exports: [EquipmentService],
})
export class EquipmentModule {}
