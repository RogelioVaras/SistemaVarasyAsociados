/* Partida Doble · Conciliación bancaria: cuentas de banco y movimientos. */
/* ---- Banco ---- */
const bancos=()=>plan().filter(c=>c.banco);
function bancoCta(){const b=bancos();if(!b.length)return null;if(!S.bancoCta||!b.some(x=>x.codigo===S.bancoCta))S.bancoCta=b[0].codigo;return S.bancoCta}
const movsTodos=()=>Object.entries(S.banco).flatMap(([ym,v])=>((v&&v.movs)||[]).map(m=>({...m,_ym:ym})));
function lineasBanco(cta,hasta){const out=[];for(const a of asientos()){if(a.fecha>hasta)break;(a.lineas||[]).forEach((l,i)=>{if(l.cuenta===cta)out.push({k:a.id+':'+i,fecha:a.fecha,numero:a.numero,glosa:a.glosa,monto:(+l.debe||0)-(+l.haber||0)})})}return out}
async function putMovs(ym,fn){const o=clone(S.banco[ym]||{movs:[]});o.movs=o.movs||[];fn(o);await putE(`banco/${ym}`,o)}


/* Reglas de conciliación por descripción del banco: si la descripción normalizada
   (sin números, tildes ni símbolos) contiene la palabra clave, el movimiento se
   contabiliza contra esa cuenta al conciliar automáticamente. */
function bancoNorm(s){return norm(s).replace(/\d+/g,' ').replace(/[^a-z\s]/g,' ').replace(/\s+/g,' ').trim()}
function reglaBancoDe(desc){const r=((emp()||{}).reglasBanco)||{};const d=bancoNorm(desc);if(!d)return null;let hit=null;
 for(const [k,v] of Object.entries(r)){if(!cm()[v])continue;if(k&&d.includes(k)&&(!hit||k.length>hit.length))hit=k}
 return hit?{texto:hit,cuenta:r[hit]}:null}
async function guardarReglaBanco(texto,cuenta){const r={...(((emp()||{}).reglasBanco)||{})};const k=bancoNorm(texto);if(!k)return null;
 if(cuenta){if(!cm()[cuenta])return null;r[k]=cuenta}else delete r[k];await saveEmp({reglasBanco:r});return k}
/* Crea el asiento de un movimiento del banco contra la cuenta indicada y lo concilia. */
async function asientoDeMov(m,contra,docs){const v=Math.abs(+m.monto||0);const k=claves();const esCli=contra===k.clientes,esProv=contra===k.proveedores;
 let L,glosa=m.desc||'Movimiento bancario';
 if(docs&&docs.length&&(esCli||esProv)){
  // Pago/cobro aplicado a uno o varios documentos: se marcan RUT y folio en cada línea del auxiliar
  // para que cuentas corrientes rebaje el pendiente de cada factura.
  const ingreso=+m.monto>0;let rest=v;const otras=[];
  for(const d of docs){const p=Math.min(rest,Math.round(+d.pend||0));if(p<=0)continue;rest-=p;
   otras.push(ingreso?{cuenta:contra,debe:0,haber:p,rut:rutClean(d.rut),ref:String(d.folio)}:{cuenta:contra,debe:p,haber:0,rut:rutClean(d.rut),ref:String(d.folio)})}
  if(rest>0)otras.push(ingreso?{cuenta:contra,debe:0,haber:rest}:{cuenta:contra,debe:rest,haber:0});
  L=ingreso?[{cuenta:m.cuenta,debe:v,haber:0},...otras]:[{cuenta:m.cuenta,debe:0,haber:v},...otras];
  glosa=((ingreso?'Cobro ':'Pago ')+docs.map(d=>`${CORTO[d.tipo]||d.tipo} N°${d.folio}`).join(', ')+' '+(docs[0].razon||'')).trim().slice(0,200);
 }else L=+m.monto>0?[{cuenta:m.cuenta,debe:v,haber:0},{cuenta:contra,debe:0,haber:v}]:[{cuenta:contra,debe:v,haber:0},{cuenta:m.cuenta,debe:0,haber:v}];
 const a={id:uid(),numero:nextNum(m.fecha.slice(0,4)),fecha:m.fecha,tipo:+m.monto>0?'Ingreso':'Egreso',glosa,lineas:L,origen:{kind:'banco',movId:m.id}};
 const idx=L.findIndex(l=>l.cuenta===m.cuenta);await guardarAsiento(a,null);
 await putMovs(m._ym,o=>{const x=o.movs.find(y=>y.id===m.id);if(x)x.match=a.id+':'+idx});
 return a}

/* Cobranzas sugeridas: busca ventas impagas cuyo total calce con un depósito del banco y cuyo
   RUT o nombre del cliente aparezca en la descripción de la transferencia. */
function cobranzasSugeridas(m){if(!(+m.monto>0))return [];const k=claves();const cli=k.clientes;
 const pagados=new Set();for(const a of asientos()){for(const l of (a.lineas||[])){if(l.cuenta!==cli||!(+l.haber>0)||!l.rut||l.ref==null)continue;if(a.origen&&a.origen.kind==='ventas'&&String(a.origen.docId))continue;pagados.add(rutClean(l.rut)+'|'+String(l.ref))}}
 const digs=String(m.desc||'').replace(/[^0-9kK]/g,'');const dn=norm(m.desc||'');const out=[];
 for(const d of docsDe('ventas')){if(!d.fecha||d.fecha>m.fecha)continue;if(Math.abs((new Date(m.fecha)-new Date(d.fecha))/864e5)>120)continue;if(Math.round(+d.total)!==Math.round(+m.monto))continue;
  const key=rutClean(d.rut)+'|'+String(d.folio);if(pagados.has(key))continue;
  const rc=rutClean(d.rut);const rutOK=rc.length>1&&digs.includes(rc.slice(0,-1));
  const ws=norm(d.razon||'').split(/\s+/).filter(w=>w.length>3);const nmOK=ws.length>0&&ws.filter(w=>dn.includes(w)).length>=Math.min(2,ws.length);
  if(!rutOK&&!nmOK)continue;out.push({d,rutOK,dd:Math.abs((new Date(m.fecha)-new Date(d.fecha))/864e5)});}
 out.sort((a,b)=>(b.rutOK-a.rutOK)||(a.dd-b.dd));return out.map(x=>x.d)}
/* Registra el cobro de una venta contra el depósito del banco y deja la partida conciliada. */
async function cobrarMov(m,doc){const k=claves();const v=Math.abs(+m.monto||0);
 const a={id:uid(),numero:nextNum(m.fecha.slice(0,4)),fecha:m.fecha,tipo:'Ingreso',glosa:`Cobro ${CORTO[doc.tipo]||doc.tipo} N°${doc.folio} ${doc.razon||''}`.trim(),
  lineas:[{cuenta:m.cuenta,debe:v,haber:0},{cuenta:k.clientes,debe:0,haber:v,rut:rutClean(doc.rut),ref:String(doc.folio)}],origen:{kind:'cobro',docId:doc.id}};
 await guardarAsiento(a,null);await putMovs(m._ym,o=>{const x=o.movs.find(y=>y.id===m.id);if(x)x.match=a.id+':0'});return a}
