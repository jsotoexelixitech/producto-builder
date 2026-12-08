/**
 * Funciones puras de la experiencia del asistente de planes (anuncios para lector de pantalla, teclado del
 * rail de pasos, textos de pendientes, densidad de tablas y montos es-VE). No tocan la API ni la lógica de negocio.
 */

/** Texto que se anuncia (aria-live) al cambiar de paso. */
export function anuncioPaso(indice: number, total: number, titulo: string): string {
  return `Paso ${indice + 1} de ${total}: ${titulo}`;
}

/** «Falta 1 dato por completar» / «Faltan 3 datos por completar» (vacío si no falta nada). */
export function textoFaltan(n: number): string {
  if (!(n > 0)) return '';
  return n === 1 ? 'Falta 1 dato por completar' : `Faltan ${n} datos por completar`;
}

export type TeclaRail = 'ArrowDown' | 'ArrowUp' | 'ArrowRight' | 'ArrowLeft' | 'Home' | 'End';

/**
 * Índice al que se mueve el foco en el rail de pasos con el teclado, saltando los pasos bloqueados.
 * Devuelve -1 si la tecla no aplica o no hay ningún paso habilitado.
 */
export function destinoRail(habilitados: readonly boolean[], desde: number, tecla: string): number {
  const n = habilitados.length;
  if (!n) return -1;
  const ok = (i: number) => habilitados[i] === true;
  if (tecla === 'Home') return habilitados.findIndex((h) => h);
  if (tecla === 'End') {
    for (let i = n - 1; i >= 0; i -= 1) if (ok(i)) return i;
    return -1;
  }
  const paso = tecla === 'ArrowDown' || tecla === 'ArrowRight' ? 1 : tecla === 'ArrowUp' || tecla === 'ArrowLeft' ? -1 : 0;
  if (!paso) return -1;
  let i = desde;
  for (let k = 0; k < n; k += 1) {
    i = (i + paso + n) % n;
    if (ok(i)) return i;
  }
  return -1;
}

export type DensidadTabla = 'comoda' | 'compacta';

/** Valor guardado → densidad válida (cualquier otra cosa = cómoda). */
export function normalizarDensidad(valor: unknown): DensidadTabla {
  return valor === 'compacta' ? 'compacta' : 'comoda';
}

/** Monto con dos decimales en es-VE (1.234,56); vacío o no numérico → «—». */
export function montoVE(valor: unknown): string {
  const n = typeof valor === 'number' ? valor : Number(valor);
  if (valor == null || valor === '' || !Number.isFinite(n)) return '—';
  return n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
