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
