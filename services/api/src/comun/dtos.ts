import { Type } from 'class-transformer';
import {
  IsArray, IsEmail, IsEnum, IsISO8601, IsInt, IsNumber, IsOptional, IsString, Matches, MaxLength,
  Max, Min, MinLength, ValidateNested,
} from 'class-validator';

export class LoginDto {
  @IsEmail() correo!: string;
  @IsString() clave!: string;
}
export class CrearOrganizacionDto {
  @IsString() nombre!: string;
  @IsOptional() @IsString() ruc?: string;
}
export class CrearSedeDto {
  @IsString() organizacionId!: string;
  @IsString() nombre!: string;
  @IsOptional() @IsString() direccion?: string;
}
export class CrearUsuarioDto {
  @IsString() organizacionId!: string;
  @IsString() nombre!: string;
  @IsEmail() correo!: string;
  @IsString() clave!: string;
  @IsEnum(['admin', 'planificacion', 'conductor', 'vecino']) rol!: 'admin' | 'planificacion' | 'conductor' | 'vecino';
}
/** Consulta de zona por coordenadas; radioM opcional pisa el de configuración. */
export class ResolverZonaDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsNumber() @Min(10) @Max(20000) radioM?: number;
}
/** Casa del vecino; sin zonaId se resuelve por coordenadas (400 si queda fuera de cobertura). */
export class GuardarCasaDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsString() @MaxLength(200) direccion?: string;
  @IsOptional() @IsString() zonaId?: string;
}
export class CrearZonaDto {
  @IsString() organizacionId!: string;
  @IsString() nombre!: string;
  @IsString() slug!: string;
  @IsString() franja!: string;
}
export class ParadaDto {
  @IsInt() @Min(1) orden!: number;
  @IsString() nombre!: string;
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
}
export class PuntoDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
}
export class CrearRutaDto {
  @IsOptional() @IsString() organizacionId?: string;
  @IsString() zonaId!: string;
  @IsString() nombre!: string;
  @IsOptional() @IsString() franja?: string;
  @IsOptional() @IsEnum(['borrador', 'publicada']) estado?: 'borrador' | 'publicada';
  @IsArray() @ValidateNested({ each: true }) @Type(() => ParadaDto) paradas!: ParadaDto[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PuntoDto) trazado?: PuntoDto[];
  @IsOptional() @IsNumber() @Min(0) distanciaKm?: number;
}
export class NuevaVersionRutaDto {
  @IsOptional() @IsString() nombre?: string;
  @IsOptional() @IsString() franja?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ParadaDto) paradas!: ParadaDto[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => PuntoDto) trazado!: PuntoDto[];
  @IsOptional() @IsNumber() @Min(0) distanciaKm?: number;
}
export class CrearVehiculoDto {
  @IsOptional() @IsString() organizacionId?: string;
  @IsString() @MaxLength(30) codigo!: string;
  @IsOptional() @IsString() @MaxLength(20) placa?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(60000) capacidadKg?: number;
  @IsOptional() @IsEnum(['telefono', 'rastreador']) fuenteGps?: 'telefono' | 'rastreador';
  @IsOptional() @IsString() rastreadorId?: string;
  @IsOptional() @IsString() conductorId?: string;
}
export class EditarVehiculoDto {
  @IsOptional() @IsString() @MaxLength(30) codigo?: string;
  @IsOptional() @IsString() @MaxLength(20) placa?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(60000) capacidadKg?: number;
  @IsOptional() @IsEnum(['telefono', 'rastreador']) fuenteGps?: 'telefono' | 'rastreador';
  @IsOptional() @IsString() rastreadorId?: string;
  @IsOptional() @IsString() conductorId?: string;
}
export class CrearConductorDto {
  @IsString() @MaxLength(120) nombre!: string;
  @IsOptional() @IsString() @MaxLength(30) licencia?: string;
  @IsOptional() @IsEmail() correo?: string;
  @IsOptional() @IsString() @MinLength(6) clave?: string;
}
export class EditarConductorDto {
  @IsOptional() @IsString() @MaxLength(120) nombre?: string;
  @IsOptional() @IsString() @MaxLength(30) licencia?: string;
}
export class IniciarTurnoDto {
  @IsString() rutaId!: string;
  @IsString() vehiculoId!: string;
  @IsString() conductorId!: string;
  @IsOptional() @IsISO8601() inicio?: string;
}
export class PosicionDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsNumber() @Min(0) @Max(200) velocidadKmh!: number;
  @IsOptional() @IsNumber() rumbo?: number;
  @IsOptional() @IsNumber() @Min(0) precisionM?: number;
  @IsEnum(['telefono', 'rastreador']) fuente!: 'telefono' | 'rastreador';
  @IsISO8601() registradaEn!: string;
}
export class LotePosicionesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => PosicionDto) posiciones!: PosicionDto[];
}
export class CrearIncidenciaDto {
  @IsOptional() @IsString() turnoId?: string;
  @IsOptional() @IsString() zonaId?: string;
  @IsString() tipo!: string;
  @IsString() descripcion!: string;
  @IsOptional() @IsString() evidenciaNombre?: string;
  @IsOptional() @IsString() evidenciaUrl?: string;
}
export class ResolverIncidenciaDto {
  @IsString() resolucion!: string;
}
export class EvaluarAvisoDto {
  @IsString() turnoId!: string;
  @IsOptional() @IsString() vecinoId?: string;
}
export class EstimarDto {
  @IsString() turnoId!: string;
  @IsOptional() @IsString() vecinoId?: string;
}

export class CrearAsignacionDto {
  /** Compatibilidad: si no viene fechaInicio, fecha es el inicio (una_vez). */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fecha debe ser YYYY-MM-DD' }) fecha?: string;
  @Matches(/^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/, { message: 'franja debe ser como 9:00-11:30' }) franja!: string;
  @IsString() rutaId!: string;
  @IsString() vehiculoId!: string;
  @IsString() conductorId!: string;
  @IsOptional() @IsEnum(['una_vez', 'diaria', 'semanal', 'laborables'])
  frecuencia?: 'una_vez' | 'diaria' | 'semanal' | 'laborables';
  /** Solo semanal: 1=lunes .. 7=domingo. */
  @IsOptional() @IsArray() @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true })
  diasSemana?: number[];
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fechaInicio debe ser YYYY-MM-DD' })
  fechaInicio?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fechaFin debe ser YYYY-MM-DD' })
  fechaFin?: string;
}
export class CrearPublicacionDto {
  @IsString() zonaId!: string;
  @IsString() @MaxLength(160) titulo!: string;
  @IsString() @MaxLength(2000) mensaje!: string;
}
export class CambiarEstadoIncidenciaDto {
  @IsEnum(['abierta', 'en_revision', 'resuelta', 'reabierta'])
  estado!: 'abierta' | 'en_revision' | 'resuelta' | 'reabierta';
  @IsOptional() @IsString() resolucion?: string;
}
