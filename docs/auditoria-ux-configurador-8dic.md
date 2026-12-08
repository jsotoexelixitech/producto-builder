# Auditoría de UX del configurador (Combos de coberturas) — 8-dic-2026

Rama `feat/configurador-diseno-ayudas`, solo `frontend/`. Reglas: skill `design` (manda), `frontend-design` (jerarquía y texto), `web-design-guidelines` (auditoría), `vercel-react-best-practices` (solo lo aplicable a Vite).
Formato: `archivo:línea — problema — arreglo`. Las líneas son las del código **antes** de esta pasada. Estado: **[x] hecho** · **[ ] pendiente**.

## P1 — Accesibilidad y flujo (alto valor)

- [x] `Sis2000ComboPage.tsx:1807` (`irAPaso`) — al cambiar de paso el foco se quedaba en el botón y el lector no decía nada — se anuncia «Paso N de M: título» (`aria-live`) y el foco pasa al contenido del paso.
- [x] `Sis2000ComboPage.tsx:1830` (`siguiente`) — con datos pendientes solo salía un aviso abajo — ahora el foco va al primer campo que falta (`irACampoDelPaso`); si el pendiente no tiene campo, el foco va al aviso.
- [x] `Sis2000ComboPage.tsx:1855` (`pedirConfirmacion`) — «Guardar» con faltas cambiaba de paso sin llevar al campo — lleva el foco al primer campo pendiente.
- [x] `AsistentePasos.tsx:128` (`NavegacionPasos`) — el aviso decía «Para seguir te falta:» sin cuántos ni cómo corregir — «Faltan 3 datos por completar. Pulsa un dato para ir a corregirlo:».
- [x] `RailPasos.tsx:44` — sin teclado entre pasos (cada botón era un Tab) — flechas, Inicio y Fin mueven el foco entre pasos habilitados; los bloqueados se saltan (`destinoRail`).
- [x] `alert.tsx:25` — alertas de éxito/info sin `role`; íconos sin `aria-hidden` — `role="status"` (éxito, info) y `role="alert"` (advertencia); íconos decorativos ocultos. También en `errores.tsx:111`.
- [x] `Sis2000ComboPage.tsx:2876` — buscador de coberturas sin etiqueta (solo placeholder) — `aria-label="Buscar cobertura por nombre"`.
- [x] `Sis2000ComboPage.tsx:2962,3107,3396,4193` y `TablaEditable.tsx:79-88` — `<th>` sin `scope` — `scope="col"`.
- [ ] `TablaEditable.tsx:111` — inputs de 36 px de alto (`h-9`) en la Clásica — la Moderna ya fuerza 44 px; en Clásica queda igual por la regla «la Clásica se ve como antes».
- [ ] `ComboPage` (varios `<Input>` de `FormField`) — falta `autoComplete="off"` y `name` en inputs sin etiqueta propia — tocar `FormField`/`Input` afecta a todo el sitio; se propone aparte.
- [ ] `Sis2000ComboPage` — avisar al salir con cambios sin guardar (`beforeunload`): existe borrador local, pero no hay aviso de salida — cambia comportamiento; decide el usuario.

## P2 — Jerarquía del paso

- [x] `AsistentePasos.tsx:128` — «Atrás / Siguiente / Guardar» quedaban al final del contenido, fuera de vista en pasos largos (Coberturas, Tarifas) — en Moderna la barra queda fija abajo (`.cb-nav-pasos`, `moderna-diseno.css`); un solo botón primario por paso (Siguiente o Guardar), el resto en contorno.
- [x] `moderna-diseno.css` — el foco que salta a un campo podía quedar tapado por la barra fija — `scroll-margin-bottom: 7rem` y botones de 44 px en la barra.
- [x] Consistencia de verbos — «Crear plan en Sis2000 / Guardar cambios» → diálogo «¿Crear el plan…?» «Sí, crear el plan» → resultado «Plan creado»; igual para «Guardar cambios» → «Cambios guardados». Verificado: ya coinciden, no se cambió texto.
- [ ] `Sis2000ComboPage.tsx:4374` (`Tu plan`) y `PanelAyudas` — dos resúmenes de lo mismo (tarjeta y panel) en Moderna — reubicar/fusionar; es decisión de producto.

## P3 — Carga, vacío y error

