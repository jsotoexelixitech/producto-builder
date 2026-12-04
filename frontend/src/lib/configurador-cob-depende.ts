// Coberturas padre e hija con % de suma POR RAMO (parámetro de La Mundial en separam, grupo EMI): hasta 4 hijas con su %
// (cvdefecto1..4 / pporce1..4). El padre de cada hija es ccoberdepe (lo marca La Mundial en el core, aquí solo se muestra).
// El % aplica a todos los planes del ramo. Funciones puras: leer la respuesta de nest-api, validar y armar el cuerpo del PUT.

type Obj = Record<string, unknown>;

/** Referencia histórica del piloto; ya no restringe el panel (cada ramo tiene su propia fila EMI). */
export const RAMO_COB_DEPENDE = 18;
export const COB_DEPENDE_MAX_HIJAS = 4;
export const COB_DEPENDE_DECIMALES = 4;

const txt = (v: unknown) => String(v ?? '').trim();
const numero = (v: string) => (txt(v) === '' ? NaN : Number(txt(v).replace(',', '.')));

/** Una hija del formulario: cobertura y % (texto del campo). */
export interface HijaForm {
  ccobertura: string;
  psuma: string;
}

export interface CoberturaRamo {
  ccobertura: string;
  xdescripcion: string;
  /** ccoberdepe; null si La Mundial aún no lo marcó. */
  padre: string | null;
}

export interface CobDependeRamo {
  existe: boolean;
  cparamet: number | null;
  errorFila: string | null;
  maxHijas: number;
  hijas: HijaForm[];
  coberturas: CoberturaRamo[];
}

/** Respuesta de GET ramos/:cramo/cobertura-depende → modelo del formulario (tolerante a datos incompletos). */
export function normalizarCobDependeRamo(r: unknown): CobDependeRamo {
  const o = (r ?? {}) as Obj;
  const hijas = (Array.isArray(o.hijas) ? (o.hijas as Obj[]) : [])
    .map((h) => ({ ccobertura: txt(h.ccobertura), psuma: h.psuma == null ? '' : String(h.psuma) }))
    .filter((h) => h.ccobertura);
  const coberturas = (Array.isArray(o.coberturas) ? (o.coberturas as Obj[]) : []).map((c) => ({
    ccobertura: txt(c.ccobertura),
    xdescripcion: txt(c.xdescripcion),
    padre: txt(c.padre) || null,
  }));
  return {
    existe: o.existe === true,
    cparamet: o.cparamet == null ? null : Number(o.cparamet),
    errorFila: txt(o.errorFila) || null,
    maxHijas: Number(o.maxHijas) > 0 ? Number(o.maxHijas) : COB_DEPENDE_MAX_HIJAS,
    hijas,
    coberturas,
  };
}

/** Coberturas que se pueden elegir como hija en la posición `i`: las del ramo que aún no están elegidas en otra fila. */
export function hijasPosibles(f: HijaForm[], i: number, ramo: CoberturaRamo[]): CoberturaRamo[] {
  const otras = new Set(f.filter((_, j) => j !== i).map((h) => h.ccobertura));
  return ramo.filter((c) => !otras.has(c.ccobertura));
}

export interface ErroresCobDepende {
  general?: string;
  porFila: Array<{ ccobertura?: string; psuma?: string }>;
}

/** Reglas: hija elegida y del ramo, sin repetir, un solo nivel, % de 0 a 100 con hasta 4 decimales, máximo 4. */
export function validarCobDepende(f: HijaForm[], ramo: CoberturaRamo[], max = COB_DEPENDE_MAX_HIJAS): ErroresCobDepende {
  const del = new Map(ramo.map((c) => [c.ccobertura, c]));
  const vistas = new Set<string>();
  const hijasSet = new Set(f.map((h) => h.ccobertura));
  let hay = false;
  const porFila = f.map((h) => {
    const e: { ccobertura?: string; psuma?: string } = {};
    if (!h.ccobertura) e.ccobertura = 'Elige la cobertura hija.';
    else if (!del.has(h.ccobertura)) e.ccobertura = 'No es una cobertura vigente del ramo.';
    else if (vistas.has(h.ccobertura)) e.ccobertura = 'Esta cobertura está repetida.';
    else {
      const padre = del.get(h.ccobertura)!.padre;
      if (padre && hijasSet.has(padre)) e.ccobertura = `Solo un nivel: su padre (${padre}) también está como hija.`;
    }
    if (h.ccobertura) vistas.add(h.ccobertura);
    const n = numero(h.psuma);
    if (!Number.isFinite(n)) e.psuma = 'Indica el % de la suma del padre.';
    else if (n < 0 || n > 100) e.psuma = 'Debe estar entre 0 y 100.';
    else if (Math.abs(n * 10 ** COB_DEPENDE_DECIMALES - Math.round(n * 10 ** COB_DEPENDE_DECIMALES)) > 1e-6) e.psuma = `Máximo ${COB_DEPENDE_DECIMALES} decimales.`;
    if (e.ccobertura || e.psuma) hay = true;
    return e;
  });
  const general = f.length > max ? `Máximo ${max} coberturas hijas por ramo.` : hay ? 'Revisa las filas marcadas en rojo.' : undefined;
  return { porFila, general };
}

export const cobDependeValida = (e: ErroresCobDepende) => !e.general;

/** Cuerpo del PUT (nest-api vuelve a validar). */
export function cuerpoCobDepende(f: HijaForm[]) {
  return { hijas: f.map((h) => ({ ccobertura: h.ccobertura, psuma: numero(h.psuma) })) };
}

/** ¿Cambió el formulario respecto de lo guardado? (mismas coberturas y mismos % numéricos, sin importar el orden). */
export function cobDependeCambio(f: HijaForm[], original: HijaForm[]): boolean {
  const norm = (l: HijaForm[]) => JSON.stringify(l.map((h) => [h.ccobertura, numero(h.psuma)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  return norm(f) !== norm(original);
}

/** Hijas sin padre marcado (ccoberdepe), para el aviso. */
export const hijasSinPadre = (f: HijaForm[], ramo: CoberturaRamo[]) =>
  f.filter((h) => h.ccobertura && !ramo.find((c) => c.ccobertura === h.ccobertura)?.padre).map((h) => h.ccobertura);
