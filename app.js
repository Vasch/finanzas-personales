import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const SUPABASE_URL = 'https://wdwlacdxlvrlthognfzn.supabase.co'
const SUPABASE_KEY = 'sb_publishable_3j__spC7dmwoMYibLZPXPQ_eTm-nC-6'
const sb = createClient(SUPABASE_URL, SUPABASE_KEY)

// Movimientos de este monto o más se tratan como extraordinarios (pie, prepago de CAE, etc.)
// para que no distorsionen el gasto "normal" del mes.
const UMBRAL_EXTRAORDINARIO = 1000000
const TIPOS_GASTO_EXCLUIDOS = ['Ingreso', 'Movimiento interno', 'Excluir']

const state = { movs: [], dic: [], pres: [], charts: {}, mesSeleccionado: null, userId: null, pendiente: null }

const fmt = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL')
const fmtK = v => { const a = Math.abs(v), s = v < 0 ? '-' : ''; return s + (a >= 1e6 ? '$' + (a / 1e6).toFixed(1) + 'M' : a >= 1000 ? '$' + (a / 1000).toFixed(0) + 'K' : '$' + a) }
const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const mesLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const nombreMes = ym => { const [y, m] = ym.split('-'); return `${MESES[parseInt(m) - 1]} ${y}` }
const esGasto = m => m.cargo > 0 && !TIPOS_GASTO_EXCLUIDOS.includes(m.tipo)
const esExtra = m => esGasto(m) && m.cargo >= UMBRAL_EXTRAORDINARIO
const montoIngreso = m => (m.abono || 0) + (m.cargo || 0)

function mostrarError(msg) {
  const el = document.getElementById('global-error')
  el.textContent = msg
  el.style.display = msg ? 'block' : 'none'
}

// ---------- Navegación ----------
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => irATab(btn.dataset.tab))
})

function irATab(tab) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab))
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + tab))
  if (tab === 'movimientos') renderMovs()
  if (tab === 'diccionario') renderDic()
  if (tab === 'presupuestos') renderPres()
  if (tab === 'inicio') renderInicio()
}

// ---------- Utilidades de datos ----------
function normDesc(d) { return String(d || '').toUpperCase().replace(/\s+/g, ' ').trim() }

function claveMov(m) { return `${m.fecha}|${normDesc(m.descripcion)}|${m.cargo}|${m.abono}|${m.fuente}` }

function hashMov(m) { return claveMov(m).replace(/[\s|]+/g, '_') }

// Convierte montos de cartola: número, "1.234.567", "$ 1.234", "1.234,50", "-12.000"
function parseMonto(v) {
  if (typeof v === 'number') return Math.round(v)
  let s = String(v ?? '').trim()
  if (!s) return 0
  const neg = s.startsWith('-') || /^\(.*\)$/.test(s)
  s = s.replace(/[^\d.,]/g, '')
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/[.,]/g, '')
  const n = parseFloat(s) || 0
  return Math.round(neg ? -n : n)
}

function parseFechaChile(fecha, anioDefecto) {
  const parts = String(fecha).trim().split('/')
  if (parts.length < 2) return null
  const dia = parts[0].padStart(2, '0')
  const mes = parts[1].padStart(2, '0')
  let anio = parts[2] || String(anioDefecto || new Date().getFullYear())
  if (anio.length === 2) anio = '20' + anio
  if (+mes < 1 || +mes > 12 || +dia < 1 || +dia > 31) return null
  return `${anio}-${mes}-${dia}`
}

function clasificar(desc, dic, abono) {
  const descUp = normDesc(desc)
  // Primero los códigos más largos: son más específicos
  const ordenado = [...dic].sort((a, b) => b.codigo.length - a.codigo.length)
  for (const d of ordenado) {
    if (descUp.includes(normDesc(d.codigo))) return { categoria: d.categoria, tipo: d.tipo }
  }
  if (abono > 0) return { categoria: 'Ingreso sin clasificar', tipo: 'Ingreso' }
  return { categoria: 'Sin clasificar', tipo: 'Sin clasificar' }
}

async function traerTodo(tabla, orden) {
  // Supabase devuelve máximo 1000 filas por consulta: se pagina hasta traer todo
  const out = []
  const size = 1000
  for (let from = 0; ; from += size) {
    let q = sb.from(tabla).select('*').range(from, from + size - 1)
    if (orden) q = q.order(orden.col, { ascending: orden.asc }).order('id', { ascending: false })
    const { data, error } = await q
    if (error) throw error
    out.push(...data)
    if (data.length < size) break
  }
  return out
}

async function cargarDatos() {
  try {
    const [movs, dic, pres] = await Promise.all([
      traerTodo('movimientos', { col: 'fecha', asc: false }),
      traerTodo('diccionario', { col: 'categoria', asc: true }),
      traerTodo('presupuestos')
    ])
    state.movs = movs.map(m => ({ ...m, cargo: Number(m.cargo) || 0, abono: Number(m.abono) || 0 }))
    state.dic = dic
    state.pres = pres
    mostrarError('')
  } catch (err) {
    mostrarError('No se pudieron cargar los datos: ' + err.message)
  }
}

// ---------- Lectura de cartolas XLS ----------
function detectarFormato(rows) {
  const flat = rows.flat().map(c => String(c || '').toUpperCase())
  const hasTC = flat.some(c => c.includes('TITULAR') || c.includes('MOVIMIENTOS FACTURADOS') || c.includes('MOVIMIENTOS NACIONALES'))
  const hasDebito = flat.some(c => c.includes('CUENTA:') || c.includes('CARGOS (PESOS)') || c.includes('CARGOS (CLP)'))
  if (hasTC) return 'tc'
  if (hasDebito) return 'debito'
  return null
}

function parsearDebito(rows) {
  const movs = []
  let headerIdx = -1, colFecha = -1, colDesc = -1, colCargo = -1, colAbono = -1
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i].map(c => String(c || '').toUpperCase().trim())
    const fechaIdx = row.findIndex(c => c === 'FECHA')
    const descIdx = row.findIndex(c => c.includes('DESCRIPCI'))
    const cargoIdx = row.findIndex(c => c.includes('CARGO'))
    const abonoIdx = row.findIndex(c => c.includes('ABONO'))
    if (fechaIdx >= 0 && descIdx >= 0 && cargoIdx >= 0) {
      headerIdx = i; colFecha = fechaIdx; colDesc = descIdx; colCargo = cargoIdx
      colAbono = abonoIdx >= 0 ? abonoIdx : cargoIdx + 1
      break
    }
  }
  if (headerIdx === -1) return []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    if (!row || row.length === 0) continue
    const fechaRaw = String(row[colFecha] || '').trim()
    if (!/^\d{1,2}\/\d{1,2}/.test(fechaRaw)) continue
    const desc = String(row[colDesc] || '').trim()
    if (!desc || /SALDO (INICIAL|FINAL)/i.test(desc)) continue
    const cargo = Math.abs(parseMonto(row[colCargo]))
    const abono = Math.abs(parseMonto(row[colAbono]))
    if (cargo === 0 && abono === 0) continue
    const fecha = parseFechaChile(fechaRaw)
    if (!fecha) continue
    movs.push({ fecha, descripcion: desc, cargo, abono, fuente: 'Débito' })
  }
  return movs
}

function parsearTC(rows) {
  const movs = []
  let headerIdx = -1, colFecha = -1, colDesc = -1, colMonto = -1
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i].map(c => String(c || '').toUpperCase().trim())
    const fechaIdx = row.findIndex(c => c === 'FECHA')
    const descIdx = row.findIndex(c => c === 'DESCRIPCIÓN' || c === 'DESCRIPCION')
    const montoIdx = row.findIndex(c => c.includes('MONTO'))
    if (fechaIdx >= 0 && descIdx >= 0 && montoIdx >= 0) {
      headerIdx = i; colFecha = fechaIdx; colDesc = descIdx; colMonto = montoIdx
      break
    }
  }
  if (headerIdx === -1) return parsearTCGenerico(rows)

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    if (!row || row.length === 0) continue
    const fechaRaw = String(row[colFecha] || '').trim()
    if (!/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(fechaRaw)) continue
    let desc = String(row[colDesc] || '').trim()
    if (desc.length < 5) {
      const candidato = []
      for (let k = colDesc; k < colMonto; k++) {
        const s = String(row[k] || '').trim()
        if (s && !/^\d/.test(s)) candidato.push(s)
      }
      desc = candidato.join(' ').trim()
    }
    if (!desc) continue
    let monto = 0
    for (let k = colMonto; k < row.length; k++) {
      const n = parseMonto(row[k])
      if (Math.abs(n) >= 100 && Math.abs(n) < 100000000) { monto = n; break }
    }
    if (monto === 0) continue
    const fecha = parseFechaChile(fechaRaw)
    if (!fecha) continue
    if (monto < 0) movs.push({ fecha, descripcion: desc, cargo: 0, abono: Math.abs(monto), fuente: 'TC' })
    else movs.push({ fecha, descripcion: desc, cargo: monto, abono: 0, fuente: 'TC' })
  }
  return movs
}

