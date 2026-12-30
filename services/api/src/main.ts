import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { FiltroErrores } from './comun/errores';

async function arrancar(): Promise<void> {
  const adaptador = new FastifyAdapter();
  // POST de acción (pausar/cerrar/resolver) pueden venir sin cuerpo JSON.
  adaptador.getInstance().addContentTypeParser(
    'application/json', { parseAs: 'string' },
    (_req, cuerpo: string, listo) => {
      try { listo(null, cuerpo ? JSON.parse(cuerpo) : {}); }
      catch (error) { listo(error as Error, undefined); }
    },
  );
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adaptador, { bodyParser: false });
  // CORS para la web admin en Vite (y orígenes extra por CORS_ORIGINS).
  const origenes = (process.env.CORS_ORIGINS
    ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({
    origin: origenes,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new FiltroErrores());
  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto, '0.0.0.0');
  new Logger('API').log(`WasiLimpia API en http://127.0.0.1:${puerto} (salud: /salud)`);
}
void arrancar();