- [x] `Sis2000ComboPage.tsx:2951` — bloque gris sin texto al leer coberturas — en Moderna usa `CargandoModerna` (esqueleto con texto y `role="status"`); la Clásica conserva el bloque.
- [x] `Sis2000ComboPage.tsx:2939` — `transition-all` en la barra de tarifas — `transition-[width]`.
- [ ] `CompletarPlan.tsx:150` — «Leyendo el plan…» es un párrafo sin esqueleto — cambiar por `CargandoModerna`; requiere probar con el plan real.
- [ ] Estados vacíos de paneles de `SeccionPlan` — varios dicen solo «Sin …»; revisar uno por uno con el texto de `AyudasSeccion`.

## P4 — Datos, números y tablas

- [x] `Sis2000ComboPage.tsx:4205-4214` — la cotización de prueba mostraba montos sin decimales fijos (`toLocaleString('es-VE')`: 1.234,5) — `montoVE()` da siempre dos decimales (1.234,50) con cifras tabulares.
- [x] `Sis2000ComboPage.tsx:2985` — tabla de coberturas sin control de densidad — selector «Cómoda / Compacta» (solo Moderna, recuerda la elección en `ipb:densidad-coberturas`); la cabecera ya era fija (`tabla-cabecera-fija`).
- [x] `moderna-diseno.css` — texto atenuado con contraste bajo (`text-slate-400/500` sobre blanco) en el contenido de Moderna — se lleva a `#5E6275` (AA).
- [ ] Tabla de tarifas (paso 3, `Sis2000ComboPage.tsx:3107`) — el scroll horizontal oculta la columna de la cobertura — fijar la primera columna; se deja pendiente para probarla con 30+ coberturas.
- [ ] `Sis2000ComboPage.tsx:3000+` — lista de coberturas sin virtualizar (ramos con >50 filas) — `content-visibility: auto` en filas; medir primero.

## P5 — React (Vite)

- [ ] `Sis2000ComboPage.tsx` (4.500 líneas, ~100 `useState`) — cualquier tecla re-renderiza todo el asistente — dividir por paso con `memo` y estado local; es un refactor grande, fuera de esta pasada.
- [ ] `import { animate } from 'motion'` en `PasoAnimado.tsx:2` — entra en el bundle principal — `import()` perezoso al primer cambio de paso (ahorro pequeño).

## Plan visual (pasada 1 de `frontend-design`)

**Tokens (solo marca).** Pennsylvania `#0F1A5A` (acción principal, paso actual) · tinta `#091133` (texto) · Azul Señal `#2E6DBF` (foco, enlaces) · fondo `#F4F5F8` · superficie `#FFFFFF` · línea `#E3E5EC` · atenuado `#5E6275`. Estados: verde hecho, ámbar falta, rojo error, siempre color + ícono + texto. Poppins, base 14 px, títulos 600, cifras con `tabular-nums`. Radios 10–14 px en tarjetas, 8 px en controles. Una sola elevación para tarjetas y otra para la barra fija.

**Jerarquía.** Lo urgente primero: lo que falta del paso va pegado a la barra de acciones, no en un panel aparte. Una sola acción principal por paso; «Atrás» y las demás van en contorno.

**Wireframe del paso tipo (≥ 1024 px).**

```
┌─ Pasos ──────────┐ ┌─ Paso 2 de 5 · Coberturas ───────────────────┐ ┌─ Tu plan ─────┐
│ Crear el plan    │ │ Ayuda de este paso  [▾]                      │ │ Producto      │
│ ✓ 1 Producto     │ │ ───────────────────────────────────────────  │ │ Coberturas 6  │
│ ● 2 Coberturas   │ │ [Buscar…] ☐ Solo marcadas  [Cómoda|Compacta] │ │ Faltan 2 datos│
│ ○ 3 Tarifas      │ │ ┌ tabla con cabecera fija ───────────────┐   │ └───────────────┘
│ ○ 4 Datos        │ │ │ ☑ Cobertura    Tipo   Suma   Tasa      │   │
│ ○ 5 Revisar      │ │ │ …                                      │   │
│ Completar el plan│ │ └────────────────────────────────────────┘   │
│ 🔒 Se habilitan  │ │ ⚠ Faltan 2 datos por completar               │
│   al guardar     │ ├──────────────────────────────────────────────┤  ← barra fija
│ 40 %  ▓▓▓░░░░░   │ │ [← Atrás]                  [Siguiente  →]   │
└──────────────────┘ └──────────────────────────────────────────────┘
```
En pantallas angostas el rail pasa a compacto y la barra de acciones sigue abajo con botones de 44 px.