function parsearTCGenerico(rows) {
  const movs = []
  for (const row of rows) {
    if (!row || row.length < 5) continue
    let fechaRaw = null, desc = null, monto = 0
    for (const cell of row) {
      const s = String(cell || '').trim()
      if (!fechaRaw && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)) fechaRaw = s
    }
    if (!fechaRaw) continue
    for (const cell of row) {
      const s = String(cell || '').trim()
      if (s.length > 8 && !/^\d+\/\d+/.test(s) && !/^[\d\s\/,.$-]+$/.test(s) && !s.toUpperCase().includes('TITULAR')) { desc = s; break }
    }
    for (let i = row.length - 1; i >= 0; i--) {
      const n = parseMonto(row[i])
      if (Math.abs(n) >= 100 && Math.abs(n) < 100000000) { monto = n; break }
    }
    if (!desc || monto === 0) continue
    const fecha = parseFechaChile(fechaRaw)
    if (!fecha) continue
    if (monto < 0) movs.push({ fecha, descripcion: desc, cargo: 0, abono: Math.abs(monto), fuente: 'TC' })
    else movs.push({ fecha, descripcion: desc, cargo: monto, abono: 0, fuente: 'TC' })
  }
  return movs
}

// ---------- Lectura de cartola PDF de cuenta corriente (Banco de Chile) ----------
async function abrirPdf(buf) {
  if (!window.pdfjsLib) throw new Error('No se cargó el lector de PDF')
  let password = ''
  try { password = localStorage.getItem('pdfPass') || '' } catch {}
  for (let intento = 0; intento < 3; intento++) {
    try {
      const doc = await pdfjsLib.getDocument({ data: buf.slice(0), password }).promise
      if (password) { try { localStorage.setItem('pdfPass', password) } catch {} }
      return doc
    } catch (err) {
      if (err.name !== 'PasswordException') throw err
      password = prompt(intento === 0 && !password
        ? 'La cartola tiene clave (4 últimos dígitos de tu RUT, sin dígito verificador):'
        : 'Clave incorrecta, intenta de nuevo:') || ''
      if (!password) throw new Error('Se necesita la clave del PDF')
    }
  }
  throw new Error('Clave del PDF incorrecta')
}

async function parsearPdfCuenta(buf) {
  const doc = await abrirPdf(buf)
  const items = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    for (const it of tc.items) {
      const s = it.str.trim()
      if (!s) continue
      const x = it.transform[4], y = it.transform[5]
      if (x > 2000) continue // marcas fuera de la página
      items.push({ p, s, x, y, r: x + (it.width || 0) })
    }
  }
  // Período de la cartola para deducir el año de cada fila (las filas solo traen DD/MM)
  const fechasLargas = items.map(i => i.s.match(/(\d{2})\/(\d{2})\/(\d{4})/)).filter(Boolean)
  if (fechasLargas.length < 2) throw new Error('No parece una cartola de cuenta corriente del Banco de Chile')
  const hasta = fechasLargas[1]
  const anioHasta = +hasta[3], mesHasta = +hasta[2]

  // Columnas de montos a partir de los encabezados
  const colDep = items.find(i => /MONTO DEPOSITOS/i.test(i.s))
  const colSaldo = items.find(i => /^SALDO$/i.test(i.s))
  const limCargo = (colDep ? colDep.x : 419) + 15
  const limAbono = (colSaldo ? colSaldo.x : 534) + 5

  // Agrupar por fila (misma página, y parecida)
  const filas = []
  for (const it of items.sort((a, b) => a.p - b.p || b.y - a.y || a.x - b.x)) {
    let f = filas.find(f => f.p === it.p && Math.abs(f.y - it.y) <= 2.5)
    if (!f) { f = { p: it.p, y: it.y, items: [] }; filas.push(f) }
    f.items.push(it)
  }

  const movs = []
  let saldoPrevio = null, descuadres = 0, acumulado = 0
  for (const f of filas) {
    const its = f.items.sort((a, b) => a.x - b.x)
    const fechaIt = its.find(i => i.x < 55 && /^\d{2}\/\d{2}$/.test(i.s))
    if (!fechaIt) continue
    let desc = its.filter(i => i.x >= 55 && i.x < 220).map(i => i.s).join(' ').trim()
    try { if (/Ã/.test(desc)) desc = decodeURIComponent(escape(desc)) } catch {} // tildes mal codificadas en el PDF
    let cargo = 0, abono = 0, saldo = null
    for (const i of its) {
      if (i.x < 300 || !/^-?[\d.]+$/.test(i.s)) continue
      const n = parseMonto(i.s)
      if (i.r <= limCargo) cargo += n
      else if (i.r <= limAbono) abono += n
      else saldo = n
    }
    if (/SALDO INICIAL/i.test(desc)) { saldoPrevio = saldo; continue }
    if (/SALDO FINAL/i.test(desc) || (!cargo && !abono)) continue
    const [dd, mm] = fechaIt.s.split('/')
    const anio = +mm > mesHasta ? anioHasta - 1 : anioHasta
    acumulado += abono - cargo
    if (saldo !== null && saldoPrevio !== null) {
      if (Math.abs(saldoPrevio + acumulado - saldo) > 1) descuadres++
      saldoPrevio = saldo; acumulado = 0
    }
    movs.push({ fecha: `${anio}-${mm}-${dd}`, descripcion: desc, cargo, abono, fuente: 'Débito' })
  }
  return { movs, descuadres }
}

// ---------- Subida de archivos ----------
// Un movimiento de cartola que ya llegó por correo (mismo monto, mismo sentido, ±3 días) no se duplica
function buscarGemeloCorreo(m, usados) {
  const t = new Date(m.fecha).getTime()
  return state.movs.find(x =>
    x.origen === 'email' && !usados.has(x.id) && (x.moneda || 'CLP') === 'CLP' &&
    ((m.cargo > 0 && x.cargo === m.cargo) || (m.abono > 0 && x.abono === m.abono)) &&
    Math.abs(new Date(x.fecha).getTime() - t) <= 3 * 864e5)
}

document.getElementById('file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0]
  if (!file) return
  const statusEl = document.getElementById('upload-status')
  statusEl.innerHTML = '<div class="status-msg info">Procesando archivo...</div>'
  try {
    const buf = await file.arrayBuffer()
    let parsed, aviso = ''
    if (/\.pdf$/i.test(file.name)) {
      const r = await parsearPdfCuenta(buf)
      parsed = r.movs
      if (r.descuadres) aviso = ` Ojo: ${r.descuadres} saldos no cuadran, revisa los montos.`
    } else {
      const wb = XLSX.read(buf, { type: 'array', cellDates: false })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
      const formato = detectarFormato(rows)
      if (!formato) { statusEl.innerHTML = '<div class="status-msg err">Formato no detectado.</div>'; return }
      parsed = formato === 'tc' ? parsearTC(rows) : parsearDebito(rows)
    }
    if (parsed.length === 0) { statusEl.innerHTML = '<div class="status-msg err">Sin movimientos.</div>'; return }

    await cargarDatos()
    const existentes = new Set(state.movs.map(claveMov))
    const vistos = new Map()
    const usados = new Set()
    const aInsertar = []
    let duplicados = 0, porCorreo = 0
    for (const m of parsed) {
      // Movimientos idénticos el mismo día (dos cafés iguales) se numeran para no perderlos
      const base = claveMov(m)
      const n = (vistos.get(base) || 0) + 1
      vistos.set(base, n)
      const clave = n > 1 ? base + '|' + n : base
      if (existentes.has(clave)) { duplicados++; continue }
      const gemelo = buscarGemeloCorreo(m, usados)
      if (gemelo) { usados.add(gemelo.id); porCorreo++; continue }
      const { categoria, tipo } = clasificar(m.descripcion, state.dic, m.abono)
      aInsertar.push({
        ...m, hash: hashMov(m) + (n > 1 ? '_' + n : ''), categoria, tipo,
        mes: MESES[parseInt(m.fecha.slice(5, 7)) - 1], origen: 'cartola'
      })
    }

    for (let i = 0; i < aInsertar.length; i += 500) {
      const { error } = await sb.from('movimientos').upsert(aInsertar.slice(i, i + 500), { onConflict: 'hash', ignoreDuplicates: true })
      if (error) throw error
    }
    await sb.from('archivos_subidos').insert({
      nombre: file.name, movimientos_agregados: aInsertar.length, movimientos_duplicados: duplicados + porCorreo
    })
    const partes = [`✓ ${aInsertar.length} movimientos agregados.`]
    if (duplicados) partes.push(`${duplicados} ya estaban cargados.`)
    if (porCorreo) partes.push(`${porCorreo} ya habían llegado por correo.`)
    statusEl.innerHTML = `<div class="status-msg ok">${partes.join(' ')}${esc(aviso)}</div>`
    await cargarDatos()
    renderInicio()
  } catch (err) {
    statusEl.innerHTML = `<div class="status-msg err">Error: ${esc(err.message)}</div>`
  } finally {
    e.target.value = ''
  }
})

