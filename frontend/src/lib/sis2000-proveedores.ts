/** Proveedores del plan en Sis2000 (maplprov_per). Se asignan al plan y aplican a todas sus coberturas. */

export interface ProveedorCatalogo {
  cci_rif: number;
  cid: string;
  xcliente: string;
  /** Filas de maclient_prov del proveedor (cada una con su cclave_num si la tabla la tiene). */
  claves: Array<Record<string, unknown>>;
}

export interface ProveedorPlan {
  cramo: number;
  cplan: string;
  cci_rif: number;
  cclave_num: number;
  fdesde: string;
  fhasta: string | null;
  itiposerv: number | string | null;
  /** Descripción del servicio en el catálogo (maclient_prov.xdescripcion). */
  xdescripcion_servicio?: string | null;
  mcosto: number | null;
  mcostoext: number | null;
  cmoneda: string | null;
  cid?: string | null;
  xcliente?: string | null;
  vigente: boolean;
}

export interface ProveedoresPlanRespuesta {
  escritura_habilitada: boolean;
  /** Columna de cobertura en maplprov_per; null = la relación es solo por plan. */
  columna_cobertura: string | null;
  proveedores: ProveedorPlan[];
}

export interface ProveedorPlanForm {
  cci_rif: string;
  cclave_num: string;
  fdesde: string;
  fhasta: string;
  itiposerv: string;
  mcostoext: string;
  mcosto: string;
  cmoneda: string;
}

export const PROVEEDOR_FORM_VACIO = (): ProveedorPlanForm => ({
  cci_rif: '',
  cclave_num: '1',
  fdesde: new Date().toISOString().slice(0, 10),
  fhasta: '',
  // Vacío = nest-api toma el tipo de servicio del catálogo del proveedor.
  itiposerv: '',
  mcostoext: '',
  mcosto: '',
  cmoneda: '$',
});

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Errores del formulario de proveedor (vacío = válido). */
export function validarProveedorForm(f: ProveedorPlanForm): string[] {
  const e: string[] = [];
  if (!(Number(f.cci_rif) > 0)) e.push('Elige un proveedor.');
  if (!(Number.isInteger(Number(f.cclave_num)) && Number(f.cclave_num) >= 0)) e.push('Indica la clave del proveedor.');
  if (!FECHA.test(f.fdesde)) e.push('Indica la vigencia desde.');
  if (f.fhasta && !FECHA.test(f.fhasta)) e.push('La vigencia hasta no es una fecha válida.');
  if (f.fhasta && f.fhasta < f.fdesde) e.push('La vigencia hasta es anterior a la vigencia desde.');
  for (const [campo, nombre] of [['mcostoext', 'costo en divisa'], ['mcosto', 'costo en bolívares']] as const) {
    if (f[campo] !== '' && !(Number(f[campo]) >= 0)) e.push(`El ${nombre} debe ser un número mayor o igual a 0.`);
  }
  if (f.cmoneda.trim().length > 4) e.push('La moneda tiene máximo 4 caracteres.');
  return e;
}

/** Cuerpo para agregar un proveedor al plan. */
export function proveedorFormToPayload(f: ProveedorPlanForm): Record<string, unknown> {
  const n = (v: string) => (v.trim() === '' ? undefined : Number(v));
  return {
    cci_rif: Number(f.cci_rif),
    cclave_num: Number(f.cclave_num),
    fdesde: f.fdesde,
    fhasta: f.fhasta || undefined,
    itiposerv: f.itiposerv.trim() || undefined,
    mcostoext: n(f.mcostoext),
    mcosto: n(f.mcosto),
    cmoneda: f.cmoneda.trim() || '$',
  };
}

export function clavesDelProveedor(p: ProveedorCatalogo): number[] {
  const out = p.claves.map((c) => Number(c.cclave_num)).filter((n) => Number.isInteger(n) && n >= 0);
  return [...new Set(out)].sort((a, b) => a - b);
}

// ── Alta de un proveedor en el catálogo de Sis2000 (maclient_prov) ───────────

