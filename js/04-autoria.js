/* Partida Doble · Autoría de registros: quién creó y modificó cada documento. */
/* ============ Autoría ============ */
const NEED=new Set();
const quien=id=>{if(!id)return'';NEED.add(id);return S.names[id]||(id===S.uid?'Tú':'Otro usuario')}
/* Nombre del usuario actual, para firmar la bitácora en el momento del cambio. */
const nombreActual=()=>{const n=(S.names&&S.names[S.uid])||'';return n||S.email||''};
function sello(prev){const now=new Date().toISOString();const o={};const cp=prev&&prev.creadoPor!==undefined?prev.creadoPor:S.uid;const cr=prev&&prev.creado?prev.creado:now;
 if(cp)o.creadoPor=cp;o.creado=cr;if(S.uid)o.modPor=S.uid;o.mod=now;return o}
function autorTxt(x){if(!x||!x.creado)return'';const c=x.creadoPor?quien(x.creadoPor):'';let t=c?`Registró ${esc(c)} el ${fd(x.creado.slice(0,10))}`:`Registrado el ${fd(x.creado.slice(0,10))}`;
 if(x.mod&&(x.mod.slice(0,16)!==x.creado.slice(0,16)))t+=` · modificó ${x.modPor?esc(quien(x.modPor)):'—'} el ${fd(x.mod.slice(0,10))}`;return t}
const horaCorta=iso=>{const d=new Date(iso);return isNaN(d)?'':`${pad(d.getHours())}:${pad(d.getMinutes())}`};
/* Autoría para la pantalla de corregir comprobante: quién lo registró y quién lo corrigió (con hora). */
function autorEditorHTML(x){if(!x||!x.creado)return x&&x.id?'<div class="note" style="margin-bottom:10px;font-size:12.5px" id="ed-autor"><span class="muted">Sin registro de autoría: este comprobante se guardó antes de que la app registrara quién lo hizo. Al guardarlo ahora quedará a tu nombre.</span></div>':'';const f=iso=>`${fd(iso.slice(0,10))} ${horaCorta(iso)}`.trim();
 const c=x.creadoPor?quien(x.creadoPor):'';const mod=x.mod&&(x.mod.slice(0,16)!==x.creado.slice(0,16));
 const cre=`Registrado por: ${c?`<b>${esc(c)}</b>`:'usuario no registrado'} <span class="muted">· ${f(x.creado)}</span>`;
 const cor=mod?`Corregido por: <b>${esc(x.modPor?quien(x.modPor):'—')}</b> <span class="muted">· ${f(x.mod)}</span>`:'<span class="muted">Sin correcciones posteriores</span>';
 return `<div class="note" style="margin-bottom:10px;font-size:12.5px" id="ed-autor">${cre}<br>${cor}</div>`}
async function resolverNombres(){if(!S.user||!NEED.size)return;const ids=[...NEED];try{const ps=await S.user.profiles(ids);let ch=false;for(const id of ids){const n=(ps[id]&&ps[id].name)||'';if(n&&S.names[id]!==n){S.names[id]=n;ch=true}}if(ch)render()}catch(e){}}
function soloDueno(){if(S.owner)return true;toast('Solo el dueño de la empresa puede hacer esto.','err');return false}
/* Permiso separado de Remuneraciones: el dueño siempre lo tiene; los demás según el permiso del miembro. */
function permRemu(){if(S.backend!=='supabase'||!S.rol||S.rol==='dueno')return true;return S.remuOk!==false}
function sinPermRemu(){if(permRemu())return false;toast('Tu usuario no tiene permiso para Remuneraciones. Pídele al dueño que lo active en Administración → Usuarios.','err');return true}

