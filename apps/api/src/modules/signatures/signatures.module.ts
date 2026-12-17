import { Module } from '@nestjs/common';
import { SignaturesController } from './signatures.controller';
import { SignaturesService } from './signatures.service';
import { VerificationController } from './verification.controller';

@Module({
  controllers: [SignaturesController, VerificationController],
  providers: [SignaturesService],
  exports: [SignaturesService],
})
export class SignaturesModule {}
