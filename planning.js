// Analítica de solo lectura. Las estimaciones no se contabilizan como movimientos.
const palette=['#8fa8ff','#76d4c4','#edb879','#c5a3f5','#e99db6','#74b9e7','#a8c987'];
const amount=m=>Math.max(0,Number(m.cargo)||0),month=m=>String(m.fecha||'').slice(0,7);
const validMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k);
export function addMonth(k,n){if(!validMonth(k))return '';let [y,m]=k.split('-').map(Number);const a=y*12+m-1+n;return Math.floor(a/12)+'-'+String(a%12+1).padStart(2,'0')}
const monthDiff=(a,b)=>{const [y,m]=a.split('-').map(Number),[z,n]=b.split('-').map(Number);return (y-z)*12+m-n};
const sum=rows=>rows.reduce((s,m)=>s+amount(m),0);
const median=nums=>{const a=[...nums].sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:0};
const pct=(n,total)=>total>0?n/total*100:0;
const percent=(n,total)=>pct(n,total).toLocaleString('es-CL',{maximumFractionDigits:1})+'%';
export function vacationSnapshot(movs,h,period=''){
 const rows=movs.filter(m=>h.esGasto(m)&&(h.metadataFor(m.categoria).category==='Vacaciones'||String(m.categoria||'').startsWith('Vacaciones: '))&&validMonth(month(m)));
 const byMonth=new Map();
 for(const m of rows){const k=month(m);const g=byMonth.get(k)||[];g.push(m);byMonth.set(k,g)}
 const months=[...byMonth.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([key,r])=>({key,total:sum(r),count:r.length}));
 const scope=rows.filter(m=>!period||month(m)===period),byLeaf=new Map();
 for(const m of scope){const key=String(m.categoria),md=h.metadataFor(key),g=byLeaf.get(key)||{key,name:md.subcategory||'Sin desglose',total:0,count:0};g.total+=amount(m);g.count++;byLeaf.set(key,g)}
 const groups=[...byLeaf.values()].sort((a,b)=>b.total-a.total),total=sum(scope);
 return {rows:scope,months,groups,total,count:scope.length,days:new Set(scope.map(m=>m.fecha)).size}
}
const obligationLeaves=new Set(['Crédito Hipotecario','Gastos Comunes','Servicios Básicos','Arriendo','Seguro','Comisiones bancarias','Suscripciones']);
export function recurringSnapshot(movs,h){
 const now=h.nowMonth;if(!validMonth(now))return [];
 const lastClosed=addMonth(now,-1),recent=[-3,-2,-1].map(n=>addMonth(now,n)),groups=new Map();
 for(const m of movs){
  const k=month(m);if(!validMonth(k)||k>now||!h.esGasto(m)||!amount(m)||!obligationLeaves.has(m.categoria))continue;
  // Un alias no es requisito de recurrencia; las variantes no homologadas se mantienen independientes.
  const name=h.merchantName(m),key=String(m.categoria)+'\u0000'+String(name).trim().toLocaleUpperCase('es-CL');
  const g=groups.get(key)||{name,leaf:m.categoria,rows:[]};g.rows.push(m);groups.set(key,g)
 }
 const out=[];
 for(const g of groups.values()){
  const byMonth=new Map();
  for(const m of g.rows){const k=month(m);if(!byMonth.has(k))byMonth.set(k,[]);byMonth.get(k).push(m)}
  const recentMonths=recent.filter(k=>byMonth.has(k)),keys=[...byMonth.keys()].sort(),last=keys.at(-1),lastRows=byMonth.get(last);
  // Exigir 2 de 3 meses cerrados y actividad en último mes cerrado o actual.
  if(recentMonths.length>=2&&(last===lastClosed||last===now)){
   const base=recentMonths.map(k=>sum(byMonth.get(k))),monthly=Math.round(median(base));
   const days=recentMonths.flatMap(k=>byMonth.get(k).map(m=>Number(String(m.fecha).slice(8,10)))).filter(n=>n>=1&&n<=31);
   out.push({...g,rows:undefined,kind:'monthly',estimate:monthly,day:Math.round(median(days))||null,last,seen:recentMonths.length,months:recentMonths})
  }else if(g.leaf==='Suscripciones'&&keys.length>=2){
   const previous=keys.at(-2),gap=monthDiff(last,previous),next=addMonth(last,12);
   // Dos renovaciones anuales observadas; no asumir que la suscripción sigue activa.
   if(gap>=11&&gap<=13&&monthDiff(next,now)>=0&&monthDiff(next,now)<=12&&lastRows.length===1){
    out.push({...g,rows:undefined,kind:'annual',estimate:amount(lastRows[0]),day:Number(String(lastRows[0].fecha).slice(8,10))||null,last,next,seen:2})
   }
  }
 }
 return out.sort((a,b)=>b.estimate-a.estimate||a.name.localeCompare(b.name,'es-CL'))
}
// Datos opcionales de cuotas: solo si los campos existen y son coherentes. Sin inferir a partir del importe.
export function installmentSnapshot(movs,h,months){
 const rows=movs.filter(m=>h.esGasto(m)&&m.fuente==='TC'),valid=[],unknown=[];
 for(const m of rows){
  const n=Number(m.cuotas_total),value=Number(m.monto_cuota),first=String(m.primera_cuota||'').slice(0,7);
  if(Number.isInteger(n)&&n===1)continue;
  if(!Number.isInteger(n)||n<2||n>120||!(value>0)||!validMonth(first)){unknown.push(m);continue}
  valid.push({name:h.merchantName(m),leaf:m.categoria,first,n,value,total:amount(m),last:addMonth(first,n-1)})
 }
 const schedule=months.map(key=>({key,rows:valid.filter(x=>key>=x.first&&key<=x.last).map(x=>({...x,index:monthDiff(key,x.first)+1})),total:0})).map(g=>({...g,total:g.rows.reduce((s,x)=>s+x.value,0)}));
 return {valid,unknown:unknown.length,schedule}
}
let vacationPeriod=null,calendarRange=3,subscriptionFilter='all';
export function resetPlanning(){vacationPeriod=null;calendarRange=3;subscriptionFilter='all'}
const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
const travelIcon=icon('M3 9h18v12H3ZM8 9V5h8v4M8 14h8');
const calendarIcon=icon('M3 6h18v15H3ZM7 3v6M17 3v6M3 11h18M7 15h2m4 0h2');
const cardsIcon=icon('M3 5h18v14H3ZM3 10h18M7 15h4');
const subscriptionIcon=icon('M19 10a7 7 0 0 0-12-4L3 10m0-6v6h6m-4 4a7 7 0 0 0 12 4l4-4m0 6v-6h-6');
export function renderPlanning(root,movs,h){
 const {fmt,fmtK,esc,nombreMes,nowMonth}=h;
 if(vacationPeriod===null)vacationPeriod='';
 const v=vacationSnapshot(movs,h,vacationPeriod);
 if(vacationPeriod&&!v.months.some(m=>m.key===vacationPeriod))vacationPeriod='';
 const vacation=vacationSnapshot(movs,h,vacationPeriod);
 const recurring=recurringSnapshot(movs,h),months=Array.from({length:calendarRange},(_,i)=>addMonth(nowMonth,i+1));
 const installments=installmentSnapshot(movs,h,months),monthly=recurring.filter(x=>x.kind==='monthly'),annual=recurring.filter(x=>x.kind==='annual');
 const upcoming=months.map(key=>{const yearly=annual.filter(x=>x.next===key);return {key,monthly:monthly.reduce((s,x)=>s+x.estimate,0),annual:yearly.reduce((s,x)=>s+x.estimate,0),yearly}});
 const max=Math.max(1,...upcoming.map(x=>x.monthly+x.annual));
 const subscriptions=recurring.filter(x=>x.leaf==='Suscripciones');
 const subs=subscriptionFilter==='all'?subscriptions:subscriptions.filter(x=>x.kind===subscriptionFilter);
 const subMonthly=subscriptions.filter(x=>x.kind==='monthly').reduce((s,x)=>s+x.estimate,0);
 const subAnnual=subscriptions.filter(x=>x.kind==='annual').reduce((s,x)=>s+x.estimate,0);
 const monthRows=upcoming.map(x=>'<div class="plan-month"><div class="plan-month-name"><b>'+esc(nombreMes(x.key))+'</b><strong>'+fmt(x.monthly+x.annual)+'</strong></div><div class="plan-hbar"><i style="width:'+pct(x.monthly,max)+'%;background:#8fa8ff"></i><i style="width:'+pct(x.annual,max)+'%;background:#edb879"></i></div><small>'+fmt(x.monthly)+' habituales'+(x.annual?' · '+fmt(x.annual)+' posibles renovaciones':'')+'</small></div>').join('');
 const recurrentRows=monthly.map(x=>'<div class="plan-row"><span class="plan-dot" style="background:#8fa8ff"></span><span><b>'+esc(x.name)+'</b><small>'+esc(x.leaf)+' · '+x.seen+' de 3 meses cerrados'+(x.day?' · cerca del día '+x.day:'')+'</small></span><strong>'+fmt(x.estimate)+'</strong></div>').join('');
 const subscriptionRows=subs.map(x=>'<div class="plan-row"><span class="plan-dot" style="background:'+(x.kind==='annual'?'#edb879':'#76d4c4')+'"></span><span><b>'+esc(x.name)+'</b><small>'+(x.kind==='annual'?'Anual observada · posible renovación '+esc(nombreMes(x.next)):'Mensual observada · '+x.seen+' de 3 meses cerrados')+'</small><small>Último cobro: '+esc(nombreMes(x.last))+'</small></span><strong>'+fmt(x.estimate)+'</strong></div>').join('');
 let angle=0;const segments=vacation.groups.map((g,i)=>{const start=angle;angle+=pct(g.total,vacation.total);return palette[i%palette.length]+' '+start+'% '+angle+'%'});
 const vRows=vacation.groups.map((g,i)=>'<button type="button" class="plan-row plan-vrow" data-vleaf="'+i+'"><span class="plan-dot" style="background:'+palette[i%palette.length]+'"></span><span><b>'+esc(g.name)+'</b><small>'+g.count+' operaciones · '+percent(g.total,vacation.total)+'</small></span><strong>'+fmt(g.total)+' <span aria-hidden="true">›</span></strong></button>').join('');
 const vmax=Math.max(1,...vacation.months.map(m=>m.total));
 const vMonths=vacation.months.map((m,i)=>'<button type="button" class="plan-vmonth '+(vacationPeriod===m.key?'is-active':'')+'" data-vmonth="'+m.key+'" aria-pressed="'+(vacationPeriod===m.key)+'"><span><b>'+esc(nombreMes(m.key))+'</b><strong>'+fmt(m.total)+'</strong></span><i style="width:'+pct(m.total,vmax)+'%"></i></button>').join('');
 const schedule=installments.schedule.map(x=>'<div class="plan-month"><div class="plan-month-name"><b>'+esc(nombreMes(x.key))+'</b><strong>'+fmt(x.total)+'</strong></div>'+x.rows.map(r=>'<div class="plan-row"><span class="plan-dot" style="background:#c5a3f5"></span><span><b>'+esc(r.name)+'</b><small>Cuota estimada '+r.index+' de '+r.n+'</small></span><strong>'+fmt(r.value)+'</strong></div>').join('')+'</div>').join('');
 root.innerHTML='<div class="plan-hero"><div class="plan-hero-text"><p class="eyebrow">PRÓXIMOS '+calendarRange+' MESES</p><h2>Anticipa tu próximo mes.</h2><p>Compromisos habituales detectados y renovaciones posibles; no son cargos confirmados.</p></div><div class="plan-hero-number"><small>Próximo mes · estimación histórica</small><strong>'+fmt(upcoming[0]?.monthly+upcoming[0]?.annual||0)+'</strong><span>'+monthly.length+' series mensuales observadas</span></div><div class="plan-shortcuts"><button data-plan-jump="plan-recurring">Calendario</button><button data-plan-jump="plan-subs">Suscripciones</button><button data-plan-jump="plan-installments">Cuotas</button><button data-plan-jump="plan-vacations">Vacaciones</button></div></div><div class="plan-grid"><section class="plan-card" id="plan-recurring"><div class="plan-heading"><span class="plan-icon blue">'+calendarIcon+'</span><div><h3>Calendario de compromisos</h3><p class="hint">Estimación de los meses siguientes al actual.</p></div></div><div class="plan-chips" role="group" aria-label="Horizonte">'+[3,6,12].map(n=>'<button type="button" data-prange="'+n+'" aria-pressed="'+(n===calendarRange)+'">'+n+' meses</button>').join('')+'</div><div class="plan-legend"><span><i style="background:#8fa8ff"></i>Habituales estimados</span><span><i style="background:#edb879"></i>Renovaciones posibles</span></div><div class="plan-months">'+(monthly.length||annual.length?monthRows:'<p class="hint">No hay series suficientes para estimar compromisos.</p>')+'</div><details class="plan-detail"><summary>Ver series habituales ('+monthly.length+')</summary>'+ (recurrentRows||'<p class="hint">Sin series mensuales detectadas.</p>')+'</details><p class="plan-note">Mediana del gasto mensual observado en 2 de los últimos 3 meses cerrados como mínimo, con cobro reciente. Las renovaciones anuales requieren dos cobros separados por 11–13 meses. No incluye cuotas; no acredita vigencia ni fecha de pago.</p></section><section class="plan-card" id="plan-subs"><div class="plan-heading"><span class="plan-icon mint">'+subscriptionIcon+'</span><div><h3>Suscripciones</h3><p class="hint">Series recurrentes detectadas por servicio.</p></div></div><div class="plan-duo"><div><small>Mensuales observadas</small><strong>'+fmt(subMonthly)+'</strong></div><div><small>Anuales / 12 (equivalente)</small><strong>'+fmt(Math.round(subAnnual/12))+'</strong></div></div><div class="plan-chips" role="group" aria-label="Frecuencia">'+[['all','Todas'],['monthly','Mensuales'],['annual','Anuales']].map(([k,n])=>'<button type="button" data-sfilter="'+k+'" aria-pressed="'+(subscriptionFilter===k)+'">'+n+'</button>').join('')+'</div><div class="plan-list">'+(subscriptionRows||'<p class="hint">No se detectaron series para este filtro.</p>')+'</div><p class="plan-note">No es un listado de suscripciones activas. Una cancelación no se deduce de un cargo antiguo; los servicios sin historial suficiente no aparecen. Los importes ya están incluidos en el calendario, no se suman nuevamente.</p>'+ (h.aliasError?'<p class="plan-note">No se cargaron las homologaciones; las variantes podrían aparecer separadas.</p>':'')+'</section><section class="plan-card plan-wide" id="plan-vacations"><div class="plan-heading"><span class="plan-icon violet">'+travelIcon+'</span><div><h3>Atlas de vacaciones</h3><p class="hint">Cómo se distribuye tu gasto en viajes registrados.</p></div></div><label class="plan-select">Período de vacaciones<select data-vperiod><option value="" '+(!vacationPeriod?'selected':'')+'>Todo el histórico</option>'+vacation.months.map(m=>'<option value="'+m.key+'" '+(vacationPeriod===m.key?'selected':'')+'>'+esc(nombreMes(m.key))+'</option>').join('')+'</select></label><div class="plan-vlayout"><div class="plan-donut-wrap"><div class="plan-donut" style="background:'+(vacation.total?'conic-gradient('+segments.join(',')+')':'#2a3850')+'" role="img" aria-label="Composición de vacaciones"><div><small>Total registrado</small><strong>'+fmt(vacation.total)+'</strong><span>'+vacation.count+' operaciones</span></div></div><p class="hint">'+vacation.days+' días con gastos registrados · no duración del viaje</p></div><div class="plan-vlist">'+(vRows||'<p class="hint">No hay gastos de vacaciones registrados.</p>')+'</div></div><div class="plan-timeline"><h4>Evolución por mes con gasto</h4>'+ (vMonths||'<p class="hint">Sin meses registrados.</p>')+'</div><p class="plan-note">Selecciona una subcategoría para abrir sus comercios y movimientos. Sin identificador de viaje, el historial se agrupa por mes; no se inventan destinos ni se mezclan gastos no clasificados como vacaciones.</p></section><section class="plan-card plan-wide" id="plan-installments"><div class="plan-heading"><span class="plan-icon violet">'+cardsIcon+'</span><div><h3>Compras en cuotas</h3><p class="hint">Compromiso futuro separado del gasto de compra.</p></div></div>'+ (installments.valid.length?'<div class="plan-duo"><div><small>Compras con datos de cuotas</small><strong>'+installments.valid.length+'</strong></div><div><small>Cuotas estimadas próximo mes</small><strong>'+fmt(installments.schedule[0]?.total||0)+'</strong></div></div>'+schedule:'<div class="plan-empty"><span class="plan-empty-icon">'+cardsIcon+'</span><h4>Aún no hay cuotas verificadas</h4><p>Cuando estén disponibles el número de cuotas, su monto y el mes de primera facturación, este espacio mostrará los compromisos futuros.</p><small>No se divide el valor de una compra ni se deduce su calendario sin respaldo bancario.</small></div>')+'<p class="plan-note">'+installments.unknown+' compras de tarjeta sin datos suficientes para saber su modalidad. No equivale a número de compras en cuotas. Los importes de este calendario, si existen, son estimaciones separadas y no se suman al gasto comprometido.</p></section></div>';
 const repaint=()=>renderPlanning(root,movs,h);
 root.querySelectorAll('[data-prange]').forEach(b=>b.addEventListener('click',()=>{calendarRange=Number(b.dataset.prange);repaint();root.querySelector('[data-prange="'+calendarRange+'"]')?.focus()}));
 root.querySelectorAll('[data-sfilter]').forEach(b=>b.addEventListener('click',()=>{subscriptionFilter=b.dataset.sfilter;repaint();root.querySelector('[data-sfilter="'+subscriptionFilter+'"]')?.focus()}));
 root.querySelector('[data-vperiod]')?.addEventListener('change',e=>{vacationPeriod=e.target.value;repaint();root.querySelector('[data-vperiod]')?.focus()});
 root.querySelectorAll('[data-vmonth]').forEach(b=>b.addEventListener('click',()=>{vacationPeriod=vacationPeriod===b.dataset.vmonth?'':b.dataset.vmonth;repaint();root.querySelector('[data-vperiod]')?.focus()}));
 root.querySelectorAll('[data-vleaf]').forEach(b=>b.addEventListener('click',()=>{const g=vacation.groups[Number(b.dataset.vleaf)];if(g)h.onInspect(g.key,vacationPeriod)}));
 root.querySelectorAll('[data-plan-jump]').forEach(b=>b.addEventListener('click',()=>root.querySelector('#'+b.dataset.planJump)?.scrollIntoView({behavior:'smooth',block:'start'})));
}
