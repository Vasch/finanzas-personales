// Cuadre con el banco: compara saldos reales (tabla saldos_banco) con los movimientos registrados.
// Los montos viven solo en Supabase; este archivo no guarda datos.

const neto = (movs, fuente, desde, hasta) => {
  let n = 0, count = 0
  for (const m of movs) {
    if (m.fuente !== fuente) continue
    const f = String(m.fecha || '').slice(0, 10)
    if (f <= desde || (hasta && f > hasta)) continue
    n += (Number(m.abono) || 0) - (Number(m.cargo) || 0); count++
  }
  return { n, count }
}

/** saldos: filas de saldos_banco de una fuente. Movimientos del mismo día del saldo se cuentan como ya incluidos. */
export function cuadreBanco(movs, saldos, fuente = 'Débito') {
  const lista = (saldos || []).filter(s => s.fuente === fuente)
    .sort((a, b) => (a.fecha + (a.capturado_en || '')).localeCompare(b.fecha + (b.capturado_en || '')))
  if (!lista.length) return null
  const tramos = []
  for (let i = 1; i < lista.length; i++) {
    const a = lista[i - 1], b = lista[i]
    const r = neto(movs, fuente, a.fecha, b.fecha)
    const esperado = Number(a.saldo) + r.n
    tramos.push({ desde: a.fecha, hasta: b.fecha, real: Number(b.saldo), esperado, diff: Number(b.saldo) - esperado, count: r.count })
  }
  const ultimo = lista[lista.length - 1]
  const despues = neto(movs, fuente, ultimo.fecha, null)
  return { fuente, ultimo: { ...ultimo, saldo: Number(ultimo.saldo) }, netoDesde: despues.n, countDesde: despues.count, estimado: Number(ultimo.saldo) + despues.n, tramos }
}

export function renderCuadre(root, c, h) {
  const { fmt, esc, onSave } = h
  if (!root) return
  const fecha = f => { const [y, m, d] = String(f).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) }
  const signo = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n))
  let body
  if (!c) {
    body = '<p class="hint">Registra el saldo disponible de tu cuenta corriente para cuadrar la app con el banco.</p>'
  } else {
    const t = c.tramos[c.tramos.length - 1]
    let estado = ''
    if (t) {
      if (Math.abs(t.diff) <= 1) estado = `<p class="cuadre-ok">✓ Cuadrado entre el ${esc(fecha(t.desde))} y el ${esc(fecha(t.hasta))}.</p>`
      else estado = `<p class="cuadre-warn">⚠ Entre el ${esc(fecha(t.desde))} y el ${esc(fecha(t.hasta))} hay ${esc(signo(t.diff))} de diferencia: ${t.diff < 0 ? 'faltan gastos o traspasos por registrar' : 'faltan abonos por registrar, o hay gastos duplicados'}.</p>`
    }
    body = `<div class="cuadre-grid">
      <div><small>Saldo real · ${esc(fecha(c.ultimo.fecha))}</small><strong>${esc(fmt(c.ultimo.saldo))}</strong></div>
      <div><small>Movimientos desde entonces</small><strong>${esc(signo(c.netoDesde))}</strong><span>${c.countDesde} registrado${c.countDesde === 1 ? '' : 's'}</span></div>
      <div class="accent"><small>Saldo estimado hoy</small><strong>${esc(fmt(c.estimado))}</strong></div>
    </div>${estado}`
  }
  root.innerHTML = `<section class="card dashboard-card cuadre-card" aria-label="Cuadre con el banco">
    <div class="cuadre-head"><h2>Cuadre con el banco</h2><span class="hint">Cuenta corriente</span></div>
    ${body}
    <form class="cuadre-form"><label for="cuadre-monto">Saldo disponible hoy</label><input id="cuadre-monto" inputmode="numeric" autocomplete="off" placeholder="Ej: 1.250.000" required><button type="submit">Cuadrar</button><span class="cuadre-status" aria-live="polite"></span></form>
  </section>`
  const form = root.querySelector('form')
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const st = form.querySelector('.cuadre-status')
    const monto = Number(String(form.querySelector('input').value).replace(/[^\d-]/g, ''))
    if (!Number.isFinite(monto) || !String(form.querySelector('input').value).match(/\d/)) { st.textContent = 'Escribe un monto.'; return }
    st.textContent = 'Guardando…'
    try { await onSave(monto); st.textContent = '' } catch (err) { st.textContent = 'No se pudo guardar.'; console.warn(err) }
  })
}
