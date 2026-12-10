/**
 * ⚙️ Detracciones · Grupo — DET_Motor.js: motor de descarga SOLO con Apps Script (sin GitHub).
 *
 * Es OPCIONAL: Config → «Motor de descarga» = GitHub (como siempre) o Apps Script.
 * Hace lo mismo que el robot de GitHub (detracciones/scripts/descargar_detracciones.py, vía directa):
 *   1) entra a SOL con usuario y clave (solo cookies, sin navegador);
 *   2) entra a la Plataforma Única (menú nuevo, opción 55.2.1.1.4 «Consulta de Pago de Detracciones»);
 *   3) pide el JSON de los pagos de cada mes y lo guarda en «_Datos» (DET_webMes_, igual que lo que manda el robot);
 *   4) si Config lo pide, baja la Constancia de Depósito (HTML) de cada detracción nueva (DET_webConstancia_).
 * Trabaja por tramos de 4,5 minutos (Google corta a los 6): lo que falta sigue solo al minuto siguiente.
 * Solo LEE en SUNAT: no paga ni cambia nada. Si falla una empresa, se anota y se sigue con las demás.
 *
 * Las claves SOL: menú 🏦 Detracciones → 🔑 Traer claves SOL desde GitHub (el robot «Claves SOL a la hoja» las manda
 * con una llave de un solo uso) y se guardan en las propiedades del script (no se ven en la hoja).
 * Deshacer: Config → Motor de descarga = GitHub, y 🗝️ Borrar claves SOL guardadas.
 */

var DET_SOL_ = {
  sec: 'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc857746a/oauth2',
  orig: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/AutenticaMenuInternet.htm',
  state: 'rO0ABXNyABFqYXZhLnV0aWwuSGFzaE1hcAUH2sHDFmDRAwACRgAKbG9hZEZhY3RvckkACXRocmVzaG9sZHhwP0AAAAAAAAx3CAAAABAAAAADdAADZXhlcHQABnBhcmFtc3QASyomKiYvY2wtdGktaXRtZW51L01lbnVJbnRlcm5ldC5odG0mYjY0ZDI2YThiNWFmMDkxOTIzYjIzYjY0MDdhMWMxZGI0MWU3MzNhNnQABGV4ZWNweA==',
  menu2: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm',
  plat: 'https://e-plataformaunica.sunat.gob.pe',
  opcion: '55.2.1.1.4',
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
};
var DET_MOTOR_TOPE_MS_ = 270000;   // 4,5 min por tramo
var DET_MOTOR_DIAS_ = 30;          // «lo nuevo»: los últimos 30 días por fecha de pago
var DET_CUENTAS_ = { '1': 'Convencional', '2': 'Especial IVAP', '3': 'Ley 30737' };
var DET_TIPOS_ = { pagosIndividuales: 'Individual', pagosMasivos: 'Masivo' };

/* ============================================================ ¿qué motor? */

/** true si Config → «Motor de descarga» dice Apps Script. */
function DET_motorAS_(cfg) { return /apps|script|hoja|gs/i.test(String((cfg && cfg.motor) || '')); }

/* ============================================================ claves SOL (propiedades del script) */

