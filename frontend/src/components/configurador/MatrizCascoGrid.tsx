import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowRightToLine, CopyPlus, Minus, PenLine, Plus, Redo2, Undo2 } from 'lucide-react';
import {
  ajustarPorcentaje,
  aTexto,
  celdaCambiada,
  copiarAbajo,
  copiarColumnaA,
  copiarDerecha,
  copiarFilaA,
  erroresMatriz,
  estaSeleccionada,
  leerBloque,
  leerNumero,
  moverFoco,
  normalizarSeleccion,
  pegar,
  rellenar,
  tamanoSeleccion,
  textoDeSeleccion,
  type Matriz,
} from '@/lib/matrizCasco';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InfoTip } from '@/components/ui/info-tip';
import { cn } from '@/lib/utils';

type Pos = { f: number; c: number };
type PanelCopia = 'fila' | 'columna' | 'grupo' | null;

export interface DestinoGrupo {
  id: string;
  etiqueta: string;
}

interface Props {
  matriz: Matriz;
  editable: boolean;
  /** Texto de la esquina de la tabla (qué es cada fila). */
  tituloFilas: string;
  tituloColumnas: string;
  ayudaCelda: string;
  onCambiar: (actual: string[][]) => void;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  onDeshacer: () => void;
  onRehacer: () => void;
  /** Grupos con los mismos rangos y años: destinos de «Copiar todo el grupo a otro grupo». */
  destinosGrupo?: DestinoGrupo[];
  onCopiarGrupo?: (destinos: string[]) => void;
}

const BTN = 'inline-flex items-center gap-1';

