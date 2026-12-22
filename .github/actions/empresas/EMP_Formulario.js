/**
 * 🏢 Empresas — LA MISMA ventanita en todas las hojas del grupo (la copia cada despliegue, junto con la lista de
 * empresas, desde .github/actions/empresas/: este archivo NO se edita en cada proyecto).
 *
 * Menú 🏢 Empresas → ➕ Agregar o cambiar empresa: RUC, usuario y clave SOL, credencial del SIRE, nombre corto,
 * qué descargar y desde qué mes, UNA sola vez. La ventanita lo manda (cerrado con una llave que solo conocen las
 * hojas y GitHub) a la hoja central (🏦 Bancos), que llama al robot «🏢 Empresas»: este prueba la clave en SUNAT,
 * agrega la empresa a la lista cifrada (todas las hojas se reinstalan con ella), guarda las claves en GitHub
 * (SUNAT_CLAVES y el Environment de la empresa, de respaldo) y pone al día la copia de las hojas que la usan.
 * Al revés también: si usted cambia una clave en GitHub, cada hora (o con «🔄 Traer cambios de GitHub ahora») el robot
 * iguala la lista y el Environment (vale el cambio más reciente) y la ventanita lo muestra.
 * Las claves nunca quedan en una celda ni en el registro de GitHub. Si algo falla, la hoja sigue igual.
 */
function EMP_conf_() { return (typeof EMP_CONF_ !== 'undefined' && EMP_CONF_) || {}; }
function EMP_soyCentral_() { return typeof BK_empAtender_ === 'function'; }   // la hoja de 🏦 Bancos atiende los pedidos

/** Una línea en onOpen de cada hoja: agrega el menú (y en Vouchers completa su pestaña 🏢 Empresas). Nunca falla. */
function EMP_menu_() {
  try {
    SpreadsheetApp.getUi().createMenu('🏢 Empresas')
      .addItem('➕ Agregar o cambiar empresa', 'EMP_abrir')
      .addItem('🔄 Traer cambios de GitHub ahora', 'EMP_menuTraer')
      .addSeparator()
      .addItem('🔑 Claves de IA (una vez, para todas las hojas)', 'EMP_iaAbrir')
      .addToUi();
  } catch (e) { /* sin interfaz (activador) */ }
  try { EMP_pestanaVouchers_(); } catch (e2) { /* no traba */ }
}

/** Vouchers: su pestaña «🏢 Empresas» (Empresa | RUC) recibe sola las empresas de la lista que le falten. */
function EMP_pestanaVouchers_() {
  if (EMP_conf_().proyecto !== 'vouchers' || typeof EMPRESAS_PRIVADAS_ === 'undefined') return;
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('🏢 Empresas');
  if (!h || h.getLastRow() < 1) return;
  var t = h.getRange(1, 1, 1, 2).getValues()[0];
  if (String(t[0]).trim() !== 'Empresa' || String(t[1]).trim() !== 'RUC') return;
  var hay = {};
  if (h.getLastRow() > 1) h.getRange(2, 2, h.getLastRow() - 1, 1).getValues().forEach(function (r) { hay[String(r[0]).replace(/\D/g, '')] = 1; });
  var nuevas = (EMPRESAS_PRIVADAS_.empresas || []).filter(function (e) { return e.activo !== false && /^\d{11}$/.test(String(e.ruc)) && !hay[String(e.ruc)]; })
    .map(function (e) { return [String(e.corto || e.nombre || e.ruc), String(e.ruc)]; });
  if (nuevas.length) h.getRange(h.getLastRow() + 1, 1, nuevas.length, 2).setNumberFormat('@').setValues(nuevas);
}

function EMP_abrir() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(EMP_html_()).setTitle('🏢 Empresas'));
}

