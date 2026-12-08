// Presentation hierarchy. Existing DB category is the leaf; no destructive migration.
const defs=[
['home','Hogar y vivienda','#8eabfa','M3 10 12 3 21 10V21H15V14H9V21H3Z',['Arriendo','Crédito Hipotecario','Crédito Hipotecario (PIE)','Crédito Hipotecario: Corredora de Propiedades','Crédito Hipotecario: Gastos Administrativos','Gastos Comunes','Servicios Básicos','Hogar']],
['food','Alimentación','#e7b678','M4 10H20L18 21H6ZM8 10 12 3 16 10M9 14V17M15 14V17',['Mercadería','Comer Afuera','Comida Delivery','Panadería / Snacks']],
['health','Salud y bienestar','#75cdb7','M12 21 3 12C-1 6 7 0 12 7 17 0 25 6 21 12ZM3 12H8L10 8 13 16 16 12H21',['Salud','Medicamentos','Consultas médicas','Exámenes','Terapias','Atención médica']],
['transport','Transporte','#7fbce9','M5 11 7 5H17L19 11M3 11H21V18H3ZM5 18V21M19 18V21M7 14H8M16 14H17',['Movilidad','Transporte público','Uber / Taxi','Combustible','Peajes / Estacionamiento']],
['education','Educación y desarrollo','#b4a2ef','M2 9 12 4 22 9 12 14ZM6 11V17Q12 21 18 17V11M22 9V17',['Educación','Cursos','Libros','Certificaciones']],
['pets','Mascotas','#d9ac80','M5 10A2 3 0 1 0 5 4A2 3 0 1 0 5 10M11 8A2 3 0 1 0 11 2A2 3 0 1 0 11 8M17 10A2 3 0 1 0 17 4A2 3 0 1 0 17 10M4 18Q4 14 12 11Q20 14 20 18Q20 22 12 19Q4 22 4 18Z',['Mascota','Alimento de mascotas','Veterinaria','Accesorios de mascotas']],
['leisure','Ocio y Entretenimiento','#c9a2ef','M7 7H17Q21 7 22 17Q22 21 17 18L15 15H9L7 18Q2 21 2 17Q3 7 7 7ZM7 10V15M4.5 12.5H9.5M16 11H16.1M19 14H19.1',['Videojuegos','TCG / Juegos de Mesa','Green','Hobby / Ocio','Salida Social','Vacaciones','Streaming','Coleccionismo','Cine y películas','Vacaciones: Alojamiento','Vacaciones: Movilidad','Vacaciones: Comida','Vacaciones: Supermercado','Vacaciones: Actividades','Vacaciones: Efectivo']],
['style','Vestuario y cuidado personal','#e9a4bd','M8 3 3 6 1 11 6 14 7 11V21H17V11L18 14 23 11 21 6 16 3Q12 8 8 3Z',['Ropa / Calzado / Moda','Cuidado Personal','Ropa','Calzado','Peluquería','Accesorios personales']],
['shopping','Compras','#f0c27b','M4 8H20L19 21H5ZM8 9V6A4 4 0 0 1 16 6V9',['Compras online: Mercado Libre','Compras online: AliExpress','Compras online: Falabella','Compras online: Tienda Shopify','Compras aeropuerto']],
['finance','Finanzas y obligaciones','#91a9c7','M3 6H19V20H3ZM3 6 17 3V6M19 10H22V16H16V10ZM17 13H17.1',['CAE','Fondo Solidario','Seguro','Comisiones bancarias','Trámites e impuestos']],
['digital','Tecnología y productividad','#82d3db','M3 3H21V16H3ZM12 16V21M7 21H17',['Suscripciones','Inteligencia Artificial','Tecnología','Software','Herramientas de trabajo','Tecnología: Celular']],
['gifts','Regalos y celebraciones','#efb1b2','M3 8H21V12H3ZM5 12H19V21H5ZM12 8V21M12 8C4 8 5 1 9 3Q12 4 12 8M12 8C20 8 19 1 15 3Q12 4 12 8',['Regalos','Cumpleaños','Ocasiones especiales','Apoyo familiar']],
['other','Otros / por revisar','#a6afbf','M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3M9 9Q9 6 12 6Q17 6 15 10L12 13V14M12 17H12.1',['Efectivo','Gastos Compartidos','Compras vía terceros','Sin clasificar']],
['income','Ingresos','#83d5b0','M12 3V21M5 14 12 21 19 14',[]],
['internal','Movimientos internos','#9cacc6','M3 7H21L17 3M21 17H3L7 21',[]],
['excluded','Movimientos excluidos','#9cacc6','M4 4 20 20M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3',[]]
];
// La BD autenticada es la fuente de verdad; este catálogo solo sirve de respaldo.
const fallback=()=>defs.map(([id,name,color,path,leaves])=>({id,name,color,path,leaves:[...leaves]}));
export const taxonomy=[];
const byId=new Map(),byLeaf=new Map(),leafMeta=new Map();
let taxonomySource='fallback';
export const taxonomyStatus=()=>taxonomySource;
const fallbackMeta=k=>{const i=k.indexOf(': ');return {category:i<0?k:k.slice(0,i),subcategory:i<0?null:k.slice(i+2)}};
export const metadataFor=k=>leafMeta.get(k)||fallbackMeta(String(k||'Sin clasificar'));
function indexGroups(groups,meta,source){
 taxonomy.splice(0,taxonomy.length,...groups);byId.clear();byLeaf.clear();leafMeta.clear();
 for(const g of groups){byId.set(g.id,g);for(const k of g.leaves){byLeaf.set(k,g);leafMeta.set(k,meta.get(k)||fallbackMeta(k))}}
 taxonomySource=source;
}
export function resetTaxonomy(){indexGroups(fallback(),new Map(),'fallback')}
export function installTaxonomy(rows){
 const defaults=fallback(),known=new Map(defaults.map(g=>[g.id,g])),groups=new Map(),meta=new Map();
 const ordered=Array.isArray(rows)?[...rows].sort((a,b)=>(Number(a.orden)||0)-(Number(b.orden)||0)||String(a.hoja||'').localeCompare(String(b.hoja||''),'es-CL')):[];
 for(const r of ordered){
  const id=String(r.grupo_id||''),key=String(r.hoja||'').trim(),name=String(r.grupo||'').trim();
  // Los IDs y colores se usan en atributos HTML: aceptar únicamente tokens seguros.
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||!key||!name||meta.has(key))continue;
  const old=known.get(id),color=/^#[0-9a-f]{6}$/i.test(String(r.color||''))?r.color:(old?.color||'#8eabfa');
  const g=groups.get(id)||{id,name,color,path:old?.path||known.get('other').path,leaves:[]};
  g.leaves.push(key);groups.set(id,g);meta.set(key,{category:String(r.categoria||key),subcategory:r.subcategoria?String(r.subcategoria):null});
 }
 if(!groups.size){resetTaxonomy();return false}
 // Los grupos especiales conservan precedencia por tipo, aunque no tengan hojas en la BD.
 for(const id of ['other','income','internal','excluded'])if(!groups.has(id))groups.set(id,{...known.get(id),leaves:[]});
 indexGroups([...groups.values()],meta,'database');return true
}
resetTaxonomy();
export const leafOf=m=>String(m?.categoria||'Sin clasificar');
export function categoryFor(m){
 if(m?.tipo==='Ingreso')return byId.get('income');
 if(m?.tipo==='Movimiento interno')return byId.get('internal');
 if(m?.tipo==='Excluir')return byId.get('excluded');
 return byLeaf.get(leafOf(m))||byId.get('other');
}
export const pathFor=m=>categoryFor(m).name+' / '+leafOf(m);
export const availableLeaves=({expensesOnly=false}={})=>taxonomy.filter(g=>!expensesOnly||!['income','internal','excluded'].includes(g.id)).flatMap(g=>g.leaves);
export function typeMix(rows){
 const r={necessary:0,discretionary:0,other:0,total:0};
 for(const m of rows){const v=Number(m.cargo)||0;if(v<=0)continue;r.total+=v;r[m.tipo==='Necesario'?'necessary':m.tipo==='Prescindible'?'discretionary':'other']+=v}
 return r
}
export function mixMarkup(m,fmt){
 const parts=[['Necesario',m.necessary,'need'],['Prescindible',m.discretionary,'want'],['Sin tipo definido',m.other,'unknown']],pct=v=>m.total?v/m.total*100:0;
 return '<div class="mix-section"><div class="mix-heading"><span>¿Qué parte puedes ajustar?</span><strong>'+ (m.total?pct(m.discretionary).toLocaleString('es-CL',{maximumFractionDigits:1})+'%':'—')+' <small>prescindible</small></strong></div><div class="mix-stack" role="img" aria-label="Composición de gasto por tipo">'+parts.map(([n,v,k])=>'<i class="mix-'+k+'" style="width:'+pct(v)+'%" title="'+n+' '+pct(v).toFixed(1)+'%"></i>').join('')+'</div><div class="mix-legend">'+parts.map(([n,v,k])=>'<div><span><i class="mix-'+k+'"></i>'+n+'</span><strong>'+fmt(v)+'</strong><small>'+(m.total?pct(v).toLocaleString('es-CL',{maximumFractionDigits:1})+'%':'—')+'</small></div>').join('')+'</div><p class="hint">Egresos brutos del filtro, incluidos extraordinarios; prescindible no equivale a ahorro garantizado.</p></div>'
}
export function groupExpenses(rows,esGasto){
 const groups=new Map();
 for(const m of rows){if(!esGasto(m))continue;const value=Number(m.cargo)||0;if(value<=0)continue;const cat=categoryFor(m),key=leafOf(m),g=groups.get(cat.id)||{...cat,total:0,count:0,necessary:0,discretionary:0,other:0,children:new Map()},c=g.children.get(key)||{key,total:0,count:0,necessary:0,discretionary:0,other:0};const bucket=m.tipo==='Necesario'?'necessary':m.tipo==='Prescindible'?'discretionary':'other';c[bucket]+=value;g[bucket]+=value;c.total+=value;c.count++;g.total+=value;g.count++;g.children.set(key,c);groups.set(cat.id,g)}
 const items=[...groups.values()].map(g=>({...g,children:[...g.children.values()].sort((a,b)=>b.total-a.total||a.key.localeCompare(b.key,'es-CL'))})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'es-CL'));
 return {total:items.reduce((s,g)=>s+g.total,0),items};
}
export function iconFor(g){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+g.path+'"/></svg>'}
export function renderHierarchy(root,data,{fmt,esc,periodLabel,openLeaf,selected,onSelect}){
 if(!root)return;
 const {items,total}=data,share=n=>total>0?n/total*100:0,percent=n=>share(n).toLocaleString('es-CL',{maximumFractionDigits:1})+'%';
 const visible=items.find(g=>g.id===selected);
 const groupedChildren=new Map();for(const c of visible?.children||[]){const key=metadataFor(c.key).category;const group=groupedChildren.get(key)||[];group.push(c);groupedChildren.set(key,group)}
 const leafButton=c=>{const md=metadataFor(c.key),i=visible.children.indexOf(c);return '<button type="button" data-leaf="'+i+'" class="tax-leaf"><span>'+esc(md.subcategory||c.key)+'<small class="tax-leaf-mix">'+(c.discretionary/c.total*100).toLocaleString('es-CL',{maximumFractionDigits:1})+'% prescindible</small></span><span><strong>'+fmt(c.total)+'</strong><small>'+(c.total/visible.total*100).toLocaleString('es-CL',{maximumFractionDigits:1})+'%</small></span><i style="width:'+c.total/visible.total*100+'%"></i></button>'};
 const detailRows=[...groupedChildren.entries()].sort((a,b)=>b[1].reduce((s,c)=>s+c.total,0)-a[1].reduce((s,c)=>s+c.total,0)).map(([name,children])=>children.length>1||children.some(c=>metadataFor(c.key).subcategory)?'<div class="tax-family"><div class="tax-family-head"><b>'+esc(name)+'</b><strong>'+fmt(children.reduce((s,c)=>s+c.total,0))+'</strong></div>'+children.map(leafButton).join('')+'</div>':leafButton(children[0])).join('');
 root.innerHTML='<div class="tax-head"><div><p class="eyebrow">CATEGORÍAS / SUBCATEGORÍAS</p><h3>Mapa de gastos</h3><p class="hint">'+esc(periodLabel)+' · egresos brutos registrados</p><p class="tax-source">'+(taxonomyStatus()==='database'?'Catálogo sincronizado':'Catálogo de respaldo · no se pudo sincronizar')+'</p></div><div class="tax-total"><small>Total registrado</small><strong>'+fmt(total)+'</strong></div></div>'+(items.length?'<div class="tax-stack" aria-label="Participación por categoría">'+items.map(g=>'<button type="button" data-tax="'+g.id+'" style="width:'+share(g.total)+'%;background:'+g.color+'" title="'+esc(g.name+' '+percent(g.total))+'" aria-label="'+esc(g.name+' '+percent(g.total))+'"></button>').join('')+'</div><div class="tax-grid">'+items.map(g=>'<button type="button" data-tax="'+g.id+'" class="tax-card '+(selected===g.id?'active':'')+'" aria-pressed="'+(selected===g.id)+'" style="--tax-color:'+g.color+'"><span class="tax-icon">'+iconFor(g)+'</span><span class="tax-card-text"><b>'+esc(g.name)+'</b><small>'+g.children.length+' subcategorías · '+g.count+' movimientos</small></span><span class="tax-value"><strong>'+fmt(g.total)+'</strong><small>'+percent(g.total)+' del total</small></span><span class="tax-card-mix">'+(g.discretionary/g.total*100).toLocaleString('es-CL',{maximumFractionDigits:1})+'% prescindible</span><span class="tax-track"><i style="width:'+share(g.total)+'%"></i></span></button>').join('')+'</div>':'<p class="empty">No hay egresos en este período.</p>')+(visible?'<div class="tax-detail" tabindex="-1" style="--tax-color:'+visible.color+'"><div class="tax-detail-head"><span class="tax-icon">'+iconFor(visible)+'</span><div><h3>'+esc(visible.name)+'</h3><p class="hint">Elige una subcategoría para explorar comercios y movimientos.</p></div><button type="button" class="btn-small" data-tax="">Ver todas</button></div>'+mixMarkup(visible,fmt)+'<div class="tax-sublist">'+detailRows+'</div></div>':'<p class="tax-help">Selecciona una categoría para ver sus subcategorías y comercios.</p>');
 root.querySelectorAll('[data-tax]').forEach(b=>b.addEventListener('click',()=>onSelect(b.dataset.tax===selected?'':b.dataset.tax)));
 root.querySelectorAll('[data-leaf]').forEach(b=>b.addEventListener('click',()=>openLeaf(visible.children[Number(b.dataset.leaf)].key)));
}


