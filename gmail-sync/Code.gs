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
// Datos personales en Propiedades del script, no en el código (el repositorio es público):
//   USER_ID  = id del usuario en Supabase (Authentication → Users)
//   TITULAR  = tu nombre y apellido tal como aparecen en Mercado Pago (para reconocer traspasos a tu propia cuenta)
const PROPS = PropertiesService.getScriptProperties()
const USER_ID = PROPS.getProperty('USER_ID') || ''
const TITULAR = (PROPS.getProperty('TITULAR') || '').toLowerCase().split(/\s+/).filter(Boolean)
// Primer día a importar si nunca ha corrido (después de la última cartola cargada a mano)
const DESDE_INICIAL = '2026/04/21'
// Banco de Chile (tu cuenta), avisos de abonos de otros bancos y Mercado Pago
const REMITENTES = [
  'enviodigital@bancochile.cl', 'serviciodetransferencias@bancochile.cl', 'serviciotransferencias@bancochile.cl',
  'bci.cl', 'scotiabank.cl', 'bancofalabella.com', 'bice.cl', 'santander.cl', 'bancoestado.cl', 'itau.cl',
  'security.cl', 'bancoripley.cl', 'coopeuch.cl', 'tenpo.cl', 'mach.cl', 'bancointernacional.cl', 'info@mercadopago.com'
]
const QUERY_BASE = 'from:(' + REMITENTES.join(' OR ') + ')'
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
  const t0 = Date.now()
  const props = PropertiesService.getScriptProperties()
  const key = props.getProperty('SUPABASE_SECRET_KEY')
  if (!key) throw new Error('Falta la propiedad SUPABASE_SECRET_KEY (Configuración del proyecto → Propiedades del script)')
  if (!USER_ID) throw new Error('Falta la propiedad USER_ID (Configuración del proyecto → Propiedades del script)')

  // Si una carga anterior no alcanzó a terminar, se retoma desde donde quedó
  let desde = props.getProperty('PENDIENTE_DESDE')
  let start = Number(props.getProperty('PENDIENTE_START') || 0)
  if (!desde) {
    const ultima = props.getProperty('ULTIMA_SYNC') // epoch en segundos
    // 2 días de traslape: los duplicados se descartan por el id del correo
    desde = ultima ? 'after:' + (Number(ultima) - 2 * 86400) : 'after:' + DESDE_INICIAL
    start = 0
    props.setProperty('PENDIENTE_DESDE', desde)
    props.setProperty('PENDIENTE_INICIO', String(Math.floor(Date.now() / 1000)))
  }

  const dic = traerDiccionario(key)
  let leidos = 0, insertados = 0
  const ignorados = {}
  for (; ; start += 50) {
    // Google corta las ejecuciones a los 6 minutos: se guarda el avance antes
    if (Date.now() - t0 > 4.5 * 60 * 1000) {
      props.setProperty('PENDIENTE_START', String(start))
      console.log(`Pausa por tiempo en ${start}. Leídos ${leidos}, nuevos ${insertados}. Sigue en la próxima ejecución.`)
      return { leidos, insertados, completo: false }
    }
    const hilos = GmailApp.search(QUERY_BASE + ' ' + desde, start, 50)
    const filas = []
    for (const hilo of hilos) {
      for (const msg of hilo.getMessages()) {
        const mov = parsearCorreo(msg.getSubject(), msg.getPlainBody(), msg.getDate())
        if (!mov) { ignorados[msg.getSubject()] = (ignorados[msg.getSubject()] || 0) + 1; continue }
        filas.push(completar(mov, msg.getId(), dic))
      }
    }
    if (filas.length) insertados += insertar(key, filas)
    leidos += filas.length
    if (hilos.length < 50) break
  }

  props.setProperty('ULTIMA_SYNC', props.getProperty('PENDIENTE_INICIO'))
  props.deleteProperty('PENDIENTE_DESDE'); props.deleteProperty('PENDIENTE_START'); props.deleteProperty('PENDIENTE_INICIO')
  console.log(`Listo. Leídos ${leidos} correos de movimientos, ${insertados} nuevos. Ignorados: ${JSON.stringify(ignorados)}`)
  return { leidos, insertados, completo: true }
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
    // El aviso llega aunque el destino sea otra cuenta tuya (ej. Mercado Pago): ahí la plata entró a esa cuenta, no al Banco de Chile
    const bancoDestino = (t.match(/Datos de destinatario .*? Banco (.+?) Cuenta destino/i) || [, 'Banco Chile'])[1]
    const fuente = /chile|edwards/i.test(bancoDestino) ? 'Débito' : /mercado ?pago/i.test(bancoDestino) ? 'Mercado Pago' : 'Otra cuenta'
    return { fecha: f, descripcion: 'TRASPASO DE:' + quien + (asuntoTx ? ' (' + asuntoTx + ')' : ''), cargo: 0, abono: monto(m[1]), fuente }
  }

  // Pago de cuentas (Servipag, etc.)
  if (/Pago de Comercios/i.test(asunto) && (m = t.match(/Monto total \$\s?([\d.]+)/i))) {
    const comercio = (t.match(/Comercio (.+?) Detalle del pago/i) || [, 'COMERCIO'])[1].trim()
    const detalle = (t.match(/Descripci[oó]n Precio Cantidad Monto (.+?) Monto total/i) || [, ''])[1]
      .replace(/\$\s?[\d.]+/g, '').replace(/\b1\b/g, '').replace(/\s+/g, ' ').trim()
    const desc = (/servipag/i.test(comercio) ? 'PAGO EN SERVIPAG.COM*' : 'PAGO:' + comercio) + (detalle ? ' ' + detalle : '')
    return { fecha: f, descripcion: desc.slice(0, 120), cargo: monto(m[1]), abono: 0, fuente: 'Débito' }
  }

  // Mercado Pago: pago con saldo de la cuenta (si se pagó con tarjeta, ya llega el aviso de la tarjeta)
  if (/Pago aprobado/i.test(asunto) && /Dinero disponible/i.test(t) && (m = t.match(/Pagaste \$\s?([\d.]+)/i))) {
    const comercio = (asunto.match(/Pago aprobado en (.+)$/i) || [, ''])[1].trim() || 'MERCADO PAGO'
    return { fecha: f, descripcion: 'MERCADOPAGO*' + comercio, cargo: monto(m[1]), abono: 0, fuente: 'Mercado Pago' }
  }

  // Mercado Pago: transferencia enviada (las que van a tu propia cuenta se ignoran: es un traspaso interno)
  if (/Tu transferencia fue enviada/i.test(asunto) && (m = t.match(/transferencia de \$\s?([\d.]+)/i))) {
    const nombre = (t.match(/Nombre y apellido:\s*(.+?)\s+Entidad/i) || [, 'tercero'])[1].trim()
    // A tu propia cuenta: sale de tu ahorro en Mercado Pago hacia el banco (movimiento interno, no es gasto)
    if (TITULAR.length && TITULAR.every(p => nombre.toLowerCase().includes(p))) {
      return { fecha: f, descripcion: 'TRASPASO A:' + nombre + ' (desde Mercado Pago)', cargo: monto(m[1]), abono: 0, fuente: 'Mercado Pago',
        clase: { categoria: 'Movimiento Cuenta Mercado Pago', tipo: 'Movimiento interno' } }
    }
    return { fecha: f, descripcion: 'TRASPASO A:' + nombre, cargo: monto(m[1]), abono: 0, fuente: 'Mercado Pago' }
  }

  // Transferencia recibida desde otro banco (BCI, Scotiabank, Falabella, BICE, ...): así llegan sueldos pagados desde otro banco
  if (/recib|a tu cuenta|a su cuenta|hacia su cuenta|hacia la cuenta|abono/i.test(asunto + ' ' + t) &&
      (m = t.match(/Monto(?: transferido| transferencia)?\s*:?\s*\$?\s*([\d.]+)/i))) {
    const quien = ((t.match(/cliente(?: el Sr\(a\))?\s+(.+?)(?:,\s*rut [\d.]+-[\dkK])?,?\s+(?:ha instruido|ha efectuado|le informamos)/i) ||
      t.match(/Cuenta de origen Nombre (.+?) Banco/i) || t.match(/Titular de la cuenta de origen\s*:?\s*(.+?) Banco/i) || [, 'tercero'])[1]).trim()
    const fechaAbono = (t.match(/(?:Fecha de (?:pago|abono)\s*:?\s*|con fecha (?:de hoy )?)(\d{2}\/\d{2}\/\d{4})/i) || [])[1]
    let nota = (t.match(/(?:Comentario para el destinatario|Mensaje|Asunto)\s*:?\s*(.+?)(?=\s+(?:N[uú]mero de operaci|Mesa Central|Atentamente|Cordialmente|Monto|Fecha|Operaci[oó]n|Si tienes)|$)/i) || [, ''])[1].trim()
    if (/^(transferencia realizada|operaci[oó]n)$/i.test(nota) || nota.length > 60) nota = ''
    return { fecha: fechaAbono ? fechaDe(fechaAbono) : f, descripcion: 'TRASPASO DE:' + quien + (nota ? ' (' + nota + ')' : ''),
      cargo: 0, abono: monto(m[1]), fuente: 'Débito' }
  }

  return null // cartolas, avisos de seguridad, cuota hipotecaria sin monto, etc.
}

