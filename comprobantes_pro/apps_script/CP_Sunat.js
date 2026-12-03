/**
 * 📒 Comprobantes Pro — CP_Sunat.js: permisos (tokens) de SUNAT desde la hoja, con las claves guardadas en Propiedades.
 * Lo usan la prueba de claves y el motor ⚙️ Apps Script. Los tokens se guardan en caché unos minutos.
 */

var CP_SEG_ = 'https://api-seguridad.sunat.gob.pe/v1';
var CP_SCOPES_ = {
  sire: 'https://api-sire.sunat.gob.pe',
  cpe: 'https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe/consultaxml',
  validez: 'https://api.sunat.gob.pe/v1/contribuyente/contribuyentes'
};

/** tipo: sire | cpe | validez → token de acceso (lanza error claro si SUNAT no acepta las claves). */
function CP_tokenSunat_(ruc, tipo) {
  var cache = CacheService.getScriptCache(), k = 'CP_TK_' + tipo + '_' + ruc, t = cache.get(k);
  if (t) return t;
  var c = CP_cred_(ruc);
  if (!c) throw new Error('faltan las claves SUNAT de esta empresa');
  var u = String(c.u).replace(/\s+/g, '').toUpperCase();
  if (u.indexOf(ruc) === 0 && u.length > 11) u = u.slice(11);
  var datos = { grant_type: 'password', scope: CP_SCOPES_[tipo], client_id: c.id, client_secret: c.s, username: ruc + u, password: c.c };
  var ultimo = '';
  for (var i = 1; i <= 4; i++) {
    var r = UrlFetchApp.fetch(CP_SEG_ + '/clientessol/' + c.id + '/oauth2/token/', { method: 'post', payload: datos, muteHttpExceptions: true });
    var code = r.getResponseCode();
    if (code === 200) {
      var j = JSON.parse(r.getContentText());
      cache.put(k, j.access_token, Math.max(60, Math.min(21000, (+j.expires_in || 3600) - 120)));
      return j.access_token;
    }
    ultimo = 'HTTP ' + code;
    if (code === 400 || code === 401) {
      var txt = r.getContentText();
      throw new Error('SUNAT no aceptó las claves (' + ultimo + (/invalid_client/.test(txt) ? ': client_id o client_secret' : /invalid_grant|usuario|clave/i.test(txt) ? ': usuario o clave SOL' : '') + ')');
    }
    Utilities.sleep(1500 * i);
  }
  throw new Error('SUNAT no respondió al pedir permiso (' + ultimo + ')');
}

/* ============================================================ credencial de validación (Consulta Integrada) */

/** Token de la Consulta Integrada: credencial de API propia (client_credentials). Una sola sirve para validar los
 *  comprobantes de todas las empresas. */
function CP_tokenValidez_(cred, probar) {
  var cache = CacheService.getScriptCache(), k = 'CP_TKV_' + String(cred.id).slice(0, 12), t = probar ? null : cache.get(k);
  if (t) return t;
  var r = UrlFetchApp.fetch(CP_SEG_ + '/clientesextranet/' + encodeURIComponent(cred.id) + '/oauth2/token/', { method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'client_credentials', scope: CP_SCOPES_.validez, client_id: cred.id, client_secret: cred.s } });
  if (r.getResponseCode() !== 200) throw new Error('SUNAT no aceptó la credencial (HTTP ' + r.getResponseCode() + ')');
  var d = JSON.parse(r.getContentText());
  if (!d.access_token) throw new Error('SUNAT no devolvió el permiso');
  cache.put(k, d.access_token, Math.max(60, Math.min(3000, Number(d.expires_in || 3600) - 300)));
  return d.access_token;
}

function CP_menuValidezCred() {
  var c = CP_json_('CP_VALIDEZ', null);
  var html = '<style>body{font:13px Arial;padding:8px;color:#0F172A}label{display:block;margin:8px 0 3px;color:#64748B;font-size:12px}' +
    'input{width:100%;padding:7px;box-sizing:border-box;border:1px solid #CBD5E1;border-radius:6px}button{margin-top:12px;padding:8px 14px;border:0;border-radius:6px;background:#1F3A5F;color:#fff;cursor:pointer}' +
    'p{color:#475569;font-size:12px;margin:0 0 6px}</style>' +
    '<p>Sirve para la columna ✔ Validez SUNAT (¿existe, aceptado, anulado? · RUC activo y habido). Se crea en SUNAT SOL → Empresas → ' +
    'Credenciales de API SUNAT (API «Consulta Integrada de Comprobantes de Pago»). Es la misma que usa la verificación de liquidaciones de la hoja SIRE. ' +
    'Una sola sirve para todas las empresas. ' + (c ? '<b>Ya hay una guardada</b> (RUC ' + CP_esc_(c.ruc) + '); escriba otra para cambiarla.' : '') + '</p>' +
    '<label>RUC de la empresa dueña de la credencial</label><input id=r maxlength=11>' +
    '<label>client_id</label><input id=i><label>client_secret</label><input id=s type=password>' +
    '<button onclick="this.disabled=true;google.script.run.withSuccessHandler(function(t){document.body.innerHTML=t}).withFailureHandler(function(e){document.body.innerHTML=\'❌ \'+e.message})' +
    '.CP_dlgValidezCred({ruc:document.getElementById(\'r\').value,id:document.getElementById(\'i\').value,s:document.getElementById(\'s\').value})">Probar y guardar</button>' +
    (c ? ' <button style="background:#94A3B8" onclick="google.script.run.withSuccessHandler(function(t){document.body.innerHTML=t}).CP_dlgValidezCred(null)">Quitar</button>' : '');
  CP_html_(html, '🔑 Credencial de validación', 470, 380);
}

function CP_dlgValidezCred(o) {
  if (!o) { CP_props_().deleteProperty('CP_VALIDEZ'); CP_log_('🔑 Validación', '', 'credencial quitada'); return '<div style="font:14px Arial;padding:16px">Credencial quitada: no se validará en SUNAT.</div>'; }
  o = { ruc: String(o.ruc || '').replace(/\D/g, ''), id: String(o.id || '').trim(), s: String(o.s || '').trim() };
  if (o.ruc.length !== 11 || !o.id || !o.s) throw new Error('Faltan datos: RUC (11 dígitos), client_id y client_secret.');
  CP_tokenValidez_(o, true);   // se prueba antes de guardar
  CP_guardarJson_('CP_VALIDEZ', o);
  CP_log_('🔑 Validación', '', 'credencial de Consulta Integrada guardada y probada');
  return '<div style="font:14px Arial;padding:16px">✅ SUNAT aceptó la credencial. Desde la próxima descarga se llena ✔ Validez SUNAT ' +
    '(para un mes ya bajado: ✔️ Validar → Revalidar en SUNAT un mes).</div>';
}
