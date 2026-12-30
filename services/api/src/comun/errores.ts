import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class FiltroErrores implements ExceptionFilter {
  private log = new Logger('API');
  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse();
    const req = host.switchToHttp().getRequest();
    const estado = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const detalle = error instanceof HttpException ? error.getResponse() : 'Error interno';
    if (estado >= 500) this.log.error(error);
    res.status(estado).send({
      error: typeof detalle === 'string' ? detalle : (detalle as { message?: unknown }).message ?? detalle,
      estado,
      ruta: req.url,
      fecha: new Date().toISOString(),
    });
  }
}
