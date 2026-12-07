import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Car, CheckCircle2, Info, Save, TriangleAlert } from 'lucide-react';
import { api } from '@/lib/api';
import {
  CTIPO_LISTA,
  CTIPO_TODOS,
  avisosExtra,
  cambiosSeleccion,
  errorSeleccion,
  estadoTiposVehiculo,
  modoDelPlan,
  nombreTipo,
  normalizarTiposVehiculo,
  opcionesDeTipos,
  type ModoPlan,
  type TiposVehiculoPlan,
} from '@/lib/configurador-tipos-vehiculo';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { SectionPanel } from '@/components/ui/section-panel';
import { cn } from '@/lib/utils';
import { CampoMotivo, DialogoConfirmarEscritura, EstadoEscritura, useEscritura } from './EscrituraConfirmada';

// A qué vehículos se ofrece un plan de auto en la cotización de Nexus. En Sis2000: lista de tipos en macatvalores
// (PLANTIPOVEH) y tipo del plan en maplanes.ctipo; la búsqueda de planes solo usa la lista cuando el plan es «varios
// tipos» (99). No hay pantalla equivalente en el SIS.

const SIN_DOMINIO = 'Sis2000 no tiene creado el dominio PLANTIPOVEH: avísale a Técnica.';

const MODOS: Array<{ id: ModoPlan; titulo: string; detalle: string }> = [
  { id: 'lista', titulo: 'A los tipos que elijo', detalle: 'Recomendado. El plan queda como «varios tipos» y solo aparece para los vehículos marcados.' },
  { id: 'todos', titulo: 'A todos, salvo motocicleta', detalle: 'El plan aparece para cualquier vehículo que no sea moto.' },
  { id: 'uno', titulo: 'A un solo tipo', detalle: 'El plan aparece solo para el tipo que elijas.' },
];

const ESTILO_ESTADO = {
  ok: { variante: 'success', Icono: CheckCircle2 },
  aviso: { variante: 'warning', Icono: TriangleAlert },
  error: { variante: 'error', Icono: AlertCircle },
  info: { variante: 'info', Icono: Info },
} as const;

