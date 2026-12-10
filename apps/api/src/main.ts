import 'dotenv/config';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { setupApp } from './app.setup';

async function bootstrap() {
  process.env.TZ = 'UTC'; // almacenamiento en UTC; la presentación se hace en America/Santiago
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });
  const env = setupApp(app);
  await app.listen(env.port, '0.0.0.0');
  Logger.log(`API ATYLAB DIGITAL escuchando en puerto ${env.port} (${env.nodeEnv})`, 'Bootstrap');
}
void bootstrap();
