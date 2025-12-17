import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
  });

  // Configurar adaptador WebSocket nativo (sem Socket.IO)
  app.useWebSocketAdapter(new WsAdapter(app));

  // Validação global com class-validator
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      // Mensagens de erro detalhadas
      disableErrorMessages: false,
    }),
  );

  // CORS para desenvolvimento
  app.enableCors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);

  logger.log(`🚀 Servidor rodando em http://localhost:${port}`);
  logger.log(`📡 WebSocket Ingest: ws://localhost:${port}/ingest`);
  logger.log(`📡 WebSocket Live: ws://localhost:${port}/live`);
  logger.log(`🔗 REST API v1: http://localhost:${port}/v1/patients/latest`);
  logger.log(`🔗 REST API legada: http://localhost:${port}/patients/latest`);
  logger.log(`📖 Features: Validação, Rate Limiting (50/s), Heartbeat (30s), Text Parser`);
}

bootstrap();
