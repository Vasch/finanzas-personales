export function calcularRadar(movs,selected,today) {
 const med=a=>{const s=[...a].sort((a,b)=>a-b),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:0};
 const days=m=>new Date(+m.slice(0,4),+m.slice(5,7),0).getDate();
 const prev=(m,i)=>{const d=new Date(+m.slice(0,4),+m.slice(5,7)-1-i,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")};
 const all=movs.filter(m=>/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)&&m.fecha<=today);
 const months=[...new Set(all.map(m=>m.fecha.slice(0,7)))].sort();
 const month=selected||months.at(-1)||today.slice(0,7),rows=all.filter(m=>m.fecha.startsWith(month)),n=days(month);
 const last=rows.reduce((s,m)=>m.fecha>s?m.fecha:s,""),cut=last?+last.slice(8):0,isCurrent=month===today.slice(0,7);
 const expense=m=>Number(m.cargo)>0&&!["Ingreso","Movimiento interno","Excluir"].includes(m.tipo);
 const sum=(a,f)=>a.reduce((s,m)=>s+f(m),0),charge=m=>Number(m.cargo)||0;
 const income=m=>m.tipo==="Ingreso"?Number(m.abono||0)+Number(m.cargo||0):0;
 const unknown=m=>!m.tipo||m.tipo==="Sin clasificar"||!m.categoria||["Sin clasificar","Ingreso sin clasificar"].includes(m.categoria);
 const normal=m=>expense(m)&&charge(m)<1000000;
 const disc=m=>normal(m)&&m.tipo==="Prescindible";
 const totals=a=>({income:sum(a,income),expense:sum(a,m=>expense(m)?charge(m):0),normal:sum(a,m=>normal(m)?charge(m):0),extra:sum(a,m=>expense(m)&&!normal(m)?charge(m):0),discretionary:sum(a,m=>disc(m)?charge(m):0),unknown:sum(a,m=>expense(m)&&unknown(m)?charge(m):0),unknownCount:a.filter(unknown).length,count:a.length,email:a.filter(m=>m.origen==="email").length,cartola:a.filter(m=>m.origen==="cartola").length});
 const daily=(a,len)=>{const out=Array(len).fill(0);for(const m of a){const i=+m.fecha.slice(8)-1;if(normal(m)&&i>=0&&i<len)out[i]+=charge(m)}return out};
 const cumulative=a=>{let s=0;return a.map(v=>s+=v)};
 // Excluye el primer mes de la base, potencialmente parcial; no certifica cobertura de los demás.
 const hist=Array.from({length:6},(_,i)=>prev(month,i+1)).filter(k=>months.includes(k)&&k!==months[0]).map(k=>({month:k,rows:all.filter(m=>m.fecha.startsWith(k)),days:days(k)})).filter(h=>h.rows.some(expense));
 const t=totals(rows),histTotals=hist.map(h=>totals(h.rows)),actualDaily=daily(rows,n),actualCum=cumulative(actualDaily);
 const curves=hist.map(h=>cumulative(daily(h.rows,h.days)));
 const reference=Array.from({length:n},(_,i)=>med(curves.map(c=>c[Math.min(i,c.length-1)])));
 const sameDay=hist.length>=3&&cut?reference[Math.min(cut,n)-1]:null;
 const projected=isCurrent&&cut&&hist.length>=3?t.normal+med(hist.map(h=>sum(h.rows,m=>normal(m)&&+m.fecha.slice(8)>cut?charge(m):0))):null;
 const cats=a=>{const out=new Map();for(const m of a)if(normal(m)){const k=m.categoria||"Sin clasificar";out.set(k,(out.get(k)||0)+charge(m))}return out};
 const cat=cats(rows),histCats=hist.map(h=>cats(h.rows.filter(m=>+m.fecha.slice(8)<=cut)));
 const names=new Set([...cat.keys(),...histCats.flatMap(m=>[...m.keys()])]);
 const anomalies=[...names].map(k=>{const actual=cat.get(k)||0,typical=med(histCats.map(m=>m.get(k)||0));return {category:k,actual,typical,delta:actual-typical}}).filter(x=>hist.length>=3&&x.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,5);
 const history=histTotals.length>=3?med(histTotals.map(x=>x.discretionary)):null;
 const flow={necessary:sum(rows,m=>normal(m)&&m.tipo==="Necesario"?charge(m):0),discretionary:t.discretionary,unknown:sum(rows,m=>normal(m)&&!["Necesario","Prescindible"].includes(m.tipo)?charge(m):0),extra:t.extra};
 return {month,n,cut,last,isCurrent,t,net:t.income-t.expense,actualDaily,actualCum,reference,sameDay,projected,anomalies,history,flow,histCount:hist.length,latest:months.at(-1),offset:(new Date(+month.slice(0,4),+month.slice(5,7)-1,1).getDay()+6)%7};
}

export function renderRadar(state, {fmt,fmtK,esc,nombreMes,mesLocal}) {
 const root=document.getElementById('radar-financiero');
 if(!root)return;
 const now=new Date(),today=mesLocal(now)+'-'+String(now.getDate()).padStart(2,'0');
 const a=calcularRadar(state.movs,state.mesSeleccionado,today),t=a.t;
 if(state.charts.radarPace){state.charts.radarPace.destroy();delete state.charts.radarPace}
 if(!t.count){root.innerHTML='<div class="card"><h2>Radar financiero</h2><p class="hint">Todavía no hay movimientos para este período.</p></div>';return}
 const money=v=>v===null?'—':fmt(v);
 const signed=v=>(v>0?'+':'')+fmt(v);
 const pct=(v,total)=>total?Math.round(v/total*100):0;
 const unknownPct=pct(t.unknownCount,t.count),quality=100-unknownPct;
 const compare=a.sameDay===null?null:t.normal-a.sameDay;
 const dateLabel=a.last.split('-').reverse().join('/');
 const historyText=a.histCount>=3?a.histCount+' meses previos con registros':'Historial insuficiente (mínimo 3 meses)';
 const onlyEmail=t.cartola===0;
 const qualityText=onlyEmail?'Solo hay registros por correo u otros orígenes; pueden faltar ingresos y cargos de cartola.':'Los registros no certifican que todas tus cuentas estén conciliadas.';
 const flow=[['Necesario',a.flow.necessary,'#6c96ff'],['Prescindible',a.flow.discretionary,'#eeb65e'],['Otros / sin tipo',a.flow.unknown,'#8794ad'],['Extraordinario',a.flow.extra,'#e88c92']];
 const bar=flow.filter(x=>x[1]>0).map(([label,v,color])=>'<span style="width:'+v/Math.max(1,t.expense)*100+'%;background:'+color+'" title="'+label+': '+fmt(v)+'"></span>').join('');
 const flowList=flow.map(([label,v,color])=>'<div class="radar-flow-row"><span><i style="background:'+color+'"></i>'+label+'</span><strong>'+fmt(v)+'</strong><small>'+pct(v,t.expense)+'%</small></div>').join('');
 const max=Math.max(1,...a.actualDaily);
 const heat=Array.from({length:a.offset},()=>'<span class="heat-empty"></span>').join('')+a.actualDaily.map((v,i)=>{
 const level=i>=a.cut?'future':v===0?'zero':v/max>.66?'high':v/max>.3?'medium':'low';
 return '<span tabindex="0" class="heat-cell heat-'+level+'" aria-label="Día '+(i+1)+': '+(i>=a.cut?'sin datos posteriores al corte':fmt(v))+'" title="Día '+(i+1)+' · '+(i>=a.cut?'Sin cobertura verificada':fmt(v))+'"><b>'+(i+1)+'</b><small>'+(v?fmtK(v):'·')+'</small></span>';
 }).join('');
 const peak=a.actualDaily.indexOf(Math.max(...a.actualDaily))+1;
 const top=a.anomalies.map(x=>'<div class="radar-anomaly"><div><b>'+esc(x.category)+'</b><small>'+fmt(x.actual)+' vs '+fmt(x.typical)+' habitual</small></div><strong>'+signed(x.delta)+'</strong><div class="radar-anomaly-track"><span style="width:'+Math.min(100,x.delta/Math.max(1,a.anomalies[0].delta)*100)+'%"></span></div></div>').join('');
 root.innerHTML=
 '<div class="radar-status"><div><span class="radar-dot"></span> RADAR FINANCIERO <span class="radar-version">/ 04</span></div><span>Datos hasta '+dateLabel+' · '+esc(nombreMes(a.month))+'</span></div>'+
 (onlyEmail?'<div class="radar-coverage-alert" role="status"><strong>Cobertura no conciliada · faltan registros de cartola</strong><span>Aunque se capturen avisos de ingresos y gastos, pueden faltar cargos automáticos o abonos. Importa la cartola de este período para conciliar los datos. No se puede interpretar la diferencia registrada como ahorro o déficit real.</span><button type="button" class="btn-small" onclick="document.getElementById(\'file-input\').scrollIntoView({block:\'center\'});document.getElementById(\'file-input\').focus()">Ir a importar cartola</button></div>':'')+
 '<div class="radar-layout">'+
 '<article class="radar-hero radar-panel"><div class="radar-kicker">01 / FLUJO REGISTRADO</div><div class="radar-hero-main"><div><h3>'+ (onlyEmail?'Flujo sin conciliar':'Resultado registrado') +'</h3><div class="radar-big '+(onlyEmail?'':a.net>=0?'radar-positive':'radar-negative')+'">'+fmt(a.net)+'</div><p>'+(onlyEmail?'Datos parciales: no equivale a ahorro ni déficit real.':'Ingresos menos egresos registrados. No es tu saldo disponible.')+'</p></div><div class="radar-ring" style="--ring:'+quality+'%"><span>'+quality+'<small>%</small><em>clasificado</em></span></div></div><div class="radar-hero-foot"><div><small>Ingresos registrados'+(onlyEmail?' · parcial':'')+'</small><strong class="'+(onlyEmail?'':'radar-positive')+'">'+fmt(t.income)+'</strong></div><div><small>Salidas</small><strong>'+fmt(t.expense)+'</strong></div><div><small>Sin clasificar</small><strong>'+t.unknownCount+' / '+t.count+'</strong></div></div><p class="radar-caveat">'+qualityText+' No representa patrimonio.</p></article>'+
 '<article class="radar-panel radar-forecast"><div class="radar-kicker">02 / PRONÓSTICO</div><h3>Gasto normal al cierre</h3><div class="radar-big">'+money(a.projected)+'</div><p>'+(a.projected===null?'Disponible para el mes actual con historial suficiente.':'Gasto registrado + mediana del gasto restante observado en meses previos.')+'</p><div class="radar-mini-line"><span>Registrado</span><b>'+fmt(t.normal)+'</b></div><div class="radar-mini-line"><span>Ritmo vs habitual al mismo día</span><b class="'+(compare!==null&&compare>0?'radar-negative':'radar-positive')+'">'+(compare===null?'—':signed(compare))+'</b></div><small class="radar-note">'+historyText+' · Estimación, no presupuesto ni saldo.</small></article>'+
 '<article class="radar-panel radar-pace"><div class="radar-kicker">03 / TELEMETRÍA DE GASTO</div><div class="radar-cardhead"><div><h3>¿A qué ritmo estás gastando?</h3><p>Acumulado de gasto normal por día</p></div><div class="radar-legend"><span><i></i>Registrado</span><span><i></i>Mediana histórica</span></div></div><div class="radar-chart"><canvas id="radar-pace-chart" role="img" aria-label="Gasto acumulado real comparado con la mediana histórica"></canvas></div><small class="radar-note">Compara días equivalentes. La línea real termina en el último día registrado. '+historyText+'.</small></article>'+
 '<article class="radar-panel radar-heat"><div class="radar-kicker">04 / CALENDARIO</div><h3>Mapa de intensidad</h3><p>Gastos normales por día</p><div class="heat-grid">'+['L','M','M','J','V','S','D'].map(d=>'<small>'+d+'</small>').join('')+heat+'</div><div class="radar-mini-line"><span>Día de mayor gasto</span><b>'+(max===1&&!a.actualDaily.some(Boolean)?'—':peak+' · '+fmt(a.actualDaily[peak-1]))+'</b></div><small class="radar-note">La intensidad es relativa al mayor gasto diario del período.</small></article>'+
 '<article class="radar-panel radar-allocation"><div class="radar-kicker">05 / DISTRIBUCIÓN</div><h3>Destino de tus egresos</h3><p>Incluye extraordinarios; excluye traspasos internos.</p><div class="radar-flow-bar">'+bar+'</div>'+flowList+'</article>'+
 '<article class="radar-panel radar-deviations"><div class="radar-kicker">06 / DESVIACIONES</div><h3>¿Dónde cambió tu gasto?</h3><p>Excesos registrados vs mediana al mismo día.</p>'+(top||'<div class="radar-empty">'+(a.histCount<3?'Faltan meses de comparación.':'No hay desviaciones positivas en el período.')+'</div>')+'</article>'+
 '<article class="radar-panel radar-simulator"><div class="radar-kicker">07 / SIMULACIÓN</div><h3>Impacto de reducir gastos prescindibles</h3><p>Escenario hipotético sobre la mediana mensual histórica, sin modificar datos.</p><div class="sim-layout"><div><label for="radar-cut">Reducción mensual · <strong id="radar-cut-label">15%</strong></label><input id="radar-cut" type="range" min="0" max="50" value="15" step="5" '+(a.history===null?'disabled':'')+'><div class="sim-scale"><span>0%</span><span>25%</span><span>50%</span></div><small class="radar-note">Base mensual: '+money(a.history)+'</small></div><div><small>Ahorro mensual potencial</small><strong id="radar-saving">—</strong></div><div><small>Ahorro anual potencial</small><strong id="radar-annual">—</strong></div></div><small class="radar-note">No contempla rentabilidad ni inflación. Depende de la clasificación de los movimientos.</small></article>'+
 '</div>';
 const slider=document.getElementById('radar-cut');
 const update=()=>{const p=Number(slider.value);document.getElementById('radar-cut-label').textContent=p+'%';document.getElementById('radar-saving').textContent=a.history===null?'—':fmt(a.history*p/100);document.getElementById('radar-annual').textContent=a.history===null?'—':fmt(a.history*p/100*12)};
 slider.addEventListener('input',update);update();

 const ctx=document.getElementById('radar-pace-chart');
 const gradient=ctx.getContext('2d').createLinearGradient(0,0,0,280);gradient.addColorStop(0,'rgba(108,150,255,.25)');gradient.addColorStop(1,'rgba(108,150,255,0)');
 state.charts.radarPace=new Chart(ctx,{type:'line',data:{labels:Array.from({length:a.n},(_,i)=>i+1),datasets:[{label:'Registrado',data:a.actualCum.map((v,i)=>i<a.cut?v:null),borderColor:'#6c96ff',backgroundColor:gradient,fill:true,borderWidth:2.5,pointRadius:0,pointHoverRadius:5,tension:.16},{label:'Mediana histórica',data:a.histCount>=3?a.reference:[],borderColor:'#91a7c1',borderDash:[5,5],pointRadius:0,borderWidth:1.7,tension:.16}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+': '+fmt(c.raw)}}},scales:{x:{grid:{display:false},ticks:{color:'#92a7b6',maxTicksLimit:9}},y:{beginAtZero:true,grid:{color:'rgba(140,170,190,.1)'},ticks:{color:'#92a7b6',callback:fmtK}}}}});
}

