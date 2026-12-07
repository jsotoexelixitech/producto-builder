// Ayuda por paso del configurador: preferencia «cerré esta ayuda» y línea de estado al final del paso.
// Funciones puras (el almacenamiento se pasa de fuera): se prueban en node.
import type { AlmacenTexto } from './ayudas/preferencia.ts';
import type { ItemRevision } from './configurador.ts';

export const PREFIJO_AYUDA_PASO = 'ipb:ayuda-paso:';

/** true solo si la persona la cerró antes; sin dato o sin almacenamiento queda abierta. */
export function ayudaPasoCerrada(almacen: AlmacenTexto | null | undefined, id: string): boolean {
  try {
    return almacen?.getItem(PREFIJO_AYUDA_PASO + id) === '0';
  } catch {
    return false;
  }
}

export function guardarAyudaPaso(almacen: AlmacenTexto | null | undefined, id: string, abierta: boolean): void {
  try {
    almacen?.setItem(PREFIJO_AYUDA_PASO + id, abierta ? '1' : '0');
  } catch {
    // sin almacenamiento: la ayuda funciona igual, solo no se recuerda
  }
}

export interface LineaEstado {
  nivel: 'ok' | 'falta';
  texto: string;
}

/** «Completo» o «Falta: a · b · c y N más». Sin dato (null/undefined) no se muestra nada: no se inventa. */
export function lineaEstado(faltas: readonly string[] | null | undefined, max = 3, okTexto = 'Este paso está completo.'): LineaEstado | null {
  if (!faltas) return null;
  const lista = faltas.map((f) => f.trim()).filter(Boolean);
  if (!lista.length) return { nivel: 'ok', texto: okTexto };
  const vistas = lista.slice(0, max).join(' · ');
  const resto = lista.length - max;
  return { nivel: 'falta', texto: `Falta: ${vistas}${resto > 0 ? ` y ${resto} más` : ''}` };
}

/** Lo que falta de una sección según «¿se puede emitir?» (solo errores). null = la revisión no habla de esa sección. */
export function faltasDeRevision(items: readonly ItemRevision[] | null | undefined, seccion: string): string[] | null {
  if (!items) return null;
  const propios = items.filter((i) => i.seccion === seccion);
  if (!propios.length) return null;
  return propios.filter((i) => i.nivel === 'error').map((i) => i.mensaje);
}

/** Secciones del plan que dependen de tener coberturas cargadas. */
export const SECCIONES_CON_COBERTURAS = ['coberturas', 'tarifas', 'deducibles', 'comisiones', 'tasas-antiguedad', 'tarifa-dias'];

/** Estado de una sección con lo que ya está en pantalla (cantidad de coberturas); null = no hay dato para decirlo. */
export function estadoPorCoberturas(seccion: string, cantidad: number | null): { faltas: string[]; ok: string } | null {
  if (cantidad == null || !SECCIONES_CON_COBERTURAS.includes(seccion)) return null;
  return cantidad > 0
    ? { faltas: [], ok: `El plan tiene ${cantidad} cobertura${cantidad === 1 ? '' : 's'}.` }
    : { faltas: ['el plan todavía no tiene coberturas (agrégalas en «Coberturas»)'], ok: '' };
}