**Revisión contra los «defaults genéricos».** Se descartó: degradados y halos de color como decoración (la Moderna actual los tiene en el rail; se dejan, pero no se agregan más), tarjetas idénticas con la misma sombra, numeración decorativa y etiquetas en mayúsculas sobre cada título. Lo único con peso visual nuevo es la barra de acciones fija, porque resuelve un problema real (el botón se perdía al bajar). Todo lo demás es quieto: texto, bordes de línea y un solo azul de foco. Movimiento: solo la entrada del paso (200 ms) y el cambio de densidad (150 ms), ambos apagados con `prefers-reduced-motion`.

**Principios.** (1) Cada error dice qué pasó, dónde y cómo arreglarlo, y lleva el foco al campo. (2) El mismo verbo en botón, confirmación y resultado. (3) La Clásica no cambia visualmente; solo ganan accesibilidad y textos. (4) Nada se quita: lo que sobra se reubica y se anota.

## 8-dic (2) — pasada visual (solo vista Moderna, pantalla «Combos de coberturas»)

Solo estilo y reubicación: no cambian llamadas a la API, parámetros de URL ni lógica. La Clásica no cambia. Lista de verificación (antes → después):

| # | Antes | Después |
|---|---|---|
| 1 | El título salía 3 veces (barra superior, migas, banner de ~140 px); el formulario quedaba bajo el pliegue. | Barra superior sin título en Moderna (queda en las migas) y banda de una línea (≤ 72 px): volver, título, descripción corta, «Borrador guardado HH:MM», «Empezar de cero», «Recargar». El texto largo del banner quedó en el (i) de la banda. «Ficha del plan» y «Modo avanzado (JSON)» (edición) siguen en la banda. |
| 2 | Dos bloques de ayuda por paso (`AyudaPaso` azul + `ComoSeUsa` violeta). | Un solo bloque (`AyudaPaso`), plegado por defecto con una línea de resumen y «Ver cómo se llena». Abierto muestra todo el texto de `AyudaPaso` y, debajo, la guía «¿Cómo se usa?» del paso (se acomoda por portal en `data-ap-extra`). Recuerda abierto/cerrado (`ipb:ayuda-paso:<sección>`). En Clásica y en otras pantallas (`/plans/:id/edit`, ficha) ambos componentes siguen como antes. |
| 3 | Aviso «Recuperamos lo que habías llenado…» como alerta grande. | Una línea con botón de cerrar (X); mismo texto. |
| 4 | Rail «Paso 1 de 11 · 20 %» y panel «2 de 10 pasos listos · 20 %». | Rail: «Paso 1 de 11» (posición) y debajo «Requisitos listos: 2 de 10 · 20 %» con la barra. Panel: «2 de 10 requisitos listos». Misma fuente (`construirChecklist`) para ambos. |
| 5 | Pasos con candado sin motivo. | Texto visible bajo el nombre («Se habilita al guardar el plan» / «Se habilita al completar el paso anterior»), `title` en el elemento y en el nombre accesible del botón. |
| 6 | Barra «Atrás / Siguiente» con sombra y desenfoque que se superponían; botón solo «Siguiente». | Banda sólida con una línea arriba, sin sombra ni degradado; espacio inferior en el paso y `scroll-margin` para que el último campo no quede tapado; el botón dice «Siguiente: <paso>» (antes solo «Revisar» en el penúltimo). |
| 7 | Panel derecho oscuro con resplandores; «Lo que sigue» con 3 tarjetas largas. | Panel claro (blanco, línea `#E3E5EC`), mismo violeta/índigo para anillo y paso actual; «Lo que sigue» con máx. 2 tarjetas (detalle a 1 línea) y «Ver todo (N)» que abre la pestaña Checklist. |

Pendiente a propósito: las migas conservan el título (es navegación); si se quiere quitar también ahí, es un cambio en `MigasSis2000`, compartido con otras pantallas.
