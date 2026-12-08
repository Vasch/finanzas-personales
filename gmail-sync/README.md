# Sincronización Gmail → Finanzas Personales

Un Google Apps Script que corre en tu cuenta de Google cada 30 minutos, lee los avisos del Banco de Chile, de otros bancos (abonos que te hacen) y de Mercado Pago, y los guarda en Supabase. Además mantiene activo el proyecto de Supabase para que no se pause.

| Correo del banco | Se guarda como |
|---|---|
| Compra con Tarjeta de Crédito | Cargo TC (en dólares se convierte con el dólar observado del día) |
| Cargo en Cuenta | `PAGO:<comercio>` débito |
| Giro con Tarjeta de Débito | `GIRO CAJERO AUTOMATICO` |
| Transferencia a Terceros / Transferencias de Fondos a … | `TRASPASO A:<nombre>` |
| Aviso de transferencia de fondos | `TRASPASO DE:<nombre>` (abono) |
| Pago de Comercios (Servipag) | `PAGO EN SERVIPAG.COM* <cuentas>` |
| Pago de Tarjeta de Crédito | `PAGO TARJETA DE CREDITO` (excluido, no es gasto) |
| Abono desde otro banco (BCI, Scotiabank, Falabella, BICE, Santander, BancoEstado, Itaú…) | `TRASPASO DE:<nombre> (<mensaje>)` (abono). Así entra el sueldo de Optium (BCI) |
| Mercado Pago: pago aprobado con *Dinero disponible* | `MERCADOPAGO*<comercio>`, fuente `Mercado Pago` (si se pagó con tarjeta se ignora: ya llega el aviso de la tarjeta) |
| Mercado Pago: transferencia enviada a terceros | `TRASPASO A:<nombre>`, fuente `Mercado Pago` (a tu propia cuenta se ignora) |

Los nombres imitan los de la cartola, así tu diccionario actual los clasifica solo.

**No llegan por correo** (súbelos con la cartola PDF mensual en la app): dividendo hipotecario, comisiones y seguros con cargo automático.

Tras agregar un tipo de correo nuevo, ejecuta `recargarDesdeInicio` para revisar de nuevo todo desde `DESDE_INICIAL` (lo ya guardado se ignora). Lo que ya llegó por correo no se duplica al subir la cartola.

## Instalación (una vez, ~5 minutos)

1. Entra a [script.google.com](https://script.google.com) con marcosvasch@gmail.com → **Nuevo proyecto**. Ponle de nombre "Finanzas sync".
2. Borra el contenido de `Código.gs` y pega el contenido de `Code.gs`. Guarda.
3. En Supabase → Project Settings → **API Keys** → copia la **secret key** (`sb_secret_...`).
4. En Apps Script → ⚙ Configuración del proyecto → **Propiedades del script** → agrega `SUPABASE_SECRET_KEY` con esa clave.
5. Vuelve al editor, elige la función **`probar`** y ejecútala. Google te pedirá permisos (Gmail y conexiones externas): acéptalos. En el registro verás cómo se lee cada correo; no guarda nada.
6. Elige la función **`instalar`** y ejecútala. Crea el disparador cada 30 min y hace la primera carga (correos desde el 21/04/2026).

La secret key da acceso total a la base de datos: queda solo en las propiedades del script de tu cuenta, nunca en el código ni en GitHub.
