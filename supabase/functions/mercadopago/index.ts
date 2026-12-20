// Conexión con Mercado Pago (Edge Function de Supabase).
// - connect: guarda el Access Token del usuario en privado.mp_conexion (la app nunca lo vuelve a leer).
// - disconnect: borra el token.
// - sync: reporte "Todas las transacciones" → public.mp_reporte (el saldo lo estima la app).
// - cron: lo llama pg_cron con la clave de privado.config.
// Este archivo no contiene claves: el token lo pega el usuario en la app.
import postgres from 'npm:postgres@3.4.4'
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 })
const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!)
const MP = 'https://api.mercadopago.com'
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const hoyChile = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')

async function userFrom(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!jwt) return null
  const { data, error } = await auth.auth.getUser(jwt)
  return error ? null : data.user
}

const mp = (token: string, path: string, init: RequestInit = {}) =>
  fetch(MP + path, { ...init, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(init.headers || {}) } })

async function estado(uid: string, p: { conectado?: boolean; error?: string | null; detalle?: string | null; sync?: boolean }) {
  await sql`insert into public.integraciones (user_id, proveedor, conectado, ultimo_sync, ultimo_error, detalle)
    values (${uid}, 'mercadopago', ${p.conectado ?? true}, ${p.sync ? new Date() : null}, ${p.error ?? null}, ${p.detalle ?? null})
    on conflict (user_id, proveedor) do update set
      conectado = coalesce(${p.conectado ?? null}, integraciones.conectado),
      ultimo_sync = case when ${!!p.sync} then now() else integraciones.ultimo_sync end,
      ultimo_error = ${p.error ?? null},
      detalle = coalesce(${p.detalle ?? null}, integraciones.detalle)`
}

const num = (s: string | undefined) => {
  if (s == null || s === '') return null
  const t = String(s).trim()
  const n = Number(t)
  if (Number.isFinite(n)) return n
  const m = Number(t.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(m) ? m : null
}

function parseCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim())
  if (!lines.length) return []
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ','
  const split = (l: string) => {
    const out: string[] = []; let cur = '', q = false
    for (let i = 0; i < l.length; i++) {
      const c = l[i]
      if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++ } else q = !q }
      else if (c === sep && !q) { out.push(cur); cur = '' }
      else cur += c
    }
    out.push(cur); return out.map(s => s.trim())
  }
  const head = split(lines[0]).map(h => h.toUpperCase())
  return lines.slice(1).map(l => { const v = split(l), o: Record<string, string> = {}; head.forEach((h, i) => (o[h] = v[i] ?? '')); return o })
}

const COLUMNS = ['SOURCE_ID', 'EXTERNAL_REFERENCE', 'TRANSACTION_TYPE', 'TRANSACTION_DATE', 'TRANSACTION_AMOUNT', 'SETTLEMENT_NET_AMOUNT', 'SETTLEMENT_DATE', 'REAL_AMOUNT', 'DESCRIPTION', 'PAYMENT_METHOD', 'PAYMENT_METHOD_TYPE']

async function ensureConfig(token: string) {
  const g = await mp(token, '/v1/account/settlement_report/config')
  if (g.ok) {
    // Si la configuración existente no trae descripción ni medio de pago, se agregan esas columnas (sin quitar ninguna).
    const cfg = await g.json(), cols: Array<{ key: string }> = Array.isArray(cfg.columns) ? cfg.columns : []
    const tiene = new Set(cols.map(c => c.key)), faltan = COLUMNS.filter(k => !tiene.has(k))
    // include_withdraw: sin esto el reporte omite los traspasos de Mercado Pago a otras cuentas.
    if (!faltan.length && cfg.include_withdraw === true) return null
    const u = await mp(token, '/v1/account/settlement_report/config', { method: 'PUT', body: JSON.stringify({ ...cfg, include_withdraw: true, columns: [...cols, ...faltan.map(key => ({ key }))] }) })
    return u.ok ? null : 'columnas del reporte (' + u.status + ')'
  }
  const base = { file_name_prefix: 'finanzas', include_withdraw: true, show_fee_prevision: false, show_chargeback_cancel: true, coupon_detailed: true, shipping_detail: true, refund_detailed: true, display_timezone: 'GMT-03', notification_email_list: [], frequency: { hour: 3, type: 'daily', value: 1 } }
  let p = await mp(token, '/v1/account/settlement_report/config', { method: 'POST', body: JSON.stringify({ ...base, columns: COLUMNS.map(key => ({ key })) }) })
  if (!p.ok) p = await mp(token, '/v1/account/settlement_report/config', { method: 'POST', body: JSON.stringify(base) })
  return p.ok ? null : 'configuración del reporte (' + p.status + ')'
}

