// Bloque "Capital total" del Resumen: suma lo líquido, las inversiones y lo pagado del depto,
// con una barra apilada que muestra cómo se arma. Los montos vienen de Supabase y de otros bloques.

export function renderCapital(root, partes, h) {
  const { fmt, esc } = h
  if (!root) return
  const items = partes.filter(p => Number.isFinite(p.valor) && p.valor > 0)
  if (!items.length) { root.innerHTML = ''; return }
  const total = items.reduce((s, p) => s + p.valor, 0)
  const pct = v => (v / total * 100)
  const barra = items.map(p => `<i style="width:${pct(p.valor)}%;background:${p.color}" title="${esc(p.nombre)}: ${esc(fmt(p.valor))}"></i>`).join('')
  const filas = items.map(p => `<li><span class="cap-dot" style="background:${p.color}"></span><span class="cap-name">${esc(p.nombre)}<small>${esc(p.detalle || '')}</small></span><b>${esc(fmt(p.valor))}</b><em>${pct(p.valor).toLocaleString('es-CL', { maximumFractionDigits: 0 })}%</em></li>`).join('')
  const liquido = items.filter(p => p.liquido).reduce((s, p) => s + p.valor, 0)
  root.innerHTML = `<section class="cap-card" aria-label="Capital total">
    <div class="cap-head"><div><p class="saldo-kicker">CAPITAL TOTAL</p><p class="saldo-label">Todo lo tuyo, sumado</p></div><strong>${esc(fmt(total))}</strong></div>
    <div class="cap-bar" role="img" aria-label="Composición del capital">${barra}</div>
    <ul class="cap-list">${filas}</ul>
    <p class="cap-note">Líquido (disponible ya): ${esc(fmt(liquido))} · ${pct(liquido).toLocaleString('es-CL', { maximumFractionDigits: 0 })}% del total. El depto cuenta lo que llevas pagado de su precio en UF (pie + capital de los dividendos), con la UF de hoy. No resta deudas.</p>
  </section>`
}
