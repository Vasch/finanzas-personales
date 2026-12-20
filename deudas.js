// Pestaña "Deudas": estado de cada deuda (tabla public.deudas) y sus pagos, tomados de los
// movimientos con la misma categoría (no se duplican pagos). Los montos viven solo en Supabase.

/** ind: indicadores del día ({utm:{valor}, uf:{valor}}); convierte saldos y cuotas en UTM/UF a pesos de hoy. */
export function deudasSnapshot(deudas, movs, ind = null, historicos = []) {
  const lista = (deudas || []).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0)).map(d => {
    const deMovs = (movs || []).filter(m => m.categoria === d.categoria && Number(m.cargo) > 0)
      .map(m => ({ fecha: String(m.fecha).slice(0, 10), monto: Number(m.cargo) || 0, descripcion: m.descripcion || '', fuente: m.fuente || '' }))
    const dia = f => new Date(f + 'T12:00').getTime()
    // Pagos anteriores a los movimientos cargados (comprobantes): se agregan si no hay ya uno igual ±3 días.
    const extra = (historicos || []).filter(h => h.categoria === d.categoria)
      .map(h => ({ fecha: String(h.fecha).slice(0, 10), monto: Number(h.monto) || 0, descripcion: h.descripcion || '', fuente: h.fuente || 'Histórico', historico: true }))
      .filter(h => !deMovs.some(m => m.monto === h.monto && Math.abs(dia(m.fecha) - dia(h.fecha)) <= 3 * 86400e3))
    const pagos = [...deMovs, ...extra].sort((a, b) => b.fecha.localeCompare(a.fecha))
    const porAnio = {}
    for (const p of pagos) porAnio[p.fecha.slice(0, 4)] = (porAnio[p.fecha.slice(0, 4)] || 0) + p.monto
    const total = pagos.reduce((s, p) => s + p.monto, 0)
    const desde = pagos.length ? pagos[pagos.length - 1].fecha : null
    const anioCuota = d.cuota_anual_anio ? String(d.cuota_anual_anio) : null
    const unidad = d.cuota_unidad && ind ? ind[String(d.cuota_unidad).toLowerCase()] : null
    let saldo = d.saldo == null ? null : Number(d.saldo), cuota = d.cuota_anual == null ? null : Number(d.cuota_anual), saldoFecha = d.saldo_fecha, valorUnidad = null
    if (unidad?.valor) {
      valorUnidad = unidad.valor
      // Como el acreedor: cada cuota se redondea a pesos y luego se suman las que faltan.
      if (d.cuota_en_unidad != null && d.cuotas_restantes != null) { saldo = d.cuotas_restantes * Math.round(Number(d.cuota_en_unidad) * unidad.valor); saldoFecha = unidad.fecha || saldoFecha }
      else if (d.saldo_en_unidad != null) { saldo = Math.round(Number(d.saldo_en_unidad) * unidad.valor); saldoFecha = unidad.fecha || saldoFecha }
      if (d.cuota_en_unidad != null) cuota = Math.round(Number(d.cuota_en_unidad) * unidad.valor)
    }
    return { ...d, saldo, saldo_fecha: saldoFecha, valorUnidad, cuota_anual: cuota, pagos, porAnio, total, desde, pagadoAnioCuota: anioCuota ? (porAnio[anioCuota] || 0) : null }
  })
  const vigentes = lista.filter(d => d.estado !== 'Saldado')
  return {
    lista,
    vigentes: vigentes.length,
    saldadas: lista.length - vigentes.length,
    saldoConocido: vigentes.filter(d => d.saldo != null).reduce((s, d) => s + d.saldo, 0),
    saldoPorConfirmar: vigentes.some(d => d.saldo == null),
    totalPagado: lista.reduce((s, d) => s + d.total, 0),
  }
}

