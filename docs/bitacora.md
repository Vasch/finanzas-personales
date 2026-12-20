# Bitácora del proyecto

Formato: fecha · qué se hizo · por qué. Lo más nuevo arriba.

## 2026-12-20 (12) — Deuda de tarjetas de crédito

- `deudaTarjeta` (saldos.js): último saldo informado con fuente `TC` en `saldos_banco` (deuda) + compras con tarjeta (fuente TC) − pagos de tarjeta (categoría `Pago Tarjeta de Crédito`) − abonos a la tarjeta. Mismo día del saldo: cuenta solo lo registrado después (`created_at`).
- El total disponible del Resumen resta la tarjeta por pagar y la muestra en su propia casilla; el Capital total también la descuenta de la cuenta corriente.
- Punto de partida: deuda $0 al 20-12-2026 17:17, con los cupos de ambas tarjetas completos (pantallazos).

## 2026-12-20 (11) — Traspasos y pago de tarjetas no son gastos en el saldo

- Bloque de saldo: los movimientos tipo `Movimiento interno` (traspasos a cuentas propias) y `Excluir` (pago de tarjeta) se muestran en una línea aparte "↔ Traspasos a tus cuentas y pago de tarjetas", no como gastos. El saldo estimado no cambia.
- Mercado Pago: el saldo estimado suma también los traspasos de entrada que llegan por correo antes que el reporte (y resta los de salida); si son del mismo día del saldo informado, solo cuenta los registrados después (`created_at`). Se descartan si el reporte ya trae el mismo monto ±4 días.
- Caso real: traspaso de $1.000.000 banco → Mercado Pago el 20-12 aparecía como gasto en la cuenta y no subía Mercado Pago.

## 2026-12-20 (10) — Capital total y lo pagado del depto

- Resumen: bloque "Capital total" (`capital.js`) bajo el saldo disponible: cuenta corriente + Mercado Pago + inversiones + lo pagado del depto, con barra apilada y % de cada parte. No resta deudas (pedido del propietario: no considerar el Fondo Solidario).
- Depto: tarjeta "Llevas pagado del depto" = pie + capital amortizado (en UF del precio de compra, pesos con UF del día). El capital se calcula con la tasa mensual implícita que lleva el crédito original al saldo informado por el banco, y avanza con cada dividendo registrado. Muestra también deuda estimada, lo recuperable si vende (− 2% + IVA), intereses y seguros pagados, y gastos de compra no recuperables.

## 2026-12-20 (9) — Necesarios vs prescindibles con tope

- Bloque al inicio de "¿Dónde va tu dinero?" (`gastos-tipo.js`): barras del mes en curso (necesarios y prescindibles) con línea punteada del tope, proyección a fin de mes por ritmo diario, y barras de los últimos 6 meses con el tope punteado (rojo = mes sobre el tope). Excluye gastos extraordinarios.
- Tope editable en la tarjeta; vive en la tabla `metas` (clave `tope_prescindible`). Valor inicial propuesto por el análisis de finanzas.

## 2026-12-20 (8) — Precios automáticos de inversiones

- Edge Function `precios` (código en `supabase/functions/precios/`): acciones chilenas desde Yahoo Finance (símbolo + .SN) y cripto desde CoinGecko en CLP; inserta una foto diaria en `inversiones` (nota "Precio automático…"). pg_cron `precios-inversiones` lun–vie 21:23 UTC (después del cierre). Primera corrida coincide con los valores del banco.
- Fondo mutuo y APV siguen siendo manuales.

## 2026-12-20 (7) — Deuda universitaria completa

- Tabla `deuda_pagos` (RLS) para pagos anteriores a los movimientos cargados, tomados de comprobantes bancarios del correo. La pestaña los suma a los de `movimientos` sin duplicar (mismo monto ±3 días).
- `deudas` suma inicio, cuotas_totales y monto_original_unidad: se ve la deuda original, cuotas pagadas por año (✓) y el saldo calculado como cuotas restantes × cuota en pesos (igual que el acreedor).
- Conciliación de pagos al acreedor año por año: sin pagos de más. Detalles en Notion.

## 2026-12-20 (6) — UF y UTM en línea

- `indicadores.js`: UF/UTM/dólar del día desde mindicador.cl (datos del Banco Central y SII), sin clave.
- Deudas: saldo y próxima cuota del Fondo Solidario se calculan como UTM × UTM de hoy (`deudas.saldo_en_unidad`).
- Depto: "Falta por pagar" y próxima cuota usan la UF del día; si la API falla, vuelve a la UF implícita del último dividendo.
- Pedido del propietario: las deudas en UTM/UF deben transformarse mes a mes.

