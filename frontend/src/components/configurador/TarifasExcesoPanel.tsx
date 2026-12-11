import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Pencil, Percent, Plus, Power } from 'lucide-react';
import { api } from '@/lib/api';
import { entenderError, type ErrorEntendible } from '@/lib/errores';
import {
  cuerpoTarifaExceso,
  FORM_TARIFA_EXCESO_VACIO,
  formDeTarifaExceso,
  normalizarTarifaExceso,
  validarTarifaExceso,
  type TarifaExceso,
  type TarifaExcesoForm,
} from '@/lib/sis2000-tarifas-exceso';
import { ConfirmarDialog } from '@/components/sis2000/AsistentePasos';
import { Alert } from '@/components/ui/alert';
import { AlertaError } from '@/components/ui/errores';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SectionPanel } from '@/components/ui/section-panel';
import { cn } from '@/lib/utils';

/** Campos del formulario con su nombre en pantalla y la ayuda («En Sis2000: tabla.columna»). */
const CAMPOS: Array<{ clave: keyof TarifaExcesoForm; titulo: string; ayuda: string; soloAlta?: boolean; numero?: boolean; placeholder?: string }> = [
  {
    clave: 'ctarifa_exceso',
    titulo: 'Código',
    ayuda:
      'Número de la tarifa de exceso. Es el que lleva cada vehículo del catálogo INMA (mainma.ctarifa_exceso) y el que viaja en la cotización y la emisión de Auto. Varios cálculos de Sis2000 buscan además el uso del vehículo (macattip.ccategotr) con ese mismo número, así que conviene que coincida con el código del uso. Déjalo vacío para que se asigne el siguiente. No se puede cambiar después.\nEn Sis2000: PRTARIFA_EXCESO.CTARIFA_EXCESO',
    soloAlta: true,
    numero: true,
    placeholder: 'Vacío = el siguiente',
  },
  {
    clave: 'xclase',
    titulo: 'Clase',
    ayuda: 'Clase del vehículo a la que aplica la tarifa, hasta 250 caracteres. Algunos cálculos de casco usan esta clase para buscar la tarifa de casco por año. Ejemplo: PARTICULAR.\nEn Sis2000: PRTARIFA_EXCESO.XCLASE',
  },
  {
    clave: 'xgrupo',
    titulo: 'Grupo',
    ayuda: 'Grupo dentro de la clase, hasta 250 caracteres. Opcional.\nEn Sis2000: PRTARIFA_EXCESO.XGRUPO',
  },
  {
    clave: 'ptasa_exceso',
    titulo: 'Tasa de exceso %',
    ayuda:
      'Tasa % del exceso de límite de Auto/Casco, entre 0 y 100 con hasta 2 decimales. Si la cotización no trae prima de exceso, la prima es la suma del exceso × esta tasa / 100. Ejemplo: 1,25 sobre 10.000 = 125. No es la tasa de exceso de RCV por tipo y uso (macattip.ptasaexc).\nEn Sis2000: PRTARIFA_EXCESO.PTASA_EXCESO',
    numero: true,
  },
  {
    clave: 'mgrua',
    titulo: 'Grúa',
    ayuda: 'Monto de grúa de la clase y grupo, de 0 o más con hasta 2 decimales. Vacío = 0.\nEn Sis2000: PRTARIFA_EXCESO.MGRUA',
    numero: true,
  },
];

type Edicion = { codigo: number | null; form: TarifaExcesoForm };

const monto = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Tarifas de exceso de Auto/Casco por clase y grupo (PRTARIFA_EXCESO). Es una tabla general de Sis2000 (no es de un
 * ramo ni de un plan): un cambio aplica a todo cálculo de Auto que use el código. Se crea, se edita y se activa o
 * desactiva; nunca se borra. Distinta de la «Tasa de exceso %» de RCV por tipo y uso (macattip.ptasaexc).
 */
