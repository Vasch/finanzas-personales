// Departamento: dividendos, gastos comunes y costos de compra. Analítica de solo lectura.
// Las condiciones del crédito vienen de la tabla credito_hipotecario (comunicación trimestral del banco);
// los pagos reales vienen de movimientos. Los montos futuros son estimaciones en UF.
const validMonth = k => /^\d{4}-(0[1-9]|1[0-2])$/.test(k)
export function addMonth(k, n) { if (!validMonth(k)) return ''; const [y, m] = k.split('-').map(Number); const a = y * 12 + m - 1 + n; return Math.floor(a / 12) + '-' + String(a % 12 + 1).padStart(2, '0') }
const month = m => String(m.fecha || '').slice(0, 7)
const amount = m => Math.max(0, Number(m.cargo) || 0)
const sum = rows => rows.reduce((s, m) => s + amount(m), 0)
const PURCHASE = ['Crédito Hipotecario (PIE)', 'Crédito Hipotecario: Corredora de Propiedades', 'Crédito Hipotecario: Gastos Administrativos']
export const isDividend = m => m.categoria === 'Crédito Hipotecario' && /dividendo/i.test(m.descripcion || '') && amount(m) > 0
const isCommonFee = m => m.categoria === 'Gastos Comunes' && amount(m) > 0

// Tasa mensual implícita: la que lleva el crédito original al saldo informado por el banco en fecha_ref.
function tasaMensual(c) {
  const L = Number(c.monto_credito_uf), n = Number(c.plazo_cuotas), k = Number(c.cuotas_pagadas_ref), B = Number(c.saldo_uf_ref)
  if (!(L > 0 && n > 0 && k >= 0 && B > 0)) return null
  const saldo = r => { const P = L * r / (1 - (1 + r) ** -n), f = (1 + r) ** k; return L * f - P * (f - 1) / r }
  let lo = 1e-5, hi = 0.03
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (saldo(mid) > B) hi = mid; else lo = mid }
  return (lo + hi) / 2
}
export const COSTO_VENTA = 0.0238 // corredora 2% + IVA

/** Saldo de la deuda en UF después de `pagadas` cuotas y lo recuperable si se vende al precio de compra. */
export function deptoPatrimonio(c, pagadas, uf) {
  if (!c) return null
  const r = tasaMensual(c), L = Number(c.monto_credito_uf), n = Number(c.plazo_cuotas)
  let saldo = Number(c.saldo_uf_ref)
  if (r) { const P = L * r / (1 - (1 + r) ** -n); for (let i = Number(c.cuotas_pagadas_ref); i < pagadas; i++) saldo = saldo * (1 + r) - P }
  saldo = Math.max(0, saldo)
  const precio = Number(c.precio_uf), costoVenta = precio * COSTO_VENTA
  const propioUF = precio - saldo, recuperableUF = propioUF - costoVenta
  return { saldoUF: saldo, precioUF: precio, propioUF, costoVentaUF: costoVenta, recuperableUF, amortizadoUF: L - saldo, pieUF: Number(c.pie_uf),
    pctPropio: propioUF / precio, tasaAnual: r ? ((1 + r) ** 12 - 1) : null, uf,
    recuperable: uf ? Math.round(recuperableUF * uf) : null, propio: uf ? Math.round(propioUF * uf) : null, saldoCLP: uf ? Math.round(saldo * uf) : null, precioCLP: uf ? Math.round(precio * uf) : null }
}

