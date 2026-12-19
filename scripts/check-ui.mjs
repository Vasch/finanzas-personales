import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
const app=read('app.js'), mod=read('category-explorer.js'), html=read('index.html'), schema=read('schema.sql');
for(const token of ['import { mountCategoryExplorer, closeCategoryExplorer }','async function loadMerchantAliases','async function writeMerchantAliases','mountCategoryExplorer({chart:state.charts.cat','loadAliases:loadMerchantAliases','writeAliases:writeMerchantAliases','closeCategoryExplorer(); state.mesSeleccionado = null']) assert.ok(app.includes(token),'Regresión en app.js: '+token);
assert.ok(html.includes('id="chart-cat"'),'Falta gráfico de categorías');
assert.ok(mod.includes("rankScope='period'"),'Ranking no sigue el período');
assert.ok(schema.includes('public.comercios_homologados'),'Falta tabla en esquema');
const {merchantRanking,categorySnapshot}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const rows=[{descripcion:'PAGO: A',fecha:'2026-11-01',cargo:100,categoria:'X',fuente:'TC'},{descripcion:'A LOCAL',fecha:'2026-11-02',cargo:200,categoria:'X',fuente:'Débito'},{descripcion:'A',fecha:'2026-10-01',cargo:500,categoria:'X',fuente:'TC'}];
const aliases=new Map([['A','Comercio'],['A LOCAL','Comercio']]);
const selected=categorySnapshot(rows,'X','2026-11',m=>m.cargo>0);const rank=merchantRanking(selected.rows,aliases);
assert.equal(rank.length,1);assert.equal(rank[0].count,2);assert.equal(rank[0].total,300);
console.log('OK: contratos de explorador y homologación mensual');

const {summarize}=await import('data:text/javascript;base64,'+Buffer.from(read('overview.js')).toString('base64'));
const h={esGasto:m=>m.cargo>0&&!['Ingreso','Movimiento interno','Excluir'].includes(m.tipo),esExtra:m=>m.cargo>=1000000,esIngresoNormal:m=>m.tipo==='Ingreso'&&m.categoria!=='Reembolso',esIngresoExtra:()=>false,esReembolso:m=>m.categoria==='Reembolso',montoIngreso:m=>(m.abono||0)+(m.cargo||0)};
const fixture=[{fecha:'2026-11-01',tipo:'Ingreso',abono:1000,origen:'cartola',fuente:'Débito'},{fecha:'2026-11-02',tipo:'Necesario',cargo:400,categoria:'A'},{fecha:'2026-11-03',tipo:'Ingreso',categoria:'Reembolso',abono:50},{fecha:'2026-11-04',tipo:'Movimiento interno',cargo:200},{fecha:'2026-10-01',tipo:'Ingreso',abono:9000}];
const a=summarize(fixture,'2026-11',h);
assert.equal(a.net,650);assert.equal(a.normal,350);assert.equal(a.gross,400);assert.equal(a.partial,false);
assert.equal(summarize(fixture,'2026-10',h).partial,true);
assert.ok(app.includes('renderOverview(document.getElementById'));
assert.ok(!app.includes('tasaPatrimonio'));
assert.ok(html.includes('overview.css'));
console.log('OK: Studio, período, reembolsos y exclusión de transferencias');

// Ranking: monto descendente por defecto, frecuencia como opción explícita.
const rankingFixture=[{descripcion:'A',cargo:1,fecha:'2026-11-01'},{descripcion:'A',cargo:2,fecha:'2026-11-02'},{descripcion:'B',cargo:20,fecha:'2026-11-03'}];
assert.equal(merchantRanking(rankingFixture)[0].name,'B');
assert.equal(merchantRanking(rankingFixture,new Map(),'count')[0].name,'A');
assert.ok(mod.includes("rankOrder='total'"));

// Composición mensual: incluye todos los comercios, no solo los diez del ranking.
const {merchantComposition}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const compRows=[...rows,{descripcion:'B',fecha:'2026-11-02',cargo:100,categoria:'X',fuente:'TC'},{descripcion:'B',fecha:'2026-11-02',cargo:999,categoria:'Y',fuente:'TC'},{descripcion:'Ingreso',fecha:'2026-11-02',cargo:900,categoria:'X',tipo:'Ingreso'}];
const comp=merchantComposition(compRows,'X','2026-11',m=>m.cargo>0&&m.tipo!=='Ingreso',aliases);
assert.equal(comp.total,400);assert.equal(comp.groups.length,2);assert.equal(comp.groups[0].share,75);assert.equal(comp.groups[1].share,25);
assert.equal(merchantComposition(compRows,'X','2026-10',m=>m.cargo>0,aliases).total,500);
assert.equal(merchantComposition(compRows,'X','2026-12',m=>m.cargo>0,aliases).groups.length,0);
assert.ok(mod.includes("compositionPeriod.value=key"));assert.ok(mod.includes("renderComposition()"));
console.log('OK: composición mensual y participación por comercio');

