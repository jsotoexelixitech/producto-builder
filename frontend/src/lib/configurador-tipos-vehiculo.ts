// Tipos de vehículo del plan (nest-api GET/PUT/DELETE planes/:cramo/:cplan/auto/tipos-vehiculo y PUT …/auto/tipo-plan).
// En Sis2000: lista en macatvalores PLANTIPOVEH y tipo del plan en maplanes.ctipo. La búsqueda de planes de Nexus solo
// usa la lista cuando el plan tiene tipo 99. Sin imports: lo prueban los test de node.

type Obj = Record<string, unknown>;
const txt = (v: unknown) => (v == null ? '' : String(v).trim());

export const CTIPO_LISTA = 99;
export const CTIPO_TODOS = 0;

export interface TipoVehiculo {
  ctipo: number;
  xtipo: string;
}

export interface TiposVehiculoPlan {
  dominioCreado: boolean;
  /** El plan está en maplanes (los planes de personas no usan esta lista). */
  planDeCosas: boolean;
  existe: boolean;
  activo: boolean | null;
  tipos: number[];
  errorJson: string | null;
  ctipoPlan: number | null;
  tipoPlanTexto: string;
  catalogo: TipoVehiculo[];
  otrosRamos: number[];
  avisos: string[];
}

/** A quién se ofrece el plan: según la lista (99), a todos salvo moto (0) o a un solo tipo. */
export type ModoPlan = 'lista' | 'todos' | 'uno';

const numeros = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n)))].sort((a, b) => a - b) : [];

export function normalizarTiposVehiculo(r: unknown): TiposVehiculoPlan {
  const o = r && typeof r === 'object' ? (r as Obj) : {};
  const ctipo = o.ctipoPlan == null || o.ctipoPlan === '' ? null : Number(o.ctipoPlan);
  return {
    dominioCreado: o.dominioCreado !== false,
    planDeCosas: o.planDeCosas !== false,
    existe: o.existe === true,
    activo: o.activo == null ? null : o.activo === true,
    tipos: numeros(o.tipos),
    errorJson: o.errorJson == null ? null : txt(o.errorJson),
    ctipoPlan: Number.isFinite(ctipo) ? ctipo : null,
    tipoPlanTexto: txt(o.tipoPlanTexto),
    catalogo: (Array.isArray(o.catalogo) ? (o.catalogo as Obj[]) : [])
      .map((c) => ({ ctipo: Number(c.ctipo), xtipo: txt(c.xtipo) }))
      .filter((c) => Number.isInteger(c.ctipo)),
    otrosRamos: numeros(o.otrosRamos),
    avisos: Array.isArray(o.avisos) ? o.avisos.map(txt).filter(Boolean) : [],
  };
}

/** Modo que corresponde al tipo guardado del plan (sin tipo = lista, que es lo que se recomienda configurar). */
export function modoDelPlan(ctipo: number | null): ModoPlan {
  if (ctipo === CTIPO_TODOS) return 'todos';
  if (ctipo == null || ctipo === CTIPO_LISTA) return 'lista';
  return 'uno';
}

/** Tipos para elegir: el catálogo del ramo (sin el 0 «todos») más los guardados que ya no están en él. */
export function opcionesDeTipos(d: Pick<TiposVehiculoPlan, 'catalogo' | 'tipos'>): Array<TipoVehiculo & { fueraDeCatalogo: boolean }> {
  const out = d.catalogo.filter((c) => c.ctipo !== CTIPO_TODOS).map((c) => ({ ...c, fueraDeCatalogo: false }));
  for (const t of d.tipos) if (!out.some((o) => o.ctipo === t)) out.push({ ctipo: t, xtipo: 'No está en el catálogo del ramo', fueraDeCatalogo: true });
  return out.sort((a, b) => a.ctipo - b.ctipo);
}

/** Error de la selección antes de enviar (nest-api valida además contra matipos). */
export function errorSeleccion(seleccion: number[], d: Pick<TiposVehiculoPlan, 'catalogo'>): string | null {
  if (!seleccion.length) return 'Elige al menos un tipo de vehículo.';
  const validos = new Set(d.catalogo.map((c) => c.ctipo));
  const fuera = seleccion.filter((t) => validos.size && !validos.has(t));
  if (fuera.length) return `Quita los tipos que no están en el catálogo del ramo: ${fuera.join(', ')}.`;
  return null;
}

/** Qué cambia respecto de lo guardado (para el resumen antes de guardar). */
export function cambiosSeleccion(guardados: number[], seleccion: number[]) {
  return {
    agregados: seleccion.filter((t) => !guardados.includes(t)).sort((a, b) => a - b),
    quitados: guardados.filter((t) => !seleccion.includes(t)).sort((a, b) => a - b),
  };
}

export const nombreTipo = (ctipo: number, catalogo: TipoVehiculo[]) => {
  const x = catalogo.find((c) => c.ctipo === ctipo)?.xtipo;
  return x ? `${x} (${ctipo})` : `Tipo ${ctipo}`;
};

/** Estado en palabras (color + ícono + texto en el panel). */
export function estadoTiposVehiculo(d: TiposVehiculoPlan): { nivel: 'ok' | 'aviso' | 'error' | 'info'; texto: string } {
  if (d.errorJson) return { nivel: 'error', texto: 'La lista guardada no se puede leer. Vuelve a elegir los tipos y guarda.' };
  if (d.ctipoPlan === CTIPO_LISTA) {
    if (!d.existe || !d.tipos.length) return { nivel: 'error', texto: 'El plan es «varios tipos» pero no tiene lista: hoy no aparece en Nexus para ningún vehículo.' };
    const nombres = d.tipos.map((t) => nombreTipo(t, d.catalogo)).join(', ');
    if (d.activo === false) return { nivel: 'aviso', texto: `Lista desactivada. La búsqueda de Nexus igual ofrece el plan a: ${nombres}.` };
    return { nivel: 'ok', texto: `Se ofrece en Nexus a: ${nombres}.` };
  }
  if (d.ctipoPlan === CTIPO_TODOS) return { nivel: 'info', texto: 'Se ofrece a todos los tipos de vehículo, salvo motocicleta.' };
  if (d.ctipoPlan == null) return { nivel: 'aviso', texto: 'El plan no tiene tipo de vehículo: elige a quién se ofrece.' };
  return { nivel: 'info', texto: `Se ofrece solo a ${nombreTipo(d.ctipoPlan, d.catalogo)}.` };
}

/** Avisos de nest-api que no repite el estado del panel (lista vacía con 99 o lista desactivada ya se ven arriba). */
export const avisosExtra = (avisos: string[]) => avisos.filter((a) => !/no tiene lista|está desactivada/.test(a));
