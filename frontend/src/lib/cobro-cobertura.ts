// Cobro por cobertura en planes de auto: tres formas de cobrar (tarifa general / con prima / sin prima), factores de
// casco y avisos. Funciones puras: se prueban con `npm test -w frontend`. Las tablas viven en Nexus (nest-api); aquí
// solo se arma lo que se muestra y lo que se envía.

import { avisoSumaMaximaVacia } from './configurador-combo.ts';

type Obj = Record<string, unknown>;

export type ModoCobro = 'general' | 'con_prima' | 'sin_prima';
/** Sub-selector de «Con prima»: monto (mprima), porcentaje (pprima) o tasa por antigüedad (maplantar_ano). */
export type SubModoPrima = 'monto' | 'porcentaje' | 'tasa_antiguedad';

export const COBERTURAS_CASCO = ['1', '2', '28'];
/** Cobertura de exceso de límite en los ramos de auto (en el ramo 26 la 8 es RCV, no exceso). */
export const COB_EXCESO = '8';

export const ETIQUETA_COBRO: Record<ModoCobro, string> = {
  general: 'Tarifa general',
  con_prima: 'Con prima',
  sin_prima: 'Sin prima',
};

export const AYUDA_COBRO: Record<ModoCobro, string> = {
  general: 'El plan no pone prima: rige la tabla general (Tipos y uso, tasa de casco, tasa de exceso).',
  con_prima: 'El plan fija la prima (monto, % o tasa por antigüedad) y no se usa la tabla general.',
  sin_prima: 'Prima 0: la cobertura sale en la cotización y en la póliza con su suma o límite, sin cobro.',
};

export const AYUDA_SUBMODO: Record<SubModoPrima, string> = {
  monto: 'Monto fijo, igual para cualquier suma.',
  porcentaje: 'Porcentaje sobre la suma asegurada.',
  tasa_antiguedad: 'Tasa según la antigüedad del vehículo; se carga en «Tasas por antigüedad» del plan. Hasta cargar los tramos se cobra con la tarifa general.',
};

export const ETIQUETA_SUBMODO: Record<SubModoPrima, string> = {
  monto: 'Monto',
  porcentaje: '%',
  tasa_antiguedad: 'Tasa por antigüedad',
};

export interface CoberturaCobro {
  ccober: string;
  descripcion: string;
  modo: ModoCobro;
  subModo: SubModoPrima | null;
  origenTarifa: string;
  origenSuma: string;
  avisos: string[];
}

export interface ComoSeCobra {
  cramo: number;
  cplan: string;
  rama: string;
  escrituraHabilitada: boolean;
  coberturas: CoberturaCobro[];
}

const texto = (v: unknown) => String(v ?? '').trim();

/** Respuesta de GET como-se-cobra → forma segura; null si no trae lista de coberturas (el front vuelve al comportamiento actual). */
export function normalizarComoSeCobra(raw: unknown): ComoSeCobra | null {
  const r = (raw && typeof raw === 'object' ? ((raw as Obj).data && typeof (raw as Obj).data === 'object' ? (raw as Obj).data : raw) : null) as Obj | null;
  if (!r || !Array.isArray(r.coberturas)) return null;
  const modos: Record<string, ModoCobro> = { tarifa_general: 'general', con_prima: 'con_prima', sin_prima: 'sin_prima' };
  const subs: SubModoPrima[] = ['monto', 'porcentaje', 'tasa_antiguedad'];
  return {
    cramo: Number(r.cramo) || 0,
    cplan: texto(r.cplan),
    rama: texto(r.rama),
    escrituraHabilitada: r.escrituraHabilitada === true,
    coberturas: (r.coberturas as Obj[])
      .map((c) => {
        const modo = modos[texto(c.modo)];
        const sub = texto(c.subModo) as SubModoPrima;
        return {
          ccober: texto(c.ccober),
          descripcion: texto(c.descripcion),
          modo: modo ?? 'con_prima',
          subModo: modo === 'con_prima' && subs.includes(sub) ? sub : null,
          origenTarifa: texto(c.origenTarifa),
          origenSuma: texto(c.origenSuma),
          avisos: Array.isArray(c.avisos) ? (c.avisos as unknown[]).map(texto).filter(Boolean) : [],
        };
      })
      .filter((c) => c.ccober),
  };
}

/** Modo de una cobertura según lo que dijo nest-api; sin dato, null (el llamador usa el comportamiento de hoy). */
export function cobroDe(info: ComoSeCobra | null, ccober: string): CoberturaCobro | null {
  return info?.coberturas.find((c) => c.ccober.toUpperCase() === ccober.trim().toUpperCase()) ?? null;
}

