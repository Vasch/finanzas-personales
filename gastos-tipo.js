// Bloque "Necesarios vs prescindibles" del Resumen: mes actual con tope de prescindibles
// (línea punteada) y barras de los últimos meses. El tope vive en public.metas ('tope_prescindible').

export function resumenTipos(movs, nowMonth, { esGasto, esExtra, meses = 6 }) {
  const [y, m] = nowMonth.split('-').map(Number), lista = []
  for (let i = meses - 1; i >= 0; i--) { const d = new Date(y, m - 1 - i, 1); lista.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')) }
  const por = Object.fromEntries(lista.map(k => [k, { mes: k, nec: 0, presc: 0, extra: 0 }]))
  for (const mv of movs) {
    const k = String(mv.fecha || '').slice(0, 7), b = por[k]
    if (!b || !esGasto(mv)) continue
    if (esExtra(mv)) { b.extra += Number(mv.cargo) || 0; continue }
    if (mv.tipo === 'Prescindible') b.presc += Number(mv.cargo) || 0
    else if (mv.tipo === 'Necesario') b.nec += Number(mv.cargo) || 0
  }
  return lista.map(k => por[k])
}

export function renderTipos(root, serie, h) {
  const { fmt, esc, tope, onTope, hoy } = h
  if (!root || !serie.length) return
  const corto = k => new Date(k + '-15').toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')
  const act = serie[serie.length - 1]
  const dia = hoy.getDate(), diasMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate()
  const proy = dia > 0 ? Math.round(act.presc / dia * diasMes) : act.presc
  const resto = tope - act.presc, pasado = resto < 0, enRiesgo = !pasado && proy > tope
  const estado = pasado ? `<b class="neg">Te pasaste ${esc(fmt(-resto))}</b> del tope este mes.`
    : enRiesgo ? `<b class="warn">Te quedan ${esc(fmt(resto))}</b>, pero a este ritmo terminarías en ${esc(fmt(proy))}.`
    : `<b class="pos">Te quedan ${esc(fmt(resto))}</b> para el mes. A este ritmo terminarías en ${esc(fmt(proy))}.`
  const maxH = Math.max(tope * 1.15, act.nec, act.presc, 1)
  const barraH = (label, v, cls, conTope) => `<div class="nt-row"><span class="nt-lab">${label}</span><div class="nt-track">
      <span class="nt-fill ${cls}" style="width:${Math.min(100, v / maxH * 100)}%"></span>
      ${conTope ? `<i class="nt-limit" style="left:${Math.min(100, tope / maxH * 100)}%" title="Tope ${esc(fmt(tope))}"></i>` : ''}
    </div><b>${esc(fmt(v))}</b></div>`
  // Barras por mes (SVG): pares necesario/prescindible y la línea punteada del tope.
  const W = 400, H = 190, pad = { l: 6, r: 6, t: 18, b: 24 }, n = serie.length
  const maxV = Math.max(tope * 1.2, ...serie.map(s => Math.max(s.nec, s.presc)), 1)
  const cw = (W - pad.l - pad.r) / n, bw = Math.min(26, cw / 3.2)
  const yv = v => pad.t + (H - pad.t - pad.b) * (1 - v / maxV)
  let svg = ''
  serie.forEach((s, i) => {
    const x = pad.l + cw * i + cw / 2
    const over = s.presc > tope
    svg += `<rect x="${x - bw - 2}" y="${yv(s.nec)}" width="${bw}" height="${H - pad.b - yv(s.nec)}" rx="4" class="nt-svg-nec"><title>${corto(s.mes)} necesarios ${fmt(s.nec)}</title></rect>`
    svg += `<rect x="${x + 2}" y="${yv(s.presc)}" width="${bw}" height="${H - pad.b - yv(s.presc)}" rx="4" class="${over ? 'nt-svg-over' : 'nt-svg-presc'}"><title>${corto(s.mes)} prescindibles ${fmt(s.presc)}</title></rect>`
    svg += `<text x="${x}" y="${H - 8}" text-anchor="middle" class="nt-svg-lab">${esc(corto(s.mes))}${i === n - 1 ? '*' : ''}</text>`
  })
  svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yv(tope)}" y2="${yv(tope)}" class="nt-svg-tope"/><text x="${W - pad.r}" y="${yv(tope) - 5}" text-anchor="end" class="nt-svg-tl">Tope ${esc(fmt(tope))}</text>`
  const meses = serie.slice(0, -1), sobre = meses.filter(s => s.presc > tope).length
  root.innerHTML = `<section class="nt-card" aria-label="Necesarios y prescindibles">
    <div class="nt-head"><div><p class="saldo-kicker">ESTE MES</p><h3>Necesarios vs prescindibles</h3></div>
      <button type="button" class="nt-edit">Tope: ${esc(fmt(tope))}</button></div>
    ${barraH('Necesarios', act.nec, 'nec', false)}
    ${barraH('Prescindibles', act.presc, pasado ? 'over' : enRiesgo ? 'warn' : 'presc', true)}
    <p class="nt-state">${estado}</p>
    <p class="saldo-sub">Últimos ${n} meses <span class="nt-legend"><i class="k nec"></i>Necesarios <i class="k presc"></i>Prescindibles <i class="k over"></i>Sobre el tope <i class="k tope"></i>Tope</span></p>
    <svg viewBox="0 0 ${W} ${H}" class="nt-svg" role="img" aria-label="Gastos necesarios y prescindibles por mes">${svg}</svg>
    <p class="nt-note">${meses.length ? `Te pasaste del tope en ${sobre} de los últimos ${meses.length} meses. ` : ''}* Mes en curso. No incluye gastos extraordinarios (≥ ${esc(fmt(h.umbral))}).</p>
    <form class="nt-form" hidden><label for="nt-tope">Tope mensual de prescindibles</label><input id="nt-tope" inputmode="numeric" value="${esc(String(tope))}"><button type="submit">Guardar</button><span class="cuadre-status" aria-live="polite"></span></form>
  </section>`
  const form = root.querySelector('.nt-form')
  root.querySelector('.nt-edit').addEventListener('click', () => { form.hidden = !form.hidden; if (!form.hidden) form.querySelector('input').focus() })
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const st = form.querySelector('.cuadre-status'), v = Number(String(form.querySelector('input').value).replace(/[^\d]/g, ''))
    if (!v) { st.textContent = 'Escribe un monto.'; return }
    st.textContent = 'Guardando…'
    try { await onTope(v) } catch (err) { st.textContent = 'No se pudo guardar.'; console.warn(err) }
  })
}