export function renderDeudas(root, s, h) {
  const { fmt, esc } = h
  if (!root) return
  if (!s.lista.length) { root.innerHTML = '<div class="card dashboard-card"><p class="hint">Sin deudas registradas.</p></div>'; return }
  const fecha = f => f ? new Date(f + 'T12:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const card = d => {
    const saldado = d.estado === 'Saldado'
    const anios = Object.keys(d.porAnio).sort()
    const max = Math.max(1, ...anios.map(a => d.porAnio[a]))
    const barras = anios.map(a => `<div class="deu-y"><small>${esc(a)}</small><div class="deu-track"><span style="width:${Math.max(2, Math.round(d.porAnio[a] / max * 100))}%"></span></div><b>${esc(fmt(d.porAnio[a]))}${d.inicio && Number(a) >= d.inicio && d.cuota_en_unidad && Number(a) < d.inicio + (d.cuotas_pagadas || 0) ? ' ✓' : ''}</b></div>`).join('')
    const grandes = d.pagos.filter(p => p.monto >= 500000)
    const filas = d.pagos.map(p => `<li><span>${esc(p.descripcion)}${p.historico ? ' · comprobante' : ''}</span><small>${esc(fecha(p.fecha))}</small><b>${esc(fmt(p.monto))}</b></li>`).join('')
    const saldoTxt = saldado ? fmt(0) : d.saldo != null ? fmt(d.saldo) : 'Por confirmar'
    return `<article class="deu-card ${saldado ? 'ok' : 'open'}">
      <div class="deu-head"><div><h3>${esc(d.nombre)}</h3><small>${saldado && d.fecha_cierre ? 'Saldado el ' + esc(fecha(d.fecha_cierre)) : d.saldo_fecha ? 'Saldo al ' + esc(fecha(d.saldo_fecha)) + (d.cuota_unidad ? ', ' + (d.saldo_en_unidad != null ? esc(Number(d.saldo_en_unidad).toLocaleString('es-CL', { maximumFractionDigits: 3 })) + ' ' : '') + esc(d.cuota_unidad) + (d.valorUnidad ? ' × ' + esc(fmt(d.valorUnidad)) : '') : '') : 'Vigente'}</small></div><span class="deu-pill">${saldado ? '✓ Saldado' : '● Vigente'}</span></div>
      <div class="deu-kpis">
        <div><small>Saldo pendiente</small><strong class="${saldado ? 'pos' : d.saldo == null ? 'warn' : ''}">${esc(saldoTxt)}</strong></div>
        <div><small>Pagos registrados${d.desde ? ' desde ' + esc(fecha(d.desde)) : ''}</small><strong>${esc(fmt(d.total))}</strong><span>${d.pagos.length} pago${d.pagos.length === 1 ? '' : 's'}</span></div>
        ${d.cuota_anual != null ? `<div><small>Próxima cuota${d.proximo_vencimiento ? ' · vence ' + esc(fecha(d.proximo_vencimiento)) : ''}</small><strong>${esc(fmt(d.cuota_anual))}</strong><span>${d.cuota_en_unidad != null ? esc(Number(d.cuota_en_unidad).toLocaleString('es-CL', { maximumFractionDigits: 3 })) + ' ' + esc(d.cuota_unidad || '') + ' · ' : ''}valor de hoy</span></div>` : ''}
      </div>
      ${d.cuotas_totales && d.monto_original_unidad ? `<p class="deu-note">Deuda original: ${esc(d.cuotas_totales)} cuotas · ${esc(Number(d.monto_original_unidad).toLocaleString('es-CL', { maximumFractionDigits: 3 }))} ${esc(d.cuota_unidad || '')}${d.valorUnidad ? ' (≈ ' + esc(fmt(Number(d.monto_original_unidad) * d.valorUnidad)) + ' hoy)' : ''}${d.inicio ? ' · cobro desde ' + esc(d.inicio) : ''}.</p>` : ''}
      ${d.cuotas_restantes != null ? (() => {
        const tot = (d.cuotas_pagadas || 0) + d.cuotas_restantes, ok = d.cuotas_pagadas || 0
        const y0 = d.proximo_vencimiento ? Number(d.proximo_vencimiento.slice(0, 4)) - ok : null
        const celdas = Array.from({ length: tot }, (_, i) => `<span class="${i < ok ? 'paid' : ''}" title="${y0 ? y0 + i : ''}">${y0 ? String(y0 + i).slice(2) : ''}</span>`).join('')
        return `<p class="saldo-sub">Cuotas: ${ok} pagadas · ${d.cuotas_restantes} por pagar${d.ultimo_vencimiento ? ' · última ' + esc(fecha(d.ultimo_vencimiento)) : ''}</p><div class="deu-cuotas">${celdas}</div>`
      })() : ''}
      ${grandes.length ? `<p class="saldo-sub">${saldado ? 'Pagos de cierre' : 'Pagos grandes'}</p><ul class="deu-list">${grandes.map(p => `<li><span>${esc(p.descripcion)}</span><small>${esc(fecha(p.fecha))}</small><b>${esc(fmt(p.monto))}</b></li>`).join('')}</ul>` : ''}
      ${anios.length ? `<p class="saldo-sub">Pagado por año${d.cuota_en_unidad ? ' (✓ = cuota del año pagada)' : ''}</p><div class="deu-years">${barras}</div>` : ''}
      ${d.nota ? `<p class="deu-note">${esc(d.nota)}</p>` : ''}
      ${d.respaldo ? `<p class="deu-note">Respaldo: ${esc(d.respaldo)}</p>` : ''}
      ${d.pagos.length ? `<details class="deu-all"><summary>Ver los ${d.pagos.length} pagos</summary><ul class="deu-list">${filas}</ul></details>` : ''}
    </article>`
  }
  root.innerHTML = `<section class="inv-hero">
      <p class="saldo-kicker">DEUDAS UNIVERSITARIAS</p>
      <p class="saldo-label">Saldo vigente</p>
      <div class="saldo-big">${s.saldoPorConfirmar ? (s.saldoConocido ? esc(fmt(s.saldoConocido)) + ' + ' : '') + 'por confirmar' : esc(fmt(s.saldoConocido))}</div>
      <div class="saldo-split"><div><small>Deudas</small><b>${s.saldadas} saldada${s.saldadas === 1 ? '' : 's'} · ${s.vigentes} vigente${s.vigentes === 1 ? '' : 's'}</b></div><div><small>Pagos registrados</small><b>${esc(fmt(s.totalPagado))}</b></div></div>
      <p class="saldo-note">El saldo vigente y lo ya pagado se muestran por separado: no son la misma deuda. Los pagos salen de tus movimientos y de comprobantes anteriores guardados.</p>
    </section>
    <div class="deu-grid">${s.lista.map(card).join('')}</div>`
}