const {categoryFor,groupExpenses}=await import('data:text/javascript;base64,'+Buffer.from(read('taxonomy.js')).toString('base64'));
const hierarchical=[{categoria:'Green',tipo:'Prescindible',cargo:100},{categoria:'Videojuegos',tipo:'Prescindible',cargo:50},{categoria:'Mercadería',tipo:'Necesario',cargo:200},{categoria:'Pago Tarjeta de Crédito',tipo:'Excluir',cargo:999},{categoria:'Nueva',tipo:'Necesario',cargo:10}];
const g=groupExpenses(hierarchical,h.esGasto);assert.equal(g.total,360);assert.equal(g.items.find(x=>x.id==='leisure').total,150);assert.equal(categoryFor(hierarchical[0]).id,'leisure');assert.equal(categoryFor(hierarchical[4]).id,'other');assert.ok(html.includes('id="f-group"'));assert.ok(app.includes('renderHierarchy('));console.log('OK: jerarquía, Green, exclusiones y categorías desconocidas');

const {typeMix}=await import('data:text/javascript;base64,'+Buffer.from(read('taxonomy.js')).toString('base64'));
assert.deepEqual(typeMix([{cargo:100,tipo:'Necesario'},{cargo:200,tipo:'Prescindible'},{cargo:50,tipo:'Sin clasificar'}]),{necessary:100,discretionary:200,other:50,total:350});
assert.equal(g.items.find(x=>x.id==='leisure').discretionary,150);
const {trendSnapshot}=await import('data:text/javascript;base64,'+Buffer.from(read('overview.js')).toString('base64'));
const ts=trendSnapshot(fixture,h,'2026-11',6);
assert.equal(ts.reference.length,0);assert.equal(ts.average,null);
const ts2=trendSnapshot(fixture,h,'2026-12',6);
assert.equal(ts2.reference.length,1);assert.equal(ts2.average,650);
assert.ok(html.includes('id="trend-insights"'));assert.ok(app.includes('renderTrend('));assert.ok(mod.includes('mixMarkup(typeMix(s.rows),fmt)'));
console.log('OK: tipos por categoría y flujo habitual sin mes en curso');

const {opportunitySnapshot}=await import('data:text/javascript;base64,'+Buffer.from(read('taxonomy.js')).toString('base64'));
const op=opportunitySnapshot([{fecha:'2026-11-01',cargo:100,tipo:'Prescindible',categoria:'Videojuegos'},{fecha:'2026-11-01',cargo:1000000,tipo:'Prescindible',categoria:'Videojuegos'},{fecha:'2026-11-01',cargo:200,tipo:'Necesario',categoria:'Mercadería'},{fecha:'2026-10-01',cargo:50,tipo:'Prescindible',categoria:'Videojuegos'}],'2026-11',h);assert.equal(op.total,100);assert.equal(op.normalGross,300);assert.ok(html.includes('id="opportunity-panel"'));console.log('OK: escenario de gasto prescindible ordinario por período');

