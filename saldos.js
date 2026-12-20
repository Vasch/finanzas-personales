// Saldo de la cuenta corriente: parte del último saldo real (tabla saldos_banco) y le suma
// lo registrado después. Los montos viven solo en Supabase; este archivo no guarda datos.

const dia = m => String(m.fecha || '').slice(0, 10)
const desdeHasta = (movs, fuente, desde, hasta) => movs.filter(m => m.fuente === fuente && dia(m) > desde && (!hasta || dia(m) <= hasta))
// Traspasos entre cuentas propias y pagos de tarjeta mueven plata, pero no son ingresos ni gastos.
const esTraspaso = m => m.tipo === 'Movimiento interno' || m.tipo === 'Excluir'
const sumar = list => list.reduce((r, m) => {
  const ab = Number(m.abono) || 0, ca = Number(m.cargo) || 0
  if (esTraspaso(m)) r.traspasos += ab - ca; else { r.ingresos += ab; r.gastos += ca }
  return r
}, { ingresos: 0, gastos: 0, traspasos: 0 })

const tsMov = m => m.created_at ? new Date(String(m.created_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(m.created_at)) ? '' : 'Z')).getTime() : null
// ¿El movimiento ocurrió después del momento del saldo? Mismo día: se decide por la hora en que se registró.
const despuesDe = (m, ancla) => {
  const d = String(m.fecha || '').slice(0, 10), ad = ancla.fecha
  if (d !== ad) return d > ad
  const t = tsMov(m), a = ancla.capturado_en ? new Date(ancla.capturado_en).getTime() : null
  return t != null && a != null ? t > a : false
}

/** Deuda de tarjetas de crédito: último saldo informado (fuente 'TC') + compras con tarjeta − pagos − abonos a la tarjeta. */
export function deudaTarjeta(movs, saldos) {
  const ancla = (saldos || []).filter(s => s.fuente === 'TC').sort((a, b) => (a.fecha + (a.capturado_en || '')).localeCompare(b.fecha + (b.capturado_en || ''))).at(-1)
  if (!ancla) return null
  let compras = 0, pagos = 0, abonos = 0
  for (const m of movs) {
    if (!despuesDe(m, ancla)) continue
    if (m.fuente === 'TC') { compras += Number(m.cargo) || 0; abonos += Number(m.abono) || 0 }
    else if (m.categoria === 'Pago Tarjeta de Crédito') pagos += Number(m.cargo) || 0
  }
  return { base: Number(ancla.saldo), fecha: ancla.fecha, compras, pagos, abonos, deuda: Math.max(0, Math.round(Number(ancla.saldo) + compras - pagos - abonos)) }
}

/** saldos: filas de saldos_banco. Los movimientos del mismo día de un saldo se dan por incluidos en él. */
export function cuadreBanco(movs, saldos, fuente = 'Débito') {
  const lista = (saldos || []).filter(s => s.fuente === fuente)
    .sort((a, b) => (a.fecha + (a.capturado_en || '')).localeCompare(b.fecha + (b.capturado_en || '')))
  if (!lista.length) return null
  const tramos = []
  for (let i = 1; i < lista.length; i++) {
    const a = lista[i - 1], b = lista[i], s = sumar(desdeHasta(movs, fuente, a.fecha, b.fecha))
    const esperado = Number(a.saldo) + s.ingresos - s.gastos + s.traspasos
    tramos.push({ desde: a.fecha, hasta: b.fecha, real: Number(b.saldo), esperado, diff: Number(b.saldo) - esperado })
  }
  const ultimo = lista[lista.length - 1]
  const despues = desdeHasta(movs, fuente, ultimo.fecha, null).sort((a, b) => dia(b).localeCompare(dia(a)) || (b.id || 0) - (a.id || 0))
  const s = sumar(despues)
  return { fuente, ultimo: { ...ultimo, saldo: Number(ultimo.saldo) }, ingresos: s.ingresos, gastos: s.gastos, traspasos: s.traspasos, netoDesde: s.ingresos - s.gastos + s.traspasos, countDesde: despues.length, movimientos: despues, estimado: Number(ultimo.saldo) + s.ingresos - s.gastos + s.traspasos, tramos }
}

