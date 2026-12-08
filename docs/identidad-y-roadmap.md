# Identidad visual y hoja de ruta

## Sistema visual
- Grafito #0B1020, superficie #121A2B, borde #26334B, texto #F3F6FB, secundario #A2AFC3, acento azul #6C96FF.
- Verde, rojo y ámbar se reservan para significados financieros (positivo, negativo, alerta). Evitar adornos que no expliquen datos.
- Icono: F geométrica de dos tonos, con área segura para Android, PNG 192/512 y fondo opaco. Apple touch icon y favicon coordinados. No cambiar el nombre ni el start_url de la PWA.
- Radar separado en radar.js: los agentes que desarrollan importadores deben preservar su integración en app.js e index.html. No reemplazar archivos completos a partir de revisiones antiguas.

## Priorización (propuesta, no implementada salvo identidad y recuperación del radar)
1. Calidad de datos: cobertura por cuenta, cartola y fecha; conciliación verificable; distinguir registrado de disponible. No marcar cobertura completa solo por conteo de registros.
2. Centro de control: calendario de pagos e ingresos previstos, saldo proyectado con saldos iniciales verificados, alertas de liquidez y obligaciones. Flujo previsto separado de movimientos efectivos.
3. Hábitos: recurrentes y suscripciones, análisis de comercios, cambios intermensuales comparables, concentración por categoría; filtros por período y fuente.
4. Patrimonio: saldos por cuenta, deuda, activos, aportes, inversión y rentabilidad separada de depósitos; CLP, UF y moneda original. No confundir transferencias propias con ahorro.
5. Escenarios: amortización, metas, escenarios de gastos y tasas, sin convertir supuestos en transacciones.
6. Usabilidad: columnas configurables, búsqueda, filtros guardados, modo foco móvil, exportación local, controles de privacidad.

## Referencias de producto
- Actual Budget: https://github.com/actualbudget/actual — presupuesto por asignación, transacciones futuras y reportes configurables.
- Firefly III: https://github.com/firefly-iii/firefly-iii — cuentas, categorías, reglas, reportes.
- Ghostfolio: https://github.com/ghostfolio/ghostfolio — portafolio y rendimiento, modo foco.
- Maybe (archivado): https://github.com/maybe-finance/maybe — referencia de interfaz, no dependencia.
- Feedback de Firefly III: https://github.com/orgs/firefly-iii/discussions/12746 — significado coherente de los colores en presupuestos.

La base de datos y la sincronización de ingresos son responsabilidad de la etapa de datos; no realizar migraciones de esquema sin coordinar. Cloudflare sigue pendiente.
