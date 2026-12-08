# Guía para agentes de IA (Claude, ChatGPT, Codex, etc.)

Lee este archivo completo antes de tocar el proyecto. Al terminar un cambio, agrega una entrada en `docs/bitacora.md`.

## Qué es

App personal de finanzas de Marcos (Chile, Banco de Chile). Muestra ingresos, gastos, ahorro y presupuestos a partir de:
1. **Avisos en Gmail** (automático, cada 30 min) → `gmail-sync/Code.gs`: Banco de Chile (compras, cargos, giros, transferencias), abonos avisados por otros bancos (BCI = sueldo de Optium, Scotiabank, Falabella, BICE…) y Mercado Pago (pagos con saldo y transferencias a terceros).
2. **Cartolas** subidas a mano en la app: PDF de cuenta corriente (con clave) o XLS de débito / tarjeta.

- App publicada: https://vasch.github.io/finanzas-personales/ (GitHub Pages, rama `main`, sin build).
- Repo: https://github.com/Vasch/finanzas-personales (público: **nunca** subir claves, contraseñas ni la clave del PDF).
- Base de datos y login: Supabase, proyecto `finanzas-personales` (ref `wdwlacdxlvrlthognfzn`), org Vasch, plan gratis.
- Identidad del propietario: consultar documentación privada autorizada.
- Script de Gmail: proyecto Apps Script "Finanzas sync" en la cuenta autorizada.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura, login y carga de librerías por CDN (Chart.js, SheetJS, pdf.js). |
| `app.js` | Toda la lógica (módulo ES). Secciones marcadas con `// ----------`. |
| `styles.css` | Estilos (tema oscuro, variables CSS en `:root`). |
| `sw.js` / `manifest.json` | PWA instalable. El service worker va a red primero y usa caché solo sin conexión. |
| `schema.sql` | Esquema completo de Supabase para recrear la base. |
| `gmail-sync/Code.gs` | Apps Script que lee correos del banco y los inserta en Supabase. |
| `docs/bitacora.md` | Historial de cambios y decisiones. |

## Modelo de datos (Supabase, todas con RLS `auth.uid() = user_id`)

- `movimientos`: `fecha`, `descripcion`, `cargo`, `abono` (pesos enteros), `fuente` (`Débito`/`TC`), `categoria`, `tipo`, `mes`, `hash` (único), `origen` (`cartola`/`email`), `ref` (id del correo, único), `moneda`, `monto_original`, `user_id`.
- `diccionario`: `codigo` (texto que aparece en la descripción) → `categoria` + `tipo`. Único por (`codigo`, `user_id`).
- `presupuestos`: `categoria`, `limite_mensual`, `alerta_porcentaje`.
- `archivos_subidos`: registro de cada cartola subida.
- `movimientos_duplicados_respaldo`: 26 duplicados borrados el 08/12/2026 (respaldo, se puede eliminar más adelante).

`tipo` ∈ `Necesario`, `Prescindible`, `Ingreso`, `Movimiento interno` (traspasos entre cuentas propias, ej. Mercado Pago), `Excluir` (pagos de tarjeta: el gasto ya se cuenta en cada compra), `Sin clasificar`.

## Coordinación obligatoria entre agentes

- Antes de editar, leer el último `main`, conservar cambios de otros agentes y aplicar parches pequeños. No sustituir `app.js` ni `index.html` por copias antiguas.
- Contrato UI: `radar.js`, su import y llamada `renderRadar` en `app.js`, `id="radar-financiero"` en `index.html`, CSS Graphite Blue e iconos del manifiesto. Preservarlos al modificar importadores y reglas.
- Revisar el diff antes de publicar. No forzar cambios si `main` avanzó. Separar responsabilidades de datos (Claude) y presentación (ChatGPT).

## Reglas que no hay que romper

- **Paginación:** Supabase devuelve máx. 1000 filas; usar `traerTodo()` en `app.js`.
- **Montos:** usar `parseMonto()` (entiende `1.234.567`, `$ 1.234`, `1.234,50`).
- **Duplicados:** la clave de un movimiento es `fecha|DESCRIPCIÓN EN MAYÚSCULAS|cargo|abono|fuente` (`claveMov`). Al subir una cartola, lo que ya llegó por correo (mismo monto y sentido, ±3 días) se salta (`buscarGemeloCorreo`).
- **Fuentes:** `Débito` (cuenta corriente Banco de Chile 0604, incluye abonos de otros bancos), `TC` (tarjeta de crédito), `Mercado Pago` (saldo de Mercado Pago). La deduplicación cartola↔correo solo compara movimientos de la misma fuente.
- **Mercado Pago = cuenta de ahorro** (rentabilidad). Banco→MP y MP→banco son `Movimiento interno` (categoría `Movimiento Cuenta Mercado Pago`). El lado MP de cada traspaso se guarda con `fuente = 'Mercado Pago'` y la app lo excluye del cálculo de ahorro y del gráfico de movimientos internos para no contar dos veces. El aviso "Aviso de transferencia de fondos" del Banco de Chile también llega cuando el destino es Mercado Pago: se guarda con fuente `Mercado Pago`, no como abono al banco.
- **Sueldo:** desde 2026 viene de Optium Energía SpA vía BCI (`TRASPASO DE:OPTIUM ENERGIA SPA` → `Sueldo: Optium`). Antes era Colbún (`Sueldo: Colbun`).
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
