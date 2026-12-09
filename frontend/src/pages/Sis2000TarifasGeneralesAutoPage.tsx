import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { api } from '@/lib/api';
import { normalizarRamoCatalogo, type RamoCatalogo } from '@/lib/configurador-fase2';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import { AppShell } from '@/components/layout/AppShell';
import { BandaPagina } from '@/components/ayudas/BandaPagina';
import { AlertaError } from '@/components/ui/errores';
import { Alert } from '@/components/ui/alert';
import { FactoresCascoPanel } from '@/components/configurador/FactoresCascoPanel';
import { TarifasExcesoPanel } from '@/components/configurador/TarifasExcesoPanel';
import { TasaCascoPanel } from '@/components/configurador/TasaCascoPanel';
import { TiposUsoPanel } from '@/components/configurador/TiposUsoPanel';
import { cn } from '@/lib/utils';

const PESTANAS = [
  { id: 'tipos-uso', titulo: 'Tipos y uso', ayuda: 'Prima base del RCV y tasa de exceso por tipo y uso del vehículo (por ramo).', usaRamo: true },
  { id: 'tasa-casco', titulo: 'Tasa de casco', ayuda: 'Tasa de casco por características del vehículo y porcentaje por cobertura (por ramo).', usaRamo: true },
  { id: 'exceso', titulo: 'Tarifas de exceso', ayuda: 'Tarifas de exceso de límite de Auto/Casco por clase y grupo (vale para todos los planes).', usaRamo: false },
] as const;
type IdPestana = (typeof PESTANAS)[number]['id'];

/**
 * Tarifas generales de auto (/sis2000/tarifas-generales-auto): las tablas que rigen cuando un plan elige «Tarifa
 * general» en una cobertura. Valen para todos los planes del ramo. Dentro del plan solo se consultan.
 */
export function Sis2000TarifasGeneralesAutoPage() {
  const [params, setParams] = useSearchParams();
  const [ramos, setRamos] = useState<RamoCatalogo[] | null>(null);
  const [error, setError] = useState<ErrorEntendible | null>(null);

  useEffect(() => {
    api
      .listSis2000Ramos()
      .then((r) => setRamos((Array.isArray(r) ? r : []).map((x) => normalizarRamoCatalogo(x as Record<string, unknown>)).filter((x) => x.familia === 'auto').sort((a, b) => a.cramo - b.cramo)))
      .catch((e) => {
        setRamos([]);
        setError(entenderError(e, { titulo: 'No se pudieron leer los ramos de automóvil' }));
      });
  }, []);

  const pestana: IdPestana = (PESTANAS.find((p) => p.id === params.get('pestana'))?.id ?? 'tipos-uso') as IdPestana;
  const ramoPedido = Number(params.get('ramo'));
  const cramo = useMemo(() => {
    if (!ramos?.length) return 0;
    return ramos.find((r) => r.cramo === ramoPedido)?.cramo ?? ramos[0].cramo;
  }, [ramos, ramoPedido]);
  const actual = PESTANAS.find((p) => p.id === pestana)!;

  const cambiar = (clave: 'pestana' | 'ramo', valor: string) => {
    const next = new URLSearchParams(params);
    next.set(clave, valor);
    setParams(next, { replace: true });
  };

  return (
    <AppShell title="Tarifas generales de auto">
      <BandaPagina className="mb-4">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Calculator className="h-5 w-5 text-primary" />
          Tarifas generales de auto
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Son las tablas que se usan cuando una cobertura del plan se cobra con «Tarifa general». Valen para todos los planes
          del ramo; dentro de cada plan solo se consultan.
        </p>
      </BandaPagina>

      <AlertaError error={error} className="mb-3" />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Tarifas generales" className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {PESTANAS.map((p, i) => (
            <button
              key={p.id}
              id={`tg-tab-${p.id}`}
              type="button"
              role="tab"
              aria-selected={p.id === pestana}
              aria-controls={`tg-panel-${p.id}`}
              tabIndex={p.id === pestana ? 0 : -1}
              onClick={() => cambiar('pestana', p.id)}
              onKeyDown={(e) => {
                const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                if (!paso) return;
                e.preventDefault();
                const sig = PESTANAS[(i + paso + PESTANAS.length) % PESTANAS.length];
                cambiar('pestana', sig.id);
                document.getElementById(`tg-tab-${sig.id}`)?.focus();
              }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold',
                p.id === pestana ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200' : 'text-slate-600 hover:bg-slate-50',
              )}
            >
              {p.titulo}
            </button>
          ))}
        </div>
        {actual.usaRamo && ramos && ramos.length > 0 && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            Ramo
            <select
              className="h-10 rounded-md border border-border bg-background px-2 text-sm font-normal"
              value={cramo}
              onChange={(e) => cambiar('ramo', e.target.value)}
            >
              {ramos.map((r) => (
                <option key={r.cramo} value={r.cramo}>
                  {r.cramo} · {r.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="mb-3 text-xs text-slate-500">{actual.ayuda}</p>

      <div role="tabpanel" id={`tg-panel-${pestana}`} aria-labelledby={`tg-tab-${pestana}`} className="space-y-4">
        {actual.usaRamo && ramos === null && <p className="text-sm text-slate-500">Leyendo los ramos…</p>}
        {actual.usaRamo && ramos !== null && !cramo && <Alert variant="info">No hay ramos de automóvil en el catálogo.</Alert>}
        {pestana === 'tipos-uso' && cramo > 0 && <TiposUsoPanel key={cramo} cramo={cramo} />}
        {pestana === 'tasa-casco' && (
          <>
            <FactoresCascoPanel />
            {cramo > 0 && <TasaCascoPanel key={cramo} cramo={cramo} />}
          </>
        )}
        {pestana === 'exceso' && <TarifasExcesoPanel />}
      </div>
    </AppShell>
  );
}
