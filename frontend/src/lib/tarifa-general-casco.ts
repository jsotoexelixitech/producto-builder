// Tasa de casco por antigüedad: solo se muestra la tarifa general (cplan 'N'); los planes con tasa propia no salen en la tabla.
export type FilaCasco = Record<string, unknown>;

const txt = (v: unknown) => (v == null ? '' : String(v).trim());
/** En Sis2000, cplan 'N' (o vacío / sin columna) = tarifa general del ramo. */
export const esTarifaGeneral = (f: FilaCasco) => !('cplan' in f) || txt(f.cplan) === '' || txt(f.cplan).toUpperCase() === 'N';

export const NOMBRE_COBERTURA_CASCO: Record<string, string> = { '1': 'Amplia', '2': 'Pérdida total', '28': 'Pérdida parcial' };

/** ccober 'N' (tasas) o '0' (rangos de suma) = vale para las tres coberturas. */
const esTodas = (v: unknown) => ['N', '0'].includes(txt(v).toUpperCase());

export function etiquetaCoberturaCasco(v: unknown): string {
  const c = txt(v);
  if (c === '') return '—';
  if (esTodas(c)) return 'Todas';
  return NOMBRE_COBERTURA_CASCO[c] ? `${c} · ${NOMBRE_COBERTURA_CASCO[c]}` : c;
}

export interface TarifaGeneral {
  /** Filas a mostrar: las generales; si el ramo no tiene ninguna, las que haya. */
  filas: FilaCasco[];
  /** Planes con tasa propia que quedaron fuera de la tabla (vacío si no hay filas generales). */
  propios: string[];
}

export function tarifaGeneralCasco(filas: FilaCasco[]): TarifaGeneral {
  const generales = filas.filter(esTarifaGeneral);
  if (generales.length === 0) return { filas, propios: [] };
  return { filas: generales, propios: planesPropios(filas) };
}

export function planesPropios(filas: FilaCasco[]): string[] {
  return [...new Set(filas.filter((f) => !esTarifaGeneral(f)).map((f) => txt(f.cplan)))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

/** Filtro de cobertura: la fila de todas las coberturas siempre aplica. */
export function filtrarPorCobertura(filas: FilaCasco[], cober: string): FilaCasco[] {
  if (!cober) return filas;
  return filas.filter((f) => !('ccober' in f) || esTodas(f.ccober) || txt(f.ccober) === cober);
}

export function coberturasDisponibles(filas: FilaCasco[]): string[] {
  return [...new Set(filas.map((f) => txt(f.ccober)).filter((c) => c && !esTodas(c)))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

export function avisoPlanesPropios(propios: string[]): string | null {
  if (propios.length === 0) return null;
  const lista = propios.join(', ');
  return propios.length === 1
    ? `1 plan tiene tasa propia y no sale en esta tabla: ${lista}.`
    : `${propios.length} planes tienen tasa propia y no salen en esta tabla: ${lista}.`;
}
