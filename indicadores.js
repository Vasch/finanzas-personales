// Indicadores económicos de Chile (UF, UTM, dólar) desde mindicador.cl: API pública, gratuita,
// sin clave y con CORS. Se guarda la última respuesta en el navegador por si la API no responde.
const KEY = 'indicadores-cl-v1'

export async function getIndicadores() {
  let cache = null
  try { cache = JSON.parse(localStorage.getItem(KEY) || 'null') } catch { /* sin almacenamiento */ }
  if (cache && Date.now() - cache.leido < 6 * 3600e3) return cache
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 6000)
    const r = await fetch('https://mindicador.cl/api', { signal: ctrl.signal })
    clearTimeout(t)
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const j = await r.json()
    const v = k => (j[k] && Number.isFinite(Number(j[k].valor)) ? { valor: Number(j[k].valor), fecha: String(j[k].fecha || '').slice(0, 10) } : null)
    const out = { uf: v('uf'), utm: v('utm'), dolar: v('dolar'), leido: Date.now() }
    if (out.uf || out.utm) { try { localStorage.setItem(KEY, JSON.stringify(out)) } catch { /* sin almacenamiento */ } return out }
  } catch (e) { console.warn('Indicadores:', e) }
  return cache
}