// Escenario exclusivamente sobre gastos prescindibles ordinarios; no predice ahorro real.
export function opportunitySnapshot(movs,period,h){
 const rows=movs.filter(m=>!period||String(m.fecha).startsWith(period));
 const eligible=m=>h.esGasto(m)&&!h.esExtra(m)&&m.tipo==='Prescindible';
 const groups=groupExpenses(rows,eligible);
 const gross=groupExpenses(rows,m=>h.esGasto(m)&&!h.esExtra(m)).total;
 return {total:groups.total,groups:groups.items,normalGross:gross,period};
}
let reduction=20;
export function renderOpportunity(root,movs,period,h,{fmt,esc,nombreMes,onCategory}){
 if(!root)return;
 const a=opportunitySnapshot(movs,period,h),pct=v=>a.total?v/a.total*100:0;
 const name=period?nombreMes(period):'Todo el histórico';
 root.innerHTML='<div class="op-head"><div><p class="eyebrow">PLANIFICACIÓN / GASTO AJUSTABLE</p><h3>¿Dónde puedes reducir gastos?</h3><p class="hint">'+esc(name)+' · gastos prescindibles ordinarios registrados</p></div><div class="op-total"><small>Base ajustable</small><strong>'+fmt(a.total)+'</strong><small>'+(a.normalGross?(a.total/a.normalGross*100).toLocaleString('es-CL',{maximumFractionDigits:1})+'% del gasto ordinario bruto':'Sin gasto ordinario registrado')+'</small></div></div>'+(a.total?'<div class="op-layout"><div class="op-sim"><div class="op-label"><label for="op-reduction">Reducción simulada</label><strong data-op-pct>'+reduction+'%</strong></div><input id="op-reduction" type="range" min="0" max="50" step="5" value="'+reduction+'" aria-label="Porcentaje de reducción simulada"><div class="op-ticks"><span>0%</span><span>25%</span><span>50%</span></div><small>Gasto que dejarías de realizar en el período</small><b data-op-result>'+fmt(Math.round(a.total*reduction/100))+'</b><p class="hint">Escenario hipotético, no presupuesto ni ahorro garantizado. No incluye extraordinarios o gastos sin clasificar por tipo.</p></div><div class="op-rank"><h4>¿En qué categorías?</h4>'+a.groups.slice(0,5).map(g=>'<button type="button" class="op-category" data-op-cat="'+g.id+'" style="--op-color:'+g.color+'"><span>'+iconFor(g)+'<b>'+esc(g.name)+'</b></span><strong>'+fmt(g.total)+'</strong><i style="width:'+pct(g.total)+'%"></i></button>').join('')+'<p class="hint">Selecciona una categoría para explorar sus gastos.</p></div></div>':'<p class="hint">Todavía no hay gastos prescindibles ordinarios en el filtro. Los gastos sin clasificar no se consideran ajustables automáticamente.</p>');
 const input=root.querySelector('#op-reduction');
 input?.addEventListener('input',()=>{reduction=Number(input.value);root.querySelector('[data-op-pct]').textContent=reduction+'%';root.querySelector('[data-op-result]').textContent=fmt(Math.round(a.total*reduction/100))});
 root.querySelectorAll('[data-op-cat]').forEach(b=>b.addEventListener('click',()=>onCategory(b.dataset.opCat)));
}
