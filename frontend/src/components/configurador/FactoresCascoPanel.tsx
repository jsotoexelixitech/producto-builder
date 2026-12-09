import { useCallback, useEffect, useState } from 'react';
import { Percent } from 'lucide-react';
import { api } from '@/lib/api';
import {
  AVISO_FACTORES_CASCO,
  cambiosFactores,
  factorAPorcentaje,
  normalizarFactoresCasco,
  type FactoresCasco,
} from '@/lib/cobro-cobertura';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import { ConfirmarDialog } from '@/components/sis2000/AsistentePasos';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { SectionPanel } from '@/components/ui/section-panel';

const fechaCorta = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

/**
 * Porcentaje por cobertura de casco (Amplia, Pérdida total, Pérdida parcial). Sin fila en Nexus rige el valor del SIS
 * (100 / 70 / 80). Solo cambia las cotizaciones y pólizas de Nexus. Antes de guardar pide confirmación.
 */
export function FactoresCascoPanel() {
  const [datos, setDatos] = useState<FactoresCasco | null>(null);
  const [error, setError] = useState<ErrorEntendible | null>(null);
  const [escritos, setEscritos] = useState<Record<string, string>>({});
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [ok, setOk] = useState<string | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    api
      .leerSis2000FactoresCasco()
      .then((r) => {
        const d = normalizarFactoresCasco(r);
        setDatos(d);
        setEscritos(Object.fromEntries(d.factores.map((f) => [f.ccober, factorAPorcentaje(f.factor)])));
      })
      .catch((e) => {
        setDatos(null);
        setError(entenderError(e, { titulo: 'No se pudieron leer los porcentajes de casco' }));
      });
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const { cambios, invalidas } = datos ? cambiosFactores(datos.factores, escritos) : { cambios: [], invalidas: [] };
  const puedeEscribir = datos?.escrituraHabilitada === true;
  const nombreDe = (cc: string) => datos?.factores.find((f) => f.ccober === cc)?.nombre ?? cc;

  async function guardar() {
    setGuardando(true);
    setOk(null);
    setError(null);
    try {
      await api.guardarSis2000FactoresCasco(cambios);
      setOk('Porcentajes de casco guardados.');
      cargar();
    } catch (e) {
      setError(entenderError(e, { titulo: 'No se pudieron guardar los porcentajes de casco' }));
    } finally {
      setGuardando(false);
      setConfirmando(false);
    }
  }

  return (
    <SectionPanel
      title="Porcentaje por cobertura de casco"
      description="Qué parte de la tasa de casco se cobra según la cobertura. Sin cambios rige el valor del SIS."
      icon={Percent}
    >
      <div className="space-y-3 text-xs">
        <Alert variant="info">{AVISO_FACTORES_CASCO}</Alert>
        <AlertaError error={error} onReintentar={cargar} />
        {ok && <Alert variant="success">{ok}</Alert>}
        {datos && !puedeEscribir && (
          <Alert variant="warning">La escritura de porcentajes no está activa en Nexus: la tabla es solo de consulta.</Alert>
        )}
        {!datos && !error && <p className="text-slate-500">Leyendo los porcentajes…</p>}
        {datos && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Cobertura</th>
                  <th className="px-3 py-2 text-right">Valor del SIS</th>
                  <th className="px-3 py-2">Porcentaje en Nexus</th>
                  <th className="px-3 py-2">Origen</th>
                </tr>
              </thead>
              <tbody>
                {datos.factores.map((f) => (
                  <tr key={f.ccober} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2">
                      {f.nombre} <span className="font-mono text-slate-500">({f.ccober})</span>
                    </td>
                    <td className="px-3 py-2 text-right">{factorAPorcentaje(f.factorSis)} %</td>
                    <td className="px-3 py-2">
                      <div className="relative w-32">
                        <Input
                          inputMode="decimal"
                          id={`factor-${f.ccober}`}
                          aria-label={`Porcentaje de ${f.nombre}`}
                          aria-invalid={invalidas.includes(f.ccober)}
                          className={invalidas.includes(f.ccober) ? 'border-red-300 pr-8' : 'pr-8'}
                          value={escritos[f.ccober] ?? ''}
                          disabled={!puedeEscribir}
                          onChange={(e) => setEscritos((p) => ({ ...p, [f.ccober]: e.target.value }))}
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">%</span>
                      </div>
                      {invalidas.includes(f.ccober) && <p className="mt-0.5 text-[11px] text-red-700">Mayor que 0 y hasta 150.</p>}
                    </td>
                    <td className="px-3 py-2">
                      {f.origen === 'NEXUS' ? (
                        <span>
                          Nexus{f.actualizadoPor ? ` · ${f.actualizadoPor}` : ''}
                          {f.updatedAt ? ` · ${fechaCorta(f.updatedAt)}` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">SIS (sin cambio)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {datos && puedeEscribir && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" disabled={!cambios.length || invalidas.length > 0 || guardando} onClick={() => setConfirmando(true)}>
              Guardar porcentajes
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={guardando} onClick={cargar}>
              Descartar cambios
            </Button>
            <InfoTip text={'Los cambios valen para toda cotización y póliza de auto hecha en Nexus. Para volver al valor del SIS escríbelo de nuevo (100 / 70 / 80).'} />
          </div>
        )}
        {confirmando && (
          <ConfirmarDialog titulo="Cambiar porcentajes de casco" confirmar="Sí, guardar" cancelar="No, volver" ocupado={guardando} onConfirmar={() => void guardar()} onCancelar={() => setConfirmando(false)}>
            <ul className="list-disc space-y-1 pl-5">
              {cambios.map((c) => {
                const antes = datos?.factores.find((f) => f.ccober === c.ccober)?.factor ?? 0;
                return (
                  <li key={c.ccober}>
                    {nombreDe(c.ccober)}: {factorAPorcentaje(antes)} % → <strong>{factorAPorcentaje(c.factor)} %</strong>
                  </li>
                );
              })}
            </ul>
            <p>{AVISO_FACTORES_CASCO}</p>
          </ConfirmarDialog>
        )}
      </div>
    </SectionPanel>
  );
}