## 2026-12-20 (5) — Fondo Solidario con saldo real

- `deudas` suma columnas de cuotas (pagadas, restantes, unidad, valor en unidad, próximo y último vencimiento). Saldo del Fondo Solidario cargado desde la consulta oficial (detalles en Notion).
- La tarjeta muestra la próxima cuota con su valor en UTM y una grilla de cuotas pagadas/por pagar.

## 2026-12-20 (4) — Pestaña Deudas universitarias

- Pedido del propietario vía Notion (tarea asignada a Claude). Tabla `deudas` (RLS) con estado/saldo por deuda; pagos tomados de `movimientos` por categoría (CAE, Fondo Solidario), sin duplicar.
- Muestra saldo vigente y pagos realizados por separado, pagos de cierre, pagado por año, obligación anual y respaldo. El Fondo Solidario queda "Vigente · por confirmar" hasta recibir documentos.

## 2026-12-20 (3) — Pestaña Inversiones

- Tabla `inversiones` (RLS) y pestaña nueva: total invertido, ganancia/pérdida de acciones vs costo de compra (con comisiones), detalle por acción y otras inversiones (fondo, APV, cripto).
- Primera carga desde pantallazos de la corredora y el CSV de Stock Events (detalles en Notion).

## 2026-12-20 (2) — Cuadre de traspasos banco ↔ Mercado Pago

- Los 8 traspasos del banco a Mercado Pago (feb–ago) aparecen en ambos lados (0–3 días de diferencia).
- Los traspasos de Mercado Pago al banco NO venían en el reporte: la función ahora activa `include_withdraw` en la configuración del reporte.
- Mientras tanto, el saldo estimado de Mercado Pago también resta los traspasos "desde Mercado Pago" que llegan por correo y que el reporte no trae (se descartan si el reporte ya tiene el mismo monto ±4 días).

## 2026-12-20 — Mercado Pago visible en el Resumen

- Bloque "Tu plata en Mercado Pago" bajo el saldo: saldo estimado, ganancias del año y del mes (rentabilidad + cashback), gráfico de 12 meses y últimos pagos/abonos. Formulario para informar el saldo una vez.
- El saldo de Mercado Pago entra al total del bloque superior.
- Función: primer reporte de 30 días (120 daba 400); se quitó la consulta de saldo (403 para cuentas personales); se agregan columnas DESCRIPTION/EXTERNAL_REFERENCE/PAYMENT_METHOD a la configuración del reporte si faltan.

## 2026-12-19 (3) — Conexión con Mercado Pago

- Rueda ⚙ en el encabezado con el panel "Configuración": el propietario pega su Access Token de producción de Mercado Pago y aprieta Conectar.
- Edge Function `mercadopago` (código en `supabase/functions/mercadopago/`): valida el token, lo guarda en el esquema `privado` (no expuesto a la API), trae el saldo y pide/descarga el reporte "Todas las transacciones". pg_cron la llama cada hora.
- El bloque de saldo muestra el total (cuenta corriente + Mercado Pago) cuando hay saldo de Mercado Pago.
- Pendiente: pasar las filas de `mp_reporte` a `movimientos` cuando se vean las columnas reales, sin duplicar lo que llega por correo.

## 2026-12-19 (2) — Saldo arriba en el Resumen

- La tarjeta del saldo pasa a ser lo primero del Resumen: saldo disponible hoy en grande y cómo se construye (saldo del banco + ingresos − gastos registrados después), con los últimos 5 movimientos y un botón para verlos todos. Debajo siguen el flujo del período y los gastos.
- El formulario para ingresar el saldo del banco queda plegado ("Actualizar con el saldo del banco").
- Por qué: al abrir la app el primer dato debe ser cuánta plata hay; antes parecía vacía.

## 2026-12-19 — Cuadre con el banco

- Tabla nueva `saldos_banco` (RLS por dueño) con los saldos reales que informa el propietario.
- Tarjeta "Cuadre con el banco" en Resumen (`saldos.js`): último saldo real, neto de movimientos de la cuenta corriente desde esa fecha y saldo estimado hoy. Con dos saldos, muestra si cuadra o cuánto falta registrar. El propietario puede ingresar el saldo del día desde la misma tarjeta.
- Primer saldo cargado por Claude desde un pantallazo; el último movimiento registrado coincide con el último del banco.
- Por qué: detectar movimientos que no llegaron por correo ni cartola.