/** Empresa de maclient (solo los datos que nest-api deja ver). */
export interface ClienteBusqueda {
  cci_rif: number;
  cid: string;
  xcliente: string;
  tipo_documento: string;
  /** false = la empresa existe pero el SIS no la ve como proveedor (nest-api le graba el rol al registrar el servicio). */
  es_proveedor_sis?: boolean;
  /** Avisos que no bloquean (p. ej. el dígito verificador no cuadra). Solo vienen al crear la empresa. */
  advertencias?: string[];
}

/** Tipo de servicio del catálogo de Sis2000 (maserviciosadic). */
export interface TipoServicioCatalogo {
  /** Código numérico (cservicio), como texto. */
  itiposerv: string;
  xdescripcion?: string;
  /** false = no vigente en el SIS: se muestra pero no se puede elegir. */
  activo?: boolean;
  cantidad: number;
}

export interface ProveedorCatalogoCreado {
  cci_rif: number;
  cclave_num: number;
  itiposerv: string;
  xdescripcion: string;
  mcosto: number;
  mcostoext: number;
  cmoneda: string;
  imodalidad: string;
}

export interface AltaProveedorForm {
  cci_rif: string;
  xdescripcion: string;
  /** Código numérico del servicio elegido en el selector (catálogo maserviciosadic). */
  tipo: string;
  mcostoext: string;
  cmoneda: string;
  imodalidad: string;
}

export const ALTA_PROVEEDOR_VACIA = (): AltaProveedorForm => ({
  cci_rif: '',
  xdescripcion: '',
  tipo: '',
  mcostoext: '',
  cmoneda: '$',
  imodalidad: '',
});

/** Tipo de servicio del formulario: el código numérico elegido. */
export const tipoServicioDeAlta = (f: AltaProveedorForm) => f.tipo.trim();

/** Código de maserviciosadic: entero positivo de hasta 11 dígitos. */
const CODIGO_SERVICIO = /^[1-9][0-9]{0,10}$/;

/** RIF/cédula mientras se escribe: letra inicial (V, E, J, G, P, C), dígitos y guiones; máximo 12 caracteres. */
export function limpiarRifEntrada(texto: string): string {
  const t = texto.toUpperCase().replace(/[^VEJGPC0-9\s-]/g, '');
  return t.slice(0, 12);
}

/** Error del RIF a buscar, o null si sirve: J-12345678-9, V-12345678, 123456789 (6 a 10 dígitos). */
export function errorRifBusqueda(texto: string): string | null {
  const t = texto.trim().toUpperCase();
  if (!t) return null;
  const m = t.match(/^([VEJGPC])?[\s-]*(\d+)(?:[\s-]+(\d))?$/);
  if (!m) return 'Formato del RIF: letra y número, por ejemplo J-12345678-9.';
  const digitos = m[2] + (m[3] ?? '');
  if (digitos.length < 6 || digitos.length > 10) return 'El RIF debe tener entre 6 y 10 dígitos.';
  return null;
}

/** Un carácter de código (tipo de servicio, modalidad): letra o número, en mayúscula. */
export const limpiarCodigo1 = (texto: string) => texto.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 1);

/** Errores del formulario de alta (vacío = válido). */
export function validarAltaProveedorForm(f: AltaProveedorForm): string[] {
  const e: string[] = [];
  if (!(Number(f.cci_rif) > 0)) e.push('Busca y elige la empresa por su RIF.');
  const desc = f.xdescripcion.trim();
  if (!desc) e.push('Escribe la descripción del servicio.');
  else if (desc.length > 120) e.push('La descripción no puede pasar de 120 caracteres.');
  if (!CODIGO_SERVICIO.test(tipoServicioDeAlta(f))) e.push('Elige el tipo de servicio de la lista.');
  const costo = f.mcostoext.trim();
  if (costo !== '' && !(Number(costo) >= 0)) e.push('El costo debe ser un número mayor o igual a 0.');
  else if (costo !== '' && !/^\d{1,12}(\.\d{1,2})?$/.test(costo)) e.push('El costo admite hasta 12 dígitos y 2 decimales.');
  if (f.cmoneda.trim().length > 4) e.push('La moneda tiene máximo 4 caracteres.');
  if (f.imodalidad.trim().length > 1) e.push('La modalidad es un solo carácter.');
  return e;
}