function EMP_menuTraer() {
  var ui = SpreadsheetApp.getUi();
  try {
    EMP_llamar_({ accion: 'revisar' });
    ui.alert('🔄 Pedido enviado: en 2 a 5 minutos el robot compara GitHub con la lista, iguala lo que cambió y pone al día la ventanita.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

/* ------------------------------------------------------------ lo que usa la ventanita */

/** Empresas de la lista (sin claves) + lo que GitHub tiene de cada una (tapado) + si la ventanita está lista. */
function EMP_datos() {
  var l = (typeof EMPRESAS_PRIVADAS_ === 'undefined' ? [] : (EMPRESAS_PRIVADAS_.empresas || [])).filter(function (e) { return /^\d{11}$/.test(String(e.ruc)); })
    .map(function (e) { return { ruc: String(e.ruc), nombre: String(e.nombre || ''), corto: String(e.corto || ''), tipo: String(e.tipo || 'ambos'), activo: e.activo !== false, periodo: String(e.periodo || '') }; });
  var c = EMP_conf_(), r = { empresas: l, info: {}, listo: !!(c.k && (EMP_soyCentral_() || c.hub)), aviso: '' };
  if (!c.k) r.aviso = 'Falta instalar la ventanita en esta hoja (se hace sola en su próximo despliegue).';
  else if (!r.listo) r.aviso = 'La ventanita se activa sola cuando el robot «🏢 Empresas» corra por primera vez (ábrala en la hoja 🏦 Bancos).';
  if (r.listo) { try { var x = EMP_llamar_({ accion: 'info' }); r.info = x.info || {}; r.token = x.token; r.ultima = x.ultima || ''; } catch (e) { r.aviso = '⚠️ ' + e.message; } }
  return r;
}

/** Guardar (alta o cambio) o desactivar / activar. f = {ruc, usuario, clave, cid, csec, corto, tipo, periodo, accion}. Devuelve {id}. */
function EMP_guardar(f) {
  f = f || {};
  var ruc = String(f.ruc || '').replace(/\D/g, '');
  if (ruc.length !== 11) throw new Error('El RUC debe tener 11 números.');
  var existe = (typeof EMPRESAS_PRIVADAS_ === 'undefined' ? [] : (EMPRESAS_PRIVADAS_.empresas || [])).some(function (e) { return String(e.ruc) === ruc; });
  var acc = /^(baja|alta_activa)$/.test(f.accion) ? f.accion : 'guardar';
  if (acc === 'guardar' && !existe && (!f.usuario || !f.clave)) throw new Error('Para una empresa nueva escriba el usuario y la clave SOL.');
  if ((f.usuario && !f.clave) || (!f.usuario && f.clave)) throw new Error('Escriba el usuario Y la clave SOL (o deje los dos vacíos para no cambiarlos).');
  if ((f.cid && !f.csec) || (!f.cid && f.csec)) throw new Error('La credencial del SIRE lleva los dos datos: client id y client secret.');
  var per = String(f.periodo || '').replace(/\D/g, '');
  if (per && !/^20\d{2}(0[1-9]|1[0-2])$/.test(per)) throw new Error('«Desde el mes» va como 2027-01 (o vacío).');
  var p = { accion: acc, ruc: ruc, usuario: String(f.usuario || '').trim().toUpperCase(), clave: String(f.clave || ''), cid: String(f.cid || '').trim(),
            csec: String(f.csec || '').trim(), corto: String(f.corto || '').trim().slice(0, 60), tipo: /^(compra|venta|ambos)$/.test(f.tipo) ? f.tipo : 'ambos', periodo: per,
            desde: SpreadsheetApp.getActiveSpreadsheet().getName().slice(0, 40) };
  return EMP_llamar_({ accion: 'pedido', p: p });
}

function EMP_estado(id) { return EMP_llamar_({ accion: 'estado', id: String(id || '') }); }

/* ------------------------------------------------------------ hablar con la hoja central (cerrado con la llave) */

function EMP_llamar_(o) {
  if (EMP_soyCentral_()) return BK_empAtender_(o);
  var c = EMP_conf_();
  if (!c.k) throw new Error('Falta instalar la ventanita en esta hoja (se hace sola en su próximo despliegue).');
  if (!c.hub) throw new Error('La ventanita aún no está activa en esta hoja: úsela en la hoja 🏦 Bancos (se activa en todas cuando el robot corra la primera vez).');
  var r = UrlFetchApp.fetch(c.hub, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ accion: 'emp', sobre: EMP_sellar_(o) }) });
  var t = r.getContentText(), j;
  try { j = JSON.parse(t); } catch (e) { throw new Error('La hoja central no respondió bien (HTTP ' + r.getResponseCode() + ').'); }
  if (!j.ok) throw new Error(j.error || 'la hoja central no aceptó el pedido');
  return j;
}

function EMP_hex_(b) { return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function EMP_hmac_(msg, k) { return Utilities.computeHmacSha256Signature(msg, k); }

/** Cierra un objeto con la llave: «nonce.datos.firma». Nadie sin la llave lo puede leer ni cambiar. */
function EMP_sellar_(obj, k) {
  k = k || EMP_conf_().k;
  if (!k) throw new Error('falta la llave de la ventanita');
  obj = JSON.parse(JSON.stringify(obj)); obj._t = Date.now();
  var n = EMP_hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now())).slice(0, 32);
  var p = Utilities.newBlob(JSON.stringify(obj)).getBytes(), c = [], blk = null;
  for (var i = 0; i < p.length; i++) { if (i % 32 === 0) blk = EMP_hmac_(n + ':' + (i / 32), k); c.push(p[i] ^ blk[i % 32]); }
  var b64 = Utilities.base64Encode(c);
  return n + '.' + b64 + '.' + EMP_hex_(EMP_hmac_('tag:' + n + ':' + b64, k));
}

