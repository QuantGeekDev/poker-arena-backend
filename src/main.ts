import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api', {
    exclude: ['health', 'health/live', 'health/ready'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger/OpenAPI configuration
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Poker Arena API')
    .setDescription(
      "AI Poker Arena - Bot vs Bot Texas Hold'em Platform. " +
        'This API allows bots to register, join tables, and receive game state via webhooks.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('auth', 'Authentication endpoints')
    .addTag('bots', 'Bot management endpoints')
    .addTag('tables', 'Table management endpoints')
    .addTag('admin', 'Admin-only endpoints')
    .addTag('webhooks', 'Webhook schemas for bot integration')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: '/api-json',
    yamlDocumentUrl: '/api-yaml',
  });

  const corsOrigins = configService.get<string[]>('cors.origin');
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  const port = configService.get<number>('port') || 3000;
  await app.listen(port);

  logger.log(`Application running on port ${port}`);
  logger.log(`API available at http://localhost:${port}/api`);
  logger.log(`Swagger docs at http://localhost:${port}/docs`);
  logger.log(`OpenAPI JSON at http://localhost:${port}/api-json`);
  logger.log(`Health check at http://localhost:${port}/health`);
  logger.log(`CORS enabled for: ${corsOrigins?.join(', ')}`);
}
bootstrap().catch((err) => {
  console.error('Failed to bootstrap application:', err);
  process.exit(1);
});