// ---------- Inicio ----------
function movsFiltradosPorMes() {
  if (!state.mesSeleccionado) return state.movs
  return state.movs.filter(m => m.fecha.startsWith(state.mesSeleccionado))
}

function renderSelectorMes() {
  const sel = document.getElementById('f-mes-inicio')
  const meses = [...new Set(state.movs.map(m => m.fecha.slice(0, 7)))].sort().reverse()
  if (state.mesSeleccionado === null) state.mesSeleccionado = meses[0] || ''
  sel.innerHTML = '<option value="">Histórico completo</option>' + meses.map(m =>
    `<option value="${m}" ${state.mesSeleccionado === m ? 'selected' : ''}>${nombreMes(m)}</option>`).join('')
  sel.onchange = () => { state.mesSeleccionado = sel.value; renderInicio() }
}

function gastoPorMes(movs) {
  const r = {}
  for (const m of movs) {
    if (!esGasto(m) || esExtra(m)) continue
    const k = m.fecha.slice(0, 7)
    r[k] = (r[k] || 0) + m.cargo
  }
  return r
}

const mediana = arr => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2 }

function renderInsights() {
  const el = document.getElementById('insights')
  if (!state.movs.length) { el.innerHTML = '<div class="empty">Aún no hay movimientos. Sube una cartola para empezar.</div>'; return }

  const items = []
  const ultima = state.movs.reduce((a, m) => m.fecha > a ? m.fecha : a, '')
  const dias = Math.floor((Date.now() - new Date(ultima + 'T12:00').getTime()) / 864e5)
  if (dias > 7) items.push(`<div class="insight warn">⚠ El último movimiento es del ${ultima.split('-').reverse().join('/')} (hace ${dias} días). Faltan datos: revisa la sincronización con Gmail o sube la cartola.</div>`)

  // Mes de referencia: el seleccionado, o el mes en curso / último con datos
  const hoy = mesLocal()
  const mesRef = state.mesSeleccionado || (state.movs.some(m => m.fecha.startsWith(hoy)) ? hoy : ultima.slice(0, 7))
  const porMes = gastoPorMes(state.movs)
  const previos = Object.keys(porMes).filter(k => k < mesRef).sort().slice(-6)
  const base = mediana(previos.map(k => porMes[k]))
  const actual = porMes[mesRef] || 0
  let linea = `<strong>${nombreMes(mesRef)}:</strong> gasto normal ${fmt(actual)}`
  if (mesRef === hoy) {
    const d = new Date(), diasMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    const proy = actual / d.getDate() * diasMes
    linea += ` · proyección a fin de mes ${fmt(proy)}`
    if (base) linea += ` (${proy > base ? '▲' : '▼'} ${Math.abs((proy / base - 1) * 100).toFixed(0)}% vs tu mes típico de ${fmt(base)})`
  } else if (base) {
    linea += ` (${actual > base ? '▲' : '▼'} ${Math.abs((actual / base - 1) * 100).toFixed(0)}% vs tu mes típico de ${fmt(base)})`
  }
  items.push(`<div class="insight">${linea}</div>`)

  // Categorías que más se desviaron del promedio
  const catMes = {}, catPrev = {}
  for (const m of state.movs) {
    if (!esGasto(m) || esExtra(m)) continue
    const k = m.fecha.slice(0, 7)
    if (k === mesRef) catMes[m.categoria] = (catMes[m.categoria] || 0) + m.cargo
    else if (previos.includes(k)) catPrev[m.categoria] = (catPrev[m.categoria] || 0) + m.cargo
  }
  const desvios = Object.keys({ ...catMes, ...catPrev })
    .map(c => ({ c, d: (catMes[c] || 0) - (catPrev[c] || 0) / Math.max(previos.length, 1) }))
    .filter(x => Math.abs(x.d) >= 10000).sort((a, b) => b.d - a.d)
  const subidas = desvios.filter(x => x.d > 0).slice(0, 3)
  if (subidas.length && previos.length) items.push(`<div class="insight">Subieron más que tu promedio: ${subidas.map(x => `<strong>${esc(x.c)}</strong> (+${fmt(x.d)})`).join(', ')}</div>`)

  // Gastos fijos: categorías presentes en al menos 4 de los últimos 6 meses
  if (previos.length >= 4) {
    const presencia = {}
    for (const m of state.movs) {
      const k = m.fecha.slice(0, 7)
      if (!esGasto(m) || esExtra(m) || !previos.includes(k) || m.tipo !== 'Necesario') continue
      presencia[m.categoria] = presencia[m.categoria] || { meses: new Set(), total: 0 }
      presencia[m.categoria].meses.add(k)
      presencia[m.categoria].total += m.cargo
    }
    const fijos = Object.entries(presencia).filter(([, v]) => v.meses.size >= 4)
      .map(([c, v]) => ({ c, prom: v.total / previos.length })).sort((a, b) => b.prom - a.prom)
    const totalFijo = fijos.reduce((s, x) => s + x.prom, 0)
    if (fijos.length) items.push(`<div class="insight">Gastos fijos ≈ <strong>${fmt(totalFijo)}/mes</strong>: ${fijos.slice(0, 5).map(x => `${esc(x.c)} ${fmtK(x.prom)}`).join(' · ')}</div>`)
  }

  const extras = state.movs.filter(m => esExtra(m) && m.fecha.startsWith(mesRef))
  if (extras.length) items.push(`<div class="insight">Extraordinarios del mes (no cuentan en el gasto normal): ${extras.map(m => `${esc(m.categoria)} ${fmt(m.cargo)}`).join(', ')}</div>`)

  const sc = state.movs.filter(m => m.tipo === 'Sin clasificar')
  if (sc.length) items.push(`<div class="insight warn">${sc.length} movimientos sin clasificar (${fmt(sc.reduce((s, m) => s + m.cargo, 0))}). <button class="btn-small" onclick="verSinClasificar()">Clasificar ahora</button> <button class="btn-small" onclick="reclasificar()">Aplicar diccionario</button></div>`)

  // Presupuestos en alerta
  for (const p of state.pres) {
    const gastado = state.movs.filter(m => m.categoria === p.categoria && m.fecha.startsWith(hoy) && m.cargo > 0).reduce((s, m) => s + m.cargo, 0)
    const pct = p.limite_mensual ? gastado / p.limite_mensual * 100 : 0
    if (pct >= p.alerta_porcentaje) items.push(`<div class="insight ${pct >= 100 ? 'bad' : 'warn'}">Presupuesto ${esc(p.categoria)}: ${fmt(gastado)} de ${fmt(p.limite_mensual)} (${pct.toFixed(0)}%)</div>`)
  }

  el.innerHTML = items.join('')
}

window.verSinClasificar = () => {
  irATab('movimientos')
  document.getElementById('f-tipo').value = 'Sin clasificar'
  aplicarFiltros()
}

window.reclasificar = async () => {
  const grupos = {}
  for (const m of state.movs.filter(m => m.tipo === 'Sin clasificar' || m.categoria === 'Ingreso sin clasificar')) {
    const r = clasificar(m.descripcion, state.dic, m.abono)
    if (r.categoria === m.categoria) continue
    const k = r.categoria + '||' + r.tipo
    ;(grupos[k] = grupos[k] || []).push(m.id)
  }
  let total = 0
  for (const [k, ids] of Object.entries(grupos)) {
    const [categoria, tipo] = k.split('||')
    const { error } = await sb.from('movimientos').update({ categoria, tipo }).in('id', ids)
    if (error) { alert('Error: ' + error.message); return }
    total += ids.length
  }
  await cargarDatos()
  renderInicio()
  alert(total ? `${total} movimientos clasificados con el diccionario.` : 'El diccionario no cubre ninguno de los pendientes. Clasifícalos a mano y se guardarán para la próxima.')
}