export function renderCuadre(root, c, h) {
  const { fmt, esc, onSave, onAll } = h, mp = h.mp && Number.isFinite(h.mp.saldo) ? h.mp : null, tc = h.tc || null
  const name = typeof h.merchantName === 'function' ? h.merchantName : m => String(m.descripcion || '')
  if (!root) return
  const fecha = f => { const [y, m, d] = String(f).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) }
  const form = (abierto) => `<details class="saldo-update"${abierto ? ' open' : ''}><summary>${c ? 'Actualizar con el saldo del banco' : 'Ingresar saldo del banco'}</summary>
    <form class="cuadre-form"><label for="cuadre-monto">Saldo disponible hoy</label><input id="cuadre-monto" inputmode="numeric" autocomplete="off" placeholder="Ej: 1.250.000" required><button type="submit">Guardar</button><span class="cuadre-status" aria-live="polite"></span></form></details>`
  if (!c) {
    root.innerHTML = `<section class="saldo-hero" aria-label="Saldo de la cuenta corriente"><p class="saldo-kicker">CUENTA CORRIENTE</p><p class="saldo-label">Saldo disponible</p><div class="saldo-big">—</div><p class="saldo-note">Ingresa el saldo que muestra tu banco y la app irá sumando y restando cada movimiento.</p>${form(true)}</section>`
  } else {
    const t = c.tramos[c.tramos.length - 1]
    const estado = !t ? '' : Math.abs(t.diff) <= 1
      ? `<p class="cuadre-ok">✓ Cuadra con el banco (${esc(fecha(t.desde))} → ${esc(fecha(t.hasta))})</p>`
      : `<p class="cuadre-warn">⚠ Entre el ${esc(fecha(t.desde))} y el ${esc(fecha(t.hasta))} hay ${esc((t.diff > 0 ? '+' : '−') + fmt(Math.abs(t.diff)))} sin explicar: ${t.diff < 0 ? 'faltan gastos o traspasos por registrar' : 'faltan abonos por registrar, o hay gastos duplicados'}.</p>`
    const top = c.movimientos.slice(0, 5)
    const filas = top.map(m => {
      const v = (Number(m.abono) || 0) - (Number(m.cargo) || 0)
      return `<li><span class="saldo-mov-name">${esc(name(m))}</span><small>${esc(fecha(dia(m)))}</small><b class="${v >= 0 ? 'pos' : 'neg'}">${esc((v >= 0 ? '+' : '−') + fmt(Math.abs(v)))}</b></li>`
    }).join('')
    root.innerHTML = `<section class="saldo-hero" aria-label="Saldo de la cuenta corriente">
      <div class="saldo-head"><p class="saldo-kicker">${mp ? 'MIS CUENTAS' : 'CUENTA CORRIENTE'}</p><small>${c.countDesde ? 'Estimado con lo registrado' : 'Igual al banco'}</small></div>
      <p class="saldo-label">${mp || tc ? 'Total disponible hoy' + (tc ? ' (descontando la tarjeta)' : '') : 'Saldo disponible hoy'}</p>
      <div class="saldo-big">${esc(fmt(c.estimado + (mp ? mp.saldo : 0) - (tc ? tc.deuda : 0)))}</div>
      ${mp || tc ? `<div class="saldo-split"><div><small>Cuenta corriente</small><b>${esc(fmt(c.estimado))}</b></div>${mp ? `<div><small>Mercado Pago</small><b>${esc(fmt(mp.saldo))}</b></div>` : ''}${tc ? `<div><small>Tarjeta por pagar</small><b class="${tc.deuda ? 'neg' : 'pos'}">${tc.deuda ? '−' + esc(fmt(tc.deuda)) : '$0 ✓'}</b></div>` : ''}</div>${tc ? `<p class="saldo-note">Tarjeta: ${esc(fmt(tc.base))} al ${esc(fecha(tc.fecha))} + compras ${esc(fmt(tc.compras))} − pagos ${esc(fmt(tc.pagos + tc.abonos))}.</p>` : ''}<p class="saldo-sub">Cuenta corriente</p>` : ''}
      <ol class="saldo-steps">
        <li><span>Saldo en el banco · ${esc(fecha(c.ultimo.fecha))}</span><b>${esc(fmt(c.ultimo.saldo))}</b></li>
        <li><span>+ Ingresos desde entonces</span><b class="pos">+${esc(fmt(c.ingresos))}</b></li>
        <li><span>− Gastos desde entonces</span><b class="neg">−${esc(fmt(c.gastos))}</b></li>
        ${c.traspasos ? `<li><span>↔ Traspasos a tus cuentas y pago de tarjetas</span><b>${c.traspasos > 0 ? '+' : '−'}${esc(fmt(Math.abs(c.traspasos)))}</b></li>` : ''}
        <li class="total"><span>= Saldo estimado</span><b>${esc(fmt(c.estimado))}</b></li>
      </ol>
      ${estado}
      ${top.length ? `<div class="saldo-movs"><p class="saldo-sub">Últimos movimientos</p><ul>${filas}</ul>${c.countDesde > top.length ? `<button type="button" class="saldo-all">Ver los ${c.countDesde}</button>` : ''}</div>` : `<p class="saldo-note">Sin movimientos nuevos desde el ${esc(fecha(c.ultimo.fecha))}.</p>`}
      ${form(false)}
    </section>`
    root.querySelector('.saldo-all')?.addEventListener('click', () => onAll?.(c.ultimo.fecha))
  }
  const f = root.querySelector('form')
  f.addEventListener('submit', async e => {
    e.preventDefault()
    const st = f.querySelector('.cuadre-status'), raw = String(f.querySelector('input').value)
    const monto = Number(raw.replace(/[^\d-]/g, ''))
    if (!/\d/.test(raw) || !Number.isFinite(monto)) { st.textContent = 'Escribe un monto.'; return }
    st.textContent = 'Guardando…'
    try { await onSave(monto); st.textContent = '' } catch (err) { st.textContent = 'No se pudo guardar.'; console.warn(err) }
  })
}
