import { useEffect, useMemo, useState } from 'react';
import { Link2, Save } from 'lucide-react';
import { api } from '@/lib/api';
import { TEXTO_409_AUTO } from '@/lib/configurador-auto';
import {
  cobDependeDeConfig,
  cobDependeValida,
  compactarCobDepende,
  cuerpoCobDepende,
  hijasDe,
  padresPosibles,
  validarCobDepende,
  type CobDependeForm,
} from '@/lib/configurador-cob-depende';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { CampoMotivo, DialogoConfirmarEscritura, EstadoEscritura, useEscritura } from './EscrituraConfirmada';
import { EstadoParametro, useParametroAuto } from './AutoConfigurable';

const selectClase = 'h-9 w-full min-w-[180px] rounded-md border border-border bg-background px-2 text-sm disabled:bg-slate-50';

/**
 * Coberturas padre e hija con % de suma (solo auto, ramo 18). El padre va al 100 % de la suma; la hija toma un % de la
 * suma del padre (puede haber hijas al 100 % y otras al 25 % del mismo padre: los % no se reparten). La hija sigue
 * cobrándose aparte, con su propia tarifa, arancel y deducible. Se guarda en Sis2000 (macatvalores y maplancob) y se
 * muestra en la sección «Coberturas» del plan.
 */