/** Sub-modo de «Con prima» a partir de pprima/mprima del plan (0/0 no es «con prima»). */
export function subModoDePrecio(pprima: number, mprima: number): SubModoPrima {
  return pprima > 0 && !(mprima > 0) ? 'porcentaje' : 'monto';
}

/** Modo inicial cuando nest-api no responde: lo de hoy, y 0/0 se ve como «Tarifa general». */
export function cobroSinDato(pprima: number, mprima: number): ModoCobro {
  return pprima > 0 || mprima > 0 ? 'con_prima' : 'general';
}

/** Modo con el que entra una cobertura nueva: en el ramo 18, casco 1/2/28, 7 y 8 = tarifa general; el resto, con prima. */
export function cobroPorDefecto(ccober: string, cramo: number): ModoCobro {
  // Los códigos son los del ramo 18; en otros ramos (p. ej. el 26) el mismo código es otra cobertura.
  return cramo === 18 && ['1', '2', '28', '7', '8'].includes(ccober.trim()) ? 'general' : 'con_prima';
}

/** Exceso de límite opcional: la cobertura 8 del ramo 18 (en otros ramos el código 8 es otra cobertura, p. ej. RCV en el 26). */
export const esExcesoOpcional = (ccober: string, cramo: number) => ccober.trim() === COB_EXCESO && cramo === 18;

/** Cobertura de casco (1, 2, 28). */
export const esCasco = (ccober: string, cramo: number) => cramo === 18 && COBERTURAS_CASCO.includes(ccober.trim());

/**
 * Precio que se manda al plan. «Tarifa general», «Sin prima» y tasa por antigüedad van con 0/0 explícito (el Combo
 * precarga pprima/mprima de la tarifa del ramo y, sin esto, quedarían grabados). Con prima manda solo la elegida.
 */
export function precioParaPayload(
  cobro: ModoCobro,
  sub: SubModoPrima,
  pprima: number,
  mprima: number,
): { pprima: number; mprima: number } {
  if (cobro !== 'con_prima' || sub === 'tasa_antiguedad') return { pprima: 0, mprima: 0 };
  return sub === 'porcentaje' ? { pprima, mprima: 0 } : { pprima: 0, mprima };
}

/** Falta de «Con prima»: valor > 0 o, en tasa por antigüedad, tramos cargados. null = bien. */
export function faltaValorConPrima(
  cobro: ModoCobro,
  sub: SubModoPrima,
  valor: number,
  conTramos: boolean,
): string | null {
  if (cobro !== 'con_prima') return null;
  if (sub === 'tasa_antiguedad') return conTramos ? null : 'Con tasa por antigüedad carga los tramos en «Tasas por antigüedad» del plan.';
  if (!(valor > 0)) return sub === 'porcentaje' ? 'Con prima, escribe una tasa mayor que 0.' : 'Con prima, escribe un monto mayor que 0.';
  return null;
}

/**
 * Avisos de prima 0 que sí son reales (nunca por «sin prima», que es informativo ni por tarifa general):
 * con prima y valor 0, o tasa sin suma máxima fuera de casco.
 */
export function avisoPrimaCero(c: {
  nombre: string;
  ccober: string;
  cramo: number;
  cobro: ModoCobro;
  sub: SubModoPrima;
  valor: number;
  sumaMax: number;
}): string | null {
  if (c.cobro !== 'con_prima') return null;
  if (c.sub === 'tasa_antiguedad') return null;
  if (!(c.valor > 0)) return `«${c.nombre}»: con prima y valor 0, la cobertura saldría sin cobro. Escribe el valor o elige «Sin prima».`;
  return avisoSumaMaximaVacia({
    nombre: c.nombre,
    sumaMax: c.sumaMax,
    modo: c.sub === 'porcentaje' ? 'tasa' : 'prima',
    tasa: c.valor,
    casco: esCasco(c.ccober, c.cramo),
  });
}

/** Texto corto de dónde sale la tarifa y la suma de la cobertura (lo que dice nest-api). */
export function textoOrigenCobertura(c: Pick<CoberturaCobro, 'origenTarifa' | 'origenSuma'> | null): string {
  if (!c) return '';
  const partes: string[] = [];
  if (c.origenSuma) partes.push(`Suma: ${c.origenSuma}`);
  if (c.origenTarifa) partes.push(`Tarifa: ${c.origenTarifa}`);
  return partes.join(' · ');
}