export function TiposVehiculoPanel({ planId, soloLectura, onCambio }: { planId: string; soloLectura: boolean; onCambio: () => void }) {
  const [dato, setDato] = useState<TiposVehiculoPlan | null>(null);
  const [error, setError] = useState<ErrorEntendible | null>(null);
  const [modo, setModo] = useState<ModoPlan>('lista');
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [tipoUno, setTipoUno] = useState('');
  const [motivo, setMotivo] = useState('');
  const [intento, setIntento] = useState(false);
  const esc = useEscritura();

  const cargar = useCallback(() => {
    setError(null);
    api
      .leerSis2000AutoParametro(planId, 'tipos-vehiculo')
      .then((r) => setDato(normalizarTiposVehiculo(r)))
      .catch((e) => setError(entenderError(e, { titulo: 'No se pudieron leer los tipos de vehículo del plan' })));
  }, [planId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!dato) return;
    const m = modoDelPlan(dato.ctipoPlan);
    setModo(m);
    setSeleccion(dato.tipos);
    setTipoUno(m === 'uno' && dato.ctipoPlan != null ? String(dato.ctipoPlan) : '');
    setIntento(false);
  }, [dato]);

  const opciones = useMemo(() => (dato ? opcionesDeTipos(dato) : []), [dato]);
  const delCatalogo = opciones.filter((o) => !o.fueraDeCatalogo);
  const cambios = dato ? cambiosSeleccion(dato.tipos, seleccion) : { agregados: [], quitados: [] };
  const errorLista = intento && modo === 'lista' && dato ? errorSeleccion(seleccion, dato) : null;
  const errorUno = intento && modo === 'uno' && !tipoUno ? 'Elige el tipo de vehículo.' : null;

  const hayCambio = !!dato && (
    modo === 'lista'
      ? dato.ctipoPlan !== CTIPO_LISTA || !dato.existe || dato.activo === false || cambios.agregados.length > 0 || cambios.quitados.length > 0
      : modo === 'todos'
        ? dato.ctipoPlan !== CTIPO_TODOS
        : Number(tipoUno) !== dato.ctipoPlan
  );
  const bloqueado = soloLectura || esc.trabajando || !dato || !dato.planDeCosas || !dato.dominioCreado;

  const alTerminar = () => {
    setMotivo('');
    cargar();
    onCambio();
  };

  function guardar() {
    if (!dato) return;
    setIntento(true);
    const motivoCambio = motivo || undefined;
    if (modo === 'lista') {
      if (errorSeleccion(seleccion, dato)) return;
      void esc.ejecutar(
        () => api.guardarSis2000AutoParametro(planId, 'tipos-vehiculo', { tipos: seleccion, usarLista: true, motivoCambio }),
        { ok: 'Tipos guardados: el plan se ofrece en Nexus solo a esos vehículos.', titulo: 'No se pudieron guardar los tipos de vehículo', duplicado: SIN_DOMINIO, alTerminar },
      );
      return;
    }
    if (modo === 'uno' && !tipoUno) return;
    const ctipo = modo === 'todos' ? CTIPO_TODOS : Number(tipoUno);
    void esc.ejecutar(
      () => api.guardarSis2000AutoParametro(planId, 'tipo-plan', { ctipo, motivoCambio }),
      { ok: 'Listo: cambió a quién se ofrece el plan.', titulo: 'No se pudo cambiar el tipo del plan', alTerminar },
    );
  }

  function desactivar() {
    const aviso =
      dato?.ctipoPlan === CTIPO_LISTA
        ? ' Ojo: mientras el plan sea «varios tipos», la búsqueda de Nexus sigue usando la lista. Para dejar de ofrecerlo, cambia a quién se ofrece o desactiva el plan en «Datos del plan».'
        : '';
    if (!window.confirm(`¿Desactivar la lista de tipos? Queda guardada (inactiva) y en el historial.${aviso}`)) return;
    void esc.ejecutar(() => api.desactivarSis2000AutoParametro(planId, 'tipos-vehiculo', motivo || undefined), {
      ok: 'Lista de tipos desactivada.',
      titulo: 'No se pudo desactivar la lista de tipos',
      duplicado: SIN_DOMINIO,
      alTerminar,
    });
  }

  const alternar = (ctipo: number) =>
    setSeleccion((s) => (s.includes(ctipo) ? s.filter((t) => t !== ctipo) : [...s, ctipo].sort((a, b) => a - b)));

  const estado = dato ? estadoTiposVehiculo(dato) : null;
  const { variante, Icono } = ESTILO_ESTADO[estado?.nivel ?? 'info'];
  const textoGuardar = modo === 'lista' ? 'Guardar tipos de vehículo' : 'Guardar a quién se ofrece';

  return (
    <SectionPanel
      title="Tipos de vehículo del plan"
      description="A qué vehículos se ofrece este plan cuando se cotiza en Nexus. Si un tipo no está, el plan no aparece para ese vehículo."
      icon={Car}
    >
      <div className="space-y-4 text-sm">
        <AlertaError error={error} onReintentar={cargar} />
        {!dato && !error && <div className="h-24 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" aria-label="Cargando" />}

        {dato && !dato.planDeCosas && <Alert variant="info">Este plan es de personas: los tipos de vehículo no aplican.</Alert>}
        {dato && dato.planDeCosas && !dato.dominioCreado && <Alert variant="warning">{SIN_DOMINIO}</Alert>}

        {dato && dato.planDeCosas && estado && (
          <>
            <div role="status" className={cn('flex items-start gap-2 rounded-xl border px-3 py-2.5', {
              'border-emerald-200 bg-emerald-50 text-emerald-900': variante === 'success',
              'border-amber-200 bg-amber-50 text-amber-900': variante === 'warning',
              'border-red-200 bg-red-50 text-red-800': variante === 'error',
              'border-slate-200 bg-slate-50 text-slate-700': variante === 'info',
            })}>
              <Icono className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p><span className="font-semibold">Hoy: </span>{estado.texto}</p>
            </div>

            {avisosExtra(dato.avisos).length > 0 && (
              <Alert variant="warning">
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  {avisosExtra(dato.avisos).map((a) => <li key={a}>{a}</li>)}
                </ul>
              </Alert>
            )}

            <fieldset className="space-y-2" disabled={bloqueado}>
              <legend className="mb-1 flex items-center gap-1 text-sm font-semibold text-slate-800">
                1. ¿A quién se ofrece el plan?
                <InfoTip text="En Sis2000 es el tipo del plan (maplanes.ctipo): 99 = varios tipos según la lista, 0 = todos salvo motocicleta, otro número = solo ese tipo." />
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {MODOS.map((m) => (
                  <label
                    key={m.id}
                    className={cn(
                      'flex min-h-[44px] cursor-pointer flex-col gap-0.5 rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-[#2E6DBF]',
                      modo === m.id ? 'border-[#0F1A5A] bg-[#0F1A5A]/[0.04]' : 'border-slate-200 hover:border-slate-300',
                    )}
                  >
                    <span className="flex items-center gap-2 font-semibold text-slate-800">
                      <input type="radio" name="tv-modo" value={m.id} checked={modo === m.id} onChange={() => setModo(m.id)} className="h-4 w-4 accent-[#0F1A5A]" />
                      {m.titulo}
                    </span>
                    <span className="pl-6 text-xs text-slate-600">{m.detalle}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {modo === 'uno' && (
              <div className="space-y-1">
                <label htmlFor="tv-uno" className="text-sm font-semibold text-slate-800">2. Tipo de vehículo</label>
                <select
                  id="tv-uno"
                  value={tipoUno}
                  onChange={(e) => setTipoUno(e.target.value)}
                  disabled={bloqueado}
                  aria-invalid={!!errorUno}
                  className="block h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E6DBF]"
                >
                  <option value="">Elige un tipo…</option>
                  {delCatalogo.map((o) => <option key={o.ctipo} value={o.ctipo}>{nombreTipo(o.ctipo, dato.catalogo)}</option>)}
                </select>
                {errorUno && <p className="text-xs text-red-700">{errorUno}</p>}
              </div>
            )}

            {modo === 'lista' && (
              <fieldset className="space-y-2" disabled={bloqueado} aria-describedby="tv-contador">
                <legend className="mb-1 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                  <span className="flex items-center gap-1">
                    2. Elige los tipos
                    <InfoTip text="Son los tipos de vehículo del ramo (matipos). Se guardan como lista en macatvalores, dominio PLANTIPOVEH." />
                  </span>
                  <span className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSeleccion(delCatalogo.map((o) => o.ctipo))}>Elegir todos</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSeleccion([])}>Quitar todos</Button>
                  </span>
                </legend>
                {opciones.length ? (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {opciones.map((o) => (
                      <label
                        key={o.ctipo}
                        className={cn(
                          'flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 focus-within:ring-2 focus-within:ring-[#2E6DBF]',
                          seleccion.includes(o.ctipo) ? 'border-[#0F1A5A] bg-[#0F1A5A]/[0.04]' : 'border-slate-200 hover:border-slate-300',
                          o.fueraDeCatalogo && 'border-amber-300 bg-amber-50',
                        )}
                      >
                        <input type="checkbox" checked={seleccion.includes(o.ctipo)} onChange={() => alternar(o.ctipo)} className="h-4 w-4 accent-[#0F1A5A]" />
                        <span className="font-mono text-xs text-slate-500">{o.ctipo}</span>
                        <span className={cn('text-slate-800', o.fueraDeCatalogo && 'text-amber-900')}>{o.xtipo || `Tipo ${o.ctipo}`}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <Alert variant="warning">El ramo no tiene tipos de vehículo cargados (matipos). Pídele a Técnica que los cargue antes de armar la lista.</Alert>
                )}
                <p id="tv-contador" className="text-xs text-slate-600">
                  {seleccion.length} de {delCatalogo.length} tipos elegidos
                  {cambios.agregados.length > 0 && ` · se agregan: ${cambios.agregados.map((t) => nombreTipo(t, dato.catalogo)).join(', ')}`}
                  {cambios.quitados.length > 0 && ` · se quitan: ${cambios.quitados.map((t) => nombreTipo(t, dato.catalogo)).join(', ')}`}
                </p>
                {errorLista && <p className="text-xs text-red-700">{errorLista}</p>}
                {dato.ctipoPlan !== CTIPO_LISTA && (
                  <p className="text-xs text-slate-600">Al guardar, el plan pasa a «varios tipos» para que Nexus use esta lista.</p>
                )}
              </fieldset>
            )}

            {!soloLectura && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <CampoMotivo id="tv-motivo" valor={motivo} onChange={setMotivo} disabled={bloqueado} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" onClick={guardar} disabled={bloqueado || !hayCambio} className="min-h-[44px]">
                    <Save className="h-4 w-4" />
                    {esc.trabajando ? 'Guardando…' : textoGuardar}
                  </Button>
                  {modo === 'lista' && dato.existe && dato.activo && (
                    <Button type="button" variant="outline" onClick={desactivar} disabled={bloqueado} className="min-h-[44px]">
                      Desactivar lista
                    </Button>
                  )}
                  {!hayCambio && <span className="text-xs text-slate-500">Sin cambios por guardar.</span>}
                </div>
              </div>
            )}
          </>
        )}

        <EstadoEscritura esc={esc} />
        <DialogoConfirmarEscritura esc={esc} contexto="tipos de vehículo del plan" />
      </div>
    </SectionPanel>
  );
}
