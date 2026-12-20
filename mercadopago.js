// Bloque "Mercado Pago" del Resumen: ganancias (rentabilidad + cashback), gasto con saldo,
// últimos movimientos y saldo estimado. Lee public.mp_reporte (lo llena la Edge Function).

const mesDe = f => new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }).slice(0, 7)
const diaDe = f => new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
const unidad = r => String(r.datos?.BUSINESS_UNIT || '').trim()
const medio = r => String(r.datos?.PAYMENT_METHOD_TYPE || '').trim()

/** Clasifica una fila del reporte. La rentabilidad diaria llega como SETTLEMENT chico, sin unidad ni medio de pago. */
export function claseMP(r) {
  const n = Number(r.monto_neto) || 0
  if (r.tipo === 'CASHBACK') return 'cashback'
  if (r.tipo === 'SETTLEMENT' && !unidad(r) && !medio(r) && n > 0 && n < 5000) return 'rentabilidad'
  if (r.tipo === 'DISPUTE' || r.tipo === 'REFUND') return n >= 0 ? 'devolucion' : 'compra'
  return n < 0 ? 'compra' : 'ingreso'
}

export function nombreMP(r) {
  const c = claseMP(r), u = unidad(r)
  if (r.descripcion) return r.descripcion
  if (c === 'rentabilidad') return 'Rentabilidad del saldo'
  if (c === 'cashback') return 'Cashback'
  if (c === 'devolucion') return 'Devolución por reclamo'
  if (c === 'compra') return u === 'Mercado Libre' ? 'Compra en Mercado Libre' : 'Pago con saldo de Mercado Pago'
  return 'Ingreso a Mercado Pago'
}

/** extra: traspasos que salieron de Mercado Pago según los correos (movimientos), por si el reporte no los trae. */
export function mpResumen(rows, anclaSaldo, nowMonth, extra = []) {
  const year = nowMonth.slice(0, 4), meses = {}
  let gananciaAnio = 0, rentAnio = 0, cashAnio = 0, gananciaMes = 0, gastoMes = 0
  for (const r of rows) {
    if (!r.fecha) continue
    const m = mesDe(r.fecha), c = claseMP(r), n = Number(r.monto_neto) || 0
    if (c === 'rentabilidad' || c === 'cashback') {
      meses[m] = (meses[m] || 0) + n
      if (m.startsWith(year)) { gananciaAnio += n; if (c === 'rentabilidad') rentAnio += n; else cashAnio += n }
      if (m === nowMonth) gananciaMes += n
    }
    if (c === 'compra' && m === nowMonth) gastoMes += -n
  }
  const serie = []
  for (let i = 11; i >= 0; i--) {
    const [y, mo] = nowMonth.split('-').map(Number), d = new Date(y, mo - 1 - i, 1)
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    serie.push({ mes: k, valor: Math.round(meses[k] || 0) })
  }
  const recientes = rows.filter(r => r.fecha && !['rentabilidad', 'cashback'].includes(claseMP(r)))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 5)
  let saldo = null
  if (anclaSaldo) {
    const desde = new Date(anclaSaldo.capturado_en || anclaSaldo.fecha + 'T23:59:59-03:00').getTime()
    const mov = rows.filter(r => r.fecha && new Date(r.fecha).getTime() > desde)
    let neto = mov.reduce((s, r) => s + (Number(r.monto_neto) || 0), 0)
    const anclaDia = new Date(desde).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
    // Traspasos con tu banco que llegan por correo antes que en el reporte de Mercado Pago (entrada + / salida −).
    for (const e of extra) {
      const monto = (Number(e.abono) || 0) - (Number(e.cargo) || 0), dia = String(e.fecha).slice(0, 10)
      // Mismo día del saldo: cuenta solo si se registró después de tomar ese saldo.
      if (!monto || dia < anclaDia || (dia === anclaDia && !(e.created_at && new Date(String(e.created_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(e.created_at)) ? '' : 'Z')).getTime() > desde))) continue
      const t = new Date(dia + 'T12:00:00-03:00').getTime()
      const yaEsta = rows.some(r => Math.abs((Number(r.monto_neto) || 0) - monto) < 1 && Math.abs(new Date(r.fecha).getTime() - t) < 4 * 86400e3)
      if (!yaEsta) neto += monto
    }
    saldo = { base: Number(anclaSaldo.saldo), fecha: anclaSaldo.fecha, neto, n: mov.length }
    saldo.estimado = Math.round(saldo.base + saldo.neto)
  }
  return { year, gananciaAnio: Math.round(gananciaAnio), rentAnio: Math.round(rentAnio), cashAnio: Math.round(cashAnio), gananciaMes: Math.round(gananciaMes), gastoMes: Math.round(gastoMes), serie, recientes, saldo }
}