/** Matriz editable con selección de bloques, teclado, portapapeles de Excel y ayudas para duplicar valores. */
export function MatrizCascoGrid(p: Props) {
  const { matriz: m, editable } = p;
  const [ancla, setAncla] = useState<Pos>({ f: 0, c: 0 });
  const [foco, setFoco] = useState<Pos>({ f: 0, c: 0 });
  const [arrastrando, setArrastrando] = useState(false);
  const [editando, setEditando] = useState<{ f: number; c: number; texto: string } | null>(null);
  const [aviso, setAviso] = useState('');
  const [panel, setPanel] = useState<PanelCopia>(null);
  const [destinos, setDestinos] = useState<string[]>([]);
  const [valorRellenar, setValorRellenar] = useState('');
  const [pct, setPct] = useState('');
  const raiz = useRef<HTMLDivElement>(null);

  const sel = useMemo(() => normalizarSeleccion(ancla, foco), [ancla, foco]);
  const errores = useMemo(() => erroresMatriz(m), [m]);
  const lista = useMemo(
    () => [...errores.entries()].map(([k, e]) => ({ k, e, f: Number(k.split(':')[0]), c: Number(k.split(':')[1]) })),
    [errores],
  );
  const hayFilas = m.filas.length > 0 && m.columnas.length > 0;

  useEffect(() => {
    const soltar = () => setArrastrando(false);
    window.addEventListener('mouseup', soltar);
    return () => window.removeEventListener('mouseup', soltar);
  }, []);

  const existe = (f: number, c: number) => m.original[f]?.[c] != null;

  function aplicar(actual: string[][], mensaje = '') {
    p.onCambiar(actual);
    setAviso(mensaje);
  }

  function empezarEdicion(f: number, c: number, texto?: string) {
    if (!editable || !existe(f, c)) return;
    setEditando({ f, c, texto: texto ?? m.actual[f][c] });
  }

  function terminarEdicion(guardar: boolean) {
    if (!editando) return;
    const { f, c, texto } = editando;
    setEditando(null);
    if (guardar && texto.trim() !== m.actual[f][c]) {
      const out = m.actual.map((x) => [...x]);
      const n = leerNumero(texto);
      out[f][c] = n == null ? texto.trim() : aTexto(n) === '' ? texto.trim() : /[.,]\d{7,}/.test(texto) ? texto.trim() : aTexto(n);
      aplicar(out);
    }
    raiz.current?.focus();
  }

  function mover(tecla: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight', extender: boolean) {
    const n = moverFoco(foco, tecla, m.filas.length, m.columnas.length);
    setFoco(n);
    if (!extender) setAncla(n);
  }

  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    if (editando || !hayFilas) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (k.startsWith('Arrow')) {
      e.preventDefault();
      mover(k as 'ArrowUp', e.shiftKey);
    } else if (k === 'Enter' || k === 'F2') {
      e.preventDefault();
      empezarEdicion(foco.f, foco.c);
    } else if (k === 'Escape') {
      setAncla(foco);
      setPanel(null);
    } else if (ctrl && k.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) p.onRehacer();
      else p.onDeshacer();
    } else if (ctrl && k.toLowerCase() === 'y') {
      e.preventDefault();
      p.onRehacer();
    } else if (ctrl && k.toLowerCase() === 'd' && editable) {
      e.preventDefault();
      aplicar(copiarAbajo(m, sel), 'Copiado hacia abajo.');
    } else if (ctrl && k.toLowerCase() === 'r' && editable) {
      e.preventDefault();
      aplicar(copiarDerecha(m, sel), 'Copiado hacia la derecha.');
    } else if (!ctrl && !e.altKey && k.length === 1 && /[\d,.-]/.test(k)) {
      e.preventDefault();
      empezarEdicion(foco.f, foco.c, k);
    }
  }

  function alCopiar(e: ClipboardEvent<HTMLDivElement>) {
    if (editando || !hayFilas) return;
    e.clipboardData.setData('text/plain', textoDeSeleccion(m, sel));
    e.preventDefault();
    setAviso(`${tamanoSeleccion(sel)} celda(s) copiadas.`);
  }

  function alPegar(e: ClipboardEvent<HTMLDivElement>) {
    if (editando || !editable || !hayFilas) return;
    e.preventDefault();
    const r = pegar(m, sel, leerBloque(e.clipboardData.getData('text/plain')));
    if (r.pegadas === 0) return setAviso('No se pegó nada: no hay celdas editables en ese lugar.');
    aplicar(r.valores, `${r.pegadas} celda(s) pegadas${r.recortadas ? '; lo que no cabía en la matriz se descartó' : ''}.`);
  }

  function celdaMouseDown(e: React.MouseEvent, f: number, c: number) {
    if (e.button !== 0) return;
    if (e.shiftKey) setFoco({ f, c });
    else {
      setAncla({ f, c });
      setFoco({ f, c });
    }
    setArrastrando(true);
    if (editando) terminarEdicion(true);
    raiz.current?.focus();
  }

  function aplicarCopiaA() {
    if (!destinos.length) return;
    if (panel === 'fila') aplicar(copiarFilaA(m, foco.f, destinos.map(Number)), `Fila copiada en ${destinos.length}.`);
    else if (panel === 'columna') aplicar(copiarColumnaA(m, foco.c, destinos.map(Number)), `Columna copiada en ${destinos.length}.`);
    else if (panel === 'grupo') p.onCopiarGrupo?.(destinos);
    setPanel(null);
    setDestinos([]);
  }

  function abrirPanel(tipo: Exclude<PanelCopia, null>) {
    setPanel(panel === tipo ? null : tipo);
    setDestinos([]);
  }

  const opcionesPanel: { id: string; etiqueta: string }[] =
    panel === 'fila'
      ? m.filas.map((x, i) => ({ id: String(i), etiqueta: x.etiqueta })).filter((x) => x.id !== String(foco.f))
      : panel === 'columna'
        ? m.columnas.map((x, i) => ({ id: String(i), etiqueta: x.etiqueta })).filter((x) => x.id !== String(foco.c))
        : (p.destinosGrupo ?? []);
  const origenPanel = panel === 'fila' ? m.filas[foco.f]?.etiqueta : panel === 'columna' ? `${p.tituloColumnas} ${m.columnas[foco.c]?.etiqueta}` : 'este grupo';

  if (!hayFilas) return <p className="text-slate-500">No hay celdas para este grupo.</p>;

  const nSel = tamanoSeleccion(sel);

  return (
    <div className="space-y-2">
      {editable && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor={`rell-${m.tipo}`} className="mb-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                Rellenar con un valor
                <InfoTip text="Pone el mismo valor en todas las celdas seleccionadas. Acepta coma o punto: 3,21 o 3.21." />
              </label>
              <div className="flex gap-1">
                <Input id={`rell-${m.tipo}`} inputMode="decimal" className="h-8 w-24 text-xs" value={valorRellenar} onChange={(e) => setValorRellenar(e.target.value)} placeholder="3,21" />
                <Button type="button" size="sm" variant="outline" disabled={valorRellenar.trim() === ''} onClick={() => aplicar(rellenar(m, sel, valorRellenar), `Rellenadas ${nSel} celda(s).`)}>
                  <PenLine className="h-3.5 w-3.5" />
                  Rellenar
                </Button>
              </div>
            </div>
            <div>
              <label htmlFor={`pct-${m.tipo}`} className="mb-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                Subir o bajar un % la selección
                <InfoTip text="Cambia solo las celdas seleccionadas, no toda la tabla. Se redondea a 6 decimales. Ejemplo: 5 sube cada valor un 5 %." />
              </label>
              <div className="flex gap-1">
                <Input id={`pct-${m.tipo}`} inputMode="decimal" className="h-8 w-16 text-xs" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="5" />
                <Button type="button" size="sm" variant="outline" disabled={!(leerNumero(pct) && leerNumero(pct)! > 0)} onClick={() => aplicar(ajustarPorcentaje(m, sel, leerNumero(pct)!, 'subir'), `Subió ${pct} % en ${nSel} celda(s).`)}>
                  <Plus className="h-3.5 w-3.5" />
                  Subir
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={!(leerNumero(pct) && leerNumero(pct)! > 0 && leerNumero(pct)! < 100)} onClick={() => aplicar(ajustarPorcentaje(m, sel, leerNumero(pct)!, 'bajar'), `Bajó ${pct} % en ${nSel} celda(s).`)}>
                  <Minus className="h-3.5 w-3.5" />
                  Bajar
                </Button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" title="Ctrl + D" onClick={() => aplicar(copiarAbajo(m, sel), 'Copiado hacia abajo.')}>
              <ArrowDownToLine className="h-3.5 w-3.5" />
              Copiar hacia abajo
            </Button>
            {m.columnas.length > 1 && (
              <Button type="button" size="sm" variant="outline" title="Ctrl + R" onClick={() => aplicar(copiarDerecha(m, sel), 'Copiado hacia la derecha.')}>
                <ArrowRightToLine className="h-3.5 w-3.5" />
                Copiar hacia la derecha
              </Button>
            )}
            {m.filas.length > 1 && (
              <Button type="button" size="sm" variant={panel === 'fila' ? 'default' : 'outline'} onClick={() => abrirPanel('fila')}>
                <CopyPlus className="h-3.5 w-3.5" />
                Copiar fila a…
              </Button>
            )}
            {m.columnas.length > 1 && (
              <Button type="button" size="sm" variant={panel === 'columna' ? 'default' : 'outline'} onClick={() => abrirPanel('columna')}>
                <CopyPlus className="h-3.5 w-3.5" />
                Copiar columna a…
              </Button>
            )}
            {(p.destinosGrupo?.length ?? 0) > 0 && (
              <Button type="button" size="sm" variant={panel === 'grupo' ? 'default' : 'outline'} onClick={() => abrirPanel('grupo')}>
                <CopyPlus className="h-3.5 w-3.5" />
                Copiar todo el grupo a otro grupo…
              </Button>
            )}
            <span className="mx-1 hidden w-px bg-slate-200 sm:block" />
            <Button type="button" size="sm" variant="ghost" disabled={!p.puedeDeshacer} onClick={p.onDeshacer} title="Ctrl + Z">
              <Undo2 className="h-3.5 w-3.5" />
              Deshacer
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!p.puedeRehacer} onClick={p.onRehacer} title="Ctrl + Y">
              <Redo2 className="h-3.5 w-3.5" />
              Rehacer
            </Button>
          </div>
          {panel && (
            <div className="rounded-lg border border-indigo-200 bg-white p-2">
              <p className="font-semibold text-slate-800">
                {panel === 'grupo' ? 'Copiar todo este grupo a' : `Copiar «${origenPanel}» a`}
                <span className="font-normal text-slate-500"> (elige uno o varios)</span>
              </p>
              {opcionesPanel.length === 0 ? (
                <p className="mt-1 text-slate-500">No hay otros destinos con los mismos rangos y años.</p>
              ) : (
                <>
                  <ul className="mt-1 grid max-h-40 gap-x-4 gap-y-0.5 overflow-auto sm:grid-cols-2">
                    {opcionesPanel.map((o) => (
                      <li key={o.id}>
                        <label className="inline-flex items-center gap-2">
                          <input type="checkbox" checked={destinos.includes(o.id)} onChange={(e) => setDestinos(e.target.checked ? [...destinos, o.id] : destinos.filter((x) => x !== o.id))} />
                          {o.etiqueta}
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button type="button" size="sm" disabled={!destinos.length} onClick={aplicarCopiaA}>
                      Copiar
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setDestinos(destinos.length === opcionesPanel.length ? [] : opcionesPanel.map((o) => o.id))}>
                      {destinos.length === opcionesPanel.length ? 'Quitar todas' : 'Marcar todas'}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPanel(null)}>
                      Cerrar
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        {editable
          ? 'Clic y arrastre (o Shift + clic) para elegir un bloque. Flechas para moverte, Enter o F2 para editar, Esc para cancelar. Ctrl + C y Ctrl + V funcionan con Excel.'
          : 'Solo lectura: no tienes permiso para proponer cambios.'}
        {` ${nSel} celda(s) seleccionadas.`}
      </p>

      <div
        ref={raiz}
        tabIndex={0}
        role="grid"
        aria-label={p.ayudaCelda}
        aria-rowcount={m.filas.length}
        aria-colcount={m.columnas.length}
        onKeyDown={alTeclear}
        onCopy={alCopiar}
        onPaste={alPegar}
        className="max-h-[28rem] overflow-auto rounded-xl border border-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <table className="border-separate border-spacing-0 text-left select-none">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-30 min-w-[11rem] border-b border-r border-slate-200 bg-slate-100 px-2 py-1.5 text-[11px] uppercase text-slate-500">
                {p.tituloFilas} \ {p.tituloColumnas}
              </th>
              {m.columnas.map((c, j) => (
                <th key={c.id} scope="col" className={cn('sticky top-0 z-20 min-w-[4.5rem] border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-right text-[11px] uppercase text-slate-500', foco.c === j && 'bg-indigo-100 text-indigo-800')}>
                  {c.etiqueta}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.filas.map((fila, i) => (
              <tr key={fila.id}>
                <th scope="row" className={cn('sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-1 text-left text-[11px] font-semibold text-slate-700', foco.f === i && 'bg-indigo-100 text-indigo-800')}>
                  {fila.etiqueta}
                </th>
                {m.columnas.map((_, j) => {
                  const hay = existe(i, j);
                  const cambiada = celdaCambiada(m, i, j);
                  const err = errores.get(`${i}:${j}`);
                  const enSel = estaSeleccionada(sel, i, j);
                  const esFoco = foco.f === i && foco.c === j;
                  const antes = m.original[i][j];
                  return (
                    <td
                      key={j}
                      role="gridcell"
                      aria-selected={enSel}
                      aria-invalid={Boolean(err)}
                      title={err ? err : cambiada ? `Antes ${aTexto(antes)} → ahora ${m.actual[i][j]}` : hay ? undefined : 'Esta celda no existe en Sis2000'}
                      onMouseDown={(e) => celdaMouseDown(e, i, j)}
                      onMouseEnter={() => arrastrando && setFoco({ f: i, c: j })}
                      onDoubleClick={() => empezarEdicion(i, j)}
                      className={cn(
                        'relative h-8 cursor-cell border-b border-slate-100 px-2 text-right tabular-nums',
                        !hay && 'bg-slate-50 text-slate-300',
                        hay && cambiada && 'bg-amber-50 font-semibold text-amber-900',
                        enSel && 'bg-indigo-100',
                        err && 'bg-red-50 text-red-800 ring-1 ring-inset ring-red-400',
                        esFoco && 'outline outline-2 -outline-offset-2 outline-indigo-500',
                      )}
                    >
                      {editando && editando.f === i && editando.c === j ? (
                        <input
                          autoFocus
                          aria-label={`Valor de ${fila.etiqueta}, ${m.columnas[j].etiqueta}`}
                          inputMode="decimal"
                          className="h-6 w-full min-w-[4rem] rounded border border-indigo-400 bg-white px-1 text-right text-xs"
                          value={editando.texto}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => setEditando({ ...editando, texto: e.target.value })}
                          onBlur={() => terminarEdicion(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Tab') {
                              e.preventDefault();
                              terminarEdicion(true);
                              const n = e.key === 'Enter' ? moverFoco({ f: i, c: j }, 'ArrowDown', m.filas.length, m.columnas.length) : moverFoco({ f: i, c: j }, 'ArrowRight', m.filas.length, m.columnas.length);
                              setFoco(n);
                              setAncla(n);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditando(null);
                              raiz.current?.focus();
                            }
                          }}
                        />
                      ) : hay ? (
                        <span className="inline-flex items-center justify-end gap-1">
                          {err && <AlertTriangle className="h-3 w-3 shrink-0 text-red-600" aria-label="Error" />}
                          {cambiada && !err && <span aria-hidden className="text-[9px] text-amber-600">●</span>}
                          {m.actual[i][j] === '' ? '—' : m.actual[i][j]}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p role="status" className="min-h-4 text-[11px] text-slate-600">
        {aviso}
      </p>
      {lista.length > 0 && (
        <ul className="space-y-0.5 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
          {lista.slice(0, 8).map((x) => (
            <li key={x.k} className="flex items-start gap-1">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                {m.filas[x.f].etiqueta} · {m.columnas[x.c].etiqueta}: {x.e}
              </span>
            </li>
          ))}
          {lista.length > 8 && <li>… y {lista.length - 8} error(es) más.</li>}
        </ul>
      )}
    </div>
  );
}

export function TituloSeccion({ children, ayuda }: { children: ReactNode; ayuda: string }) {
  return (
    <p className="inline-flex items-center gap-1 font-semibold text-slate-800">
      {children}
      <InfoTip text={ayuda} />
    </p>
  );
}
