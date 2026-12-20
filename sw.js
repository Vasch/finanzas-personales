const CACHE = 'finanzas-studio-v27'
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', e => e.waitUntil((async()=>{
 for(const key of await caches.keys()) if(key.startsWith('finanzas-')&&key!==CACHE) await caches.delete(key)
 await clients.claim()
})()))
self.addEventListener('fetch', e=>{
 const url=new URL(e.request.url)
 if(e.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL(self.registration.scope).pathname))return
 const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length)
 const allowed=/^(?:index\.html|app\.js|radar\.js|category-explorer\.js|overview\.js|overview\.css|taxonomy\.js|taxonomy\.css|planning\.js|planning\.css|departamento\.js|departamento\.css|saldos\.js|saldos\.css|ajustes\.js|ajustes\.css|mercadopago\.js|inversiones\.js|deudas\.js|indicadores\.js|gastos-tipo\.js|capital\.js|styles\.css|manifest\.json|icon(?:-blue)?-(?:192|512)\.png)$/.test(relative)||relative===''
 if(!allowed)return
 e.respondWith((async()=>{
  try{
   const response=await fetch(e.request,{cache:'no-cache'})
   if(response.ok){try{const c=await caches.open(CACHE);await c.put(e.request,response.clone())}catch{}}
   return response
  }catch(error){
   const cached=await caches.match(e.request,{cacheName:CACHE})
   if(cached)return cached
   throw error
  }
 })())
})