/**
 * Lista completa de coberturas «sin prima» del plan para el PUT: reemplaza el conjunto. Las coberturas que no se
 * editan en esta pantalla (de baja o fuera de la lista) se conservan tal como las dijo nest-api.
 */
export function listaSinPrima(
  info: ComoSeCobra | null,
  elegidas: Record<string, ModoCobro>,
  editables: string[],
): string[] {
  const editadas = new Set(editables.map((c) => c.trim()));
  const salida = new Set<string>();
  for (const c of info?.coberturas ?? []) if (c.modo === 'sin_prima' && !editadas.has(c.ccober)) salida.add(c.ccober);
  for (const [cc, modo] of Object.entries(elegidas)) if (modo === 'sin_prima') salida.add(cc.trim());
  return [...salida].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

/** Mensaje cuando el plan se guardó pero el segundo paso (PUT sin-prima) falló. */
export function mensajeFalloSinPrima(detalle: string): string {
  return `El plan se guardó, pero no se pudo registrar qué coberturas van «Sin prima»${detalle ? ` (${detalle})` : ''}. Hasta repetirlo se cobran con la tarifa general o con prima 0. Entra a editar el plan y vuelve a guardar.`;
}

// ── Factores de casco (Amplia 1, Pérdida total 2, Pérdida parcial 28) ─────────────────────────────────────────────

export const FACTOR_SIS: Record<string, number> = { '1': 1, '2': 0.7, '28': 0.8 };
export const NOMBRE_CASCO: Record<string, string> = { '1': 'Amplia', '2': 'Pérdida total', '28': 'Pérdida parcial' };

export interface FactorCasco {
  ccober: string;
  nombre: string;
  factor: number;
  factorSis: number;
  origen: 'SIS' | 'NEXUS';
  actualizadoPor: string;
  updatedAt: string;
}

export interface FactoresCasco {
  escrituraHabilitada: boolean;
  factores: FactorCasco[];
}

/** Respuesta de GET auto/factores-casco; siempre devuelve las tres coberturas (las que falten, con el valor del SIS). */
export function normalizarFactoresCasco(raw: unknown): FactoresCasco {
  const r = (raw && typeof raw === 'object' ? ((raw as Obj).data && typeof (raw as Obj).data === 'object' ? (raw as Obj).data : raw) : {}) as Obj;
  const lista = Array.isArray(r.factores) ? (r.factores as Obj[]) : [];
  return {
    escrituraHabilitada: r.escrituraHabilitada === true,
    factores: COBERTURAS_CASCO.map((cc) => {
      const f = lista.find((x) => texto(x.ccober) === cc);
      const sis = Number(f?.factorSis);
      const factorSis = Number.isFinite(sis) && f?.factorSis != null ? sis : FACTOR_SIS[cc];
      const valor = Number(f?.factor);
      return {
        ccober: cc,
        nombre: texto(f?.nombre) || NOMBRE_CASCO[cc],
        factor: Number.isFinite(valor) && f?.factor != null ? valor : factorSis,
        factorSis,
        origen: texto(f?.origen).toUpperCase() === 'NEXUS' ? 'NEXUS' : 'SIS',
        actualizadoPor: texto(f?.actualizadoPor),
        updatedAt: texto(f?.updatedAt),
      };
    }),
  };
}

/** Factor (0,7) → porcentaje para mostrar ('70'); sin ceros de más. */
export function factorAPorcentaje(factor: number): string {
  return String(Math.round(factor * 10000) / 100);
}

/** Texto del input (acepta coma) → factor, o null si no es un porcentaje válido (mayor que 0 y hasta 150). */
export function porcentajeAFactor(entrada: string): number | null {
  const t = entrada.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || n > 150) return null;
  return Math.round(n * 100) / 10000;
}

/** Cambios entre lo mostrado y lo escrito: solo las coberturas con porcentaje válido y distinto. */
export function cambiosFactores(
  actuales: FactorCasco[],
  escritos: Record<string, string>,
): { cambios: Array<{ ccober: string; factor: number }>; invalidas: string[] } {
  const cambios: Array<{ ccober: string; factor: number }> = [];
  const invalidas: string[] = [];
  for (const a of actuales) {
    const e = escritos[a.ccober];
    if (e === undefined) continue;
    const f = porcentajeAFactor(e);
    if (f == null) {
      invalidas.push(a.ccober);
      continue;
    }
    if (Math.abs(f - a.factor) > 1e-9) cambios.push({ ccober: a.ccober, factor: f });
  }
  return { cambios, invalidas };
}

export const AVISO_FACTORES_CASCO = 'Solo cambia las cotizaciones y pólizas de Nexus; el SIS sigue con 100 / 70 / 80.';
