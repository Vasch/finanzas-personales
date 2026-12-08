// Exploración de categorías. Los alias se persisten mediante el adaptador autenticado de app.js.
const categoryOf = m => String(m.categoria || 'Sin clasificar')
const sum = rows => rows.reduce((a,m) => a + (Number(m.cargo)||0),0)
const monthOf = m => String(m.fecha).slice(0,7)
const monthsBetween = (start,end) => {
  if(!start||!end||start>end)return []
  let [y,m]=start.split('-').map(Number);const out=[]
  for(let i=0;i<1200;i++){const key=y+'-'+String(m).padStart(2,'0');if(key>end)break;out.push(key);if(++m===13){m=1;y++}}
  return out
}
export function categorySnapshot(movs,category,period,esGasto) {
 const expenses=movs.filter(esGasto)
 const own=expenses.filter(m=>categoryOf(m)===category)
 const rows=own.filter(m=>!period||monthOf(m)===period).sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))||Number(b.cargo)-Number(a.cargo))
 const scope=expenses.filter(m=>!period||monthOf(m)===period)
 const byMonth=new Map(),covered=new Set(movs.map(monthOf).filter(x=>/^\d{4}-\d{2}$/.test(x)))
 for(const m of own){const k=monthOf(m);byMonth.set(k,(byMonth.get(k)||0)+(Number(m.cargo)||0))}
 const keys=[...covered].sort()
 const months=monthsBetween(keys[0],keys.at(-1)).map(key=>({key,amount:covered.has(key)?byMonth.get(key)||0:null}))
 const total=sum(rows),all=sum(scope)
 return {rows,total,count:rows.length,average:rows.length?total/rows.length:0,share:all>0?total/all*100:0,months}
}