## 2026-12-19 — Privacidad del repositorio público

- Se sacaron del código y la documentación los datos personales (correo, cuenta, personas, empleadores, montos y nombres del departamento). Ahora viven en Supabase (tablas con RLS) o en la página privada de Notion.
- `gmail-sync/Code.gs` lee `USER_ID` y `TITULAR` desde las Propiedades del script, como ya hacía con la clave secreta.
- La pestaña Depto toma los nombres de comercios desde `comercios_homologados`.
- Nueva sección "Privacidad" en `AGENTS.md` con las reglas para cualquier asistente.
- Por qué: el repositorio debe seguir público para que GitHub Pages sirva la app gratis.

## 2026-12-19 — Pestaña Departamento

- Nueva pestaña "Depto" (`departamento.js`, `departamento.css`): dividendos pagados de 300, cuántos quedan, cuánto falta por pagar (cuotas restantes × dividendo en UF, convertido con la UF implícita del último cargo), saldo de la deuda según el banco, costo mensual del depto, gastos comunes por mes (últimos 12) y costos de compra (pie, corredora, notaría, operacionales, tasación).
- Nueva tabla `credito_hipotecario` (RLS por dueño) cargada con los datos de la última Comunicación Trimestral del banco. Los valores viven solo en Supabase, no en el repositorio.
- Por qué: el propietario quiere ver en un solo lugar el estado del departamento y del crédito.
- Pendiente: actualizar la fila de `credito_hipotecario` con cada Comunicación Trimestral (la próxima, enero 2027).

## 2026-12-19 — Simulación fuera del Resumen

- El panel "¿Dónde puedes reducir gastos?" (reducción simulada) pasa del Resumen a una pestaña nueva "Simular".
- Por qué: el propietario quiere ver sus gastos reales primero al abrir la app; la simulación es hipotética y no debe ocupar el inicio.
- Al tocar una categoría en Simular, la app vuelve al Resumen con esa categoría seleccionada.
- Regla para cualquier asistente: el Resumen muestra solo datos reales; escenarios e hipótesis van en Simular.

## 2026-12-08 — Catálogo dinámico y centro de planificación

- Catálogo autenticado desde tabla de categorías, con respaldo local, grupos y familias de subcategorías dinámicos, selector de hojas actualizado y limpieza de sesión. Sin cambios a datos ni esquema.
- Nueva pestaña Planificar: calendario estimado de compromisos recurrentes, suscripciones por frecuencia, atlas de vacaciones con anillo de composición e histórico mensual, y sección de cuotas preparada para metadatos explícitos. No se deduce vigencia, pago efectivo ni destino de viaje; estimaciones separadas del gasto registrado.
- Diseño móvil de cinco pestañas y componentes responsive; preserva explorador, presupuestos e importadores. Pruebas de cálculo, sintaxis y regresión de contratos; prueba visual autenticada pendiente.


## 2026-12-08 — Simulador de ajuste y navegación móvil

- Simulación de reducción porcentual sobre gastos prescindibles ordinarios del período, con ranking de categorías enlazado al explorador. Sin persistencia ni proyección de ahorro garantizado. Navegación móvil de cuatro pestañas visibles y gráficos redundantes bajo detalle desplegable. Meses sin registros no seleccionables. Sin cambios de base de datos.


## 2026-12-08 — UX analítica de flujo y gasto ajustable

- Nueva vista de flujo habitual con escala común, meses seleccionables, rango 6/12/todo, resultado mensual medio de meses con evidencia básica y eventos extraordinarios separados. Conserva gráfico total desplegable. No confundir resultado habitual con saldo o patrimonio.
- Composición Necesario / Prescindible / Sin tipo por categoría y subcategoría, sincronizada con período y filtros del explorador; gráfico de tipo sigue categoría seleccionada e incluye extraordinarios conforme a egresos brutos. Sin cambios de datos, esquema ni importadores.
- Referencias de UX: Monarch Cash Flow, Copilot Cash Flow y YNAB Spending Trends. Validación de cálculo y contratos; prueba visual autenticada pendiente.


## 2026-12-08 — Clasificación puntual de artículos personales y del hogar

- Se clasificaron dos compras confirmadas por el propietario según el producto adquirido. Se consolidaron las variantes de un comercio multiproducto sin asignar categorías a compras cuyo contenido se desconoce. Sin cambios de montos ni reglas generales de clasificación.


## 2026-12-08 — Accesorios personales

