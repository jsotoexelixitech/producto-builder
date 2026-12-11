import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eraser, History, Undo2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { listaDe, esNoImplementado, texto } from '@/lib/configurador-fase2';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import {
  aTexto,
  cambios,
  conActual,
  copiarGrupo,
  cuerpoEdicion,
  deshacer,
  erroresMatriz,
  errorMotivo,
  etiquetaGrupo,
  gruposCompatibles,
  gruposDe,
  matrizFactores,
  matrizTasas,
  nuevoHistorial,
  registrar,
  rehacer,
  type Historial,
  type Matriz,
  type Obj,
} from '@/lib/matrizCasco';
import { etiquetaCoberturaCasco } from '@/lib/tarifa-general-casco';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InfoTip } from '@/components/ui/info-tip';
import { ConfirmarDialog } from '@/components/sis2000/AsistentePasos';
import { MatrizCascoGrid, TituloSeccion } from './MatrizCascoGrid';

interface Estado {
  tasas: Record<string, string[][]>;
  factores: string[][] | null;
}

const NO_HABILITADA = 'La edición por celda aún no está habilitada en el servidor.';
const fecha = (v: unknown) => {
  const d = new Date(texto(v));
  return Number.isNaN(d.getTime()) ? texto(v) || '—' : d.toLocaleString('es-VE');
};

interface Edicion {
  id: string;
  fecha: string;
  cusuario: string;
  motivo: string;
  celdas: number | null;
  revertidaPor: string;
  revierte: string;
  detalle: Obj[];
}
const aEdicion = (o: unknown): Edicion | null => {
  if (!o || typeof o !== 'object') return null;
  const r = o as Obj;
  if (r.id == null) return null;
  return {
    id: texto(r.id),
    fecha: fecha(r.fecha),
    cusuario: texto(r.cusuario),
    motivo: texto(r.motivo),
    celdas: r.celdas_cambiadas == null ? null : Number(r.celdas_cambiadas),
    revertidaPor: texto(r.revertida_por_id),
    revierte: texto(r.revierte_id),
    detalle: Array.isArray(r.detalle) ? (r.detalle as Obj[]) : [],
  };
};
const cuerpoDe = (e: unknown) => (e instanceof ApiError ? e.cuerpo : undefined) as Obj | undefined;
const resumirCelda = (c: unknown) =>
  c && typeof c === 'object' ? Object.entries(c as Obj).map(([k, v]) => `${k} ${texto(v)}`).join(' · ') : texto(c);