// Normalización conservadora: no elimina sucursales, números ni nombres legales.
export const merchantKey = value => String(value||'Sin descripción').normalize('NFKC').trim().replace(/^PAGO\s*:\s*/i,'').replace(/\s+/g,' ').toLocaleUpperCase('es-CL')||'SIN DESCRIPCIÓN'
const prettyMerchant = key => key.toLocaleLowerCase('es-CL').replace(/(^|[\s/.-])(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase('es-CL')).replace(/\bSpa\b/g,'SpA')
export const merchantName = (m,aliases) => aliases.get(merchantKey(m.descripcion))||prettyMerchant(merchantKey(m.descripcion))
export const merchantGroup = (m,aliases) => merchantName(m,aliases).normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleUpperCase('es-CL')
export function merchantRanking(rows,aliases=new Map(),order='total'){
 const groups=new Map()
 for(const m of rows){
   const key=merchantGroup(m,aliases),name=merchantName(m,aliases)
   const g=groups.get(key)||{key,name,count:0,total:0,days:new Set(),months:new Set(),raw:new Set(),sources:new Map()}
   g.count++;g.total+=Number(m.cargo)||0;g.days.add(String(m.fecha));g.months.add(monthOf(m));g.raw.add(merchantKey(m.descripcion))
   const src=String(m.fuente||'Sin fuente');g.sources.set(src,(g.sources.get(src)||0)+1);groups.set(key,g)
 }
 return [...groups.values()].sort((a,b)=>order==='total'?b.total-a.total||b.count-a.count:b.count-a.count||b.total-a.total||a.name.localeCompare(b.name,'es-CL'))
}
// La composición usa todo el gasto de la categoría en el período y medio elegidos,
// no solamente los comercios visibles en el ranking ni el comercio seleccionado.
export function merchantComposition(movs,category,period,esGasto,aliases=new Map()){
 const rows=categorySnapshot(movs,category,period,esGasto).rows
 const total=sum(rows)
 return {total,groups:merchantRanking(rows,aliases,'total').filter(g=>g.total>0).map(g=>({...g,share:total>0?g.total/total*100:0}))}
}
const compositionColors=['#8aa9ff','#e7b778','#78d3c5','#b9a0ec','#ed9a91','#75bce8','#b5cd83','#e9a9cc','#a2aebb','#d0c18a','#a48be7','#8fc4ad']
const percentage=v=>v>0&&v<.05?'menos de 0,1%':v.toLocaleString('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1})+'%'
let dialog=null,historyChart=null,returnFocus=null,openSequence=0
export function closeCategoryExplorer(){
 openSequence++
 if(dialog?.open)dialog.close()
}
export function mountCategoryExplorer({chart, categories, getMovs, getPeriod, getOwner, loadAliases, writeAliases, esGasto, fmt, fmtK, nombreMes, esc, typeMix, mixMarkup}) {
 const canvas=chart.canvas,wrap=canvas.parentElement
 let controls=wrap.previousElementSibling
 if(!controls?.classList.contains('category-explorer-controls')){
   controls=document.createElement('div');controls.className='category-explorer-controls';wrap.before(controls)
 }
 controls.replaceChildren()
 const hint=document.createElement('p');hint.textContent='Selecciona una barra para ver su histórico y movimientos.';hint.className='hint'
 const picker=document.createElement('select');picker.setAttribute('aria-label','Categoría de egresos')
 const empty=document.createElement('option');empty.value='';empty.textContent='Elegir categoría…';picker.append(empty)
 categories.forEach((name,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=name;picker.append(option)})
 const button=document.createElement('button');button.type='button';button.className='btn-small category-open';button.textContent='Explorar detalle';button.disabled=true
 picker.addEventListener('change',()=>{button.disabled=picker.value===''})
 const open=async name=>{
   if(typeof name!=='string')return
   const owner=getOwner?.(),request=++openSequence
   if(!owner)return
   const movs=getMovs(),selected=getPeriod()||''
   let activePeriod=selected,page=0,range='12',historyRange=[],source='',merchant='',rankOrder='total',rankScope='period',rankLimit=10
   let aliases=new Map(),aliasError=''
   button.disabled=true
   try{aliases=await loadAliases(owner)}catch(err){aliasError='No se pudieron cargar los nombres homologados. Se muestran los nombres bancarios.';console.error('Homologaciones:',err)}finally{button.disabled=picker.value===''}
   if(request!==openSequence||getOwner?.()!==owner)return
   const pageSize=20
   returnFocus=document.activeElement
   if(!dialog){
     dialog=document.createElement('dialog');dialog.className='category-dialog'
     dialog.addEventListener('close',()=>{openSequence++;historyChart?.destroy();historyChart=null;dialog.replaceChildren();returnFocus?.focus?.()})
     document.body.append(dialog)
   }
   if(historyChart){historyChart.destroy();historyChart=null}
   dialog.setAttribute('aria-labelledby','category-detail-title')
   dialog.innerHTML='<div class="category-dialog-body"><div class="category-detail-header"><div><p class="eyebrow">EXPLORADOR / EGRESOS</p><h2 id="category-detail-title">'+esc(name)+'</h2><p class="hint">Histórico registrado y detalle de operaciones.</p></div><button type="button" class="btn-small" data-close autofocus aria-label="Cerrar detalle">Cerrar ×</button></div><div class="category-detail-metrics" data-metrics></div><div data-type-mix></div><div class="category-history-header"><div><h3>Evolución mensual</h3><p class="hint">Haz clic en un mes para filtrar los movimientos.</p></div><select data-range aria-label="Rango histórico"><option value="12">12 meses</option><option value="24">24 meses</option><option value="all">Todo el histórico</option></select></div><div class="category-history-chart"><canvas data-history aria-label="Histórico mensual de la categoría" role="img"></canvas></div><p class="hint">Los meses sin registros se muestran sin barra; un monto cero no garantiza cobertura completa.</p><section class="merchant-composition" aria-labelledby="merchant-composition-title"><div class="composition-heading"><div><p class="eyebrow">COMPOSICIÓN / COMERCIOS</p><h3 id="merchant-composition-title">¿Qué comercios explican este gasto?</h3><p class="hint">Participación sobre el gasto registrado de la categoría.</p></div><label class="composition-period">Mes de análisis<select data-composition-period aria-label="Mes de composición"></select></label></div><div class="composition-summary"><span data-composition-scope></span><strong data-composition-total></strong></div><div class="composition-stack" data-composition-stack role="group" aria-label="Distribución porcentual por comercio"></div><p class="hint composition-instruction">Selecciona un segmento o su nombre para explorar ese comercio.</p><div class="composition-legend" data-composition-legend aria-label="Comercios y participación"></div></section><section class="merchant-analysis"><div class="category-history-header"><div><h3>¿Dónde compras con más frecuencia?</h3><p class="hint">Agrupación por comercio y medio de pago. Las variantes se pueden homologar manualmente.</p></div><select data-rank-order aria-label="Orden de comercios"><option value="total">Mayor gasto</option><option value="count">Más compras</option></select></div><div class="merchant-filters"><label>Período del ranking<select data-rank-scope><option value="period">Período seleccionado</option><option value="history">Todo el histórico</option></select></label><label>Medio de pago<select data-source aria-label="Medio de pago"></select></label></div><p class="hint" data-rank-period></p><p class="hint" data-sync-status role="status"></p><div data-ranking></div><button type="button" class="btn-small" data-more>Ver más comercios</button><div class="merchant-editor" data-editor hidden><p class="hint">Nombre homologado para las variantes de descripción seleccionadas. Se guarda en Supabase y se sincroniza entre dispositivos. No modifica cartolas.</p><label>Nombre del comercio<input data-alias maxlength="100" type="text" placeholder="Ej. La Tinaja"></label><div data-variants></div><div class="merchant-actions"><button type="button" class="btn-small" data-save-alias>Guardar nombre</button><button type="button" class="btn-small" data-reset-alias>Restaurar originales</button><button type="button" class="btn-small" data-cancel-alias>Cancelar</button></div><p data-alias-status class="hint" role="status"></p></div></section><div class="category-detail-header category-list-header"><div><h3>Movimientos</h3><p class="hint" data-list-count></p></div><select data-period aria-label="Mes de movimientos"></select></div><div class="merchant-selection" data-merchant-selection hidden><span data-merchant-label></span><button type="button" class="btn-small" data-clear-merchant>Ver todos ×</button></div><div data-list class="category-detail-list"></div><div class="category-pagination"><button type="button" class="btn-small" data-prev>Anterior</button><span data-page></span><button type="button" class="btn-small" data-next>Siguiente</button></div></div>'
   const $=s=>dialog.querySelector(s)
   $('[data-sync-status]').textContent=aliasError
   const sourceMovs=()=>movs.filter(m=>!source||String(m.fuente||'Sin fuente')===source)
   const categoryRows=()=>sourceMovs().filter(m=>esGasto(m)&&categoryOf(m)===name)
   const snapshot=()=>categorySnapshot(sourceMovs(),name,activePeriod,esGasto)
   const filteredSnapshot=()=>categorySnapshot(sourceMovs(),name,activePeriod,m=>esGasto(m)&&(!merchant||merchantGroup(m,aliases)===merchant))
   const sourceSelect=$('[data-source]');for(const s of ['',...new Set(movs.filter(m=>esGasto(m)&&categoryOf(m)===name).map(m=>String(m.fuente||'Sin fuente')))]){const o=document.createElement('option');o.value=s;o.textContent=s||'Todos los medios';sourceSelect.append(o)}
   const periodSelect=$('[data-period]')
   const allOption=document.createElement('option');allOption.value='';allOption.textContent='Todos los meses';periodSelect.append(allOption)
   for(const {key} of [...snapshot().months].reverse()){const opt=document.createElement('option');opt.value=key;opt.textContent=nombreMes(key);periodSelect.append(opt)}
   periodSelect.value=activePeriod
   const compositionPeriod=$('[data-composition-period]')
   compositionPeriod.replaceChildren(...Array.from(periodSelect.options,o=>o.cloneNode(true)))
   compositionPeriod.value=activePeriod
   const selectMerchant=key=>{merchant=merchant===key?'':key;page=0;drawHistory();renderRanking();renderList()}
   const renderComposition=()=>{
     const c=merchantComposition(sourceMovs(),name,activePeriod,esGasto,aliases)
     $('[data-composition-scope]').textContent=(activePeriod?nombreMes(activePeriod):'Todo el histórico')+' · '+(source||'Todos los medios')+' · '+c.groups.length+' '+(c.groups.length===1?'comercio':'comercios')
     $('[data-composition-total]').textContent=fmt(c.total)
     const stack=$('[data-composition-stack]'),legend=$('[data-composition-legend]')
     stack.replaceChildren();legend.replaceChildren()
     if(!c.groups.length){const p=document.createElement('p');p.className='empty';p.textContent='Sin egresos registrados para este filtro.';legend.append(p);stack.hidden=true;return}
     stack.hidden=false
     c.groups.forEach((g,i)=>{
       const color=compositionColors[i%compositionColors.length],label=g.name+' · '+percentage(g.share)+' · '+fmt(g.total)
       const segment=document.createElement('button');segment.type='button';segment.className='composition-segment';segment.style.flexBasis=g.share+'%';segment.style.backgroundColor=color;segment.title=label;segment.setAttribute('aria-label',label);segment.setAttribute('aria-pressed',String(merchant===g.key));segment.tabIndex=-1
       if(g.share>=11)segment.textContent=percentage(g.share)
       segment.addEventListener('click',()=>selectMerchant(g.key));stack.append(segment)
       const entry=document.createElement('button');entry.type='button';entry.className='composition-entry';entry.setAttribute('aria-pressed',String(merchant===g.key));entry.title=label
       const dot=document.createElement('i');dot.style.backgroundColor=color;dot.setAttribute('aria-hidden','true')
       const labelNode=document.createElement('span');labelNode.textContent=g.name
       const pctNode=document.createElement('strong');pctNode.textContent=percentage(g.share)
       const amount=document.createElement('small');amount.textContent=fmt(g.total)
       entry.append(dot,labelNode,pctNode,amount);entry.addEventListener('click',()=>selectMerchant(g.key));legend.append(entry)
     })
   }
   const renderList=()=>{
     const all=snapshot(),s=merchant?filteredSnapshot():all,pages=Math.max(1,Math.ceil(s.count/pageSize));page=Math.max(0,Math.min(page,pages-1))
     $('[data-metrics]').innerHTML=[['Total registrado',fmt(s.total)],['Operaciones',String(s.count)],['Promedio por operación',fmt(s.average)],[merchant?'% de categoría':'% de egresos del período',(merchant?(all.total?s.total/all.total*100:0):s.share).toFixed(1)+'%']].map(([label,value])=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>').join('')
     if(typeMix&&mixMarkup)$('[data-type-mix]').innerHTML=mixMarkup(typeMix(s.rows),fmt)
     $('[data-list-count]').textContent=(activePeriod?nombreMes(activePeriod):'Todo el histórico')+' · '+s.count+' egresos'
     $('[data-list]').innerHTML=s.rows.slice(page*pageSize,(page+1)*pageSize).map(m=>'<div class="category-detail-row"><time>'+esc(String(m.fecha).split('-').reverse().join('/'))+'</time><div><strong>'+esc(merchantName(m,aliases))+'</strong><small>'+esc(m.descripcion||'Sin descripción')+' · '+esc(m.fuente||'Sin fuente')+' · '+esc(m.tipo||'Sin clasificar')+'</small></div><b>'+fmt(m.cargo)+'</b></div>').join('')||'<p class="empty">No hay egresos registrados en este período.</p>'
     $('[data-page]').textContent=(page+1)+' / '+pages
     $('[data-prev]').disabled=page===0;$('[data-next]').disabled=page>=pages-1
     if(historyChart){historyChart.data.datasets[0].backgroundColor=historyRange.map(x=>x.key===activePeriod?'#c4d3ff':'#6c96ff');historyChart.update('none')}
   }
   const selectPeriod=key=>{activePeriod=key;periodSelect.value=key;compositionPeriod.value=key;rankScope='period';$('[data-rank-scope]').value='period';rankLimit=10;page=0;if(key&&!historyRange.some(m=>m.key===key))drawHistory();renderRanking();renderList()}
   const drawHistory=()=>{
     historyChart?.destroy();historyChart=null
     const months=(merchant?filteredSnapshot():snapshot()).months
     const anchorMonth=activePeriod&&(!selected||activePeriod>selected)?activePeriod:selected
     const end=anchorMonth?months.findIndex(m=>m.key===anchorMonth)+1:months.length
     const anchor=end>0?end:months.length
     historyRange=range==='all'?months:months.slice(Math.max(0,anchor-Number(range)),anchor)
     historyChart=new Chart($('[data-history]'),{type:'bar',data:{labels:historyRange.map(m=>nombreMes(m.key)),datasets:[{label:'Egresos',data:historyRange.map(m=>m.amount),backgroundColor:historyRange.map(x=>x.key===activePeriod?'#c4d3ff':'#6c96ff'),borderRadius:5,maxBarThickness:38}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fmt(c.raw)}}},scales:{x:{grid:{display:false},ticks:{color:'#a2afc3',maxRotation:45,autoSkip:true,maxTicksLimit:12}},y:{beginAtZero:true,ticks:{color:'#a2afc3',callback:fmtK},grid:{color:'#26334b'}}},onHover:(e,els)=>{e.native?.target&&(e.native.target.style.cursor=els.length?'pointer':'default')},onClick:(e,els)=>{if(els.length)selectPeriod(historyRange[els[0].index].key)}}})
   }

   let editing=null
   const renderRanking=()=>{
     renderComposition()
     const rows=categoryRows().filter(m=>rankScope==='history'||!activePeriod||monthOf(m)===activePeriod)
     $('[data-rank-period]').textContent='Ranking: '+(rankScope==='history'||!activePeriod?'Todo el histórico':nombreMes(activePeriod))
     const ranked=merchantRanking(rows,aliases,rankOrder)
     const max=Math.max(1,...ranked.map(g=>rankOrder==='count'?g.count:g.total)),total=sum(rows)
     const node=$('[data-ranking]');node.replaceChildren()
     ranked.slice(0,rankLimit).forEach(g=>{
       const item=document.createElement('div');item.className='merchant-rank-item'+(merchant===g.key?' selected':'')
       const select=document.createElement('button');select.type='button';select.className='merchant-rank-main';select.setAttribute('aria-pressed',String(merchant===g.key))
       const share=total?g.total/total*100:0
       select.innerHTML='<div class="merchant-rank-top"><strong>'+esc(g.name)+'</strong><b>'+fmt(g.total)+'</b></div><div class="merchant-rank-meta"><span>'+g.count+(g.count===1?' compra':' compras')+' · '+g.days.size+(g.days.size===1?' día':' días')+' · '+g.months.size+(g.months.size===1?' mes':' meses')+'</span><span>'+share.toFixed(1)+'%</span></div><div class="merchant-rank-track"><i style="width:'+((rankOrder==='count'?g.count:g.total)/max*100)+'%"></i></div><small>Promedio '+fmt(g.total/g.count)+' · '+[...g.sources].map(([s,n])=>esc(s)+' '+n).join(' / ')+'</small>'
       select.addEventListener('click',()=>selectMerchant(g.key))
       const edit=document.createElement('button');edit.type='button';edit.className='btn-small merchant-edit';edit.textContent='Editar nombre';edit.disabled=!!aliasError;edit.addEventListener('click',()=>openEditor(g))
       item.append(select,edit);node.append(item)
     })
     if(!ranked.length){const p=document.createElement('p');p.className='empty';p.textContent='Sin comercios registrados en este filtro.';node.append(p)}
     $('[data-more]').hidden=ranked.length<=rankLimit
     $('[data-merchant-selection]').hidden=!merchant
     $('[data-merchant-label]').textContent=merchant?'Comercio: '+(ranked.find(x=>x.key===merchant)?.name||prettyMerchant(merchant)):''
   }
   const openEditor=g=>{
     editing=g;const editor=$('[data-editor]');editor.hidden=false;$('[data-alias]').value=g.name;$('[data-alias-status]').textContent=''
     const variants=$('[data-variants]');variants.replaceChildren()
     for(const key of new Set(movs.filter(m=>esGasto(m)&&merchantGroup(m,aliases)===g.key).map(m=>merchantKey(m.descripcion)))){const lab=document.createElement('label');lab.className='merchant-variant';const check=document.createElement('input');check.type='checkbox';check.checked=true;check.value=key;const span=document.createElement('span');span.textContent=key;lab.append(check,span);variants.append(lab)}
     editor.scrollIntoView({block:'nearest'});$('[data-alias]').focus()
   }
   let saving=false
   const changeAlias=async reset=>{
     if(!editing||saving||aliasError)return
     const name=$('[data-alias]').value.trim().replace(/\s+/g,' '),keys=[...$('[data-variants]').querySelectorAll('input:checked')].map(x=>x.value)
     if(!keys.length||(!reset&&!name)){$('[data-alias-status]').textContent='Selecciona una variante y un nombre.';return}
     saving=true;const saveButton=$('[data-save-alias]'),resetButton=$('[data-reset-alias]');saveButton.disabled=true;resetButton.disabled=true
     $('[data-alias-status]').textContent='Guardando…'
     try{await writeAliases(owner,keys,reset?null:name)}catch(err){if(request===openSequence)$('[data-alias-status]').textContent='No fue posible guardar en Supabase. Intenta nuevamente.';console.error('Homologación:',err);return}finally{saving=false;saveButton.disabled=false;resetButton.disabled=false}
     if(request!==openSequence||getOwner?.()!==owner)return
     for(const key of keys){if(reset)aliases.delete(key);else aliases.set(key,name)}
     merchant='';page=0;editing=null;$('[data-editor]').hidden=true;drawHistory();renderRanking();renderList()
   }
   $('[data-save-alias]').addEventListener('click',()=>changeAlias(false))
   $('[data-reset-alias]').addEventListener('click',()=>changeAlias(true))
   $('[data-cancel-alias]').addEventListener('click',()=>{$('[data-editor]').hidden=true;editing=null})
   $('[data-more]').addEventListener('click',()=>{rankLimit+=10;renderRanking()})
   $('[data-rank-order]').addEventListener('change',e=>{rankOrder=e.target.value;rankLimit=10;renderRanking()})
   $('[data-rank-scope]').addEventListener('change',e=>{rankScope=e.target.value;rankLimit=10;renderRanking()})
   sourceSelect.addEventListener('change',()=>{source=sourceSelect.value;merchant='';page=0;rankLimit=10;drawHistory();renderRanking();renderList()})
   $('[data-clear-merchant]').addEventListener('click',()=>{merchant='';page=0;drawHistory();renderRanking();renderList()})

   $('[data-close]').addEventListener('click',()=>dialog.close())
   periodSelect.addEventListener('change',()=>selectPeriod(periodSelect.value))
   compositionPeriod.addEventListener('change',()=>selectPeriod(compositionPeriod.value))
   $('[data-range]').addEventListener('change',e=>{range=e.target.value;drawHistory();renderList()})
   $('[data-prev]').addEventListener('click',()=>{page--;renderList()})
   $('[data-next]').addEventListener('click',()=>{page++;renderList()})
   if(!dialog.open)dialog.showModal()
   drawHistory();renderRanking();renderList()
 }
 button.addEventListener('click',()=>open(categories[Number(picker.value)]))
 controls.append(hint,picker,button)
 chart.options.onClick=(event,elements)=>{if(elements.length)open(categories[elements[0].index])}
 chart.options.onHover=(event,elements)=>{canvas.style.cursor=elements.length?'pointer':'default'}
 chart.update('none')
 return {open}
}