- Se agregó la subcategoría Accesorios personales a Vestuario y cuidado personal. Se clasificó una compra puntual confirmada por el propietario, sin regla general para el comercio multiproducto y sin alterar importes.


## 2026-12-08 — Arriendos digitales de películas

- Se agregó Cine y películas a Ocio y Entretenimiento, se corrigió la clasificación puntual confirmada y se retiró la regla de suscripción incorrecta. Se preservó el comercio homologado y el monto original.


## 2026-12-08 — Auditoría y consolidación de suscripciones digitales

- Se revisaron cargos y comprobantes de servicios digitales; se homologaron descripciones y se clasificaron suscripciones confirmadas, distinguiendo compras puntuales de videojuegos. No se añadieron reglas generales para vendedores multiproducto. Se detectó una suscripción con comprobante pero sin movimiento bancario importado; queda pendiente conciliación. Detalles privados en Notion. Sin cambios de montos, código o esquema.


## 2026-12-08 — Homologación de suscripciones

- Se clasificaron cuatro servicios de suscripción confirmados por el propietario, con alias y reglas específicas de sus variantes bancarias. Verificación SQL aprobada. Sin cambios de código, esquema o importes.


## 2026-12-08 — Nombre de categoría de regalos

- Se renombró la categoría principal a Regalos y celebraciones por preferencia del propietario. Se conserva el identificador, las clasificaciones históricas y los importes. Sin cambios de base de datos.


## 2026-12-08 — Regalos y apoyo familiar

- Nueva categoría principal Regalos y apoyo familiar, con subcategoría Regalos. Clasificación puntual de una compra confirmada por el propietario y homologación de su comercio sin aplicar reglas generales a compras multiproducto. Reembolso pendiente de conciliación: no se crea un movimiento sin fecha o evidencia bancaria. No se modificaron importes.


## 2026-12-08 — Portal jerárquico de categorías

- Categorías principales con iconos vectoriales, colores, montos, participación y navegación hacia subcategorías y comercios. Filtros dependientes en movimientos. Se conserva la categoría histórica como subcategoría y no se migra ni modifica la base; clasificación, presupuestos e importadores mantienen sus contratos. Categorías desconocidas en Otros / por revisar. Pruebas de conservación de totales y exclusiones. Validación visual autenticada pendiente.


## 2026-12-08 — Clasificación puntual de vestuario

- Se homologaron dos variantes de un comercio de artículos deportivos y se clasificó exclusivamente la compra confirmada por el propietario. Sin regla general nueva de clasificación, dado que vende distintos tipos de productos. Verificación SQL aprobada; sin cambios de código, esquema o montos.


## 2026-12-08 — Homologación de restaurantes confirmados

- Se consolidaron dos comercios confirmados por el propietario en Comer Afuera / Prescindible. Se verificaron las operaciones históricas y se guardaron alias y reglas para las variantes conocidas. Sin cambios de código, esquema ni importes; detalles privados en Notion.


## 2026-12-08 — Homologación de comercio confirmado

- Clasificación de movimientos y homologación de variantes confirmadas por el propietario. Se verificó el resultado y se limitaron las reglas automáticas a descripciones más específicas para evitar coincidencias ambiguas. Sin cambios de código, esquema ni importes.


## 2026-12-08 — Clasificación de formación personal

- Se creó la categoría Educación mediante la clasificación de operaciones de un centro de formación confirmado por el propietario, con alias y regla de diccionario verificados. Se eligió tipo Necesario. Sin cambios de código, esquema ni importes; detalles en Notion privado.


## 2026-12-08 — Composición porcentual por comercio

- Explorador incorpora barra horizontal apilada al 100%, leyenda con monto y participación de todos los comercios homologados, selector mensual sincronizado con movimientos, histórico y medio de pago. Selección de segmentos o leyenda filtra el comercio sin cambiar el denominador. Mantiene ranking descendente y permite histórico completo. Pruebas de cálculo y filtros; validación visual autenticada pendiente. Sin cambios de datos ni esquema.


## 2026-12-08 — Consistencia de clasificación de supermercado

- Se corrigieron movimientos pendientes de un supermercado previamente homologado y se guardaron reglas para sus variantes conocidas. Verificación SQL de categoría única. Detalles privados en Notion. Sin cambios de código ni esquema.


## 2026-12-08 — Ranking por gasto y consolidación de restaurantes

