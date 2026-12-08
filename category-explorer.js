// Exploración de categorías, solo lectura. No depende de Supabase.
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
let dialog=null,historyChart=null,returnFocus=null
export function closeCategoryExplorer(){
 if(dialog?.open)dialog.close()
}
export function mountCategoryExplorer({chart, categories, getMovs, getPeriod, esGasto, fmt, fmtK, nombreMes, esc}) {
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
 const open=name=>{
   if(typeof name!=='string')return
   const movs=getMovs(),selected=getPeriod()||''
   let activePeriod=selected,page=0,range='12',historyRange=[]
   const pageSize=20
   returnFocus=document.activeElement
   if(!dialog){
     dialog=document.createElement('dialog');dialog.className='category-dialog'
     dialog.addEventListener('close',()=>{historyChart?.destroy();historyChart=null;dialog.replaceChildren();returnFocus?.focus?.()})
     document.body.append(dialog)
   }
   if(historyChart){historyChart.destroy();historyChart=null}
   dialog.setAttribute('aria-labelledby','category-detail-title')
   dialog.innerHTML='<div class="category-dialog-body"><div class="category-detail-header"><div><p class="eyebrow">EXPLORADOR / EGRESOS</p><h2 id="category-detail-title">'+esc(name)+'</h2><p class="hint">Histórico registrado y detalle de operaciones.</p></div><button type="button" class="btn-small" data-close autofocus aria-label="Cerrar detalle">Cerrar ×</button></div><div class="category-detail-metrics" data-metrics></div><div class="category-history-header"><div><h3>Evolución mensual</h3><p class="hint">Haz clic en un mes para filtrar los movimientos.</p></div><select data-range aria-label="Rango histórico"><option value="12">12 meses</option><option value="24">24 meses</option><option value="all">Todo el histórico</option></select></div><div class="category-history-chart"><canvas data-history aria-label="Histórico mensual de la categoría" role="img"></canvas></div><p class="hint">Los meses sin registros se muestran sin barra; un monto cero no garantiza cobertura completa.</p><div class="category-detail-header category-list-header"><div><h3>Movimientos</h3><p class="hint" data-list-count></p></div><select data-period aria-label="Mes de movimientos"></select></div><div data-list class="category-detail-list"></div><div class="category-pagination"><button type="button" class="btn-small" data-prev>Anterior</button><span data-page></span><button type="button" class="btn-small" data-next>Siguiente</button></div></div>'
   const $=s=>dialog.querySelector(s)
   const snapshot=()=>categorySnapshot(movs,name,activePeriod,esGasto)
   const periodSelect=$('[data-period]')
   const allOption=document.createElement('option');allOption.value='';allOption.textContent='Todos los meses';periodSelect.append(allOption)
   for(const {key} of [...snapshot().months].reverse()){const opt=document.createElement('option');opt.value=key;opt.textContent=nombreMes(key);periodSelect.append(opt)}
   periodSelect.value=activePeriod
   const renderList=()=>{
     const s=snapshot(),pages=Math.max(1,Math.ceil(s.count/pageSize));page=Math.max(0,Math.min(page,pages-1))
     $('[data-metrics]').innerHTML=[['Total registrado',fmt(s.total)],['Operaciones',String(s.count)],['Promedio por operación',fmt(s.average)],['% de egresos del período',s.share.toFixed(1)+'%']].map(([label,value])=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>').join('')
     $('[data-list-count]').textContent=(activePeriod?nombreMes(activePeriod):'Todo el histórico')+' · '+s.count+' egresos'
     $('[data-list]').innerHTML=s.rows.slice(page*pageSize,(page+1)*pageSize).map(m=>'<div class="category-detail-row"><time>'+esc(String(m.fecha).split('-').reverse().join('/'))+'</time><div><strong>'+esc(m.descripcion||'Sin descripción')+'</strong><small>'+esc(m.fuente||'Sin fuente')+' · '+esc(m.tipo||'Sin clasificar')+'</small></div><b>'+fmt(m.cargo)+'</b></div>').join('')||'<p class="empty">No hay egresos registrados en este período.</p>'
     $('[data-page]').textContent=(page+1)+' / '+pages
     $('[data-prev]').disabled=page===0;$('[data-next]').disabled=page>=pages-1
     if(historyChart){historyChart.data.datasets[0].backgroundColor=historyRange.map(x=>x.key===activePeriod?'#c4d3ff':'#6c96ff');historyChart.update('none')}
   }
   const selectPeriod=key=>{activePeriod=key;periodSelect.value=key;page=0;renderList()}
   const drawHistory=()=>{
     historyChart?.destroy();historyChart=null
     const months=snapshot().months
     const end=selected?months.findIndex(m=>m.key===selected)+1:months.length
     const anchor=end>0?end:months.length
     historyRange=range==='all'?months:months.slice(Math.max(0,anchor-Number(range)),anchor)
     historyChart=new Chart($('[data-history]'),{type:'bar',data:{labels:historyRange.map(m=>nombreMes(m.key)),datasets:[{label:'Egresos',data:historyRange.map(m=>m.amount),backgroundColor:historyRange.map(x=>x.key===activePeriod?'#c4d3ff':'#6c96ff'),borderRadius:5,maxBarThickness:38}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fmt(c.raw)}}},scales:{x:{grid:{display:false},ticks:{color:'#a2afc3',maxRotation:45,autoSkip:true,maxTicksLimit:12}},y:{beginAtZero:true,ticks:{color:'#a2afc3',callback:fmtK},grid:{color:'#26334b'}}},onHover:(e,els)=>{e.native?.target&&(e.native.target.style.cursor=els.length?'pointer':'default')},onClick:(e,els)=>{if(els.length)selectPeriod(historyRange[els[0].index].key)}}})
   }
   $('[data-close]').addEventListener('click',()=>dialog.close())
   periodSelect.addEventListener('change',()=>selectPeriod(periodSelect.value))
   $('[data-range]').addEventListener('change',e=>{range=e.target.value;drawHistory();renderList()})
   $('[data-prev]').addEventListener('click',()=>{page--;renderList()})
   $('[data-next]').addEventListener('click',()=>{page++;renderList()})
   if(!dialog.open)dialog.showModal()
   drawHistory();renderList()
 }
 button.addEventListener('click',()=>open(categories[Number(picker.value)]))
 controls.append(hint,picker,button)
 chart.options.onClick=(event,elements)=>{if(elements.length)open(categories[elements[0].index])}
 chart.options.onHover=(event,elements)=>{canvas.style.cursor=elements.length?'pointer':'default'}
 chart.update('none')
}
