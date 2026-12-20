import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { mountCategoryExplorer, closeCategoryExplorer } from './category-explorer.js?v=8'
import { summarize, renderOverview, renderTrend } from './overview.js?v=3'
import { taxonomy, categoryFor, leafOf, pathFor, groupExpenses, renderHierarchy, typeMix, mixMarkup, renderOpportunity, installTaxonomy, resetTaxonomy, availableLeaves, metadataFor } from './taxonomy.js?v=8'
import { renderPlanning, resetPlanning } from './planning.js?v=1'
import { merchantName, merchantKey } from './category-explorer.js?v=8'
import { renderDepto, deptoSnapshot } from './departamento.js?v=4'
import { cuadreBanco, renderCuadre, deudaTarjeta } from './saldos.js?v=5'
import { renderAjustes } from './ajustes.js?v=1'
import { mpResumen, renderMP } from './mercadopago.js?v=4'
import { inversionesSnapshot, renderInversiones } from './inversiones.js?v=2'
import { deudasSnapshot, renderDeudas } from './deudas.js?v=4'
import { getIndicadores } from './indicadores.js?v=1'
import { resumenTipos, renderTipos } from './gastos-tipo.js?v=2'
import { renderCapital } from './capital.js?v=1'

const SUPABASE_URL = 'https://wdwlacdxlvrlthognfzn.supabase.co'
const SUPABASE_KEY = 'sb_publishable_3j__spC7dmwoMYibLZPXPQ_eTm-nC-6'
const sb = createClient(SUPABASE_URL, SUPABASE_KEY)

// Movimientos de este monto o más se tratan como extraordinarios (pie, prepago de CAE, etc.)
// para que no distorsionen el gasto "normal" del mes.
const UMBRAL_EXTRAORDINARIO = 1000000
const TIPOS_GASTO_EXCLUIDOS = ['Ingreso', 'Movimiento interno', 'Excluir']

const state = { movs: [], dic: [], pres: [], charts: {}, mesSeleccionado: null, categoryFocus: '', userId: null, pendiente: null, planningSequence: 0, explorer: null }

const fmt = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL')
const fmtK = v => { const a = Math.abs(v), s = v < 0 ? '-' : ''; return s + (a >= 1e6 ? '$' + (a / 1e6).toFixed(1) + 'M' : a >= 1000 ? '$' + (a / 1000).toFixed(0) + 'K' : '$' + a) }
const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const mesLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const nombreMes = ym => { const [y, m] = ym.split('-'); return `${MESES[parseInt(m) - 1]} ${y}` }
const esGasto = m => m.cargo > 0 && !TIPOS_GASTO_EXCLUIDOS.includes(m.tipo)
const esExtra = m => esGasto(m) && m.cargo >= UMBRAL_EXTRAORDINARIO
const montoIngreso = m => (m.abono || 0) + (m.cargo || 0)
// Ingresos únicos (finiquito, indemnizaciones) que no deben inflar la tasa de ahorro del mes
const esIngresoExtra = m => m.tipo === 'Ingreso' && /^(finiquito|indemnizaci)/i.test(m.categoria || '')
// Reembolsos (ej. alguien te devuelve algo que compraste para esa persona): no son ingreso, se restan del gasto
const esReembolso = m => m.tipo === 'Ingreso' && /^reembolso/i.test(m.categoria || '')
const esIngresoNormal = m => m.tipo === 'Ingreso' && !esIngresoExtra(m) && !esReembolso(m)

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
  if (tab === 'planificar') renderPlan()
  if (tab === 'departamento') renderDeptoTab()
  if (tab === 'inversiones') renderInversionesTab()
  if (tab === 'deudas') renderDeudasTab()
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
  const owner=state.userId
  try {
    const [movs, dic, pres, cats] = await Promise.all([
      traerTodo('movimientos', { col: 'fecha', asc: false }),
      traerTodo('diccionario', { col: 'categoria', asc: true }),
      traerTodo('presupuestos'),
      loadTaxonomy(owner).catch(err=>{console.warn('Catálogo de categorías:',err);return []})
    ])
    if(!owner||state.userId!==owner)return
    installTaxonomy(cats)
    state.movs = movs.map(m => ({ ...m, cargo: Number(m.cargo) || 0, abono: Number(m.abono) || 0 }))
    state.dic = dic
    state.pres = pres
    mostrarError('')
  } catch (err) {
    mostrarError('No se pudieron cargar los datos: ' + err.message)
  }
}

