# Inventario del configurador (rediseño con ayuda por paso)

Lista de verificación del skill `/design` (paso 1 y paso 3). Rama `feat/configurador-diseno-ayudas`, solo `frontend/`.
No se tocaron llamadas a la API, parámetros de URL ni lógica de negocio. «Dónde quedó» = estado después del cambio.

## 1. Pantallas, pestañas, URL y acciones

| Pantalla | Ruta y parámetros | Pestañas / pasos | Acciones | Vacío / error / solo lectura | Dónde quedó |
|---|---|---|---|---|---|
| Catálogo de productos (`Sis2000CatalogPage`) | `/sis2000` | — | Nuevo producto, ver planes, coberturas del ramo | «Sin productos en el catálogo» | Sin cambios de función; estilo Moderna |
| Producto (`Sis2000ProductPage`) | `/sis2000/new`, `/sis2000/:cproducto` | — | Crear y editar producto | Errores de formulario | Sin cambios |
| Ramos (`Sis2000RamosPage`) | `/sis2000/ramos` | — | Filtro, enlaces a Combos y Planes con `?cramo=` | «No hay ramos con ese filtro», chip Inactivo / Sin planes | Sin cambios |
| Planes maestro (`Sis2000MasterPlansPage`) | `/sis2000/plans?cramo=` (por defecto 18) | — | Filtro de ramo, tabla con encabezado fijo, ficha del plan, crear | «No hay planes en el ramo …» con guía | Sin cambios |
| Asistente de planes (`Sis2000ComboPage`, crear `/sis2000/combos?cramo=`, editar `/sis2000/plans/:id/edit`) | `cramo`, borrador en el navegador | 5 pasos: Producto, Coberturas, Tarifas y tasas, Datos del plan, Revisar y confirmar; luego pasos «Completar el plan» (secciones del ramo) | Crear plan, guardar cambios, empezar de cero, Ctrl+K, guía, resumen/checklist, estimado de prima (auto) | Aviso de borrador recuperado, faltantes con enlace, ramos de solo lectura | **Ayuda por paso** al inicio de cada paso y **línea de estado** al final (`AyudaPaso`, `LineaEstadoPaso`) |
| Ficha del plan (`Sis2000PlanFichaPage`) | `/sis2000/plans/:id/configurar?seccion=&asistente=1` | Una pestaña por sección que declara `GET ramos/:cramo → secciones`; con `asistente=1` barra de pasos | Asistente de planes, Modo avanzado (JSON), Seguir paso a paso / Ver como ficha, Atrás/Siguiente | Errores de plan y ramo, fianzas = solo lectura, avisos del ramo | **Ayuda por paso** reemplaza la línea «En Sis2000» (la tabla sigue en el (i) y en «En el SIS»); pestañas con `role=tablist/tab/tabpanel`, flechas, Inicio/Fin y objetivos de 44 px |
| Editor JSON del plan (`Sis2000PlanFormPage`, `/sis2000/plans/new`, `/:id/json`) | `id` | — | Crear/editar plan en JSON, cotizar de prueba, historial | Errores, éxito | Ayuda de «Datos del plan» agregada |
| Coberturas del ramo (`Sis2000RamoCoveragesPage`, `CoberturaFormPage`) | `/sis2000/ramo/:cramo/coberturas[/new|/:ccobertura/edit]` | — | Crear y editar cobertura | «Crea la primera cobertura…» | Sin cambios |
| Tarifas de la cobertura (`Sis2000TarifasPage`, `TarifaFormPage`) | `/…/coberturas/:ccobertura/tarifas[/new|/:ctarifa/edit]` | — | Crear y editar tarifa | «Sin una tarifa vigente…» | Sin cambios |
| Tasas con vigencia (`Sis2000TarifaDetallePage`, `TarifaDetalleFormPage`) | `/…/tarifas/:ctarifa/detalles[/new]` | — | Crear tasa nueva con fecha; historial | «Sin un detalle vigente…» | Sin cambios |

## 2. Secciones de la ficha / pasos de «completar el plan»

Cada una ahora lleva `AyudaPaso` (qué es, cómo se llena, si queda vacío o mal, ejemplo, «En el SIS», términos con (i)). Los datos viven en `frontend/src/lib/configurador.ts` (`AYUDAS_SECCION` + `GUIA_PASO` + `GLOSARIO`). Línea de estado: `LineaEstadoPaso`.

