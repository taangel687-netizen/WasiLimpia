import { BadRequestException } from '@nestjs/common';
import { ConfiguracionOrganizacion, FranjaConfig } from '../datos/tipos';

/**
 * Configuración de la organización: valores por defecto, etiqueta de franja
 * y validación del PUT /configuracion. Todo lo asignable vive aquí para que
 * el producto se venda a cualquier municipalidad sin tocar código.
 */

const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** '07:00' + '09:30' -> '7:00-9:30', el formato que ya traen zonas/turnos. */
export function etiquetaFranja(horaInicio: string, horaFin: string): string {
  const sinCero = (hora: string) => hora.replace(/^0(?=\d:)/, '');
  return `${sinCero(horaInicio)}-${sinCero(horaFin)}`;
}

function franja(id: string, nombre: string, horaInicio: string, horaFin: string): FranjaConfig {
  return { id, nombre, horaInicio, horaFin, activa: true, etiqueta: etiquetaFranja(horaInicio, horaFin) };
}

/** Configuración inicial de una organización nueva (franjas de la demo). */
export function configuracionPorDefecto(
  organizacionId: string, nombreOrganizacion: string,
): ConfiguracionOrganizacion {
  return {
    organizacionId,
    nombreOrganizacion,
    zonaHoraria: 'America/Lima',
    diasServicio: [1, 2, 3, 4, 5, 6],
    franjas: [
      franja('franja-1', 'Mañana temprano', '07:00', '09:30'),
      franja('franja-2', 'Mañana', '09:00', '11:30'),
      franja('franja-3', 'Mediodía', '11:30', '14:00'),
      franja('franja-4', 'Tarde', '14:00', '16:30'),
    ],
    avisoCercaniaMinutos: 5,
    avisoCercaniaRadioM: 500,
    tiempoQuietoAlertaMin: 15,
    desvioRutaAlertaM: 150,
    sinSenalAlertaMin: 10,
    velocidadMaximaKmh: 60,
    recordatorioConductorMin: 60,
    coberturaZonaRadioM: 1000,
    actualizadaEn: new Date().toISOString(),
  };
}

const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

function textoNoVacio(valor: unknown, campo: string, maximo: number): string {
  if (typeof valor !== 'string' || !valor.trim()) {
    throw new BadRequestException(`${campo} es obligatorio y no puede ir vacío`);
  }
  const texto = valor.trim();
  if (texto.length > maximo) {
    throw new BadRequestException(`${campo} no puede pasar de ${maximo} caracteres`);
  }
  return texto;
}

function umbral(valor: unknown, campo: string, maximo: number, unidad: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0 || valor > maximo) {
    throw new BadRequestException(`${campo} debe ser un número mayor que 0 y hasta ${maximo} ${unidad}`);
  }
  return valor;
}

function validarDias(valor: unknown): number[] {
  if (!Array.isArray(valor) || !valor.length) {
    throw new BadRequestException('diasServicio debe traer al menos un día (1=lunes a 7=domingo)');
  }
  for (const dia of valor) {
    if (!Number.isInteger(dia) || (dia as number) < 1 || (dia as number) > 7) {
      throw new BadRequestException('diasServicio solo acepta días enteros del 1 (lunes) al 7 (domingo)');
    }
  }
  return [...new Set(valor as number[])].sort((a, b) => a - b);
}