export function TarifasExcesoPanel({ soloLectura, onCambio }: { soloLectura?: boolean; onCambio?: () => void }) {
  const [filas, setFilas] = useState<TarifaExceso[] | null>(null);
  const [error, setError] = useState<ErrorEntendible | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [porDesactivar, setPorDesactivar] = useState<TarifaExceso | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    api
      .listarSis2000TarifasExceso()
      .then((r) => setFilas((r ?? []).map(normalizarTarifaExceso)))
      .catch((e) => {
        setFilas([]);
        setError(entenderError(e, { titulo: 'No se pudieron leer las tarifas de exceso' }));
      });
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const nueva = edicion?.codigo == null;
  const existentes = (filas ?? []).map((f) => f.ctarifa_exceso);
  const errores = edicion && intento ? validarTarifaExceso(edicion.form, nueva, existentes) : {};

  function abrir(f?: TarifaExceso) {
    setOk(null);
    setIntento(false);
    setEdicion(f ? { codigo: f.ctarifa_exceso, form: formDeTarifaExceso(f) } : { codigo: null, form: { ...FORM_TARIFA_EXCESO_VACIO } });
  }

  async function guardar() {
    if (!edicion) return;
    setIntento(true);
    if (Object.keys(validarTarifaExceso(edicion.form, nueva, existentes)).length) return;
    const cuerpo = cuerpoTarifaExceso(edicion.form, nueva);
    setGuardando(true);
    setError(null);
    try {
      const r = normalizarTarifaExceso(
        edicion.codigo == null ? await api.crearSis2000TarifaExceso(cuerpo) : await api.editarSis2000TarifaExceso(edicion.codigo, cuerpo),
      );
      setOk(`Tarifa de exceso ${r.ctarifa_exceso} (${r.xclase}${r.xgrupo ? ` / ${r.xgrupo}` : ''}) ${nueva ? 'creada' : 'guardada'}: tasa ${monto(r.ptasa_exceso)} %.`);
      setEdicion(null);
      cargar();
      onCambio?.();
    } catch (e) {
      setError(
        entenderError(e, {
          titulo: nueva ? 'No se pudo crear la tarifa de exceso' : 'No se pudo guardar la tarifa de exceso',
          duplicado: 'Ya existe una tarifa de exceso con ese código. Usa otro código o déjalo vacío para que se asigne el siguiente.',
        }),
      );
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstado(f: TarifaExceso, activo: boolean) {
    setGuardando(true);
    setError(null);
    setOk(null);
    try {
      await api.estadoSis2000TarifaExceso(f.ctarifa_exceso, activo);
      setOk(`Tarifa de exceso ${f.ctarifa_exceso} ${activo ? 'activada' : 'desactivada'}.`);
      setPorDesactivar(null);
      cargar();
      onCambio?.();
    } catch (e) {
      setPorDesactivar(null);
      setError(entenderError(e, { titulo: activo ? 'No se pudo activar la tarifa de exceso' : 'No se pudo desactivar la tarifa de exceso' }));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <SectionPanel
      title="Tarifas de exceso"
      description="Tasa del exceso de límite de Auto/Casco según la clase y el grupo del vehículo. Ojo: esta tabla es general de Sis2000, no de este ramo ni de este plan; un cambio aplica a todo cálculo de Auto que use ese código."
      icon={Percent}
    >
      <div className="space-y-4 text-xs">
        <div role="note" className="alert-banner border-amber-300 bg-amber-50 text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1 space-y-1">
            <p className="font-bold">Esta no es la tasa que se cobra hoy por exceso de límite.</p>
            <p>
              Las cotizaciones de Nexus no usan esta tabla. Para cambiar lo que se cobra hoy por exceso de límite, edita la «Tasa de exceso %»
              en la pestaña «Tipos y uso».
            </p>
            <details>
              <summary className="inline-flex min-h-6 cursor-pointer items-center font-semibold underline underline-offset-2">Ver detalle técnico</summary>
              <div className="mt-1 space-y-1">
                <p>
                  Esta tabla va por clase y grupo del vehículo y la leen otros cálculos de Auto/Casco de Sis2000: si no viene prima de exceso,
                  la prima es la suma del exceso × la tasa / 100 (En Sis2000: PRTARIFA_EXCESO.PTASA_EXCESO).
                </p>
                <p>
                  El código lo trae cada vehículo del catálogo INMA (En Sis2000: mainma.ctarifa_exceso). La tasa por tipo y uso es
                  macattip.ptasaexc.
                </p>
              </div>
            </details>
          </div>
        </div>

        <AlertaError error={error} onReintentar={cargar} />
        {ok && <Alert variant="success">{ok}</Alert>}

        {filas === null ? (
          <p className="text-slate-500">Leyendo tarifas de exceso…</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[720px] text-left">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Clase</th>
                  <th className="px-3 py-2">Grupo</th>
                  <th className="px-3 py-2 text-right">Tasa %</th>
                  <th className="px-3 py-2 text-right">Grúa</th>
                  <th className="px-3 py-2">Activo</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {filas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                      No hay tarifas de exceso cargadas.
                    </td>
                  </tr>
                )}
                {filas.map((f) => (
                  <tr key={f.ctarifa_exceso} className={cn('border-b border-slate-100 last:border-0', !f.activo && 'text-slate-400')}>
                    <td className="px-3 py-2">{f.ctarifa_exceso}</td>
                    <td className="px-3 py-2">{f.xclase || '—'}</td>
                    <td className="px-3 py-2">{f.xgrupo || '—'}</td>
                    <td className="px-3 py-2 text-right">{monto(f.ptasa_exceso)} %</td>
                    <td className="px-3 py-2 text-right">{monto(f.mgrua)}</td>
                    <td className="px-3 py-2">
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px]', f.activo ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600')}>
                        {f.activo ? 'Sí' : 'No'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!soloLectura && (
                        <span className="inline-flex gap-1">
                          <Button type="button" variant="ghost" size="sm" onClick={() => abrir(f)} disabled={guardando}>
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={guardando}
                            onClick={() => (f.activo ? setPorDesactivar(f) : void cambiarEstado(f, true))}
                          >
                            <Power className="h-3.5 w-3.5" />
                            {f.activo ? 'Desactivar' : 'Activar'}
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!edicion && !soloLectura && (
          <Button type="button" variant="outline" size="sm" onClick={() => abrir()}>
            <Plus className="h-3.5 w-3.5" />
            Agregar tarifa de exceso
          </Button>
        )}

        {edicion && (
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3">
            <p className="font-semibold text-slate-800">{nueva ? 'Nueva tarifa de exceso' : `Editar tarifa de exceso ${edicion.codigo}`}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {CAMPOS.map((c) => (
                <div key={c.clave}>
                  <Label htmlFor={`te-${c.clave}`} className="inline-flex items-center gap-1">
                    {c.titulo}
                    <InfoTip text={c.ayuda} />
                  </Label>
                  <Input
                    id={`te-${c.clave}`}
                    inputMode={c.numero ? 'decimal' : undefined}
                    maxLength={c.numero ? undefined : 250}
                    placeholder={c.soloAlta && !nueva ? undefined : c.placeholder}
                    value={edicion.form[c.clave]}
                    disabled={c.soloAlta && !nueva}
                    aria-invalid={Boolean(errores[c.clave])}
                    className={cn(errores[c.clave] && 'border-red-300')}
                    onChange={(e) => setEdicion({ ...edicion, form: { ...edicion.form, [c.clave]: e.target.value } })}
                  />
                  {errores[c.clave] && <p className="mt-0.5 text-[11px] text-red-700">{errores[c.clave]}</p>}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" size="sm" variant="outline" onClick={() => setEdicion(null)} disabled={guardando}>
                Cancelar
              </Button>
              <Button type="button" size="sm" onClick={() => void guardar()} disabled={guardando}>
                {guardando ? 'Guardando…' : nueva ? 'Crear tarifa de exceso' : 'Guardar'}
              </Button>
            </div>
          </div>
        )}

        {porDesactivar && (
          <ConfirmarDialog
            titulo={`Desactivar la tarifa de exceso ${porDesactivar.ctarifa_exceso}`}
            confirmar="Desactivar"
            cancelar="No desactivar"
            ocupado={guardando}
            onConfirmar={() => void cambiarEstado(porDesactivar, false)}
            onCancelar={() => setPorDesactivar(null)}
          >
            <p>
              {porDesactivar.xclase}
              {porDesactivar.xgrupo ? ` / ${porDesactivar.xgrupo}` : ''}: queda marcada como inactiva; no se borra y se puede volver a activar.
            </p>
            <p>
              Los cálculos de Auto de Sis2000 buscan la tasa por el código sin mirar si está activa: un vehículo que ya tenga este código la
              seguirá usando. Si lo que quieres es que no cobre exceso, pon la tasa en 0.
            </p>
          </ConfirmarDialog>
        )}
      </div>
    </SectionPanel>
  );
}
