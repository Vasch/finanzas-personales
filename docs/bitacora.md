# Bitácora del proyecto

Formato: fecha · qué se hizo · por qué. Lo más nuevo arriba.

## 2026-12-08 — Reactivación y automatización

**Problema:** la app no funcionaba. Supabase había pausado el proyecto por inactividad (plan gratis: 7 días sin uso) y no había datos desde el 20/04/2026.

**Hecho:**
- Proyecto de Supabase reactivado desde el panel (se podía hasta el 04/06/2027).
- Análisis de datos: 1.357 movimientos (ene 2025 – abr 2026). La app solo cargaba 1.000; 35 % sin clasificar (471 mov., $4,7M); 26 duplicados ($4,27M) por la misma cartola subida en dos formatos con distinta capitalización; meses distorsionados por montos únicos (prepago CAE $18,7M en abr 2026, ingreso $18,8M en feb 2026).
- Base de datos: columnas nuevas en `movimientos` (`origen`, `ref`, `moneda`, `monto_original`), `user_id` con default `auth.uid()` en todas las tablas, índices `idx_movs_user_fecha` e `idx_movs_ref`.
- 26 duplicados borrados; respaldados en `movimientos_duplicados_respaldo`. Si el duplicado tenía categoría y el original no, se copió la categoría.
- `app.js`: paginación, `parseMonto`, deduplicación sin distinguir mayúsculas, inserción en lotes, lector de cartola PDF (pdf.js, valida contra el saldo), deduplicación contra correos, resumen con proyección / alzas por categoría / gastos fijos / extraordinarios, botón "Aplicar diccionario", cerrar sesión, recuperar contraseña, manejo de errores, escape de HTML.
- `gmail-sync/Code.gs`: Apps Script que lee los avisos del Banco de Chile y los inserta cada 30 min. Probado con correos reales. Mantiene activo Supabase.
- Documentación: `AGENTS.md`, esta bitácora, README y página en Notion.

**Decisiones:**
- Se mantiene como web instalable (PWA) y no APK: se actualiza sola y funciona en PC y celular. Si se necesita Play Store, se empaqueta con Capacitor/Bubblewrap.
- Se mantiene Supabase como base (no Google Drive/Sheets): ya tiene login, RLS y los datos. Drive queda como opción para respaldos.
- El sueldo de Optium, el dividendo hipotecario y las comisiones no llegan por correo: se cargan con la cartola PDF mensual.

## Pendientes

- [ ] Instalar el script en Apps Script: falta pegar `SUPABASE_SECRET_KEY` y autorizar Gmail (lo hace Marcos).
- [ ] Subir las cartolas PDF de mayo a noviembre 2026 para completar sueldos y cargos automáticos.
- [ ] Clasificar los ~470 "Sin clasificar" (la mayoría Mercado Pago y traspasos a personas).
- [ ] Idea: leer también la cartola PDF desde Gmail de forma automática (Edge Function de Supabase con pdf.js).
- [ ] Idea: respaldo mensual de los movimientos a Google Drive (CSV).
- [ ] Borrar `movimientos_duplicados_respaldo` cuando ya no haga falta.
