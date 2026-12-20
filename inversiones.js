// Pestaña "Inversiones": acciones, fondos y APV desde public.inversiones (última foto por instrumento).
// Los montos viven solo en Supabase.

export function inversionesSnapshot(rows) {
  const ult = new Map()
  for (const r of rows || []) {
    const k = r.cuenta + '|' + r.instrumento
    const prev = ult.get(k)
    if (!prev || String(r.fecha) > String(prev.fecha) || (r.fecha === prev.fecha && (r.id || 0) > (prev.id || 0))) ult.set(k, r)
  }
  const items = [...ult.values()].map(r => ({ ...r, costo: r.costo == null ? null : Number(r.costo), valor: r.valor == null ? null : Number(r.valor), cantidad: r.cantidad == null ? null : Number(r.cantidad) }))
  const acciones = items.filter(i => i.tipo === 'Acción').sort((a, b) => (b.valor || 0) - (a.valor || 0))
  const otros = items.filter(i => i.tipo !== 'Acción')
  const conValor = items.filter(i => i.valor != null)
  const total = conValor.reduce((s, i) => s + i.valor, 0)
  const accCosto = acciones.reduce((s, i) => s + (i.costo || 0), 0), accValor = acciones.reduce((s, i) => s + (i.valor || 0), 0)
  const fecha = items.reduce((m, i) => (String(i.fecha) > m ? String(i.fecha) : m), '')
  return { items, acciones, otros, total, accCosto, accValor, accGanancia: accValor - accCosto, fecha }
}

export function renderInversiones(root, s, h) {
  const { fmt, esc } = h
  if (!root) return
  if (!s.items.length) { root.innerHTML = '<div class="card dashboard-card"><p class="hint">Aún no hay inversiones registradas. Envía a Claude un pantallazo de tu corredora.</p></div>'; return }
  const pct = (g, c) => c ? (g >= 0 ? '+' : '−') + Math.abs(g / c * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + '%' : ''
  const signo = n => (n >= 0 ? '+' : '−') + fmt(Math.abs(n))
  const fecha = f => f ? new Date(f + 'T12:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const maxV = Math.max(1, ...s.acciones.map(a => a.valor || 0))
  const filaAccion = a => {
    const g = a.valor != null && a.costo != null ? a.valor - a.costo : null
    const precio = a.valor != null && a.cantidad ? a.valor / a.cantidad : null
    const pc = a.costo != null && a.cantidad ? a.costo / a.cantidad : null
    return `<article class="inv-row">
      <div class="inv-top"><div><b>${esc(a.instrumento)}</b><small>${esc(a.nombre || '')}</small></div><div class="inv-val"><b>${a.valor != null ? esc(fmt(a.valor)) : '—'}</b>${g != null ? `<small class="${g >= 0 ? 'pos' : 'neg'}">${esc(signo(g))} · ${esc(pct(g, a.costo))}</small>` : ''}</div></div>
      <div class="inv-bar"><span style="width:${Math.round((a.valor || 0) / maxV * 100)}%"></span></div>
      <dl class="inv-meta"><div><dt>Acciones</dt><dd>${a.cantidad != null ? esc(a.cantidad.toLocaleString('es-CL')) : '—'}</dd></div><div><dt>Precio hoy</dt><dd>${precio != null ? esc(fmt(precio)) : '—'}</dd></div><div><dt>Precio promedio compra</dt><dd>${pc != null ? esc(fmt(pc)) : '—'}</dd></div><div><dt>Invertido</dt><dd>${a.costo != null ? esc(fmt(a.costo)) : '—'}</dd></div></dl>
    </article>`
  }
  const filaOtro = o => `<li><div><b>${esc(o.nombre || o.instrumento)}</b><small>${esc(o.tipo)} · ${esc(o.cuenta)}${o.costo != null ? ' · comprado en ' + esc(fmt(o.costo)) : ''}${o.valor != null && o.costo != null ? ' · ' + esc(pct(o.valor - o.costo, o.costo)) : ''}</small></div><strong>${o.valor != null ? esc(fmt(o.valor)) : 'Sin valor'}</strong></li>`
  root.innerHTML = `<section class="inv-hero">
      <p class="saldo-kicker">INVERSIONES · AL ${esc(fecha(s.fecha).toUpperCase())}</p>
      <p class="saldo-label">Total invertido</p>
      <div class="saldo-big">${esc(fmt(s.total))}</div>
      <div class="saldo-split"><div><small>Acciones</small><b>${esc(fmt(s.accValor))}</b></div><div><small>Ganancia acciones</small><b class="${s.accGanancia >= 0 ? 'pos' : 'neg'}">${esc(signo(s.accGanancia))} · ${esc(pct(s.accGanancia, s.accCosto))}</b></div></div>
      <p class="saldo-note">Ganancia = valor de hoy − lo que pagaste (incluye comisiones). No incluye dividendos recibidos.</p>
    </section>
    <div class="st-heading"><div><p class="eyebrow">ACCIONES CHILE</p><h2>Tus acciones</h2></div><p class="hint">${s.acciones.length} posiciones</p></div>
    <div class="inv-list">${s.acciones.map(filaAccion).join('')}</div>
    <div class="st-heading"><div><p class="eyebrow">OTRAS INVERSIONES</p><h2>Fondos, APV y otros</h2></div></div>
    <ul class="inv-otros card dashboard-card">${s.otros.map(filaOtro).join('')}</ul>
    <p class="hint inv-foot">Acciones y cripto se actualizan solas cada día hábil después del cierre de la bolsa (precios de Yahoo Finance y CoinGecko). Fondo mutuo y APV: envía a Claude un pantallazo para actualizarlos.</p>`
}
