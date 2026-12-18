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
async function asientoDeMov(m,contra){const v=Math.abs(+m.monto||0);
 const L=+m.monto>0?[{cuenta:m.cuenta,debe:v,haber:0},{cuenta:contra,debe:0,haber:v}]:[{cuenta:contra,debe:v,haber:0},{cuenta:m.cuenta,debe:0,haber:v}];
 const a={id:uid(),numero:nextNum(m.fecha.slice(0,4)),fecha:m.fecha,tipo:+m.monto>0?'Ingreso':'Egreso',glosa:m.desc||'Movimiento bancario',lineas:L,origen:{kind:'banco',movId:m.id}};
 const idx=L.findIndex(l=>l.cuenta===m.cuenta);await guardarAsiento(a,null);
 await putMovs(m._ym,o=>{const x=o.movs.find(y=>y.id===m.id);if(x)x.match=a.id+':'+idx});
 return a}
