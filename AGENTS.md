# Guía para agentes de IA (Claude, ChatGPT, Codex, etc.)

Lee este archivo completo antes de tocar el proyecto. Al terminar un cambio, agrega una entrada en `docs/bitacora.md`.

## Qué es

App personal de finanzas (Chile, Banco de Chile). Muestra ingresos, gastos, ahorro y presupuestos a partir de:
1. **Avisos en Gmail** (automático, cada 30 min) → `gmail-sync/Code.gs`: Banco de Chile (compras, cargos, giros, transferencias), abonos avisados por otros bancos (BCI, Scotiabank, Falabella, BICE…; así llega el sueldo) y Mercado Pago (pagos con saldo y transferencias a terceros).
2. **Cartolas** subidas a mano en la app: PDF de cuenta corriente (con clave) o XLS de débito / tarjeta.

- App publicada: https://vasch.github.io/finanzas-personales/ (GitHub Pages, rama `main`, sin build).
- Repo: https://github.com/Vasch/finanzas-personales (**público**; ver "Privacidad" abajo).
- Base de datos y login: Supabase, proyecto `finanzas-personales` (ref `wdwlacdxlvrlthognfzn`), plan gratis. La URL y la clave publicable (`sb_publishable_…`) pueden estar en el código: los datos los protege el login + RLS.
- Script de Gmail: proyecto Apps Script "Finanzas sync" en la cuenta Gmail del propietario; su clave secreta, `USER_ID` y `TITULAR` viven en las Propiedades del script.
- Contexto personal (cuentas, personas, empleadores, montos, departamento): página privada de Notion "App Finanzas Personales". Nunca en el repo.

## Privacidad (el repo es público)

- El código y la documentación del repo deben servir a cualquier persona: **sin** nombres de personas, correos, RUT, números de cuenta o tarjeta, empleadores, direcciones, montos reales, claves ni la clave del PDF.
- Lo personal vive en Supabase (tablas con RLS: `movimientos`, `diccionario`, `comercios_homologados`, `categorias`, `credito_hipotecario`, `saldos_banco`, …) o en Notion privado.
- Nombres de comercios o personas en la interfaz: siempre desde `comercios_homologados` (`merchantName`), no escritos en el código.
- Reglas de clasificación concretas (por ejemplo, un comercio → una categoría): en la tabla `diccionario`, no en el código.
- La bitácora describe cambios en términos generales ("se clasificaron comercios confirmados por el propietario"); los detalles van a Notion.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura, login y carga de librerías por CDN (Chart.js, SheetJS, pdf.js). |
| `app.js` | Toda la lógica (módulo ES). Secciones marcadas con `// ----------`. |
| `styles.css` | Estilos (tema oscuro, variables CSS en `:root`). |
| `sw.js` / `manifest.json` | PWA instalable. El service worker va a red primero y usa caché solo sin conexión. |
| `saldos.js` / `saldos.css` | Primer bloque del Resumen: saldo disponible hoy (último saldo real + ingresos − gastos registrados después), últimos movimientos, aviso si dos saldos reales no cuadran, y formulario para ingresar el saldo. |
| `indicadores.js` | UF, UTM y dólar del día desde mindicador.cl (pública, sin clave, con CORS); guarda la última respuesta en el navegador por 6 h. Lo usan Deudas (saldo y cuota en UTM → pesos de hoy) y Depto (UF de hoy en vez de la implícita del último cargo). |
| `deudas.js` | Pestaña "Deudas" (universitarias): estado y saldo de cada deuda desde la tabla `deudas`; los pagos se toman de `movimientos` con la misma `categoria` (no se cargan aparte, para no duplicar). Saldo `null` = "Por confirmar" (nunca mostrar 0 ni estimar sin documento). |
| `capital.js` | Bloque "Capital total" del Resumen: cuenta + Mercado Pago + inversiones + pagado del depto (`deptoPatrimonio`). No resta deudas. |
| `gastos-tipo.js` | Bloque "Necesarios vs prescindibles" en Resumen: mes actual vs tope (línea punteada), proyección y 6 meses en barras. Tope en `metas.tope_prescindible`. |
| `inversiones.js` | Pestaña "Inversiones": última foto por instrumento de la tabla `inversiones` (acciones con costo incl. comisiones vs valor, fondos, APV, cripto). Valores los actualiza un asistente desde pantallazos. |
| `mercadopago.js` | Bloque "Mercado Pago" del Resumen (desde `mp_reporte`): saldo estimado (último saldo informado + movimientos posteriores), ganancias del año y del mes (rentabilidad diaria + cashback), gráfico por mes y últimos pagos. La rentabilidad se reconoce como SETTLEMENT positivo < $5.000 sin unidad de negocio ni medio de pago. La API no entrega el saldo a cuentas personales (403). |
| `ajustes.js` / `ajustes.css` | Rueda ⚙ del encabezado: conectar, actualizar o desconectar Mercado Pago (llama a la Edge Function `mercadopago`). |
| `supabase/functions/precios/` | Edge Function diaria (pg_cron `precios-inversiones`, lun–vie 21:23 UTC): precio de acciones (Yahoo Finance, `.SN`) y cripto (CoinGecko) → nueva foto en `inversiones` con valor = cantidad × precio. Sin claves; autoriza con `privado.config['cron']`. |
| `supabase/functions/mercadopago/` | Edge Function: guarda el token en `privado.mp_conexion` (esquema no expuesto), trae el saldo a `saldos_banco` (fuente `Mercado Pago`) y el reporte "Todas las transacciones" a `mp_reporte`. pg_cron `mercadopago-sync` la llama cada hora con la clave de `privado.config`. |
| `departamento.js` / `departamento.css` | Pestaña "Depto": dividendos pagados y restantes, gastos comunes y costos de compra (solo lectura). |
| `schema.sql` | Esquema completo de Supabase para recrear la base. |
| `gmail-sync/Code.gs` | Apps Script que lee correos del banco y los inserta en Supabase. |
| `docs/bitacora.md` | Historial de cambios y decisiones. |