async function loadTaxonomy(owner){
 if(!owner||owner!==state.userId)throw Error('Sesión no disponible');
 const out=[];
 for(let from=0;;from+=1000){
  const {data,error}=await sb.from('categorias').select('hoja,grupo_id,grupo,categoria,subcategoria,color,orden').eq('user_id',owner).order('orden').order('hoja').range(from,from+999);
  if(error)throw error;out.push(...data);if(data.length<1000)break;
 }
 return out;
}
async function renderInversionesTab(){ const root=document.getElementById('inversiones-content'),owner=state.userId; if(!owner||!root)return; root.innerHTML='<p class="hint">Cargando inversiones…</p>'; let rows=[]; try{const {data,error}=await sb.from('inversiones').select('*').eq('user_id',owner);if(error)throw error;rows=data||[]}catch(e){console.warn('Inversiones:',e)} if(state.userId!==owner)return; renderInversiones(root,inversionesSnapshot(rows),{fmt,esc}); }
async function renderDeudasTab(){ const root=document.getElementById('deudas-content'),owner=state.userId; if(!owner||!root)return; root.innerHTML='<p class="hint">Cargando deudas…</p>'; let rows=[],hist=[]; try{const [a,b]=await Promise.all([sb.from('deudas').select('*').eq('user_id',owner),sb.from('deuda_pagos').select('*').eq('user_id',owner)]);if(a.error)throw a.error;rows=a.data||[];hist=b.error?[]:(b.data||[])}catch(e){console.warn('Deudas:',e)} if(state.userId!==owner)return; const ind=await getIndicadores(); if(state.userId!==owner)return; renderDeudas(root,deudasSnapshot(rows,state.movs,ind,hist),{fmt,esc}); }
async function renderDeptoTab(){
 const root=document.getElementById('depto-content'),owner=state.userId;
 if(!owner||!root)return;
 root.innerHTML='<p class="hint">Cargando datos del departamento…</p>';
 let credit=null;
 try{const {data,error}=await sb.from('credito_hipotecario').select('*').eq('user_id',owner).maybeSingle();if(error)throw error;credit=data}
 catch(e){console.warn('Crédito hipotecario:',e)}
 if(state.userId!==owner)return;
 let aliases=new Map();
 try{aliases=await loadMerchantAliases(owner)}catch(e){console.warn('Homologaciones:',e)}
 if(state.userId!==owner)return;
 const ind=await getIndicadores(); if(state.userId!==owner)return; renderDepto(root,state.movs,credit,{fmt,esc,nombreMes,nowMonth:mesLocal(),ufHoy:ind?.uf?.valor||null,merchantName:m=>merchantName(m,aliases)});
}
async function renderPlan(){
 const root=document.getElementById('planning-content'),owner=state.userId,seq=++state.planningSequence;
 if(!owner||!root)return;
 root.innerHTML='<p class="hint">Cargando compromisos y gastos de vacaciones…</p>';
 let aliases=new Map(),aliasError=false;
 try{aliases=await loadMerchantAliases(owner)}catch(e){aliasError=true;console.warn('Alias planificación:',e)}
 if(state.userId!==owner||seq!==state.planningSequence)return;
 renderPlanning(root,state.movs,{fmt,fmtK,esc,nombreMes,esGasto,esExtra,nowMonth:mesLocal(),merchantName:m=>merchantName(m,aliases),hasAlias:m=>aliases.has(merchantKey(m.descripcion)),aliasError,metadataFor,onInspect:(leaf,period)=>{state.mesSeleccionado=period||'';state.categoryFocus=categoryFor({categoria:leaf}).id;irATab('inicio');state.explorer?.open(leaf)}});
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
    x.origen === 'email' && !usados.has(x.id) && (x.moneda || 'CLP') === 'CLP' && x.fuente === m.fuente &&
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
  if(state.mesSeleccionado===null||(state.mesSeleccionado&&!meses.includes(state.mesSeleccionado))) state.mesSeleccionado=meses[0]||''
  sel.innerHTML = '<option value="">Todos los meses</option>' + meses.map(m =>
    `<option value="${m}" ${state.mesSeleccionado === m ? 'selected' : ''}>${nombreMes(m)}</option>`).join('')
  sel.onchange = () => { state.mesSeleccionado = sel.value; renderInicio() }
}

