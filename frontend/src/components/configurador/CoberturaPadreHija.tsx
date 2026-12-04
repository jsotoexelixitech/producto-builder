import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link2, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import {
  cobDependeCambio,
  cobDependeValida,
  cuerpoCobDepende,
  hijasPosibles,
  hijasSinPadre,
  normalizarCobDependeRamo,
  validarCobDepende,
  RAMO_COB_DEPENDE,
  type CobDependeRamo,
  type HijaForm,
} from '@/lib/configurador-cob-depende';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { CampoMotivo, DialogoConfirmarEscritura, EstadoEscritura, useEscritura } from './EscrituraConfirmada';

const selectClase = 'h-9 w-full min-w-[200px] rounded-md border border-border bg-background px-2 text-sm disabled:bg-slate-50';
const TEXTO_409 = 'Sis2000 no aceptó el cambio: falta el parámetro EMI de este ramo (lo crea La Mundial/DBA) o es ambiguo. Pide a Técnica que lo revise.';

/**
 * Coberturas padre e hija con % de suma, POR RAMO (parámetro de La Mundial en separam, grupo EMI). Aplica a todos los planes
 * del ramo, no solo a este. Muestra la hija, su padre (ccoberdepe, lo marca La Mundial en el core) y el % de la suma del
 * padre; hasta 4 hijas. La hija sigue cobrándose aparte, con su propia tarifa, arancel y deducible.
 */
