/**
 * Tarifas de exceso de Auto/Casco por clase y grupo (Sis2000: PRTARIFA_EXCESO). Lógica sin React para poder probarla.
 * No confundir con la «Tasa de exceso %» de RCV por tipo y uso (macattip.ptasaexc), que se edita en «Tipo y uso».
 */

export interface TarifaExceso {
  ctarifa_exceso: number;
  xclase: string;
  xgrupo: string;
  ptasa_exceso: number;
  mgrua: number;
  activo: boolean;
}

export interface TarifaExcesoForm {
  /** Solo en el alta; vacío = Sis2000 asigna el siguiente código. */
  ctarifa_exceso: string;
  xclase: string;
  xgrupo: string;
  ptasa_exceso: string;
  mgrua: string;
}

export const LARGO_TEXTO_EXCESO = 250;
export const CODIGO_EXCESO_MAX = 2147483647;

export const FORM_TARIFA_EXCESO_VACIO: TarifaExcesoForm = { ctarifa_exceso: '', xclase: '', xgrupo: '', ptasa_exceso: '', mgrua: '0' };

const txt = (v: unknown) => (v == null ? '' : String(v).trim());
const aNumero = (v: string): number | undefined => {
  const t = txt(v).replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
};
const dosDecimales = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** Fila de nest-api (acepta nombres en mayúsculas y `bactivo`). */
export function normalizarTarifaExceso(r: Record<string, unknown>): TarifaExceso {
  const g = (k: string) => r[k] ?? r[k.toUpperCase()];
  const activo = r.activo ?? g('bactivo');
  return {
    ctarifa_exceso: Number(g('ctarifa_exceso')),
    xclase: txt(g('xclase')),
    xgrupo: txt(g('xgrupo')),
    ptasa_exceso: Number(g('ptasa_exceso') ?? 0),
    mgrua: Number(g('mgrua') ?? 0),
    activo: activo === true || Number(activo) === 1,
  };
}

export function formDeTarifaExceso(t: TarifaExceso): TarifaExcesoForm {
  return { ctarifa_exceso: String(t.ctarifa_exceso), xclase: t.xclase, xgrupo: t.xgrupo, ptasa_exceso: String(t.ptasa_exceso), mgrua: String(t.mgrua) };
}

/**
 * Clase obligatoria; clase y grupo hasta 250 caracteres; tasa obligatoria entre 0 y 100 y grúa de 0 o más, ambas con
 * 2 decimales. En el alta el código es opcional, entero positivo y no puede repetirse (`existentes`).
 */
export function validarTarifaExceso(f: TarifaExcesoForm, nueva: boolean, existentes: number[] = []): Partial<Record<keyof TarifaExcesoForm, string>> {
  const e: Partial<Record<keyof TarifaExcesoForm, string>> = {};
  if (nueva && txt(f.ctarifa_exceso)) {
    const c = Number(txt(f.ctarifa_exceso));
    if (!Number.isInteger(c) || c < 1 || c > CODIGO_EXCESO_MAX) e.ctarifa_exceso = 'El código es un número entero mayor que 0.';
    else if (existentes.includes(c)) e.ctarifa_exceso = `Ya existe la tarifa de exceso ${c}: usa otro código o déjalo vacío.`;
  }
  if (!txt(f.xclase)) e.xclase = 'Escribe la clase.';
  else if (txt(f.xclase).length > LARGO_TEXTO_EXCESO) e.xclase = `Máximo ${LARGO_TEXTO_EXCESO} caracteres.`;
  if (txt(f.xgrupo).length > LARGO_TEXTO_EXCESO) e.xgrupo = `Máximo ${LARGO_TEXTO_EXCESO} caracteres.`;
  const tasa = aNumero(f.ptasa_exceso);
  if (tasa === undefined) e.ptasa_exceso = 'Escribe la tasa (%); puede ser 0.';
  else if (Number.isNaN(tasa) || tasa < 0 || tasa > 100) e.ptasa_exceso = 'Es un porcentaje: entre 0 y 100.';
  else if (!dosDecimales(tasa)) e.ptasa_exceso = 'Hasta 2 decimales.';
  const grua = aNumero(f.mgrua);
  if (grua !== undefined) {
    if (Number.isNaN(grua) || grua < 0) e.mgrua = 'Debe ser un número de 0 o más.';
    else if (!dosDecimales(grua)) e.mgrua = 'Hasta 2 decimales.';
  }
  return e;
}

/** Cuerpo del POST (con código si se digitó) o del PUT (sin código: no se cambia). Grúa vacía = 0. */
export function cuerpoTarifaExceso(f: TarifaExcesoForm, nueva: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (nueva && txt(f.ctarifa_exceso)) out.ctarifa_exceso = Number(txt(f.ctarifa_exceso));
  out.xclase = txt(f.xclase);
  out.xgrupo = txt(f.xgrupo);
  out.ptasa_exceso = aNumero(f.ptasa_exceso) ?? 0;
  out.mgrua = aNumero(f.mgrua) ?? 0;
  return out;
}
