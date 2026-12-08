import { useId, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleHelp, Database } from 'lucide-react';
import { GLOSARIO, infoSeccion } from '@/lib/configurador';
import { guardarAyudaPaso, lineaEstado, PREFIJO_AYUDA_PASO } from '@/lib/ayuda-paso';
import { useAyudas } from '@/components/ayudas/AyudasProvider';
import { InfoTip } from '@/components/ui/info-tip';
import { cn } from '@/lib/utils';
import './ayuda-paso.css';

function almacen(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Valor guardado: '1' abierta, '0' cerrada, null sin dato. */
function leerAbierta(seccion: string): boolean | null {
  try {
    const v = almacen()?.getItem(PREFIJO_AYUDA_PASO + seccion);
    return v == null ? null : v === '1';
  } catch {
    return null;
  }
}

/**
 * Ayuda de un paso: qué es, cómo se llena, qué pasa si queda vacío o mal, ejemplo y, donde está confirmado, la pantalla
 * equivalente del SIS. Plegable; recuerda en este navegador si la persona la abrió o cerró. Los datos salen de SECCION_INFO.
 * En la vista Moderna es el ÚNICO bloque de ayuda del paso: arranca plegado con una línea de resumen y, abierto, también
 * muestra la guía «¿Cómo se usa?» del paso (ComoSeUsa se acomoda en el espacio `data-ap-extra`).
 */
export function AyudaPaso({ seccion, className }: { seccion: string; className?: string }) {
  const info = infoSeccion(seccion);
  const idCuerpo = useId();
  const moderna = useAyudas().activas;
  // Clásica: abierta salvo que la persona la cerrara. Moderna: plegada salvo que la persona la abriera.
  const [abierta, setAbierta] = useState(() => leerAbierta(seccion) ?? !moderna);
  if (!info.ayuda && !info.como && !info.resumen) return null;
  const alternar = () => {
    setAbierta(!abierta);
    guardarAyudaPaso(almacen(), seccion, !abierta);
  };
  const resumen = info.resumen ?? info.ayuda ?? '';
  return (
    <aside
      className={cn('ap-caja', moderna && 'ap-compacta', className)}
      aria-label={`Ayuda: ${info.titulo}`}
      data-ayuda-paso={seccion}
    >
      <button type="button" className="ap-cabecera" aria-expanded={abierta} aria-controls={idCuerpo} onClick={alternar}>
        <CircleHelp className="h-4 w-4 shrink-0" aria-hidden />
        <span className="ap-titulo">
          {moderna ? (
            <>
              <span className="ap-resumen">{resumen}</span>
              <span className="ap-accion">{abierta ? 'Ocultar la ayuda' : 'Ver cómo se llena'}</span>
            </>
          ) : (
            'Ayuda de este paso'
          )}
        </span>
        {info.afectaRamo && <span className="ap-ramo">Afecta a todo el ramo</span>}
        <ChevronDown className={cn('ap-flecha h-4 w-4 shrink-0', abierta && 'ap-flecha-abierta')} aria-hidden />
      </button>
      {/* Siempre montado (oculto si está plegado): la guía «¿Cómo se usa?» se acomoda aquí y no se pierde. */}
      <div id={idCuerpo} className="ap-cuerpo" hidden={!abierta}>
        <p>
          <strong>Qué es.</strong> {info.ayuda ?? info.resumen}
        </p>
        {info.como && info.como.length > 0 && (
          <div>
            <strong>Cómo se llena</strong>
            <ol className="ap-pasos">
              {info.como.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ol>
          </div>
        )}
        {info.siVacio && (
          <p>
            <strong>Si queda vacío o mal.</strong> {info.siVacio}
          </p>
        )}
        {info.ejemplo && (
          <p>
            <strong>Ejemplo.</strong> {info.ejemplo}
          </p>
        )}
        {info.sis && (
          <p className="ap-sis">
            <Database className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              <strong>En el SIS:</strong> {info.sis}.
            </span>
          </p>
        )}
        {info.terminos && info.terminos.length > 0 && (
          <p className="ap-terminos">
            <strong>Términos:</strong>
            {info.terminos.map((t) => (
              <span key={t} className="ap-termino">
                {t}
                <InfoTip text={GLOSARIO[t] ?? t} />
              </span>
            ))}
          </p>
        )}
        <div className="ap-extra" data-ap-extra={seccion} />
      </div>
    </aside>
  );
}

/** Línea al final del paso: qué está completo y qué falta. Sin dato no se muestra. */
export function LineaEstadoPaso({ faltas, okTexto, className }: { faltas: readonly string[] | null | undefined; okTexto?: string; className?: string }) {
  const estado = lineaEstado(faltas, 3, okTexto);
  if (!estado) return null;
  const Icono = estado.nivel === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <p role="status" className={cn('ap-estado', estado.nivel === 'ok' ? 'ap-estado-ok' : 'ap-estado-falta', className)}>
      <Icono className="h-4 w-4 shrink-0" aria-hidden />
      <span>{estado.texto}</span>
    </p>
  );
}
