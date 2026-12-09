import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  AYUDA_COBRO,
  AYUDA_SUBMODO,
  ETIQUETA_COBRO,
  ETIQUETA_SUBMODO,
  type ModoCobro,
  type SubModoPrima,
} from '@/lib/cobro-cobertura';

const MODOS: ModoCobro[] = ['general', 'con_prima', 'sin_prima'];
const SUBMODOS: SubModoPrima[] = ['monto', 'porcentaje', 'tasa_antiguedad'];

const boton = (activo: boolean) =>
  cn(
    'flex-1 rounded-lg px-3 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
    activo ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200' : 'text-slate-500 hover:text-slate-700',
  );

/** Flechas para moverse entre las opciones de un radiogroup (foco itinerante). */
function flechas(e: React.KeyboardEvent<HTMLDivElement>) {
  const adelante = e.key === 'ArrowRight' || e.key === 'ArrowDown';
  if (!adelante && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp') return;
  const op = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:not(:disabled)'));
  const i = op.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0 || op.length < 2) return;
  e.preventDefault();
  const sig = op[(i + (adelante ? 1 : -1) + op.length) % op.length];
  sig.focus();
  sig.click();
}

/**
 * Cómo se cobra una cobertura de auto: «Tarifa general / Con prima / Sin prima». Con prima: Monto, % o Tasa por
 * antigüedad. Solo presenta y avisa; el padre decide qué se envía (ver `precioParaPayload`).
 */
export function SelectorCobroCobertura({
  idValor,
  cob,
  nombre,
  cobro,
  sub,
  onCobro,
  onSub,
  valor,
  onValor,
  moneda,
  sinPrimaHabilitado,
  origen,
  avisos,
  errorValor,
  deshabilitado,
  tasaAntiguedad,
}: {
  idValor: string;
  cob: string;
  nombre: string;
  cobro: ModoCobro;
  sub: SubModoPrima;
  onCobro: (m: ModoCobro) => void;
  onSub: (s: SubModoPrima) => void;
  /** Texto del input de Monto o %. */
  valor: string;
  onValor: (v: string) => void;
  moneda?: string;
  /** false = «Sin prima» deshabilitado (nest-api no tiene la escritura activa). */
  sinPrimaHabilitado: boolean;
  origen?: string;
  avisos?: string[];
  errorValor?: boolean;
  deshabilitado?: boolean;
  /** Ofrecer «Tasa por antigüedad» (solo casco; los tramos son de casco). */
  tasaAntiguedad?: boolean;
}) {
  const sinPrimaOff = !sinPrimaHabilitado && cobro !== 'sin_prima';
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-[0.78rem] font-bold tracking-wide text-slate-600">
        ¿Cómo se cobra? *
        <InfoTip
          text={`Tarifa general: ${AYUDA_COBRO.general}\nCon prima: ${AYUDA_COBRO.con_prima}\nSin prima: ${AYUDA_COBRO.sin_prima}`}
        />
      </span>
      <div className="inline-flex rounded-xl border border-border/60 bg-slate-50 p-0.5 text-xs font-semibold" role="radiogroup" aria-label={`Cómo se cobra ${nombre}`} onKeyDown={flechas}>
        {MODOS.map((m) => {
          const off = m === 'sin_prima' && sinPrimaOff;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={cobro === m}
              tabIndex={cobro === m ? 0 : -1}
              disabled={deshabilitado || off}
              data-cobro={m}
              title={off ? 'Sin prima necesita que Técnica active la escritura de cobro por cobertura en Nexus.' : AYUDA_COBRO[m]}
              onClick={() => onCobro(m)}
              className={boton(cobro === m)}
            >
              {ETIQUETA_COBRO[m]}
            </button>
          );
        })}
      </div>
      <p className="text-[0.72rem] leading-relaxed text-slate-500">{AYUDA_COBRO[cobro]}</p>
      {sinPrimaOff && (
        <p className="text-[0.72rem] leading-relaxed text-amber-700" role="note">
          «Sin prima» está deshabilitado: la escritura de cobro por cobertura no está activa en Nexus.
        </p>
      )}
      {cobro === 'con_prima' && (
        <>
          <div className="inline-flex rounded-xl border border-border/60 bg-slate-50 p-0.5 text-xs font-semibold" role="radiogroup" aria-label={`Tipo de prima de ${nombre}`} onKeyDown={flechas}>
            {SUBMODOS.filter((s) => s !== 'tasa_antiguedad' || tasaAntiguedad || sub === s).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={sub === s}
                tabIndex={sub === s ? 0 : -1}
                disabled={deshabilitado}
                data-sub={s}
                title={AYUDA_SUBMODO[s]}
                onClick={() => onSub(s)}
                className={boton(sub === s)}
              >
                {ETIQUETA_SUBMODO[s]}
              </button>
            ))}
          </div>
          {sub === 'tasa_antiguedad' ? (
            <p className="text-[0.72rem] leading-relaxed text-slate-500">{AYUDA_SUBMODO.tasa_antiguedad}</p>
          ) : (
            <>
              <div className="relative">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  id={idValor}
                  data-cob={cob}
                  aria-label={sub === 'porcentaje' ? `Tasa % de ${nombre}` : `Monto de ${nombre}`}
                  value={valor}
                  disabled={deshabilitado}
                  onChange={(e) => onValor(e.target.value)}
                  className={cn('pr-10', errorValor && 'border-rose-400 ring-1 ring-rose-300')}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  {sub === 'porcentaje' ? '%' : (moneda ?? '')}
                </span>
              </div>
              <p className="text-[0.72rem] leading-relaxed text-slate-500">{AYUDA_SUBMODO[sub]}</p>
            </>
          )}
        </>
      )}
      {origen && <p className="text-[0.72rem] leading-relaxed text-slate-500">{origen}</p>}
      {(avisos ?? []).map((a) => (
        <p key={a} className="text-[0.72rem] leading-relaxed text-amber-700" role="note">
          {a}
        </p>
      ))}
    </div>
  );
}