async function sync(uid: string) {
  const [c] = await sql`select access_token, mp_user_id, ultimo_reporte_pedido from privado.mp_conexion where user_id = ${uid}`
  if (!c) return { ok: false, error: 'No conectado' }
  const token = c.access_token as string, errores: string[] = []
  const saldo: number | null = null
  let filas = 0

  // 1) Saldo: la API no lo entrega a cuentas personales (403). La app lo estima con el último saldo informado
  //    (saldos_banco, fuente 'Mercado Pago') más los movimientos de mp_reporte posteriores.

  // 2) Reportes listos para descargar
  try {
    const cfg = await ensureConfig(token); if (cfg) errores.push(cfg)
    const l = await mp(token, '/v1/account/settlement_report/list')
    if (l.ok) {
      const lista = (await l.json()) as Array<{ file_name?: string }>
      const hechos = new Set((await sql`select file_name from privado.mp_archivos where user_id = ${uid}`).map(r => r.file_name))
      for (const rep of (Array.isArray(lista) ? lista : []).filter(r => r.file_name && /\.csv$/i.test(r.file_name) && !hechos.has(r.file_name)).slice(0, 10)) {
        const d = await mp(token, '/v1/account/settlement_report/' + encodeURIComponent(rep.file_name!))
        if (!d.ok) { errores.push('descarga (' + d.status + ')'); continue }
        const rows = parseCsv(await d.text())
        let n = 0
        for (const r of rows) {
          const sid = r.SOURCE_ID || r.EXTERNAL_REFERENCE
          if (!sid) continue
          const fecha = r.TRANSACTION_DATE || r.SETTLEMENT_DATE || r.DATE || null
          await sql`insert into public.mp_reporte (user_id, source_id, tipo, fecha, descripcion, monto_bruto, monto_neto, datos, archivo)
            values (${uid}, ${sid}, ${r.TRANSACTION_TYPE || r.RECORD_TYPE || '-'}, ${fecha ? new Date(fecha) : null}, ${r.DESCRIPTION || null},
                    ${num(r.TRANSACTION_AMOUNT)}, ${num(r.SETTLEMENT_NET_AMOUNT ?? r.REAL_AMOUNT ?? r.NET_CREDIT_AMOUNT)}, ${sql.json(r)}, ${rep.file_name!})
            on conflict (user_id, source_id, tipo) do update set fecha = excluded.fecha, descripcion = excluded.descripcion,
              monto_bruto = excluded.monto_bruto, monto_neto = excluded.monto_neto, datos = excluded.datos, archivo = excluded.archivo`
          n++
        }
        filas += n
        await sql`insert into privado.mp_archivos (user_id, file_name, filas) values (${uid}, ${rep.file_name!}, ${n}) on conflict do nothing`
      }
    } else errores.push('lista de reportes (' + l.status + ')')

    // 3) Pedir un reporte nuevo una vez al día (el primero, de 30 días; rangos largos dan 400)
    const ultimo = c.ultimo_reporte_pedido ? new Date(c.ultimo_reporte_pedido) : null
    if (!ultimo || Date.now() - ultimo.getTime() > 20 * 3600e3) {
      const fin = new Date(), ini = new Date(fin.getTime() - (ultimo ? 3 : 30) * 86400e3)
      const p = await mp(token, '/v1/account/settlement_report', { method: 'POST', body: JSON.stringify({ begin_date: iso(ini), end_date: iso(fin) }) })
      if (p.ok || p.status === 202) await sql`update privado.mp_conexion set ultimo_reporte_pedido = now() where user_id = ${uid}`
      else errores.push('pedir reporte (' + p.status + ')')
    }
  } catch (e) { errores.push('reporte: ' + (e as Error).message) }

  await estado(uid, { error: errores.length ? errores.join(' · ') : null, sync: true })
  return { ok: true, saldo, filas, errores }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  let body: { action?: string; token?: string; key?: string; diag?: boolean } = {}
  try { body = await req.json() } catch { /* vacío */ }

  if (body.action === 'cron') {
    const [k] = await sql`select v from privado.config where k = 'cron'`
    if (!k || body.key !== k.v) return json({ error: 'No autorizado' }, 401)
    if ((body as { diag?: boolean }).diag) {
      // Diagnóstico: solo estados HTTP y mensajes de error de Mercado Pago, nunca datos ni el token.
      const [c] = await sql`select access_token, mp_user_id from privado.mp_conexion limit 1`
      if (!c) return json({ error: 'sin conexión' })
      const t = c.access_token as string, out: Record<string, unknown> = {}
      for (const p of [`/users/${c.mp_user_id}/mercadopago_account/balance`, '/v1/account/balance', `/v1/users/${c.mp_user_id}/balance`, '/v1/account/release_report/config']) {
        const r = await mp(t, p); out[p.replace(String(c.mp_user_id), 'ID')] = r.status; await r.body?.cancel()
      }
      const cfg = await mp(t, '/v1/account/settlement_report/config')
      out.config = cfg.ok ? Object.keys(await cfg.json()) : cfg.status
      const fin = new Date(), ini = new Date(fin.getTime() - 3 * 86400e3)
      const p = await mp(t, '/v1/account/settlement_report', { method: 'POST', body: JSON.stringify({ begin_date: iso(ini), end_date: iso(fin) }) })
      out.crear = { status: p.status, body: (await p.text()).slice(0, 300) }
      return json(out)
    }
    const users = await sql`select user_id from privado.mp_conexion`
    const out = []
    for (const u of users) { try { out.push(await sync(u.user_id)) } catch (e) { out.push({ ok: false, error: (e as Error).message }) } }
    return json({ ok: true, n: out.length })
  }

  const user = await userFrom(req)
  if (!user) return json({ error: 'Inicia sesión en la app' }, 401)

  if (body.action === 'connect') {
    const token = String(body.token || '').trim()
    if (!/^APP_USR-[\w-]{20,}$/.test(token)) return json({ error: 'Eso no parece un Access Token de producción (empieza con APP_USR-).' }, 400)
    const me = await mp(token, '/users/me')
    if (!me.ok) return json({ error: 'Mercado Pago no aceptó ese token (' + me.status + '). Revisa que sea el de producción.' }, 400)
    const info = await me.json()
    await sql`insert into privado.mp_conexion (user_id, access_token, mp_user_id) values (${user.id}, ${token}, ${String(info.id)})
      on conflict (user_id) do update set access_token = excluded.access_token, mp_user_id = excluded.mp_user_id, conectado_en = now(), ultimo_reporte_pedido = null`
    await estado(user.id, { conectado: true, detalle: 'Cuenta conectada' })
    const r = await sync(user.id)
    return json({ ok: true, saldo: r.saldo, errores: r.errores })
  }
  if (body.action === 'disconnect') {
    await sql`delete from privado.mp_conexion where user_id = ${user.id}`
    await estado(user.id, { conectado: false, detalle: 'Desconectado' })
    return json({ ok: true })
  }
  if (body.action === 'sync') return json(await sync(user.id))
  return json({ error: 'Acción desconocida' }, 400)
})
