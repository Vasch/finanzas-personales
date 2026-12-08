/**
 * Sincroniza los correos de Banco de Chile con la app Finanzas Personales (Supabase).
 *
 * Corre en tu cuenta de Google (script.google.com) cada 30 minutos:
 *  - lee los avisos del banco (compras, cargos, giros, transferencias, pagos),
 *  - los clasifica con tu diccionario,
 *  - los guarda en la tabla movimientos (sin duplicar: usa el id del correo),
 *  - y de paso mantiene activo el proyecto de Supabase para que no se pause.
 *
 * Instalación: ver gmail-sync/README.md
 */

const SUPABASE_URL = 'https://wdwlacdxlvrlthognfzn.supabase.co'
const USER_ID = 'cf94db6b-5c37-4943-936b-331e788200c9'
// Primer día a importar si nunca ha corrido (después de la última cartola cargada a mano)
const DESDE_INICIAL = '2026/04/21'
const QUERY_BASE = 'from:(enviodigital@bancochile.cl OR serviciodetransferencias@bancochile.cl OR serviciotransferencias@bancochile.cl)'
const MESES_ES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 }
const MESES_CORTO = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']

// ---------- Punto de entrada ----------

/** Ejecuta esta función una vez a mano: crea el disparador cada 30 min y hace la primera carga. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t) })
  ScriptApp.newTrigger('sincronizar').timeBased().everyMinutes(30).create()
  sincronizar()
}

function sincronizar() {
  const props = PropertiesService.getScriptProperties()
  const key = props.getProperty('SUPABASE_SECRET_KEY')
  if (!key) throw new Error('Falta la propiedad SUPABASE_SECRET_KEY (Configuración del proyecto → Propiedades del script)')

  const ultima = props.getProperty('ULTIMA_SYNC') // epoch en segundos
  // Se revisa con 2 días de traslape: los duplicados se descartan por el id del correo
  const desde = ultima ? 'after:' + (Number(ultima) - 2 * 86400) : 'after:' + DESDE_INICIAL
  const inicio = Math.floor(Date.now() / 1000)

  const dic = traerDiccionario(key)
  const filas = []
  const ignorados = {}
  for (let start = 0; ; start += 100) {
    const hilos = GmailApp.search(QUERY_BASE + ' ' + desde, start, 100)
    for (const hilo of hilos) {
      for (const msg of hilo.getMessages()) {
        if (!/bancochile\.cl/i.test(msg.getFrom())) continue
        const mov = parsearCorreo(msg.getSubject(), msg.getPlainBody(), msg.getDate())
        if (!mov) { ignorados[msg.getSubject()] = (ignorados[msg.getSubject()] || 0) + 1; continue }
        filas.push(completar(mov, msg.getId(), dic))
      }
    }
    if (hilos.length < 100) break
  }

  let insertados = 0
  for (let i = 0; i < filas.length; i += 200) insertados += insertar(key, filas.slice(i, i + 200))
  props.setProperty('ULTIMA_SYNC', String(inicio))
  console.log(`Leídos ${filas.length} correos de movimientos, ${insertados} nuevos. Ignorados: ${JSON.stringify(ignorados)}`)
  return { leidos: filas.length, insertados }
}

// ---------- Lectura de cada tipo de correo ----------

function limpiar(body) {
  // Quita bordes de tabla y asteriscos de negrita, pero conserva los de comercios como PP*GOOGLE
  return String(body).replace(/\|/g, ' ').replace(/(^|\s)\*+|\*+(?=\s|$)/g, '$1').replace(/\s+/g, ' ').trim()
}

function monto(s) { return Number(String(s).replace(/\./g, '').replace(',', '.')) }

function fechaDe(dmY) { const [d, m, y] = dmY.split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }

function fechaLocal(date) { return Utilities.formatDate(date, 'America/Santiago', 'yyyy-MM-dd') }

/** Devuelve {fecha, descripcion, cargo, abono, fuente, moneda?, monto_original?} o null si el correo no es un movimiento. */
function parsearCorreo(asunto, body, fechaCorreo) {
  const t = limpiar(body)
  const f = fechaLocal(fechaCorreo)
  let m

  // Compra con tarjeta de crédito (pesos o dólares)
  if (/Compra con Tarjeta de Cr[eé]dito/i.test(asunto) &&
      (m = t.match(/compra por (US\$|\$)\s?([\d.,]+) con Tarjeta de Cr[eé]dito \S+ en (.+?) el (\d{2}\/\d{2}\/\d{4})/i))) {
    const usd = m[1].toUpperCase() === 'US$'
    return { fecha: fechaDe(m[4]), descripcion: m[3].trim(), cargo: usd ? 0 : monto(m[2]), abono: 0, fuente: 'TC',
      moneda: usd ? 'USD' : 'CLP', monto_original: monto(m[2]) }
  }

  // Compra con débito / cargo en cuenta
  if ((m = t.match(/compra por \$\s?([\d.]+) con cargo a Cuenta \S+ en (.+?) el (\d{2}\/\d{2}\/\d{4})/i))) {
    return { fecha: fechaDe(m[3]), descripcion: 'PAGO:' + m[2].trim(), cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  // Giro en cajero
  if ((m = t.match(/giro en .+? por \$\s?([\d.]+) con cargo a Cuenta \S+ el (\d{2}\/\d{2}\/\d{4})/i))) {
    return { fecha: fechaDe(m[2]), descripcion: 'GIRO CAJERO AUTOMATICO', cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  // Pago de tarjeta de crédito desde la cuenta corriente (no es gasto: se excluye)
  if (/Pago de Tarjeta de Cr[eé]dito/i.test(asunto) && (m = t.match(/Monto \$\s?([\d.]+)/i))) {
    return { fecha: f, descripcion: 'PAGO TARJETA DE CREDITO ' + (/Internacional/i.test(asunto) ? 'INTERNACIONAL' : 'NACIONAL'),
      cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  // Transferencia enviada
  if (/Transferencia a Terceros|Transferencias? de Fondos a/i.test(asunto) && (m = t.match(/Monto \$\s?([\d.]+)/i))) {
    const nombre = (t.match(/Destino Nombre y Apellido (.+?) Rut/i) || t.match(/Datos del Destinatario Nombre (.+?) Rut/i) ||
      asunto.match(/Fondos a (.+)$/i) || [, 'tercero'])[1].trim()
    return { fecha: f, descripcion: 'TRASPASO A:' + nombre, cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  // Transferencia recibida
  if (/Aviso de transferencia de fondos/i.test(asunto) && (m = t.match(/Monto \$\s?([\d.]+)/i))) {
    const quien = (t.match(/cliente (.+?) ha efectuado/i) || [, 'tercero'])[1].trim()
    const asuntoTx = (t.match(/Asunto (.+?) Datos de destinatario/i) || [, ''])[1].trim()
    return { fecha: f, descripcion: 'TRASPASO DE:' + quien + (asuntoTx ? ' (' + asuntoTx + ')' : ''), cargo: 0, abono: monto(m[1]), fuente: 'Débito' }
  }

  // Pago de cuentas (Servipag, etc.)
  if (/Pago de Comercios/i.test(asunto) && (m = t.match(/Monto total \$\s?([\d.]+)/i))) {
    const comercio = (t.match(/Comercio (.+?) Detalle del pago/i) || [, 'COMERCIO'])[1].trim()
    const detalle = (t.match(/Descripci[oó]n Precio Cantidad Monto (.+?) Monto total/i) || [, ''])[1]
      .replace(/\$\s?[\d.]+/g, '').replace(/\b1\b/g, '').replace(/\s+/g, ' ').trim()
    const desc = (/servipag/i.test(comercio) ? 'PAGO EN SERVIPAG.COM*' : 'PAGO:' + comercio) + (detalle ? ' ' + detalle : '')
    return { fecha: f, descripcion: desc.slice(0, 120), cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  return null // cartolas, avisos de seguridad, cuota hipotecaria sin monto, etc.
}

// ---------- Clasificación y guardado ----------

function completar(mov, msgId, dic) {
  if (mov.moneda === 'USD') mov.cargo = Math.round(mov.monto_original * dolar(mov.fecha))
  const desc = mov.descripcion.toUpperCase()
  let clase = null
  for (const d of dic) { if (desc.indexOf(d.codigo.toUpperCase().replace(/\s+/g, ' ')) >= 0) { clase = d; break } }
  if (!clase && /^PAGO TARJETA DE CREDITO/.test(desc)) clase = { categoria: 'Pago Tarjeta de Crédito', tipo: 'Excluir' }
  if (!clase) clase = mov.abono > 0 ? { categoria: 'Ingreso sin clasificar', tipo: 'Ingreso' } : { categoria: 'Sin clasificar', tipo: 'Sin clasificar' }
  return Object.assign({
    moneda: 'CLP', monto_original: null
  }, mov, {
    categoria: clase.categoria, tipo: clase.tipo,
    mes: MESES_CORTO[Number(mov.fecha.slice(5, 7)) - 1],
    hash: 'gmail_' + msgId, ref: 'gmail_' + msgId, origen: 'email', user_id: USER_ID
  })
}

function headers(key) {
  return { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
}

function traerDiccionario(key) {
  const r = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/diccionario?select=codigo,categoria,tipo&user_id=eq.${USER_ID}`,
    { headers: headers(key), muteHttpExceptions: true })
  if (r.getResponseCode() !== 200) throw new Error('Supabase respondió ' + r.getResponseCode() + ': ' + r.getContentText())
  // Códigos más largos primero: son más específicos
  return JSON.parse(r.getContentText()).sort((a, b) => b.codigo.length - a.codigo.length)
}

function insertar(key, filas) {
  const r = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/movimientos?on_conflict=ref`, {
    method: 'post', muteHttpExceptions: true, payload: JSON.stringify(filas),
    headers: Object.assign(headers(key), { Prefer: 'resolution=ignore-duplicates,return=representation' })
  })
  if (r.getResponseCode() >= 300) throw new Error('Error al guardar: ' + r.getResponseCode() + ' ' + r.getContentText())
  return JSON.parse(r.getContentText() || '[]').length
}

/** Dólar observado del día (mindicador.cl), con caché. */
function dolar(fecha) {
  const cache = CacheService.getScriptCache()
  const k = 'usd_' + fecha
  const c = cache.get(k)
  if (c) return Number(c)
  let valor = 950
  try {
    const [y, m, d] = fecha.split('-')
    const r = UrlFetchApp.fetch(`https://mindicador.cl/api/dolar/${d}-${m}-${y}`, { muteHttpExceptions: true })
    const serie = JSON.parse(r.getContentText()).serie || []
    if (serie.length) valor = serie[0].valor
    else {
      const r2 = UrlFetchApp.fetch('https://mindicador.cl/api/dolar', { muteHttpExceptions: true })
      valor = JSON.parse(r2.getContentText()).serie[0].valor
    }
  } catch (e) { console.warn('No se pudo obtener el dólar, se usa ' + valor) }
  cache.put(k, String(valor), 21600)
  return valor
}

/** Prueba sin guardar nada: muestra cómo se leerían los últimos 30 correos del banco. */
function probar() {
  for (const hilo of GmailApp.search(QUERY_BASE, 0, 30)) {
    for (const msg of hilo.getMessages()) {
      console.log(msg.getSubject(), '→', JSON.stringify(parsearCorreo(msg.getSubject(), msg.getPlainBody(), msg.getDate())))
    }
  }
}
