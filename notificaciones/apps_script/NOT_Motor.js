/**
 * ⚙️ Notificaciones · Grupo — NOT_Motor.js: motor de descarga del Buzón SOLO con Apps Script (sin GitHub).
 *
 * Es OPCIONAL: Config → «Motor de descarga» = GitHub (como siempre) o Apps Script.
 * Hace lo mismo que el robot de GitHub (notificaciones/scripts/descargar_buzon.py):
 *   1) entra a SOL con usuario y clave (menú clásico, solo cookies, sin navegador);
 *   2) abre el Buzón Electrónico (ww1.sunat.gob.pe/ol-ti-itvisornoti) y lee la lista de notificaciones y mensajes;
 *   3) de cada notificación nueva baja el DOCUMENTO (la Orden de Pago, Resolución, Carta…) y lo guarda en Drive;
 *   4) guarda la lista en «_Datos» (NOT_webLista_, igual que lo que manda el robot) y al final rehace las pestañas.
 * Trabaja por tramos de 4,5 minutos (Google corta a los 6): lo que falta sigue solo al minuto siguiente.
 * Si la hoja no logra entrar a SUNAT, 🛟 pide esas empresas a GitHub (respaldo): nada se traba.
 *
 * Claves SOL: menú 📬 Notificaciones → 🔑 Traer claves SOL desde GitHub (robot «Claves SOL a la hoja», llave de un
 * solo uso); se guardan en las propiedades del script. Deshacer: Config → GitHub y 🗝️ Borrar claves SOL guardadas.
 * Abrir el documento de una notificación en SUNAT la marca como leída (igual que el robot y que abrirla a mano).
 */

var NOT_SOL_ = {
  sec: 'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc857746a/oauth2',
  orig: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/AutenticaMenuInternet.htm',
  state: 'rO0ABXNyABFqYXZhLnV0aWwuSGFzaE1hcAUH2sHDFmDRAwACRgAKbG9hZEZhY3RvckkACXRocmVzaG9sZHhwP0AAAAAAAAx3CAAAABAAAAADdAADZXhlcHQABnBhcmFtc3QASyomKiYvY2wtdGktaXRtZW51L01lbnVJbnRlcm5ldC5odG0mYjY0ZDI2YThiNWFmMDkxOTIzYjIzYjY0MDdhMWMxZGI0MWU3MzNhNnQABGV4ZWNweA==',
  menu: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
  visor: 'https://ww1.sunat.gob.pe/ol-ti-itvisornoti/visor',
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
};
var NOT_MOTOR_TOPE_MS_ = 270000;   // 4,5 min por tramo
var NOT_REVISION_ = '3';           // igual que el robot: 3 = solo el DOCUMENTO del cuerpo del mensaje
var NOT_CLASES_ = [
  [/ejecuci[oó]n coactiva/i, 'Resolución de Ejecución Coactiva'], [/orden(es)? de pago/i, 'Orden de Pago'],
  [/resoluci[oó]n de determinaci[oó]n/i, 'Resolución de Determinación'], [/resoluci[oó]n de multa/i, 'Resolución de Multa'],
  [/conclusi[oó]n/i, 'Resolución de Conclusión'], [/fraccionamiento|aplazamiento/i, 'Fraccionamiento'], [/requerimiento/i, 'Requerimiento'],
  [/esquela/i, 'Esquela'], [/carta/i, 'Carta'], [/embargo|retenci[oó]n bancaria/i, 'Embargo'], [/devoluci[oó]n/i, 'Devolución'],
  [/compensaci[oó]n/i, 'Compensación'], [/error material/i, 'Error material'], [/resoluci[oó]n/i, 'Otra resolución']
];

/* ============================================================ ¿qué motor? y claves */

function NOT_motorAS_(cfg) { return /apps|script|hoja|gs/i.test(String((cfg && cfg.motor) || '')); }

