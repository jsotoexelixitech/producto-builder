import { Check, Lock } from 'lucide-react';
import type { EstadoPaso } from '@/components/sis2000/AsistentePasos';
import type { PasoAsistente } from '@/components/sis2000/AsistentePasos';
import { cn } from '@/lib/utils';
import { destinoRail } from '@/lib/configurador-ux';

/**
 * Pasos del asistente en vista moderna: dos grupos («Crear el plan» y «Completar»), nombre completo, estado con
 * ícono y línea conectora. En pantallas medianas se muestra compacto (solo número o ícono y el paso actual con nombre).
 * Es la misma lista y los mismos estados que la barra clásica: solo cambia cómo se ve.
 */
export function RailPasos({
  pasos,
  corte,
  actual,
  estado,
  onIr,
  avance,
  hechos,
  total,
}: {
  pasos: readonly PasoAsistente[];
  /** Cantidad de pasos del primer grupo («Crear el plan»). */
  corte: number;
  actual: number;
  estado: (indice: number) => EstadoPaso;
  onIr: (indice: number) => void;
  /** Porcentaje de avance de requisitos (el mismo que muestra el panel derecho). */
  avance: number;
  /** Requisitos listos y totales (la misma cuenta del panel derecho). */
  hechos: number;
  total: number;
}) {
  const grupos = [
    { titulo: 'Crear el plan', desde: 0, hasta: Math.min(corte, pasos.length) },
    { titulo: 'Completar el plan', desde: corte, hasta: pasos.length },
  ].filter((g) => g.hasta > g.desde);
  const motivo = (i: number) => (i >= corte ? 'Se habilita al guardar el plan' : 'Se habilita al completar el paso anterior');
  const hayBloqueados = pasos.some((_, i) => i >= corte && estado(i) === 'bloqueado');

  /** Flechas, Inicio y Fin mueven el foco entre los pasos habilitados (los bloqueados se saltan). */
  function alTeclear(e: React.KeyboardEvent<HTMLElement>) {
    const botones = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-paso-rail]'));
    const desde = botones.findIndex((b) => b === document.activeElement);
    if (desde < 0) return;
    const destino = destinoRail(botones.map((b) => !b.disabled), desde, e.key);
    if (destino < 0) return;
    e.preventDefault();
    botones[destino]?.focus();
  }

  return (
    <nav aria-label="Pasos del plan" className="cb-rail" onKeyDown={alTeclear}>
      <div className="cb-rail-avance">
        <span>
          Paso {actual + 1} de {pasos.length}
        </span>
      </div>
      <p className="cb-rail-requisitos">
        <span>
          Requisitos listos: {hechos} de {total}
        </span>
        <strong>{avance} %</strong>
      </p>
      <div className="cb-rail-barra" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100} aria-label={`Requisitos listos: ${hechos} de ${total}`}>
        <span style={{ width: `${avance}%` }} />
      </div>
      {grupos.map((g) => (
        <div key={g.titulo} className="cb-rail-grupo">
          <p className="cb-rail-titulo">{g.titulo}</p>
          <ol>
            {pasos.slice(g.desde, g.hasta).map((p, k) => {
              const i = g.desde + k;
              const e = estado(i);
              return (
                <li key={p.id} data-estado={e} title={e === 'bloqueado' ? motivo(i) : undefined}>
                  <button
                    type="button"
                    data-paso-rail={i}
                    onClick={() => onIr(i)}
                    disabled={e === 'bloqueado'}
                    aria-current={e === 'actual' ? 'step' : undefined}
                    aria-label={`Paso ${i + 1}: ${p.titulo}${e === 'bloqueado' ? ` (bloqueado: ${motivo(i)})` : e === 'hecho' ? ' (hecho)' : ''}`}
                    title={e === 'bloqueado' ? motivo(i) : p.titulo}
                  >
                    <span className="cb-rail-marca" aria-hidden>
                      {e === 'hecho' ? <Check className="h-4 w-4" /> : e === 'bloqueado' ? <Lock className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className="cb-rail-texto">
                      <span className="cb-rail-nombre">{p.titulo}</span>
                      {e === 'bloqueado' && <span className="cb-rail-motivo">{motivo(i)}</span>}
                      {p.etiqueta && e !== 'bloqueado' && (
                        <span className={cn('cb-rail-etiqueta', p.tono && `cb-tono-${p.tono}`)}>{p.etiqueta}</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {g.desde >= corte && hayBloqueados && <p className="cb-rail-nota">Los pasos con candado se habilitan al guardar el plan.</p>}
        </div>
      ))}
    </nav>
  );
}