// ---------- Radar financiero: solo lectura ----------
function calcularRadar(movs,selected,today) {
 const med=a=>{const s=[...a].sort((a,b)=>a-b),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:0};
 const days=m=>new Date(+m.slice(0,4),+m.slice(5,7),0).getDate();
 const prev=(m,i)=>{const d=new Date(+m.slice(0,4),+m.slice(5,7)-1-i,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")};
 const all=movs.filter(m=>/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)&&m.fecha<=today);
 const months=[...new Set(all.map(m=>m.fecha.slice(0,7)))].sort();
 const month=selected||months.at(-1)||today.slice(0,7),rows=all.filter(m=>m.fecha.startsWith(month)),n=days(month);
 const last=rows.reduce((s,m)=>m.fecha>s?m.fecha:s,""),cut=last?+last.slice(8):0,isCurrent=month===today.slice(0,7);
 const expense=m=>Number(m.cargo)>0&&!["Ingreso","Movimiento interno","Excluir"].includes(m.tipo);
 const sum=(a,f)=>a.reduce((s,m)=>s+f(m),0),charge=m=>Number(m.cargo)||0;
 const income=m=>m.tipo==="Ingreso"?Number(m.abono||0)+Number(m.cargo||0):0;
 const unknown=m=>!m.tipo||m.tipo==="Sin clasificar"||!m.categoria||["Sin clasificar","Ingreso sin clasificar"].includes(m.categoria);
 const normal=m=>expense(m)&&charge(m)<1000000;
 const disc=m=>normal(m)&&m.tipo==="Prescindible";
 const totals=a=>({income:sum(a,income),expense:sum(a,m=>expense(m)?charge(m):0),normal:sum(a,m=>normal(m)?charge(m):0),extra:sum(a,m=>expense(m)&&!normal(m)?charge(m):0),discretionary:sum(a,m=>disc(m)?charge(m):0),unknown:sum(a,m=>expense(m)&&unknown(m)?charge(m):0),unknownCount:a.filter(unknown).length,count:a.length,email:a.filter(m=>m.origen==="email").length,cartola:a.filter(m=>m.origen==="cartola").length});
 const daily=(a,len)=>{const out=Array(len).fill(0);for(const m of a){const i=+m.fecha.slice(8)-1;if(normal(m)&&i>=0&&i<len)out[i]+=charge(m)}return out};
 const cumulative=a=>{let s=0;return a.map(v=>s+=v)};
 // Excluye el primer mes de la base, potencialmente parcial; no certifica cobertura de los demás.
 const hist=Array.from({length:6},(_,i)=>prev(month,i+1)).filter(k=>months.includes(k)&&k!==months[0]).map(k=>({month:k,rows:all.filter(m=>m.fecha.startsWith(k)),days:days(k)})).filter(h=>h.rows.some(expense));
 const t=totals(rows),histTotals=hist.map(h=>totals(h.rows)),actualDaily=daily(rows,n),actualCum=cumulative(actualDaily);
 const curves=hist.map(h=>cumulative(daily(h.rows,h.days)));
 const reference=Array.from({length:n},(_,i)=>med(curves.map(c=>c[Math.min(i,c.length-1)])));
 const sameDay=hist.length>=3&&cut?reference[Math.min(cut,n)-1]:null;
 const projected=isCurrent&&cut&&hist.length>=3?t.normal+med(hist.map(h=>sum(h.rows,m=>normal(m)&&+m.fecha.slice(8)>cut?charge(m):0))):null;
 const cats=a=>{const out=new Map();for(const m of a)if(normal(m)){const k=m.categoria||"Sin clasificar";out.set(k,(out.get(k)||0)+charge(m))}return out};
 const cat=cats(rows),histCats=hist.map(h=>cats(h.rows.filter(m=>+m.fecha.slice(8)<=cut)));
 const names=new Set([...cat.keys(),...histCats.flatMap(m=>[...m.keys()])]);
 const anomalies=[...names].map(k=>{const actual=cat.get(k)||0,typical=med(histCats.map(m=>m.get(k)||0));return {category:k,actual,typical,delta:actual-typical}}).filter(x=>hist.length>=3&&x.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,5);
 const history=histTotals.length>=3?med(histTotals.map(x=>x.discretionary)):null;
 const flow={necessary:sum(rows,m=>normal(m)&&m.tipo==="Necesario"?charge(m):0),discretionary:t.discretionary,unknown:sum(rows,m=>normal(m)&&!["Necesario","Prescindible"].includes(m.tipo)?charge(m):0),extra:t.extra};
 return {month,n,cut,last,isCurrent,t,net:t.income-t.expense,actualDaily,actualCum,reference,sameDay,projected,anomalies,history,flow,histCount:hist.length,latest:months.at(-1),offset:(new Date(+month.slice(0,4),+month.slice(5,7)-1,1).getDay()+6)%7};
}

function renderRadar() {
 const root=document.getElementById('radar-financiero');
 if(!root)return;
 const now=new Date(),today=mesLocal(now)+'-'+String(now.getDate()).padStart(2,'0');
 const a=calcularRadar(state.movs,state.mesSeleccionado,today),t=a.t;
 if(!t.count){root.innerHTML='<div class="card"><h2>Radar financiero</h2><p class="hint">Todavía no hay movimientos para este período.</p></div>';return}
 const money=v=>v===null?'—':fmt(v);
 const signed=v=>(v>0?'+':'')+fmt(v);
 const pct=(v,total)=>total?Math.round(v/total*100):0;
 const unknownPct=pct(t.unknownCount,t.count),quality=100-unknownPct;
 const compare=a.sameDay===null?null:t.normal-a.sameDay;
 const dateLabel=a.last.split('-').reverse().join('/');
 const historyText=a.histCount>=3?a.histCount+' meses previos con registros':'Historial insuficiente (mínimo 3 meses)';
 const onlyEmail=t.cartola===0;
 const qualityText=onlyEmail?'Solo hay registros por correo u otros orígenes; pueden faltar ingresos y cargos de cartola.':'Los registros no certifican que todas tus cuentas estén conciliadas.';
 const flow=[['Necesario',a.flow.necessary,'#6aa6ee'],['Prescindible',a.flow.discretionary,'#eeb65e'],['Otros / sin tipo',a.flow.unknown,'#b9a7ef'],['Extraordinario',a.flow.extra,'#e88c92']];
 const bar=flow.filter(x=>x[1]>0).map(([label,v,color])=>'<span style="width:'+v/Math.max(1,t.expense)*100+'%;background:'+color+'" title="'+label+': '+fmt(v)+'"></span>').join('');
 const flowList=flow.map(([label,v,color])=>'<div class="radar-flow-row"><span><i style="background:'+color+'"></i>'+label+'</span><strong>'+fmt(v)+'</strong><small>'+pct(v,t.expense)+'%</small></div>').join('');
 const max=Math.max(1,...a.actualDaily);
 const heat=Array.from({length:a.offset},()=>'<span class="heat-empty"></span>').join('')+a.actualDaily.map((v,i)=>{
 const level=i>=a.cut?'future':v===0?'zero':v/max>.66?'high':v/max>.3?'medium':'low';
 return '<span tabindex="0" class="heat-cell heat-'+level+'" aria-label="Día '+(i+1)+': '+(i>=a.cut?'sin datos posteriores al corte':fmt(v))+'" title="Día '+(i+1)+' · '+(i>=a.cut?'Sin cobertura verificada':fmt(v))+'"><b>'+(i+1)+'</b><small>'+(v?fmtK(v):'·')+'</small></span>';
 }).join('');
 const peak=a.actualDaily.indexOf(Math.max(...a.actualDaily))+1;
 const top=a.anomalies.map(x=>'<div class="radar-anomaly"><div><b>'+esc(x.category)+'</b><small>'+fmt(x.actual)+' vs '+fmt(x.typical)+' habitual</small></div><strong>'+signed(x.delta)+'</strong><div class="radar-anomaly-track"><span style="width:'+Math.min(100,x.delta/Math.max(1,a.anomalies[0].delta)*100)+'%"></span></div></div>').join('');
 root.innerHTML=
 '<div class="radar-status"><div><span class="radar-dot"></span> RADAR FINANCIERO <span class="radar-version">/ 02</span></div><span>Datos hasta '+dateLabel+' · '+esc(nombreMes(a.month))+'</span></div>'+
 (onlyEmail?'<div class="radar-coverage-alert" role="status"><strong>Ingresos y gastos incompletos · faltan cartolas</strong><span>Los avisos de correo no incluyen necesariamente el sueldo ni todos los cargos automáticos. Importa la cartola de este período para conciliar los datos. No se puede interpretar la diferencia registrada como ahorro o déficit real.</span><button type="button" class="btn-small" onclick="document.getElementById(\'file-input\').scrollIntoView({block:\'center\'});document.getElementById(\'file-input\').focus()">Ir a importar cartola</button></div>':'')+
 '<div class="radar-layout">'+
 '<article class="radar-hero radar-panel"><div class="radar-kicker">01 / FLUJO REGISTRADO</div><div class="radar-hero-main"><div><h3>'+ (onlyEmail?'Resultado sin conciliar':'Resultado registrado') +'</h3><div class="radar-big '+(onlyEmail?'':a.net>=0?'radar-positive':'radar-negative')+'">'+(onlyEmail?'Pendiente':fmt(a.net))+'</div><p>'+(onlyEmail?'Diferencia parcial: '+fmt(a.net)+' (no equivale a ahorro ni déficit).':'Ingresos menos egresos registrados. No es tu saldo disponible.')+'</p></div><div class="radar-ring" style="--ring:'+quality+'%"><span>'+quality+'<small>%</small><em>clasificado</em></span></div></div><div class="radar-hero-foot"><div><small>Ingresos registrados'+(onlyEmail?' · parcial':'')+'</small><strong class="'+(onlyEmail?'':'radar-positive')+'">'+fmt(t.income)+'</strong></div><div><small>Salidas</small><strong>'+fmt(t.expense)+'</strong></div><div><small>Sin clasificar</small><strong>'+t.unknownCount+' / '+t.count+'</strong></div></div><p class="radar-caveat">'+qualityText+' No representa patrimonio.</p></article>'+
 '<article class="radar-panel radar-forecast"><div class="radar-kicker">02 / PRONÓSTICO</div><h3>Gasto normal al cierre</h3><div class="radar-big">'+money(a.projected)+'</div><p>'+(a.projected===null?'Disponible para el mes actual con historial suficiente.':'Gasto registrado + mediana del gasto restante observado en meses previos.')+'</p><div class="radar-mini-line"><span>Registrado</span><b>'+fmt(t.normal)+'</b></div><div class="radar-mini-line"><span>Ritmo vs habitual al mismo día</span><b class="'+(compare!==null&&compare>0?'radar-negative':'radar-positive')+'">'+(compare===null?'—':signed(compare))+'</b></div><small class="radar-note">'+historyText+' · Estimación, no presupuesto ni saldo.</small></article>'+
 '<article class="radar-panel radar-pace"><div class="radar-kicker">03 / TELEMETRÍA DE GASTO</div><div class="radar-cardhead"><div><h3>¿A qué ritmo estás gastando?</h3><p>Acumulado de gasto normal por día</p></div><div class="radar-legend"><span><i></i>Registrado</span><span><i></i>Mediana histórica</span></div></div><div class="radar-chart"><canvas id="radar-pace-chart" role="img" aria-label="Gasto acumulado real comparado con la mediana histórica"></canvas></div><small class="radar-note">Compara días equivalentes. La línea real termina en el último día registrado. '+historyText+'.</small></article>'+
 '<article class="radar-panel radar-heat"><div class="radar-kicker">04 / CALENDARIO</div><h3>Mapa de intensidad</h3><p>Gastos normales por día</p><div class="heat-grid">'+['L','M','M','J','V','S','D'].map(d=>'<small>'+d+'</small>').join('')+heat+'</div><div class="radar-mini-line"><span>Día de mayor gasto</span><b>'+(max===1&&!a.actualDaily.some(Boolean)?'—':peak+' · '+fmt(a.actualDaily[peak-1]))+'</b></div><small class="radar-note">La intensidad es relativa al mayor gasto diario del período.</small></article>'+
 '<article class="radar-panel radar-allocation"><div class="radar-kicker">05 / DISTRIBUCIÓN</div><h3>Destino de tus egresos</h3><p>Incluye extraordinarios; excluye traspasos internos.</p><div class="radar-flow-bar">'+bar+'</div>'+flowList+'</article>'+
 '<article class="radar-panel radar-deviations"><div class="radar-kicker">06 / DESVIACIONES</div><h3>¿Dónde cambió tu gasto?</h3><p>Excesos registrados vs mediana al mismo día.</p>'+(top||'<div class="radar-empty">'+(a.histCount<3?'Faltan meses de comparación.':'No hay desviaciones positivas en el período.')+'</div>')+'</article>'+
 '<article class="radar-panel radar-simulator"><div class="radar-kicker">07 / SIMULACIÓN</div><h3>Impacto de reducir gastos prescindibles</h3><p>Escenario hipotético sobre la mediana mensual histórica, sin modificar datos.</p><div class="sim-layout"><div><label for="radar-cut">Reducción mensual · <strong id="radar-cut-label">15%</strong></label><input id="radar-cut" type="range" min="0" max="50" value="15" step="5" '+(a.history===null?'disabled':'')+'><div class="sim-scale"><span>0%</span><span>25%</span><span>50%</span></div><small class="radar-note">Base mensual: '+money(a.history)+'</small></div><div><small>Ahorro mensual potencial</small><strong id="radar-saving">—</strong></div><div><small>Ahorro anual potencial</small><strong id="radar-annual">—</strong></div></div><small class="radar-note">No contempla rentabilidad ni inflación. Depende de la clasificación de los movimientos.</small></article>'+
 '</div>';
 const slider=document.getElementById('radar-cut');
 const update=()=>{const p=Number(slider.value);document.getElementById('radar-cut-label').textContent=p+'%';document.getElementById('radar-saving').textContent=a.history===null?'—':fmt(a.history*p/100);document.getElementById('radar-annual').textContent=a.history===null?'—':fmt(a.history*p/100*12)};
 slider.addEventListener('input',update);update();
 if(state.charts.radarPace)state.charts.radarPace.destroy();
 const ctx=document.getElementById('radar-pace-chart');
 const gradient=ctx.getContext('2d').createLinearGradient(0,0,0,280);gradient.addColorStop(0,'rgba(101,220,193,.25)');gradient.addColorStop(1,'rgba(101,220,193,0)');
 state.charts.radarPace=new Chart(ctx,{type:'line',data:{labels:Array.from({length:a.n},(_,i)=>i+1),datasets:[{label:'Registrado',data:a.actualCum.map((v,i)=>i<a.cut?v:null),borderColor:'#65dcc1',backgroundColor:gradient,fill:true,borderWidth:2.5,pointRadius:0,pointHoverRadius:5,tension:.16},{label:'Mediana histórica',data:a.histCount>=3?a.reference:[],borderColor:'#91a7c1',borderDash:[5,5],pointRadius:0,borderWidth:1.7,tension:.16}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+': '+fmt(c.raw)}}},scales:{x:{grid:{display:false},ticks:{color:'#92a7b6',maxTicksLimit:9}},y:{beginAtZero:true,grid:{color:'rgba(140,170,190,.1)'},ticks:{color:'#92a7b6',callback:fmtK}}}}});
}

