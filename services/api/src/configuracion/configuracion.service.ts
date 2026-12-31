import { Injectable } from '@nestjs/common';
import { Almacen } from '../datos/almacen';
import { ConfiguracionOrganizacion } from '../datos/tipos';
import { configuracionPorDefecto, etiquetaFranja, validarConfiguracion } from './configuracion';

/** Configuración vigente de la organización (una por organización). */
@Injectable()
export class ConfiguracionService {
  constructor(private almacen: Almacen) {}

  /**
   * La de organizaciones[0]; si el estado cargado es anterior a esta
   * colección (o de otra organización) se crea con los valores por defecto.
   */
  obtener(): ConfiguracionOrganizacion {
    const org = this.almacen.organizaciones[0];
    const organizacionId = org?.id ?? 'org-demo';
    let config = this.almacen.configuraciones.find((c) => c.organizacionId === organizacionId);
    if (!config) {
      config = configuracionPorDefecto(organizacionId, org?.nombre ?? 'Organización');
      this.almacen.configuraciones.push(config);
    }
    return this.presentar(config);
  }

  /** Guarda el PUT validado; el nombre también renombra la organización. */
  guardar(datos: unknown): ConfiguracionOrganizacion {
    const actual = this.obtener();
    const validada = validarConfiguracion(datos, actual, () => this.almacen.id());
    validada.actualizadaEn = new Date().toISOString();
    const indice = this.almacen.configuraciones.findIndex(
      (c) => c.organizacionId === validada.organizacionId,
    );
    if (indice >= 0) this.almacen.configuraciones[indice] = validada;
    else this.almacen.configuraciones.push(validada);
    const org = this.almacen.organizaciones[0];
    if (org) org.nombre = validada.nombreOrganizacion;
    return this.presentar(validada);
  }

  /** Forma exacta del contrato: nombre desde la organización, etiqueta al día. */
  private presentar(config: ConfiguracionOrganizacion): ConfiguracionOrganizacion {
    const org = this.almacen.organizaciones[0];
    return {
      ...config,
      // Estado guardado antes de que existiera el campo: valor por defecto.
      recordatorioConductorMin: config.recordatorioConductorMin ?? 60,
      coberturaZonaRadioM: config.coberturaZonaRadioM ?? 1000,
      nombreOrganizacion: org?.nombre ?? config.nombreOrganizacion,
      diasServicio: [...config.diasServicio],
      franjas: config.franjas.map((f) => ({ ...f, etiqueta: etiquetaFranja(f.horaInicio, f.horaFin) })),
    };
  }
}
