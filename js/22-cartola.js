/* Partida Doble · Cartolas bancarias: lectura de Excel (.xlsx), CSV/TXT y avisos de PDF. */
/* ---- Cartolas bancarias ---- */
const CAR_MESES={enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,septiembre:9,setiembre:9,octubre:10,noviembre:11,diciembre:12};
const carTxt=v=>v==null?'':String(v).replace(/\s+/g,' ').trim();
const carNorm=v=>norm(carTxt(v));
function carNum(v){
 let s=carTxt(v);if(!s)return null;
 s=s.replace(/[^\d.,-]/g,'');
 if(!s||s==='-'||s==='.'||s===',')return null;
 const neg=s.indexOf('-')>=0;
 s=s.replace(/-/g,'');
 if(!s)return null;
 let n;
 if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s))n=Number(s.replace(/\./g,'').replace(',','.'));
 else if(/^\d+,\d+$/.test(s))n=Number(s.replace(',','.'));
 else if(/^\d+(\.\d+)?$/.test(s))n=Number(s);
 else n=pn(s);
 if(!isFinite(n))return null;
 n=Math.round(n);
 return neg?-n:n;
}
function carMesNum(tok){
 const s=norm(tok).replace(/\./g,'');
 if(/^\d{1,2}$/.test(s))return +s;
 if(s.length<3)return 0;
 for(const [k,v] of Object.entries(CAR_MESES))if(k.startsWith(s))return v;
 return 0;
}
function carFechaPartes(v){
 let s=carTxt(v).replace(/[|[\]{}]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();if(!s)return null;let m;
 if((m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[ T].*)?$/)))return{y:+m[1],m:+m[2],d:+m[3]};
 if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/)))return{y:+m[3],m:+m[2],d:+m[1]};
 if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})$/)))return{y:+m[3]+(+m[3]<70?2000:1900),m:+m[2],d:+m[1]};
 if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})$/)))return{y:null,m:+m[2],d:+m[1]};
 if((m=s.match(/^(\d{1,2})[\/\-.\s]+([a-z]{3,})[\/\-.\s]+(\d{4})/))&&carMesNum(m[2]))return{y:+m[3],m:carMesNum(m[2]),d:+m[1]};
 if((m=s.match(/^(\d{1,2})[\/\-.\s]+([a-z]{3,})\b/))&&carMesNum(m[2]))return{y:null,m:carMesNum(m[2]),d:+m[1]};
 if(/^\d{5}$/.test(s)){const n=+s;if(n>20000&&n<60000){const dt=new Date(Date.UTC(1899,11,30)+n*86400000);return{y:dt.getUTCFullYear(),m:dt.getUTCMonth()+1,d:dt.getUTCDate()}}}
 return null;
}
function carPrepFechasTxt(txt){
 let s=norm(txt);
 s=s.replace(/(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})/g,(m,d,mes,y)=>{const mm=carMesNum(mes);return mm?`${d}/${pad(mm)}/${y}`:m});
 s=s.replace(/(\d{1,2})[\/\-.](\d{1,2}|[a-z]{3,})[\/\-.](\d{4})/g,(m,d,mes,y)=>{const mm=carMesNum(mes);return mm?`${d}/${pad(mm)}/${y}`:m});
 return s;
}
function carFechaISO(v,per){
 const p=carFechaPartes(v);if(!p||p.m<1||p.m>12||p.d<1||p.d>31)return '';
 let y=p.y;
 if(y==null){
  if(per){
   const cands=[per.desdeY,per.hastaY].filter((x,i,a)=>x&&a.indexOf(x)===i);
   y=cands.find(x=>{const f=`${x}-${pad(p.m)}-${pad(p.d)}`;return(!per.desde||f>=per.desde)&&(!per.hasta||f<=per.hasta)})||per.desdeY;
  }else if(typeof S!=='undefined'&&S&&S.anio)y=S.anio;
  else y=new Date().getFullYear();
 }
 return `${y}-${pad(p.m)}-${pad(p.d)}`;
}
function carPeriodo(rows){
 const txt=(rows||[]).map(r=>(r||[]).map(carTxt).join(' ')).join(' ');let m;
 const t=carPrepFechasTxt(txt);
 if((m=t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+al\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/)))
  return{desde:`${m[3]}-${pad(m[2])}-${pad(m[1])}`,hasta:`${m[6]}-${pad(m[5])}-${pad(m[4])}`};
 if((m=t.match(/desde\s+(\d{1,2})\/(\d{1,2})\/(\d{4})[^]*?hasta\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/)))
  return{desde:`${m[3]}-${pad(m[2])}-${pad(m[1])}`,hasta:`${m[6]}-${pad(m[5])}-${pad(m[4])}`};
 const fs=[...t.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)].map(x=>`${x[3]}-${pad(x[2])}-${pad(x[1])}`).filter(f=>+f.slice(5,7)>=1&&+f.slice(5,7)<=12&&+f.slice(8,10)>=1&&+f.slice(8,10)<=31);
 if(fs.length>=2&&fs[1]>=fs[0])return{desde:fs[0],hasta:fs[1]};
 return null;
}
const CAR_CTA_RE=/^(n[°ºo]?\.?\s*de\s*cuenta|n[°ºo]?\s*cuenta|cuenta|cta\.?|numero de cuenta|n[uú]mero de cuenta)$/;
const CAR_EMPRESA_RE=/^(empresa|nombre del cliente|cliente|titular|razon social)$/;
const CAR_OTRA_RE=/^(cuenta|cta|periodo|desde|hasta|ejecutivo|oficina|n[°ºo]|saldo|total)\b/;
function carValorTexto(rows,re,valida){
 for(let r=0;r<rows.length;r++){const row=rows[r]||[];
  for(let c=0;c<row.length;c++){const t=carNorm(row[c]);if(!t||!re.test(t))continue;
   for(let k=c+1;k<row.length;k++){const v=carTxt(row[k]);if(v&&valida(v))return v}
   const nx=rows[r+1]||[];
   if(nx[c]!==undefined){const v=carTxt(nx[c]);if(v&&valida(v))return v}
   for(let k=c+1;k<nx.length;k++){const v=carTxt(nx[k]);if(v&&valida(v))return v}
  }}
 return '';
}
const carCuentaNum=rows=>carValorTexto(rows,CAR_CTA_RE,v=>/^[0-9][0-9.\-]{2,}$/.test(v));
const carEmpresa=rows=>carValorTexto(rows,CAR_EMPRESA_RE,v=>carFechaPartes(v)==null&&!CAR_OTRA_RE.test(carNorm(v))&&!/^\$/.test(v));
function carValorNum(rows,re){
 for(let r=0;r<rows.length;r++){const row=rows[r]||[];
  for(let c=0;c<row.length;c++){const t=carNorm(row[c]);if(!t||!re.test(t))continue;
   for(let k=c+1;k<row.length;k++){const n=carNum(row[k]);if(n!==null)return n}
   const nx=rows[r+1]||[];const n2=carNum(nx[c]);if(n2!==null)return n2;
   for(let k=c+1;k<nx.length;k++){const n3=carNum(nx[k]);if(n3!==null)return n3}
  }}
 return null;
}
const CAR_SALDO_INI_RE=/^saldo (inicial|anterior)$/;
const CAR_SALDO_FIN_RE=/^saldo (final|contable final( del periodo)?|final del periodo)$/;
function carHeader(row){
 const c=(row||[]).map(carNorm);
 const f=c.findIndex(x=>x==='fecha'||x==='fecha movimiento'||x==='fecha mov'||x==='fecha transaccion'||x==='fecha operacion');
 if(f<0)return null;
 const buscar=(re,excluir)=>c.findIndex((x,i)=>i!==f&&x&&!(excluir&&excluir.test(x))&&re.test(x));
 const desc=buscar(/descrip|glosa|detalle|concepto|movimiento|transaccion/,/tipo/);
 const doc=buscar(/documento|^docto|^n[°ºo]?\s*doc|^nro|^n[uú]mero/);
 const cargo=buscar(/cargo|cheque|giro|debito/,/saldo/);
 const abono=buscar(/abono|deposit|credito/,/saldo/);
 const monto=buscar(/^(monto|importe|valor)\b/,/saldo/);
 const saldo=buscar(/saldo/);
 if(desc<0)return null;
 if(cargo<0&&abono<0&&monto<0)return null;
 return{fecha:f,desc,doc,cargo,abono,monto,saldo};
}
function carFormato(txt){
 const n=norm(txt);
 if(/cartola historica|cartola anterior/.test(n))return{formato:'Cartola histórica'};
 if(/cheques y otros cargos/.test(n)||/depositos y abono/.test(n))return{formato:'Cartola de cuenta corriente'};
 return{formato:'Cartola bancaria'};
}
/* Convierte una tabla (filas de celdas de texto) en la cartola: período, saldos y movimientos. */
function carParseFilas(rows,meta){
 meta=meta||{};
 const res={ok:false,origen:meta.origen||'xlsx',archivo:meta.archivo||'',formato:'',cuenta:'',empresa:'',periodo:null,saldoInicial:null,saldoFinal:null,movs:[],avisos:[],error:''};
 const limpio=(rows||[]).map(r=>Array.isArray(r)?r:[]);
 let hi=-1,H=null;
 for(let i=0;i<limpio.length;i++){const h=carHeader(limpio[i]);if(h){hi=i;H=h;break}}
 if(!H){res.error='No encontré la tabla de movimientos en la cartola. Revisa que tenga los encabezados Fecha, Descripción y Cargo/Abono (o Monto).';return res}
 const todo=limpio.map(r=>r.map(carTxt).join(' ')).join(' ');
 res.formato=carFormato(todo).formato;
 res.periodo=carPeriodo(limpio);
 const per=res.periodo?{desde:res.periodo.desde,hasta:res.periodo.hasta,desdeY:+res.periodo.desde.slice(0,4),hastaY:+res.periodo.hasta.slice(0,4)}:null;
 res.cuenta=carCuentaNum(limpio);
 res.empresa=carEmpresa(limpio);
 if(!res.cuenta&&meta.cuenta)res.cuenta=meta.cuenta;
 if(!res.empresa&&meta.empresa)res.empresa=meta.empresa;
 res.saldoInicial=carValorNum(limpio,CAR_SALDO_INI_RE);
 res.saldoFinal=carValorNum(limpio,CAR_SALDO_FIN_RE);
 if(meta.resumen){
  if(res.saldoInicial==null&&meta.resumen.saldoInicial!=null)res.saldoInicial=meta.resumen.saldoInicial;
  if(res.saldoFinal==null&&meta.resumen.saldoFinal!=null)res.saldoFinal=meta.resumen.saldoFinal;
 }
 let fechaPrev='',saldoPrev=res.saldoInicial,ultimoSaldo=null,descuadres=0,conSaldo=0,conSaldoNZ=0;
 for(let r=hi+1;r<limpio.length;r++){
  const row=limpio[r];const fRaw=carTxt(row[H.fecha]),dRaw=carTxt(row[H.desc]);
  if(!fRaw&&!dRaw)continue;
  const nd=carNorm(dRaw),nf=carNorm(fRaw);
  if(/resumen del|^total\b|total cargos|total abonos|saldo final/.test(nd)&&nd!=='saldo inicial'){if(res.movs.length)break;else continue}
  let fecha='';
  if(fRaw==='-')fecha=fechaPrev;
  else if(!fRaw){if(res.movs.length)break;else continue}
  else{fecha=carFechaISO(fRaw,per);if(!fecha){if(res.movs.length)break;else continue}}
  if(nd==='saldo inicial'){const s=carNum(row[H.saldo]);if(s!==null){if(res.saldoInicial==null)res.saldoInicial=s;saldoPrev=s}if(fecha)fechaPrev=fecha;continue}
  if(nd==='saldo final'){const s=carNum(row[H.saldo]);if(s!==null&&res.saldoFinal==null)res.saldoFinal=s;break}
  const cargo=H.cargo>=0?carNum(row[H.cargo]):null;
  const abono=H.abono>=0?carNum(row[H.abono]):null;
  let monto=null;
  if(cargo!=null&&cargo!==0)monto=-Math.abs(cargo);
  if(abono!=null&&abono!==0)monto=(monto||0)+Math.abs(abono);
  if(monto==null&&H.monto>=0){const mv=carNum(row[H.monto]);if(mv!=null&&mv!==0)monto=mv}
  if(monto==null){
   if(/^fecha$/.test(nd)||/^fecha$/.test(nf))continue;
   if(res.movs.length)break;else continue;
  }
  if(!monto)continue;
  const docRaw=H.doc>=0?carTxt(row[H.doc]):'';
  const doc=docRaw&&!/^(n[°ºo]?|documento|nro\.?|n[uú]mero)$/i.test(carNorm(docRaw))?docRaw:'';
  const saldo=H.saldo>=0?carNum(row[H.saldo]):null;
  if(saldo!=null){conSaldo++;if(saldo!==0)conSaldoNZ++;if(saldoPrev!=null&&Math.abs((saldoPrev+monto)-saldo)>1)descuadres++;saldoPrev=saldo;ultimoSaldo=saldo}
  res.movs.push({fecha,desc:dRaw||'Movimiento',...(doc?{doc}:{}),monto:Math.round(monto),...(saldo!=null?{saldo}:{})});
  fechaPrev=fecha;
 }
 if(res.saldoFinal==null&&ultimoSaldo!=null&&ultimoSaldo!==0)res.saldoFinal=ultimoSaldo;
 if(!res.movs.length){res.error='La cartola no tiene movimientos que se puedan leer. Revisa que tenga Fecha, Descripción y Cargo/Abono (o Monto).';return res}
 if(conSaldo&&res.saldoFinal!=null&&Math.abs(res.saldoFinal)>=100000){
  const maxSaldo=Math.max(...res.movs.map(m=>Math.abs(+m.saldo||0)));
  if(maxSaldo>0&&maxSaldo<Math.abs(res.saldoFinal)/10){
   res.movs.forEach(m=>delete m.saldo);conSaldo=0;descuadres=0;
   res.avisos.push('La columna Saldo por fila de la cartola viene cortada o incompleta: no se usó para validar; se validó contra el resumen.');
  }
 }
 if(conSaldo&&!conSaldoNZ){
  res.movs.forEach(m=>delete m.saldo);ultimoSaldo=null;descuadres=0;
  res.avisos.push('La cartola trae la columna Saldo en cero (el banco no informó el saldo por fila): no se pudo validar la corrida de saldos.');
 }else if(descuadres>0)res.avisos.push(`El saldo de la cartola no calza en ${descuadres} fila(s): revisa los montos antes de importar.`);
 if(meta.resumen){
  const sumaAb=sum(res.movs.filter(m=>m.monto>0),m=>m.monto),sumaCa=-sum(res.movs.filter(m=>m.monto<0),m=>m.monto);
  if(meta.resumen.totalAbonos!=null&&Math.abs(sumaAb-meta.resumen.totalAbonos)>5)
   res.avisos.push(`La suma de los abonos leídos (${fmt(sumaAb)}) no calza con el resumen de la cartola (${fmt(meta.resumen.totalAbonos)}): revisa los montos antes de importar.`);
  if(meta.resumen.totalCargos!=null&&Math.abs(sumaCa-meta.resumen.totalCargos)>5)
   res.avisos.push(`La suma de los cargos leídos (${fmt(sumaCa)}) no calza con el resumen de la cartola (${fmt(meta.resumen.totalCargos)}): revisa los montos antes de importar.`);
 }
 res.ok=true;return res;
}
/* ---- Excel .xlsx sin librerías: se abre el ZIP y se lee la primera hoja ---- */
function xmlDec(s){return String(s||'').replace(/&#x([0-9a-fA-F]+);/g,(x,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(x,d)=>String.fromCodePoint(+d)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')}
function colNum(ref){const m=String(ref).match(/^[A-Z]+/);let n=0;for(const c of m?m[0]:'')n=n*26+(c.charCodeAt(0)-64);return n-1}
async function unzipLeer(u8){
 const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
 let e=-1;
 for(let i=u8.length-22;i>=Math.max(0,u8.length-22-65535);i--){if(dv.getUint32(i,true)===0x06054b50){e=i;break}}
 if(e<0)throw new Error('El archivo no es un Excel .xlsx válido.');
 const n=dv.getUint16(e+10,true);let off=dv.getUint32(e+16,true);const ent={};
 for(let k=0;k<n;k++){
  if(dv.getUint32(off,true)!==0x02014b50)break;
  const method=dv.getUint16(off+10,true),cs=dv.getUint32(off+20,true),lo=dv.getUint32(off+42,true);
  const nl=dv.getUint16(off+28,true),el=dv.getUint16(off+30,true),cl=dv.getUint16(off+32,true);
  const name=new TextDecoder().decode(u8.subarray(off+46,off+46+nl));
  ent[name]={method,cs,lo};off+=46+nl+el+cl;
 }
 async function get(name){
  const x=ent[name];if(!x)return null;
  const nl=dv.getUint16(x.lo+26,true),el=dv.getUint16(x.lo+28,true);
  const start=x.lo+30+nl+el;const data=u8.subarray(start,start+x.cs);
  if(x.method===0)return data;
  if(x.method!==8)throw new Error('El Excel usa una compresión que la app no puede abrir; guárdalo como CSV.');
  if(typeof DecompressionStream==='undefined')throw new Error('Este navegador no puede leer Excel; guarda la cartola como CSV.');
  const ds=new DecompressionStream('deflate-raw');
  const stream=new Blob([data]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
 }
 return{names:Object.keys(ent),get};
}
function carXlsxRows(shXml,strs){
 const rows=[];const dec=new TextDecoder();
 for(const rm of shXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)){
  const cells=[];
  for(const cm of rm[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const a=cm[1],inner=cm[2]||'';
   const refM=a.match(/\br="([A-Z]+\d+)"/);const i=refM?colNum(refM[1]):cells.length;
   const t=(a.match(/\bt="([^"]+)"/)||[])[1]||'';
   let v='';
   const vm=inner.match(/<v>([\s\S]*?)<\/v>/);const ism=inner.match(/<is>([\s\S]*?)<\/is>/);
   if(t==='s'&&vm)v=strs[+vm[1]]??'';
   else if(t==='inlineStr'&&ism)v=[...ism[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>xmlDec(x[1])).join('');
   else if(vm)v=xmlDec(vm[1]);
   cells[i]=v;
  }
  rows.push(cells);
 }
 return rows;
}
async function carXlsxRowsDe(u8){
 const zip=await unzipLeer(u8);const dec=new TextDecoder();
 let sheets=zip.names.filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
 if(!sheets.length)throw new Error('El Excel no tiene hojas de cálculo legibles.');
 const shXml=dec.decode(await zip.get(sheets[0]));
 let strs=[];const ss=await zip.get('xl/sharedStrings.xml');
 if(ss){const sst=new TextDecoder().decode(ss);strs=[...sst.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>[...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>xmlDec(x[1])).join(''));}
 return carXlsxRows(shXml,strs);
}
/* ---- CSV / TXT ---- */
function carParseTexto(texto,nombre){
 const t=String(texto||'').replace(/^\uFEFF/,'').trim();
 if(!t)return{ok:false,error:'El texto de la cartola está vacío.'};
 const rows=parseCSV(t);
 let res=carParseFilas(rows,{origen:'csv',archivo:nombre||''});
 if(res.ok)return res;
 // Sin encabezado: Fecha;Descripción;Monto[;Saldo]
 const datos=rows.filter(r=>(r||[]).length>=3&&carFechaPartes(r[0])&&carNum(r[2])!==null);
 if(datos.length){const r2=carParseFilas([['Fecha','Descripción','Monto','Saldo']].concat(rows.filter(r=>(r||[]).some(c=>carTxt(c)))),{origen:'csv',archivo:nombre||''});if(r2.ok)return r2}
 return res;
}
/* ---- PDF: se detecta el caso y se explica qué hacer ---- */
function carLeerPdf(u8,nombre){
 const t=new TextDecoder('latin1').decode(u8);
 if(/\/Encrypt/.test(t))return{ok:false,origen:'pdf',archivo:nombre||'',error:'El PDF está protegido con contraseña: el navegador no puede leerlo. Descarga la cartola en Excel o CSV, o pídele al banco el archivo sin clave.'};
 if(!/\bBT\b/.test(t)||!/\/Font/.test(t))return{ok:false,origen:'pdf',archivo:nombre||'',error:'Este PDF no tiene texto legible (es una imagen o un dibujo vectorial, como la cartola de Scotiabank). No se puede leer automáticamente: descarga la cartola en Excel o CSV, o ingresa los movimientos a mano.'};
 return{ok:false,origen:'pdf',archivo:nombre||'',error:'La lectura automática de cartolas en PDF todavía no está disponible: descarga la cartola en Excel o CSV desde el banco e impórtala.'};
}
/* ---- Entrada única por archivo (detecta el tipo por su contenido) ---- */
async function cartolaDesdeU8(nombre,u8,opts){
 nombre=nombre||'';const ext=(nombre.toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1]||'';
 if(u8.length>4&&u8[0]===0x50&&u8[1]===0x4b)return carParseFilas(await carXlsxRowsDe(u8),{origen:'xlsx',archivo:nombre});
 if(u8.length>4&&u8[0]===0x25&&u8[1]===0x50&&u8[2]===0x44&&u8[3]===0x46)return carPdfLeer(u8,nombre,(opts&&opts.avisar)||null);
 if(u8.length>8&&u8[0]===0xD0&&u8[1]===0xCF&&u8[2]===0x11&&u8[3]===0xE0)return{ok:false,error:'El archivo es un Excel antiguo (.xls): ábrelo en Excel, guárdalo como .xlsx o CSV y vuelve a importarlo.'};
 if(ext==='xlsx')return{ok:false,error:'El archivo no es un Excel .xlsx válido.'};
 if(ext==='pdf')return carPdfLeer(u8,nombre,(opts&&opts.avisar)||null);
 const txt=new TextDecoder('utf-8').decode(u8);
 const r=carParseTexto(txt,nombre);
 if(!r.ok&&txt.indexOf('\uFFFD')>=0){const r2=carParseTexto(new TextDecoder('latin1').decode(u8),nombre);if(r2.ok)return r2}
 return r;
}
/* ---- Cruce con los movimientos ya cargados de la cuenta banco (evita duplicados) ---- */
const carClaveMov=m=>`${m.fecha}|${Math.round(+m.monto||0)}|${carNorm(m.desc||'')}`;
function cartolaMarcarDuplicados(res,existentes){
 if(!res||!res.ok)return res;
 const tengo={};for(const m of existentes||[]){const k=carClaveMov(m);tengo[k]=(tengo[k]||0)+1}
 const vistos={};
 for(const m of res.movs){const k=carClaveMov(m);vistos[k]=(vistos[k]||0)+1;m.dup=vistos[k]<=(tengo[k]||0)}
 return res;
}
