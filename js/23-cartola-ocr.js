/* Partida Doble · Cartolas en PDF: texto con pdf.js y OCR con Tesseract.js para PDF sin texto.
   Las librerías viven en js/vendor/ (se cargan solo cuando se importa un PDF). */
let CAR_PDF_LIB=null,CAR_OCR_WORKER=null;
function carAbsUrl(rel){try{return new URL(rel,location.href.split('#')[0]).href}catch(e){return rel}}
async function carPdfLib(){
 if(CAR_PDF_LIB)return CAR_PDF_LIB;
 const lib=await import(carAbsUrl('js/vendor/pdfjs/pdf.min.mjs'));
 lib.GlobalWorkerOptions.workerSrc=carAbsUrl('js/vendor/pdfjs/pdf.worker.min.mjs');
 CAR_PDF_LIB=lib;return lib;
}
function carScript(src){return new Promise((ok,err)=>{const s=document.createElement('script');s.src=src;s.onload=()=>ok();s.onerror=()=>err(new Error('No se pudo cargar el lector de PDF u OCR.'));document.head.appendChild(s)})}
async function carTessLib(){
 if(typeof Tesseract!=='undefined')return Tesseract;
 await carScript(carAbsUrl('js/vendor/tesseract/tesseract.min.js'));
 if(typeof Tesseract==='undefined')throw new Error('No se pudo cargar el OCR.');
 return Tesseract;
}
async function carOcrWorker(avisar){
 if(CAR_OCR_WORKER)return CAR_OCR_WORKER;
 const Tess=await carTessLib();const base=carAbsUrl('js/vendor/tesseract/');
 CAR_OCR_WORKER=await Tess.createWorker('spa',1,{
  workerPath:base+'worker.min.js',
  corePath:base+'tesseract-core-simd-lstm.wasm.js',
  langPath:base+'lang',
  workerBlobURL:false,
  logger:m=>{if(avisar&&m&&m.status&&m.progress!=null)avisar(`OCR: ${m.status} ${Math.round(m.progress*100)}%`)},
 });
 return CAR_OCR_WORKER;
}
/* ---- geometría de palabras (TSV de Tesseract o texto de pdf.js) ---- */
function carPalabrasTsv(tsv){
 const out=[];
 for(const l of String(tsv||'').split(/\r?\n/)){
  const c=l.split('\t');if(c[0]!=='5')continue;
  const t=c.slice(11).join(' ').trim();if(!t)continue;
  const conf=+c[10];if(!(conf>=0))continue;
  out.push({t,x:+c[6],y:+c[7],w:+c[8],h:+c[9]||14,conf});
 }
 return out;
}
function carLineas(words){
 const ws=(words||[]).slice().sort((a,b)=>a.y-b.y||a.x-b.x);
 if(!ws.length)return [];
 const hs=ws.map(w=>w.h||12).filter(h=>h>0).sort((a,b)=>a-b);const med=hs[Math.floor(hs.length/2)]||16;
 const tol=Math.max(6,med*0.55);const lineas=[];
 for(const w of ws){
  const h=w.h||med,cy=w.y+h/2;
  let l=null,best=tol+1;
  for(const L of lineas){const d=Math.abs(L.cy-cy);if(d<best){best=d;l=L}}
  if(!l){l={cy,ws:[],y:w.y,b:w.y+h};lineas.push(l)}
  l.ws.push(w);l.y=Math.min(l.y,w.y);l.b=Math.max(l.b,w.y+h);l.cy=(l.cy*(l.ws.length-1)+cy)/l.ws.length;
 }
 lineas.forEach(l=>l.ws.sort((a,b)=>a.x-b.x));
 lineas.sort((a,b)=>a.cy-b.cy);
 return lineas;
}
const CAR_COL_RE={fecha:/^fecha/,desc:/descrip|glosa|detalle|concepto/,doc:/^(docto|documento|n[°ºo]?\s*doc|nro)/,cargo:/^cargo|^cheque|^giro|^debito/,abono:/^abono|^deposit|^credito/,monto:/^(monto|importe|valor)\b/,saldo:/^saldo/};
function carColumnas(lineas){
 const head=lineas.find(l=>{const tx=l.ws.map(w=>carNorm(w.t));return tx.some(t=>/^fecha$/.test(t))&&tx.some(t=>/descrip|detalle|glosa/.test(t))});
 if(!head)return null;
 const hs=head.ws.map(w=>w.h||20).sort((a,b)=>a-b);const med=hs[Math.floor(hs.length/2)]||20;
 const tol=Math.max(30,med*2.2);
 const expans=lineas.filter(l=>l!==head&&Math.abs(l.cy-head.cy)<=tol).sort((a,b)=>Math.abs(a.cy-head.cy)-Math.abs(b.cy-head.cy));
 const anchors={};
 for(const [k,re] of Object.entries(CAR_COL_RE)){
  let w=head.ws.find(w=>re.test(carNorm(w.t)));
  if(!w)for(const l of expans){w=l.ws.find(w=>re.test(carNorm(w.t)));if(w)break}
  if(w)anchors[k]=w;
 }
 if(!anchors.fecha||!anchors.desc)return null;
 if(!anchors.cargo&&!anchors.abono&&!anchors.monto)return null;
 const orden=Object.keys(anchors).sort((a,b)=>anchors[a].x-anchors[b].x);
 const bounds=[];for(let i=0;i<orden.length-1;i++)bounds.push((anchors[orden[i]].x+anchors[orden[i+1]].x)/2);
 const nums=orden.filter(k=>k==='cargo'||k==='abono'||k==='monto'||k==='saldo');
 // Los montos van alineados a la derecha dentro de su columna (ej. Scotiabank: "$ -9.000" termina
 // más cerca del borde derecho de Cargos que del inicio de Abonos). Para textos se usa el centro.
 const colDe=w=>{const txt=String(w.t||'').trim();
  const esMonto=/^\$|^[-+]/.test(txt)||/\d[.,]\d/.test(txt);
  if(esMonto&&nums.length){const wr=w.x+(w.w||0);let best=nums[0],bd=1e9;for(const k of nums){const a=anchors[k];const d=Math.abs(wr-(a.x+(a.w||0)));if(d<bd){bd=d;best=k}}return best}
  const cx=w.x+(w.w||0)/2;let i=0;while(i<bounds.length&&cx>bounds[i])i++;return orden[i]};
 const std={fecha:'Fecha',desc:'Descripción',doc:'Documento',cargo:'Cargos',abono:'Abonos',monto:'Monto',saldo:'Saldo'};
 return {lineas,head,anchors,orden,colDe,std};
}
/* ---- resumen de la cartola a partir de las líneas con etiquetas y valores ---- */
function carResumenDeLineas(lineas){
 for(let i=0;i<lineas.length;i++){
  const tx=lineas[i].ws.map(w=>({w,n:carNorm(w.t)}));
  const haySaldo=tx.some(x=>/^saldo\b/.test(x.n)&&/anterior|inicial|actual|final/.test(x.n))||(tx.some(x=>x.n==='saldo')&&tx.some(x=>/anterior|inicial/.test(x.n)));
  if(!haySaldo)continue;
  const labels=[];
  for(let k=0;k<tx.length;k++){
   const n=tx[k].n;
   if(/^saldo\b/.test(n)&&/anterior|inicial/.test(n))labels.push({k:'saldoInicial',x:tx[k].w.x});
   else if(/^saldo\b/.test(n)&&/actual|final/.test(n))labels.push({k:'saldoFinal',x:tx[k].w.x});
   else if(n==='saldo'&&tx[k+1]){
    if(/anterior|inicial/.test(tx[k+1].n))labels.push({k:'saldoInicial',x:tx[k].w.x});
    else if(/actual|final/.test(tx[k+1].n))labels.push({k:'saldoFinal',x:tx[k].w.x});
   }else if(/deposito/.test(n)&&labels.every(x=>x.k!=='totalAbonos'))labels.push({k:'totalAbonos',x:tx[k].w.x});
   else if(/^cargos?\b/.test(n)&&labels.every(x=>x.k!=='totalCargos'))labels.push({k:'totalCargos',x:tx[k].w.x});
  }
  if(!labels.length)continue;
  let vals=null;
  for(let j=i;j<Math.min(lineas.length,i+4);j++){
   const nums=lineas[j].ws.filter(w=>carNum(w.t)!=null&&carNum(w.t)!==0).map(w=>({v:carNum(w.t),x:w.x+(w.w||0)/2}));
   if(nums.length>=2){vals=nums;break}
  }
  if(!vals)continue;
  const out={};
  for(const lb of labels){let best=null,bd=1e9;for(const v of vals){const d=Math.abs(v.x-lb.x);if(d<bd){bd=d;best=v}}if(best&&bd<500)out[lb.k]=best.v}
  if(out.saldoInicial!=null||out.saldoFinal!=null)return out;
 }
 return null;
}
/* ---- OCR ---- */
async function carRenderPdfPagina(page){
 const vp0=page.getViewport({scale:1});
 const escala=Math.min(3.6,Math.max(2.5,2800/Math.max(vp0.width,vp0.height)));
 const vp=page.getViewport({scale:escala});
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 await page.render({canvasContext:ctx,viewport:vp,canvas}).promise;
 return canvas;
}
function carLimpiarPagina(canvas){
 const w=canvas.width,h=canvas.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 let img;try{img=ctx.getImageData(0,0,w,h)}catch(e){return}
 const d=img.data;
 for(let i=0;i<d.length;i+=4){const g=(d[i]*30+d[i+1]*59+d[i+2]*11)/100;const v=g<175?0:255;d[i]=d[i+1]=d[i+2]=v}
 for(let x=0;x<w;x++){let y=0;while(y<h){if(d[(y*w+x)*4]===0){let y2=y;while(y2<h&&d[(y2*w+x)*4]===0)y2++;if(y2-y>=140)for(let k=y;k<y2;k++){const j=(k*w+x)*4;d[j]=d[j+1]=d[j+2]=255}y=y2}else y++}}
 for(let y=0;y<h;y++){const base=y*w*4;let x=0;while(x<w){if(d[base+x*4]===0){let x2=x;while(x2<w&&d[base+x2*4]===0)x2++;if(x2-x>=140)for(let k=x;k<x2;k++){const j=base+k*4;d[j]=d[j+1]=d[j+2]=255}x=x2}else x++}}
 ctx.putImageData(img,0,0);
}
function carCeldaCanvas(canvas,x,y,w,h){
 w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
 try{ctx.drawImage(canvas,x,y,w,h,0,0,w,h)}catch(e){return null}
 let tinta=0;try{const d=ctx.getImageData(0,0,w,h).data;for(let i=0;i<d.length;i+=4)if(d[i]<128)tinta++}catch(e){}
 return {canvas:c,tinta};
}
async function carOcrPagina(canvas,avisar,pagina,total){
 const worker=await carOcrWorker(avisar);
 avisar&&avisar(`Aplicando OCR a la página ${pagina}${total>1?'/'+total:''} (puede demorar)…`);
 await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});
 const {data}=await worker.recognize(canvas,{},{tsv:true,text:true});
 const words=carPalabrasTsv(data.tsv||'');
 if(!words.length)return null;
 const lineas=carLineas(words);
 const geo=carColumnas(lineas);
 if(!geo)return {rows:null,error:'ocr'};
 const resumen=carResumenDeLineas(lineas);
 const rows=[];
 for(const l of lineas){if(l.cy>=geo.head.cy-(geo.head.b-geo.head.y)*0.5)break;rows.push([l.ws.map(w=>w.t).join(' ')])}
 rows.push(geo.orden.map(c=>geo.std[c]));
 const numCols=geo.orden.filter(c=>['cargo','abono','monto','saldo'].includes(c));
 const movLineas=[];
 let tras=false;
 for(const l of lineas){
  if(!tras){if(l.cy>geo.head.b-2)tras=true;else continue}
  const txt=carNorm(l.ws.map(w=>w.t).join(' '));
  if(!txt)continue;
  if(/^(resumen del|total\b|desde feb|inferese|informese|mail\.|este documento|solicitud)/.test(txt))break;
  movLineas.push(l);
 }
 if(movLineas.length&&numCols.length){
  try{
   await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789.,-'});
   for(const l of movLineas){
    const cells={};
    for(const w of l.ws){const c=geo.colDe(w);cells[c]=(cells[c]?cells[c]+' ':'')+w.t}
    carAjustarFila(cells);
    const y0=Math.max(0,l.y-4),y1=Math.min(canvas.height,l.b+4);
    for(const c of numCols){
     const i=geo.orden.indexOf(c);const ax=geo.anchors[c].x;
     const x0=Math.max(2,ax-45);const x1=i<geo.orden.length-1?Math.min(canvas.width-2,geo.anchors[geo.orden[i+1]].x-18):canvas.width-2;
     if(x1-x0<12)continue;
     const cell=carCeldaCanvas(canvas,x0,y0,x1-x0,y1-y0);
     if(!cell||cell.tinta<6){cells[c]='';continue}
     try{const r=await worker.recognize(cell.canvas,{},{text:true});const t=String((r&&r.data&&r.data.text)||'').replace(/\s+/g,'').replace(/[^\d.,\-]/g,'');cells[c]=t}
     catch(e){}
    }
    rows.push(geo.orden.map(c=>cells[c]||''));
   }
  }finally{
   try{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''})}catch(e){}
  }
 }
 return {rows,resumen,meta:carMetaDeLineas(lineas)};
}
/* Pasa a la descripción lo que el OCR pegó en la celda de fecha (ej. "05/NOV TEF") y saca cuenta/empresa del encabezado. */
function carAjustarFila(cells){
 const fx=cells.fecha||'';
 const m=fx.match(/^(\d{1,2}\s*[\/\-.]?\s*[a-záéíóú]{3,}(?:\s*[\/\-.]?\s*\d{2,4})?)\s+(.+)$/i);
 if(m){cells.fecha=m[1];cells.desc=(m[2]+' '+(cells.desc||'')).trim()}
}
function carMetaDeLineas(lineas){
 const meta={cuenta:'',empresa:''};
 const txt=lineas.map(l=>l.ws.map(w=>w.t).join(' '));
 for(const t of txt){
  if(meta.empresa)break;
  const m=t.match(/^(?:sr\s*\(?a?\)?|señor(?:a)?|estimado(?:a)?)\s*:?\s+(.+)$/i);
  if(m&&m[1].trim().length>2)meta.empresa=m[1].trim();
 }
 for(let i=0;i<txt.length&&!meta.cuenta;i++){
  if(!/(^|\b)(cta|cuenta)\b/i.test(carNorm(txt[i])))continue;
  for(let j=i+1;j<Math.min(txt.length,i+3)&&!meta.cuenta;j++){
   const w=lineas[j].ws.find(w=>/^\d[\d\-\.]{5,}$/.test(w.t));
   if(w)meta.cuenta=w.t;
  }
 }
 return meta;
}
function carPalabrasPdf(items){
 const out=[];
 for(const it of items){
  const s=String(it.str||'').trim();if(!s)continue;
  const tr=it.transform||[1,0,0,1,0,0];
  out.push({t:s,x:tr[4],y:-tr[5],w:it.width||s.length*4,h:Math.abs(tr[3])||10});
 }
 return out;
}
/* ---- OCR de texto libre para PDFs sin capa de texto (facturas escaneadas, boletas) ---- */
async function carPdfOcrTexto(u8,avisar,maxPaginas){
 let pdfjs;
 try{pdfjs=await carPdfLib()}catch(e){throw new Error('No se pudo cargar el lector de PDF.')}
 let doc;
 try{doc=await pdfjs.getDocument({data:u8.slice()}).promise}
 catch(e){
  if(e&&(e.name==='PasswordException'||/password/i.test(e.message||'')))throw new Error('El PDF está protegido con contraseña.');
  throw new Error('No se pudo abrir el PDF.');
 }
 try{
  const total=Math.min(doc.numPages||1,maxPaginas||4);
  const worker=await carOcrWorker(avisar);
  try{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''})}catch(e){}
  let texto='';
  for(let n=1;n<=total;n++){
   avisar&&avisar(`Aplicando OCR: página ${n} de ${total}…`);
   const page=await doc.getPage(n);
   const canvas=await carRenderPdfPagina(page);
   const r=await worker.recognize(canvas,{},{text:true});
   texto+=String((r&&r.data&&r.data.text)||'')+'\n';
  }
  return {texto,paginas:total};
 }finally{try{await doc.destroy()}catch(e){}}
}
/* ---- lectura de una cartola en PDF: texto si lo trae, OCR si es imagen/vector ---- */
async function carPdfLeer(u8,nombre,avisar){
 nombre=nombre||'';
 const latin=new TextDecoder('latin1').decode(u8);
 if(/\/Encrypt/.test(latin))return{ok:false,origen:'pdf',archivo:nombre,error:'El PDF está protegido con contraseña: la app no puede leerlo. Descarga la cartola en Excel o CSV, o pídele al banco el archivo sin clave.'};
 let pdfjs;
 try{pdfjs=await carPdfLib()}catch(e){return{ok:false,origen:'pdf',archivo:nombre,error:'No se pudo cargar el lector de PDF. Revisa tu conexión e inténtalo de nuevo.'}}
 let doc;
 try{doc=await pdfjs.getDocument({data:u8.slice()}).promise}
 catch(e){
  if(e&&(e.name==='PasswordException'||/password/i.test(e.message||'')))return{ok:false,origen:'pdf',archivo:nombre,error:'El PDF está protegido con contraseña: la app no puede leerlo. Descarga la cartola en Excel o CSV, o pídele al banco el archivo sin clave.'};
  return{ok:false,origen:'pdf',archivo:nombre,error:'No se pudo abrir el PDF: '+(e&&e.message?e.message:'archivo dañado')+'.'};
 }
 try{
  const paginas=Math.min(doc.numPages||1,6);let final=null;
  for(let n=1;n<=paginas;n++){
   avisar&&avisar(`Leyendo el PDF: página ${n} de ${paginas}…`);
   const page=await doc.getPage(n);
   const tc=await page.getTextContent();
   const items=(tc.items||[]).filter(it=>it.str&&it.str.trim());
   let res=null;
   if(items.length>=25&&!tc.items.every(it=>!it.str||!it.str.trim())){
    const words=carPalabrasPdf(items);
    const lineas=carLineas(words);
    const geo=carColumnas(lineas);
    if(geo){
     const rows=[];
     for(const l of lineas){if(l.cy>=geo.head.cy-(geo.head.b-geo.head.y)*0.5)break;rows.push([l.ws.map(w=>w.t).join(' ')])}
     rows.push(geo.orden.map(c=>geo.std[c]));
     for(const l of lineas){
      if(l.cy<=geo.head.b-2)continue;
      const txt=carNorm(l.ws.map(w=>w.t).join(' '));
      if(/^(resumen del|total\b|inferese|informese|mail\.|solicitud)/.test(txt))break;
      const cells={};for(const w of l.ws){const c=geo.colDe(w);cells[c]=(cells[c]?cells[c]+' ':'')+w.t}
      carAjustarFila(cells);
      rows.push(geo.orden.map(c=>cells[c]||''));
     }
     const ment=carMetaDeLineas(lineas);
     const meta={origen:'pdf',archivo:nombre+(paginas>1?' · pág. '+n:''),cuenta:ment.cuenta,empresa:ment.empresa};
     const rr=carResumenDeLineas(lineas);if(rr)meta.resumen=rr;
     res=carParseFilas(rows,meta);if(res.ok)res.formato='PDF digital · '+res.formato;
    }
   }
   if(!res||!res.ok){
    const canvas=await carRenderPdfPagina(page);
    carLimpiarPagina(canvas);
    const ocr=await carOcrPagina(canvas,avisar,n,paginas);
    if(ocr&&ocr.rows&&ocr.rows.length){
     const meta={origen:'pdf',archivo:nombre+(paginas>1?' · pág. '+n:''),resumen:ocr.resumen||null,cuenta:(ocr.meta||{}).cuenta||'',empresa:(ocr.meta||{}).empresa||''};
     res=carParseFilas(ocr.rows,meta);if(res.ok)res.formato='PDF con OCR · '+res.formato;
    }else res={ok:false,error:'No se pudo leer la tabla de movimientos del PDF con OCR.'};
   }
   if(res&&res.ok){
    if(!final)final=res;
    else{
     for(const m of res.movs){if(!final.movs.some(x=>x.fecha===m.fecha&&x.monto===m.monto&&carNorm(x.desc)===carNorm(m.desc)))final.movs.push(m)}
     if(final.saldoFinal==null&&res.saldoFinal!=null)final.saldoFinal=res.saldoFinal;
     final.avisos=(final.avisos||[]).concat((res.avisos||[]).filter(a=>!(final.avisos||[]).includes(a)));
    }
   }else if(!final&&res&&res.error&&n===1)final=res;
  }
  if(final&&final.ok){
   const extra='';
   if(paginas>1)final.archivo=nombre;
   if(extra)final.avisos.push(extra);
   return final;
  }
  return final&&!final.ok?final:{ok:false,origen:'pdf',archivo:nombre,error:'No se pudo leer la cartola del PDF. Prueba con una copia más nítida o descarga la cartola en Excel o CSV.'};
 }finally{try{await doc.destroy()}catch(e){}}
}