function renderInicio() {
  renderSelectorMes()
  try { renderRadar() } catch (err) { console.error('Radar:',err); document.getElementById('radar-financiero').textContent='No se pudo mostrar el radar. El detalle histórico sigue disponible.' }
  renderInsights()
  const movs = movsFiltradosPorMes()
  const ingresos = movs.filter(m => m.tipo === 'Ingreso').reduce((s, m) => s + montoIngreso(m), 0)
  const egresosTot = movs.filter(esGasto).reduce((s, m) => s + m.cargo, 0)
  const extra = movs.filter(esExtra).reduce((s, m) => s + m.cargo, 0)
  const egresos = egresosTot - extra
  const neto = ingresos - egresosTot
  const sinClasificar = movs.filter(m => m.tipo === 'Sin clasificar').length

  const tasaFlujo = ingresos > 0 ? ((ingresos - egresosTot) / ingresos * 100) : 0
  const salidasInternas = movs.filter(m => m.tipo === 'Movimiento interno' && m.cargo > 0).reduce((s, m) => s + m.cargo, 0)
  const tasaPatrimonio = null // Requiere saldos de activos y deudas; no sumar transferencias a un neto que ya las excluye.
  const prescindible = movs.filter(m => m.tipo === 'Prescindible' && m.cargo > 0).reduce((s, m) => s + m.cargo, 0)
  const ratioPrescindible = ingresos > 0 ? (prescindible / ingresos * 100) : 0

  const clsFlujo = tasaFlujo >= 20 ? 'pos' : tasaFlujo >= 10 ? 'warn' : 'bad'
  const clsPatri = 'neutral'
  const clsPres = ratioPrescindible <= 15 ? 'pos' : ratioPrescindible <= 25 ? 'warn' : 'bad'

  const tip = (texto) => `<span class="info-tooltip">?<span class="tip-content">${texto}</span></span>`

  document.getElementById('metrics-inicio').innerHTML = `
    <div class="metric"><div class="metric-label">Ingresos</div><div class="metric-value abono">${fmt(ingresos)}</div></div>
    <div class="metric"><div class="metric-label">Gasto normal ${tip(`Egresos sin contar movimientos de ${fmt(UMBRAL_EXTRAORDINARIO)} o más (pie, prepagos, etc.).`)}</div><div class="metric-value cargo">${fmt(egresos)}</div></div>
    <div class="metric"><div class="metric-label">Extraordinarios</div><div class="metric-value neutral">${fmt(extra)}</div></div>
    <div class="metric"><div class="metric-label">Neto</div><div class="metric-value ${neto >= 0 ? 'pos' : 'bad'}">${fmt(neto)}</div></div>
    <div class="metric"><div class="metric-label">Sin clasificar</div><div class="metric-value neutral">${sinClasificar}</div></div>
    <div class="metric">
      <div class="metric-label">Tasa de ahorro ${tip('<strong>Qué mide:</strong> cuánto de lo que ganas te queda libre. <strong>Fórmula:</strong><code>(Ingresos − Egresos) / Ingresos × 100</code><strong>Referencia:</strong> <10% bajo, 10-20% normal, >20% bueno.')}</div>
      <div class="metric-value ${clsFlujo}">${tasaFlujo.toFixed(1)}%</div>
    </div>
    <div class="metric">
      <div class="metric-label">Tasa de patrimonio ${tip('Se requiere conocer los saldos de activos y deudas. Los traspasos internos no crean patrimonio por sí solos.')}</div>
      <div class="metric-value ${clsPatri}">${tasaPatrimonio === null ? '—' : tasaPatrimonio.toFixed(1)+'%'}</div>
    </div>
    <div class="metric">
      <div class="metric-label">Ratio prescindible ${tip('<strong>Qué mide:</strong> qué parte de tus ingresos se va en gastos prescindibles. <strong>Referencia:</strong> <15% sano, 15-25% aceptable, >25% revisar.')}</div>
      <div class="metric-value ${clsPres}">${ratioPrescindible.toFixed(1)}%</div>
    </div>
  `

  renderChartMensual(state.movs)
  renderChartCategoria(movs)
  renderChartIngresos(movs)
  renderChartInterno(movs)
  renderChartTipo(movs)
  renderTopMovs(movs)
}

