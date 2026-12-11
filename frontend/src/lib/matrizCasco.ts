// Edición celda por celda de la tasa de casco (marangoano.ntasa y macobtipo.nfactor). Lógica pura: sin React ni red.
// Los rangos de suma (marangosum) son solo de lectura: aquí solo sirven de etiqueta de las filas.

export type TipoCelda = 'tasa' | 'factor';
export type Obj = Record<string, unknown>;

export interface Eje {
  id: string;
  etiqueta: string;
}

/** Matriz editable: `original` viene de Sis2000 (null = la celda no existe y no se edita); `actual` es el texto que ve la persona. */
export interface Matriz {
  tipo: TipoCelda;
  filas: Eje[];
  columnas: Eje[];
  original: (number | null)[][];
  actual: string[][];
  /** Llave de Sis2000 de cada celda que existe (para armar el cuerpo). */
  llaves: (Obj | null)[][];
}

export interface Seleccion {
  f1: number;
  c1: number;
  f2: number;
  c2: number;
}

export interface Cambio {
  fila: number;
  columna: number;
  antes: number;
  despues: number;
}

const txt = (v: unknown) => (v == null ? '' : String(v).trim());
const MAX_DECIMALES = 6;
const FACTOR_10 = 10 ** MAX_DECIMALES;

export const redondear6 = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * FACTOR_10) / FACTOR_10;

// ── Números es-VE ──────────────────────────────────────────────────────────────

/**
 * Lee un número escrito en es-VE o con punto: «3,21», «3.21», «1.234,56», «1,234.56». Un solo punto o una sola coma
 * es decimal; con ambos, el último es el decimal; varios iguales son miles. Devuelve null si no es un número.
 */