function NOT_solCred_(ruc) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('NOT_SOL_' + ruc) || 'null'); } catch (e) { return null; } }
function NOT_solRucs_() {
  return Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(function (k) { return /^NOT_SOL_\d{11}$/.test(k); }).map(function (k) { return k.slice(8); });
}
/** doPost (accion 'claves', con llave): guarda las claves que manda el robot «Claves SOL a la hoja». */
function NOT_webClaves_(d) {
  var p = PropertiesService.getScriptProperties(), n = 0;
  (d.claves || []).forEach(function (x) {
    if (!/^\d{11}$/.test(String(x.ruc || '')) || !x.u || !x.c) return;
    p.setProperty('NOT_SOL_' + x.ruc, JSON.stringify({ u: String(x.u).trim(), c: String(x.c) }));
    n++;
  });
  try { var l = NOT_llaves_(); delete l[d.llave]; p.setProperty('NOT_LLAVES', JSON.stringify(l)); } catch (e) {}
  return { ok: true, guardadas: n };
}
function NOT_pedirClaves_(cfg) {
  var p = NOT_api_(cfg, '/actions/workflows/claves-sol-a-hoja.yml/dispatches');
  p.method = 'post';
  p.contentType = 'application/json';
  var w = NOT_nuevaLlave_();
  p.payload = JSON.stringify({ ref: cfg.rama, inputs: { destino: w.destino, llave: w.llave } });
  var r = UrlFetchApp.fetch(p.url, p);
  if (r.getResponseCode() !== 204) throw new Error('GitHub respondió HTTP ' + r.getResponseCode() + ' (el token necesita permiso "Actions: Read and write").');
}
function NOT_menuTraerClaves() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('🔑 Traer claves SOL desde GitHub', 'Un robot de GitHub enviará a esta hoja (conexión segura, llave de un solo uso) el usuario y la clave SOL ' +
    'de cada empresa, para usar el motor ⚙️ Apps Script. Se guardan en las propiedades del script (no se ven en la hoja).\n\n¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  try { NOT_pedirClaves_(NOT_leerConfig_()); ui.alert('✅ Pedido enviado. En 1 a 2 minutos las claves quedan guardadas.'); } catch (e) { ui.alert('❌ ' + e.message); }
}
function NOT_menuBorrarClaves() {
  var ui = SpreadsheetApp.getUi(), rucs = NOT_solRucs_();
  if (!rucs.length) { ui.alert('No hay claves SOL guardadas en esta hoja.'); return; }
  if (ui.alert('🗝️ Borrar claves SOL guardadas', 'Se borran las claves de ' + rucs.length + ' empresa(s) de esta hoja (en GitHub siguen igual).\n\n¿Borrar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var p = PropertiesService.getScriptProperties();
  rucs.forEach(function (r) { p.deleteProperty('NOT_SOL_' + r); });
  ui.alert('✅ Claves borradas.');
}

/* ============================================================ sesión SOL con cookies */

/** Sesión con cookies por dominio y ruta y redirecciones seguidas a mano. pedir() → {st, txt, loc, url, bytes}. */
function NOT_Sesion_() {
  var jar = {}, self = { ultima: '' };
  var partir = function (u) { var m = String(u).match(/^https?:\/\/([^\/?#]+)([^?#]*)/); return { host: m ? m[1].toLowerCase() : '', path: (m && m[2]) || '/' }; };
  var guardar = function (u, r) {
    var h = r.getAllHeaders()['Set-Cookie'] || r.getAllHeaders()['set-cookie'];
    if (!h) return;
    var p = partir(u);
    (Array.isArray(h) ? h : [h]).forEach(function (x) {
      var s = String(x), kv = s.split(';')[0], i = kv.indexOf('=');
      if (i <= 0) return;
      var dom = ((s.match(/;\s*domain=\.?([^;]+)/i) || [])[1] || p.host).toLowerCase().trim();
      var ruta = ((s.match(/;\s*path=([^;]+)/i) || [])[1] || '/').trim();
      var k = dom + '|' + ruta + '|' + kv.slice(0, i).trim();
      if (/max-age=0\b|expires=thu, 01 jan 1970/i.test(s)) delete jar[k]; else jar[k] = kv.slice(i + 1);
    });
  };
  var cookies = function (u) {
    var p = partir(u), out = [];
    Object.keys(jar).forEach(function (k) {
      var a = k.split('|'), d = a[0], ruta = a[1];
      if (!(p.host === d || p.host.slice(-(d.length + 1)) === '.' + d)) return;
      if (p.path.indexOf(ruta) !== 0 || (ruta.slice(-1) !== '/' && p.path.length > ruta.length && p.path.charAt(ruta.length) !== '/')) return;
      out.push(a.slice(2).join('|') + '=' + jar[k]);
    });
    return out.join('; ');
  };
  self.pedir = function (u, datos, cab, seguir) {
    var r, metodo = datos != null ? 'post' : 'get';
    for (var i = 0; i < 10; i++) {
      var h = { 'User-Agent': NOT_SOL_.ua, Cookie: cookies(u) };
      Object.keys(cab || {}).forEach(function (k) { if (k !== 'Content-Type') h[k] = cab[k]; });
      var op = { method: metodo, followRedirects: false, muteHttpExceptions: true, headers: h };
      if (metodo === 'post') { op.payload = datos; if (cab && cab['Content-Type']) op.contentType = cab['Content-Type']; }
      if (String(u).length > 2000) throw new Error('dirección demasiado larga para Apps Script (' + String(u).length + ' caracteres)');
      var intentos = 0;
      while (true) {
        try { r = UrlFetchApp.fetch(u, op); break; } catch (e) {
          if (++intentos >= 3) throw new Error('SUNAT no respondió en ' + String(u).replace(/^https?:\/\/([^\/?#]+)([^?#]*).*/, '$1$2').replace(/\d{6,}/g, '#') + ' (' + String(e.message).slice(0, 80) + ')');
          Utilities.sleep(3000 * intentos);
        }
      }
      guardar(u, r);
      self.ultima = u;
      if (self.traza) self.traza.push(r.getResponseCode() + ' ' + String(u).replace(/^https?:\/\/([^\/?#]+)([^?#]*).*/, '$1$2').replace(/\d{6,}/g, '#').slice(0, 70));
      var loc = r.getAllHeaders()['Location'] || r.getAllHeaders()['location'], st = r.getResponseCode();
      if (!(st >= 300 && st < 400 && loc) || seguir === false) {
        return { st: st, loc: loc ? String(loc) : '', url: u, resp: r, get txt() { return r.getContentText('UTF-8'); } };
      }
      var p = partir(u);
      u = /^https?:/.test(loc) ? loc : 'https://' + p.host + (String(loc).charAt(0) === '/' ? '' : '/') + loc;
      metodo = 'get'; datos = null;
    }
    return { st: r.getResponseCode(), loc: '', url: u, resp: r, get txt() { return r.getContentText('UTF-8'); } };
  };
  return self;
}

/** Entra a SOL y abre el Buzón. Devuelve {s, h (cabeceras), sistema, etiquetas}. */
function NOT_buzonAbrir_(ruc, cred, traza) {
  var S = NOT_SOL_, s = NOT_Sesion_();
  if (traza) s.traza = traza;
  s.pedir(S.sec + '/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl=' + S.orig + '&state=' + S.state);
  var r = s.pedir(S.sec + '/j_security_check', { tipo: '2', dni: '', custom_ruc: ruc, j_username: cred.u, j_password: cred.c, captcha: '', originalUrl: S.orig, state: S.state });
  if (String(r.txt).indexOf('Men') < 0) throw new Error('SOL no aceptó el ingreso (revise usuario y clave SOL)');
  s.pedir(S.menu, { action: 'prevApp' });
  var m0 = s.pedir(S.menu + '?action=buzon&s=ww1'), master = m0.txt;
  if (s.ultima.indexOf('visornoti') < 0) throw new Error('no se pudo abrir el Buzón Electrónico (HTTP ' + m0.st + ')');
  var h = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01', Referer: s.ultima };
  var tok = master.match(/name="meta-token" content="([^"]+)"/);
  if (tok) h['X-CSRF-TOKEN'] = tok[1];
  var sis = master.match(/id="idSistema"[^>]*value="([^"]*)"/) || master.match(/value="([^"]*)"[^>]*id="idSistema"/);
  var etiquetas = {}, le = master.match(/listEtiquetas\s*=\s*(\[[\s\S]*?\]);/);
  if (le) { try { JSON.parse(le[1]).forEach(function (e) { etiquetas[String(e.codEtiqueta)] = NOT_arreglar_(e.descEtiqueta); }); } catch (e) {} }
  var re = /id=['"]Etiq_(\w+)['"][^>]*name=['"]([^'"]+)['"]/g, x;
  while ((x = re.exec(master))) if (!etiquetas[x[1]]) etiquetas[x[1]] = NOT_arreglar_(x[2]);
  return { s: s, h: h, sistema: sis ? sis[1] : '1', etiquetas: etiquetas, ruc: ruc };
}

function NOT_arreglar_(s) {
  s = String(s == null ? '' : s).replace(/&oacute;/g, 'ó').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/&Ntilde;/g, 'Ñ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  if (/Ã|Â/.test(s)) { try { s = Utilities.newBlob(s.split('').map(function (c) { return c.charCodeAt(0) & 255; })).getDataAsString('UTF-8'); } catch (e) {} }
  return s.replace(/\s+/g, ' ').trim();
}
function NOT_clase_(asunto) { for (var i = 0; i < NOT_CLASES_.length; i++) if (NOT_CLASES_[i][0].test(asunto)) return NOT_CLASES_[i][1]; return 'Otro'; }
function NOT_docDe_(asunto) { var m = String(asunto).match(/N[°º]?\s*[:.]?\s*([0-9][0-9A-Z\-]{5,})/i); return m ? m[1] : ''; }
function NOT_fechaClave_(s) { var m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + m[2] + m[1] : ''; }
function NOT_nombreArchivo_(s) { return String(s).replace(/[^\w.\-]+/g, '_').slice(0, 80); }

/** Lista del buzón (de la más reciente a la más antigua). Se corta en «desde» (aaaammdd) o en la 1.ª página ya conocida. */
function NOT_buzonLista_(bz, tipo, desde, conocidos) {
  var filas = [], pagina = 1, total = 1;
  while (pagina <= total) {
    var r = bz.s.pedir(NOT_SOL_.visor + '/listNotiMenPag?tipoMsj=' + tipo + '&codCarpeta=00&codEtiqueta=&page=' + pagina + '&des_asunto=&codMensaje=&tipoOrden=NADA', null, bz.h);
    var d; try { d = JSON.parse(r.txt); } catch (e) { throw new Error('el Buzón no devolvió la lista (HTTP ' + r.st + ')'); }
    total = parseInt(d.total, 10) || 1;
    var rows = d.rows || [];
    if (desde) {
      var dentro = rows.filter(function (x) { return (NOT_fechaClave_(x.fecPublica) || '99999999') >= desde; });
      filas = filas.concat(dentro);
      if (dentro.length < rows.length) break;
    } else filas = filas.concat(rows);
    if (conocidos && rows.length && rows.every(function (x) { return conocidos[String(x.codMensaje)]; })) break;
    pagina++;
    Utilities.sleep(300);
  }
  return filas;
}

/** Los «Documento» que trae el cuerpo de una notificación: [{id, nombre, anexo, sistema, cod}]. */
function NOT_buzonAdjuntos_(bz, cod, tipo) {
  var r = bz.s.pedir(NOT_SOL_.visor + '/obtenerDetalleNotiMen?codigoMensaje=' + cod + '&tipoMsj=' + tipo, null, bz.h), d;
  try { d = JSON.parse(r.txt); } catch (e) { throw new Error('SUNAT no devolvió el detalle (HTTP ' + r.st + ')'); }
  var sistema = String(d.sistema || bz.sistema), lista = [];
  [d.msjMensaje || '', d.url || ''].forEach(function (texto) {
    var re = /\{[^{}]*"id_archivo"[^{}]*\}/g, m, t = String(texto).replace(/&quot;/g, '"');
    while ((m = re.exec(t))) {
      var j; try { j = JSON.parse(m[0]); } catch (e) { continue; }
      var ida = String(j.id_archivo || '');
      if (!/^\d+$/.test(ida) || lista.some(function (x) { return x.id === ida; })) continue;
      var num = NOT_arreglar_(j.numeroDoc || j.numero || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_').slice(0, 40).replace(/^_+|_+$/g, '');
      lista.push({ id: ida, nombre: 'documento' + (num ? '_' + num : '') + '.pdf', anexo: (parseInt(j.id_anexo, 10) || 0) ? 1 : 0, sistema: String(j.sistema || sistema), cod: cod });
    }
  });
  return lista;
}

/** Baja un archivo del buzón → {bytes, ext} o {motivo}. Prueba las mismas formas que el robot. */
function NOT_buzonBajar_(bz, a) {
  var sistemas = [a.sistema, bz.sistema].filter(function (x, i, l) { return x && l.indexOf(x) === i; }), formas = [], motivo = '';
  sistemas.forEach(function (si) { [a.anexo, 1 - a.anexo].forEach(function (an) { formas.push([NOT_SOL_.visor + '/bajarArchivo/' + a.id + '/' + an + '/' + si + '/' + bz.ruc, null]); }); });
  sistemas.forEach(function (si) { formas.push([NOT_SOL_.visor + '/bajarArchivo', { accion: 'archivo', idMensaje: a.cod, idArchivo: a.id, sistema: si }]); });
  for (var i = 0; i < formas.length; i++) {
    var r = bz.s.pedir(formas[i][0], formas[i][1], { Referer: bz.h.Referer });
    var b = r.resp.getBlob().getBytes();
    if (r.st !== 200 || !b.length) { motivo = 'HTTP ' + r.st + ', ' + b.length + ' bytes'; continue; }
    var ini = function (n) { return b.slice(0, n).map(function (x) { return x & 255; }); }, c = ini(8);
    if (c[0] === 0x25 && c[1] === 0x50 && c[2] === 0x44 && c[3] === 0x46) return { bytes: b, ext: '.pdf' };
    if (c[0] === 0x50 && c[1] === 0x4B) return { bytes: b, ext: '.zip' };
    if (c[0] === 0xFF && c[1] === 0xD8 && c[2] === 0xFF) return { bytes: b, ext: '.jpg' };
    if (c[0] === 0x89 && c[1] === 0x50 && c[2] === 0x4E && c[3] === 0x47) return { bytes: b, ext: '.png' };
    var cab = Utilities.newBlob(b.slice(0, 300)).getDataAsString('UTF-8').toLowerCase();
    if (cab.indexOf('<html') < 0 && cab.indexOf('<!doctype') < 0 && b.length > 200) return { bytes: b, ext: (a.nombre.match(/\.[a-z0-9]+$/i) || ['.bin'])[0].toLowerCase() };
    motivo = 'HTTP ' + r.st + ', respondió una página en vez del archivo';
  }
  return { motivo: motivo || 'sin respuesta' };
}

/* ============================================================ trabajo por tramos */

function NOT_motorCola_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('NOT_MOTOR_COLA') || '[]'); } catch (e) { return []; } }
function NOT_motorGuardarCola_(q) { PropertiesService.getScriptProperties().setProperty('NOT_MOTOR_COLA', JSON.stringify(q)); }

/**
 * Pone en cola la descarga con el motor Apps Script. empresa: 'todas' o RUC(s). desde: AAAAMM o dd/mm/aaaa (vacío = sin corte).
 * soloNuevas: deja de revisar en la primera página ya descargada (rápido). conPdf: baja el documento de cada notificación nueva.
 */
function NOT_motorEncolar_(cfg, empresa, conPdf, desde, soloNuevas) {
  var conClave = NOT_solRucs_();
  if (!conClave.length) throw new Error('el motor Apps Script no tiene claves SOL: menú 📬 Notificaciones → 🔑 Traer claves SOL desde GitHub');
  var todas = String(empresa || 'todas').toLowerCase() === 'todas';
  var rucs = todas ? conClave : String(empresa).split(/[,\s]+/).filter(function (r) { return /^\d{11}$/.test(r); });
  if (todas) { try { var act = NOT_listarEmpresas_(cfg).filter(function (e) { return e.activo !== false; }).map(function (e) { return e.ruc; }); if (act.length) rucs = rucs.filter(function (r) { return act.indexOf(r) >= 0; }); } catch (e) {} }
  rucs = rucs.filter(function (r) { return conClave.indexOf(r) >= 0; });
  if (!rucs.length) throw new Error('ninguna de esas empresas tiene clave SOL guardada en la hoja');
  var q = NOT_motorCola_();
  rucs.forEach(function (r) { if (!q.some(function (x) { return x.ruc === r; })) q.push({ ruc: r, desde: String(desde || ''), conPdf: !!conPdf, soloNuevas: !!soloNuevas }); });
  NOT_motorGuardarCola_(q);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'NOT_motorTrabajar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('NOT_motorTrabajar').timeBased().after(10 * 1000).create();
  return { empresas: rucs.length };
}

/** Disparador: trabaja la cola hasta 4,5 min; si falta, sigue en 1 minuto. Al terminar, rehace las pestañas. */
function NOT_motorTrabajar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'NOT_motorTrabajar') ScriptApp.deleteTrigger(t); });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { ScriptApp.newTrigger('NOT_motorTrabajar').timeBased().after(60 * 1000).create(); return; }
  var t0 = Date.now(), q, huboRespaldo = false;
  try {
    q = NOT_motorCola_();
    while (q.length && Date.now() - t0 < NOT_MOTOR_TOPE_MS_ - 60000) {
      var r = NOT_motorEmpresa_(q[0], t0);
      if (r.respaldo) {   // 🛟 no se pudo entrar a SUNAT: lo que queda se pide a GitHub en un solo pedido
        try {
          var cfgR = NOT_leerConfig_();
          NOT_despacharGithub_(cfgR, q.map(function (x) { return x.ruc; }).join(','), q[0].conPdf, q[0].desde, q[0].soloNuevas);
          PropertiesService.getScriptProperties().setProperty('NOT_MOTOR_RESPALDO', JSON.stringify({ t: Date.now(), n: q.length, motivo: r.respaldo }));
        } catch (e) { console.warn('Respaldo con GitHub: ' + e.message); }
        q = []; huboRespaldo = true; break;
      }
      q.shift();
      NOT_motorGuardarCola_(q);
    }
    NOT_motorGuardarCola_(q);
  } finally { lock.releaseLock(); }
  if (q && q.length) ScriptApp.newTrigger('NOT_motorTrabajar').timeBased().after(60 * 1000).create();
  else if (!huboRespaldo) {
    ScriptApp.getProjectTriggers().forEach(function (x) { if (x.getHandlerFunction() === 'NOT_trasDescarga') ScriptApp.deleteTrigger(x); });
    ScriptApp.newTrigger('NOT_trasDescarga').timeBased().after(60 * 1000).create();
  }
}

function NOT_motorResultado_(ruc, ok, error) {
  try {
    var p = PropertiesService.getScriptProperties(), res = JSON.parse(p.getProperty('NOT_RESULTADOS') || '{}');
    res[ruc] = { ok: !!ok, t: Date.now(), error: String(error || '').slice(0, 200), motor: 'apps' };
    p.setProperty('NOT_RESULTADOS', JSON.stringify(res));
  } catch (e) {}
}

/** Una empresa completa (notificaciones y mensajes). Devuelve {respaldo} si no se pudo entrar a SUNAT. */
function NOT_motorEmpresa_(item, t0) {
  var ruc = item.ruc, cred = NOT_solCred_(ruc), bz;
  if (!cred) { NOT_motorResultado_(ruc, false, 'sin clave SOL en la hoja'); return {}; }
  try { bz = NOT_buzonAbrir_(ruc, cred); } catch (e) {
    if (/SOL no aceptó/.test(e.message)) { NOT_motorResultado_(ruc, false, e.message); return {}; }
    return { respaldo: String(e.message).slice(0, 120) };
  }
  var desde = '', dd = String(item.desde || '').trim();
  if (/^\d{6}$/.test(dd)) desde = dd + '01';
  else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(dd)) { var p = dd.split('/'); desde = p[2] + ('0' + p[1]).slice(-2) + ('0' + p[0]).slice(-2); }
  var estado = NOT_webEstado_({ ruc: ruc }), cfg = NOT_leerConfig_(), totalPdf = 0;
  try {
    [['2', 'notificaciones', item.conPdf], ['1', 'mensajes', false]].forEach(function (t) {
      var tipo = t[0], nombre = t[1], conPdf = t[2], previo = estado[nombre] || {}, filas = [], vistos = {};
      var conocidos = null;
      if (item.soloNuevas) { conocidos = {}; Object.keys(previo).forEach(function (c) { if (String(previo[c].nota_pdf || '').indexOf('se reintenta') < 0) conocidos[c] = 1; }); }
      NOT_buzonLista_(bz, tipo, desde, conocidos).forEach(function (r) {
        var cod = String(r.codMensaje), asunto = NOT_arreglar_(r.desAsunto), ant = previo[cod] || {};
        var fila = { empresa_ruc: ruc, tipo: tipo === '2' ? 'Notificación' : 'Mensaje', codigo: cod, fecha_publicacion: r.fecPublica || '', fecha_envio: r.fecEnvio || '',
          asunto: asunto.replace(/^ASUNTO:\s*/, ''), clase: NOT_clase_(asunto), documento: NOT_docDe_(asunto),
          etiqueta: String(r.codEtiqueta) !== '00' ? (bz.etiquetas[String(r.codEtiqueta)] || '') : '', leido: String(r.indEstado) === '1' ? 'SI' : 'NO',
          urgente: r.indUrg ? 'SI' : '', destacado: r.indDesta ? 'SI' : '', remitente: r.codUsremisor || '', dependencia: r.codDepen || '',
          adjuntos: r.cantidadArchAdj || 0, archivos: ant.archivos || '', nota_pdf: ant.nota_pdf || '', revision: ant.revision || '' };
        var reintentar = String(fila.nota_pdf).indexOf('se reintenta') >= 0;
        if (conPdf && (String(fila.revision) !== NOT_REVISION_ || reintentar)) {
          var previos = String(fila.archivos).split(';').filter(function (x) { return x && x.indexOf('-documento') >= 0; });
          if (previos.length) { fila.archivos = previos.join(';'); fila.nota_pdf = ''; fila.revision = NOT_REVISION_; }
          else if (Date.now() - t0 > NOT_MOTOR_TOPE_MS_ - 40000) { fila.nota_pdf = 'Falta bajar el documento; se reintenta cada día'; }   // sin tiempo: la próxima vuelta
          else {
            var f = fila.fecha_publicacion, sub = f.length >= 10 ? f.slice(6, 10) + '/' + f.slice(3, 5) : 'sin_fecha', guardados = [], notas = [];
            try {
              NOT_buzonAdjuntos_(bz, cod, tipo).forEach(function (a) {
                var b = NOT_buzonBajar_(bz, a);
                if (!b.bytes) { notas.push(/0 bytes/.test(b.motivo) ? 'SUNAT entrega el archivo vacío (0 bytes); se reintenta cada día' : 'No se pudo bajar (' + String(b.motivo).slice(0, 80) + '); se reintenta cada día'); return; }
                var rel = ruc + '/' + sub + '/' + cod + '-' + NOT_nombreArchivo_(a.nombre);
                if (rel.toLowerCase().slice(-b.ext.length) !== b.ext) rel = rel.replace(/\.(pdf|bin)$/i, '') + b.ext;
                NOT_webArchivo_({ ruc: ruc, ruta: rel, b64: Utilities.base64Encode(b.bytes), fecha: fila.fecha_publicacion, clase: fila.clase, documento: fila.documento });
                guardados.push(rel); totalPdf++;
              });
            } catch (e) { notas.push('Error al bajar (' + String(e.message).slice(0, 80) + '); se reintenta cada día'); }
            fila.archivos = guardados.join(';');
            fila.nota_pdf = guardados.length ? '' : (notas[0] || "El mensaje no trae enlace 'Documento' en SUNAT");
            if (!notas.length) fila.revision = NOT_REVISION_;
          }
        }
        vistos[cod] = 1;
        filas.push(fila);
      });
      Object.keys(previo).forEach(function (c) {   // lo que la hoja ya tenía y esta vez no se revisó
        if (!vistos[c] && (item.soloNuevas || (desde && NOT_fechaClave_(previo[c].fecha_publicacion) < desde))) filas.push(previo[c]);
      });
      var orden = function (f) { f = String(f.fecha_publicacion || ''); return f.slice(6, 10) + f.slice(3, 5) + f.slice(0, 2) + f.slice(11); };
      filas.sort(function (a, b) { var x = orden(a), y = orden(b); return x < y ? 1 : x > y ? -1 : 0; });
      NOT_webLista_({ ruc: ruc, tipo: nombre, filas: filas });
    });
  } catch (e) { NOT_motorResultado_(ruc, false, String(e.message).slice(0, 200)); return {}; }
  NOT_motorResultado_(ruc, true, '');
  console.log('Motor Apps Script · empresa lista' + (totalPdf ? ' · documentos nuevos ' + totalPdf : ''));
  return {};
}

/* ============================================================ prueba y estado (solo miran) */

/** 🧪 Entra a SUNAT con una empresa con clave y cuenta su buzón (1.ª página). No guarda nada ni abre documentos. */
function NOT_motorProbar_(n) {
  var rucs = NOT_solRucs_();
  if (!rucs.length) return { ok: false, error: 'no hay claves SOL guardadas (🔑 Traer claves SOL desde GitHub)' };
  var ruc = rucs[Math.max(0, (parseInt(n, 10) || 1) - 1)] || rucs[0], t0 = Date.now(), traza = [];
  try {
    var bz = NOT_buzonAbrir_(ruc, NOT_solCred_(ruc), traza);
    var pag = function (tipo) { var r = bz.s.pedir(NOT_SOL_.visor + '/listNotiMenPag?tipoMsj=' + tipo + '&codCarpeta=00&codEtiqueta=&page=1&des_asunto=&codMensaje=&tipoOrden=NADA', null, bz.h); var d = JSON.parse(r.txt); return { paginas: d.total, en_la_1ra: (d.rows || []).length }; };
    return { ok: true, empresas_con_clave: rucs.length, buzon: 'abierto', notificaciones: pag('2'), mensajes: pag('1'), segundos: Math.round((Date.now() - t0) / 1000) };
  } catch (e) {
    return { ok: false, empresas_con_clave: rucs.length, error: String(e.message).slice(0, 200), traza: traza.slice(-20) };
  }
}

function NOT_motorEstado_() {
  var cfg = NOT_leerConfig_(), q = NOT_motorCola_(), resp = {}, res = {};
  try { resp = JSON.parse(PropertiesService.getScriptProperties().getProperty('NOT_MOTOR_RESPALDO') || '{}'); } catch (e) {}
  try { res = JSON.parse(PropertiesService.getScriptProperties().getProperty('NOT_RESULTADOS') || '{}'); } catch (e) {}
  var hechas = Object.keys(res).map(function (k) { return res[k]; }).filter(function (x) { return x.motor === 'apps'; });
  var datos = NOT_datosLeer_(), conPdf = datos.filter(function (o) { return o.archivos; }).length;
  return { ok: true, motor: NOT_motorAS_(cfg) ? 'Apps Script' : 'GitHub', empresas_con_clave: NOT_solRucs_().length, en_cola: q.length,
    ultima_vuelta_apps_script: hechas.length ? hechas.filter(function (x) { return x.ok; }).length + ' bien, ' + hechas.filter(function (x) { return !x.ok; }).length + ' con error' +
      (hechas.some(function (x) { return !x.ok; }) ? ' (' + hechas.filter(function (x) { return !x.ok; }).map(function (x) { return x.error; }).join(' | ').slice(0, 200) + ')' : '') +
      ' · ' + Utilities.formatDate(new Date(Math.max.apply(null, hechas.map(function (x) { return x.t; }))), 'America/Lima', 'dd/MM HH:mm') : 'todavía no',
    filas_en_datos: datos.length, con_documento: conPdf,
    trabajando: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'NOT_motorTrabajar'; }),
    ultimo_respaldo_github: resp.t ? Utilities.formatDate(new Date(resp.t), 'America/Lima', 'dd/MM HH:mm') + ' · ' + resp.n + ' empresa(s) · ' + resp.motivo : 'ninguno' };
}
