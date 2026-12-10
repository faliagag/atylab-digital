import { INestApplication, ValidationPipe } from '@nestjs/common';
import { validationExceptionFactory } from './common/http/validation-messages';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { APP_ENV, type AppEnv } from './config/env';

/** Configuración común de la aplicación (usada por main.ts y por las pruebas de integración). */
export function setupApp(app: INestApplication) {
  const env = app.get<AppEnv>(APP_ENV);
  const express = app as NestExpressApplication;
  if (env.trustProxy) express.set('trust proxy', 1); // detrás de Nginx: IP real del cliente
  express.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser());
  express.useBodyParser('json', { limit: '1mb' });
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: env.webOrigins,
    credentials: true,
    exposedHeaders: ['x-correlation-id'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: false,
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.enableShutdownHooks();

  if (env.nodeEnv !== 'production' || process.env.SWAGGER_ENABLED === 'true') {
    const config = new DocumentBuilder()
      .setTitle('ATYLAB DIGITAL — API')
      .setDescription(
        'API REST de la plataforma LIMS, administrativa y de calidad ISO/IEC 17025 de ATYLAB. Versión v1.',
      )
      .setVersion('1.0.0')
      .addCookieAuth('atylab_at')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config), {
      jsonDocumentUrl: 'api/docs/openapi.json',
    });
  }
  return env;
}