function DET_solCred_(ruc) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('DET_SOL_' + ruc) || 'null'); } catch (e) { return null; }
}
function DET_solRucs_() {
  return Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(function (k) { return /^DET_SOL_\d{11}$/.test(k); })
    .map(function (k) { return k.slice(8); });
}
/** Lo llama doPost (accion 'claves', con llave): guarda las claves que manda el robot «Claves SOL a la hoja». */
function DET_webClaves_(d) {
  var p = PropertiesService.getScriptProperties(), n = 0;
  (d.claves || []).forEach(function (x) {
    if (!/^\d{11}$/.test(String(x.ruc || '')) || !x.u || !x.c) return;
    p.setProperty('DET_SOL_' + x.ruc, JSON.stringify({ u: String(x.u).trim(), c: String(x.c) }));
    n++;
  });
  try { var l = DET_llaves_(); delete l[d.llave]; p.setProperty('DET_LLAVES', JSON.stringify(l)); } catch (e) {}   // llave de un solo uso
  return { ok: true, guardadas: n };
}
/** Pide a GitHub que mande las claves SOL a esta hoja (workflow «Claves SOL a la hoja»). */
function DET_pedirClaves_(cfg) {
  var p = DET_api_(cfg, '/actions/workflows/claves-sol-a-hoja.yml/dispatches');
  p.method = 'post';
  p.contentType = 'application/json';
  var w = DET_nuevaLlave_();
  p.payload = JSON.stringify({ ref: cfg.rama, inputs: { destino: w.destino, llave: w.llave } });
  var r = UrlFetchApp.fetch(p.url, p);
  if (r.getResponseCode() !== 204) throw new Error('GitHub respondió HTTP ' + r.getResponseCode() + ' (el token necesita permiso "Actions: Read and write").');
}
function DET_menuTraerClaves() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('🔑 Traer claves SOL desde GitHub', 'Un robot de GitHub enviará a esta hoja (conexión segura, llave de un solo uso) el usuario y la clave SOL ' +
    'de cada empresa, para usar el motor ⚙️ Apps Script. Se guardan en las propiedades del script (no se ven en la hoja).\n\n¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  try { DET_pedirClaves_(DET_leerConfig_()); ui.alert('✅ Pedido enviado. En 1 a 2 minutos las claves quedan guardadas. Revíselo con 🔧 Tareas de mantenimiento → «Estado del motor Apps Script».'); }
  catch (e) { ui.alert('❌ ' + e.message); }
}
function DET_menuBorrarClaves() {
  var ui = SpreadsheetApp.getUi(), rucs = DET_solRucs_();
  if (!rucs.length) { ui.alert('No hay claves SOL guardadas en esta hoja.'); return; }
  if (ui.alert('🗝️ Borrar claves SOL guardadas', 'Se borran las claves de ' + rucs.length + ' empresa(s) de esta hoja (en GitHub siguen igual). ' +
    'El motor ⚙️ Apps Script dejará de poder descargar hasta que las vuelva a traer.\n\n¿Borrar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var p = PropertiesService.getScriptProperties();
  rucs.forEach(function (r) { p.deleteProperty('DET_SOL_' + r); });
  ui.alert('✅ Claves borradas.');
}

/* ============================================================ sesión SOL con cookies (sin navegador) */

/** Sesión con cookies por dominio y ruta, y redirecciones seguidas a mano (como el navegador). */
function DET_Sesion_() {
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
      if (p.path.indexOf(ruta) !== 0 || (ruta.slice(-1) !== '/' && p.path.length > ruta.length && p.path.charAt(ruta.length) !== '/')) return;   // como el navegador: /a no vale para /a2
      out.push(a.slice(2).join('|') + '=' + jar[k]);
    });
    return out.join('; ');
  };
  /** pedir(url, datos, cabeceras, seguir): datos = objeto (formulario) o texto (JSON). Devuelve {st, txt, loc, url}. */
  self.pedir = function (u, datos, cab, seguir) {
    var r, metodo = datos != null ? 'post' : 'get';
    for (var i = 0; i < 10; i++) {
      var h = { 'User-Agent': DET_SOL_.ua, Cookie: cookies(u) };
      Object.keys(cab || {}).forEach(function (k) { if (k !== 'Content-Type') h[k] = cab[k]; });
      var op = { method: metodo, followRedirects: false, muteHttpExceptions: true, headers: h };
      if (metodo === 'post') { op.payload = datos; if (cab && cab['Content-Type']) op.contentType = cab['Content-Type']; }
      var uPedir = u;
      if (u.length > 1900 && metodo === 'get' && u.indexOf('?') > 0) {   // Apps Script no abre direcciones tan largas: los datos van en el cuerpo
        uPedir = u.slice(0, u.indexOf('?')); op.method = 'post'; op.payload = u.slice(u.indexOf('?') + 1); op.contentType = 'application/x-www-form-urlencoded';
        self.largas = (self.largas || 0) + 1;
      }
      var intentos = 0;
      while (true) {
        try { r = UrlFetchApp.fetch(uPedir, op); break; } catch (e) {
          var donde = String(u).replace(/^https?:\/\/([^\/?#]+)([^?#]*).*/, '$1$2').replace(/\d{6,}/g, '#');   // sin datos: solo host y ruta
          if (/URL Length/i.test(e.message)) throw new Error('dirección demasiado larga para Apps Script (' + String(u).length + ' caracteres) en ' + donde);
          if (++intentos >= 3) throw new Error('SUNAT no respondió en ' + donde + ' (' + String(e.message).slice(0, 80) + ')'); Utilities.sleep(3000 * intentos);
        }
      }
      guardar(u, r);
      self.ultima = u;
      if (self.traza) self.traza.push(r.getResponseCode() + ' ' + String(uPedir).replace(/^https?:\/\/([^\/?#]+)([^?#]*).*/, '$1$2').replace(/\d{6,}/g, '#').slice(0, 70) + (uPedir !== u ? ' (largo ' + u.length + ', en el cuerpo)' : ''));
      var loc = r.getAllHeaders()['Location'] || r.getAllHeaders()['location'];
      var st = r.getResponseCode();
      if (!(st >= 300 && st < 400 && loc) || seguir === false) return { st: st, txt: r.getContentText('UTF-8'), loc: loc ? String(loc) : '', url: u };
      var p = partir(u);
      u = /^https?:/.test(loc) ? loc : 'https://' + p.host + (String(loc).charAt(0) === '/' ? '' : '/') + loc;
      metodo = 'get'; datos = null;
    }
    return { st: r.getResponseCode(), txt: r.getContentText('UTF-8'), loc: '', url: u };
  };
  return self;
}

/** Entra a SOL y a la Plataforma Única. Devuelve {s: sesión, idc: idCache}. Lanza error con un motivo claro. */
function DET_solEntrar_(ruc, cred, traza) {
  var S = DET_SOL_, s = DET_Sesion_();
  if (traza) s.traza = traza;
  var form = function (o) { return o; };
  s.pedir(S.sec + '/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl=' + S.orig + '&state=' + S.state);
  var r = s.pedir(S.sec + '/j_security_check', form({ tipo: '2', dni: '', custom_ruc: ruc, j_username: cred.u, j_password: cred.c, captcha: '', originalUrl: S.orig, state: S.state }));
  if (String(r.txt).indexOf('Men') < 0) throw new Error('SOL no aceptó el ingreso (revise usuario y clave SOL)');
  // El menú nuevo tiene su PROPIO cliente OAuth: la «armadura» dice a cuál autenticar.
  var arm = s.pedir(S.menu2 + '?pestana=*&agrupacion=*&exe=' + S.opcion).txt;
  var m = arm.match(/redirect\("([^"]+authen[^"]+)"\)/) || arm.match(/(https:\/\/api-seguridad[^"']+authen[^"']+)/);
  if (m) {
    var authen = m[1].replace(/&amp;/g, '&'), q = {};
    (authen.split('?')[1] || '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); });
    var sec = 'https://api-seguridad.sunat.gob.pe/v1/clientessol/' + q.client_id + '/oauth2';
    s.pedir(sec + '/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl=' + encodeURIComponent(q.redirect_uri || '') + '&state=' + encodeURIComponent(q.state || ''));
    s.pedir(sec + '/j_security_check', form({ tipo: '2', dni: '', custom_ruc: ruc, j_username: cred.u, j_password: cred.c, captcha: '', originalUrl: q.redirect_uri || '', state: q.state || '' }));
  }
  var tMenu = s.pedir(S.menu2 + '?pestana=*&agrupacion=*&exe=' + S.opcion).txt;
  s.pedir(S.menu2, form({ action: 'activo' }));
  s.pedir(S.menu2, form({ action: 'prevApp' }));
  var mm = tMenu.match(/\bidCache\s*=\s*["'](eyJ[A-Za-z0-9_.\-]+)["']/) || tMenu.match(/(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})/);
  var idc = mm ? mm[1] : '';
  // execute: el navegador manda el idCache en la dirección (≈2 100 caracteres) y SUNAT responde 302 → servletAcceso.
  // Apps Script no abre direcciones de más de ~2 000 caracteres, así que se prueban, en orden, formas equivalentes:
  //   1) sin idCache en la dirección (la sesión ya lo conoce);  2) con idCache en el cuerpo (POST).
  var ex = null, como = '', intentos = [
    ['sin idCache', function () { return s.pedir(S.menu2 + '?action=execute&code=' + S.opcion + '&s=ww1', null, null, false); }],
    ['idCache en el cuerpo', function () { return s.pedir(S.menu2, { action: 'execute', code: S.opcion, idCache: idc, s: 'ww1' }, null, false); }]
  ];
  for (var i = 0; i < intentos.length && !(ex && ex.loc); i++) {
    var e1 = intentos[i][1]();
    var enCuerpo = !e1.loc && (e1.txt.match(/["'](https?:\/\/e-plataformaunica[^"'\s<>]*servletAcceso[^"'\s<>]*)["']/) || e1.txt.match(/["']([^"'\s<>]*servletAcceso[^"'\s<>]*)["']/));
    if (enCuerpo) e1.loc = enCuerpo[1].replace(/&amp;/g, '&');
    if (traza) traza.push('execute ' + intentos[i][0] + ': ' + e1.st + (e1.loc ? ' → servletAcceso (' + e1.loc.length + ')' : ' · sin salida') + (enCuerpo ? ' [tomado del cuerpo]' : ''));
    if (e1.loc) { ex = e1; como = intentos[i][0]; }
  }
  // 3) Si SUNAT no dio la salida, se arma igual que la suya (se vio en GitHub: siempre tiene esta forma).
  if (!(ex && ex.loc) && idc) {
    ex = { loc: S.plat + '/servletAcceso?plataforma=web&tipoOperacion=5&idFormulario=' + S.opcion + '&recurso=/plataformaUnica&idCache=' + idc };
    como = 'salida armada';
    if (traza) traza.push('execute: se arma la salida a servletAcceso (' + ex.loc.length + ')');
  }
  if (ex && ex.loc) {
    var loc = /^https?:/.test(ex.loc) ? ex.loc : S.plat + ex.loc;
    try { var sa = s.pedir(loc);   // servletAcceso: deja la cookie de la plataforma (si es muy larga, va en el cuerpo)
      if (traza) traza.push('servletAcceso: ' + sa.st); } catch (e) { if (traza) traza.push('servletAcceso falló: ' + String(e.message).slice(0, 80)); }
    s.pedir(S.plat + '/app/recaudacion/tributaria/internet/html/carrito.html', null, { Referer: loc.length < 1500 ? loc : S.plat + '/' });
  }
  if (traza) traza.push('armadura OAuth: ' + (m ? 'sí' : 'no') + ' · idCache: ' + (idc ? 'sí (' + idc.length + ')' : 'no') + ' · forma: ' + (como || 'ninguna'));
  if (!idc || s.ultima.indexOf('plataformaunica') < 0) throw new Error('no se pudo entrar a la Plataforma Única de SUNAT');
  return { s: s, idc: idc };
}

function DET_cabPlat_(idc) {
  return { Accept: 'application/json, text/plain, */*', 'Content-Type': 'application/json; charset=utf-8',
    Referer: DET_SOL_.plat + '/app/recaudacion/tributaria/internet/html/carrito.html', 'X-Requested-With': 'XMLHttpRequest',
    idCache: idc, idFormulario: '*MENU*', lang: 'es-PE' };
}
function DET_apiBase_() { return DET_SOL_.plat + '/v1/recaudacion/tributaria/declapago/detracciones'; }

function DET_json_(txt) { try { return JSON.parse(txt); } catch (e) { throw new Error('SUNAT no devolvió datos (respuesta no JSON)'); } }

/** Pagos de un rango (dd/mm/aaaa). Lista vacía si SUNAT dice «no se encontró». */
function DET_solConsultar_(x, ini, fin, cuenta, tipo) {
  var q = 'fechaInicio=' + encodeURIComponent(ini) + '&fechaFin=' + encodeURIComponent(fin) + '&tipoCuenta=' + cuenta +
    '&tipoConsulta=' + tipo + '&periodo=&_=' + Date.now();
  var r = x.s.pedir(DET_apiBase_() + '/t/consultar?' + q, null, DET_cabPlat_(x.idc)), d = DET_json_(r.txt);
  if (String(d.cod) !== '200') {
    var msg = String(d.msg || '').slice(0, 200);
    if (/no se encontr/i.test(msg)) return [];
    throw new Error('SUNAT respondió: ' + msg);
  }
  return d.resultado || [];
}

/** Constancia de Depósito (HTML) o null. */
function DET_solConstancia_(x, numero, indice) {
  try {
    var r = x.s.pedir(DET_apiBase_() + '/e/obtenerconstancia?indice=' + indice + '&numeroConstancia=' + numero + '&_=' + Date.now(), null, DET_cabPlat_(x.idc));
    var d = DET_json_(r.txt), datos = (d.resultado || {}).constancia || {};
    if (String(d.cod) !== '200' || String(datos.numeroConstancia) !== String(numero)) return null;
    var h = x.s.pedir(DET_apiBase_() + '/t/descargarconstancia?numeroConstancia=' + numero, JSON.stringify(datos), DET_cabPlat_(x.idc)).txt;
    return h && h.indexOf(String(numero)) >= 0 ? h : null;
  } catch (e) { return null; }
}

/** Una fila de «_Datos» a partir de un registro de SUNAT (igual que fila() del robot). */
function DET_filaSunat_(r, ruc, consulta, cuenta) {
  var t = function (v) { return String(v == null ? '' : v).trim(); };
  var docAdq = t(r.num_doc_adq), rucProv = t(r.num_ruc_proveedor);
  return { empresa_ruc: ruc, rol: docAdq === ruc ? 'COMPRA' : rucProv === ruc ? 'VENTA' : 'OTRO', consulta: consulta,
    tipo_cuenta: DET_CUENTAS_[t(r.cod_tipcta || cuenta)] || t(r.cod_tipcta), num_cuenta: t(r.num_cuenta), fecha_pago: t(r.fec_pago_desc),
    periodo: t(r.per_tributario), tipo_comprobante: t(r.cod_tipcomprobante), serie: t(r.num_serie), numero: t(r.num_comprobante),
    constancia: t(r.num_constancia), ruc_proveedor: rucProv, proveedor: t(r.des_prov).replace(/\s+/g, ' '),
    tipo_doc_adquiriente: t(r.tip_doc_adq), doc_adquiriente: docAdq, adquiriente: t(r.des_adq).replace(/\s+/g, ' '),
    tipo_operacion: t(r.tip_operacion), tipo_bien: t(r.tip_bien), monto: r.mto_deposito != null ? r.mto_deposito : (r.mto_deposito_desc || ''),
    npd: t(r.num_npd), origen: t(r.origen_desc), num_presentacion: t(r.num_pres), usuario_sol: t(r.cod_usuario_sol) };
}

/* ============================================================ trabajo por tramos */

function DET_motorCola_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('DET_MOTOR_COLA') || '[]'); } catch (e) { return []; } }
function DET_motorGuardarCola_(q) { PropertiesService.getScriptProperties().setProperty('DET_MOTOR_COLA', JSON.stringify(q)); }

/**
 * Pone en cola la descarga con el motor Apps Script. empresa: 'todas' o RUC(s) separados por comas.
 * desde/hasta: AAAAMM (vacío = los últimos 30 días). Arranca en segundos con un disparador.
 */
function DET_motorEncolar_(cfg, empresa, desde, hasta) {
  var conClave = DET_solRucs_();
  if (!conClave.length) throw new Error('el motor Apps Script no tiene claves SOL: menú 🏦 Detracciones → 🔑 Traer claves SOL desde GitHub');
  var rucs = String(empresa || 'todas').toLowerCase() === 'todas' ? conClave : String(empresa).split(/[,\s]+/).filter(function (r) { return /^\d{11}$/.test(r); });
  if (String(empresa || 'todas').toLowerCase() === 'todas') {
    try { var act = DET_listarEmpresas_(cfg).filter(function (e) { return e.activo; }).map(function (e) { return e.ruc; }); if (act.length) rucs = rucs.filter(function (r) { return act.indexOf(r) >= 0; }); } catch (e) { /* sin GitHub: todas las que tienen clave */ }
  }
  var sin = rucs.filter(function (r) { return conClave.indexOf(r) < 0; });
  rucs = rucs.filter(function (r) { return conClave.indexOf(r) >= 0; });
  if (!rucs.length) throw new Error('ninguna de esas empresas tiene clave SOL guardada en la hoja');
  var q = DET_motorCola_();
  rucs.forEach(function (r) { if (!q.some(function (x) { return x.ruc === r; })) q.push({ ruc: r, desde: desde || '', hasta: hasta || '', constancias: !!cfg.bajarConstancias }); });
  DET_motorGuardarCola_(q);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'DET_motorTrabajar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('DET_motorTrabajar').timeBased().after(10 * 1000).create();
  return { empresas: rucs.length, sinClave: sin.length };
}

/** Disparador: trabaja la cola hasta 4,5 min; si falta, sigue en 1 minuto. */
function DET_motorTrabajar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'DET_motorTrabajar') ScriptApp.deleteTrigger(t); });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { ScriptApp.newTrigger('DET_motorTrabajar').timeBased().after(60 * 1000).create(); return; }
  var t0 = Date.now(), q, huboRespaldo = false;
  try {
    q = DET_motorCola_();
    while (q.length && Date.now() - t0 < DET_MOTOR_TOPE_MS_ - 60000) {
      var item = q[0];
      var r = DET_motorEmpresa_(item, t0);
      if (r.respaldo) {   // 🛟 la hoja no pudo entrar a SUNAT: todo lo que queda se pide a GitHub en UN solo pedido
        var porRango = {};
        q.forEach(function (x) { var k = (x.sigue || x.desde || '') + '|' + (x.hasta || ''); (porRango[k] = porRango[k] || []).push(x.ruc); });
        try {
          var cfgR = DET_leerConfig_();
          Object.keys(porRango).forEach(function (k) { var p = k.split('|'); DET_despacharGithub_(cfgR, porRango[k].join(','), p[0], p[1]); });
          console.log('Motor Apps Script: ' + q.length + ' empresa(s) pasadas a GitHub (' + r.respaldo + ')');
          PropertiesService.getScriptProperties().setProperty('DET_MOTOR_RESPALDO', JSON.stringify({ t: Date.now(), n: q.length, motivo: r.respaldo }));
        } catch (e) { console.warn('Respaldo con GitHub: ' + e.message); }
        q = []; huboRespaldo = true; break;
      }
      if (r.pendiente) { q[0] = r.pendiente; break; }   // se cortó por tiempo: sigue en el próximo tramo desde ese mes
      q.shift();
      DET_motorGuardarCola_(q);
    }
    DET_motorGuardarCola_(q);
  } finally { lock.releaseLock(); }
  if (q && q.length) ScriptApp.newTrigger('DET_motorTrabajar').timeBased().after(60 * 1000).create();
  else if (!huboRespaldo) {   // terminó la cola: en 1 minuto se rehacen las pestañas (y se reintentan las que fallaron)
    ScriptApp.getProjectTriggers().forEach(function (x) { if (x.getHandlerFunction() === 'DET_trasDescarga') ScriptApp.deleteTrigger(x); });
    ScriptApp.newTrigger('DET_trasDescarga').timeBased().after(60 * 1000).create();
  }
}

/** Una empresa: entra a SUNAT, recorre los meses y guarda. Devuelve {pendiente} si se acabó el tiempo. */
function DET_motorEmpresa_(item, t0) {
  var ruc = item.ruc, cred = DET_solCred_(ruc), fallidos = [], conservados = [], total = 0;
  var fin = function (ok, error) {   // como DET_webFin_, pero sin programar el rehacer (lo programa la cola al terminar)
    try {
      var res = DET_resultados_();
      res[ruc] = { ok: !!ok, t: Date.now(), error: String(error || '').slice(0, 200), conservados: conservados.slice(0, 12), fallidos: fallidos.slice(0, 12), motor: 'apps' };
      PropertiesService.getScriptProperties().setProperty('DET_RESULTADOS', JSON.stringify(res));
    } catch (e) {}
  };
  if (!cred) { fin(false, 'sin clave SOL en la hoja'); return {}; }
  var hoy = new Date(), tz = 'America/Lima', f = function (d, p) { return Utilities.formatDate(d, tz, p); };
  var inicio = null, desde = item.desde, hasta = item.hasta || f(hoy, 'yyyyMM');
  if (!desde) { inicio = new Date(hoy.getTime() - DET_MOTOR_DIAS_ * 86400000); desde = f(inicio, 'yyyyMM'); }
  if (item.sigue) desde = item.sigue;   // continúa donde quedó
  var x;
  try { x = DET_solEntrar_(ruc, cred); } catch (e) {
    if (/SOL no aceptó/.test(e.message)) { fin(false, String(e.message).slice(0, 200)); return {}; }   // clave mala: GitHub tampoco podría
    return { respaldo: String(e.message).slice(0, 120) };   // 🛟 la cola pasa esta empresa (y las demás) a GitHub
  }
  var est = DET_webEstado_({ ruc: ruc, desde: inicio ? f(inicio, 'yyyy-MM-dd') : '' });
  var enHoja = est.meses || {}, ya = {};
  (est.constancias || []).forEach(function (n) { ya[String(n)] = 1; });
  var a = +desde.slice(0, 4), m = +desde.slice(4, 6), hoyIso = f(hoy, 'yyyy-MM-dd');
  while (String(a) + ('0' + m).slice(-2) <= hasta) {
    var clave = String(a) + ('0' + m).slice(-2);
    if (Date.now() - t0 > DET_MOTOR_TOPE_MS_ - 45000) {
      return { pendiente: { ruc: ruc, desde: item.desde, hasta: item.hasta, constancias: item.constancias, sigue: clave } };
    }
    var ultimo = new Date(a, m, 0).getDate();
    var finD = clave + ('0' + ultimo).slice(-2) <= hoyIso.replace(/-/g, '') ? new Date(a, m - 1, ultimo) : hoy;
    var iniD = new Date(a, m - 1, 1);
    if (inicio && inicio > iniD) iniD = inicio;
    var parcial = iniD.getDate() > 1, ini = f(iniD, 'dd/MM/yyyy'), finTxt = f(finD, 'dd/MM/yyyy');
    var antes = +(enHoja[clave] || 0), filas = {}, individuales = [];
    var consultarMes = function () {
      filas = {}; individuales = [];
      Object.keys(DET_TIPOS_).forEach(function (tipo) {
        var res = DET_solConsultar_(x, ini, finTxt, '1', tipo);
        if (tipo === 'pagosIndividuales') individuales = res;
        res.forEach(function (r) { if (r.num_constancia) { var fi = DET_filaSunat_(r, ruc, DET_TIPOS_[tipo], '1'); filas[fi.constancia + '|' + fi.num_presentacion] = fi; } });
        Utilities.sleep(500);
      });
    };
    try {
      consultarMes();
      if (!Object.keys(filas).length && antes) { Utilities.sleep(8000); consultarMes(); }
    } catch (e) { fallidos.push(clave); m++; if (m > 12) { a++; m = 1; } continue; }
    var lista = Object.keys(filas).map(function (k) { return filas[k]; });
    if (!lista.length && antes) conservados.push(clave);
    else {
      var w = DET_webMes_({ ruc: ruc, periodo: clave, filas: lista, desde: parcial ? f(iniD, 'yyyy-MM-dd') : '' });
      if (w.conservado) conservados.push(clave);
      total += lista.length;
      if (item.constancias) {
        var porNum = {}; lista.forEach(function (fi) { porNum[fi.constancia] = fi; });
        individuales.forEach(function (r, k) {
          var num = String(r.num_constancia || '').trim();
          if (!num || ya[num] || Date.now() - t0 > DET_MOTOR_TOPE_MS_ - 40000) return;
          var html = DET_solConstancia_(x, num, k);
          if (html) { try { DET_webConstancia_({ ruc: ruc, periodo: clave, num: num, fila: porNum[num] || {}, html: html }); ya[num] = 1; } catch (e) { console.warn('Constancia: ' + e.message); } }
        });
      }
    }
    m++; if (m > 12) { a++; m = 1; }
  }
  var malo = fallidos.length || conservados.length;
  fin(!malo, [fallidos.length ? 'meses sin consultar: ' + fallidos.join(', ') : '', conservados.length ? 'SUNAT respondió vacío: ' + conservados.join(', ') : ''].filter(String).join(' · '));
  console.log('Motor Apps Script · empresa lista: ' + total + ' depósito(s)' + (malo ? ' (con avisos)' : ''));
  return {};
}

/* ============================================================ prueba (solo mira) */

/** 🧪 Entra a SUNAT con la 1.ª empresa con clave (o la n-ésima) y cuenta los depósitos de un mes. No guarda nada. */
function DET_motorProbar_(periodo, n) {
  var rucs = DET_solRucs_();
  if (!rucs.length) return { ok: false, error: 'no hay claves SOL guardadas (🔑 Traer claves SOL desde GitHub)' };
  var ruc = rucs[Math.max(0, (parseInt(n, 10) || 1) - 1)] || rucs[0], t0 = Date.now(), pasos = [];
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMM');
  var per = String(periodo || '').replace(/\D/g, '') || hoy;
  // Si llega solo el año (aaaa) u otra cosa rara, se usa un mes válido en vez de mandarle a SUNAT un periodo inválido.
  if (/^\d{4}$/.test(per)) per = per === hoy.slice(0, 4) ? hoy : per + '12';
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(per)) per = hoy;
  try {
    var traza = [];
    var x = DET_solEntrar_(ruc, DET_solCred_(ruc), traza);
    pasos.push('SOL y Plataforma Única: OK (' + Math.round((Date.now() - t0) / 1000) + ' s)');
    if (x.s.largas) pasos.push('direcciones largas enviadas en el cuerpo: ' + x.s.largas);
    var a = +per.slice(0, 4), m = +per.slice(4, 6), ult = new Date(a, m, 0).getDate();
    var ini = '01/' + per.slice(4) + '/' + a, fin = ('0' + ult).slice(-2) + '/' + per.slice(4) + '/' + a, cuenta = 0;
    Object.keys(DET_TIPOS_).forEach(function (tipo) { var r = DET_solConsultar_(x, ini, fin, '1', tipo); cuenta += r.length; pasos.push(DET_TIPOS_[tipo] + ': ' + r.length); });
    return { ok: true, periodo: per, empresas_con_clave: rucs.length, depositos: cuenta, pasos: pasos, segundos: Math.round((Date.now() - t0) / 1000) };
  } catch (e) {
    return { ok: false, periodo: per, empresas_con_clave: rucs.length, pasos: pasos, error: String(e.message).slice(0, 200), traza: (typeof traza !== 'undefined' ? traza : []).slice(-30) };
  }
}

/** Estado del motor (para la tarea de mantenimiento): motor elegido, empresas con clave, cola. */
function DET_motorEstado_() {
  var cfg = DET_leerConfig_(), q = DET_motorCola_();
  var resp = {}; try { resp = JSON.parse(PropertiesService.getScriptProperties().getProperty('DET_MOTOR_RESPALDO') || '{}'); } catch (e) {}
  return { ok: true, motor: DET_motorAS_(cfg) ? 'Apps Script' : 'GitHub', empresas_con_clave: DET_solRucs_().length,
    ultimo_respaldo_github: resp.t ? Utilities.formatDate(new Date(resp.t), 'America/Lima', 'dd/MM HH:mm') + ' · ' + resp.n + ' empresa(s) · ' + resp.motivo : 'ninguno',
    en_cola: q.length, trabajando: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'DET_motorTrabajar'; }) };
}