const ejeColor = { color: '#a69fbf' }
const grilla = { color: 'rgba(255,255,255,0.05)' }

function renderChartMensual(movs) {
  const byMes = {}
  movs.forEach(m => {
    if (m.tipo === 'Movimiento interno' || m.tipo === 'Excluir') return
    const key = m.fecha.slice(0, 7)
    if (!byMes[key]) byMes[key] = { ingresos: 0, egresos: 0, extra: 0 }
    if (m.tipo === 'Ingreso') byMes[key].ingresos += montoIngreso(m)
    else if (esExtra(m)) byMes[key].extra += m.cargo
    else if (m.cargo > 0) byMes[key].egresos += m.cargo
  })
  const keys = Object.keys(byMes).sort().slice(-18)
  const labels = keys.map(k => { const [y, m] = k.split('-'); return MESES[parseInt(m) - 1] + ' ' + y.slice(2) })
  if (state.charts.mensual) state.charts.mensual.destroy()
  state.charts.mensual = new Chart(document.getElementById('chart-mensual'), {
    type: 'bar',
    data: { labels, datasets: [
      { label: 'Ingresos', data: keys.map(k => byMes[k].ingresos), backgroundColor: '#6ee7a8', stack: 'i' },
      { label: 'Gasto normal', data: keys.map(k => byMes[k].egresos), backgroundColor: '#f87171', stack: 'e' },
      { label: 'Extraordinario', data: keys.map(k => byMes[k].extra), backgroundColor: '#6d6688', stack: 'e' }
    ]},
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#a69fbf', font: { size: 11 } } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${fmt(ctx.raw)}` } } },
      scales: {
        x: { stacked: true, ticks: ejeColor, grid: grilla },
        y: { stacked: true, ticks: { ...ejeColor, callback: fmtK }, grid: grilla }
      }
    }
  })
}

function renderChartCategoria(movs) {
  const byCat = {}
  movs.forEach(m => { if (esGasto(m)) byCat[m.categoria] = (byCat[m.categoria] || 0) + m.cargo })
  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1])
  const colors = ['#a78bfa','#7dd3fc','#fbbf60','#f87171','#6ee7a8','#f0997b','#d4537e','#5dcaa5','#97c459','#ef9f27','#AFA9EC','#85B7EB','#F5C4B3','#B5D4F4','#C0DD97']
  document.getElementById('chart-cat').parentElement.style.height = Math.max(280, sorted.length * 36 + 40) + 'px'
  if (state.charts.cat) state.charts.cat.destroy()
  state.charts.cat = new Chart(document.getElementById('chart-cat'), {
    type: 'bar',
    data: {
      labels: sorted.map(e => e[0]),
      datasets: [{
        label: 'Gasto', data: sorted.map(e => e[1]), backgroundColor: colors,
        datalabels: { display: true, anchor: 'end', align: 'end', color: '#e8e4f0', font: { size: 11, weight: '500' }, formatter: fmtK }
      }]
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      layout: { padding: { right: 60 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmt(ctx.raw) } } },
      scales: {
        x: { ticks: { ...ejeColor, callback: fmtK }, grid: grilla },
        y: { ticks: { ...ejeColor, font: { size: 11 }, autoSkip: false,
          callback: function (val) { const l = this.getLabelForValue(val); return l.length > 22 ? l.substring(0, 20) + '...' : l } }, grid: { display: false } }
      }
    }
  })
}

function renderChartIngresos(movs) {
  const byCat = {}
  movs.forEach(m => { if (m.tipo === 'Ingreso') byCat[m.categoria] = (byCat[m.categoria] || 0) + montoIngreso(m) })
  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1])
  if (state.charts.ing) state.charts.ing.destroy()
  state.charts.ing = new Chart(document.getElementById('chart-ing'), {
    type: 'bar',
    data: { labels: sorted.map(e => e[0]), datasets: [{ label: 'Ingreso', data: sorted.map(e => e[1]), backgroundColor: ['#6ee7a8','#7dd3fc','#a78bfa','#fbbf60','#f0997b','#5dcaa5','#97c459'] }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmt(ctx.raw) } } },
      scales: { x: { ticks: { ...ejeColor, callback: fmtK }, grid: grilla }, y: { ticks: { ...ejeColor, font: { size: 11 } }, grid: { display: false } } }
    }
  })
}

function renderChartInterno(movs) {
  const byCat = {}
  movs.forEach(m => { if (m.tipo === 'Movimiento interno') byCat[m.categoria] = (byCat[m.categoria] || 0) + (m.abono || 0) - (m.cargo || 0) })
  const sorted = Object.entries(byCat).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  if (state.charts.interno) state.charts.interno.destroy()
  state.charts.interno = new Chart(document.getElementById('chart-interno'), {
    type: 'bar',
    data: { labels: sorted.map(e => e[0]), datasets: [{ label: 'Neto', data: sorted.map(e => e[1]), backgroundColor: sorted.map(e => e[1] >= 0 ? '#6ee7a8' : '#f87171') }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => (ctx.raw >= 0 ? '+' : '') + fmt(ctx.raw) } } },
      scales: { x: { ticks: { ...ejeColor, callback: fmtK }, grid: grilla }, y: { ticks: { ...ejeColor, font: { size: 11 } }, grid: { display: false } } }
    }
  })
}

function renderChartTipo(movs) {
  const porTipo = { Necesario: 0, Prescindible: 0, 'Sin clasificar': 0 }
  movs.forEach(m => {
    if (!esGasto(m) || esExtra(m)) return
    if (m.tipo === 'Necesario') porTipo.Necesario += m.cargo
    else if (m.tipo === 'Prescindible') porTipo.Prescindible += m.cargo
    else porTipo['Sin clasificar'] += m.cargo
  })
  const total = Object.values(porTipo).reduce((a, b) => a + b, 0)
  const labels = Object.keys(porTipo).map(k => `${k} (${total > 0 ? ((porTipo[k] / total) * 100).toFixed(1) : 0}%)`)
  if (state.charts.tipo) state.charts.tipo.destroy()
  state.charts.tipo = new Chart(document.getElementById('chart-tipo'), {
    type: 'doughnut',
    data: { labels, datasets: [{ data: Object.values(porTipo), backgroundColor: ['#6ee7a8','#fbbf60','#f87171'], borderColor: '#241f35', borderWidth: 2 }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#e8e4f0', font: { size: 12 }, padding: 12 } },
        tooltip: { callbacks: { label: ctx => `${ctx.label.split(' (')[0]}: ${fmt(ctx.raw)}` } }
      }
    }
  })
}

function renderTopMovs(movs) {
  const egresos = movs.filter(esGasto).sort((a, b) => b.cargo - a.cargo).slice(0, 10)
  const ingresos = movs.filter(m => m.tipo === 'Ingreso').map(m => ({ ...m, total: montoIngreso(m) })).sort((a, b) => b.total - a.total).slice(0, 10)
  const renderTop = (arr, key, cls) => {
    if (arr.length === 0) return '<div class="empty">Sin datos</div>'
    return arr.map(m => `<div class="mov-row" style="grid-template-columns: 50px 1fr auto">
        <span class="mov-fecha">${m.fecha.slice(8, 10)}/${m.fecha.slice(5, 7)}</span>
        <div><div class="mov-desc">${esc(m.descripcion)}</div><div class="mov-cat">${esc(m.categoria)}</div></div>
        <span class="mov-monto ${cls}">${fmt(m[key])}</span>
      </div>`).join('')
  }
  document.getElementById('top-egresos').innerHTML = '<div class="top-lista">' + renderTop(egresos, 'cargo', 'cargo') + '</div>'
  document.getElementById('top-ingresos').innerHTML = '<div class="top-lista">' + renderTop(ingresos, 'total', 'abono') + '</div>'
}

// ---------- Movimientos ----------
function renderMovs() {
  const mesSel = document.getElementById('f-mes')
  const catSel = document.getElementById('f-cat')
  const mesAct = mesSel.value, catAct = catSel.value
  const meses = [...new Set(state.movs.map(m => m.fecha.slice(0, 7)))].sort().reverse()
  const cats = [...new Set(state.movs.map(m => m.categoria))].sort()
  mesSel.innerHTML = '<option value="">Todos los meses</option>' + meses.map(m => `<option value="${m}">${nombreMes(m)}</option>`).join('')
  catSel.innerHTML = '<option value="">Todas las categorías</option>' + cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')
  mesSel.value = mesAct; catSel.value = catAct
  aplicarFiltros()
}

function badgeTipo(tipo) {
  return { Necesario: 'nec', Prescindible: 'pres', Ingreso: 'ing', 'Movimiento interno': 'ing', Excluir: 'excl' }[tipo] || 'unc'
}

