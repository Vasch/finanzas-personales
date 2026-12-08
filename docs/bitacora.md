# Bitácora del proyecto

Formato: fecha · qué se hizo · por qué. Lo más nuevo arriba.

## 2026-12-08 — Advertencia de cobertura / ChatGPT

- Los avisos de correo por sí solos no garantizan ingresos ni cargos completos. El radar identifica meses sin registros de cartola, muestra advertencia destacada, evita presentar el neto parcial como ahorro o déficit y ofrece acceso a la importación.
- La carga de cartolas y conciliación corresponde a la etapa de datos; se mantiene la base intacta. No se inventan ingresos ni se reclasifican transferencias automáticamente.
- Validación: sintaxis JavaScript. Pendiente comprobar visualización autenticada.

## 2026-12-08 — Radar financiero 3 / ChatGPT

- Nuevo centro de control con flujo registrado, cobertura de clasificación, pronóstico por mediana del gasto restante, curva acumulada comparable por día, mapa de calor, distribución, desviaciones y simulador de ahorro.
- Se mantiene la importación y los gráficos históricos accesibles; período inicial: último mes disponible. La proyección requiere tres meses con registros y se identifica como estimación; no certifica cobertura de cartolas. Se deshabilita la tasa patrimonial errónea hasta contar con activos y pasivos.
- Pruebas unitarias de cálculo con datos ficticios y validación de contratos DOM; pendiente validación visual autenticada. Sin cambios a datos, esquema, Gmail ni hosting. Cloudflare permanece pendiente.

## 2026-12-08 — Publicación de interfaz 2.0

- Interfaz responsive, navegación lateral, tema oscuro petróleo/menta, jerarquía del resumen y formularios renovados.
- Se conservan los 39 identificadores HTML y la lógica JavaScript, Gmail y Supabase sin cambios. Se comprueba estáticamente la compatibilidad; prueba autenticada pendiente.
- Cloudflare queda pendiente por instrucción del propietario; se conserva GitHub Pages.

## 2026-12-08 — Preparación de alojamiento y privacidad

- Retiro de datos personales de la documentación visible en la rama principal. El historial previo requiere restringir la visibilidad del repositorio; no se reescribió.
- Agregado `scripts/build-static.sh`: prepara exclusivamente los archivos necesarios para publicar la aplicación, sin documentación, SQL ni scripts internos. Cloudflare Pages: build `sh scripts/build-static.sh`, directorio `dist`.
- Se conserva GitHub Pages hasta validar el nuevo alojamiento y configurar los redirects de autenticación. No se modifican la lógica de la app ni la base de datos.

## 2026-12-08 — Reactivación y automatización

**Problema:** la app no funcionaba. Supabase había pausado el proyecto por inactividad (plan gratis: 7 días sin uso).

**Hecho:**
- Proyecto de Supabase reactivado desde el panel.
- Análisis de datos: se identificaron problemas de paginación, clasificación, duplicados y movimientos extraordinarios. Las cifras personales quedan exclusivamente en documentación privada.
- Base de datos: columnas nuevas en `movimientos` (`origen`, `ref`, `moneda`, `monto_original`), `user_id` con default `auth.uid()` en todas las tablas, índices `idx_movs_user_fecha` e `idx_movs_ref`.
- Duplicados borrados y respaldados; se conservaron las categorías disponibles.
- `app.js`: paginación, `parseMonto`, deduplicación sin distinguir mayúsculas, inserción en lotes, lector de cartola PDF (pdf.js, valida contra el saldo), deduplicación contra correos, resumen con proyección / alzas por categoría / gastos fijos / extraordinarios, botón "Aplicar diccionario", cerrar sesión, recuperar contraseña, manejo de errores, escape de HTML.
- `gmail-sync/Code.gs`: Apps Script que lee los avisos del Banco de Chile y los inserta cada 30 min. Probado con correos reales. Mantiene activo Supabase. La primera versión superó el límite de 6 min de Google (el servicio del dólar no respondía); la versión actual guarda el avance a los 4,5 min y sigue en la próxima ejecución, y consulta el dólar una vez por año.
- Documentación: `AGENTS.md`, esta bitácora, README y página en Notion.

**Decisiones:**
- Se mantiene como web instalable (PWA) y no APK: se actualiza sola y funciona en PC y celular. Si se necesita Play Store, se empaqueta con Capacitor/Bubblewrap.
- Se mantiene Supabase como base (no Google Drive/Sheets): ya tiene login, RLS y los datos. Drive queda como opción para respaldos.
- Algunos ingresos y cargos automáticos no llegan por correo: se cargan con la cartola PDF mensual.

## Pendientes

- [x] Script instalado en Apps Script, disparador cada 30 min. Primera carga realizada.
- [ ] Subir las cartolas PDF de pendientes para completar sueldos y cargos automáticos.
- [ ] Completar clasificación de movimientos.
- [ ] Mejorar la fuente y validación del tipo de cambio de respaldo.
- [ ] Idea: leer también la cartola PDF desde Gmail de forma automática (Edge Function de Supabase con pdf.js).
- [ ] Idea: respaldo mensual de los movimientos a Google Drive (CSV).
- [ ] Borrar `movimientos_duplicados_respaldo` cuando ya no haga falta.