/** Cuerpo del alta en el catálogo. */
export function altaProveedorToPayload(f: AltaProveedorForm): Record<string, unknown> {
  return {
    cci_rif: Number(f.cci_rif),
    xdescripcion: f.xdescripcion.trim(),
    itiposerv: tipoServicioDeAlta(f),
    mcostoext: f.mcostoext.trim() === '' ? undefined : Number(f.mcostoext),
    cmoneda: f.cmoneda.trim() || '$',
    imodalidad: f.imodalidad.trim() || undefined,
  };
}

/** El proveedor recién creado como entrada del catálogo, para dejarlo elegido y asociarlo al plan. */
export function catalogoDesdeAlta(cliente: ClienteBusqueda, creado: ProveedorCatalogoCreado): ProveedorCatalogo {
  return {
    cci_rif: cliente.cci_rif,
    cid: cliente.cid,
    xcliente: cliente.xcliente,
    claves: [{ ...creado }],
  };
}

/** Texto en español para los errores del alta (400/409/403) cuando nest-api no trae uno propio. */
export const MSG_ESCRITURA_DESACTIVADA = 'La escritura de proveedores está desactivada en este ambiente.';

export function mensajeAltaProveedor(status: number | undefined, detalle: string, codigo?: string): string {
  // 403 con la bandera apagada: el texto de nest-api habla de variables de entorno, no del usuario.
  if (status === 403 && (codigo === 'ESCRITURA_DESACTIVADA' || /desactivada/i.test(detalle))) return MSG_ESCRITURA_DESACTIVADA;
  if (detalle.trim()) return detalle.trim();
  if (status === 409) return 'Ya existe un proveedor igual para esa empresa.';
  if (status === 400) return 'Revisa los datos: la empresa debe existir como cliente en Sis2000.';
  if (status === 403) return 'No tienes permiso para dar de alta proveedores.';
  return 'No se pudo crear el proveedor en el catálogo.';
}

// ── Crear la empresa como cliente (maclient) desde el alta de proveedor ─────────────────────────────────────

export const TIPOS_DOCUMENTO_EMPRESA = [
  { codigo: 'J', nombre: 'J · Persona jurídica' },
  { codigo: 'G', nombre: 'G · Gobierno' },
] as const;

/** El 409 del alta de cliente significa «ya existe» solo si nest-api lo marca así (o su texto lo dice). */
export const esClienteExistente = (status: number | undefined, codigo: string | undefined, detalle: string) =>
  status === 409 && (codigo === 'CLIENTE_EXISTE' || /ya existe como cliente/i.test(detalle));

const VALOR_LETRA_RIF: Record<string, number> = { V: 1, E: 2, J: 3, P: 4, G: 5 };
const PESOS_RIF = [3, 2, 7, 6, 5, 4, 3, 2];

/** Dígito verificador del RIF (módulo 11 del SENIAT); null si la letra o los 8 dígitos no sirven. */
export function dvRif(letra: string, ocho: string): number | null {
  const v = VALOR_LETRA_RIF[letra.trim().toUpperCase()];
  if (v === undefined || !/^[0-9]{8}$/.test(ocho)) return null;
  const suma = v * 4 + [...ocho].reduce((a, c, i) => a + Number(c) * PESOS_RIF[i], 0);
  const dv = 11 - (suma % 11);
  return dv >= 10 ? 0 : dv;
}

export const MSG_DV_RIF = 'El dígito verificador no coincide; revisa el RIF.';

/** Aviso (no bloquea) si el último dígito del RIF no es el verificador de los 8 anteriores; null si cuadra o no se puede calcular. */
export function advertenciaDvRif(tipo: string, rif: string): string | null {
  const dig = rif.replace(/\D/g, '');
  if (dig.length !== 9) return null;
  const dv = dvRif(tipo, dig.slice(0, 8));
  return dv !== null && dv !== Number(dig[8]) ? MSG_DV_RIF : null;
}

/** Aviso del plan: en el SIS solo se escogen proveedores con la moneda del plan (todas las variantes de Bs cuentan igual). */
export function avisoMonedaProveedor(monedaProveedor: string | null | undefined, monedaPlan: string | null | undefined): string | null {
  const a = String(monedaProveedor ?? '').trim();
  const b = String(monedaPlan ?? '').trim();
  if (!a || !b) return null;
  const local = (m: string) => /^bs/i.test(m);
  if ((local(a) && local(b)) || a.toUpperCase() === b.toUpperCase()) return null;
  return `Este proveedor cobra en ${a}; el plan está en ${b}. En el SIS no aparecería en este plan.`;
}