## Modelo de datos (Supabase, todas con RLS `auth.uid() = user_id`)

- `movimientos`: `fecha`, `descripcion`, `cargo`, `abono` (pesos enteros), `fuente` (`Débito`/`TC`), `categoria`, `tipo`, `mes`, `hash` (único), `origen` (`cartola`/`email`), `ref` (id del correo, único), `moneda`, `monto_original`, `user_id`.
- `diccionario`: `codigo` (texto que aparece en la descripción) → `categoria` + `tipo`. Único por (`codigo`, `user_id`).
- `presupuestos`: `categoria`, `limite_mensual`, `alerta_porcentaje`.
- `archivos_subidos`: registro de cada cartola subida.
- `metas`: metas/límites del propietario por clave (p. ej. `tope_prescindible`).
- `deuda_pagos`: pagos de una deuda anteriores a los movimientos cargados (categoria, fecha, monto, fuente). No van a `movimientos` para no distorsionar meses sin datos; la pestaña Deudas los une sin duplicar.
- `deudas`: guarda las deudas indexadas en su unidad (`saldo_en_unidad`, `cuota_en_unidad`, `cuota_unidad` = UTM/UF); la app las convierte con el valor del día. `saldo`/`cuota_anual` en pesos quedan como respaldo si la API no responde. Campos: nombre, categoria (de movimientos), estado (Saldado/Vigente), saldo (null = por confirmar), saldo_fecha, cuota_anual(+año), fecha_cierre, respaldo, nota.
- `inversiones`: una fila por instrumento y fecha (cuenta, tipo, instrumento, cantidad, costo, valor). La pestaña usa la fila más reciente de cada instrumento.
- `integraciones` (solo lectura para la app): estado de cada conexión (conectado, último sync, último error). `mp_reporte`: filas crudas del reporte de Mercado Pago; aún no se copian a `movimientos` (pendiente revisar columnas reales y evitar duplicados con los correos). El token de Mercado Pago nunca va a la app, al repo ni al chat.
- `saldos_banco` con `fuente = 'TC'`: deuda total de tarjetas de crédito en ese momento (0 = pagadas). La app la proyecta con compras TC − pagos.
- `saldos_banco`: saldos reales que informa el propietario (en la app o a un asistente con un pantallazo). Una fila por saldo: `fuente` (igual que en movimientos), `fecha`, `saldo`. Cuadre: saldo anterior + Σ(abono − cargo) de esa fuente con fecha posterior y hasta el nuevo saldo; los movimientos del mismo día del saldo se dan por incluidos. Una diferencia negativa = faltan cargos; positiva = faltan abonos o hay cargos duplicados. Nunca guardar números de cuenta.
- `credito_hipotecario`: una fila por usuario con las condiciones del crédito (plazo en cuotas, primera cuota, dividendo en UF, cuotas pagadas y saldo en UF a `fecha_ref`). Se actualiza a mano con cada Comunicación Trimestral del banco (PDF con clave). No guardar números de operación ni de cuenta. La pestaña Depto suma a `cuotas_pagadas_ref` los dividendos de `movimientos` posteriores a `fecha_ref`.
- `movimientos_duplicados_respaldo`: 26 duplicados borrados el 08/12/2026 (respaldo, se puede eliminar más adelante).

