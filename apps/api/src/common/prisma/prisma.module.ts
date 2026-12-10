import { Global, Module } from '@nestjs/common';
import { APP_ENV, loadEnv } from '../../config/env';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [{ provide: APP_ENV, useFactory: loadEnv }, PrismaService],
  exports: [APP_ENV, PrismaService],
})
export class CoreModule {}