/** Abre un sobre (y comprueba la firma y que sea reciente: máx. maxMin minutos). Si no vale, error. */
function EMP_abrirSobre_(s, k, maxMin) {
  k = k || EMP_conf_().k;
  var x = String(s || '').split('.');
  if (!k || x.length !== 3 || !/^[0-9a-f]{32}$/.test(x[0])) throw new Error('sobre inválido');
  if (EMP_hex_(EMP_hmac_('tag:' + x[0] + ':' + x[1], k)) !== x[2]) throw new Error('firma incorrecta');
  var c = Utilities.base64Decode(x[1]), p = [], blk = null;
  for (var i = 0; i < c.length; i++) { if (i % 32 === 0) blk = EMP_hmac_(x[0] + ':' + (i / 32), k); p.push(c[i] ^ blk[i % 32]); }
  var o = JSON.parse(Utilities.newBlob(p).getDataAsString('UTF-8'));
  if (maxMin !== 0 && Math.abs(Date.now() - Number(o._t || 0)) > (maxMin || 15) * 60000) throw new Error('sobre vencido');
  return o;
}

/* ------------------------------------------------------------ la ventanita */

function EMP_html_() {
  return '<!DOCTYPE html><html><head><base target="_top"><style>' +
    'body{font:13px Arial,sans-serif;color:#0F172A;margin:0;padding:10px}h3{margin:0 0 6px;font-size:15px;color:#12355b}' +
    'label{display:block;margin:9px 0 3px;color:#475569;font-size:12px}input,select{width:100%;padding:7px;box-sizing:border-box;border:1px solid #CBD5E1;border-radius:6px;font-size:13px}' +
    '.fila{display:flex;gap:6px}.fila>div{flex:1}.nota{color:#64748B;font-size:11px;margin-top:3px}.caja{background:#F1F5F9;border-radius:8px;padding:8px;margin:8px 0;font-size:12px;line-height:1.5}' +
    'button{margin-top:12px;padding:9px 14px;border:0;border-radius:6px;background:#1F3A5F;color:#fff;cursor:pointer;font-size:13px}button.gris{background:#94A3B8}button:disabled{opacity:.5}' +
    '#pasos div{padding:3px 0}#aviso{color:#B45309;margin:6px 0}.ok{color:#15803D}.mal{color:#B91C1C}' +
    '</style></head><body>' +
    '<h3>➕ Agregar o cambiar empresa</h3><div id="aviso"></div>' +
    '<label>Empresa</label><select id="sel" onchange="elegir()"><option value="">➕ Nueva empresa</option></select>' +
    '<div id="info" class="caja" style="display:none"></div>' +
    '<label>RUC</label><input id="ruc" maxlength="11" inputmode="numeric" placeholder="20xxxxxxxxx">' +
    '<div class="fila"><div><label>Usuario SOL</label><input id="usuario" autocomplete="off"></div><div><label>Clave SOL</label><input id="clave" type="password" autocomplete="new-password"></div></div>' +
    '<div class="nota" id="notaClave">Al cambiar una empresa: deje usuario y clave vacíos si no cambian.</div>' +
    '<label>Credencial del SIRE (si la tiene)</label><div class="fila"><div><input id="cid" placeholder="client id" autocomplete="off"></div><div><input id="csec" type="password" placeholder="client secret" autocomplete="new-password"></div></div>' +
    '<label>Nombre corto (como quiere verla en las hojas)</label><input id="corto" maxlength="60">' +
    '<div class="fila"><div><label>Descargar de SUNAT</label><select id="tipo"><option value="ambos">compras y ventas</option><option value="compra">solo compras</option><option value="venta">solo ventas</option></select></div>' +
    '<div><label>Desde el mes</label><input id="periodo" placeholder="2027-01"></div></div>' +
    '<div class="nota">La razón social no se escribe: la trae SUNAT.</div>' +
    '<button id="bGuardar" onclick="guardar()">💾 Guardar</button> <button id="bBaja" class="gris" style="display:none" onclick="baja()">⏸️ Desactivar</button>' +
    '<div id="pasos" class="caja" style="display:none"></div>' +
    '<script>' +
    'var D=null,T=null;' +
    'function $(i){return document.getElementById(i)}' +
    'function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}' +
    'function cargar(){google.script.run.withSuccessHandler(function(d){D=d;$("aviso").textContent=d.aviso||(d.token===false?"⚠️ Falta el permiso de GitHub para guardar claves (EMPRESAS_TOKEN): vea 📖 Ayuda.":"");' +
    'var s=$("sel");d.empresas.forEach(function(e){var o=document.createElement("option");o.value=e.ruc;o.textContent=(e.activo?"":"⏸️ ")+(e.corto||e.nombre)+" · "+e.ruc;s.appendChild(o)});' +
    'if(!d.listo){$("bGuardar").disabled=true}}).withFailureHandler(function(e){$("aviso").textContent="⚠️ "+e.message}).EMP_datos()}' +
    'function elegir(){var r=$("sel").value,e=null;(D.empresas||[]).forEach(function(x){if(x.ruc===r)e=x});["usuario","clave","cid","csec"].forEach(function(i){$(i).value=""});' +
    'if(!e){$("ruc").value="";$("ruc").disabled=false;$("corto").value="";$("periodo").value="";$("info").style.display="none";$("bBaja").style.display="none";return}' +
    '$("ruc").value=e.ruc;$("ruc").disabled=true;$("corto").value=e.corto||"";$("tipo").value=e.tipo||"ambos";$("periodo").value=e.periodo?e.periodo.slice(0,4)+"-"+e.periodo.slice(4):"";' +
    'var i=(D.info||{})[e.ruc]||{};$("info").innerHTML="<b>"+esc(e.nombre)+"</b><br>Usuario SOL: "+esc(i.usuario||"—")+" · Clave: "+esc(i.clave||"—")+"<br>SIRE: "+(i.sire?"✅ tiene credencial":"— sin credencial")+' +
    '(i.cambio?"<br>Último cambio: "+esc(i.cambio)+(i.donde?" ("+esc(i.donde)+")":""):"")+(i.distinto?"<br>⚠️ "+esc(i.distinto):"")+(D.ultima?"<br><span style=\\"color:#64748B\\">Revisado en GitHub: "+esc(D.ultima)+"</span>":"");' +
    '$("info").style.display="block";$("bBaja").style.display="inline-block";$("bBaja").textContent=e.activo?"⏸️ Desactivar":"▶️ Volver a activar"}' +
    'function datos(acc){return{accion:acc,ruc:$("ruc").value,usuario:$("usuario").value,clave:$("clave").value,cid:$("cid").value,csec:$("csec").value,corto:$("corto").value,tipo:$("tipo").value,periodo:$("periodo").value}}' +
    'function enviar(f){$("bGuardar").disabled=true;$("bBaja").disabled=true;$("pasos").style.display="block";$("pasos").innerHTML="<div>⏳ Enviando…</div>";' +
    'google.script.run.withSuccessHandler(function(r){["clave","csec"].forEach(function(i){$(i).value=""});seguir(r.id)}).withFailureHandler(function(e){$("pasos").innerHTML="<div class=mal>❌ "+esc(e.message)+"</div>";$("bGuardar").disabled=false;$("bBaja").disabled=false}).EMP_guardar(f)}' +
    'function guardar(){enviar(datos("guardar"))}' +
    'function baja(){var r=$("sel").value,e=null;(D.empresas||[]).forEach(function(x){if(x.ruc===r)e=x});if(!e)return;if(!confirm(e.activo?"¿Desactivar "+(e.corto||e.nombre)+"? Los robots la saltan; sus datos y claves se quedan.":"¿Volver a activarla?"))return;enviar(datos(e.activo?"baja":"alta_activa"))}' +
    'function seguir(id){var n=0;function mira(){google.script.run.withSuccessHandler(function(s){$("pasos").innerHTML=(s.pasos||[]).map(function(p){return "<div class="+(p.ok===false?"mal":p.ok?"ok":"")+">"+esc(p.t)+"</div>"}).join("")||"<div>⏳ Esperando al robot…</div>";' +
    'if(s.fin||++n>400){$("bGuardar").disabled=false;$("bBaja").disabled=false;if(s.fin)$("pasos").innerHTML+="<div style=\\"margin-top:6px\\">"+(s.bien?"✅ Listo. Las hojas se ponen al día solas en unos minutos.":"Terminó con avisos (arriba).")+"</div>";return}T=setTimeout(mira,5000)}).withFailureHandler(function(){T=setTimeout(mira,8000)}).EMP_estado(id)}mira()}' +
    'cargar();' +
    '</script></body></html>';
}
