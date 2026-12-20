// Panel de configuración (rueda ⚙): conexión con Mercado Pago.
// El token se envía una sola vez a la función del servidor y nunca se guarda en el navegador.

const fecha = d => d ? new Date(d).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

async function llamar(sb, body) {
  const { data, error } = await sb.functions.invoke('mercadopago', { body })
  if (error) {
    let msg = 'No se pudo conectar con el servidor.'
    try { const j = await error.context.json(); if (j?.error) msg = j.error } catch { /* sin detalle */ }
    throw new Error(msg)
  }
  return data
}

export async function renderAjustes(root, { sb, userId, esc, fmt, onChange }) {
  if (!root || !userId) return
  root.innerHTML = '<p class="hint">Cargando…</p>'
  let est = null
  try { const { data } = await sb.from('integraciones').select('*').eq('user_id', userId).eq('proveedor', 'mercadopago').maybeSingle(); est = data } catch (e) { console.warn(e) }
  const on = !!est?.conectado
  root.innerHTML = `<section class="aj-card">
    <div class="aj-head"><div><h3>Mercado Pago</h3><p class="hint">Saldo y movimientos automáticos, cada hora.</p></div><span class="aj-pill ${on ? 'on' : ''}">${on ? 'Conectado' : 'Sin conectar'}</span></div>
    ${on ? `<dl class="aj-meta"><div><dt>Última actualización</dt><dd>${esc(fecha(est.ultimo_sync))}</dd></div>${est.ultimo_error ? `<div><dt>Aviso</dt><dd class="aj-warn">${esc(est.ultimo_error)}</dd></div>` : ''}</dl>
      <div class="aj-actions"><button type="button" data-sync>Actualizar ahora</button><button type="button" class="ghost" data-off>Desconectar</button></div>`
    : `<ol class="aj-steps"><li>En Mercado Pago Developers abre tu aplicación → <b>Credenciales de producción</b>.</li><li>Copia el <b>Access Token</b> (empieza con APP_USR-).</li><li>Pégalo aquí y aprieta <b>Conectar</b>.</li></ol>
      <form class="aj-form" autocomplete="off"><label for="mp-token">Access Token</label><input id="mp-token" type="password" autocomplete="off" spellcheck="false" placeholder="APP_USR-…" required><button type="submit">Conectar</button></form>
      <p class="hint">Queda en una parte privada de tu base de datos que la app no puede leer; solo el servidor lo usa para traer tus movimientos. No vuelve a mostrarse.</p>`}
    <p class="aj-status" aria-live="polite"></p>
  </section>`
  const st = root.querySelector('.aj-status')
  const run = async (fn, okMsg) => {
    root.querySelectorAll('button').forEach(b => (b.disabled = true)); st.textContent = 'Un momento…'; st.className = 'aj-status'
    try { const r = await fn(); st.textContent = okMsg(r); await onChange?.(); setTimeout(() => renderAjustes(root, { sb, userId, esc, fmt, onChange }), 1800) }
    catch (e) { st.textContent = e.message; st.className = 'aj-status err'; root.querySelectorAll('button').forEach(b => (b.disabled = false)) }
  }
  root.querySelector('form')?.addEventListener('submit', e => {
    e.preventDefault()
    const input = root.querySelector('#mp-token'), token = input.value.trim()
    input.value = ''
    run(() => llamar(sb, { action: 'connect', token }), r => '✓ Conectado' + (r?.saldo != null ? ' · saldo ' + fmt(r.saldo) : '') + '. Los movimientos llegan en unos minutos.')
  })
  root.querySelector('[data-sync]')?.addEventListener('click', () => run(() => llamar(sb, { action: 'sync' }), r => '✓ Actualizado' + (r?.saldo != null ? ' · saldo ' + fmt(r.saldo) : '')))
  root.querySelector('[data-off]')?.addEventListener('click', () => { if (confirm('¿Desconectar Mercado Pago? Se borra el token del servidor.')) run(() => llamar(sb, { action: 'disconnect' }), () => 'Desconectado.') })
}