export function renderMP(root, d, h) {
  const { fmt, esc, onSaldo } = h
  if (!root) return
  if (!d) { root.innerHTML = ''; return }
  const corto = k => new Date(k + '-15').toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')
  const max = Math.max(1, ...d.serie.map(s => s.valor))
  const barras = d.serie.map(s => `<div class="mp-bar" title="${esc(corto(s.mes))}: ${esc(fmt(s.valor))}"><span style="height:${Math.max(2, Math.round(s.valor / max * 100))}%"></span><small>${esc(corto(s.mes)).slice(0, 1).toUpperCase()}</small></div>`).join('')
  const filas = d.recientes.map(r => {
    const n = Number(r.monto_neto) || 0
    return `<li><span>${esc(nombreMP(r))}</span><small>${esc(new Date(r.fecha).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', timeZone: 'America/Santiago' }))}</small><b class="${n >= 0 ? 'pos' : 'neg'}">${esc((n >= 0 ? '+' : '−') + fmt(Math.abs(n)))}</b></li>`
  }).join('')
  const saldo = d.saldo
    ? `<div class="mp-kpi"><small>Saldo estimado</small><strong>${esc(fmt(d.saldo.estimado))}</strong><span>${esc(fmt(d.saldo.base))} al ${esc(new Date(d.saldo.fecha + 'T12:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }))} ${d.saldo.neto >= 0 ? '+' : '−'} ${esc(fmt(Math.abs(d.saldo.neto)))} después</span></div>`
    : `<div class="mp-kpi"><small>Saldo</small><strong>—</strong><span>Ingrésalo una vez abajo</span></div>`
  root.innerHTML = `<section class="mp-card" aria-label="Mercado Pago">
    <div class="mp-head"><div><p class="saldo-kicker">MERCADO PAGO</p><h2>Tu plata en Mercado Pago</h2></div><span class="mp-live">● Conectado</span></div>
    <div class="mp-kpis">
      ${saldo}
      <div class="mp-kpi accent"><small>Ganancias ${esc(d.year)}</small><strong>+${esc(fmt(d.gananciaAnio))}</strong><span>Rentabilidad ${esc(fmt(d.rentAnio))} · cashback ${esc(fmt(d.cashAnio))}</span></div>
      <div class="mp-kpi"><small>Ganado este mes</small><strong>+${esc(fmt(d.gananciaMes))}</strong><span>Gastado con saldo: ${esc(fmt(d.gastoMes))}</span></div>
    </div>
    <p class="saldo-sub">Ganancias por mes</p>
    <div class="mp-bars">${barras}</div>
    ${filas ? `<p class="saldo-sub">Últimos pagos y abonos</p><ul class="mp-list">${filas}</ul>` : ''}
    <details class="saldo-update"${d.saldo ? '' : ' open'}><summary>${d.saldo ? 'Corregir saldo de Mercado Pago' : 'Ingresar saldo de Mercado Pago'}</summary>
      <form class="cuadre-form"><label for="mp-saldo">Saldo disponible hoy en Mercado Pago</label><input id="mp-saldo" inputmode="numeric" autocomplete="off" placeholder="Ej: 350.000" required><button type="submit">Guardar</button><span class="cuadre-status" aria-live="polite"></span></form></details>
  </section>`
  const f = root.querySelector('form')
  f.addEventListener('submit', async e => {
    e.preventDefault()
    const st = f.querySelector('.cuadre-status'), raw = String(f.querySelector('input').value), monto = Number(raw.replace(/[^\d-]/g, ''))
    if (!/\d/.test(raw) || !Number.isFinite(monto)) { st.textContent = 'Escribe un monto.'; return }
    st.textContent = 'Guardando…'
    try { await onSaldo(monto); st.textContent = '' } catch (err) { st.textContent = 'No se pudo guardar.'; console.warn(err) }
  })
}
