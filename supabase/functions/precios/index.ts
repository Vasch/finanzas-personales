// Precios de inversiones (Edge Function de Supabase), una vez al día con pg_cron.
// - Acciones chilenas: Yahoo Finance (símbolo + ".SN"), precio de cierre más reciente.
// - Cripto (DOGE): CoinGecko en CLP.
// Inserta una foto nueva en public.inversiones (fecha de hoy) con valor = cantidad × precio.
// Sin claves: solo fuentes públicas. Lo autoriza la clave de privado.config ('cron').
import postgres from 'npm:postgres@3.4.4'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 })
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } })
const hoyChile = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
const CRIPTO: Record<string, string> = { DOGE: 'dogecoin', BTC: 'bitcoin', ETH: 'ethereum' }

async function precioAccion(sym: string) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}.SN?range=5d&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0 (finanzas-personales)', Accept: 'application/json' } })
  if (!r.ok) throw new Error('Yahoo ' + r.status)
  const m = (await r.json())?.chart?.result?.[0]?.meta
  const p = Number(m?.regularMarketPrice)
  if (!Number.isFinite(p) || p <= 0) throw new Error('sin precio')
  return { precio: p, fuente: 'Yahoo Finance', cuando: m?.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString().slice(0, 10) : null }
}

async function precioCripto(id: string) {
  const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=clp`, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error('CoinGecko ' + r.status)
  const p = Number((await r.json())?.[id]?.clp)
  if (!Number.isFinite(p) || p <= 0) throw new Error('sin precio')
  return { precio: p, fuente: 'CoinGecko', cuando: null }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  let body: { key?: string } = {}
  try { body = await req.json() } catch { /* vacío */ }
  const [k] = await sql`select v from privado.config where k = 'cron'`
  if (!k || body.key !== k.v) return json({ error: 'No autorizado' }, 401)

  // Última foto de cada instrumento con cantidad conocida (acciones y cripto).
  const ult = await sql`select distinct on (user_id, cuenta, instrumento) user_id, cuenta, tipo, instrumento, nombre, cantidad, costo
    from public.inversiones where cantidad is not null and tipo in ('Acción', 'Cripto')
    order by user_id, cuenta, instrumento, fecha desc, id desc`
  const dia = hoyChile(), out: unknown[] = []
  for (const r of ult) {
    try {
      const q = r.tipo === 'Acción' ? await precioAccion(r.instrumento) : CRIPTO[r.instrumento] ? await precioCripto(CRIPTO[r.instrumento]) : null
      if (!q) { out.push({ instrumento: r.instrumento, error: 'sin fuente' }); continue }
      const valor = Math.round(Number(r.cantidad) * q.precio)
      await sql`delete from public.inversiones where user_id = ${r.user_id} and cuenta = ${r.cuenta} and instrumento = ${r.instrumento} and fecha = ${dia} and nota like 'Precio automático%'`
      await sql`insert into public.inversiones (user_id, fecha, cuenta, tipo, instrumento, nombre, cantidad, costo, valor, nota)
        values (${r.user_id}, ${dia}, ${r.cuenta}, ${r.tipo}, ${r.instrumento}, ${r.nombre}, ${r.cantidad}, ${r.costo}, ${valor},
                ${'Precio automático: ' + q.fuente + ' $' + q.precio.toLocaleString('es-CL', { maximumFractionDigits: 4 }) + (q.cuando ? ' (cierre ' + q.cuando + ')' : '')})`
      out.push({ instrumento: r.instrumento, precio: q.precio, valor })
    } catch (e) { out.push({ instrumento: r.instrumento, error: (e as Error).message }) }
  }
  return json({ ok: true, dia, out })
})