export function CoberturaPadreHijaAuto({
  planId,
  cramo,
  soloLectura,
  onCambio,
}: {
  planId: string;
  cramo: number;
  soloLectura?: boolean;
  onCambio?: () => void;
}) {
  const [dato, setDato] = useState<CobDependeRamo | null>(null);
  const [error, setError] = useState<ErrorEntendible | null>(null);
  const esc = useEscritura();
  const [form, setForm] = useState<HijaForm[]>([]);
  const [intento, setIntento] = useState(false);
  const [motivo, setMotivo] = useState('');

  const cargar = useCallback(() => {
    setError(null);
    api
      .leerSis2000CobDepende(cramo)
      .then((r) => setDato(normalizarCobDependeRamo(r)))
      .catch((e) => {
        setDato(normalizarCobDependeRamo({}));
        setError(entenderError(e, { titulo: 'No se pudo leer las coberturas padre e hija del ramo' }));
      });
  }, [cramo]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    setForm(dato?.hijas ?? []);
    setIntento(false);
  }, [dato]);

  const ramo = useMemo(() => dato?.coberturas ?? [], [dato]);
  const max = dato?.maxHijas ?? 4;
  const validacion = validarCobDepende(form, ramo, max);
  const cambio = cobDependeCambio(form, dato?.hijas ?? []);
  const bloqueado = !!soloLectura || esc.trabajando || !dato?.existe;
  const nombre = (c: string) => ramo.find((x) => x.ccobertura === c)?.xdescripcion || `Cobertura ${c}`;
  const padreDe = (c: string) => ramo.find((x) => x.ccobertura === c)?.padre ?? null;
  const sinPadre = hijasSinPadre(form, ramo);

  // Sin fila EMI en un ramo que no es el piloto: no hay nada que mostrar (el ramo no usa esta función).
  if (dato && !dato.existe && !dato.errorFila && !error && cramo !== RAMO_COB_DEPENDE) return null;

  function guardar() {
    setIntento(true);
    if (!cobDependeValida(validarCobDepende(form, ramo, max))) return;
    void esc.ejecutar(() => api.guardarSis2000CobDepende(cramo, { ...cuerpoCobDepende(form), motivoCambio: motivo || undefined }), {
      ok: 'Coberturas padre e hija guardadas para todos los planes del ramo.',
      titulo: 'No se pudieron guardar las coberturas padre e hija',
      duplicado: TEXTO_409,
      alTerminar: () => {
        setMotivo('');
        cargar();
        onCambio?.();
      },
    });
  }

  function quitarTodas() {
    if (!window.confirm('¿Quitar todas las hijas del ramo? Afecta a todos los planes del ramo y cada cobertura vuelve a tener su propia suma. Queda en el historial.')) return;
    void esc.ejecutar(() => api.desactivarSis2000CobDepende(cramo, motivo || undefined), {
      ok: 'Hijas quitadas del ramo: cada cobertura tiene su propia suma.',
      titulo: 'No se pudieron quitar las coberturas hijas',
      duplicado: TEXTO_409,
      alTerminar: () => {
        setMotivo('');
        cargar();
        onCambio?.();
      },
    });
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-3" data-plan={planId}>
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
          <Link2 className="h-3.5 w-3.5" />
          Coberturas padre e hija (suma asegurada) · todo el ramo {cramo}
          <InfoTip
            text={'La cobertura padre se asegura por el 100 % de la suma. La hija toma un % de esa suma.\nLos % no se reparten: puedes tener dos hijas al 100 % y otra al 25 % del mismo padre.\nEl padre de cada hija (ccoberdepe) lo marca La Mundial en el core; aquí se muestra.\nLa hija se cobra aparte: tiene su propia tarifa, arancel y deducible.\nEn Sis2000: separam, grupo EMI (cvdefecto1..4 y pporce1..4)'}
          />
        </p>
        <p className="text-[11px] font-medium text-amber-700">Aplica a todos los planes del ramo {cramo}, no solo a este plan.</p>
      </div>
      <AlertaError error={error} onReintentar={cargar} />
      <EstadoEscritura esc={esc} />
      {!dato ? (
        <p className="text-slate-500">Leyendo las coberturas padre e hija del ramo…</p>
      ) : (
        <>
          {!dato.existe && (
            <Alert variant="warning">
              {dato.errorFila ? `El parámetro EMI de este ramo es ambiguo: ${dato.errorFila}.` : 'Falta el parámetro EMI del ramo en Sis2000: pídeselo a La Mundial/DBA. Mientras no exista no se puede guardar.'}
            </Alert>
          )}
          {dato.existe && sinPadre.length > 0 && (
            <Alert variant="warning">
              Sin padre marcado (ccoberdepe) en {sinPadre.join(', ')}: La Mundial debe marcarlo en el core para que el cálculo la trate como hija.
            </Alert>
          )}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Cobertura hija</th>
                  <th className="px-3 py-2">
                    Padre
                    <InfoTip text={'Cobertura de la que depende (ccoberdepe). Solo lectura: lo marca La Mundial.'} />
                  </th>
                  <th className="px-3 py-2">
                    % de la suma del padre
                    <InfoTip text={'De 0 a 100 (admite decimales). Suma de la hija = suma del padre × este %.\nNo se reparte entre las hijas del mismo padre.\nEn Sis2000: separam.pporce1..4'} />
                  </th>
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {form.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-3 text-slate-500">
                      El ramo no tiene coberturas hijas.
                    </td>
                  </tr>
                )}
                {form.map((h, i) => {
                  const e = intento ? validacion.porFila[i] : undefined;
                  const padre = h.ccobertura ? padreDe(h.ccobertura) : null;
                  return (
                    <tr key={i} className="border-b border-slate-100 align-top last:border-0">
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Cobertura hija ${i + 1}`}
                          className={selectClase}
                          disabled={bloqueado}
                          value={h.ccobertura}
                          onChange={(ev) => setForm(form.map((x, j) => (j === i ? { ...x, ccobertura: ev.target.value } : x)))}
                        >
                          <option value="">Elige…</option>
                          {hijasPosibles(form, i, ramo).map((c) => (
                            <option key={c.ccobertura} value={c.ccobertura}>
                              {c.xdescripcion || 'Cobertura'} ({c.ccobertura})
                            </option>
                          ))}
                        </select>
                        {e?.ccobertura && <p className="mt-1 text-[11px] text-red-600">{e.ccobertura}</p>}
                      </td>
                      <td className="px-3 py-2">
                        {h.ccobertura ? (
                          padre ? (
                            <span>
                              {nombre(padre)} <span className="font-mono text-slate-500">({padre})</span>
                            </span>
                          ) : (
                            <span className="text-amber-700">Sin marcar</span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label={`% de la suma del padre, hija ${i + 1}`}
                          className="w-28"
                          inputMode="decimal"
                          disabled={bloqueado}
                          value={h.psuma}
                          onChange={(ev) => setForm(form.map((x, j) => (j === i ? { ...x, psuma: ev.target.value } : x)))}
                        />
                        {e?.psuma && <p className="mt-1 text-[11px] text-red-600">{e.psuma}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <Button type="button" size="sm" variant="outline" aria-label={`Quitar hija ${i + 1}`} disabled={bloqueado} onClick={() => setForm(form.filter((_, j) => j !== i))}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button type="button" size="sm" variant="outline" disabled={bloqueado || form.length >= max} onClick={() => setForm([...form, { ccobertura: '', psuma: '100' }])}>
              <Plus className="h-3.5 w-3.5" />
              Agregar hija ({form.length}/{max})
            </Button>
            <CampoMotivo id="cobdep-motivo" valor={motivo} onChange={setMotivo} />
            <Button type="button" size="sm" onClick={guardar} disabled={bloqueado || !cambio}>
              <Save className="h-3.5 w-3.5" />
              Guardar para todo el ramo
            </Button>
            {dato.existe && (dato.hijas.length > 0) && (
              <Button type="button" size="sm" variant="outline" onClick={quitarTodas} disabled={bloqueado}>
                Quitar todas las hijas
              </Button>
            )}
          </div>
        </>
      )}
      <DialogoConfirmarEscritura esc={esc} />
    </div>
  );
}