function aplicarFiltros() {
  const mes = document.getElementById('f-mes').value
  const cat = document.getElementById('f-cat').value
  const tipo = document.getElementById('f-tipo').value
  const texto = document.getElementById('f-texto').value.toLowerCase()
  let filtered = state.movs
  if (mes) filtered = filtered.filter(m => m.fecha.startsWith(mes))
  if (cat) filtered = filtered.filter(m => m.categoria === cat)
  if (tipo) filtered = filtered.filter(m => m.tipo === tipo)
  if (texto) filtered = filtered.filter(m => m.descripcion.toLowerCase().includes(texto))
  const container = document.getElementById('movs-list')
  document.getElementById('movs-count').textContent = `${filtered.length} movimientos`
  if (filtered.length === 0) { container.innerHTML = '<div class="empty">Sin movimientos.</div>'; return }
  // Se muestran 300 a la vez para que la lista no se ponga lenta
  container.innerHTML = filtered.slice(0, 300).map(m => {
    const monto = m.cargo > 0 ? `-${fmt(m.cargo)}` : `+${fmt(m.abono)}`
    const cls = m.cargo > 0 ? 'cargo' : 'abono'
    const origen = m.origen === 'email' ? '<span title="Llegó por correo">✉ </span>' : ''
    return `<div class="mov-row" onclick="editarMov(${m.id})">
      <span class="mov-fecha">${m.fecha.slice(8, 10)}/${m.fecha.slice(5, 7)}/${m.fecha.slice(2, 4)}</span>
      <div><div class="mov-desc">${origen}${esc(m.descripcion)}</div><div class="mov-cat">${esc(m.categoria)} · ${esc(m.fuente)}</div></div>
      <span class="badge ${badgeTipo(m.tipo)}">${esc(m.tipo)}</span>
      <span class="mov-monto ${cls}">${monto}</span>
    </div>`
  }).join('') + (filtered.length > 300 ? `<div class="empty">Mostrando 300 de ${filtered.length}. Usa los filtros para acotar.</div>` : '')
}

;['f-mes', 'f-cat', 'f-tipo', 'f-texto'].forEach(id => document.getElementById(id).addEventListener('input', aplicarFiltros))

const TIPOS = ['Necesario', 'Prescindible', 'Ingreso', 'Movimiento interno', 'Excluir', 'Sin clasificar']
const opcionesTipo = (actual, incluirSinClasificar = true) => TIPOS.filter(t => incluirSinClasificar || t !== 'Sin clasificar')
  .map(t => `<option value="${t}" ${t === actual ? 'selected' : ''}>${t}</option>`).join('')

function selectorCategoria(idSel, idNueva, cats, actual) {
  return `<select id="${idSel}">
      <option value="__nueva__">+ Crear nueva categoría...</option>
      ${cats.map(c => `<option value="${esc(c)}" ${c === actual ? 'selected' : ''}>${esc(c)}</option>`).join('')}
    </select>
    <input type="text" id="${idNueva}" placeholder="Nombre nueva categoría" style="display:none;margin-top:6px" />`
}

function activarSelectorCategoria(idSel, idNueva, cats, actual) {
  const sel = document.getElementById(idSel)
  const inp = document.getElementById(idNueva)
  sel.addEventListener('change', () => { inp.style.display = sel.value === '__nueva__' ? 'block' : 'none' })
  if (actual && !cats.includes(actual)) { sel.value = '__nueva__'; inp.style.display = 'block'; inp.value = actual }
  else if (!actual && !cats.length) { sel.value = '__nueva__'; inp.style.display = 'block' }
}

function leerCategoria(idSel, idNueva) {
  const v = document.getElementById(idSel).value
  return v === '__nueva__' ? document.getElementById(idNueva).value.trim() : v
}

// Sugerencia de código para el diccionario: la descripción sin números de operación ni fechas
function sugerirCodigo(desc) {
  return normDesc(desc).replace(/\b\d{4,}\b/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)
}

window.editarMov = (id) => {
  const m = state.movs.find(x => x.id === id)
  if (!m) return
  const cats = [...new Set(state.movs.map(x => x.categoria).concat(state.dic.map(d => d.categoria)))]
    .filter(c => c && c !== 'Sin clasificar' && c !== 'Ingreso sin clasificar').sort()
  showModal(`
    <h3>Editar movimiento</h3>
    <p style="font-size:12px;color:var(--text-dim)">${esc(m.descripcion)} · ${m.cargo > 0 ? '-' + fmt(m.cargo) : '+' + fmt(m.abono)}</p>
    <label>Categoría</label>
    ${selectorCategoria('m-cat-select', 'm-cat-nueva', cats, m.categoria)}
    <label>Tipo</label>
    <select id="m-tipo">${opcionesTipo(m.tipo)}</select>
    <label><input type="checkbox" id="m-add-dic" checked /> Guardar en diccionario para clasificar los próximos solo</label>
    <label>Texto que identifica este comercio</label>
    <input type="text" id="m-codigo" value="${esc(sugerirCodigo(m.descripcion))}" />
    <div class="modal-actions">
      <button class="btn-small" onclick="closeModal()">Cancelar</button>
      <button class="btn-primary" onclick="guardarMov(${id})">Guardar</button>
    </div>
  `)
  activarSelectorCategoria('m-cat-select', 'm-cat-nueva', cats, ['Sin clasificar', 'Ingreso sin clasificar'].includes(m.categoria) ? '' : m.categoria)
}

window.guardarMov = async (id) => {
  const cat = leerCategoria('m-cat-select', 'm-cat-nueva')
  if (!cat) { alert('Debes elegir o escribir una categoría'); return }
  const tipo = document.getElementById('m-tipo').value
  const addDic = document.getElementById('m-add-dic').checked
  const codigo = document.getElementById('m-codigo').value.trim()

  const { error } = await sb.from('movimientos').update({ categoria: cat, tipo }).eq('id', Number(id))
  if (error) { alert('Error: ' + error.message); return }

  if (addDic && codigo && tipo !== 'Sin clasificar') {
    const { error: e2 } = await sb.from('diccionario').upsert({ codigo, significado: codigo, categoria: cat, tipo, user_id: state.userId }, { onConflict: 'codigo,user_id' })
    if (e2) { alert('Se guardó el movimiento, pero no el diccionario: ' + e2.message) }
    closeModal()
    const similares = state.movs.filter(x => x.id !== id && normDesc(x.descripcion).includes(normDesc(codigo)))
    if (similares.length) { state.pendiente = { codigo, cat, tipo, n: similares.length }; mostrarModalAplicar() }
    else { await cargarDatos(); renderMovs() }
  } else {
    closeModal()
    await cargarDatos()
    renderMovs()
  }
}

function mostrarModalAplicar() {
  const { codigo, cat, n } = state.pendiente
  showModal(`
    <h3>Hay ${n} movimientos parecidos</h3>
    <p style="font-size:13px;color:var(--text-dim);margin-bottom:1rem">
      Se guardó <strong>${esc(codigo)}</strong> → <strong>${esc(cat)}</strong> en el diccionario. ¿A cuáles aplicarlo?
    </p>
    <div style="display:flex;flex-direction:column;gap:8px">
      <button class="btn-primary" onclick="aplicarMasivo('sin_clasificar')">Solo a los que están sin clasificar</button>
      <button class="btn-primary" onclick="aplicarMasivo('todos')">A todos los que contienen ese texto</button>
      <button class="btn-small" onclick="aplicarMasivo('solo')">Solo a este</button>
    </div>
  `)
}

window.aplicarMasivo = async (modo) => {
  const { codigo, cat, tipo } = state.pendiente || {}
  if (modo !== 'solo' && codigo) {
    const patron = `%${codigo.replace(/[%_\\]/g, c => '\\' + c)}%`
    let q = sb.from('movimientos').update({ categoria: cat, tipo }).ilike('descripcion', patron)
    if (modo === 'sin_clasificar') q = q.in('categoria', ['Sin clasificar', 'Ingreso sin clasificar'])
    const { error } = await q
    if (error) alert('Error: ' + error.message)
  }
  state.pendiente = null
  closeModal()
  await cargarDatos()
  renderMovs()
}

// ---------- Diccionario ----------
function renderDic() {
  const container = document.getElementById('dic-list')
  if (state.dic.length === 0) { container.innerHTML = '<div class="empty">Diccionario vacío.</div>'; return }
  container.innerHTML = state.dic.map(d => `<div class="dic-row">
      <span><strong>${esc(d.codigo)}</strong></span>
      <span style="color:var(--text-dim);font-size:12px">${esc(d.categoria)}</span>
      <span class="badge ${badgeTipo(d.tipo)}">${esc(d.tipo)}</span>
      <button class="btn-small" onclick="editarDic(${d.id})">Editar</button>
      <button class="btn-small btn-danger" onclick="eliminarDic(${d.id})">×</button>
    </div>`).join('')

  const cats = [...new Set(state.dic.map(d => d.categoria))].sort()
  container.innerHTML += `
    <div style="margin-top:1rem;padding-top:1rem;border-top:1px solid var(--border)">
      <h3 style="margin-bottom:8px">Renombrar categoría masivamente</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
        <div style="flex:1;min-width:140px"><label style="font-size:11px;color:var(--text-dim)">Categoría actual</label>
          <select id="ren-from">${cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
        <div style="flex:1;min-width:140px"><label style="font-size:11px;color:var(--text-dim)">Nuevo nombre</label>
          <input type="text" id="ren-to" /></div>
        <button class="btn-primary" onclick="renombrarCategoria()">Renombrar</button>
      </div>
    </div>`
}