function validarFranjas(valor: unknown, generarId: () => string): FranjaConfig[] {
  if (!Array.isArray(valor) || !valor.length) {
    throw new BadRequestException('franjas debe traer al menos una franja horaria');
  }
  const etiquetas = new Set<string>();
  const ids = new Set<string>();
  return valor.map((cruda, i) => {
    const f = (cruda ?? {}) as Record<string, unknown>;
    const nombre = textoNoVacio(f.nombre, `franjas[${i}].nombre`, 80);
    for (const campo of ['horaInicio', 'horaFin'] as const) {
      const hora = f[campo];
      const esFinDia = campo === 'horaFin' && hora === '24:00';
      if (typeof hora !== 'string' || (!RE_HORA.test(hora) && !esFinDia)) {
        throw new BadRequestException(
          `franjas[${i}].${campo} debe ser una hora HH:MM en 24 horas (ej. 07:00)`,
        );
      }
    }
    const horaInicio = f.horaInicio as string;
    const horaFin = f.horaFin as string;
    if (aMinutos(horaInicio) >= aMinutos(horaFin)) {
      throw new BadRequestException(
        `La franja «${nombre}» debe empezar antes de terminar (${horaInicio} a ${horaFin})`,
      );
    }
    const etiqueta = etiquetaFranja(horaInicio, horaFin);
    if (etiquetas.has(etiqueta)) {
      throw new BadRequestException(`Hay dos franjas con el mismo horario ${etiqueta}; deja una sola`);
    }
    etiquetas.add(etiqueta);
    const id = typeof f.id === 'string' && f.id.trim() ? f.id.trim() : generarId();
    if (ids.has(id)) {
      throw new BadRequestException(`Hay dos franjas con el mismo id «${id}»`);
    }
    ids.add(id);
    if (f.activa !== undefined && typeof f.activa !== 'boolean') {
      throw new BadRequestException(`franjas[${i}].activa debe ser verdadero o falso`);
    }
    return { id, nombre, horaInicio, horaFin, activa: f.activa ?? true, etiqueta };
  });
}

/**
 * Valida lo que trae el PUT sobre la configuración actual: campo ausente se
 * queda como está, campo presente debe calzar. Devuelve la configuración
 * completa ya normalizada (sin tocar organizacionId ni actualizadaEn).
 */
export function validarConfiguracion(
  datos: unknown,
  actual: ConfiguracionOrganizacion,
  generarId: () => string,
): ConfiguracionOrganizacion {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new BadRequestException('El cuerpo debe ser un objeto con la configuración');
  }
  const d = datos as Record<string, unknown>;
  const salida: ConfiguracionOrganizacion = { ...actual };

  if (d.nombreOrganizacion !== undefined) {
    salida.nombreOrganizacion = textoNoVacio(d.nombreOrganizacion, 'nombreOrganizacion', 160);
  }
  if (d.zonaHoraria !== undefined) {
    const zona = textoNoVacio(d.zonaHoraria, 'zonaHoraria', 80);
    try {
      new Intl.DateTimeFormat('es', { timeZone: zona });
    } catch {
      throw new BadRequestException(`zonaHoraria «${zona}» no es una zona horaria válida (ej. America/Lima)`);
    }
    salida.zonaHoraria = zona;
  }
  if (d.diasServicio !== undefined) salida.diasServicio = validarDias(d.diasServicio);
  if (d.franjas !== undefined) salida.franjas = validarFranjas(d.franjas, generarId);
  if (d.avisoCercaniaMinutos !== undefined) {
    salida.avisoCercaniaMinutos = umbral(d.avisoCercaniaMinutos, 'avisoCercaniaMinutos', 120, 'minutos');
  }
  if (d.avisoCercaniaRadioM !== undefined) {
    salida.avisoCercaniaRadioM = umbral(d.avisoCercaniaRadioM, 'avisoCercaniaRadioM', 10000, 'metros');
  }
  if (d.tiempoQuietoAlertaMin !== undefined) {
    salida.tiempoQuietoAlertaMin = umbral(d.tiempoQuietoAlertaMin, 'tiempoQuietoAlertaMin', 480, 'minutos');
  }
  if (d.desvioRutaAlertaM !== undefined) {
    salida.desvioRutaAlertaM = umbral(d.desvioRutaAlertaM, 'desvioRutaAlertaM', 5000, 'metros');
  }
  if (d.sinSenalAlertaMin !== undefined) {
    salida.sinSenalAlertaMin = umbral(d.sinSenalAlertaMin, 'sinSenalAlertaMin', 1440, 'minutos');
  }
  if (d.velocidadMaximaKmh !== undefined) {
    salida.velocidadMaximaKmh = umbral(d.velocidadMaximaKmh, 'velocidadMaximaKmh', 200, 'km/h');
  }
  if (d.recordatorioConductorMin !== undefined) {
    salida.recordatorioConductorMin = umbral(
      d.recordatorioConductorMin, 'recordatorioConductorMin', 1440, 'minutos',
    );
  }
  if (d.coberturaZonaRadioM !== undefined) {
    salida.coberturaZonaRadioM = umbral(d.coberturaZonaRadioM, 'coberturaZonaRadioM', 20000, 'metros');
  }
  return salida;
}
