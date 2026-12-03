/**
 * SireDirecto.js — 🧪 PRUEBA: bajar el reporte SIRE DIRECTO desde Apps Script (sin GitHub).
 *
 * Es el cliente antiguo (SireClient.gs, agosto 2026) con los arreglos que hoy usa scripts/sire_client.py:
 *   - token OAuth con usuario SOL + client_id/secret (password grant), reintentos cortos;
 *   - presentado → descarga oficial; si no → propuesta; «sin comprobantes» (1070/1815) = periodo vacío;
 *   - si SUNAT ya tiene un pedido en curso (42209) se espera ESE ticket;
 *   - archivo con Accept «todo» (*\/*) y los 6 parámetros del manual vigente;
 *   - ZIP: primero Utilities.unzip y, si falla con los ZIP de SUNAT, un lector propio (SDIR_unzip_).
 * NO escribe en las liquidaciones ni toca la descarga por GitHub: solo mide cuánto tarda, cuenta los
 * comprobantes, busca uno si se pide y deja el ZIP y el TXT en Drive («SIRE · prueba directa»).
 * Las credenciales se guardan solo para el usuario que las escribe (UserProperties), nunca se muestran.
 * Funciones SDIR_.
 */

var SDIR_TOKEN_URL_ = 'https://api-seguridad.sunat.gob.pe/v1/clientessol/CLIENT_ID/oauth2/token/';
var SDIR_BASE_ = 'https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros';
var SDIR_LIBRO_ = { venta: '140000', compra: '080000' };
var SDIR_TOPE_MS_ = 300000;   // Apps Script corta a los 6 min: se deja margen para bajar y leer el archivo

/* ------------------------------------------------ menú y ventana */

function menuSireDirecto() {
  var html = HtmlService.createHtmlOutput(SDIR_HTML_).setWidth(640).setHeight(600);
  SpreadsheetApp.getUi().showModalDialog(html, '⚡ Actualizar SIRE directo de SUNAT (sin GitHub)');
}