export function CoberturaPadreHijaAuto({
  planId,
  coberturas,
  soloLectura,
  onCambio,
}: {
  planId: string;
  coberturas: Array<{ ccobertura: string; nombre: string }>;
  soloLectura?: boolean;
  onCambio?: () => void;
}) {
  const { dato, error, cargar } = useParametroAuto(planId, 'cobertura-depende');
  const esc = useEscritura();
  const [form, setForm] = useState<CobDependeForm>({});
  const [intento, setIntento] = useState(false);
  const [motivo, setMotivo] = useState('');

  const original = useMemo(() => cobDependeDeConfig(dato?.activo === false ? null : dato?.config ?? null), [dato]);
  useEffect(() => {
    setForm(original);
    setIntento(false);
  }, [original]);

  const plan = useMemo(() => coberturas.map((c) => c.ccobertura), [coberturas]);
  const nombre = (c: string) => coberturas.find((x) => x.ccobertura === c)?.nombre ?? `Cobertura ${c}`;
  const validacion = validarCobDepende(form, plan);
  const fuera = Object.keys(form).filter((h) => !plan.includes(h) || (form[h].ccoberdepe && !plan.includes(form[h].ccoberdepe)));
  const cambio = JSON.stringify(compactarCobDepende(form)) !== JSON.stringify(original) || dato?.activo === false;
  const bloqueado = !!soloLectura || esc.trabajando || !dato || !dato.dominioCreado || dato.otroRamo != null;
  const hayHijas = Object.keys(compactarCobDepende(form)).length > 0;

  function elegirPadre(hija: string, padre: string) {
    const siguiente = { ...form };
    if (!padre) delete siguiente[hija];
    else siguiente[hija] = { ccoberdepe: padre, psuma: siguiente[hija]?.psuma || '100' };
    setForm(siguiente);
  }

  function guardar() {
    setIntento(true);
    if (!cobDependeValida(validarCobDepende(form, plan)) || fuera.length) return;
    void esc.ejecutar(
      () => api.guardarSis2000AutoParametro(planId, 'cobertura-depende', { ...cuerpoCobDepende(form), motivoCambio: motivo || undefined }),
      {
        ok: 'Relaciones padre e hija guardadas: la suma de cada hija se calculará sobre la de su padre.',
        titulo: 'No se pudieron guardar las coberturas padre e hija',
        duplicado: TEXTO_409_AUTO,
        alTerminar: () => {
          setMotivo('');
          cargar();
          onCambio?.();
        },
      },
    );
  }

  function quitarTodas() {
    if (!window.confirm('¿Quitar todas las relaciones padre e hija del plan? Cada cobertura vuelve a tener su propia suma. Queda en el historial.')) return;
    void esc.ejecutar(() => api.desactivarSis2000AutoParametro(planId, 'cobertura-depende', motivo || undefined), {
      ok: 'Relaciones padre e hija quitadas: cada cobertura tiene su propia suma.',
      titulo: 'No se pudieron quitar las relaciones padre e hija',
      duplicado: TEXTO_409_AUTO,
      alTerminar: () => {
        setMotivo('');
        cargar();
        onCambio?.();
      },
    });
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
          <Link2 className="h-3.5 w-3.5" />
          Coberturas padre e hija (suma asegurada)
          <InfoTip
            text={'La cobertura padre se asegura por el 100 % de la suma. A una cobertura hija le indicas de cuál depende y qué % de esa suma tiene.\nLos % no se reparten: puedes tener dos hijas al 100 % y otra al 25 % del mismo padre.\nLa hija se cobra aparte: tiene su propia tarifa, arancel y deducible, y sale como línea propia en la póliza y el recibo.\nEn Sis2000: macatvalores PLAN_COB_DEPENDE y maplancob.ccoberdepe'}
          />
        </p>
        <p className="text-[11px] text-slate-500">
          Cuando una cobertura depende de otra, su suma asegurada es el % indicado de la suma de la cobertura padre. Solo un nivel: una hija no puede ser padre.
        </p>
      </div>
      <AlertaError error={error} onReintentar={cargar} />
      <EstadoEscritura esc={esc} />
      {!dato ? (
        <p className="text-slate-500">Leyendo las relaciones del plan…</p>
      ) : (
        <>
          <EstadoParametro dato={dato} nombre="coberturas padre e hija" />
          {fuera.length > 0 && (
            <Alert variant="warning">
              Hay relaciones guardadas con coberturas que ya no están activas en el plan ({fuera.join(', ')}). Guarda de nuevo para dejarlas coherentes, quitando esas relaciones.
            </Alert>
          )}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[620px] text-left">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Cobertura</th>
                  <th className="px-3 py-2">
                    Depende de
                    <InfoTip text={'Cobertura padre del mismo plan. Déjalo en «Ninguna» si la cobertura tiene su propia suma.\nSolo aparecen coberturas que no dependen de otra y que no son esta misma.\nEn Sis2000: maplancob.ccoberdepe'} />
                  </th>
                  <th className="px-3 py-2">
                    % de la suma del padre
                    <InfoTip text={'De 0 a 100 (admite decimales). Suma de la hija = suma del padre × este %.\nNo se reparte entre las hijas del mismo padre.\nEn Sis2000: psuma del JSON PLAN_COB_DEPENDE'} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {coberturas.map((c) => {
                  const r = form[c.ccobertura];
                  const opciones = padresPosibles(form, c.ccobertura, plan);
                  const hijas = hijasDe(form, c.ccobertura);
                  const e = intento ? validacion.porHija[c.ccobertura] : undefined;
                  return (
                    <tr key={c.ccobertura} className="border-b border-slate-100 align-top last:border-0">
                      <td className="px-3 py-2">
                        {c.nombre} <span className="font-mono text-slate-500">({c.ccobertura})</span>
                        {hijas.length > 0 && <span className="ml-1 text-[11px] text-slate-500">padre de {hijas.map(nombre).join(', ')}</span>}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Depende de, cobertura ${c.ccobertura}`}
                          className={selectClase}
                          disabled={bloqueado || (opciones.length === 0 && !r?.ccoberdepe)}
                          value={r?.ccoberdepe ?? ''}
                          onChange={(ev) => elegirPadre(c.ccobertura, ev.target.value)}
                        >
                          <option value="">Ninguna</option>
                          {[...opciones, ...(r?.ccoberdepe && !opciones.includes(r.ccoberdepe) ? [r.ccoberdepe] : [])].map((p) => (
                            <option key={p} value={p}>
                              {nombre(p)} ({p})
                            </option>
                          ))}
                        </select>
                        {e?.ccoberdepe && <p className="mt-1 text-[11px] text-red-600">{e.ccoberdepe}</p>}
                      </td>
                      <td className="px-3 py-2">
                        {r?.ccoberdepe ? (
                          <>
                            <Input
                              aria-label={`% de la suma del padre, cobertura ${c.ccobertura}`}
                              className="w-28"
                              inputMode="decimal"
                              disabled={bloqueado}
                              value={r.psuma}
                              onChange={(ev) => setForm({ ...form, [c.ccobertura]: { ...r, psuma: ev.target.value } })}
                            />
                            {e?.psuma && <p className="mt-1 text-[11px] text-red-600">{e.psuma}</p>}
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <CampoMotivo id="cobdep-motivo" valor={motivo} onChange={setMotivo} />
            <Button type="button" size="sm" onClick={guardar} disabled={bloqueado || !cambio || !hayHijas}>
              <Save className="h-3.5 w-3.5" />
              Guardar coberturas padre e hija
            </Button>
            {dato.existe && dato.activo && (
              <Button type="button" size="sm" variant="outline" onClick={quitarTodas} disabled={bloqueado}>
                Quitar todas las relaciones
              </Button>
            )}
          </div>
        </>
      )}
      <DialogoConfirmarEscritura esc={esc} />
    </div>
  );
}