export function deptoSnapshot(movs, credit, nowMonth, ufHoy = null) {
  const dividends = movs.filter(isDividend).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  const c = credit || null
  let paid = dividends.length, offset = 0
  if (c) {
    const ref = String(c.fecha_ref)
    const before = dividends.filter(m => String(m.fecha) <= ref).length
    offset = Number(c.cuotas_pagadas_ref) - before
    paid = Number(c.cuotas_pagadas_ref) + dividends.filter(m => String(m.fecha) > ref).length
  }
  const numbered = dividends.map((m, i) => ({ ...m, cuota: i + 1 + offset }))
  const last = numbered.at(-1) || null
  const total = c ? Number(c.plazo_cuotas) : null
  const remaining = total ? Math.max(0, total - paid) : null
  const divUF = c ? Number(c.dividendo_uf) : null
  // UF implícita: monto en pesos del último dividendo dividido por su valor en UF.
  const ufImplicita = c && last && divUF > 0 ? amount(last) / divUF : null
  const uf = ufHoy || ufImplicita
  const remainingUF = remaining != null && divUF ? remaining * divUF : null
  const first = c ? String(c.primera_cuota).slice(0, 7) : ''
  const endMonth = c && validMonth(first) ? addMonth(first, total - 1) : ''
  const nextMonth = last ? addMonth(month(last), 1) : first
  const nextDay = c?.dia_pago ? String(c.dia_pago).padStart(2, '0') : ''

  const fees = movs.filter(isCommonFee).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
  const window = Array.from({ length: 12 }, (_, i) => addMonth(nowMonth, i - 11))
  const feeMonths = window.map(key => ({ key, total: sum(fees.filter(m => month(m) === key)) }))
  const fees12 = feeMonths.reduce((s, x) => s + x.total, 0)
  const feeAvg = Math.round(fees12 / 12)

  const purchaseRows = movs.filter(m => amount(m) > 0 && (PURCHASE.includes(m.categoria) || (m.categoria === 'Crédito Hipotecario' && !isDividend(m))))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  const purchaseTotal = sum(purchaseRows)

  return {
    credit: c, dividends: numbered, paid, total, remaining, last, uf, divUF, remainingUF,
    remainingCLP: remainingUF != null && uf ? remainingUF * uf : null,
    debtUF: c?.saldo_uf_ref != null ? Number(c.saldo_uf_ref) : null,
    paidCLP: sum(dividends), endMonth, nextMonth, nextDay,
    fees, feeMonths, fees12, feeAvg,
    monthlyCost: (last ? amount(last) : 0) + feeAvg,
    purchaseRows, purchaseTotal,
    patrimonio: c ? deptoPatrimonio(c, paid, uf) : null
  }
}

// Los nombres de comercios y personas vienen de comercios_homologados (Supabase), nunca del código.
const purchaseName = (m, name) => {
  const d = String(m.descripcion || '')
  if (m.categoria === 'Crédito Hipotecario (PIE)') return 'Pie'
  if (/corredora/i.test(m.categoria)) return 'Corredora de propiedades'
  if (/tasaci/i.test(d)) return 'Tasación'
  if (/notar/i.test(d)) return 'Notaría'
  if (/operacional/i.test(d)) return 'Gastos operacionales del crédito'
  if (/comisi.*vale vista/i.test(d)) return 'Comisión vale vista'
  return name(m)
}
const ufFmt = (n, dec = 1) => 'UF ' + Number(n).toLocaleString('es-CL', { minimumFractionDigits: dec, maximumFractionDigits: dec })
const icon = p => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' + p + '"/></svg>'
const homeIcon = icon('M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6')
const bankIcon = icon('M3 9 12 4l9 5M4 9h16M6 9v8m4-8v8m4-8v8m4-8v8M3 20h18')
const buildingIcon = icon('M5 21V4h10v17M15 9h4v12M8 8h1m2 0h1M8 12h1m2 0h1M8 16h1m2 0h1M3 21h18')
const keyIcon = icon('M14 7a4 4 0 1 1-3.5 6L4 19.5V21h3v-2h2v-2h2l1.5-1.5A4 4 0 0 1 14 7ZM16 9h.01')