- Ranking de comercios por monto descendente predeterminado, frecuencia como alternativa; barras corresponden al criterio elegido. Se mantienen período y filtros de medio de pago. Versionado de recursos y prueba de regresión.
- Homologación y clasificación de dos restaurantes confirmados por el propietario en Supabase; detalles privados en Notion. Sin cambios de esquema ni de montos.


## 2026-12-08 — Studio, resumen financiero

- Panel visual independiente: flujo registrado, composición, actividad y calidad de datos, categorías y comercio visibles sin desplegables; historial debajo. Conservados importadores, reglas, reembolsos, homologaciones y explorador. Eliminada tasa patrimonial incorrecta; aviso de cobertura parcial y último mes inicial. SW/build actualizados. Pruebas de cálculo y contrato; validación visual con sesión real pendiente.


## 2026-12-08 — Clasificación de alimento para mascota

- Comercio confirmado por el propietario, reclasificado y homologado en Supabase. Se actualizaron las reglas automáticas y se verificaron las operaciones históricas. Detalles privados en Notion. Sin cambios de código ni esquema.


## 2026-12-08 — Consistencia entre homologación y clasificación

- Se consolidaron dos comercios de alimentación confirmados por el propietario en una categoría única y se alinearon las reglas del diccionario. Verificación de datos en Supabase; nombres y montos en Notion privado. No se modificó código ni esquema.


## 2026-12-08 — Clasificación y homologación conservadora

- Reclasificados movimientos confirmados por el propietario y guardados alias en Supabase. Reglas permanentes solo para comercios inequívocos, no para transferencias personales, plataformas generalistas ni cobros ambiguos. Se respetaron clasificaciones existentes y descripciones originales. Detalles en Notion privado; sin modificaciones a código o esquema.


## 2026-12-08 — Homologación adicional de comercio

- Se incorporaron y verificaron alias adicionales en Supabase. Detalles personales exclusivamente en documentación privada. Sin cambios de código ni transacciones.


## 2026-12-08 — Homologación adicional de comercio

- Registradas y verificadas nuevas variantes en `comercios_homologados` a solicitud del propietario. Nombres y detalles de compras permanecen en Supabase y documentación privada. Sin cambios de código, esquema, transacciones ni categorías.


## 2026-12-08 — Reparación de regresión y control de versiones UI

- Restaurados los adaptadores de homologación y montaje del explorador que desaparecieron en cambios posteriores de datos. No se reemplaza la lógica de importación ni se alteran registros.
- Revisión de caché PWA: versión nueva de assets, SW revalida con red y limpia cachés anteriores de la aplicación. Se añade `scripts/check-ui.mjs` para comprobar integración y agrupación mensual antes de publicar. Pendiente verificación en sesión autenticada.


## 2026-12-08 (8) — Categorías genéricas

Las categorías de compras y reembolsos con un familiar se renombraron a `Compras vía terceros` y `Reembolsos`, para usarlas con cualquier persona (pedido del propietario).

## 2026-12-08 (7) — Compras y reembolsos con terceros

Corrección pedida por el propietario: los traspasos con un familiar no son gastos compartidos. Lo que el propietario le paga por cosas suyas compradas con la tarjeta o promociones del familiar → `Compras vía terceros` · Prescindible. Lo que el familiar le devuelve por algo que el propietario compró para él → `Reembolsos`: la app lo resta del gasto en vez de contarlo como ingreso. Los préstamos de ida y vuelta se mantienen como movimiento interno. Detalles en Notion privado.

## 2026-12-08 (6) — Clasificación de comercios frecuentes

Reglas nuevas en el diccionario para comercios frecuentes (transporte, farmacias, suscripciones, tiendas de juegos y transferencias a personas confirmadas por el propietario), aplicadas a 275 movimientos. Detalles en Notion privado.

## 2026-12-08 (5) — Giros como efectivo

Los giros en cajero (`GIRO CAJERO AUTOMATICO`) estaban en el diccionario como "Movilidad". Se cambió la regla a categoría **Efectivo** (tipo Necesario) y se reclasificaron los giros. Los que el propietario había marcado a mano con otra categoría se mantuvieron.

## 2026-12-08 (4) — Finiquito como ingreso único

Un finiquito estaba como sueldo. Se reclasificó como `Finiquito: <empleador>`. La app muestra los finiquitos e indemnizaciones como "Ingresos únicos": cuentan en el neto pero no en la tasa de ahorro, y en el gráfico mensual van en otro color.

## 2026-12-08 (3) — Mercado Pago como cuenta de ahorro