window.renombrarCategoria = async () => {
  const from = document.getElementById('ren-from').value
  const to = document.getElementById('ren-to').value.trim()
  if (!from || !to) { alert('Completa ambos campos'); return }
  if (!confirm(`¿Renombrar categoría "${from}" a "${to}" en todos los movimientos y el diccionario?`)) return
  const r1 = await sb.from('movimientos').update({ categoria: to }).eq('categoria', from)
  const r2 = await sb.from('diccionario').update({ categoria: to }).eq('categoria', from)
  if (r1.error || r2.error) { alert('Error: ' + (r1.error || r2.error).message); return }
  await cargarDatos()
  renderDic()
}

document.getElementById('btn-add-dic').addEventListener('click', () => editarDic(null))

window.editarDic = (id) => {
  const d = id ? state.dic.find(x => x.id === id) : { codigo: '', significado: '', categoria: '', tipo: 'Necesario' }
  const cats = [...new Set(state.dic.map(x => x.categoria))].filter(c => c).sort()
  showModal(`
    <h3>${id ? 'Editar' : 'Agregar'} concepto</h3>
    <label>Código (texto que aparece en la descripción)</label><input type="text" id="d-codigo" value="${esc(d.codigo)}" />
    <label>Significado</label><input type="text" id="d-significado" value="${esc(d.significado)}" />
    <label>Categoría</label>
    ${selectorCategoria('d-cat-select', 'd-cat-nueva', cats, d.categoria)}
    <label>Tipo</label>
    <select id="d-tipo">${opcionesTipo(d.tipo, false)}</select>
    <div class="modal-actions">
      <button class="btn-small" onclick="closeModal()">Cancelar</button>
      <button class="btn-primary" onclick="guardarDic(${id})">Guardar</button>
    </div>
  `)
  activarSelectorCategoria('d-cat-select', 'd-cat-nueva', cats, d.categoria)
}

window.guardarDic = async (id) => {
  const data = {
    codigo: document.getElementById('d-codigo').value.trim(),
    significado: document.getElementById('d-significado').value.trim(),
    categoria: leerCategoria('d-cat-select', 'd-cat-nueva'),
    tipo: document.getElementById('d-tipo').value,
    user_id: state.userId
  }
  if (!data.codigo || !data.categoria) { alert('Código y categoría obligatorios'); return }
  const { error } = id ? await sb.from('diccionario').update(data).eq('id', id) : await sb.from('diccionario').insert(data)
  if (error) { alert('Error: ' + error.message); return }
  closeModal()
  await cargarDatos()
  renderDic()
}

window.eliminarDic = async (id) => {
  if (!confirm('¿Eliminar concepto?')) return
  const { error } = await sb.from('diccionario').delete().eq('id', id)
  if (error) { alert('Error: ' + error.message); return }
  await cargarDatos()
  renderDic()
}

// ---------- Presupuestos ----------
function renderPres() {
  const container = document.getElementById('pres-list')
  if (state.pres.length === 0) { container.innerHTML = '<div class="empty">Sin presupuestos.</div>'; return }
  const mesActual = mesLocal()
  container.innerHTML = state.pres.map(p => {
    const gastado = state.movs.filter(m => m.categoria === p.categoria && m.fecha.startsWith(mesActual) && m.cargo > 0).reduce((s, m) => s + m.cargo, 0)
    const pct = p.limite_mensual ? Math.round(gastado / p.limite_mensual * 100) : 0
    const color = pct >= 100 ? 'var(--danger)' : pct >= p.alerta_porcentaje ? 'var(--warning)' : 'var(--success)'
    return `<div class="pres-row">
      <div><strong>${esc(p.categoria)}</strong><div style="font-size:11px;color:var(--text-muted)">${fmt(gastado)} / ${fmt(p.limite_mensual)} · <span style="color:${color}">${pct}%</span></div>
        <div class="barra"><div style="width:${Math.min(pct, 100)}%;background:${color}"></div></div></div>
      <span style="color:var(--text-dim);font-size:12px">Alerta: ${p.alerta_porcentaje}%</span>
      <button class="btn-small" onclick="editarPres(${p.id})">Editar</button>
      <button class="btn-small btn-danger" onclick="eliminarPres(${p.id})">×</button>
    </div>`
  }).join('')
}

document.getElementById('btn-add-pres').addEventListener('click', () => editarPres(null))

window.editarPres = (id) => {
  const p = id ? state.pres.find(x => x.id === id) : { categoria: '', limite_mensual: 0, alerta_porcentaje: 80 }
  const cats = [...new Set(state.movs.filter(esGasto).map(m => m.categoria).concat(state.dic.map(d => d.categoria)))].filter(c => c && c !== 'Sin clasificar').sort()
  showModal(`
    <h3>${id ? 'Editar' : 'Agregar'} presupuesto</h3>
    <label>Categoría</label>
    <select id="p-cat-select">${cats.map(c => `<option value="${esc(c)}" ${c === p.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <label>Límite mensual ($)</label><input type="number" id="p-limite" value="${p.limite_mensual}" />
    <label>Alertarme al alcanzar (%)</label><input type="number" id="p-alerta" value="${p.alerta_porcentaje}" min="1" max="100" />
    <div class="modal-actions">
      <button class="btn-small" onclick="closeModal()">Cancelar</button>
      <button class="btn-primary" onclick="guardarPres(${id})">Guardar</button>
    </div>
  `)
}

window.guardarPres = async (id) => {
  const data = {
    categoria: document.getElementById('p-cat-select').value,
    limite_mensual: parseInt(document.getElementById('p-limite').value),
    alerta_porcentaje: parseInt(document.getElementById('p-alerta').value) || 80,
    user_id: state.userId
  }
  if (!data.categoria || !data.limite_mensual) { alert('Campos obligatorios'); return }
  const { error } = id ? await sb.from('presupuestos').update(data).eq('id', id) : await sb.from('presupuestos').insert(data)
  if (error) { alert('Error: ' + error.message); return }
  closeModal()
  await cargarDatos()
  renderPres()
}

window.eliminarPres = async (id) => {
  if (!confirm('¿Eliminar presupuesto?')) return
  const { error } = await sb.from('presupuestos').delete().eq('id', id)
  if (error) { alert('Error: ' + error.message); return }
  await cargarDatos()
  renderPres()
}

// ---------- Modal ----------
function showModal(html) {
  document.getElementById('modal-content').innerHTML = html
  document.getElementById('modal-bg').classList.add('show')
}
window.closeModal = () => { document.getElementById('modal-bg').classList.remove('show') }
document.getElementById('modal-bg').addEventListener('click', e => { if (e.target.id === 'modal-bg') closeModal() })

// ---------- Sesión ----------
function mostrarLogin(visible) {
  document.getElementById('login-screen').style.display = visible ? 'flex' : 'none'
  document.getElementById('app-content').style.display = visible ? 'none' : 'block'
}

async function checkAuth() {
  const { data: { session } } = await sb.auth.getSession()
  if (session) {
    state.userId = session.user.id
    mostrarLogin(false)
    await cargarDatos()
    renderInicio()
  } else {
    state.userId = null
    mostrarLogin(true)
  }
}

sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { state.userId = null; state.movs = []; mostrarLogin(true) } })

document.getElementById('login-btn').addEventListener('click', async () => {
  const email = document.getElementById('login-email').value.trim()
  const password = document.getElementById('login-password').value
  const errorEl = document.getElementById('login-error')
  errorEl.textContent = ''
  if (!email || !password) { errorEl.textContent = 'Completa email y contraseña'; return }
  const { error } = await sb.auth.signInWithPassword({ email, password })
  if (error) { errorEl.textContent = error.message.includes('Invalid') ? 'Email o contraseña incorrectos' : 'No se pudo conectar: ' + error.message; return }
  await checkAuth()
})

document.getElementById('login-password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('login-btn').click()
})

document.getElementById('forgot-btn').addEventListener('click', async () => {
  const email = document.getElementById('login-email').value.trim()
  const errorEl = document.getElementById('login-error')
  if (!email) { errorEl.textContent = 'Escribe tu email primero'; return }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })
  errorEl.style.color = error ? '' : '#6ee7a8'
  errorEl.textContent = error ? error.message : 'Te enviamos un correo para crear una contraseña nueva.'
})

// Al volver desde el correo de recuperación, pedir la contraseña nueva
sb.auth.onAuthStateChange(async (event) => {
  if (event !== 'PASSWORD_RECOVERY') return
  const nueva = prompt('Escribe tu nueva contraseña (mínimo 6 caracteres):')
  if (!nueva) return
  const { error } = await sb.auth.updateUser({ password: nueva })
  alert(error ? 'Error: ' + error.message : 'Contraseña actualizada')
})

document.getElementById('logout-btn').addEventListener('click', async () => { await sb.auth.signOut() })

checkAuth()