export function renderDepto(root, movs, credit, h) {
  const { fmt, esc, nombreMes, nowMonth } = h
  const name = typeof h.merchantName === 'function' ? h.merchantName : m => String(m.descripcion || '')
  const s = deptoSnapshot(movs, credit, nowMonth, h.ufHoy || null)
  const pct = s.total ? Math.min(100, s.paid / s.total * 100) : 0
  const pctTxt = pct.toLocaleString('es-CL', { maximumFractionDigits: 1 }) + '%'
  const refDate = s.credit ? new Date(String(s.credit.fecha_ref) + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const date = f => new Date(String(f) + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

  const hero = s.credit
    ? '<div class="dep-hero"><div><p class="eyebrow">' + esc(String(s.credit.nombre || 'DEPARTAMENTO').toUpperCase()) + '</p><h2>Tu departamento.</h2><p class="dep-lead">Dividendos pagados del crédito hipotecario</p><div class="dep-count"><strong>' + s.paid + '</strong><span>de ' + s.total + ' dividendos</span></div><div class="dep-progress" role="img" aria-label="' + pctTxt + ' del crédito pagado en cuotas"><i style="width:' + pct + '%"></i></div><p class="dep-sub"><b>Quedan ' + s.remaining + '</b> · ' + pctTxt + ' de las cuotas · último dividendo en ' + esc(nombreMes(s.endMonth)) + '</p></div></div>'
    : '<div class="dep-hero"><div><p class="eyebrow">DEPARTAMENTO</p><h2>Tu departamento.</h2><p class="dep-lead">Faltan las condiciones del crédito para calcular cuántos dividendos quedan.</p></div></div>'

  const kpis = '<div class="dep-kpis">' +
    '<div class="dep-kpi accent"><small>Falta por pagar (estimado)</small><strong>' + (s.remainingCLP != null ? fmt(s.remainingCLP) : '—') + '</strong><span>' + (s.remainingUF != null ? ufFmt(s.remainingUF) + ' · ' + s.remaining + ' × ' + ufFmt(s.divUF, 4) : 'Sin datos del crédito') + '</span></div>' +
    '<div class="dep-kpi"><small>Deuda según el banco</small><strong>' + (s.debtUF != null ? ufFmt(s.debtUF) : '—') + '</strong><span>' + (s.debtUF != null && s.uf ? '≈ ' + fmt(s.debtUF * s.uf) + ' · al ' + esc(refDate) : 'Saldo del crédito') + '</span></div>' +
    '<div class="dep-kpi"><small>Costo mensual del depto</small><strong>' + fmt(s.monthlyCost) + '</strong><span>Último dividendo ' + fmt(s.last ? amount(s.last) : 0) + ' + gasto común promedio ' + fmt(s.feeAvg) + '</span></div>' +
    '<div class="dep-kpi"><small>Ya pagado en dividendos</small><strong>' + fmt(s.paidCLP) + '</strong><span>' + s.dividends.length + ' cargos registrados en tu cuenta</span></div>' +
    '</div>'

  const divRows = [...s.dividends].reverse().map(m => '<div class="plan-row"><span class="plan-dot" style="background:#8fa8ff"></span><span><b>Cuota ' + m.cuota + (s.total ? ' de ' + s.total : '') + '</b><small>' + esc(date(m.fecha)) + '</small></span><strong>' + fmt(amount(m)) + '</strong></div>').join('')
  const nextTxt = s.remaining ? 'Próximo: cuota ' + (s.paid + 1) + ' · cerca del ' + (s.nextDay ? Number(s.nextDay) + ' de ' : '') + esc(nombreMes(s.nextMonth)) + (s.uf && s.divUF ? ' · ≈ ' + fmt(s.divUF * s.uf) : '') : 'Crédito pagado'
  const divCard = '<section class="plan-card" id="dep-dividendos"><div class="plan-heading"><span class="plan-icon blue">' + bankIcon + '</span><div><h3>Dividendos</h3><p class="hint">' + nextTxt + '</p></div></div><div class="plan-list">' + (divRows || '<p class="hint">Aún no hay dividendos registrados.</p>') + '</div><p class="plan-note">Los montos son los cargos reales de tu cuenta corriente. El dividendo está en UF (hoy ' + (s.divUF ? ufFmt(s.divUF, 4) : '—') + ', incluye seguros de desgravamen e incendio), así que en pesos sube un poco cada mes con la UF. La primera cuota incluyó intereses y seguros del período inicial.</p></section>'

  const maxFee = Math.max(1, ...s.feeMonths.map(x => x.total))
  const bars = s.feeMonths.map(x => '<div class="dep-bar' + (x.key === nowMonth ? ' is-now' : '') + '" title="' + esc(nombreMes(x.key)) + ': ' + fmt(x.total) + '"><i style="height:' + (x.total / maxFee * 100) + '%"></i><span>' + esc(nombreMes(x.key).slice(0, 3)) + '</span></div>').join('')
  const feeRows = s.fees.slice(0, 24).map(m => '<div class="plan-row"><span class="plan-dot" style="background:#76d4c4"></span><span><b>' + esc(name(m)) + '</b><small>' + esc(date(m.fecha)) + (m.fuente === 'TC' ? ' · tarjeta de crédito' : ' · transferencia') + '</small></span><strong>' + fmt(amount(m)) + '</strong></div>').join('')
  const feeCard = '<section class="plan-card" id="dep-gc"><div class="plan-heading"><span class="plan-icon mint">' + buildingIcon + '</span><div><h3>Gastos comunes</h3><p class="hint">Pagos al edificio en los últimos 12 meses.</p></div></div><div class="plan-duo"><div><small>Pagado en 12 meses</small><strong>' + fmt(s.fees12) + '</strong></div><div><small>Promedio mensual</small><strong>' + fmt(s.feeAvg) + '</strong></div></div><div class="dep-bars" role="img" aria-label="Gastos comunes pagados por mes">' + bars + '</div><details class="plan-detail"><summary>Ver pagos (' + s.fees.length + ')</summary><div class="plan-list">' + (feeRows || '<p class="hint">Sin pagos registrados.</p>') + '</div></details><p class="plan-note">Se agrupan por la fecha en que pagaste, no por el mes que cobra el edificio: un mes sin barra suele estar pagado junto con el siguiente.</p></section>'

  const purchaseGroups = new Map()
  for (const m of s.purchaseRows) { const k = purchaseName(m, name);purchaseGroups.set(k, (purchaseGroups.get(k) || 0) + amount(m)) }
  const purchaseList = [...purchaseGroups.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => '<div class="plan-row"><span class="plan-dot" style="background:#c5a3f5"></span><span><b>' + esc(k) + '</b></span><strong>' + fmt(v) + '</strong></div>').join('')
  const c = s.credit
  const ficha = c ? '<div class="dep-facts"><div><small>Precio</small><b>' + ufFmt(c.precio_uf, 0) + '</b></div><div><small>Pie</small><b>' + ufFmt(c.pie_uf) + '</b></div><div><small>Crédito</small><b>' + ufFmt(c.monto_credito_uf) + '</b></div><div><small>Plazo</small><b>' + Math.round(c.plazo_cuotas / 12) + ' años · tasa ' + esc(String(c.tasa_tipo || '').toLowerCase()) + '</b></div><div><small>CAEV</small><b>' + Number(c.caev).toLocaleString('es-CL') + '%</b></div></div>' : ''
  const buyCard = '<section class="plan-card plan-wide" id="dep-compra"><div class="plan-heading"><span class="plan-icon violet">' + keyIcon + '</span><div><h3>Compra del departamento</h3><p class="hint">Lo que pagaste para comprarlo, aparte de los dividendos.</p></div></div>' + ficha + '<div class="plan-duo dep-duo-one"><div><small>Total pagado en la compra</small><strong>' + fmt(s.purchaseTotal) + '</strong></div></div><div class="plan-list">' + (purchaseList || '<p class="hint">Sin pagos de compra registrados.</p>') + '</div><p class="plan-note">El pie no se cuenta como gasto del mes en el resumen (es patrimonio), pero sí aparece aquí como parte de lo invertido.</p></section>'

  const note = s.credit ? '<p class="plan-note dep-foot">' + homeIcon.replace('<svg', '<svg class="dep-foot-icon"') + ' Cuotas pagadas y saldo según ' + esc(s.credit.fuente || 'el banco') + ', más los dividendos cargados después. "Falta por pagar" multiplica las cuotas que quedan por el dividendo actual en UF y lo convierte con ' + (h.ufHoy ? 'la UF de hoy (' + fmt(s.uf) + ', mindicador.cl)' : 'la UF implícita del último cargo (' + (s.uf ? fmt(s.uf) : '—') + ')') + '; no considera prepagos ni cambios de seguros. Incluye intereses y seguros, por eso es mayor que la deuda.</p>' : ''

  const pt = s.patrimonio
  const pieCLP = s.purchaseRows.filter(m => m.categoria === 'Crédito Hipotecario (PIE)').reduce((t, m) => t + amount(m), 0)
  const interesesCLP = pt && pt.uf ? Math.max(0, s.paidCLP - (pt.amortizadoUF * pt.uf)) : null
  const ufc = v => pt && pt.uf ? ' · ' + fmt(v * pt.uf) : ''
  const recCard = pt ? '<section class="dep-rec"><div class="dep-rec-head"><div><p class="eyebrow">LO QUE ES TUYO</p><h3>Llevas pagado del depto</h3></div><strong>' + (pt.propio != null ? fmt(pt.propio) : ufFmt(pt.propioUF)) + '</strong></div>' +
    '<div class="dep-own" role="img" aria-label="' + (pt.pctPropio * 100).toFixed(1) + '% del departamento pagado"><i class="pie" style="width:' + (pt.pieUF / pt.precioUF * 100) + '%"></i><i class="amort" style="width:' + (pt.amortizadoUF / pt.precioUF * 100) + '%"></i></div>' +
    '<p class="dep-own-txt"><b>' + (pt.pctPropio * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + '% de lo que costó</b> (' + ufFmt(pt.precioUF, 0) + ')</p>' +
    '<ol class="dep-calc"><li><span>Pie</span><b>' + ufFmt(pt.pieUF) + ufc(pt.pieUF) + '</b></li>' +
    '<li><span>+ Capital del crédito pagado en dividendos</span><b>' + ufFmt(pt.amortizadoUF, 2) + ufc(pt.amortizadoUF) + '</b></li>' +
    '<li class="tot"><span>= Llevas pagado</span><b>' + ufFmt(pt.propioUF, 2) + ufc(pt.propioUF) + '</b></li>' +
    '<li><span>Deuda que queda (estimada a hoy)</span><b>' + ufFmt(pt.saldoUF, 2) + ufc(pt.saldoUF) + '</b></li></ol>' +
    '<div class="dep-rec-meta"><div><small>Si vendieras hoy (− corredora 2% + IVA)</small><b>≈ ' + (pt.recuperable != null ? fmt(pt.recuperable) : ufFmt(pt.recuperableUF)) + '</b></div><div><small>Intereses y seguros pagados (no se recuperan)</small><b>' + (interesesCLP != null ? '≈ ' + fmt(interesesCLP) : '—') + '</b></div><div><small>Gastos de compra (no se recuperan)</small><b>' + fmt(Math.max(0, s.purchaseTotal - pieCLP)) + '</b></div></div>' +
    '<p class="plan-note">Sube con cada dividendo que se registra: el capital pagado se calcula con la tasa implícita del crédito' + (pt.tasaAnual ? ' (' + (pt.tasaAnual * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 }) + '% anual)' : '') + ' desde el saldo informado por el banco. Valor en UF del precio de compra (sin plusvalía), en pesos con la UF del día.</p></section>' : ''
  root.innerHTML = hero + recCard + kpis + '<div class="plan-grid">' + divCard + feeCard + buyCard + '</div>' + note
}