`tipo` ∈ `Necesario`, `Prescindible`, `Ingreso`, `Movimiento interno` (traspasos entre cuentas propias, ej. Mercado Pago), `Excluir` (pagos de tarjeta: el gasto ya se cuenta en cada compra), `Sin clasificar`.

## Contrato de interfaz (obligatorio)

- Catálogo dinámico: `public.categorias` es fuente de verdad autenticada, cargada por propietario con RLS. `taxonomy.js` conserva respaldo sin depender de red, valida IDs/colores y mantiene hojas originales. No cambiar clasificación ni esquema desde UI. Preservar `installTaxonomy`, `resetTaxonomy`, `loadTaxonomy` y los selectores de hojas.
- Planificación: `planning.js`/`planning.css` y `renderPlan` son analítica de solo lectura. Vacaciones por mes/hoja (no inferir destinos); recurrentes observados y renovaciones posibles son estimaciones, no pagos confirmados. Cuotas únicamente cuando existan metadatos explícitos y válidos; no sumar proyecciones al gasto ni inventar calendarios. Mantener separación de responsabilidades y coordinar cambios de esquema.

- Preservar `renderOpportunity` y `opportunitySnapshot`: simulación local de reducción de egresos ordinarios prescindibles, sin modificar movimientos; el ranking enlaza a la categoría principal. Navegación móvil sin desplazamiento horizontal.

- UX analítica: preservar renderTrend en overview.js y su montaje #trend-insights, selector 6/12/todo y selección de mes; separa extraordinarios del flujo habitual. Preservar typeMix/mixMarkup, acumulación por tipo en groupExpenses, composición del explorador y renderChartTipo por categoría enfocada. No alterar clasificaciones ni persistencia desde estos componentes.

- Jerarquía: `taxonomy.js` define categorías principales derivadas de la categoría existente (subcategoría). No renombrar los valores de DB ni modificar importadores/presupuestos por esta jerarquía; nuevos valores no reconocidos van a Otros / por revisar. Conservar `groupExpenses`, `renderHierarchy`, filtro `f-group` y `mountCategoryExplorer` que devuelve `{open}` para abrir la subcategoría desde el mapa. Green pertenece a Ocio y Entretenimiento; Regalos pertenece a Regalos y celebraciones. No convertir devoluciones de gastos en ingresos ordinarios ni inventar transacciones bancarias.

- Studio: `overview.js` y `overview.css` son módulos de presentación. Mantener import y llamada renderOverview desde renderInicio, IDs de gráficos y explorador. No reintroducir tasa patrimonial sin activos/pasivos. Trabajar desde main actualizado y en ramas separadas; ChatGPT UI, Claude datos/importación. Revisar diff antes de integrar. No sobrescribir archivos con copias antiguas.

- Antes de cada cambio, actualizar la copia local con el último `main`; aplicar parches pequeños, nunca reemplazar `app.js` completo con una versión anterior.
- Mantener `category-explorer.js`, import de `mountCategoryExplorer` y `closeCategoryExplorer`, adaptadores `loadMerchantAliases` y `writeMerchantAliases` y llamada en `renderChartCategoria`. El ranking sigue el período seleccionado y se ordena por monto descendente de forma predeterminada; conservar `merchantComposition` y su barra 100% mensual sincronizada con el selector de movimientos y el medio de pago. La composición usa todo el gasto bruto de la categoría, no el top 10 ni el comercio activo; la tabla `comercios_homologados` guarda alias privados con RLS. No volver a usar localStorage para las homologaciones.
- Ejecutar `node scripts/check-ui.mjs` antes de cualquier publicación. Si falla, recuperar la integración desde el último commit que la contiene y revisar el diff. No publicar cambios que eliminen funcionalidades del otro agente.
- Registrar cambios en Git y Notion. Usar ramas independientes y revisar los cambios de la otra IA antes de integrarlos.