export interface AltaClienteForm {
  tipo_documento: string;
  rif: string;
  xcliente: string;
  xcorreo: string;
  xtelefono: string;
  cestado: string;
  cciudad: string;
  xdireccion: string;
}

export const ALTA_CLIENTE_VACIA: AltaClienteForm = {
  tipo_documento: 'J', rif: '', xcliente: '', xcorreo: '', xtelefono: '', cestado: '', cciudad: '', xdireccion: '',
};

/** Prellena el formulario con el RIF que se buscó (J-12345678-9): letra J/G (J si no trae otra) y número. */
export function altaClienteDesdeBusqueda(rifBuscado: string): AltaClienteForm {
  const t = rifBuscado.trim().toUpperCase();
  const letra = t.match(/^[A-Z]/)?.[0] ?? '';
  const digitos = t.replace(/\D/g, '');
  return { ...ALTA_CLIENTE_VACIA, tipo_documento: ['J', 'G'].includes(letra) ? letra : 'J', rif: digitos };
}

/** Errores del formulario de cliente (vacío = válido). Mismo criterio de RIF que la búsqueda. */
export function validarAltaClienteForm(f: AltaClienteForm): string[] {
  const e: string[] = [];
  if (!['J', 'G'].includes(f.tipo_documento)) e.push('Elige el tipo de documento: J o G.');
  if (!f.rif.trim()) e.push('Escribe el número de RIF, con el dígito verificador.');
  else if (!/^[0-9]{9}$/.test(f.rif.trim())) e.push('El RIF debe tener 9 dígitos: 8 del número más el dígito verificador.');
  const nombre = f.xcliente.trim();
  if (!nombre) e.push('Escribe la razón social.');
  else if (nombre.length > 250) e.push('La razón social no puede pasar de 250 caracteres.');
  const correo = f.xcorreo.trim();
  // Correo, teléfono, estado, ciudad y dirección son opcionales (el SP solo los graba si vienen); si vienen, se validan.
  if (correo && (correo.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))) e.push('El correo no es válido.');
  const tel = f.xtelefono.replace(/\D/g, '');
  if (tel && (tel.length < 10 || tel.length > 11)) e.push('El teléfono debe tener 10 u 11 dígitos.');
  if (f.xdireccion.trim().length > 250) e.push('La dirección no puede pasar de 250 caracteres.');
  if (!f.xdireccion.trim() && (f.cestado || f.cciudad)) e.push('Para guardar estado y ciudad escribe también la dirección.');
  return e;
}

/** Cuerpo del POST de clientes (solo lo que tiene valor). */
export function altaClienteToPayload(f: AltaClienteForm): Record<string, unknown> {
  const p: Record<string, unknown> = {
    tipo_documento: f.tipo_documento,
    rif: f.rif.replace(/\D/g, ''),
    xcliente: f.xcliente.trim(),
  };
  if (f.xcorreo.trim()) p.xcorreo = f.xcorreo.trim();
  const tel = f.xtelefono.replace(/\D/g, '');
  if (tel) p.xtelefono = tel;
  if (f.cestado) p.cestado = Number(f.cestado);
  if (f.cciudad) p.cciudad = Number(f.cciudad);
  if (f.xdireccion.trim()) p.xdireccion = f.xdireccion.trim();
  return p;
}

/** La respuesta del alta de cliente ya es la fila de búsqueda; si no trae tipo, se usa el elegido. */
export function clienteCreadoABusqueda(r: Partial<ClienteBusqueda>, f: AltaClienteForm): ClienteBusqueda {
  return {
    cci_rif: Number(r.cci_rif),
    cid: String(r.cid ?? '').trim(),
    xcliente: String(r.xcliente ?? f.xcliente).trim(),
    tipo_documento: String(r.tipo_documento ?? f.tipo_documento).trim() || f.tipo_documento,
    ...(r.es_proveedor_sis !== undefined ? { es_proveedor_sis: r.es_proveedor_sis } : {}),
    ...(Array.isArray(r.advertencias) && r.advertencias.length ? { advertencias: r.advertencias.map(String) } : {}),
  };
}

export interface OpcionGeo {
  codigo: number;
  nombre: string;
}
