/* Partida Doble · Descarga de archivos CSV. */
/* ============ CSV / descargas ============ */
async function bajarCSV(nombre,rows){
 const txt='﻿'+rows.map(r=>r.map(c=>{c=c==null?'':String(c);return /[;"\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(';')).join('\r\n');
 await saveFile(nombre,txt)}
const nomArchivo=(base,ext)=>`${base}_${rutClean((emp()||{}).rut)||'empresa'}_${S.mes?S.anio+'-'+pad(S.mes):S.anio}.${ext||'csv'}`;
const PDFS=new Set(['diario','mayor','compras','ventas','honorarios','honPagar','cobrar','pagar','balance','eeff','ccostos','f29','remu']);const NOCSV=new Set(['eeff']);
const csvBtn=(what,lbl)=>canDl()?`${NOCSV.has(what)?'':`<button class="btn sm" data-act="csv" data-what="${what}">${lbl||'CSV'}</button><button class="btn sm" data-act="xlsx" data-what="${what}">${lbl?lbl.replace(/^CSV/,'Excel'):'Excel'}</button>`}${PDFS.has(what)?`<button class="btn sm" data-act="pdf" data-what="${what}">PDF</button>`:''}`:'';const expBtns=csvBtn;
/* ============ Excel (.xlsx) sin librerías externas ============ */
/* Un .xlsx es un ZIP con XML. Se arma sin compresión (método 0) y con cadenas en línea;
   Excel, LibreOffice y WPS lo abren igual. Los números van como números para que sumen. */
const XLSX_CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32u8(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=XLSX_CRC[(c^u8[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zipArmar(archivos){const enc=new TextEncoder();const partes=[],central=[];let off=0;const d=new Date();
 const t=((d.getHours()&31)<<11)|((d.getMinutes()&63)<<5)|((d.getSeconds()>>1)&31);
 const dt=(((d.getFullYear()-1980)&127)<<9)|(((d.getMonth()+1)&15)<<5)|(d.getDate()&31);
 for(const [name,txt] of archivos){const nb=enc.encode(name);const data=typeof txt==='string'?enc.encode(txt):txt;const crc=crc32u8(data);
  const lh=new Uint8Array(30+nb.length),lv=new DataView(lh.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,t,true);lv.setUint16(12,dt,true);
  lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,nb.length,true);lh.set(nb,30);
  partes.push(lh,data);
  const ch=new Uint8Array(46+nb.length),cv=new DataView(ch.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,t,true);cv.setUint16(14,dt,true);
  cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,nb.length,true);cv.setUint32(42,off,true);ch.set(nb,46);
  central.push(ch);off+=30+nb.length+data.length}
 const cdSize=central.reduce((a,x)=>a+x.length,0);const out=new Uint8Array(off+cdSize+22);let p=0;
 for(const x of partes){out.set(x,p);p+=x.length}for(const x of central){out.set(x,p);p+=x.length}
 const eo=new DataView(out.buffer);eo.setUint32(p,0x06054b50,true);eo.setUint16(p+8,archivos.length,true);eo.setUint16(p+10,archivos.length,true);eo.setUint32(p+12,cdSize,true);eo.setUint32(p+16,off,true);
 return out}
const xmlEsc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
const xlCol=i=>{let s='';i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
const xlNum=v=>typeof v==='number'?isFinite(v):(typeof v==='string'&&/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v.trim())&&Math.abs(Number(v))<1e15);
function xlsxBytes(rows,hoja){const nom=(String(hoja||'Datos').replace(/[\[\]\\\/\?\*:]/g,' ').trim().slice(0,31))||'Datos';
 let sx='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
 (rows||[]).forEach((row,ri)=>{const r=ri+1;sx+=`<row r="${r}">`;(row||[]).forEach((v,ci)=>{if(v==null||v==='')return;const ref=xlCol(ci)+r;
  if(xlNum(v))sx+=`<c r="${ref}"><v>${Number(v)}</v></c>`;else sx+=`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`});sx+='</row>'});
 sx+='</sheetData></worksheet>';
 const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
 const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+xmlEsc(nom)+'" sheetId="1" r:id="rId1"/></sheets></workbook>';
 const wbr='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
 return zipArmar([['[Content_Types].xml',ct],['_rels/.rels',rels],['xl/workbook.xml',wb],['xl/_rels/workbook.xml.rels',wbr],['xl/worksheets/sheet1.xml',sx]])}
async function bajarXLSX(nombre,rows,hoja){const nom=/\.xlsx$/i.test(nombre)?nombre:nombre.replace(/\.csv$/i,'')+'.xlsx';
 await saveFile(nom,xlsxBytes(rows,hoja||nom.replace(/\.xlsx$/i,'').replace(/[_-]+/g,' ')))}