El propietario transfiere parte del sueldo a Mercado Pago (le da rentabilidad) y luego lo devuelve al banco. Se corrigió: (a) el "Aviso de transferencia de fondos" del Banco de Chile cuyo destino es Mercado Pago ya no se registra como abono al banco sino con fuente `Mercado Pago`; (b) las transferencias de Mercado Pago a su propia cuenta se registran como `Movimiento interno` (antes se ignoraban); (c) la tasa de patrimonio y el gráfico de movimientos internos usan solo el lado del banco (neto enviado − retirado). Pendiente: los intereses de Mercado Pago no llegan por correo.

## 2026-12-08 (2) — Ingresos y Mercado Pago

**Problema:** no entraban los ingresos. El sueldo lo avisa el banco de origen (BCI), no el Banco de Chile; igual con transferencias de personas desde Scotiabank, Falabella, BICE, etc. Tampoco entraban los gastos pagados con saldo de Mercado Pago.

**Hecho:** `gmail-sync/Code.gs` ahora lee avisos de abono de otros bancos (parser genérico: monto, nombre de quien envía y mensaje) y de Mercado Pago (pagos con "Dinero disponible" y transferencias a terceros; se ignoran pagos con tarjeta y transferencias a cuenta propia para no duplicar). Nueva función `recargarDesdeInicio`. En `app.js`, la deduplicación cartola↔correo compara solo dentro de la misma fuente.

## 2026-12-08 — Reactivación y automatización

**Problema:** la app no funcionaba. Supabase había pausado el proyecto por inactividad (plan gratis: 7 días sin uso) y no había datos desde el 20/04/2026.

**Hecho:**
- Proyecto de Supabase reactivado desde el panel (se podía hasta el 04/06/2027).
- Análisis de datos: la app solo cargaba 1.000 movimientos; un tercio estaba sin clasificar; 26 duplicados por la misma cartola subida en dos formatos con distinta capitalización; meses distorsionados por montos únicos grandes (se separaron como extraordinarios).
- Base de datos: columnas nuevas en `movimientos` (`origen`, `ref`, `moneda`, `monto_original`), `user_id` con default `auth.uid()` en todas las tablas, índices `idx_movs_user_fecha` e `idx_movs_ref`.
- 26 duplicados borrados; respaldados en `movimientos_duplicados_respaldo`. Si el duplicado tenía categoría y el original no, se copió la categoría.
- `app.js`: paginación, `parseMonto`, deduplicación sin distinguir mayúsculas, inserción en lotes, lector de cartola PDF (pdf.js, valida contra el saldo), deduplicación contra correos, resumen con proyección / alzas por categoría / gastos fijos / extraordinarios, botón "Aplicar diccionario", cerrar sesión, recuperar contraseña, manejo de errores, escape de HTML.
- `gmail-sync/Code.gs`: Apps Script que lee los avisos del Banco de Chile y los inserta cada 30 min. Probado con correos reales. Mantiene activo Supabase. La primera versión superó el límite de 6 min de Google (el servicio del dólar no respondía); la versión actual guarda el avance a los 4,5 min y sigue en la próxima ejecución, y consulta el dólar una vez por año.
- Documentación: `AGENTS.md`, esta bitácora, README y página en Notion.

**Decisiones:**
- Se mantiene como web instalable (PWA) y no APK: se actualiza sola y funciona en PC y celular. Si se necesita Play Store, se empaqueta con Capacitor/Bubblewrap.
- Se mantiene Supabase como base (no Google Drive/Sheets): ya tiene login, RLS y los datos. Drive queda como opción para respaldos.
- El dividendo hipotecario y las comisiones no llegan por correo: se cargan con la cartola PDF mensual.

## Pendientes

- [x] Script instalado en Apps Script ("Finanzas sync"), disparador cada 30 min. Primera carga: 1.185 movimientos (21/04 – 07/12/2026).
- [ ] Subir las cartolas PDF de mayo a noviembre 2026 para completar sueldos y cargos automáticos.
- [ ] Clasificar los "Sin clasificar" (~470 antiguos + ~950 de correos: Uber Eats, Express Providencia, Red Movilidad, Mercado Pago...).
- [ ] Dólar: mindicador.cl no responde desde Apps Script; hoy se usa $950 de respaldo para 84 compras en USD.
- [ ] Idea: leer también la cartola PDF desde Gmail de forma automática (Edge Function de Supabase con pdf.js).
- [ ] Idea: respaldo mensual de los movimientos a Google Drive (CSV).
- [ ] Borrar `movimientos_duplicados_respaldo` cuando ya no haga falta.