const {installTaxonomy,resetTaxonomy,metadataFor,taxonomyStatus}=await import('data:text/javascript;base64,'+Buffer.from(read('taxonomy.js')).toString('base64'));
assert.ok(installTaxonomy([{hoja:'Vacaciones: Alojamiento',grupo_id:'leisure',grupo:'Ocio',categoria:'Vacaciones',subcategoria:'Alojamiento',color:'#aabbcc',orden:1},{hoja:'X',grupo_id:'new',grupo:'Nuevo',categoria:'X',color:'malicious',orden:2}]));
assert.equal(taxonomyStatus(),'database');assert.equal(metadataFor('Vacaciones: Alojamiento').subcategory,'Alojamiento');assert.equal(categoryFor({categoria:'X'}).id,'new');assert.equal(categoryFor({categoria:'X',tipo:'Ingreso'}).id,'income');resetTaxonomy();assert.equal(taxonomyStatus(),'fallback');
const {vacationSnapshot,recurringSnapshot,installmentSnapshot,addMonth}=await import('data:text/javascript;base64,'+Buffer.from(read('planning.js')).toString('base64'));
const ph={esGasto:h.esGasto,metadataFor:k=>({category:k.split(': ')[0],subcategory:k.split(': ')[1]}),merchantName:m=>m.descripcion||'Comercio',nowMonth:'2026-12'};
const pr=[{fecha:'2026-09-10',categoria:'Suscripciones',descripcion:'X',cargo:100,tipo:'Prescindible'},{fecha:'2026-10-11',categoria:'Suscripciones',descripcion:'X',cargo:120,tipo:'Prescindible'},{fecha:'2026-11-10',categoria:'Suscripciones',descripcion:'X',cargo:110,tipo:'Prescindible'},{fecha:'2024-12-12',categoria:'Vacaciones: Alojamiento',cargo:200,tipo:'Prescindible'},{fecha:'2024-12-13',categoria:'Vacaciones: Comida',cargo:100,tipo:'Prescindible'},{fecha:'2026-12-03',categoria:'Videojuegos',cargo:600,fuente:'TC',cuotas_total:6,monto_cuota:100,primera_cuota:'2027-01',tipo:'Prescindible'},{fecha:'2026-12-03',categoria:'Videojuegos',cargo:400,fuente:'TC',tipo:'Prescindible'}];
assert.equal(vacationSnapshot(pr,ph,'2024-12').total,300);assert.equal(recurringSnapshot(pr,ph)[0].estimate,110);assert.equal(addMonth('2026-12',1),'2027-01');assert.equal(installmentSnapshot(pr,ph,['2027-01','2027-07']).schedule[0].total,100);assert.equal(installmentSnapshot(pr,ph,['2027-01','2027-07']).schedule[1].total,0);assert.equal(installmentSnapshot(pr,ph,['2027-01']).unknown,1);
assert.ok(app.includes("sb.from('categorias')"));assert.ok(html.includes('id="planning-content"'));console.log('OK: catálogo dinámico, vacaciones, recurrentes y cuotas verificables');

// Departamento: cuotas pagadas = referencia del banco + dividendos cargados después de esa fecha.
const {deptoSnapshot}=await import('data:text/javascript;base64,'+Buffer.from(read('departamento.js')).toString('base64'));
const credit={plazo_cuotas:300,primera_cuota:'2026-02-10',dia_pago:10,dividendo_uf:9,cuotas_pagadas_ref:2,fecha_ref:'2026-04-01',saldo_uf_ref:1500};
const divs=['2026-02-10','2026-03-10','2026-04-10','2026-05-08'].map(f=>({fecha:f,descripcion:'PAGO AUTOMAT. DIVIDENDO HIPOTECARI',cargo:360000,categoria:'Crédito Hipotecario'}));
const dep=deptoSnapshot([...divs,{fecha:'2026-05-02',descripcion:'Gastos Operacionales Hipotecario',cargo:1000,categoria:'Crédito Hipotecario'},{fecha:'2026-05-03',descripcion:'TOKU KASTOR',cargo:120000,categoria:'Gastos Comunes'}],credit,'2026-05');
assert.equal(dep.paid,4);assert.equal(dep.remaining,296);assert.equal(dep.dividends.at(-1).cuota,4);assert.equal(dep.endMonth,'2051-01');
assert.equal(dep.uf,40000);assert.equal(dep.remainingUF,2664);assert.equal(dep.purchaseTotal,1000);assert.equal(dep.fees12,120000);
assert.ok(html.includes('id="depto-content"'));assert.ok(app.includes('renderDeptoTab()'));assert.ok(schema.includes('public.credito_hipotecario'));
console.log('OK: departamento, cuotas restantes y costos de compra');

// Cuadre con el banco (datos inventados)
{
  const { cuadreBanco } = await import('../saldos.js')
  const movs = [
    { fecha: '2030-01-05', fuente: 'Débito', cargo: 100, abono: 0 },
    { fecha: '2030-01-10', fuente: 'Débito', cargo: 0, abono: 50 },
    { fecha: '2030-01-10', fuente: 'Mercado Pago', cargo: 999, abono: 0 },
    { fecha: '2030-01-20', fuente: 'Débito', cargo: 30, abono: 0 },
  ]
  const uno = cuadreBanco(movs, [{ fuente: 'Débito', fecha: '2030-01-05', saldo: 1000 }])
  if (uno.estimado !== 1020 || uno.countDesde !== 2 || uno.tramos.length) throw new Error('cuadre: estimado ' + uno.estimado)
  const dos = cuadreBanco(movs, [{ fuente: 'Débito', fecha: '2030-01-05', saldo: 1000 }, { fuente: 'Débito', fecha: '2030-01-15', saldo: 1040 }])
  if (dos.tramos[0].diff !== -10 || dos.estimado !== 1010) throw new Error('cuadre: diferencia ' + dos.tramos[0].diff)
  console.log('OK: cuadre con el banco')
}