function gastoPorMes(movs) {
  const r = {}
  for (const m of movs) {
    const k = m.fecha.slice(0, 7)
    if (esReembolso(m)) { r[k] = (r[k] || 0) - montoIngreso(m); continue }
    if (!esGasto(m) || esExtra(m)) continue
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
    linea += ` · extrapolación lineal (no pronóstico) a fin de mes ${fmt(proy)}`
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
    if (fijos.length) items.push(`<div class="insight">Gastos necesarios recurrentes ≈ <strong>${fmt(totalFijo)}/mes</strong>: ${fijos.slice(0, 5).map(x => `${esc(x.c)} ${fmtK(x.prom)}`).join(' · ')}</div>`)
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
  document.getElementById('f-group').value='';updateLeafOptions('')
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

async function renderNecPresc(){
  const root=document.getElementById('nec-presc'),owner=state.userId; if(!root||!owner)return
  let tope=600000
  try{const {data}=await sb.from('metas').select('valor').eq('user_id',owner).eq('clave','tope_prescindible').maybeSingle();if(data?.valor)tope=Number(data.valor)}catch(e){console.warn('Metas:',e)}
  if(state.userId!==owner)return
  renderTipos(root,resumenTipos(state.movs,mesLocal().slice(0,7),{esGasto,esExtra,meses:6}),{fmt,esc,tope,umbral:UMBRAL_EXTRAORDINARIO,hoy:new Date(),onTope:async v=>{const {error}=await sb.from('metas').upsert({user_id:owner,clave:'tope_prescindible',valor:v,updated_at:new Date().toISOString()});if(error)throw error;await renderNecPresc()}})
}

async function renderCapitalTotal(cuenta,mpSaldo,deudaTC=0){
  const root=document.getElementById('capital-total'),owner=state.userId; if(!root||!owner)return
  let inv=null,credit=null
  try{const [a,b]=await Promise.all([sb.from('inversiones').select('*').eq('user_id',owner),sb.from('credito_hipotecario').select('*').eq('user_id',owner).maybeSingle()]);if(!a.error)inv=inversionesSnapshot(a.data||[]);if(!b.error)credit=b.data}catch(e){console.warn('Capital:',e)}
  const ind=await getIndicadores(); if(state.userId!==owner)return
  const dep=credit?deptoSnapshot(state.movs,credit,mesLocal().slice(0,7),ind?.uf?.valor||null).patrimonio:null
  renderCapital(root,[
    {nombre:'Cuenta corriente',detalle:deudaTC?'Saldo estimado menos tarjeta por pagar':'Saldo estimado hoy',valor:cuenta!=null?cuenta-deudaTC:null,color:'#8fb0ff',liquido:true},
    {nombre:'Mercado Pago',detalle:'Saldo estimado hoy',valor:mpSaldo,color:'#ffd65c',liquido:true},
    {nombre:'Inversiones',detalle:inv?'Acciones, fondo y APV':'',valor:inv?.total??null,color:'#c5a3f5',liquido:false},
    {nombre:'Departamento',detalle:dep?('Pagado: '+(dep.pctPropio*100).toLocaleString('es-CL',{maximumFractionDigits:1})+'% de UF '+dep.precioUF.toLocaleString('es-CL')):'',valor:dep?.propio??null,color:'#7fd1a4',liquido:false},
  ],{fmt,esc})
}

async function renderCuadreBanco(){
  const root=document.getElementById('cuadre-banco'),owner=state.userId; if(!root||!owner)return
  let saldos=[],aliases=new Map()
  try{const {data,error}=await sb.from('saldos_banco').select('fuente,fecha,capturado_en,saldo').eq('user_id',owner);if(error)throw error;saldos=data||[]}catch(e){console.warn('Saldos banco:',e)}
  try{aliases=await loadMerchantAliases(owner)}catch(e){console.warn('Homologaciones:',e)}
  if(state.userId!==owner)return
  const mp=saldos.filter(x=>x.fuente==='Mercado Pago').sort((a,b)=>(a.fecha+(a.capturado_en||'')).localeCompare(b.fecha+(b.capturado_en||''))).at(-1)
  let mpRows=null
  try{const {data:est}=await sb.from('integraciones').select('conectado').eq('user_id',owner).eq('proveedor','mercadopago').maybeSingle();if(est?.conectado){const {data,error}=await sb.from('mp_reporte').select('fecha,tipo,descripcion,monto_neto,datos').eq('user_id',owner).limit(5000);if(error)throw error;mpRows=data||[]}}catch(e){console.warn('Mercado Pago:',e)}
  if(state.userId!==owner)return
  const mpData=mpRows?mpResumen(mpRows,mp,mesLocal().slice(0,7),state.movs.filter(m=>m.fuente==='Mercado Pago'&&m.tipo==='Movimiento interno'&&(Number(m.cargo)>0||Number(m.abono)>0))):null
  renderMP(document.getElementById('mp-panel'),mpData,{fmt,esc,onSaldo:async monto=>{
    const ahora=new Date(),fecha=ahora.toLocaleDateString('en-CA',{timeZone:'America/Santiago'})
    const {error}=await sb.from('saldos_banco').insert({user_id:owner,fuente:'Mercado Pago',fecha,capturado_en:ahora.toISOString(),saldo:monto,nota:'Ingresado en la app'})
    if(error)throw error
    await renderCuadreBanco()
  }})
  const cuadre=cuadreBanco(state.movs,saldos,'Débito'), tc=deudaTarjeta(state.movs,saldos); renderCapitalTotal(cuadre?.estimado??null, mpData?.saldo?.estimado ?? (mp?Number(mp.saldo):null), tc?.deuda||0);
  renderCuadre(root,cuadre,{fmt,esc,tc,mp:mpData?.saldo?{saldo:mpData.saldo.estimado,fecha:mpData.saldo.fecha}:(mp?{saldo:Number(mp.saldo),fecha:mp.fecha}:null),merchantName:m=>merchantName(m,aliases),onAll:()=>{irATab('movimientos');document.getElementById('f-mes').value='';document.getElementById('f-group').value='';updateLeafOptions('');document.getElementById('f-texto').value='';document.getElementById('f-tipo').value='';aplicarFiltros()},onSave:async monto=>{
    const ahora=new Date(),fecha=mesLocal().slice(0,7)+'-'+String(ahora.getDate()).padStart(2,'0')
    const {error}=await sb.from('saldos_banco').insert({user_id:owner,fuente:'Débito',fecha,capturado_en:ahora.toISOString(),saldo:monto,nota:'Ingresado en la app'})
    if(error)throw error
    await renderCuadreBanco()
  }})
}

function renderInicio() {
  renderSelectorMes()
  renderCuadreBanco()
  renderNecPresc()
  const movs=movsFiltradosPorMes()
  const a=summarize(state.movs,state.mesSeleccionado,{esGasto,esExtra,esIngresoNormal,esIngresoExtra,esReembolso,montoIngreso})
  renderOverview(document.getElementById('radar-financiero'),a,{fmt,esc,nombreMes,onPending:()=>{irATab('movimientos');document.getElementById('f-mes').value=state.mesSeleccionado||'';document.getElementById('f-group').value='';updateLeafOptions('');document.getElementById('f-texto').value='';document.getElementById('f-tipo').value='Sin clasificar';aplicarFiltros()},onImport:()=>document.getElementById('file-input').scrollIntoView({behavior:'smooth',block:'center'})})
  const transfers=movs.filter(m=>m.tipo==='Movimiento interno'&&m.fuente!=='Mercado Pago').reduce((s,m)=>s+(m.cargo||0)-(m.abono||0),0)
  const savings=a.income>0&&!a.partial?((a.income-a.gross+a.refunds)/a.income*100).toFixed(1)+'%':'—'
  document.getElementById('metrics-inicio').innerHTML=[['Transferencias propias netas',fmt(transfers)],['Tasa de ahorro de flujo registrado',savings],['Reembolsos',fmt(a.refunds)],['Ingresos únicos',fmt(a.unique)]].map(([l,v])=>'<div class="metric"><div class="metric-label">'+l+'</div><div class="metric-value neutral">'+v+'</div></div>').join('')
  renderInsights()
  renderChartMensual(state.movs)
  renderTrend(document.getElementById('trend-insights'),state.movs,{esGasto,esExtra,esIngresoNormal,esIngresoExtra,esReembolso,montoIngreso},{fmt,esc,nombreMes,selected:state.mesSeleccionado,nowMonth:mesLocal(),onMonth:key=>{state.mesSeleccionado=key;renderInicio();document.getElementById('f-mes-inicio').scrollIntoView({behavior:'smooth',block:'center'})}})
  renderChartCategoria(movs)
  renderOpportunity(document.getElementById('opportunity-panel'),state.movs,state.mesSeleccionado,{esGasto,esExtra},{fmt,esc,nombreMes,onCategory:id=>{state.categoryFocus=id;irATab('inicio');renderChartCategoria(movs);document.querySelector('.tax-detail')?.scrollIntoView({behavior:'smooth',block:'start'})}})
  renderChartIngresos(movs)
  renderChartInterno(movs)
  renderTopMovs(movs)
}

const ejeColor = { color: '#a5b3c8' }
const grilla = { color: 'rgba(255,255,255,0.05)' }

function renderChartMensual(movs) {
  const byMes = {}
  movs.forEach(m => {
    if (m.tipo === 'Movimiento interno' || m.tipo === 'Excluir') return
    const key = m.fecha.slice(0, 7)
    if (!byMes[key]) byMes[key] = { ingresos: 0, egresos: 0, extra: 0 }
    if (esIngresoExtra(m)) byMes[key].ingresoExtra = (byMes[key].ingresoExtra || 0) + montoIngreso(m)
    else if (esReembolso(m)) byMes[key].egresos -= montoIngreso(m)
    else if (m.tipo === 'Ingreso') byMes[key].ingresos += montoIngreso(m)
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
      { label: 'Ingreso único', data: keys.map(k => byMes[k].ingresoExtra || 0), backgroundColor: '#7dd3fc', stack: 'i' },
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

async function loadMerchantAliases(owner) {
  if (!owner || owner !== state.userId) throw Error('Sesión no disponible')
  const aliases = new Map()
  for (let from=0;;from+=1000) {
    const {data,error}=await sb.from('comercios_homologados').select('descripcion_normalizada,nombre_homologado').eq('user_id',owner).order('descripcion_normalizada').range(from,from+999)
    if(error)throw error
    for(const row of data)aliases.set(row.descripcion_normalizada,row.nombre_homologado)
    if(data.length<1000)break
  }
  return aliases
}
async function writeMerchantAliases(owner,keys,name) {
  if (!owner || owner !== state.userId) throw Error('Sesión no disponible')
  const table=sb.from('comercios_homologados')
  const {error}=name===null?await table.delete().eq('user_id',owner).in('descripcion_normalizada',keys):await table.upsert(keys.map(key=>({user_id:owner,descripcion_normalizada:key,nombre_homologado:name})),{onConflict:'user_id,descripcion_normalizada'})
  if(error)throw error
}

function renderChartCategoria(movs) {
  const grouped=groupExpenses(movs,esGasto)
  if(state.categoryFocus&&!grouped.items.some(g=>g.id===state.categoryFocus))state.categoryFocus=''
  const focused=grouped.items.find(g=>g.id===state.categoryFocus)
  const sorted=(focused?focused.children:grouped.items.flatMap(g=>g.children)).map(c=>[c.key,c.total]).sort((a,b)=>b[1]-a[1])
  const colors=sorted.map(([k])=>categoryFor({categoria:k}).color)
  document.getElementById('category-chart-title').textContent=focused?'Subcategorías · '+focused.name:'Egresos por subcategoría'
  document.getElementById('chart-cat').parentElement.style.height = Math.max(260, sorted.length * 30 + 45) + 'px'
  if (state.charts.cat) state.charts.cat.destroy()
  state.charts.cat = new Chart(document.getElementById('chart-cat'), {
    type: 'bar',
    data: {
      labels: sorted.map(e => e[0]),
      datasets: [{
        label: 'Gasto', data: sorted.map(e => e[1]), backgroundColor: colors, borderRadius:5, maxBarThickness:18,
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
  const explorer=state.explorer=mountCategoryExplorer({chart:state.charts.cat,categories:sorted.map(e=>e[0]),getMovs:()=>state.movs,getPeriod:()=>state.mesSeleccionado,getOwner:()=>state.userId,loadAliases:loadMerchantAliases,writeAliases:writeMerchantAliases,esGasto,fmt,fmtK,nombreMes,esc,typeMix,mixMarkup})
  renderHierarchy(document.getElementById('category-hierarchy'),grouped,{fmt,esc,periodLabel:state.mesSeleccionado?nombreMes(state.mesSeleccionado):'Todo el histórico',selected:state.categoryFocus,openLeaf:explorer.open,onSelect:id=>{state.categoryFocus=id;renderChartCategoria(movs);const active=[...document.querySelectorAll('#category-hierarchy .tax-card')].find(b=>b.dataset.tax===id);active?.focus({preventScroll:true});if(id)document.querySelector('.tax-detail')?.scrollIntoView({behavior:'smooth',block:'start'})}})
  renderChartTipo(focused?movs.filter(m=>categoryFor(m).id===focused.id):movs,focused?.name)
}

function renderChartIngresos(movs) {
  const byCat = {}
  movs.forEach(m => { if (m.tipo === 'Ingreso' && !esReembolso(m)) byCat[m.categoria] = (byCat[m.categoria] || 0) + montoIngreso(m) })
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
  // Visto desde el banco: negativo = enviaste a ahorro/inversión, positivo = retiraste de ahí
  movs.forEach(m => { if (m.tipo === 'Movimiento interno' && m.fuente !== 'Mercado Pago') byCat[m.categoria] = (byCat[m.categoria] || 0) + (m.abono || 0) - (m.cargo || 0) })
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

function renderChartTipo(movs,scope) {
  document.getElementById('type-chart-title').textContent=scope?'Composición · '+scope:'Distribución por tipo';
  const porTipo = { Necesario: 0, Prescindible: 0, 'Sin clasificar': 0 }
  movs.forEach(m => {
    if (!esGasto(m)) return
    if (m.tipo === 'Necesario') porTipo.Necesario += m.cargo
    else if (m.tipo === 'Prescindible') porTipo.Prescindible += m.cargo
    else porTipo['Sin clasificar'] += m.cargo
  })
  const total = Object.values(porTipo).reduce((a, b) => a + b, 0)
  const labels = Object.keys(porTipo).map(k => `${k} (${total > 0 ? ((porTipo[k] / total) * 100).toFixed(1) : 0}%)`)
  if (state.charts.tipo) state.charts.tipo.destroy()
  state.charts.tipo = new Chart(document.getElementById('chart-tipo'), {
    type: 'doughnut',
    data: { labels, datasets: [{ data: Object.values(porTipo), backgroundColor: ['#8aa9ff','#e5b877','#788ba7'], borderColor: '#141c2a', borderWidth: 2 }] },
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
  const ingresos = movs.filter(m => m.tipo === 'Ingreso' && !esReembolso(m)).map(m => ({ ...m, total: montoIngreso(m) })).sort((a, b) => b.total - a.total).slice(0, 10)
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
  const groupSel=document.getElementById('f-group'), groupAct=groupSel.value
  groupSel.innerHTML='<option value="">Todas las categorías</option>'+taxonomy.filter(g=>state.movs.some(m=>categoryFor(m).id===g.id)).map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join('')
  groupSel.value=groupAct
  mesSel.innerHTML = '<option value="">Todos los meses</option>' + meses.map(m => `<option value="${m}">${nombreMes(m)}</option>`).join('')
  mesSel.value = mesAct; updateLeafOptions(catAct)
  aplicarFiltros()
}

function updateLeafOptions(previous=document.getElementById('f-cat').value){
  const parent=document.getElementById('f-group').value,sel=document.getElementById('f-cat')
  const cats=[...new Set(state.movs.filter(m=>!parent||categoryFor(m).id===parent).map(leafOf))].sort((a,b)=>a.localeCompare(b,'es-CL'))
  sel.innerHTML='<option value="">Todas las subcategorías</option>'+cats.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')
  sel.value=cats.includes(previous)?previous:''
}
document.getElementById('f-group').addEventListener('change',()=>{updateLeafOptions('');aplicarFiltros()})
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
  const parent=document.getElementById('f-group').value
  if(parent)filtered=filtered.filter(m=>categoryFor(m).id===parent)
  if (cat) filtered = filtered.filter(m => leafOf(m) === cat)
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
      <div><div class="mov-desc">${origen}${esc(m.descripcion)}</div><div class="mov-cat">${esc(pathFor(m))} · ${esc(m.fuente)}</div></div>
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
  const cats = [...new Set(availableLeaves().concat(state.movs.map(x => x.categoria),state.dic.map(d => d.categoria)))]
    .filter(c => c && c !== 'Sin clasificar' && c !== 'Ingreso sin clasificar').sort()
  showModal(`
    <h3>Editar movimiento</h3>
    <p style="font-size:12px;color:var(--text-dim)">${esc(m.descripcion)} · ${m.cargo > 0 ? '-' + fmt(m.cargo) : '+' + fmt(m.abono)}</p>
    <label>Subcategoría (clasificación bancaria)</label>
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
      <h3 style="margin-bottom:8px">Renombrar subcategoría masivamente</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
        <div style="flex:1;min-width:140px"><label style="font-size:11px;color:var(--text-dim)">Subcategoría actual</label>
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
  const cats = [...new Set(availableLeaves().concat(state.dic.map(x => x.categoria)))].filter(c => c).sort()
  showModal(`
    <h3>${id ? 'Editar' : 'Agregar'} concepto</h3>
    <label>Código (texto que aparece en la descripción)</label><input type="text" id="d-codigo" value="${esc(d.codigo)}" />
    <label>Significado</label><input type="text" id="d-significado" value="${esc(d.significado)}" />
    <label>Subcategoría (clasificación bancaria)</label>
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
    const gastado = state.movs.filter(m => m.categoria === p.categoria && m.fecha.startsWith(mesActual) && esGasto(m)).reduce((s, m) => s + m.cargo, 0)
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
  const cats = [...new Set(availableLeaves({expensesOnly:true}).concat(state.movs.filter(esGasto).map(m=>m.categoria),state.dic.filter(d=>!['Ingreso','Movimiento interno','Excluir'].includes(d.tipo)).map(d=>d.categoria)))].filter(c => c && c !== 'Sin clasificar').sort()
  showModal(`
    <h3>${id ? 'Editar' : 'Agregar'} presupuesto</h3>
    <label>Subcategoría (clasificación bancaria)</label>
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
    resetTaxonomy(); resetPlanning()
    mostrarLogin(true)
  }
}

sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { closeCategoryExplorer(); state.mesSeleccionado = null; state.categoryFocus=''; state.userId = null; state.movs = []; state.explorer=null; state.planningSequence++; resetTaxonomy(); resetPlanning(); document.getElementById('planning-content').replaceChildren(); mostrarLogin(true) } })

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
{
  const dlg=document.getElementById('settings-dialog')
  document.getElementById('settings-btn')?.addEventListener('click',()=>{if(!state.userId)return;dlg.showModal();renderAjustes(document.getElementById('settings-content'),{sb,userId:state.userId,esc,fmt,onChange:()=>renderCuadreBanco()})})
  document.getElementById('settings-close')?.addEventListener('click',()=>dlg.close())
  dlg?.addEventListener('click',e=>{if(e.target===dlg)dlg.close()})
}

checkAuth()