export function leerNumero(entrada: unknown): number | null {
  let s = txt(entrada).replace(/\s+/g, '').replace(/%$/, '');
  if (s === '' || !/^[-+]?[\d.,]+$/.test(s)) return null;
  const puntos = (s.match(/\./g) ?? []).length;
  const comas = (s.match(/,/g) ?? []).length;
  if (puntos && comas) {
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const mil = dec === ',' ? '.' : ',';
    if (s.split(dec).length > 2) return null;
    s = s.split(mil).join('').replace(dec, '.');
  } else if (puntos > 1) s = s.split('.').join('');
  else if (comas > 1) s = s.split(',').join('');
  else s = s.replace(',', '.');
  if (!/^[-+]?\d*\.?\d+$|^[-+]?\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Texto es-VE de un número (coma decimal, sin miles, hasta 6 decimales). */
export function aTexto(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  return String(redondear6(n)).replace('.', ',');
}

/** Cuántos decimales trae lo escrito. */
function decimalesDe(entrada: string): number {
  const n = leerNumero(entrada);
  if (n == null) return 0;
  const s = txt(entrada).replace(/\s+/g, '');
  const dec = s.includes(',') && s.includes('.') ? (s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.') : s.includes(',') ? ',' : '.';
  const partes = s.split(dec);
  if (partes.length !== 2) return 0;
  return partes[1].replace(/\D/g, '').length;
}

// ── Validación ─────────────────────────────────────────────────────────────────

export function validarCelda(entrada: string, tipo: TipoCelda): string | null {
  const t = txt(entrada);
  if (t === '') return 'Escribe un número.';
  const n = leerNumero(t);
  if (n == null) return 'No es un número.';
  if (tipo === 'factor') {
    if (n <= 0) return 'El factor debe ser mayor que 0.';
  } else {
    if (n < 0) return 'La tasa no puede ser negativa.';
    if (n > 100) return 'La tasa no puede pasar de 100.';
  }
  if (decimalesDe(t) > MAX_DECIMALES) return 'Máximo 6 decimales.';
  return null;
}

// ── Construcción desde las tablas de Sis2000 ───────────────────────────────────

const esNumero = (s: string) => /^-?\d+(\.\d+)?$/.test(s);
const comparar = (a: string, b: string) =>
  esNumero(a) && esNumero(b) ? Number(a) - Number(b) : a.localeCompare(b, 'es', { numeric: true });

export interface Grupo {
  id: string;
  cplan: string;
  ccober: string;
  ctipo: string;
  cuso: string;
}

const esTodas = (v: string) => v === '' || ['N', '0'].includes(v.toUpperCase());
export const idGrupo = (f: Obj) => [txt(f.cplan), txt(f.ccober), txt(f.ctipo), txt(f.cuso)].join('|');

export function etiquetaGrupo(g: Grupo, nombreCobertura: (c: string) => string = (c) => c): string {
  const plan = g.cplan.toUpperCase() === 'N' || g.cplan === '' ? 'Tarifa general' : `Plan ${g.cplan}`;
  const cob = esTodas(g.ccober) ? 'todas las coberturas' : nombreCobertura(g.ccober);
  return `${plan} · ${cob} · tipo ${g.ctipo || '—'} · uso ${g.cuso || '—'}`;
}

/** Grupos distintos (cplan, ccober, ctipo, cuso) de las filas, ordenados. */
export function gruposDe(filas: Obj[]): Grupo[] {
  const mapa = new Map<string, Grupo>();
  for (const f of filas) {
    const id = idGrupo(f);
    if (!mapa.has(id)) mapa.set(id, { id, cplan: txt(f.cplan), ccober: txt(f.ccober), ctipo: txt(f.ctipo), cuso: txt(f.cuso) });
  }
  return [...mapa.values()].sort(
    (a, b) => comparar(a.cplan === 'N' ? '' : a.cplan, b.cplan === 'N' ? '' : b.cplan) || comparar(a.ccober, b.ccober) || comparar(a.ctipo, b.ctipo) || comparar(a.cuso, b.cuso),
  );
}

const formatoMiles = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 });

/** «1.000 – 10.000», «45.001 en adelante» o «Rango 3» si no hay datos de suma. */
export function etiquetaRango(crango: string, rangos: Obj[], cplan: string): string {
  const r = rangos.find((x) => txt(x.crango) === crango && txt(x.cplan) === cplan) ?? rangos.find((x) => txt(x.crango) === crango);
  const min = leerNumero(r?.msumamin);
  const max = leerNumero(r?.msumamax);
  const base = `Rango ${crango}`;
  if (min == null) return base;
  if (max == null || max <= min) return `${base} · ${formatoMiles(min)} en adelante`;
  return `${base} · ${formatoMiles(min)} – ${formatoMiles(max)}`;
}

function celdasIguales(m: (number | null)[][]): string[][] {
  return m.map((fila) => fila.map((v) => aTexto(v)));
}

/** Matriz de tasas de un grupo: filas = rangos de suma, columnas = años. */
export function matrizTasas(tasas: Obj[], rangos: Obj[], grupoId: string): Matriz {
  const delGrupo = tasas.filter((f) => idGrupo(f) === grupoId);
  const cplan = txt(delGrupo[0]?.cplan);
  const idsRango = [...new Set(delGrupo.map((f) => txt(f.crango)))].sort(comparar);
  const idsAno = [...new Set(delGrupo.map((f) => txt(f.fano)))].sort(comparar);
  const original = idsRango.map(() => idsAno.map((): number | null => null));
  const llaves = idsRango.map(() => idsAno.map((): Obj | null => null));
  for (const f of delGrupo) {
    const r = idsRango.indexOf(txt(f.crango));
    const c = idsAno.indexOf(txt(f.fano));
    const n = leerNumero(f.ntasa);
    if (r < 0 || c < 0 || n == null) continue;
    original[r][c] = n;
    llaves[r][c] = { cplan: txt(f.cplan), ccober: txt(f.ccober), ctipo: txt(f.ctipo), cuso: txt(f.cuso), crango: txt(f.crango), fano: txt(f.fano) };
  }
  return {
    tipo: 'tasa',
    filas: idsRango.map((id) => ({ id, etiqueta: etiquetaRango(id, rangos, cplan) })),
    columnas: idsAno.map((id) => ({ id, etiqueta: id })),
    original,
    actual: celdasIguales(original),
    llaves,
  };
}

/** Tabla de factores: una fila por (plan, cobertura, tipo, uso) y una sola columna. */
export function matrizFactores(factores: Obj[], nombreCobertura: (c: string) => string = (c) => c): Matriz {
  const grupos = gruposDe(factores);
  const original = grupos.map((g): (number | null)[] => {
    const f = factores.find((x) => idGrupo(x) === g.id);
    return [leerNumero(f?.nfactor)];
  });
  return {
    tipo: 'factor',
    filas: grupos.map((g) => ({ id: g.id, etiqueta: etiquetaGrupo(g, nombreCobertura) })),
    columnas: [{ id: 'nfactor', etiqueta: 'Factor' }],
    original,
    actual: celdasIguales(original),
    llaves: grupos.map((g): (Obj | null)[] => [{ cplan: g.cplan, ccober: g.ccober, ctipo: g.ctipo, cuso: g.cuso }]),
  };
}

// ── Selección ──────────────────────────────────────────────────────────────────

export function normalizarSeleccion(ancla: { f: number; c: number }, foco: { f: number; c: number }): Seleccion {
  return { f1: Math.min(ancla.f, foco.f), c1: Math.min(ancla.c, foco.c), f2: Math.max(ancla.f, foco.f), c2: Math.max(ancla.c, foco.c) };
}

export const estaSeleccionada = (s: Seleccion | null, f: number, c: number) => Boolean(s && f >= s.f1 && f <= s.f2 && c >= s.c1 && c <= s.c2);

export const tamanoSeleccion = (s: Seleccion) => (s.f2 - s.f1 + 1) * (s.c2 - s.c1 + 1);

/** Mueve el foco con las flechas, sin salirse de la matriz. */
export function moverFoco(foco: { f: number; c: number }, tecla: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight', filas: number, columnas: number) {
  const df = tecla === 'ArrowUp' ? -1 : tecla === 'ArrowDown' ? 1 : 0;
  const dc = tecla === 'ArrowLeft' ? -1 : tecla === 'ArrowRight' ? 1 : 0;
  return { f: Math.max(0, Math.min(filas - 1, foco.f + df)), c: Math.max(0, Math.min(columnas - 1, foco.c + dc)) };
}

// ── Operaciones sobre el texto de las celdas (todas devuelven una copia nueva) ──

const copiar = (a: string[][]) => a.map((f) => [...f]);
const existe = (m: Matriz, f: number, c: number) => m.original[f]?.[c] != null;
const dentro = (m: Matriz, f: number, c: number) => f >= 0 && c >= 0 && f < m.filas.length && c < m.columnas.length;

/** Pone `valor` en una celda solo si existe en Sis2000 (las que no existen no se crean). */
function poner(m: Matriz, out: string[][], f: number, c: number, valor: string) {
  if (dentro(m, f, c) && existe(m, f, c)) out[f][c] = valor;
}

function normalizarTexto(v: string): string {
  const n = leerNumero(v);
  return n == null || decimalesDe(v) > MAX_DECIMALES ? txt(v) : aTexto(n);
}

export function rellenar(m: Matriz, s: Seleccion, valor: string): string[][] {
  const out = copiar(m.actual);
  const v = normalizarTexto(valor);
  for (let f = s.f1; f <= s.f2; f++) for (let c = s.c1; c <= s.c2; c++) poner(m, out, f, c, v);
  return out;
}

/** Como Ctrl+D: el primer valor de cada columna de la selección se repite hacia abajo. Con una sola fila copia la de arriba. */
export function copiarAbajo(m: Matriz, s: Seleccion): string[][] {
  const out = copiar(m.actual);
  const unaFila = s.f1 === s.f2;
  if (unaFila && s.f1 === 0) return out;
  for (let c = s.c1; c <= s.c2; c++) {
    const origen = unaFila ? m.actual[s.f1 - 1][c] : m.actual[s.f1][c];
    if (unaFila ? !existe(m, s.f1 - 1, c) : !existe(m, s.f1, c)) continue;
    for (let f = unaFila ? s.f1 : s.f1 + 1; f <= s.f2; f++) poner(m, out, f, c, origen);
  }
  return out;
}

/** Como Ctrl+R: el primer valor de cada fila de la selección se repite hacia la derecha. Con una sola columna copia la de la izquierda. */
export function copiarDerecha(m: Matriz, s: Seleccion): string[][] {
  const out = copiar(m.actual);
  const unaColumna = s.c1 === s.c2;
  if (unaColumna && s.c1 === 0) return out;
  for (let f = s.f1; f <= s.f2; f++) {
    const co = unaColumna ? s.c1 - 1 : s.c1;
    if (!existe(m, f, co)) continue;
    const origen = m.actual[f][co];
    for (let c = unaColumna ? s.c1 : s.c1 + 1; c <= s.c2; c++) poner(m, out, f, c, origen);
  }
  return out;
}

/** Duplica una fila (un rango de suma) en otras filas. Solo copia donde la celda destino existe. */
export function copiarFilaA(m: Matriz, origen: number, destinos: number[]): string[][] {
  const out = copiar(m.actual);
  for (const d of destinos) {
    if (d === origen) continue;
    for (let c = 0; c < m.columnas.length; c++) if (existe(m, origen, c)) poner(m, out, d, c, m.actual[origen][c]);
  }
  return out;
}

/** Duplica una columna (un año) en otras columnas. */
export function copiarColumnaA(m: Matriz, origen: number, destinos: number[]): string[][] {
  const out = copiar(m.actual);
  for (const d of destinos) {
    if (d === origen) continue;
    for (let f = 0; f < m.filas.length; f++) if (existe(m, f, origen)) poner(m, out, f, d, m.actual[f][origen]);
  }
  return out;
}

/** ¿Se puede copiar todo el grupo de `a` en `b`? Deben tener los mismos rangos y los mismos años. */
export function gruposCompatibles(a: Matriz, b: Matriz): boolean {
  const ids = (e: Eje[]) => e.map((x) => x.id).join('|');
  return a.tipo === b.tipo && ids(a.filas) === ids(b.filas) && ids(a.columnas) === ids(b.columnas);
}

/** Copia las celdas de `origen` (lo que se ve, con los cambios) en `destino`; solo donde la celda destino existe. */
export function copiarGrupo(origen: Matriz, destino: Matriz): string[][] | null {
  if (!gruposCompatibles(origen, destino)) return null;
  const out = copiar(destino.actual);
  for (let f = 0; f < destino.filas.length; f++)
    for (let c = 0; c < destino.columnas.length; c++) if (existe(origen, f, c)) poner(destino, out, f, c, origen.actual[f][c]);
  return out;
}

/** Sube (+) o baja (−) un % solo a la selección. Las celdas con texto inválido o vacío no se tocan. */
export function ajustarPorcentaje(m: Matriz, s: Seleccion, porcentaje: number, sentido: 'subir' | 'bajar'): string[][] {
  const out = copiar(m.actual);
  const k = 1 + (sentido === 'subir' ? porcentaje : -porcentaje) / 100;
  for (let f = s.f1; f <= s.f2; f++)
    for (let c = s.c1; c <= s.c2; c++) {
      const n = leerNumero(m.actual[f]?.[c]);
      if (n != null) poner(m, out, f, c, aTexto(redondear6(n * k)));
    }
  return out;
}

// ── Portapapeles (bloques de Excel) ────────────────────────────────────────────

export function textoDeSeleccion(m: Matriz, s: Seleccion): string {
  const lineas: string[] = [];
  for (let f = s.f1; f <= s.f2; f++) {
    const fila: string[] = [];
    for (let c = s.c1; c <= s.c2; c++) fila.push(m.actual[f]?.[c] ?? '');
    lineas.push(fila.join('\t'));
  }
  return lineas.join('\n');
}

/** Bloque de Excel: filas separadas por salto de línea, columnas por tabulación. */
export function leerBloque(texto: string): string[][] {
  const lineas = texto.replace(/\r\n?/g, '\n').split('\n');
  while (lineas.length > 1 && lineas[lineas.length - 1] === '') lineas.pop();
  return lineas.map((l) => l.split('\t').map((x) => x.trim()));
}

/** Pega desde la esquina superior izquierda de la selección; un solo valor rellena toda la selección. Lo que sobra se descarta. */
export function pegar(m: Matriz, s: Seleccion, bloque: string[][]): { valores: string[][]; pegadas: number; recortadas: boolean } {
  const out = copiar(m.actual);
  const alto = bloque.length;
  const ancho = Math.max(...bloque.map((f) => f.length), 0);
  if (alto === 0 || ancho === 0) return { valores: out, pegadas: 0, recortadas: false };
  let pegadas = 0;
  let recortadas = false;
  if (alto === 1 && ancho === 1 && tamanoSeleccion(s) > 1) {
    const v = normalizarTexto(bloque[0][0]);
    for (let f = s.f1; f <= s.f2; f++)
      for (let c = s.c1; c <= s.c2; c++)
        if (existe(m, f, c)) {
          out[f][c] = v;
          pegadas++;
        }
    return { valores: out, pegadas, recortadas };
  }
  for (let i = 0; i < alto; i++)
    for (let j = 0; j < bloque[i].length; j++) {
      const f = s.f1 + i;
      const c = s.c1 + j;
      if (!dentro(m, f, c)) {
        recortadas = true;
        continue;
      }
      if (!existe(m, f, c)) continue;
      out[f][c] = normalizarTexto(bloque[i][j]);
      pegadas++;
    }
  return { valores: out, pegadas, recortadas };
}

// ── Cambios y errores ──────────────────────────────────────────────────────────

/** Celdas cuyo valor válido difiere del original. Las que están mal escritas se cuentan en `errores`. */
export function celdaCambiada(m: Matriz, f: number, c: number): boolean {
  const antes = m.original[f]?.[c];
  if (antes == null) return false;
  const t = txt(m.actual[f][c]);
  if (t === aTexto(antes)) return false;
  const n = leerNumero(t);
  return n == null || redondear6(n) !== redondear6(antes);
}

export function cambios(m: Matriz): Cambio[] {
  const out: Cambio[] = [];
  m.original.forEach((fila, f) =>
    fila.forEach((antes, c) => {
      if (antes == null || !celdaCambiada(m, f, c)) return;
      const n = leerNumero(m.actual[f][c]);
      if (n != null) out.push({ fila: f, columna: c, antes, despues: redondear6(n) });
    }),
  );
  return out;
}

/** Errores de validación de las celdas que existen, por «fila:columna». */
export function erroresMatriz(m: Matriz): Map<string, string> {
  const out = new Map<string, string>();
  m.original.forEach((fila, f) =>
    fila.forEach((antes, c) => {
      if (antes == null) return;
      const e = validarCelda(m.actual[f][c], m.tipo);
      if (e) out.set(`${f}:${c}`, e);
    }),
  );
  return out;
}

/** La misma matriz con otro texto en las celdas (para aplicar lo editado sobre la lectura de Sis2000). */
export const conActual = (m: Matriz, actual: string[][]): Matriz => ({ ...m, actual });

export const hayCambios = (m: Matriz) => m.original.some((fila, f) => fila.some((_, c) => celdaCambiada(m, f, c)));

// ── Deshacer / Rehacer ─────────────────────────────────────────────────────────

export interface Historial<T> {
  pasado: T[];
  presente: T;
  futuro: T[];
}

const LIMITE_HISTORIAL = 100;
export const nuevoHistorial = <T,>(v: T): Historial<T> => ({ pasado: [], presente: v, futuro: [] });
export const registrar = <T,>(h: Historial<T>, v: T): Historial<T> => ({ pasado: [...h.pasado, h.presente].slice(-LIMITE_HISTORIAL), presente: v, futuro: [] });
export const deshacer = <T,>(h: Historial<T>): Historial<T> =>
  h.pasado.length ? { pasado: h.pasado.slice(0, -1), presente: h.pasado[h.pasado.length - 1], futuro: [h.presente, ...h.futuro] } : h;
export const rehacer = <T,>(h: Historial<T>): Historial<T> =>
  h.futuro.length ? { pasado: [...h.pasado, h.presente], presente: h.futuro[0], futuro: h.futuro.slice(1) } : h;

// ── Cuerpo para la API ─────────────────────────────────────────────────────────

export interface CeldaTasaBody {
  cplan: string;
  ccober: string;
  ctipo: string;
  cuso: string;
  crango: string;
  fano: string;
  ntasa: number;
}
export interface CeldaFactorBody {
  cplan: string;
  ccober: string;
  ctipo: string;
  cuso: string;
  nfactor: number;
}
export interface CuerpoEdicionCasco {
  cusuario: number;
  motivo: string;
  celdas: { marangoano: CeldaTasaBody[]; macobtipo: CeldaFactorBody[] };
}

const limpio = (llave: Obj, campos: string[]) => Object.fromEntries(campos.map((k) => [k, txt(llave[k])]));

/** Solo las celdas que cambian; textos sin espacios a la derecha. `tasas` puede ser de varios grupos. */
export function cuerpoEdicion(cusuario: string, motivo: string, tasas: Matriz[], factores: Matriz | null): CuerpoEdicionCasco {
  const marangoano: CeldaTasaBody[] = [];
  for (const m of tasas)
    for (const c of cambios(m)) {
      const llave = m.llaves[c.fila][c.columna];
      if (llave) marangoano.push({ ...(limpio(llave, ['cplan', 'ccober', 'ctipo', 'cuso', 'crango', 'fano']) as Omit<CeldaTasaBody, 'ntasa'>), ntasa: c.despues });
    }
  const macobtipo: CeldaFactorBody[] = [];
  if (factores)
    for (const c of cambios(factores)) {
      const llave = factores.llaves[c.fila][c.columna];
      if (llave) macobtipo.push({ ...(limpio(llave, ['cplan', 'ccober', 'ctipo', 'cuso']) as Omit<CeldaFactorBody, 'nfactor'>), nfactor: c.despues });
    }
  return { cusuario: Number(cusuario), motivo: txt(motivo), celdas: { marangoano, macobtipo } };
}

export function errorMotivo(motivo: string, cusuario: string): { motivo?: string; cusuario?: string } {
  const e: { motivo?: string; cusuario?: string } = {};
  if (txt(motivo).length < 10) e.motivo = 'Explica el motivo (mínimo 10 caracteres).';
  if (!/^\d+$/.test(txt(cusuario)) || Number(cusuario) < 1) e.cusuario = 'Tu usuario de Sis2000 (número).';
  return e;
}