export function EditarTasasCasco({ cramo, editable, tasas, rangos, factores, onAplicado }: { cramo: number; editable: boolean; tasas: Obj[]; rangos: Obj[]; factores: Obj[]; onAplicado: () => void }) {
  const grupos = useMemo(() => gruposDe(tasas), [tasas]);
  const bases = useMemo(() => Object.fromEntries(grupos.map((g) => [g.id, matrizTasas(tasas, rangos, g.id)])) as Record<string, Matriz>, [grupos, tasas, rangos]);
  const baseFactores = useMemo(() => matrizFactores(factores, etiquetaCoberturaCasco), [factores]);
  const [grupoId, setGrupoId] = useState('');
  const [hist, setHist] = useState<Historial<Estado>>(() => nuevoHistorial({ tasas: {}, factores: null }));
  const [resumen, setResumen] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [cusuario, setCusuario] = useState('');
  const [intento, setIntento] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<ErrorEntendible | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'info' | 'warning' | 'success'; texto: string } | null>(null);
  const [ediciones, setEdiciones] = useState<Edicion[] | null>(null);
  const [deshaciendo, setDeshaciendo] = useState<{ ed: Edicion; motivo: string; cusuario: string; intento: boolean; conflictos: unknown[] } | null>(null);

  const idActivo = grupos.some((g) => g.id === grupoId) ? grupoId : (grupos.find((g) => g.cplan.toUpperCase() === 'N')?.id ?? grupos[0]?.id ?? '');
  const est = hist.presente;
  const actualDe = useCallback((id: string): Matriz => conActual(bases[id], est.tasas[id] ?? bases[id].actual), [bases, est]);
  const matriz = idActivo ? actualDe(idActivo) : null;
  const matrizFact = conActual(baseFactores, est.factores ?? baseFactores.actual);

  const todas = useMemo(() => Object.keys(est.tasas).map((id) => actualDe(id)), [est, actualDe]);
  const nTasas = todas.reduce((n, m) => n + cambios(m).length, 0);
  const nFact = cambios(matrizFact).length;
  const total = nTasas + nFact;
  const nErrores = todas.reduce((n, m) => n + erroresMatriz(m).size, 0) + erroresMatriz(matrizFact).size;

  const destinosGrupo = matriz
    ? grupos.filter((g) => g.id !== idActivo && gruposCompatibles(matriz, bases[g.id])).map((g) => ({ id: g.id, etiqueta: etiquetaGrupo(g, etiquetaCoberturaCasco) }))
    : [];

  const cargarEdiciones = useCallback(() => {
    api
      .listarEdicionesSis2000Casco(cramo)
      .then((r) => setEdiciones(listaDe(r).map(aEdicion).filter((x): x is Edicion => Boolean(x))))
      .catch(() => setEdiciones([]));
  }, [cramo]);
  useEffect(cargarEdiciones, [cargarEdiciones]);

  const poner = (nuevo: Estado) => setHist((h) => registrar(h, nuevo));
  const cambiarTasas = (id: string, actual: string[][]) => poner({ ...est, tasas: { ...est.tasas, [id]: actual } });

  function copiarAGrupos(ids: string[]) {
    if (!matriz) return;
    const nuevo = { ...est.tasas };
    for (const id of ids) {
      const r = copiarGrupo(matriz, actualDe(id));
      if (r) nuevo[id] = r;
    }
    poner({ ...est, tasas: nuevo });
  }

  const cuerpo = () => cuerpoEdicion(cusuario, motivo, todas, matrizFact);
  const erroresResumen = errorMotivo(motivo, cusuario);

  async function aplicar() {
    setIntento(true);
    if (Object.keys(erroresResumen).length || trabajando) return;
    setTrabajando(true);
    setError(null);
    try {
      const resp = (await api.aplicarEdicionSis2000Casco(cramo, cuerpo() as unknown as Record<string, unknown>)) as Obj;
      // nest-api responde { edicion: { id, celdas_cambiadas, … }, avisos }.
      const r = ((resp?.edicion as Obj | undefined) ?? resp) as Obj;
      setResumen(false);
      setMotivo('');
      setIntento(false);
      setAviso({ tipo: 'success', texto: `Cambios aplicados${r.id != null ? ` (edición Nº ${texto(r.id)})` : ''}: ${texto(r.celdas_cambiadas ?? total)} celda(s). Ya rigen para todos los planes que calculan casco por características.` });
      setHist(nuevoHistorial({ tasas: {}, factores: null }));
      cargarEdiciones();
      onAplicado();
    } catch (e) {
      setResumen(false);
      const c = cuerpoDe(e);
      if (esNoImplementado(e)) setAviso({ tipo: 'info', texto: NO_HABILITADA });
      else if (c && c.codigo === 'VERSION_SYSIP_EN_CURSO') {
        const n = texto(c.numero ?? c.version_numero ?? c.version);
        const delServidor = typeof c.message === 'string' && c.message.includes('SysIP') ? c.message : '';
        setAviso({ tipo: 'warning', texto: delServidor || `Hay un cambio de tasas en curso en SysIP${n ? ` (versión Nº ${n})` : ''}. Espera a que se aplique o se cancele.` });
      } else setError(entenderError(e, { titulo: 'No se pudieron aplicar los cambios' }));
    } finally {
      setTrabajando(false);
    }
  }

  async function ejecutarDeshacer(forzar: boolean) {
    if (!deshaciendo) return;
    const d = { ...deshaciendo, intento: true };
    setDeshaciendo(d);
    if (Object.keys(errorMotivo(d.motivo, d.cusuario)).length || trabajando) return;
    setTrabajando(true);
    try {
      await api.deshacerEdicionSis2000Casco(cramo, d.ed.id, { cusuario: Number(d.cusuario), motivo: d.motivo.trim(), ...(forzar ? { forzar: true } : {}) });
      setDeshaciendo(null);
      setAviso({ tipo: 'success', texto: `Edición Nº ${d.ed.id} deshecha.` });
      cargarEdiciones();
      onAplicado();
    } catch (e) {
      const c = cuerpoDe(e);
      if (esNoImplementado(e)) {
        setDeshaciendo(null);
        setAviso({ tipo: 'info', texto: NO_HABILITADA });
      } else if (e instanceof ApiError && e.status === 409 && c && Array.isArray(c.conflictos)) setDeshaciendo({ ...d, conflictos: c.conflictos });
      else if (c && c.codigo === 'VERSION_SYSIP_EN_CURSO') {
        setDeshaciendo(null);
        setAviso({ tipo: 'warning', texto: typeof c.message === 'string' && c.message.includes('SysIP') ? c.message : 'Hay un cambio de tasas en curso en SysIP. Espera a que se aplique o se cancele.' });
      } else {
        setDeshaciendo(null);
        setError(entenderError(e, { titulo: 'No se pudo deshacer la edición' }));
      }
    } finally {
      setTrabajando(false);
    }
  }

  if (!grupos.length) return <p className="text-slate-500">No hay tasas por antigüedad para el ramo {cramo}.</p>;

  const lista = [
    ...todas.flatMap((m) => cambios(m).map((c) => ({ donde: `${m.filas[c.fila].etiqueta} · año ${m.columnas[c.columna].etiqueta}`, grupo: m.llaves[c.fila][c.columna], ...c, tipo: 'Tasa' }))),
    ...cambios(matrizFact).map((c) => ({ donde: matrizFact.filas[c.fila].etiqueta, grupo: null, ...c, tipo: 'Factor' })),
  ];

  return (
    <div className="space-y-4">
      <div role="note" className="alert-banner border-amber-300 bg-amber-50 text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="font-semibold">Rige de inmediato para todos los planes que calculan casco por características.</p>
      </div>
      {aviso && <Alert variant={aviso.tipo}>{aviso.texto}</Alert>}
      <AlertaError error={error} />

      <section className="space-y-2">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[260px]">
            <Label htmlFor="casco-grupo" className="inline-flex items-center gap-1">
              Grupo de tasas
              <InfoTip text={'Cada grupo es un plan, cobertura, tipo de vehículo y uso. «Todas» = vale para las tres coberturas. Aquí solo cambian los valores de la tasa: los rangos de suma no se editan.\nEn Sis2000: marangoano.ntasa (cplan, ccober, ctipo, cuso, crango, fano)'} />
            </Label>
            <select id="casco-grupo" className="h-10 w-full rounded-md border border-border bg-background px-2 text-sm" value={idActivo} onChange={(e) => setGrupoId(e.target.value)}>
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {etiquetaGrupo(g, etiquetaCoberturaCasco)}
                  {est.tasas[g.id] && cambios(actualDe(g.id)).length ? ' (con cambios)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <TituloSeccion ayuda={'Tasa en % por rango de suma asegurada (filas) y antigüedad del vehículo (columnas). -1 = vehículo del año siguiente; 0 = del año en curso.\nEn Sis2000: marangoano.ntasa'}>Tasas por rango y antigüedad</TituloSeccion>
        {matriz && (
          <MatrizCascoGrid
            key={`t-${idActivo}`}
            matriz={matriz}
            editable={editable}
            tituloFilas="Rango de suma"
            tituloColumnas="Año"
            ayudaCelda="Tasas de casco por rango de suma y año"
            onCambiar={(a) => cambiarTasas(idActivo, a)}
            puedeDeshacer={hist.pasado.length > 0}
            puedeRehacer={hist.futuro.length > 0}
            onDeshacer={() => setHist(deshacer)}
            onRehacer={() => setHist(rehacer)}
            destinosGrupo={destinosGrupo}
            onCopiarGrupo={copiarAGrupos}
          />
        )}
      </section>

      <section className="space-y-2">
        <TituloSeccion ayuda={'Multiplicador del casco por plan, cobertura, tipo de vehículo y uso. Debe ser mayor que 0.\nEn Sis2000: macobtipo.nfactor'}>Factores por tipo y uso</TituloSeccion>
        {baseFactores.filas.length ? (
          <MatrizCascoGrid
            key="factores"
            matriz={matrizFact}
            editable={editable}
            tituloFilas="Grupo"
            tituloColumnas="Factor"
            ayudaCelda="Factores de casco por tipo y uso"
            onCambiar={(a) => poner({ ...est, factores: a })}
            puedeDeshacer={hist.pasado.length > 0}
            puedeRehacer={hist.futuro.length > 0}
            onDeshacer={() => setHist(deshacer)}
            onRehacer={() => setHist(rehacer)}
          />
        ) : (
          <p className="text-slate-500">No hay factores para este ramo.</p>
        )}
      </section>

      {editable && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm">
          <span className={total ? 'inline-flex items-center gap-1 font-semibold text-amber-800' : 'text-slate-500'}>
            {total ? <span aria-hidden>●</span> : null}
            {total} celda(s) cambiadas
            {nErrores > 0 && <span className="ml-2 inline-flex items-center gap-1 text-red-700"><AlertTriangle className="h-3.5 w-3.5" />{nErrores} con error</span>}
          </span>
          <Button type="button" size="sm" variant="ghost" disabled={!total && !hist.pasado.length} onClick={() => setHist(nuevoHistorial({ tasas: {}, factores: null }))}>
            <Eraser className="h-3.5 w-3.5" />
            Descartar cambios
          </Button>
          <Button type="button" className="ml-auto" disabled={!total || nErrores > 0} onClick={() => { setIntento(false); setResumen(true); }}>
            <CheckCircle2 className="h-4 w-4" />
            Aplicar cambios
          </Button>
        </div>
      )}

      <details className="rounded-xl border border-slate-200 p-3" open={Boolean(ediciones?.length)}>
        <summary className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-700">
          <History className="h-3.5 w-3.5" />
          Cambios hechos en el configurador ({ediciones?.length ?? 0})
        </summary>
        {!ediciones?.length ? (
          <p className="mt-2 text-slate-500">Todavía no hay cambios hechos celda por celda.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {ediciones.map((ed) => (
              <li key={ed.id} className="rounded-lg border border-slate-200 p-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      Nº {ed.id} · {ed.fecha} · usuario {ed.cusuario || '—'} · {ed.celdas ?? '—'} celda(s)
                      {ed.revierte && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px]">Deshace la Nº {ed.revierte}</span>}
                      {ed.revertidaPor && <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[11px]">Deshecha por #{ed.revertidaPor}</span>}
                    </p>
                    {ed.motivo && <p className="text-slate-500">Motivo: {ed.motivo}</p>}
                  </div>
                  {editable && !ed.revertidaPor && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setDeshaciendo({ ed, motivo: '', cusuario: '', intento: false, conflictos: [] })}>
                      <Undo2 className="h-3.5 w-3.5" />
                      Deshacer
                    </Button>
                  )}
                </div>
                {ed.detalle.length > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-slate-600">Ver celdas</summary>
                    <ul className="mt-1 max-h-40 overflow-auto text-[11px]">
                      {ed.detalle.map((d, i) => (
                        <li key={i}>
                          {resumirCelda({ ...d, antes: undefined, despues: undefined })} · {aTexto(Number(d.antes))} → {aTexto(Number(d.despues))}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </details>

      {resumen && (
        <ConfirmarDialog titulo="Aplicar cambios de tasas" confirmar={trabajando ? 'Aplicando…' : 'Aplicar ahora'} cancelar="Volver a revisar" ocupado={trabajando} onConfirmar={() => void aplicar()} onCancelar={() => setResumen(false)}>
          <p className="font-semibold text-amber-800">Rige de inmediato para todos los planes que calculan casco por características.</p>
          <p>{lista.length} celda(s) cambian ({nTasas} tasa(s), {nFact} factor(es)).</p>
          <ul className="max-h-48 overflow-auto rounded-lg border border-slate-200 p-2 text-xs">
            {lista.slice(0, 60).map((c, i) => (
              <li key={i}>
                {c.tipo}: {c.donde} — {aTexto(c.antes)} → <strong>{aTexto(c.despues)}</strong>
              </li>
            ))}
            {lista.length > 60 && <li>… y {lista.length - 60} más.</li>}
          </ul>
          <div>
            <Label htmlFor="casco-ed-usuario">Tu usuario de Sis2000</Label>
            <Input id="casco-ed-usuario" inputMode="numeric" value={cusuario} onChange={(e) => setCusuario(e.target.value)} />
            {intento && erroresResumen.cusuario && <p className="mt-0.5 text-[11px] text-red-700">{erroresResumen.cusuario}</p>}
          </div>
          <div>
            <Label htmlFor="casco-ed-motivo">Motivo</Label>
            <Input id="casco-ed-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            {intento && erroresResumen.motivo && <p className="mt-0.5 text-[11px] text-red-700">{erroresResumen.motivo}</p>}
          </div>
        </ConfirmarDialog>
      )}

      {deshaciendo && (
        <ConfirmarDialog
          titulo={`Deshacer la edición Nº ${deshaciendo.ed.id}`}
          confirmar={trabajando ? 'Deshaciendo…' : deshaciendo.conflictos.length ? 'Deshacer igual' : 'Deshacer'}
          ocupado={trabajando}
          onConfirmar={() => void ejecutarDeshacer(deshaciendo.conflictos.length > 0)}
          onCancelar={() => setDeshaciendo(null)}
        >
          <p>Las celdas vuelven al valor que tenían antes. Rige de inmediato.</p>
          {deshaciendo.conflictos.length > 0 && (
            <Alert variant="warning">
              <p className="font-semibold">Estas celdas ya cambiaron después de esta edición:</p>
              <ul className="mt-1 max-h-32 list-disc overflow-auto pl-4 text-xs">
                {deshaciendo.conflictos.map((c, i) => (
                  <li key={i}>{resumirCelda(c)}</li>
                ))}
              </ul>
              <p className="mt-1">Si deshaces igual, se pierde el valor actual de esas celdas.</p>
            </Alert>
          )}
          <div>
            <Label htmlFor="casco-des-usuario">Tu usuario de Sis2000</Label>
            <Input id="casco-des-usuario" inputMode="numeric" value={deshaciendo.cusuario} onChange={(e) => setDeshaciendo({ ...deshaciendo, cusuario: e.target.value })} />
            {deshaciendo.intento && errorMotivo(deshaciendo.motivo, deshaciendo.cusuario).cusuario && <p className="mt-0.5 text-[11px] text-red-700">{errorMotivo(deshaciendo.motivo, deshaciendo.cusuario).cusuario}</p>}
          </div>
          <div>
            <Label htmlFor="casco-des-motivo">Motivo</Label>
            <Input id="casco-des-motivo" value={deshaciendo.motivo} onChange={(e) => setDeshaciendo({ ...deshaciendo, motivo: e.target.value })} />
            {deshaciendo.intento && errorMotivo(deshaciendo.motivo, deshaciendo.cusuario).motivo && <p className="mt-0.5 text-[11px] text-red-700">{errorMotivo(deshaciendo.motivo, deshaciendo.cusuario).motivo}</p>}
          </div>
        </ConfirmarDialog>
      )}
    </div>
  );
}
