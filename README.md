# Finanzas personales

App web instalable (PWA) para ver ingresos, gastos y ahorro a partir de las cartolas del Banco de Chile.

- **Front:** HTML + JS sin build, publicada en GitHub Pages: https://vasch.github.io/finanzas-personales/
- **Datos y login:** Supabase (proyecto `finanzas-personales`), con RLS: cada usuario solo ve sus filas.
- **Carga automática:** `gmail-sync/` lee los avisos del banco en Gmail cada 30 min (ver su README).
- **Carga manual:** cartola PDF de cuenta corriente (con clave) o XLS de débito / tarjeta de crédito.

## Cómo se clasifica

Cada movimiento se compara con el **diccionario** (texto → categoría + tipo). Al clasificar un movimiento a mano se guarda en el diccionario y se ofrece aplicarlo a los parecidos.

Tipos: `Necesario`, `Prescindible`, `Ingreso`, `Movimiento interno` (traspasos entre cuentas propias), `Excluir` (pagos de tarjeta, para no contar dos veces) y `Sin clasificar`.

Los gastos de $1.000.000 o más se muestran como **extraordinarios** y no cuentan en el gasto normal del mes (constante `UMBRAL_EXTRAORDINARIO` en `app.js`).

## Esquema

`schema.sql` tiene el esquema completo para recrear la base en un proyecto nuevo.

## Mantenimiento

El plan gratis de Supabase pausa el proyecto tras 7 días sin uso. El script de Gmail lo consulta cada 30 minutos, así que no debería volver a pausarse mientras esté instalado.