## Reglas que no hay que romper

- **Paginación:** Supabase devuelve máx. 1000 filas; usar `traerTodo()` en `app.js`.
- **Montos:** usar `parseMonto()` (entiende `1.234.567`, `$ 1.234`, `1.234,50`).
- **Duplicados:** la clave de un movimiento es `fecha|DESCRIPCIÓN EN MAYÚSCULAS|cargo|abono|fuente` (`claveMov`). Al subir una cartola, lo que ya llegó por correo (mismo monto y sentido, ±3 días) se salta (`buscarGemeloCorreo`).
- **Fuentes:** `Débito` (cuenta corriente Banco de Chile, incluye abonos de otros bancos), `TC` (tarjeta de crédito), `Mercado Pago` (saldo de Mercado Pago). La deduplicación cartola↔correo solo compara movimientos de la misma fuente.
- **Mercado Pago = cuenta de ahorro** (rentabilidad). Banco→MP y MP→banco son `Movimiento interno` (categoría `Movimiento Cuenta Mercado Pago`). El lado MP de cada traspaso se guarda con `fuente = 'Mercado Pago'` y la app lo excluye del cálculo de ahorro y del gráfico de movimientos internos para no contar dos veces. El aviso "Aviso de transferencia de fondos" del Banco de Chile también llega cuando el destino es Mercado Pago: se guarda con fuente `Mercado Pago`, no como abono al banco.
- **Reembolsos:** `tipo = Ingreso` con categoría que empieza con `Reembolso` (categoría `Reembolsos`: alguien le devuelve algo que el propietario compró para esa persona) no cuentan como ingreso: se restan del gasto (`esReembolso`). Lo que el propietario le paga a alguien por cosas suyas que esa persona compró con su tarjeta o promoción va como `Compras vía terceros` · Prescindible. Categorías genéricas (sin nombres) para reutilizarlas con cualquier persona. Los préstamos de ida y vuelta con familiares quedan como `Movimiento interno`.
- **Ingresos únicos:** categorías que empiezan con `Finiquito` o `Indemnizaci` se muestran aparte y no cuentan en la tasa de ahorro (`esIngresoExtra`). Formato `Finiquito: <empleador>`.
- **Ingresos del trabajo:** categorías `Sueldo: <empleador>`, `Bono: <empleador>` y `Aguinaldo: <empleador>` (tabla `categorias`). El sueldo llega como `TRASPASO DE:<empleador>` y la regla está en `diccionario`; bonos y aguinaldos se separan del sueldo para no inflar el ingreso habitual.
- **Descripciones de correos** imitan las de la cartola (`TRASPASO A:Nombre`, `PAGO:Comercio`, `GIRO CAJERO AUTOMATICO`, `PAGO TARJETA DE CREDITO …`) para que el diccionario sirva para ambos.
- **Extraordinarios:** gastos ≥ `UMBRAL_EXTRAORDINARIO` (1.000.000) no cuentan en el "gasto normal" del mes.
- **HTML:** todo texto que venga de datos pasa por `esc()` antes de ir a `innerHTML`.
- **Secretos:** la secret key de Supabase vive solo en Propiedades del script de Apps Script (`SUPABASE_SECRET_KEY`). La clave del PDF la pide la app y queda en `localStorage` del dispositivo.

## Cómo hacer cambios

1. Editar los archivos y probar abriendo `index.html` con un servidor local (`python -m http.server`) o directo en GitHub Pages.
2. Cambios de base de datos: escribirlos también en `schema.sql` (como `alter table ... if not exists`) y correrlos en Supabase → SQL Editor.
3. Cambios en `gmail-sync/Code.gs`: subirlos al repo **y** pegarlos en el proyecto Apps Script "Finanzas sync" (no se sincronizan solos). Probar con la función `probar` antes.
4. Push a `main` publica la app en 1–2 minutos.
5. Anotar el cambio en `docs/bitacora.md` y en la página de Notion "💰 App Finanzas Personales".

## Cosas pendientes / ideas

Ver la sección "Pendientes" de `docs/bitacora.md`.
