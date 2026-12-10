import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Calculator, RefreshCw, Save } from 'lucide-react';
import { api } from '@/lib/api';
import {
  defaultPlanPayload,
  inferPlanType,
  normalizePlanPayloadForApi,
  sis2000PlanMasterId,
  SIS2000_DEFAULT_PRODUCTOR,
  validatePlanPayload,
  type Sis2000NestRow,
  type Sis2000PlanType,
} from '@/lib/sis2000-nest-api';
import { AppShell } from '@/components/layout/AppShell';
import {
  PRODUCTORES_DEFAULT,
  ProductoresSelector,
  productoresFromPayload,
  productoresToPayloadFields,
  type ProductoresSelection,
} from '@/components/sis2000/ProductoresSelector';
import {
  CANALES_DEFAULT,
  CanalesSelector,
  canalesFromPayload,
  canalesToPayloadFields,
  type CanalesSelection,
} from '@/components/sis2000/CanalesSelector';
import { HistorialPanel } from '@/components/sis2000/HistorialPanel';
import { ProveedoresPlanPanel } from '@/components/sis2000/ProveedoresPlanPanel';
import { CobroDiasPanel } from '@/components/sis2000/CobroDiasPanel';
import { claveHistorial } from '@/lib/sis2000-historial';
import { parentescoParaCotizar } from '@/lib/configurador';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { BandaPagina } from '@/components/ayudas/BandaPagina';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InfoTip } from '@/components/ui/info-tip';
import { AyudaPaso } from '@/components/configurador/AyudaPaso';
import { validarJsonObjeto } from '@/lib/validar-json';
import { useAvisoSinGuardar, useCambiosSinGuardar } from '@/components/ui/aviso-sin-guardar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function Sis2000PlanFormPage() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);

  const queryCproducto = searchParams.get('cproducto')?.trim() ?? '';
  const queryCramo = searchParams.get('cramo')?.trim() ?? '';
  const queryType = (searchParams.get('type')?.trim() ?? 'personas') as Sis2000PlanType;

  const [jsonText, setJsonText] = useState('');
  const [planType, setPlanType] = useState<Sis2000PlanType>('personas');
  const [cproductoQuick, setCproductoQuick] = useState(queryCproducto);
  const [cramoQuick, setCramoQuick] = useState(queryCramo);
  /** Quién ve el plan en mausuplan: lista de productores (por defecto 80080) o todos (all_productor: true). */
  const [productoresSel, setProductoresSel] = useState<ProductoresSelection>(PRODUCTORES_DEFAULT);
  /** Canales alternos (mausuplan centidad C). Solo se muestran y envían si el servidor lo habilita. */
  const [canalesSel, setCanalesSel] = useState<CanalesSelection>(CANALES_DEFAULT);
  const [canalesHabilitados, setCanalesHabilitados] = useState(false);
  const [motivo, setMotivo] = useState('');
  /** Sube al guardar: recarga el historial. */
  const [version, setVersion] = useState(0);
  /** Sube al restaurar: vuelve a leer el plan de Sis2000. */
  const [recargarDatos, setRecargarDatos] = useState(0);
  /** Plan creado en esta pantalla (para mostrar historial y proveedores sin salir). */
  const [creadoId, setCreadoId] = useState<string | null>(null);
  const [cplanQuick, setCplanQuick] = useState('');
  const [cotizando, setCotizando] = useState(false);
  const [cotizacion, setCotizacion] = useState<Sis2000NestRow[] | null>(null);
  const [loadingFrec, setLoadingFrec] = useState(false);
  const [loadingInit, setLoadingInit] = useState(!isEdit);
  const [saving, setSaving] = useState(false);
  const [errorCampoJson, setErrorCampoJson] = useState<string | null>(null);
  const cambios = useCambiosSinGuardar(jsonText, !loadingInit);
  const { dialogo: dialogoSalida, permitirSalida } = useAvisoSinGuardar(cambios.sucio);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [monedas, setMonedas] = useState<Array<Record<string, unknown>>>([]);

  const applyTemplate = useCallback(
    (opts?: {
      type?: Sis2000PlanType;
      cramo?: number;
      cproducto?: string;
      cproductor?: number;
      preserveCplan?: string;
    }) => {
      const type = opts?.type ?? planType;
      const prod = productoresToPayloadFields(productoresSel);
      const payload = defaultPlanPayload({
        type,
        cramo: opts?.cramo ?? (Number(cramoQuick) || undefined),
        cproducto: opts?.cproducto ?? cproductoQuick,
        cproductor: opts?.cproductor,
        productores: prod.productores,
        all_productor: prod.all_productor,
        cplan: opts?.preserveCplan ?? cplanQuick,
      });
      setJsonText(
        JSON.stringify(canalesHabilitados ? { ...payload, ...canalesToPayloadFields(canalesSel) } : payload, null, 2),
      );
    },
    [planType, cramoQuick, cproductoQuick, cplanQuick, productoresSel, canalesSel, canalesHabilitados],
  );

  useEffect(() => {
    void api.listSis2000CatalogMonedas().then(setMonedas).catch(() => undefined);
    void api
      .getSis2000Funciones()
      .then((f) => setCanalesHabilitados(f.canalesEnPlan === true))
      .catch(() => setCanalesHabilitados(false));
  }, []);

  useEffect(() => {
    if (isEdit) return;

    setLoadingInit(true);
    setError(null);
    void (async () => {
      try {
        let cramo = Number(queryCramo) || undefined;
        const cproducto = queryCproducto;
        if (queryCproducto) {
          try {
            const product = await api.getSis2000Product(queryCproducto);
            if (product.cramo != null) cramo = Number(product.cramo);
          } catch {
            /* usar cramo de query o default */
          }
        }
        const type: Sis2000PlanType = queryType === 'cosas' ? 'cosas' : 'personas';
        setCproductoQuick(cproducto);
        setCramoQuick(cramo ? String(cramo) : '');
        setPlanType(type);
        const payload = defaultPlanPayload({
          type,
          cramo,
          cproducto,
          cproductor: SIS2000_DEFAULT_PRODUCTOR,
        });
        setJsonText(JSON.stringify(payload, null, 2));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error al inicializar plantilla');
      } finally {
        setLoadingInit(false);
      }
    })();
  }, [isEdit, queryCproducto, queryCramo, queryType]);

  useEffect(() => {
    if (!isEdit || !id) return;
    setError(null);
    void (async () => {
      try {
        const plans = await api.listSis2000MasterPlans();
        const [cramoPart, ...planParts] = id.split('-');
        const cplanPart = planParts.join('-');
        const match = plans.find(
          (p) =>
            String(p.cramo ?? '') === cramoPart &&
            String(p.cplan ?? '').trim() === cplanPart.trim(),
        );
        if (!match) {
          setError(`Plan ${id} no encontrado en catálogo maestro`);
          return;
        }
        setCplanQuick(String(match.cplan ?? ''));
        setCramoQuick(String(match.cramo ?? ''));
        setCproductoQuick(String(match.cproducto ?? '').trim());
        const merged = normalizePlanPayloadForApi({ ...match, operation: 'U' }, 'update');
        setPlanType(inferPlanType(merged));
        setProductoresSel(productoresFromPayload(merged as Record<string, unknown>));
        setCanalesSel(canalesFromPayload(merged as Record<string, unknown>));
        setJsonText(JSON.stringify(merged, null, 2));
        // Productores y canales reales de mausuplan (lectura completa del plan); si falla se queda lo del catálogo.
        try {
          const leido = await api.leerSis2000Plan(id);
          setProductoresSel(productoresFromPayload(leido.plan));
          setCanalesSel(canalesFromPayload(leido.plan));
        } catch {
          /* nest-api sin la lectura completa: se usan los datos del catálogo */
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error al cargar plan');
      }
    })();
  }, [id, isEdit, recargarDatos]);

  function mergeQuickFieldsIntoJson() {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      parsed.type = planType;
      parsed.cproducto = cproductoQuick.trim();
      parsed.cramo = Number(cramoQuick) || 0;
      parsed.cplan = cplanQuick.trim();
      const prod = productoresToPayloadFields(productoresSel);
      if (prod.all_productor) {
        parsed.all_productor = true;
        parsed.productores = [];
      } else if (prod.productores.length) {
        parsed.all_productor = false;
        parsed.all_canal = false;
        parsed.productores = prod.productores;
      }
      if (canalesHabilitados) Object.assign(parsed, canalesToPayloadFields(canalesSel));
      const normalized = normalizePlanPayloadForApi(parsed, isEdit ? 'update' : 'create');
      setJsonText(JSON.stringify(normalized, null, 2));
      setSuccess('Campos rápidos aplicados al JSON');
    } catch {
      setError('JSON inválido — corrige el texto antes de aplicar campos');
    }
  }

  async function loadFrecuencias() {
    setLoadingFrec(true);
    setError(null);
    try {
      const rows = await api.listSis2000PlanFrecuencias(
        cplanQuick.trim(),
        Number(cramoQuick) || undefined,
      );
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      parsed.frecuencias = rows.map((r) => ({
        ifrecuencia: String(r.ifrecuencia ?? r.cfre ?? ''),
        xfrecuencia: String(r.xfrecuencia ?? r.xfre ?? ''),
        ndias: Number(r.ndias ?? r.ndia ?? 0) || undefined,
      }));
      setJsonText(JSON.stringify(parsed, null, 2));
      setSuccess(`Frecuencias cargadas (${rows.length}) desde valrep/frecuencia`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar frecuencias');
    } finally {
      setLoadingFrec(false);
    }
  }

  /** Al salir del JSON: sintaxis y las mismas reglas del plan que al guardar. */
  function validarJsonAlSalir() {
    const sintaxis = validarJsonObjeto(jsonText);
    if (sintaxis) return setErrorCampoJson(sintaxis);
    try {
      const payload = normalizePlanPayloadForApi(JSON.parse(jsonText) as Record<string, unknown>, isEdit ? 'update' : 'create');
      const errores = validatePlanPayload(payload);
      setErrorCampoJson(errores.length ? errores.join(' ') : null);
    } catch (e) {
      setErrorCampoJson(e instanceof Error ? e.message : 'No se pudo revisar el plan.');
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const raw = JSON.parse(jsonText) as Record<string, unknown>;
      // Los canales elegidos en el selector van siempre (sin tener que «Aplicar campos al JSON»).
      if (canalesHabilitados) Object.assign(raw, canalesToPayloadFields(canalesSel));
      const payload = normalizePlanPayloadForApi(raw, isEdit ? 'update' : 'create');
      const errores = validatePlanPayload(payload);
      if (errores.length) {
        setError(errores.join(' '));
        return;
      }
      const cuerpo = { ...payload, motivoCambio: motivo || undefined };
      if (isEdit && id) {
        await api.updateSis2000MasterPlan(id, cuerpo);
        setSuccess(`Plan ${id} actualizado (visibilidad productor incluida; lo anterior quedó en el historial)`);
      } else {
        await api.createSis2000MasterPlan(cuerpo);
        setSuccess(`Plan ${String(payload.cplan)} creado en Sis2000. Puedes cotizarlo y asignarle proveedores antes de salir.`);
        setCplanQuick(String(payload.cplan));
        setCramoQuick(String(payload.cramo));
        setCreadoId(sis2000PlanMasterId(Number(payload.cramo), String(payload.cplan)));
      }
      setMotivo('');
      setVersion((v) => v + 1);
      cambios.marcarGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar plan');
    } finally {
      setSaving(false);
    }
  }

  /**
   * Cosas: spCalculoRiesgoGeneral con suma y prima de maplantar. Personas: spCalculoPer con el primer parentesco del
   * JSON. En ambos la tasa (ptasamon) la lee nest-api de mamonedas.
   */
  async function cotizar() {
    setCotizando(true);
    setError(null);
    setCotizacion(null);
    try {
      let personas: { cparen: number; nedad: number } | undefined;
      if (planType === 'personas') {
        let coberturas: unknown = null;
        try {
          coberturas = (JSON.parse(jsonText) as { coberturas?: unknown }).coberturas;
        } catch {
          coberturas = null;
        }
        personas = parentescoParaCotizar(coberturas) ?? undefined;
        if (!personas) {
          setError('Para cotizar un plan de personas el JSON debe tener al menos una cobertura con parentescos.');
          return;
        }
      }
      const rows = await api.cotizarSis2000Plan(Number(cramoQuick), cplanQuick.trim(), 'A', personas);
      if (!rows.length) {
        setError('La cotización no devolvió coberturas: revisa que el plan exista y tenga suma y prima.');
        return;
      }
      setCotizacion(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cotizar plan');
    } finally {
      setCotizando(false);
    }
  }

  /** "cramo-cplan" del plan que ya existe en Sis2000 (editando o recién creado aquí). */
  const planId = isEdit && id ? id : creadoId;

  /** Coberturas y moneda del JSON del plan (para el tipo de emisión «Cobro por días»). */
  const datosJson = useMemo(() => {
    try {
      const p = JSON.parse(jsonText) as { cmoneda?: unknown; coberturas?: unknown };
      const coberturas = (Array.isArray(p.coberturas) ? (p.coberturas as Array<Record<string, unknown>>) : [])
        .map((c) => ({
          ccobertura: String(c?.ccobertura ?? c?.ccober ?? '').trim(),
          nombre: String(c?.xcobertura ?? c?.xdescripcion_l ?? c?.xdescripcion ?? '').trim(),
        }))
        .filter((c) => c.ccobertura);
      return { coberturas, cmoneda: String(p.cmoneda ?? '').trim() || '$' };
    } catch {
      return { coberturas: [] as Array<{ ccobertura: string; nombre: string }>, cmoneda: '$' };
    }
  }, [jsonText]);

  const totalCotizacion = (campo: string) =>
    (cotizacion ?? []).reduce((s, r) => s + (Number(r[campo]) || 0), 0);

  return (
    <AppShell title={isEdit ? 'Editar plan Sis2000' : 'Nuevo plan Sis2000'}>
      {dialogoSalida}
      <Link
        to="/sis2000/plans"
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Planes maestro
      </Link>

      <BandaPagina className="mb-4">
        <h1 className="text-lg font-bold">
          {isEdit ? `Editar plan ${id} (modo avanzado, JSON)` : 'Crear plan maestro (modo avanzado, JSON)'}
        </h1>
      </BandaPagina>
      <Alert variant="info" className="mb-3">
        {isEdit && id ? (
          <>
            Para cambiar datos, montos o agregar coberturas sin escribir JSON usa el{' '}
            <Link to={`/sis2000/plans/${encodeURIComponent(id)}/edit`} className="font-semibold underline">
              formulario guiado
            </Link>
            . Este editor queda para casos que el formulario no cubre.
          </>
        ) : (
          <>
            Para crear un plan sin escribir JSON usa{' '}
            <Link to="/sis2000/combos" className="font-semibold underline">
              Combos de coberturas
            </Link>
            . Este editor queda para casos que el formulario no cubre.
          </>
        )}
      </Alert>
      <AyudaPaso seccion="plan" className="mb-3" />
      <p className="mb-1 text-xs text-muted-foreground">
        Graba el plan en Sis2000 junto con la lista de productores y canales que pueden ofrecerlo.
      </p>
      <p className="mb-4 text-xs text-amber-800 dark:text-amber-200">
        Indica los productores que pueden ofrecer el plan (o <code>all_productor: true</code> para todos). En planes de
        cosas cada cobertura lleva prima fija (<code>mprima</code>, monto) o tasa (<code>pprima</code>, % sobre la suma
        asegurada), nunca las dos; si su suma se calcula al emitir, agrega <code>&quot;suma_calculada&quot;: true</code> a
        la cobertura y deja suma, prima y tasa en 0. Solo cambia el catálogo: no emite pólizas.
      </p>

      {error && <Alert variant="error" className="mb-3">{error}</Alert>}
      {success && <Alert variant="success" className="mb-3">{success}</Alert>}

      <div className="mb-4 grid gap-3 rounded-lg border border-border/50 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <div className="flex items-center gap-1.5">
            <Label>Tipo de plan</Label>
            <InfoTip text={'Personas (vida, salud, funerario…): el precio sale de una tabla por edad para cada parentesco asegurado. Cosas (automóvil, patrimoniales…): cada cobertura lleva suma asegurada y una prima fija o una tasa. Según el tipo se llenan tablas distintas de Sis2000.\nEn Sis2000: maplanes_per (personas) · maplanes (cosas)'} />
          </div>
          <Select value={planType} onValueChange={(v) => setPlanType(v as Sis2000PlanType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="personas">personas</SelectItem>
              <SelectItem value="cosas">cosas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor="cproducto-q">Producto (cproducto)</Label>
            <InfoTip text={'Producto de Sis2000 al que pertenece el plan; de él salen el ramo y qué intermediarios lo usan. Debe tener 6 caracteres o menos para que el plan se pueda grabar. Ejemplo: RCG01.\nEn Sis2000: maplanes.cproducto'} />
          </div>
          <Input
            id="cproducto-q"
            value={cproductoQuick}
            onChange={(e) => setCproductoQuick(e.target.value)}
          />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor="cramo-q">Ramo (cramo)</Label>
            <InfoTip text={'Ramo del plan. Las coberturas, tarifas y comisiones que uses deben existir en este ramo. Ejemplo: 18 (automóvil).\nEn Sis2000: maplanes.cramo'} />
          </div>
          <Input id="cramo-q" value={cramoQuick} onChange={(e) => setCramoQuick(e.target.value)} />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor="cplan-q">Código de plan (cplan)</Label>
            <InfoTip text={'Código del plan (máx. 6). Úsalo único en todo Sis2000, no solo en el ramo: varios cálculos buscan el plan solo por este código y un código repetido en otro ramo puede tomar datos ajenos. Se usa para cotizar, emitir y cargar frecuencias.\nEn Sis2000: maplanes.cplan'} />
          </div>
          <Input
            id="cplan-q"
            value={cplanQuick}
            onChange={(e) => setCplanQuick(e.target.value)}
            placeholder="T908V5"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <div className="flex items-center gap-1.5">
            <Label>Productores que pueden vender el plan</Label>
            <InfoTip text={'Productores que podrán ofrecer el plan al emitir; por defecto 80080. «Todos» lo habilita para cualquier productor, sin listar códigos. Se pasa al JSON con «Aplicar campos al JSON» o «Plantilla completa».\nEn Sis2000: mausuplan (entidad P)'} />
          </div>
          <ProductoresSelector idPrefix="plan-prod" value={productoresSel} onChange={setProductoresSel} />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <div className="flex items-center gap-1.5">
            <Label>Canales alternos que pueden vender el plan</Label>
            <InfoTip text={'Canales alternos (aliados comerciales) que también podrán ofrecer el plan. «Todos» lo habilita para cualquier canal, sin listar códigos. Sin canales, solo lo ofrecen los productores. Desde aquí solo se agregan; para quitar uno usa «Quién lo vende» en la ficha del plan.\nEn Sis2000: mausuplan (entidad C)'} />
          </div>
          <CanalesSelector
            idPrefix="plan-canal"
            value={canalesSel}
            onChange={setCanalesSel}
            deshabilitado={!canalesHabilitados}
          />
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="button" variant="outline" size="sm" onClick={() => applyTemplate()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Plantilla completa
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={mergeQuickFieldsIntoJson}>
            Aplicar campos al JSON
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadFrecuencias}
            disabled={loadingFrec}
          >
            Cargar frecuencias valrep
          </Button>
          <InfoTip className="self-center" text="Plantilla completa: rehace el JSON desde cero con los campos de arriba (pierdes lo que hayas editado a mano). Aplicar campos: copia los campos de arriba al JSON actual sin borrar lo demás. Cargar frecuencias: trae de Sis2000 las formas de pago del plan (A anual, S semestral, T trimestral, M mensual…)." />
        </div>
      </div>

      {monedas.length > 0 && (
        <p className="mb-2 text-xs text-muted-foreground">
          Monedas: {monedas.slice(0, 6).map((m) => String(m.cmoneda ?? m.codigo ?? '')).join(', ')}
          {monedas.length > 6 ? '…' : ''}
        </p>
      )}

      {loadingInit ? (
        <div className="mb-4 min-h-[420px] animate-pulse rounded-lg bg-muted/60" />
      ) : (
        <textarea
          className="mb-4 min-h-[420px] w-full rounded-lg border border-border bg-background p-3 font-mono text-xs"
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            if (errorCampoJson) setErrorCampoJson(null);
          }}
          onBlur={validarJsonAlSalir}
          aria-invalid={errorCampoJson ? true : undefined}
          spellCheck={false}
        />
      )}
      {errorCampoJson && (
        <p role="alert" className="-mt-3 mb-4 text-xs font-semibold text-rose-600">
          {errorCampoJson}
        </p>
      )}

      <div className="mb-3 max-w-xl">
        <Label htmlFor="plan-motivo">Motivo del cambio (opcional, queda en el historial)</Label>
        <Input id="plan-motivo" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void permitirSalida(save)} disabled={saving || loadingInit}>
          <Save className="h-4 w-4" />
          {saving ? 'Guardando…' : isEdit ? 'Actualizar plan' : 'Crear plan'}
        </Button>
        {(planType === 'cosas' || planType === 'personas') && (
          <Button
            type="button"
            variant="outline"
            onClick={cotizar}
            disabled={cotizando || !cplanQuick.trim() || !(Number(cramoQuick) > 0)}
          >
            <Calculator className="h-4 w-4" />
            {cotizando ? 'Cotizando…' : 'Cotizar plan'}
          </Button>
        )}
      </div>

      {cotizacion && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-border/50">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2">Cobertura</th>
                <th className="p-2 text-right">Suma asegurada</th>
                <th className="p-2 text-right">Prima</th>
                <th className="p-2 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody>
              {cotizacion.map((r) => (
                <tr key={String(r.ccober)} className="border-t border-border/50">
                  <td className="p-2">{String(r.ccober ?? '').trim()} · {String(r.xcobertura ?? '').trim()}</td>
                  <td className="p-2 text-right">{Number(r.msumaasegext ?? 0).toLocaleString('es-VE')}</td>
                  <td className="p-2 text-right">{Number(r.mprimaext ?? 0).toLocaleString('es-VE')}</td>
                  <td className="p-2 text-right">{Number(r.mcomisionext ?? 0).toLocaleString('es-VE')}</td>
                </tr>
              ))}
              <tr className="border-t border-border font-semibold">
                <td className="p-2">Total (moneda del plan)</td>
                <td className="p-2" />
                <td className="p-2 text-right">{totalCotizacion('mprimaext').toLocaleString('es-VE')}</td>
                <td className="p-2 text-right">{totalCotizacion('mcomisionext').toLocaleString('es-VE')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Visible también antes de crear el plan: lo elegido queda pendiente y se agrega al crearlo. */}
      <ProveedoresPlanPanel planId={planId} monedaPlan={datosJson.cmoneda} onCambio={() => setVersion((v) => v + 1)} />
      <CobroDiasPanel planId={planId} coberturas={datosJson.coberturas} cmonedaDefault={datosJson.cmoneda} />
      {planId && (
        <>
          <HistorialPanel
            entidad="PLAN"
            clave={claveHistorial.plan(planId.split('-')[0], planId.split('-').slice(1).join('-'))}
            recargar={version}
            onRestaurado={() => {
              cambios.adoptarProximoCambio();
              setRecargarDatos((n) => n + 1);
            }}
          />
          <HistorialPanel
            titulo="Historial de proveedores"
            entidad="PLAN_PROVEEDORES"
            clave={claveHistorial.plan(planId.split('-')[0], planId.split('-').slice(1).join('-'))}
            recargar={version}
          />
        </>
      )}
    </AppShell>
  );
}
