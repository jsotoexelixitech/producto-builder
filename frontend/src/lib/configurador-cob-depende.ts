// Coberturas padre e hija con % de suma (piloto ramo 18, auto): macatvalores PLAN_COB_DEPENDE + maplancob.ccoberdepe.
// Funciones puras del formulario: leer la respuesta de nest-api, validar y armar el cuerpo del PUT (nest-api vuelve a validar).
// La hija se indica por cobertura: de quién depende y qué % de la suma del padre tiene. Un solo nivel, sin ciclos.

type Obj = Record<string, unknown>;

/** El piloto solo está habilitado para el ramo 18 (automóvil). */
export const RAMO_COB_DEPENDE = 18;
export const COB_DEPENDE_DECIMALES = 4;

const txt = (v: unknown) => String(v ?? '').trim();
const numero = (v: string) => (txt(v) === '' ? NaN : Number(txt(v).replace(',', '.')));

/** Por cobertura hija: su padre y el % de la suma del padre (texto del campo). */
export type CobDependeForm = Record<string, { ccoberdepe: string; psuma: string }>;

export function cobDependeDeConfig(c: Obj | null): CobDependeForm {
  const out: CobDependeForm = {};
  const hijas = Array.isArray(c?.hijas) ? (c!.hijas as Obj[]) : [];
  for (const h of hijas) {
    const hija = txt(h.ccobertura);
    if (hija) out[hija] = { ccoberdepe: txt(h.ccoberdepe), psuma: h.psuma == null ? '' : String(h.psuma) };
  }
  return out;
}

/** Hijas que cuelgan de una cobertura. */
export const hijasDe = (f: CobDependeForm, padre: string) => Object.keys(f).filter((h) => f[h].ccoberdepe === padre);

/**
 * Coberturas que puede elegir `ccobertura` como padre: las del plan, sin ella misma y sin las que ya son hijas (un solo nivel).
 * Si `ccobertura` ya es padre de otras, no puede tener padre (lista vacía).
 */
export function padresPosibles(f: CobDependeForm, ccobertura: string, plan: string[]): string[] {
  if (hijasDe(f, ccobertura).length) return [];
  return plan.filter((c) => c !== ccobertura && !(c in f && f[c].ccoberdepe));
}

export interface ErroresCobDepende {
  general?: string;
  porHija: Record<string, { ccoberdepe?: string; psuma?: string }>;
}

/** Reglas del contrato: padre en el plan, sin autorreferencia, un solo nivel, % de 0 a 100 con hasta 4 decimales. */
export function validarCobDepende(f: CobDependeForm, plan: string[]): ErroresCobDepende {
  const porHija: ErroresCobDepende['porHija'] = {};
  const set = new Set(plan);
  for (const [hija, r] of Object.entries(f)) {
    if (!r.ccoberdepe) continue;
    const e: { ccoberdepe?: string; psuma?: string } = {};
    if (r.ccoberdepe === hija) e.ccoberdepe = 'Una cobertura no puede depender de sí misma.';
    else if (!set.has(r.ccoberdepe)) e.ccoberdepe = 'El padre debe ser una cobertura de este mismo plan.';
    else if (f[r.ccoberdepe]?.ccoberdepe) e.ccoberdepe = 'Solo se permite un nivel: ese padre ya depende de otra cobertura.';
    const n = numero(r.psuma);
    if (!Number.isFinite(n)) e.psuma = 'Indica el % de la suma del padre.';
    else if (n < 0 || n > 100) e.psuma = 'Debe estar entre 0 y 100.';
    else if (Math.abs(n * 10 ** COB_DEPENDE_DECIMALES - Math.round(n * 10 ** COB_DEPENDE_DECIMALES)) > 1e-6) e.psuma = `Máximo ${COB_DEPENDE_DECIMALES} decimales.`;
    if (e.ccoberdepe || e.psuma) porHija[hija] = e;
  }
  return Object.keys(porHija).length ? { porHija, general: 'Revisa las coberturas marcadas en rojo.' } : { porHija };
}

export const cobDependeValida = (e: ErroresCobDepende) => !e.general && Object.keys(e.porHija).length === 0;

/** Cuerpo del PUT: solo las coberturas con padre, en orden de código. */
export function cuerpoCobDepende(f: CobDependeForm) {
  return {
    hijas: Object.entries(f)
      .filter(([, r]) => r.ccoberdepe)
      .map(([ccobertura, r]) => ({ ccobertura, ccoberdepe: r.ccoberdepe, psuma: numero(r.psuma) }))
      .sort((a, b) => a.ccobertura.localeCompare(b.ccobertura)),
  };
}

/** Quita del formulario las filas sin padre (para comparar con lo guardado). */
export function compactarCobDepende(f: CobDependeForm): CobDependeForm {
  return Object.fromEntries(Object.entries(f).filter(([, r]) => r.ccoberdepe));
}