function menuSireDirectoBorrar() {
  var p = PropertiesService.getUserProperties(), n = 0;
  Object.keys(p.getProperties()).forEach(function (k) { if (k.indexOf('SDIR_') === 0) { p.deleteProperty(k); n++; } });
  SpreadsheetApp.getUi().alert('🧪 Prueba SIRE directa', n ? 'Se borraron las credenciales de ' + n + ' empresa(s).' : 'No había credenciales guardadas.', SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Empresas (de empresas.json, si se puede leer) y cuáles ya tienen credenciales para la prueba. */
function SDIR_datos() {
  var emp = [];
  try { emp = listarEmpresasGitHub_(cargarConfigGitHub_(), true).map(function (e) { return { ruc: String(e.ruc), nombre: String(e.nombre || '') }; }); } catch (e) {}
  var p = PropertiesService.getUserProperties().getProperties();
  return { empresas: emp, conCred: Object.keys(p).filter(function (k) { return k.indexOf('SDIR_') === 0; }).map(function (k) { return k.slice(5); }), periodo: Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMM') };
}

function SDIR_guardarCred(ruc, c) {
  ruc = String(ruc || '').replace(/\D/g, '');
  if (ruc.length !== 11) throw new Error('RUC inválido.');
  c = c || {};
  var o = { u: SDIR_usuario_(ruc, c.u), c: String(c.c || ''), id: String(c.id || '').trim(), s: String(c.s || '').trim() };
  if (!o.u || !o.c || !o.id || !o.s) throw new Error('Faltan datos: usuario SOL, clave SOL, client_id y client_secret.');
  PropertiesService.getUserProperties().setProperty('SDIR_' + ruc, JSON.stringify(o));
  return true;
}

/* ------------------------------------------------ la prueba */

/**
 * → {ok, pasos:[{t, s}], total, modo, filas, encontrado:[{...}], url, aviso} o {error, pasos}
 * pasos: cada etapa con sus segundos (para comparar con GitHub).
 */
function SDIR_probar(ruc, periodo, tipo, buscar, t0Global, guardar) {
  if (!t0Global) SDIR_avance_('Iniciando…');
  if (tipo === 'ambos') return SDIR_probarAmbos_(ruc, periodo, buscar, guardar);
  var t0 = t0Global || Date.now(), tPaso = Date.now(), pasos = [];
  var paso = function (t) { var n = Date.now(); pasos.push({ t: t, s: Math.round((n - tPaso) / 100) / 10 }); tPaso = n; SDIR_avance_((tipo === 'venta' ? 'Ventas' : 'Compras') + ' · ' + t + ' ✓'); };
  try {
    ruc = String(ruc || '').replace(/\D/g, '');
    periodo = String(periodo || '').replace(/\D/g, '');
    tipo = tipo === 'venta' ? 'venta' : 'compra';
    if (!/^\d{6}$/.test(periodo)) throw new Error('Periodo inválido (AAAAMM).');
    var raw = PropertiesService.getUserProperties().getProperty('SDIR_' + ruc);
    if (!raw) throw new Error('Faltan las credenciales de esta empresa.');
    var c = JSON.parse(raw), libro = SDIR_LIBRO_[tipo];

    var token = SDIR_token_(ruc, c); paso('🔑 Token de SUNAT (usuario SOL + API)');
    var presentado = SDIR_presentado_(token, periodo, libro); paso('📋 Estado del periodo: ' + (presentado ? 'presentado' : 'no presentado (propuesta)'));

    // ⚡ (02/12/2026) Mes SIN MOVIMIENTO: el resumen oficial (manual SIRE 5.20) responde 1070 sin pedir el reporte → 0 al toque.
    if (SDIR_sinMovimiento_(token, periodo, libro, presentado) === true) {
      paso('📭 Sin movimiento (SUNAT: error 1070 en el resumen)');
      return { ok: true, pasos: pasos, total: Math.round((Date.now() - t0) / 1000), modo: 'vacío', filas: 0, aviso: 'SUNAT confirma que no hay comprobantes en ' + periodo + ' (sin movimiento).' };
    }
    var modo = presentado ? 'oficial' : 'propuesta', archivos = null, ticket = '';
    var pedir = function (m) { return m === 'oficial' ? SDIR_pedirOficial_(token, periodo, tipo) : SDIR_pedirPropuesta_(token, periodo, tipo); };
    try {
      ticket = SDIR_pedirORetomar_(function () { return pedir(modo); }); paso('🎫 Pedido a SUNAT (ticket ' + ticket + ')');
      try { archivos = SDIR_esperar_(token, ticket, periodo, t0); }
      catch (eT) {   // ticket «procesado con errores» (Anexo III, 03): se pide UNO nuevo; si vuelve a fallar → pendiente (abajo)
        if (String(eT.message).indexOf('SUNAT_TICKET_ERROR') < 0) throw eT;
        paso('⚠️ SUNAT procesó el pedido con errores: se pide otro');
        ticket = SDIR_pedirORetomar_(function () { return pedir(modo); }); paso('🎫 Nuevo pedido a SUNAT (ticket ' + ticket + ')');
        archivos = SDIR_esperar_(token, ticket, periodo, t0);
      }
    } catch (e) {
      if (!SDIR_sinComprobantes_(e)) throw e;
      if (modo === 'oficial') {
        modo = 'propuesta';
        try { ticket = SDIR_pedirORetomar_(function () { return pedir('propuesta'); }); archivos = SDIR_esperar_(token, ticket, periodo, t0); }
        catch (e2) { if (!SDIR_sinComprobantes_(e2)) throw e2; archivos = []; modo = 'vacío'; }
      } else { archivos = []; modo = 'vacío'; }
    }
    if (archivos === 'pendiente') {
      paso('⏳ SUNAT todavía genera el reporte');
      return { ok: false, pendiente: true, ticket: ticket, pasos: pasos, total: Math.round((Date.now() - t0) / 1000),
        aviso: 'SUNAT no terminó en ' + Math.round(SDIR_TOPE_MS_ / 60000) + ' min (Apps Script corta a los 6). Pulse ⚡ Actualizar de nuevo en un rato: se retoma el mismo pedido.' };
    }
    paso('⏱ SUNAT generó el reporte');
    if (!archivos.length) return { ok: true, pasos: pasos, total: Math.round((Date.now() - t0) / 1000), modo: modo, filas: 0, aviso: 'SUNAT dice que no hay comprobantes en ' + periodo + '.' };

    var carpeta = guardar ? null : SDIR_carpeta_(), filas = 0, encontrados = [], zipMetodo = '', url = '', lista = [], txts = [], zips = [];
    // A veces SUNAT da el reporte por terminado pero su archivo responde «error 500» una y otra vez: se pide UN reporte nuevo
    // (como el robot de GitHub, scripts/sire_client.py), que suele salir al instante.
    var bajados;
    try { bajados = archivos.map(function (a) { return { a: a, b: SDIR_bajarArchivo_(token, a, libro) }; }); }
    catch (eB) {
      paso('⚠️ SUNAT no entregó el archivo (' + String(eB.message || eB).replace(/^.*?: /, '').slice(0, 60) + '): se pide otro reporte');
      ticket = SDIR_pedirORetomar_(function () { return pedir(modo); }); paso('🎫 Nuevo pedido a SUNAT (ticket ' + ticket + ')');
      archivos = SDIR_esperar_(token, ticket, periodo, t0);
      if (archivos === 'pendiente') return { ok: false, pendiente: true, ticket: ticket, pasos: pasos, total: Math.round((Date.now() - t0) / 1000),
        aviso: 'SUNAT todavía genera el nuevo reporte. Pulse ⚡ Actualizar de nuevo en un rato: se retoma el mismo pedido.' };
      paso('⏱ SUNAT generó el nuevo reporte');
      try { bajados = archivos.map(function (a) { return { a: a, b: SDIR_bajarArchivo_(token, a, libro) }; }); }
      catch (eB2) {
        // ⚠️ (02/12/2026) Solo el «error 500» cuenta como señal de registro vacío; si SUNAT manda una página de
        // mantenimiento o no responde, NO es vacío: queda pendiente (no se pierden comprobantes).
        var senal = function (x) { return /HTTP 500|0 bytes/.test(String(x && x.message || x)); };   // las dos veces
        if (!senal(eB) || !senal(eB2)) throw new Error('SUNAT_CAIDO: ' + String(eB2.message || eB2));
        // Dos reportes «terminados» al instante y ninguno entrega su archivo: es lo que hace SUNAT cuando el registro
        // está VACÍO (p. ej. un mes sin ventas: a veces da el archivo con solo los títulos, a veces error 500).
        paso('ℹ️ SUNAT tampoco entregó el nuevo archivo');
        return { ok: true, pasos: pasos, total: Math.round((Date.now() - t0) / 1000), modo: modo, filas: 0, vacioProbable: true,
          aviso: 'SUNAT dio el reporte por terminado al instante pero no entrega el archivo: es lo que hace cuando ' + (tipo === 'venta' ? 'no hay ventas' : 'no hay compras') +
            ' en ' + periodo + ' (registro vacío). Se toma como 0; si sabe que sí hay comprobantes, pruebe más tarde.' };
      }
    }
    bajados.forEach(function (x) {
      var a = x.a, blob = x.b;
      var nombre = a.nombre.indexOf('__') >= 0 ? a.nombre.split('__').pop() : a.nombre;
      paso('⬇️ Archivo bajado (' + Math.round(blob.getBytes().length / 1024) + ' KB)');
      var partes;
      // Primero el lector propio (Utilities.unzip a veces «abre» los ZIP de SUNAT pero entrega el contenido vacío o dañado).
      try { partes = SDIR_unzip_(blob); zipMetodo = 'lector propio'; }
      catch (e) { partes = Utilities.unzip(blob.setContentType('application/zip')); zipMetodo = 'Utilities.unzip (el propio falló: ' + String(e.message || e).slice(0, 80) + ')'; }
      if (!SDIR_tieneSire_(partes)) {   // si no salió nada legible, se prueba con el otro método
        try { var otro = zipMetodo === 'lector propio' ? Utilities.unzip(blob.setContentType('application/zip')) : SDIR_unzip_(blob);
          if (SDIR_tieneSire_(otro)) { partes = otro; zipMetodo = zipMetodo === 'lector propio' ? 'Utilities.unzip' : 'lector propio'; } } catch (e2) {}
      }
      paso('📦 ZIP abierto con ' + zipMetodo);
      partes.forEach(function (p, k) {
        var nomP = String(p.getName() || ''), bytes = p.getBytes().length;
        lista.push((nomP.split('/').pop() || 'archivo ' + (k + 1)) + ' (' + bytes + ' B)');
        if (/\/$/.test(nomP) || !bytes) return;   // carpeta o archivo vacío
        var txt = p.getDataAsString('UTF-8');
        if (txt.indexOf('\uFFFD') >= 0) txt = p.getDataAsString('ISO-8859-1');
        if (txt.split(/\r?\n/)[0].indexOf('|') < 0) return;   // no es un registro del SIRE (texto separado por «|»)
        txts.push(txt);
        var r = SDIR_leerTxt_(txt, buscar);
        filas += r.filas; encontrados = encontrados.concat(r.encontrados);
        if (!guardar) url = carpeta.createFile(Utilities.newBlob(txt, 'text/plain', ruc + '_' + tipo + '_' + periodo + '_' + (nomP.split('/').pop() || 'reporte') + (/\.txt$/i.test(nomP) ? '' : '.txt'))).getUrl();   // 🧪 solo probar
      });
      if (guardar) zips.push(blob.copyBlob());   // ⚡ va a la carpeta del mes («Propuesta/Aceptada AAAAMM.zip», como GitHub)
      else carpeta.createFile(blob.setName(ruc + '_' + tipo + '_' + periodo + '_' + nombre));   // 🧪 solo probar
    });
    paso(guardar ? '📄 Leído' : '📄 Leído y guardado en Drive (carpeta de prueba)');
    var guardado = null;
    if (guardar === true && filas > 0) {   // ⚡ actualiza el archivo «Compra/Venta AAAAMM» como lo hace la importación por GitHub
      guardado = SDIR_guardar_(ruc, periodo, tipo, txts, modo, filas, zips);
      paso('💾 Hoja «' + guardado.nombre + '» actualizada (' + guardado.filas + ' filas' + (guardado.conservadas ? ', datos de facturas conservados en ' + guardado.conservadas : '') + ')');
    }
    var res = { ok: true, pasos: pasos, total: Math.round((Date.now() - t0) / 1000), modo: modo, filas: filas, encontrado: encontrados.slice(0, 10), url: url, zip: zipMetodo, archivos: lista,
      guardado: guardado, txts: guardar === 'lista' ? txts : undefined };   // 'lista': solo devuelve el reporte (🧾 ComprobantesDirecto.js)
    console.log('Prueba SIRE directa ' + ruc + ' ' + tipo + ' ' + periodo + ': ' + JSON.stringify({ total: res.total, modo: modo, filas: filas, zip: zipMetodo, pasos: pasos }));
    return res;
  } catch (e) {
    if (/SUNAT_CAIDO|SUNAT_TICKET_ERROR/.test(String(e && e.message))) {   // ⏳ SUNAT caída o en mantenimiento: no es error de datos
      paso('⏳ SUNAT no responde bien');
      return { ok: false, pendiente: true, pasos: pasos, total: Math.round((Date.now() - t0) / 1000),
        aviso: 'SUNAT no responde o está en mantenimiento (' + String(e.message).replace(/SUNAT_(CAIDO|TICKET_ERROR): /, '').slice(0, 150) + '). Pruebe de nuevo en un rato.' };
    }
    paso('❌ Error');
    console.warn('Prueba SIRE directa ' + ruc + ' ' + tipo + ' ' + periodo + ': ' + (e && e.message || e));
    return { ok: false, error: String(e && e.message || e).slice(0, 700), pasos: pasos, total: Math.round((Date.now() - t0) / 1000) };
  }
}

/** Compras y luego ventas, en la misma ejecución (Apps Script corta a los 6 minutos: si no alcanza, se retoma). */
function SDIR_probarAmbos_(ruc, periodo, buscar, guardar) {
  var t0 = Date.now(), out = { ok: true, pasos: [], filas: 0, encontrado: [], partes: [] };
  var nom = { compra: 'Compras', venta: 'Ventas' };
  ['compra', 'venta'].some(function (t) {
    var r = SDIR_probar(ruc, periodo, t, buscar, t0, guardar);
    (r.pasos || []).forEach(function (p) { out.pasos.push({ t: nom[t] + ' · ' + p.t, s: p.s }); });
    if (r.error || r.pendiente) {   // se sigue con el otro registro: lo que sí salió no se pierde
      if (r.error) out.error = (out.error ? out.error + ' · ' : '') + nom[t] + ': ' + r.error;
      if (r.pendiente) { out.pendiente = true; out.aviso = (out.aviso ? out.aviso + ' · ' : '') + nom[t] + ': ' + r.aviso; }
      out.partes.push(nom[t] + (r.pendiente ? ' ⏳ pendiente en SUNAT' : ' ❌'));
      return false;
    }
    out.filas += r.filas || 0;
    out.encontrado = out.encontrado.concat(r.encontrado || []);
    out.partes.push(nom[t] + ' ' + (r.filas || 0) + ' (' + (r.modo === 'oficial' ? 'presentado' : r.modo) + (r.vacioProbable ? ', registro vacío' : '') + ')');
    if (r.aviso) out.aviso = (out.aviso ? out.aviso + ' · ' : '') + nom[t] + ': ' + r.aviso;
    if (r.url) out.url = out.url || r.url;
    if (r.guardado) out.guardados = (out.guardados || []).concat([r.guardado]);
    if (r.zip) out.zip = r.zip;
    out.archivos = (out.archivos || []).concat((r.archivos || []).map(function (a) { return nom[t] + ': ' + a; }));
    return false;
  });
  out.modo = out.partes.join(' · ');
  if (out.error || out.pendiente) out.ok = out.partes.some(function (x) { return /\(/.test(x); });
  out.total = Math.round((Date.now() - t0) / 1000);
  return out;
}

/** Avance en vivo de la prueba (la ventana lo pregunta cada 2 s mientras espera). */
function SDIR_avance_(t) { try { CacheService.getUserCache().put('sdir_avance', String(t).slice(0, 300), 600); } catch (e) {} }
function SDIR_avance() { try { return CacheService.getUserCache().get('sdir_avance') || ''; } catch (e) { return ''; } }

/* ------------------------------------------------ API SIRE */

function SDIR_token_(ruc, c) {
  var url = SDIR_TOKEN_URL_.replace('CLIENT_ID', encodeURIComponent(c.id)), ultimo = '';
  for (var i = 1; i <= 4; i++) {
    var r;
    try {
      r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/x-www-form-urlencoded', muteHttpExceptions: true,
        payload: { grant_type: 'password', scope: 'https://api-sire.sunat.gob.pe', client_id: c.id, client_secret: c.s, username: ruc + SDIR_usuario_(ruc, c.u), password: c.c } });
    } catch (e) { ultimo = 'red: ' + e.message; Utilities.sleep(i * 3000); continue; }
    var cod = r.getResponseCode(), t = r.getContentText();
    if (cod === 200) {
      var d = null; try { d = JSON.parse(t); } catch (eJ) { ultimo = 'respondió una página web en vez de datos (posible mantenimiento)'; }
      if (d && d.access_token) return d.access_token;
      if (d) ultimo = 'sin access_token';
    }
    else if (cod === 400 || cod === 401) throw new Error(/autenticacion del usuario|access_denied/i.test(t)
      ? 'SUNAT no aceptó el USUARIO SOL o la CLAVE SOL de esta empresa (el client_id sí lo reconoció). Revise: el usuario es solo el usuario SOL (sin el RUC delante), la clave SOL es la vigente y ese usuario es de la empresa ' + ruc + ' y tiene acceso al SIRE. Corríjalo con 🔑 Cambiar credenciales.'
      : /client|invalid_client|unauthorized_client/i.test(t)
        ? 'SUNAT no reconoce el client_id / client_secret (deben ser de la empresa ' + ruc + ', con el servicio MIGE RCE y RVIE - SIRE). Corríjalo con 🔑 Cambiar credenciales.'
        : 'SUNAT rechazó las credenciales (' + cod + '): ' + t.slice(0, 300));
    else ultimo = 'HTTP ' + cod + ': ' + t.slice(0, 200);
    Utilities.sleep(i * 3000);
  }
  throw new Error('SUNAT_CAIDO: no se pudo obtener el permiso (token) de SUNAT: ' + ultimo);
}

/** Usuario SOL sin espacios, en mayúsculas y sin el RUC delante (si se escribió «20615366791USUARIO», queda «USUARIO»). */
function SDIR_usuario_(ruc, u) {
  u = String(u || '').replace(/\s+/g, '').toUpperCase();
  return u.indexOf(ruc) === 0 && u.length > 11 ? u.slice(11) : u;
}

/** GET a la API SIRE con los mismos reintentos que sire_client.py (429 y 5xx). Devuelve la respuesta. */
function SDIR_get_(url, params, token, accept, intentos) {
  var qs = Object.keys(params || {}).filter(function (k) { return params[k] != null; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  var u = url + (qs ? '?' + qs : ''), ultimo = '';
  for (var i = 1; i <= (intentos || 4); i++) {
    var r;
    try { r = UrlFetchApp.fetch(u, { method: 'get', muteHttpExceptions: true, headers: { 'Content-Type': 'application/json', Accept: accept || 'application/json', Authorization: 'Bearer ' + token } }); }
    catch (e) { ultimo = 'red: ' + e.message; Utilities.sleep(i * 3000); continue; }
    var cod = r.getResponseCode();
    if (cod === 200 && (accept || 'application/json') === 'application/json' && /^\s*</.test(r.getContentText().slice(0, 50))) {   // página de mantenimiento con 200
      ultimo = 'SUNAT respondió una página web en vez de datos (posible mantenimiento)'; Utilities.sleep(i * 3000); continue;
    }
    if (cod === 200) return r;
    if (cod === 429) { ultimo = 'límite 429'; Utilities.sleep(i * 10000); continue; }
    if (cod >= 500) { ultimo = 'HTTP ' + cod; Utilities.sleep(i * 3000); continue; }
    throw new Error('Error SUNAT ' + cod + ': ' + r.getContentText().slice(0, 500));
  }
  throw new Error('SUNAT_CAIDO: SUNAT no respondió tras ' + (intentos || 4) + ' intentos (' + ultimo + ').');
}
function SDIR_json_(url, params, token) {
  var t = SDIR_get_(url, params, token).getContentText();
  try { return JSON.parse(t); } catch (e) { throw new Error('SUNAT_CAIDO: SUNAT no respondió datos (posible mantenimiento): ' + t.slice(0, 80)); }
}
/** numTicket; si no viene, el texto de SUNAT va en el error (ahí puede estar el 1070/1815 de «sin comprobantes»). */
function SDIR_tk_(d) {
  if (d && d.numTicket) return d.numTicket;
  throw new Error('Error SUNAT sin ticket en la respuesta: ' + JSON.stringify(d).slice(0, 400));
}

/** ¿Mes sin movimiento? Resumen oficial de la propuesta (y del registro si está presentado): 422 con 1070 = sin comprobantes.
 * → true (todos 1070) · false (hay resumen) · null (no se sabe: sigue lo normal). Igual que sin_movimiento() de sire_client.py. */
function SDIR_sinMovimiento_(token, periodo, libro, presentado) {
  var tipos = presentado ? ['1', '4'] : ['1'];
  for (var i = 0; i < tipos.length; i++) {
    var r;
    try {
      r = UrlFetchApp.fetch(SDIR_BASE_ + '/rvierce/resumen/web/resumencomprobantes/' + periodo + '/' + tipos[i] + '/0/exporta?codLibro=' + libro,
        { method: 'get', muteHttpExceptions: true, headers: { 'Content-Type': 'application/json', Accept: '*/*', Authorization: 'Bearer ' + token } });
    } catch (e) { return null; }
    var c = r.getResponseCode();
    if (c === 200) return false;
    if (!(c === 422 && /(^|\D)1070(\D|$)/.test(r.getContentText()))) return null;
  }
  return true;
}

function SDIR_presentado_(token, periodo, libro) {
  var data = SDIR_json_(SDIR_BASE_ + '/rvierce/padron/web/omisos/' + libro + '/periodos', {}, token), est = '';
  (data || []).forEach(function (ej) { (ej.lisPeriodos || []).forEach(function (p) { if (p.perTributario === periodo) est = String(p.desEstado || ''); }); });
  return /^presentado/i.test(est.trim());
}
function SDIR_pedirPropuesta_(token, periodo, tipo) {
  if (tipo === 'venta') return SDIR_tk_(SDIR_json_(SDIR_BASE_ + '/rvie/propuesta/web/propuesta/' + periodo + '/exportapropuesta', { codTipoArchivo: '0' }, token));
  return SDIR_tk_(SDIR_json_(SDIR_BASE_ + '/rce/propuesta/web/propuesta/' + periodo + '/exportacioncomprobantepropuesta', { codTipoArchivo: '0', codOrigenEnvio: '2' }, token));
}
function SDIR_pedirOficial_(token, periodo, tipo) {
  if (tipo === 'venta') return SDIR_tk_(SDIR_json_(SDIR_BASE_ + '/rvierce/gestionlibro/web/registroslibros/descarga',
    { perTributario: periodo, codOrigenEnvio: '2', codTipoArchivo: '0', codProceso: '23', codLibro: SDIR_LIBRO_.venta }, token));
  return SDIR_tk_(SDIR_json_(SDIR_BASE_ + '/rce/ajustesposteriores/web/ajustesposteriores/' + periodo + '/solicitardescarga',
    { codTipoArchivo: '0', codMoneda: 'PEN', codProceso: '70', codOrigen: '2', lisPeriodos: periodo }, token));
}
/** SUNAT solo deja un pedido en curso por libro: si responde 42209 con «Ticket: N», se espera ese. */
function SDIR_pedirORetomar_(pedir) {
  try { return pedir(); } catch (e) {
    var t = String(e.message || e), m = t.indexOf('42209') >= 0 && t.match(/Ticket:\s*(\d{8,})/);
    if (m) return m[1];
    throw e;
  }
}
function SDIR_sinComprobantes_(e) {
  var t = String(e && e.message || e);
  return /(^|\D)(1070|1815)(\D|$)/.test(t) || /No se ha encontrado|No existen documentos para exportar/.test(t);
}
/** Espera el ticket (3, 6, 12, 20, 28, 30… s) hasta el tope; 'pendiente' si no terminó a tiempo. */
function SDIR_esperar_(token, ticket, periodo, t0) {
  var pausa = 3000;
  while (true) {
    var data = SDIR_json_(SDIR_BASE_ + '/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets',
      { perIni: periodo, perFin: periodo, page: 1, perPage: 50, numTicket: ticket }, token);
    var reg = (data.registros || []).filter(function (r) { return r.numTicket === ticket || (r.detalleTicket && r.detalleTicket.numTicket === ticket); })[0];
    var est = reg ? ((reg.desEstadoProceso || '') + (reg.detalleTicket && reg.detalleTicket.desEstadoEnvio ? ' / ' + reg.detalleTicket.desEstadoEnvio : '')).trim() : 'aún no aparece en la lista de SUNAT';
    SDIR_avance_('⏳ Esperando a SUNAT (ticket ' + ticket + '): ' + (est || 'en proceso') + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s');
    if (reg) {
      var det = reg.detalleTicket || {}, desc = ((det.desEstadoEnvio || '') + ' ' + (reg.desEstadoProceso || '')).toLowerCase();
      if (desc.indexOf('error') >= 0) throw new Error('SUNAT_TICKET_ERROR: SUNAT reportó «procesado con errores» en el ticket ' + ticket + ': ' + JSON.stringify(reg).slice(0, 300));
      if (desc.indexOf('terminado') >= 0) {
        return (reg.archivoReporte || det.archivoReporte || []).filter(function (a) { return a.nomArchivoReporte; }).map(function (a) {
          return { nombre: a.nomArchivoReporte, codTipoArchivo: a.codTipoAchivoReporte || a.codTipoArchivoReporte, perTributario: reg.perTributario || periodo, codProceso: reg.codProceso, numTicket: reg.numTicket || ticket };
        });
      }
    }
    if (Date.now() - t0 + pausa > SDIR_TOPE_MS_) return 'pendiente';
    Utilities.sleep(pausa);
    pausa = Math.min(30000, pausa < 12000 ? pausa * 2 : pausa + 8000);
  }
}
function SDIR_bajarArchivo_(token, a, libro) {
  var params = { nomArchivoReporte: a.nombre, codTipoArchivoReporte: a.codTipoArchivo, codLibro: libro, perTributario: a.perTributario, codProceso: a.codProceso, numTicket: a.numTicket };
  var ultimo = '';
  for (var i = 0; i < 2; i++) {   // corto: si no sale, conviene más pedir un reporte nuevo que seguir insistiendo
    try {
      var b = SDIR_get_(SDIR_BASE_ + '/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte', params, token, '*/*', 2).getBlob();
      var ini = b.getBytes().slice(0, 15).map(function (x) { return String.fromCharCode(x < 0 ? x + 256 : x); }).join('').replace(/^\s+/, '').toLowerCase();
      if (/^<(!doctype|html)/.test(ini)) ultimo = 'SUNAT devolvió una página web en vez del archivo (error o mantenimiento)';
      else if (b.getBytes().length) return b;
      else ultimo = 'archivo vacío (0 bytes)';
    } catch (e) { ultimo = e.message; }
    if (i < 1) Utilities.sleep(5000);
  }
  throw new Error('SUNAT no entregó el archivo ' + a.nombre + ': ' + ultimo);
}

/* ------------------------------------------------ ZIP y TXT */

/**
 * Lector de ZIP propio: Utilities.unzip falla con algunos ZIP de SUNAT. Cada archivo comprimido (deflate)
 * se envuelve como GZIP (cabecera + datos + CRC32 + tamaño, tomados del directorio del ZIP) y lo abre
 * Utilities.ungzip. Devuelve Blobs con su nombre.
 */
function SDIR_unzip_(blob) {
  var b = blob.getBytes(), u8 = function (i) { return b[i] & 255; };
  var u16 = function (i) { return u8(i) | (u8(i + 1) << 8); }, u32 = function (i) { return (u16(i) + u16(i + 2) * 65536); };
  var fin = -1;
  for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('El archivo de SUNAT no parece un ZIP.');
  var n = u16(fin + 10), pos = u32(fin + 16), out = [];
  for (var k = 0; k < n; k++) {
    if (u32(pos) !== 0x02014b50) throw new Error('ZIP dañado (directorio).');
    var metodo = u16(pos + 10), crc = u32(pos + 16), csize = u32(pos + 20), usize = u32(pos + 24);
    var ln = u16(pos + 28), le = u16(pos + 30), lc = u16(pos + 32), loc = u32(pos + 42);
    var nombre = Utilities.newBlob(b.slice(pos + 46, pos + 46 + ln)).getDataAsString('UTF-8');
    pos += 46 + ln + le + lc;
    if (/\/$/.test(nombre)) continue;
    if (u32(loc) !== 0x04034b50) throw new Error('ZIP dañado (cabecera de ' + nombre + ').');
    var ini = loc + 30 + u16(loc + 26) + u16(loc + 28), datos = b.slice(ini, ini + csize);
    var s = function (x) { x = x & 255; return x > 127 ? x - 256 : x; };
    var le32 = function (x) { return [s(x), s(x >>> 8), s(x >>> 16), s(x >>> 24)]; };
    if (metodo === 0) { out.push(Utilities.newBlob(datos, 'text/plain', nombre)); continue; }
    if (metodo !== 8) throw new Error('Compresión no soportada (' + metodo + ') en ' + nombre + '.');
    var gz = [31, -117, 8, 0, 0, 0, 0, 0, 0, -1].concat(datos, le32(crc), le32(usize));
    out.push(Utilities.ungzip(Utilities.newBlob(gz, 'application/x-gzip', nombre + '.gz')).setName(nombre));
  }
  return out;
}

/** ¿Alguno de los archivos del ZIP es un registro del SIRE (texto separado por «|»)? */
function SDIR_tieneSire_(partes) {
  return (partes || []).some(function (p) { try { var t = p.getDataAsString('UTF-8'); return t.length > 20 && t.split(/\r?\n/)[0].indexOf('|') >= 0; } catch (e) { return false; } });
}

/** Cuenta los comprobantes del TXT del SIRE (separado por «|», con encabezado) y busca «FN01-80» si se pidió. */
function SDIR_leerTxt_(txt, buscar) {
  var lin = String(txt || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (!lin.length) return { filas: 0, encontrados: [] };
  var cab = lin[0].split('|').map(function (h) { return h.trim(); });
  var col = function (re) { for (var i = 0; i < cab.length; i++) if (re.test(cab[i])) return i; return -1; };
  var iS = col(/^serie/i), iN = col(/^nro cp|^n.mero|nro cp o doc/i), iF = col(/fecha de emisi/i), iR = col(/^nro doc identidad/i), iRs = col(/apellidos nombres\s*\//i) >= 0 ? col(/apellidos nombres\s*\//i) : col(/raz.n social|apellidos/i), iT = col(/^total cp|^total/i), iMon = col(/^moneda|cod moneda/i);
  var m = String(buscar || '').toUpperCase().match(/([A-Z0-9]{4})\s*-\s*0*(\d+)/), enc = [];
  for (var j = 1; j < lin.length; j++) {
    if (!m || iS < 0 || iN < 0) continue;
    var c = lin[j].split('|');
    if (String(c[iS] || '').trim().toUpperCase() === m[1] && String(parseInt(c[iN], 10)) === m[2])
      enc.push({ serie: c[iS], numero: c[iN], fecha: iF >= 0 ? c[iF] : '', ruc: iR >= 0 ? c[iR] : '', nombre: iRs >= 0 ? c[iRs] : '', total: iT >= 0 ? c[iT] : '', moneda: iMon >= 0 ? c[iMon] : '' });
  }
  return { filas: lin.length - 1, encontrados: enc };
}

/**
 * ⚡ Guarda lo bajado directo de SUNAT en el archivo «Compra AAAAMM» / «Venta AAAAMM» de la empresa (pestaña Datos), igual
 * que la importación por GitHub (Main.js ejecutarImportacion_). Las columnas que la hoja ya tenía y que NO vienen en el
 * reporte (las que agrega la descarga de facturas: descripción, enlaces a PDF/XML…) se CONSERVAN por CAR SUNAT. Deja una
 * nota con el origen (directo, fecha y hora, propuesta o presentado, sin facturas), encola la Liquidación IGV y el Panel.
 */
function SDIR_guardar_(ruc, periodo, tipo, txts, modo, n, zips) {
  var anio = Number(periodo.slice(0, 4)), mes = Number(periodo.slice(4, 6));
  var nombreEmp = '';
  try { nombreEmp = obtenerNombreEmpresaPorRuc_(ruc) || ''; } catch (e) {}
  var carpeta = obtenerCarpetaPeriodo_(ruc, tipo, anio, mes, nombreEmp || ruc);
  var nombre = (tipo === 'venta' ? 'Venta ' : 'Compra ') + periodo;
  var ss = obtenerOCrearSpreadsheetEnCarpeta_(carpeta, nombre);
  // el reporte (si SUNAT lo partió en varios TXT, un solo encabezado)
  var lineas = [];
  txts.forEach(function (t) {
    var l = String(t || '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    if (!l.length) return;
    lineas = lineas.length ? lineas.concat(l.slice(1)) : l;
  });
  if (lineas.length < 2) throw new Error('el reporte vino sin comprobantes: no se tocó la hoja');
  var norm = function (h) { return normalizarTexto_(String(h || '')).replace(/\s+/g, ' ').trim(); };
  var cabTxt = {};
  lineas[0].split('|').forEach(function (h) { cabTxt[norm(h)] = 1; });
  // lo que ya tenía la hoja y no viene en el reporte (datos de las facturas)
  var extra = { heads: [], porCar: {} }, vieja = ss.getSheetByName('Datos');
  if (vieja && vieja.getLastRow() >= 2) {
    var rg = vieja.getDataRange(), vals = rg.getValues(), forms = rg.getFormulas(), cab = vals[0];
    var iCar = cab.map(norm).indexOf('car sunat');
    var cols = [];
    cab.forEach(function (h, i) { var k = norm(h); if (k && !cabTxt[k] && !/^campo \d+$/.test(k)) cols.push(i); });
    if (iCar >= 0 && cols.length) {
      extra.heads = cols.map(function (i) { return cab[i]; });
      for (var r = 1; r < vals.length; r++) {
        var car = String(vals[r][iCar] || '').trim();
        if (car) extra.porCar[car] = cols.map(function (i) { return forms[r][i] || vals[r][i]; });
      }
    }
  }
  var sheet = obtenerOCrearHoja_(ss, 'Datos');
  escribirDatosEnHoja_(sheet, lineas.join('\n'), tipo);
  var conservadas = 0;
  if (extra.heads.length) {
    var nc = sheet.getLastColumn(), filasN = sheet.getLastRow() - 1;
    var iCar2 = sheet.getRange(1, 1, 1, nc).getValues()[0].map(norm).indexOf('car sunat');
    if (iCar2 >= 0 && filasN > 0) {
      var cars = sheet.getRange(2, iCar2 + 1, filasN, 1).getValues();
      var m = cars.map(function (c) { var v = extra.porCar[String(c[0] || '').trim()]; if (v) conservadas++; return v || extra.heads.map(function () { return ''; }); });
      sheet.getRange(1, nc + 1, 1, extra.heads.length).setValues([extra.heads]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#305496');
      sheet.getRange(2, nc + 1, filasN, extra.heads.length).setValues(m);
    }
  }
  try { limpiarHojasVacias_(ss); } catch (e) {}
  // el ZIP original de SUNAT, en la misma carpeta y con el mismo nombre que deja GitHub (reemplaza el anterior)
  (zips || []).forEach(function (z, i) {
    try { guardarArchivoEnCarpeta_(carpeta, (modo === 'oficial' ? 'Aceptada ' : 'Propuesta ') + periodo + (i ? ' (' + (i + 1) + ')' : '') + '.zip', z); } catch (e) { console.warn('ZIP: ' + e.message); }
  });
  var nota = '📡 Directo de SUNAT (sin GitHub) · ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm') + ' · ' +
    (modo === 'oficial' ? 'presentado (oficial)' : 'propuesta (no presentado)') + ' · ' + n + ' comprobante(s) · solo reporte (con su ZIP de SUNAT), sin facturas' +
    (conservadas ? ' · se conservaron los datos de facturas que ya había (' + conservadas + ')' : '');
  SIRE_marcarOrigen_(sheet, ruc, tipo, periodo, nota);
  try { REG_anotar_('SIRE', 'sire directo · guardado', '', ruc + ' ' + tipo + ' ' + periodo + ' · ' + n + ' comprobante(s) · ' + modo); } catch (e) {}
  try { encolarLiquidaciones_([ruc + '|' + anio]); } catch (e) { console.warn('Liquidación: ' + e.message); }
  try { programarPanelSegundoPlano_([ruc]); } catch (e) {}   // ⚡ solo el bloque de esta empresa, después de la liquidación
  return { nombre: nombre, url: ss.getUrl(), filas: sheet.getLastRow() - 1, conservadas: conservadas };
}

/** 🏷 Origen de los datos de un «Compra/Venta AAAAMM»: nota en el encabezado y en el enlace del Panel (Dashboard.js). */
function SIRE_marcarOrigen_(sheet, ruc, tipo, periodo, nota) {
  try { sheet.getRange(1, 1).setNote(nota); } catch (e) {}
  try { PropertiesService.getScriptProperties().setProperty('SIRE_ORIGEN|' + ruc + '|' + tipo + '|' + periodo, nota.slice(0, 500)); } catch (e) {}
}
function SIRE_origen_(ruc, tipo, periodo) {
  try { return PropertiesService.getScriptProperties().getProperty('SIRE_ORIGEN|' + ruc + '|' + tipo + '|' + periodo) || ''; } catch (e) { return ''; }
}

function SDIR_carpeta_() {
  var it = DriveApp.getFoldersByName('SIRE · prueba directa (Apps Script)');
  return it.hasNext() ? it.next() : DriveApp.createFolder('SIRE · prueba directa (Apps Script)');
}

/* ------------------------------------------------ ventana */

var SDIR_HTML_ = [
  '<!doctype html><html><head><meta charset="utf-8"><style>',
  'body{font:13px Arial,sans-serif;margin:0;padding:12px;color:#222}label{display:block;margin:8px 0 3px;color:#475569;font-size:12px}',
  'input,select{padding:6px;width:100%;box-sizing:border-box}.fila{display:flex;gap:8px}.fila>div{flex:1}',
  'button{padding:8px 14px;border:0;border-radius:6px;background:#1D4ED8;color:#fff;cursor:pointer;margin-top:10px}button.g{background:#6b7280}button:disabled{opacity:.5}',
  '#cred{border:1px solid #FDE68A;background:#FFFBEB;border-radius:8px;padding:8px;margin-top:10px}.m{margin-top:10px}.e{color:#B91C1C}',
  'table{border-collapse:collapse;width:100%;margin-top:6px}td{border-bottom:1px solid #E2E8F0;padding:4px}td.n{text-align:right;white-space:nowrap}',
  '</style></head><body>',
  '<div style="color:#475569">Baja el reporte del SIRE <b>directo de SUNAT</b> (sin GitHub, en segundos) y <b>actualiza</b> el archivo «Compra / Venta AAAAMM» de la empresa, la Liquidación IGV y el Panel. Es <b>solo el reporte</b> (sin PDF/XML de las facturas): lo que ya había de facturas se conserva. Cada archivo queda con una nota: de dónde vino, fecha y hora, y si es propuesta o presentado.</div>',
  '<label style="display:flex;gap:6px;align-items:center;color:#334155;font-size:13px"><input type="checkbox" id="soloP" style="width:auto"> 🧪 Solo probar (no guardar en la hoja: solo mide y deja el TXT en Drive)</label>',
  '<div class="fila"><div><label>Empresa</label><select id="emp"></select><input id="rucM" placeholder="o escriba el RUC" style="margin-top:4px"></div>',
  '<div><label>Periodo (AAAAMM)</label><input id="per"></div></div>',
  '<div class="fila"><div><label>Registro</label><select id="tip"><option value="ambos">Compras y ventas</option><option value="compra">Solo compras</option><option value="venta">Solo ventas</option></select></div>',
  '<div><label>Buscar un comprobante (opcional)</label><input id="bus" placeholder="ej. FN01-80"></div></div>',
  '<div id="cred" style="display:none"><b>🔑 Credenciales de esta empresa</b> <span style="color:#64748B;font-size:12px">(se guardan solo para usted; no se muestran ni se suben a ningún lado)</span>',
  '<div class="fila"><div><label>Usuario SOL</label><input id="cu" autocomplete="off"></div><div><label>Clave SOL</label><input id="cc" type="password" autocomplete="new-password"></div></div>',
  '<div class="fila"><div><label>client_id (API SUNAT)</label><input id="ci" autocomplete="off"></div><div><label>client_secret</label><input id="cs" type="password" autocomplete="new-password"></div></div></div>',
  '<button id="bP" onclick="probar()">⚡ Actualizar</button> <button class="g" onclick="verCred()">🔑 Cambiar credenciales</button> <button class="g" onclick="google.script.host.close()">Cerrar</button>',
  '<div id="out" class="m"></div>',
  '<script>',
  'var D=null,$=function(i){return document.getElementById(i)};',
  'function esc(t){return String(t==null?"":t).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}',
  'function ruc(){return ($("rucM").value||$("emp").value).replace(/\\D/g,"")}',
  'function marcarCred(){$("cred").style.display=D&&D.conCred.indexOf(ruc())<0?"block":"none"}',
  'function verCred(){$("cred").style.display="block"}',
  'google.script.run.withSuccessHandler(function(d){D=d;$("per").value=d.periodo;$("emp").innerHTML=d.empresas.map(function(e){return"<option value=\\""+e.ruc+"\\">"+esc(e.nombre)+" ("+e.ruc+")"+(d.conCred.indexOf(e.ruc)>=0?" 🔑":"")+"</option>"}).join("")||"<option value=\\"\\">(escriba el RUC)</option>";marcarCred()}).SDIR_datos();',
  '$("emp").onchange=marcarCred;$("rucM").oninput=marcarCred;',
  'function probar(){var r=ruc();if(r.length!==11)return alert("Elija la empresa o escriba su RUC.");',
  ' var go=function(){$("bP").disabled=true;var t0=Date.now(),av="",n=0,tm=setInterval(function(){$("out").innerHTML="⏳ Hablando con SUNAT… "+Math.round((Date.now()-t0)/1000)+" s"+(av?"<div class=m style=color:#475569>"+esc(av)+"</div>":"");if(++n%2===0)google.script.run.withSuccessHandler(function(t){av=t}).SDIR_avance()},1000);',
  '  google.script.run.withFailureHandler(function(e){clearInterval(tm);$("bP").disabled=false;$("out").innerHTML="<div class=e>❌ "+esc(e.message)+"</div>"}).withSuccessHandler(function(x){clearInterval(tm);$("bP").disabled=false;pintar(x)}).SDIR_probar(r,$("per").value,$("tip").value,$("bus").value,0,!$("soloP").checked)};',
  ' if($("cred").style.display==="block"){var c={u:$("cu").value,c:$("cc").value,id:$("ci").value,s:$("cs").value};if(!c.u||!c.c||!c.id||!c.s)return alert("Complete las 4 credenciales.");',
  '  google.script.run.withFailureHandler(function(e){alert(e.message)}).withSuccessHandler(function(){D.conCred.push(r);$("cc").value="";$("cs").value="";$("cred").style.display="none";go()}).SDIR_guardarCred(r,c);return}',
  ' go()}',
  'function pintar(x){var h="<table>"+(x.pasos||[]).map(function(p){return"<tr><td>"+esc(p.t)+"</td><td class=n>"+p.s+" s</td></tr>"}).join("")+"<tr><td><b>Total</b></td><td class=n><b>"+x.total+" s</b></td></tr></table>";',
  ' if(x.error)h="<div class=e>❌ "+esc(x.error)+"</div>"+h;',
  ' if(x.aviso)h="<div>⚠️ "+esc(x.aviso)+"</div>"+h;',
  ' if(x.ok&&x.filas!=null)h="<div>✅ <b>"+x.filas+"</b> comprobante(s) · "+esc(x.modo)+(x.zip?" · ZIP: "+esc(x.zip):"")+(x.url?" · <a href=\\""+esc(x.url)+"\\" target=_blank>ver TXT en Drive</a>":"")+"</div>"+h;',
  ' var gs=x.guardados||(x.guardado?[x.guardado]:[]);if(gs.length)h="<div style=\\"background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:6px 8px;margin-bottom:6px\\">💾 Actualizado: "+gs.map(function(g){return"<a href=\\""+esc(g.url)+"\\" target=_blank>"+esc(g.nombre)+"</a> ("+g.filas+" filas"+(g.conservadas?", datos de facturas conservados en "+g.conservadas:"")+")"}).join(" · ")+"<br><span style=\\"color:#475569;font-size:12px\\">La Liquidación IGV y el Panel se actualizan solos en ~1 minuto.</span></div>"+h;else if(x.ok&&$("soloP").checked)h="<div style=\\"color:#475569\\">🧪 Solo prueba: no se guardó en la hoja.</div>"+h;',
 ' if(x.archivos&&x.archivos.length)h+="<div class=m>📦 En el ZIP: "+esc(x.archivos.join(" · "))+"</div>";',
  ' if(x.ok&&$("bus").value.trim())h+=(x.encontrado&&x.encontrado.length?"<div class=m>🔎 Encontrado: "+x.encontrado.map(function(e){return esc(e.serie+"-"+e.numero+" · "+e.fecha+" · "+e.ruc+" "+e.nombre+" · "+e.moneda+" "+e.total)}).join("<br>")+"</div>":"<div class=m>🔎 <b>"+esc($("bus").value)+"</b> no está en lo que SUNAT entregó para ese periodo.</div>");',
  ' $("out").innerHTML=h}',
  '</script></body></html>'
].join('\n');

/* ------------------------------------------------ ⚡ puente con el bot (Telegram / WhatsApp) — 02/12/2026 */

/**
 * El bot de Cobranzas pide aquí el SIRE directo (lo mismo que el menú «⚡ Actualizar SIRE directo», sin GitHub).
 * b = {accion:'sdir', k, ruc, periodos:[AAAAMM], tipo:'ambos'|'compra'|'venta', tope:segundos}
 * La llave k la pone el bot en los metadatos de ESTA hoja ('SIRE_PUENTE'); sin ella no se hace nada.
 * Cada llamada trabaja como mucho «tope» segundos (el bot las repite): lo que SUNAT no terminó vuelve como pendiente y,
 * en la siguiente llamada, se retoma el MISMO pedido (ticket) de SUNAT.
 * → {ok, res:[{periodo, ok, pendiente, filas, modo, error, aviso, s}], faltan:[AAAAMM]}
 */
function SDIR_puente_(b) {
  var ss = SpreadsheetApp.getActive();
  var m = ss ? ss.createDeveloperMetadataFinder().withKey('SIRE_PUENTE').find() : [];
  var k = m.length ? String(m[0].getValue() || '') : '';
  if (k.length < 40 || String(b.k || '') !== k) return { ok: false, error: 'llave incorrecta' };
  var ruc = String(b.ruc || '').replace(/\D/g, ''), tipo = /^(compra|venta)$/.test(b.tipo) ? b.tipo : 'ambos';
  var pers = (b.periodos || []).map(String).filter(function (p) { return /^\d{6}$/.test(p); });
  if (ruc.length !== 11 || !pers.length) return { ok: false, error: 'falta RUC o periodo' };
  if (!PropertiesService.getUserProperties().getProperty('SDIR_' + ruc)) return { ok: false, sinCred: true, error: 'esta empresa no tiene guardadas las credenciales del SIRE directo' };
  var t0 = Date.now(), tope = Math.min(Math.max(Number(b.tope) || 45, 20), 240) * 1000, res = [], faltan = [];
  pers.forEach(function (per) {
    if (Date.now() - t0 > tope - 15000) { faltan.push(per); return; }
    SDIR_TOPE_MS_ = Math.max(15000, tope - (Date.now() - t0));   // lo que queda de esta llamada
    var t1 = Date.now(), r = SDIR_probar(ruc, per, tipo, '', null, true) || {};
    if (r.pendiente) faltan.push(per);
    res.push({ periodo: per, ok: !!r.ok, pendiente: !!r.pendiente, filas: r.filas || 0, modo: r.modo || '', error: r.error || '', aviso: r.aviso || '',
      s: Math.round((Date.now() - t1) / 1000) });
  });
  try { registrarEnBitacora_('⚡ SIRE directo pedido por el bot: ' + ruc + ' ' + pers.join(',') + ' → ' + res.map(function (x) { return x.periodo + (x.ok ? ' ok ' + x.filas : x.pendiente ? ' pendiente' : ' error'); }).join(' · ')); } catch (e) {}
  return { ok: true, res: res, faltan: faltan };
}