// ---------- Clasificación y guardado ----------

function completar(mov, msgId, dic) {
  if (mov.moneda === 'USD') mov.cargo = Math.round(mov.monto_original * dolar(mov.fecha))
  const desc = mov.descripcion.toUpperCase()
  let clase = mov.clase || null
  delete mov.clase
  if (!clase) for (const d of dic) { if (desc.indexOf(d.codigo.toUpperCase().replace(/\s+/g, ' ')) >= 0) { clase = d; break } }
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

/** Dólar observado del día (mindicador.cl). Una consulta por año; si el servicio falla, usa el último valor conocido. */
const _dolarAnio = {}
let _dolarCaido = false
function dolar(fecha) {
  const props = PropertiesService.getScriptProperties()
  const respaldo = Number(props.getProperty('ULTIMO_DOLAR') || 950)
  const anio = fecha.slice(0, 4)
  if (!_dolarAnio[anio] && !_dolarCaido) {
    try {
      const r = UrlFetchApp.fetch('https://mindicador.cl/api/dolar/' + anio, { muteHttpExceptions: true })
      const serie = JSON.parse(r.getContentText()).serie || []
      _dolarAnio[anio] = {}
      for (const x of serie) _dolarAnio[anio][x.fecha.slice(0, 10)] = x.valor
      if (serie.length) props.setProperty('ULTIMO_DOLAR', String(serie[0].valor))
    } catch (e) {
      _dolarCaido = true
      console.warn('No se pudo obtener el dólar, se usa ' + respaldo)
    }
  }
  const tabla = _dolarAnio[anio] || {}
  // El dólar no se publica fines de semana ni feriados: se busca el día hábil anterior
  const d = new Date(fecha + 'T12:00:00Z')
  for (let i = 0; i < 7; i++) {
    const k = d.toISOString().slice(0, 10)
    if (tabla[k]) return tabla[k]
    d.setUTCDate(d.getUTCDate() - 1)
  }
  return respaldo
}

/** Vuelve a revisar todos los correos desde DESDE_INICIAL (los ya guardados se ignoran). Úsala tras agregar un tipo de correo nuevo. */
function recargarDesdeInicio() {
  const props = PropertiesService.getScriptProperties()
  props.setProperty('PENDIENTE_DESDE', 'after:' + DESDE_INICIAL)
  props.setProperty('PENDIENTE_START', '0')
  props.setProperty('PENDIENTE_INICIO', String(Math.floor(Date.now() / 1000)))
  return sincronizar()
}

/** Prueba sin guardar nada: muestra cómo se leerían los últimos 30 correos del banco. */
function probar() {
  for (const hilo of GmailApp.search(QUERY_BASE, 0, 30)) {
    for (const msg of hilo.getMessages()) {
      console.log(msg.getSubject(), '→', JSON.stringify(parsearCorreo(msg.getSubject(), msg.getPlainBody(), msg.getDate())))
    }
  }
}