| Sección (id) | En el SIS | Línea de estado | Crear | Editar | Desactivar / reactivar |
|---|---|---|---|---|---|
| producto | — | revisión (completar) | Asistente | `ProductoForm` | **Hueco**: no hay baja de producto; `api.ts` no expone endpoint |
| plan | MAMPLANES / MAMPLANES_P | revisión | Asistente | `PlanCabeceraForm` (PATCH) | Estado Inactivo en el mismo formulario (desactiva y reactiva) |
| coberturas | — | N coberturas (ficha) / revisión | Agregar | Editar | Dar de baja. **Hueco**: sin botón para reactivar una cobertura de baja; `api.ts` solo tiene `…/baja` |
| tarifas | MAMRACOTA | N coberturas / revisión | Enlaces a tarifas y tasas del ramo | Tasas con vigencia | **Hueco**: sin baja de tarifa; se reemplaza por una tasa nueva |
| deducibles | — | N coberturas / revisión | — (se editan por cobertura) | `editarSis2000DeducibleCoberturaPlan` | No aplica |
| frecuencias | MAMPLANES_FREC | revisión | Agregar | Editar | Inactivar / Activar (existe) |
| quien-vende / canales | MAMUSUPL | revisión | Agregar | — | Quitar (por selección y por código) |
| comisiones | MAMARANC | N coberturas / revisión | Agregar | **Hueco**: sin editar (se da de baja y se agrega otra) | Dar de baja. **Hueco**: sin reactivar |
| tipos-uso | MAMTIPOS, MAMCATEV, MAMCATIP | revisión | Guardar fila (upsert) | Guardar | **Hueco**: sin baja (`api.ts` solo tiene `guardarSis2000TipoUso`) |
| tarifas-exceso | — | revisión | Crear | Editar | Activar / desactivar (existe) |
| tasas-antiguedad | — | N coberturas / revisión | Guardar tramos | Guardar | No aplica (reemplazo de tramos) |
| tasa-casco | MAMTARIFA_CASCO | revisión | Propuesta de versión | Ajuste / restauración | Cancelar o rechazar la propuesta; publicar con otro usuario |
| tarifa-dias | — | N coberturas / revisión | Guardar | Guardar | Auto configurable: `AutoConfigurable` usa `desactivarSis2000AutoParametro` |
| edades-parentesco | MAMEDADES_P | revisión | Guardar por parentesco | Guardar | **Hueco**: sin baja de fila |
| tablas-edad | MAMTARIFAS_P | revisión | En el asistente (`crearSis2000TablaEdad`) | `reemplazarSis2000TramosEdad` | **Hueco**: sin baja de tabla |
| proveedores | MAMPLPROV_PER | revisión | Agregar | Editar | Dar de baja (existe). **Hueco**: sin reactivar |
| descuentos-recargos | — | revisión | Agregar | Editar | «Quitar (0 %)» |
| condominio | — | revisión | Solo consulta: nest-api responde 501 al escribir | Solo consulta | No aplica |
| tipos-vehiculo | — (no hay pantalla en el SIS) | revisión | Pendiente de la otra rama | Pendiente | Pendiente |
| revision | — | — | — | — | Solo lectura por diseño |

Mancomunado y cobertura padre/hija (de los 7 commits del 120) se conservaron sin cambios.

## 3. Accesibilidad y visual

- Ficha: pestañas con roles ARIA, flechas, Inicio y Fin; foco Azul Señal `#2E6DBF`; altura mínima 44 px.
- Moderna: acento pasa de violeta a Pennsylvania `#0F1A5A` y foco a Azul Señal (`components/ayudas/moderna-diseno.css`; basta quitar ese import del `AyudasProvider` para volver al violeta).
- `AyudaPaso`: botón con `aria-expanded`/`aria-controls`, 44 px, flecha sin animación con `prefers-reduced-motion`; estados con color + ícono + texto.
- Ancho de 360 px: la caja de ayuda es de una columna y el texto se ajusta.
- Formato es-VE: no se agregaron números nuevos; los ejemplos siguen el formato de `AYUDAS_SECCION`.
- Lenguaje: sin la palabra «vendedor» (hay una prueba que lo verifica).

## 4. Pendiente de verificación manual

- Revisar a ojo en navegador cada paso en vista Moderna y Clásica y a 360 px (no se pudo abrir el navegador contra nest-api en esta sesión).
