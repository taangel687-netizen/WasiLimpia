import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { Rol } from '../datos/tipos';

export interface CargaJwt { sub: string; rol: Rol; organizacionId: string; correo: string; exp: number; }

const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url');
const secreto = () => process.env.JWT_SECRET || 'solo-desarrollo-local-cambiar-en-produccion';

export function hashClave(clave: string): string {
  const sal = randomBytes(16).toString('hex');
  return `${sal}:${scryptSync(clave, sal, 64).toString('hex')}`;
}
export function verificarClave(clave: string, guardado: string): boolean {
  const [sal, hash] = guardado.split(':');
  if (!sal || !hash) return false;
  const calculado = scryptSync(clave, sal, 64);
  const esperado = Buffer.from(hash, 'hex');
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
}
export function firmarJwt(carga: Omit<CargaJwt, 'exp'>): string {
  const minutos = Number(process.env.JWT_EXPIRES_MIN ?? 480);
  const cuerpo: CargaJwt = { ...carga, exp: Math.floor(Date.now() / 1000) + minutos * 60 };
  const encabezado = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const datos = b64(JSON.stringify(cuerpo));
  const firma = createHmac('sha256', secreto()).update(`${encabezado}.${datos}`).digest('base64url');
  return `${encabezado}.${datos}.${firma}`;
}
export function verificarJwt(token: string): CargaJwt | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const esperada = createHmac('sha256', secreto()).update(`${partes[0]}.${partes[1]}`).digest('base64url');
  const a = Buffer.from(partes[2]);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const carga = JSON.parse(Buffer.from(partes[1], 'base64url').toString()) as CargaJwt;
    return carga.exp > Math.floor(Date.now() / 1000) ? carga : null;
  } catch { return null; }
}
