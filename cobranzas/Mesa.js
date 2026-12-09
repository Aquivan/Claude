/**
 * Mesa.js — 🧩 MESA DE CONCILIACIÓN: facturas (SIRE) a un lado, vouchers al otro, y se cruzan con líneas.
 *
 * Es la pantalla de «emparejar» de los sistemas contables (Xero «Find & Match», Odoo «Payments Matching»,
 * SAP «compensar partidas»), hecha sobre lo que ya calcula Cobranzas:
 *   - Facturas: 📋 Documentos (una empresa o todo el grupo, por pagar o por cobrar, con saldo o todas).
 *   - Vouchers: la hoja de Vouchers (cada voucher una sola vez: manda Originales, igual que el motor).
 *   - Cruces actuales: 💳 Movimientos (qué voucher pagó qué factura y cuánto, y si fue escrito, exacto o
 *     confirmado). Sugerencias del motor (✅ Conciliar) y de la IA: líneas punteadas, nada se aplica solo.
 * Al 💾 Guardar, lo único que se escribe es lo que la persona ya escribe a mano en la hoja de Vouchers:
 *   «Tipo y Nº Doc.» (las facturas, en orden), «ID Beneficiario» e «ID Usuario» (solo si están vacíos o si la
 *   persona aceptó reemplazar un RUC distinto). Quitar un cruce automático (exacto / confirmado) se guarda en
 *   _Decisiones para que el motor no lo vuelva a poner. Todo queda en _Mesa (quién, cuándo, antes → después)
 *   y con nota en la celda; ↩️ Deshacer vuelve atrás lo guardado si nadie cambió la celda después.
 * Varias personas a la vez: antes de escribir se compara la celda con lo que la persona vio al cargar; si otra
 *   persona la cambió, ese voucher no se toca y se avisa (sin candados en la hoja de Vouchers).
 * Se abre desde 🧠 Asistente IA (aquí y en la hoja de Vouchers), 💼 Cobranzas, o con un enlace (ventana aparte,
 *   celular, Telegram/WhatsApp «mesa»): la página es la aplicación web de Cobranzas con una llave temporal.
 * Funciones MESA_.
 */

var MESA_HOJA_LOG_ = '_Mesa';
var MESA_ENC_LOG_ = ['Fecha', 'Quién', 'Lote', 'Fuente', 'Columna', 'Antes', 'Después', 'ID pago'];
var MESA_TTL_ = 21600;   // la llave dura 6 h desde el último uso (se renueva con cada acción)

/* ============================================================ abrir y llave */

function MESA_menuAbrir() {
  var quien = '';
  try { quien = Session.getActiveUser().getEmail(); } catch (e) {}
  var tk = MESA_llaveNueva_(quien || 'hoja de Cobranzas');
  var html = MESA_html_(tk, 'hoja').setWidth(1500).setHeight(900);
  SpreadsheetApp.getUi().showModelessDialog(html, '🧩 Mesa de conciliación');
}

/** Enlace con llave nueva (para la hoja de Vouchers, Telegram y WhatsApp). */
function MESA_enlace_(quien) {
  var url = TG_urlWebApp_();
  if (!url) throw new Error('La aplicación web de Cobranzas aún no está publicada.');
  var tk = MESA_llaveNueva_(quien), web = MESA_urlWeb_();
  return web ? web + '?k=' + tk : url + '?mesa=' + tk;
}

/**
 * 🧩 La Mesa en GitHub Pages (sin el aviso de Google): misma carpeta que la Mini App del portal (…/vouchers/ → …/mesa/).
 * Solo si ya responde; si no, la de Google de siempre.
 */
function MESA_urlWeb_() {
  var c = CacheService.getScriptCache(), u = c.get('MESA_URL_WEB');
  if (u) return u === '-' ? '' : u;
  u = '';
  try {
    var id = leerConfig_(ssPrincipal_()).idVouchers;
    var m = id ? SpreadsheetApp.openById(id).createDeveloperMetadataFinder().withKey('PV_MINIAPP').find() : [];
    if (m.length) {
      var cand = String(m[0].getValue()).replace(/vouchers\/?$/, 'mesa/');
      var r = UrlFetchApp.fetch(cand, { muteHttpExceptions: true, followRedirects: true });
      if (r.getResponseCode() === 200 && /MESA_WEB/.test(r.getContentText())) u = cand;
    }
  } catch (e) { console.warn('Mesa en GitHub Pages: ' + e.message); }
  c.put('MESA_URL_WEB', u || '-', u ? 21600 : 900);
  return u;
}

/** POST ?canal=mesa (la Mesa en GitHub Pages): solo las funciones de la página; cada una exige la llave temporal. */
var MESA_WEB_FN_ = {
  MESA_datos: MESA_datos, MESA_guardar: MESA_guardar, MESA_reasignar: MESA_reasignar, MESA_completar: MESA_completar, MESA_manual: MESA_manual,
  MESA_historial: MESA_historial, MESA_deshacer: MESA_deshacer, MESA_recalcularAhora: MESA_recalcularAhora, MESA_estado: MESA_estado,
  MESA_archivo: MESA_archivo, MESA_ia: MESA_ia, MESA_rucRapido: MESA_rucRapido, MESA_rucAplicar: MESA_rucAplicar, MESA_rucExternos: MESA_rucExternos,
  MESA_rucEstado: MESA_rucEstado, MESA_rucOtro: MESA_rucOtro, MESA_rucElegir: MESA_rucElegir, MESA_version: MESA_version,
  MESA_rucVentana: MESA_rucVentana, MESA_ruc: MESA_ruc, MESA_sireRapido: MESA_sireRapido, MESA_sireEstado: MESA_sireEstado,
  MESA_errorVista: MESA_errorVista, MESA_iniInfo: MESA_iniInfo, MESA_iniVista: MESA_iniVista, MESA_iniSire: MESA_iniSire, MESA_iniGuardar: MESA_iniGuardar,
  MESA_scpPedir: MESA_scpPedir, MESA_scpEstado: MESA_scpEstado, MESA_scpRuc: MESA_scpRuc, MESA_scpVarias: MESA_scpVarias, MESA_empresaVarios: MESA_empresaVarios,
  MESA_excluir: MESA_excluir, MESA_excluidas: MESA_excluidas, MESA_incluir: MESA_incluir
};
function MESA_doPost_(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return salida({ ok: false, error: 'pedido ilegible' }); }
  var fn = Object.prototype.hasOwnProperty.call(MESA_WEB_FN_, q.f) ? MESA_WEB_FN_[q.f] : null;
  if (!fn) return salida({ ok: false, error: 'función no permitida' });
  try { return salida({ ok: true, r: fn.apply(null, q.args || []) }); }
  catch (x) { return salida({ ok: false, error: String(x && x.message || x) }); }
}

/** Un error de la pantalla de la Mesa (window.onerror): queda en el 🩺 Registro técnico para poder revisarlo. */
function MESA_errorVista(tk, texto) {
  var quien = MESA_ok_(tk);
  REG_anotar_('Cobranzas', 'Mesa · error de pantalla', '', String(texto || '').slice(0, 1500) + (quien ? ' · ' + String(quien).slice(0, 40) : ''));
  return true;
}

function MESA_llaveNueva_(quien) {
  var tk = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('mesa_tk_' + tk, JSON.stringify({ q: String(quien || '').slice(0, 80) }), MESA_TTL_);
  return tk;
}

/** Valida la llave (y la renueva). Devuelve quién la pidió. */
function MESA_ok_(tk) {
  tk = String(tk || '').replace(/[^a-f0-9]/gi, '');
  var c = CacheService.getScriptCache(), v = tk && c.get('mesa_tk_' + tk);
  if (!v) throw new Error('La Mesa venció (más de 6 horas sin usarla). Ciérrela y ábrala de nuevo.');
  c.put('mesa_tk_' + tk, v, MESA_TTL_);
  try { return JSON.parse(v).q || ''; } catch (e) { return ''; }
}

/** doGet(?mesa=llave) */
function MESA_pagina_(tk) {
  try { MESA_ok_(tk); } catch (e) {
    return HtmlService.createHtmlOutput('<p style="font:15px Arial;padding:20px">⏰ ' + e.message.replace(/</g, '&lt;') +
      '<br><br>Pida un enlace nuevo: menú 🧠 Asistente IA → 🧩 Mesa de conciliación, o escriba «mesa» al bot.</p>').setTitle('🧩 Mesa de conciliación');
  }
  return MESA_html_(tk, 'web').setTitle('🧩 Mesa de conciliación').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function MESA_html_(tk, modo) {
  var t = HtmlService.createTemplateFromFile('MesaVista');
  t.TK = tk; t.MODO = modo;
  var url = ''; try { url = TG_urlWebApp_(); } catch (e) {}
  t.URL = url ? url + '?mesa=' + tk : '';
  return t.evaluate();
}

/* ============================================================ reintentos */

/**
 * Google a veces responde «Se agotó el tiempo de espera del servicio Hojas de cálculo» cuando la hoja está ocupada
 * (por ejemplo, recalculándose después de un guardado). Se reintenta solo, esperando 3, 8 y 15 segundos.
 * Guardar es seguro de repetir: lo que ya quedó escrito se reconoce y no se duplica.
 */
function MESA_reintentar_(fn) {
  var esperas = [3000, 8000, 15000];
  for (var i = 0; ; i++) {
    try { return fn(); } catch (e) {
      var m = String(e && e.message || e);
      if (i >= esperas.length || !/tiempo de espera|timed out|time out|Service Spreadsheets|servicio Hojas|no está disponible|unavailable|Service invoked too many times|Try again|Vuelve a intentarlo|intentar de nuevo/i.test(m)) {
        if (/tiempo de espera|timed out/i.test(m)) throw new Error('Google tardó demasiado en responder (la hoja se estaba recalculando). Sus cambios siguen en la Mesa: vuelva a intentar en un momento.');
        throw e;
      }
      Utilities.sleep(esperas[i]);
    }
  }
}

/* ============================================================ datos */

function MESA_fecha_(d) { return d instanceof Date && !isNaN(d.getTime()) ? Utilities.formatDate(d, 'America/Lima', 'yyyy-MM-dd') : ''; }

/**
 * Todo lo que necesita la pantalla para un lado («Por pagar» o «Por cobrar»):
 * {empresas, docs, vouchers, links, sug, ultima}
 */
function MESA_datos(tk, lado, completo) {
  MESA_ok_(tk);
  lado = lado === 'Por cobrar' ? 'Por cobrar' : 'Por pagar';
  var modo = completo ? 'todo' : 'liviano';
  // ⚡ Memoria: lo ya armado se reutiliza mientras no cambie nada (recalculo de Cobranzas, hojas, guardados de la Mesa).
  var huella = MESA_huella_(lado, modo), r = huella ? MESA_cacheLeer_(huella) : null;
  if (!r) {
    r = MESA_reintentar_(function () { return MESA_datos_(tk, lado); });
    if (!completo) r = MESA_liviano_(r);
    if (huella) MESA_cacheGuardar_(huella, r);
  } else r.deMemoria = true;
  r.recalculando = !!PropertiesService.getScriptProperties().getProperty('MESA_PEDIDO');
  r.huella = huella;
  return r;
}

/**
 * 🔁 «Actualizar sola»: consulta liviana (no lee facturas ni vouchers) que la Mesa abierta hace cada pocos minutos.
 * Devuelve la huella de lo que muestra; si cambió, la página recarga en silencio.
 */
function MESA_version(tk, lado, completo) {
  MESA_ok_(tk);
  lado = lado === 'Por cobrar' ? 'Por cobrar' : 'Por pagar';
  var p = PropertiesService.getScriptProperties();
  return { huella: MESA_huella_(lado, completo ? 'todo' : 'liviano'), ultima: p.getProperty('MESA_ULTIMA') || '', recalculando: !!p.getProperty('MESA_PEDIDO') };
}

/* ------------------------------------------------ 🔎 Identificar RUC (la misma ventana del menú 🧠 Asistente IA, dentro de la Mesa) */

/** HTML de la ventana (RucVentana.js / RucVista.html); con filas («Originales!569»…) ya trae lo encontrado para ellas (máx. 300). */
function MESA_rucVentana(tk, filas) {
  MESA_ok_(tk);
  var d = null;
  if (filas && filas.length) { d = RUCV_rucFilas(filas); if (d && d.error) throw new Error(d.error); }
  return RUCV_html_(d);
}
/** Lo que pide esa ventana: solo sus funciones (RUCV_FN_), con la llave de la Mesa. */
function MESA_ruc(tk, fn, args) {
  MESA_ok_(tk);
  if (!Object.prototype.hasOwnProperty.call(RUCV_FN_, fn)) throw new Error('función no permitida');
  return RUCV_FN_[fn].apply(null, args || []);
}

/* ------------------------------------------------ ⚡ Traer de SUNAT el registro de compras / ventas (solo reporte, sin PDF/XML) */

/**
 * Pide a SUNAT SOLO el registro (lo mismo que /sire en Telegram: sire-solo-reporte.yml). empresa: RUC del grupo o '' = todas;
 * periodo AAAAMM; tipo compra | venta | ambos. Al terminar, la hoja SIRE lo importa, la Liquidación IGV se actualiza y
 * Cobranzas se recalcula: con «🔁 Actualizar sola» la Mesa lo muestra sin hacer nada.
 */
function MESA_sireRapido(tk, empresa, periodo, tipo) {
  var quien = MESA_ok_(tk);
  var ss = TG_ss_(), cfg = TG_cfg_(ss);
  var rucs = String(empresa || '').split(/[^\d]+/).filter(function (r) { return /^\d{11}$/.test(r); });   // una o varias (Empresa ▾ con casillas)
  rucs.forEach(function (r) { if (cfg.cob.grupo.indexOf(r) < 0) throw new Error(r + ' no es del grupo.'); });
  empresa = rucs.join(',');
  periodo = String(periodo || '').replace(/\D/g, '') || TG_mes_(0);
  if (!/^20\d\d(0[1-9]|1[0-2])$/.test(periodo)) throw new Error('Periodo inválido (AAAAMM).');
  if (periodo > TG_mes_(0)) throw new Error(periodo + ' todavía no empieza.');
  tipo = tipo === 'compra' || tipo === 'venta' ? tipo : 'ambos';
  var acc = { t: 'descarga', proyecto: 'sire_rapido', empresa: empresa || 'todas', desde: periodo, hasta: periodo, tipo: tipo };
  var p = TG_PROYECTOS_.sire_rapido, inputs = p.inputs(acc);
  var desde = Date.now();
  TG_pedirProyecto_(cfg, p, inputs);
  console.log('Mesa · SIRE rápido pedido por ' + quien + ': ' + JSON.stringify(inputs));
  var j = MESA_sireVigilar_({ e: 'sunat', desde: desde, wf: p.wf, kf: !!p.kontaflux, titulo: p.kontaflux ? '' : TGS_titulo_(inputs), rucs: rucs.length ? rucs : cfg.cob.grupo.slice(), anio: periodo.slice(0, 4) });
  return { texto: TG_textoDescarga_(acc, cfg.cob), id: j.id };
}

/* ------------------------------------------------ ⚡ seguimiento del «Traer de SUNAT»: SUNAT → hoja SIRE → Cobranzas
 * Cada pedido queda como un «trabajo» (propiedad MESA_SRJ_<id>) que avanza por etapas:
 *   sunat  esperando que GitHub baje el registro de SUNAT
 *   sire   esperando que la hoja SIRE lo importe a la Liquidación IGV (se nota porque la Liquidación cambia)
 *   cob    Cobranzas recalculando (MESA_programarRecalculo_, el mismo de ⚡ Recalcular / 💾 Guardar)
 *   listo / sin (SUNAT no entregó nada) / error
 * Lo hace avanzar la ventana de la Mesa (MESA_sireEstado, cada ~8 s) y, si la Mesa se cerró, un disparador
 * (MESA_sireSeguir, cada minuto). Así Cobranzas ya no espera su vuelta de cada 10 min.
 */
function MESA_sireVigilar_(j) {
  j.id = j.id || Utilities.getUuid().slice(0, 8);
  j.t = Date.now();
  MESA_sireGuardar_(j);
  MESA_sireProgramar_();
  return j;
}
function MESA_sireGuardar_(j) { PropertiesService.getScriptProperties().setProperty('MESA_SRJ_' + j.id, JSON.stringify(j)); }
function MESA_sireProgramar_() {
  var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'MESA_sireSeguir'; });
  if (!ya) ScriptApp.newTrigger('MESA_sireSeguir').timeBased().after(60 * 1000).create();
}
function MESA_sireFinal_(e) { return e === 'listo' || e === 'sin' || e === 'error'; }

/** Un paso del trabajo (no espera nada: mira y, si toca, pasa a la siguiente etapa). */
function MESA_sireAvance_(j) {
  if (MESA_sireFinal_(j.e)) return j;
  var ahora = Date.now(), cfg = TG_cfg_(TG_ss_());
  if (j.e === 'sunat') {
    var r = j.run ? TG_gh_(cfg, '/actions/runs/' + j.run)
      : TG_ghRuns_(cfg, 10, j.wf).filter(function (x) { return x.event === 'workflow_dispatch' && new Date(x.created_at).getTime() >= j.desde - 90000 && (j.kf ? /^Kontaflux/.test(x.display_title || '') : x.display_title === j.titulo); })
        .sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); })[0] || null;
    if (r) { j.run = r.id; j.url = r.html_url; }
    if (r && r.status === 'completed') {
      if (r.conclusion !== 'success') { j.e = 'error'; j.txt = 'La descarga de SUNAT terminó con problemas.'; }
      else {
        var n = j.kf ? { ok: ['⚡ Kontaflux terminó'], mal: [] } : MESA_sireNotas_(cfg, r.id);
        if (n.ok.length || !n.mal.length) { j.e = 'sire'; j.t = ahora; j.txt = n.ok.join(' · '); }
        else { j.e = 'sin'; j.txt = n.mal.join(' · '); }
      }
    } else if (ahora - j.desde > 20 * 60000) { j.e = 'error'; j.txt = 'GitHub no terminó en 20 minutos.'; }
  }
  if (j.e === 'sire') {
    // la Liquidación IGV de esa(s) empresa(s) cambió después del pedido y lleva ~25 s quieta (la importación terminó)
    var ult = 0;
    try {
      buscarLiquidaciones_(leerConfig_(ssPrincipal_())).forEach(function (l) {
        if (j.rucs.indexOf(l.ruc) >= 0 && String(l.anio) === String(j.anio)) ult = Math.max(ult, l.actualizado);
      });
    } catch (e) { console.warn('SIRE seguimiento (liquidación): ' + e.message); }
    var importado = ult > j.desde && ahora - ult >= 25000;
    if (importado || ahora - j.t > 5 * 60000) { j.e = 'cob'; j.t = ahora; j.sinCambio = !importado; MESA_programarRecalculo_(); }
  }
  if (j.e === 'cob') {
    var p = PropertiesService.getScriptProperties();
    if (!p.getProperty('MESA_PEDIDO') && !p.getProperty('MESA_ETAPA')) { j.e = 'listo'; j.t = ahora; }
    else if (ahora - j.t > 15 * 60000) { j.e = 'listo'; j.t = ahora; j.tarde = true; }
  }
  MESA_sireGuardar_(j);
  return j;
}

/** Lo que dijo el robot (anotaciones de GitHub): cuántos comprobantes trajo, o por qué no trajo. */
function MESA_sireNotas_(cfg, runId) {
  var ok = [], mal = [], vistas = {};
  try {
    (TG_gh_(cfg, '/actions/runs/' + runId + '/jobs?per_page=100').jobs || []).forEach(function (jb) {
      (TG_gh_(cfg, '/check-runs/' + jb.id + '/annotations') || []).forEach(function (n) {
        if (vistas[n.title + '|' + n.message]) return;
        vistas[n.title + '|' + n.message] = 1;
        var m = String(n.title || '').match(/^SIRE (reporte|sin reporte|sin guardar|solo reporte)\s*(\d{11})?/);
        if (!m) return;
        var txt = (m[2] ? TG_nombreEmpresa_(cfg, m[2]) + ': ' : '') + String(n.message || '').replace(/\(oficial\)/g, '(presentado)').replace(/\s*;\s*$/, '').trim();
        (m[1] === 'reporte' ? ok : mal).push(txt);
      });
    });
  } catch (e) { console.warn('SIRE seguimiento (anotaciones): ' + e.message); }
  return { ok: ok, mal: mal };
}

/** La ventana de la Mesa pregunta cómo va (y de paso lo hace avanzar). */
function MESA_sireEstado(tk, id) {
  MESA_ok_(tk);
  var raw = PropertiesService.getScriptProperties().getProperty('MESA_SRJ_' + String(id || '').replace(/[^\w-]/g, ''));
  if (!raw) return { e: 'error', txt: 'No encontré ese pedido.', fin: true };
  var j = MESA_sireAvance_(JSON.parse(raw)), et = MESA_etapa_();
  return { e: j.e, txt: j.txt || '', url: j.url || '', sinCambio: !!j.sinCambio, tarde: !!j.tarde, seg: Math.round((Date.now() - j.desde) / 1000),
    calc: j.e === 'cob' && et ? et.e : '', fin: MESA_sireFinal_(j.e) };
}

/** Disparador (respaldo si la Mesa se cerró): avanza los trabajos abiertos y borra los terminados hace más de 1 h. */
function MESA_sireSeguir__reg() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'MESA_sireSeguir') ScriptApp.deleteTrigger(t); });
  var props = PropertiesService.getScriptProperties(), todo = props.getProperties(), abiertos = 0;
  Object.keys(todo).forEach(function (k) {
    if (k.indexOf('MESA_SRJ_') !== 0) return;
    try {
      var j = JSON.parse(todo[k]);
      if (MESA_sireFinal_(j.e)) { if (Date.now() - j.t > 3600000) props.deleteProperty(k); return; }
      j = MESA_sireAvance_(j);
      if (!MESA_sireFinal_(j.e)) abiertos++;
    } catch (e) { console.warn('SIRE seguimiento: ' + e.message); }
  });
  if (abiertos) MESA_sireProgramar_();
}

/* ------------------------------------------------ ⚡ memoria (caché) de los datos de la Mesa */

/** Cambia cuando cambia algo que la Mesa muestra: recalculo de Cobranzas, la hoja de Vouchers, la de Cobranzas o un guardado de la Mesa. */
function MESA_huella_(lado, modo) {
  try {
    var ss = ssPrincipal_(), cfg = leerConfig_(ss), p = PropertiesService.getScriptProperties();
    var partes = [lado, modo, p.getProperty('MESA_ULTIMA') || '', p.getProperty('MESA_CONT') || '0',
      DriveApp.getFileById(ss.getId()).getLastUpdated().getTime()];
    if (cfg.idVouchers) partes.push(DriveApp.getFileById(cfg.idVouchers).getLastUpdated().getTime());
    try { partes.push(PropertiesService.getDocumentProperties().getProperty('ultimaActualizacion') || ''); } catch (e) {}
    return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, partes.join('|'))).slice(0, 22);
  } catch (e) { return ''; }
}
/** Un guardado de la Mesa (o un RUC escrito desde ella): la memoria ya no vale. */
function MESA_tocar_() {
  try { var p = PropertiesService.getScriptProperties(); p.setProperty('MESA_CONT', String(Number(p.getProperty('MESA_CONT') || 0) + 1)); } catch (e) {}
}
function MESA_cacheGuardar_(h, r) {
  try {
    var z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(r), 'application/json')).getBytes());
    var trozos = {}, n = 0;
    for (var i = 0; i < z.length; i += 90000) trozos['mesa_c_' + h + '_' + (n++)] = z.slice(i, i + 90000);
    if (n > 60) return;   // demasiado grande para la memoria de Google
    trozos['mesa_c_' + h] = String(n);
    CacheService.getScriptCache().putAll(trozos, 21600);
  } catch (e) { console.warn('Mesa (memoria): ' + e.message); }
}
function MESA_cacheLeer_(h) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('mesa_c_' + h) || 0);
    if (!n) return null;
    var claves = []; for (var i = 0; i < n; i++) claves.push('mesa_c_' + h + '_' + i);
    var t = c.getAll(claves), z = '';
    for (var j = 0; j < n; j++) { if (!t[claves[j]]) return null; z += t[claves[j]]; }
    return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString());
  } catch (e) { return null; }
}

/**
 * 🪶 Carga liviana: los últimos 12 meses y TODO lo pendiente (facturas con saldo, vouchers sin aplicar), más lo que esté
 * cruzado con eso (para no perder cruces al guardar). «⬇ Cargar todo el historial» pide lo completo.
 */
function MESA_liviano_(d) {
  var corte = Utilities.formatDate(new Date(Date.now() - 365 * 86400000), 'America/Lima', 'yyyy-MM-dd');
  var docOk = {}, vOk = {}, linksDe = {};
  d.links.forEach(function (l) { (linksDe[l.p] = linksDe[l.p] || []).push(l.k); });
  d.docs.forEach(function (x) { if (Math.abs(x.sal) > 0.005 || !x.f || x.f >= corte) docOk[x.k] = 1; });
  d.vouchers.forEach(function (v) { if (!v.f || v.f >= corte || !(linksDe[v.id] || []).length) vOk[v.id] = 1; });
  d.links.forEach(function (l) { if (docOk[l.k]) vOk[l.p] = 1; });        // vouchers que pagan facturas que se muestran
  d.links.forEach(function (l) { if (vOk[l.p]) docOk[l.k] = 1; });        // y todas las facturas de esos vouchers
  var nD = d.docs.length, nV = d.vouchers.length;
  d.docs = d.docs.filter(function (x) { return docOk[x.k]; });
  d.vouchers = d.vouchers.filter(function (v) { return vOk[v.id]; });
  d.links = d.links.filter(function (l) { return docOk[l.k] && vOk[l.p]; });
  d.sug = d.sug.filter(function (s) { return vOk[s.p]; });
  d.movs = d.movs.filter(function (m) { return docOk[m[0]]; });
  d.rets = d.rets.filter(function (x) { return docOk[x.k]; });
  d.parcial = { corte: corte, docs: nD, vouchers: nV };
  return d;
}

function MESA_datos_(tk, lado) {
  MESA_ok_(tk);
  lado = lado === 'Por cobrar' ? 'Por cobrar' : 'Por pagar';
  var ss = ssPrincipal_(), cfg = leerConfig_(ss);
  var rucDeNombre = {};
  cfg.grupo.forEach(function (r) { rucDeNombre[cfg.nombreEmpresa[r] || r] = r; });
  var empresas = cfg.grupo.map(function (r) { return { ruc: r, nombre: cfg.nombreEmpresa[r] || r, razon: cfg.razonEmpresa[r] || '' }; });

  // ---- 📋 Documentos
  var docs = [], porClave = {};
  var shD = ss.getSheetByName(HOJA.DOCS);
  if (shD && shD.getLastRow() > 1) {
    var n = shD.getLastRow() - 1, enc = shD.getRange(1, 1, 1, shD.getLastColumn()).getValues()[0], c = indiceColumnas_(enc);
    var v = shD.getRange(2, 1, n, enc.length).getValues();
    var iPdf = c('PDF'), fPdf = iPdf >= 0 ? shD.getRange(2, iPdf + 1, n, 1).getFormulas() : null;
    var I = { emp: c('Empresa'), tipo: c('Tipo'), cr: c('RUC contraparte'), cn: c('Contraparte'), doc: c('Documento'), f: c('Emisión'), ve: c('Vence'),
      mon: c('Moneda'), tot: c('Total'), nc: c('N/C'), ret: c('Retención'), det: c('Detracción'), otr: c('Otros desc.'), pag: c('Pagado'),
      sal: c('Saldo'), est: c('Estado'), sire: c('Registro SIRE'), prod: c('Producto'), k: c('Clave'), tc: c('T.C.', 'TC') };
    v.forEach(function (r, i) {
      if (r[I.tipo] !== lado || !r[I.k]) return;
      var er = rucDeNombre[r[I.emp]] || '';
      var cr = String(r[I.cr] || '');
      var pdf = '';
      if (fPdf && fPdf[i][0]) { var m = fPdf[i][0].match(/HYPERLINK\("([^"]+)"/i); if (m) pdf = m[1]; }
      var d = {
        k: String(r[I.k]), er: er, cr: cr, cn: String(r[I.cn] || ''), doc: String(r[I.doc] || ''),
        f: MESA_fecha_(r[I.f]), ve: MESA_fecha_(r[I.ve]), mon: String(r[I.mon] || 'PEN'),
        tot: Number(r[I.tot]) || 0, nc: Number(r[I.nc]) || 0, ret: Number(r[I.ret]) || 0, det: Number(r[I.det]) || 0,
        otr: Number(r[I.otr]) || 0, pag: Number(r[I.pag]) || 0, sal: Number(r[I.sal]) || 0, est: String(r[I.est] || ''),
        sire: I.sire >= 0 ? String(r[I.sire] || '') : '', prod: I.prod >= 0 ? String(r[I.prod] || '').slice(0, 120) : '', pdf: pdf,
        tc: I.tc >= 0 ? Number(r[I.tc]) || 0 : 0,
      };
      // Quién emite y quién recibe (para escribir ID Beneficiario / ID Usuario del voucher)
      if (lado === 'Por pagar') { d.emi = cr; d.rec = er; } else { d.emi = er; d.rec = cr; }
      docs.push(d); porClave[d.k] = d;
    });
    // Razón social completa de las empresas del grupo que no la tienen en ⚙️ Config: la de sus facturas entre empresas del grupo
    var razonDocs = {};
    docs.forEach(function (d) { if (d.cr && rucDeNombre && cfg.grupo.indexOf(d.cr) >= 0 && d.cn && !razonDocs[d.cr]) razonDocs[d.cr] = d.cn; });
    empresas.forEach(function (e) { if (!e.razon && razonDocs[e.ruc]) e.razon = razonDocs[e.ruc]; });
  }

  // ---- Vouchers (una vez cada uno: Originales manda, como en el motor)
  var vch = leerVouchers_(cfg);
  var dups = {}, refsDeCopia = {}, copias = [];
  vch.duplicados.forEach(function (d) {
    (dups[d.otra] = dups[d.otra] || []).push(d.fuente);
    var pz = String(d.id || '').split('|');   // BANCO|op|aaaammdd|monto
    copias.push({ fu: d.fuente, de: d.otra, bco: pz[0] || '', op: pz[1] || '', f: /^\d{8}$/.test(pz[2] || '') ? pz[2].slice(0, 4) + '-' + pz[2].slice(4, 6) + '-' + pz[2].slice(6) : '',
      m: Number(pz[3]) || 0, tom: (d.tomados || []).join(', ') });
    if ((d.tomados || []).indexOf('factura') >= 0) refsDeCopia[d.otra] = 1;   // la fila principal tenía «Tipo y Nº Doc.» vacío
  });
  var grupo = {}; cfg.grupo.forEach(function (r) { grupo[r] = 1; });
  var vouchers = [], porId = {}, excV = {};
  try { excV = EXC_mapa_(ss)._p || {}; } catch (e) {}   // 🚫 vouchers excluidos (Excluidas.js): tampoco salen en la Mesa
  var monV = {}; try { monV = MON_mapa_(ss); } catch (e) {}   // 🔒 montos de cruce guardados en Cobranzas (MontosCruce.js)
  vch.pagos.forEach(function (p) {
    if (excV[String(p.id)]) return;
    var pr = p.pagadorRuc || '', br = p.beneficiarioRuc || '';
    // Por pagar: paga una empresa del grupo (o no se sabe). Por cobrar: le pagan a una empresa del grupo.
    if (lado === 'Por pagar' ? (pr && !grupo[pr]) : !(grupo[br] || (!br && pr && !grupo[pr]))) return;
    var refs = String(p.refs || '').trim(), parse = parsearReferencias_(refs);
    var x = {
      id: p.id, fu: p.fuente, dups: dups[p.fuente] || [], f: MESA_fecha_(p.fecha), op: p.operacion || '', bco: p.banco || '',
      mon: p.moneda || 'PEN', m: p.monto, pr: pr, br: br, bn: p.beneficiarioNombre || '', us: p.usuario || '',
      des: String(p.descripcion || '').slice(0, 120), env: String(p.enviadoPor || '').slice(0, 40), refs: refs,
      nota: String(p.nota || '').slice(0, 80), arch: String(p.archivo || '').slice(0, 80),
      antes: refsDeCopia[p.fuente] ? '' : refs,   // lo que dice HOY la celda de la fila principal (para no pisar cambios de otros)
      rl: parse.refs.map(function (q) { return q.tipo + '_' + q.serie + '-' + q.numero; }),
      rm: parse.refs.map(function (q) { var g = (monV[p.id] || {})[MON_clave_(q)]; return q.monto != null ? q.monto : g != null ? g : null; }),   // monto por línea («=1500» o 🔒 Montos de cruce)
    };
    if (RX_DEVOLUCION_.test(refs)) x.dev = 1;                                   // ↩️ devolución: no se cruza con facturas
    else if (refs && (parse.noEntendido.length || (!parse.refs.length && refs !== '?'))) x.esp = 1;   // texto especial (PLANILLA, «adelanto»…)
    vouchers.push(x); porId[x.id] = x;
  });

  // ---- Cruces actuales (💳 Movimientos)
  var links = [], rets = [], movs = [];
  var shM = ss.getSheetByName(HOJA.MOVS);
  if (shM && shM.getLastRow() > 1) {
    var encM = shM.getRange(1, 1, 1, shM.getLastColumn()).getValues()[0], cm = indiceColumnas_(encM);
    var vm = shM.getRange(2, 1, shM.getLastRow() - 1, encM.length).getValues();
    var J = { mod: cm('Modalidad'), m: cm('Monto aplicado'), o: cm('Origen'), k: cm('Clave'), id: cm('ID pago'), op: cm('N° operación'), f: cm('Fecha'), fu: cm('Fuente'),
      bco: cm('Banco'), mp: cm('Monto del voucher'), nota: cm('Nota') };
    var junta = {};
    vm.forEach(function (r) {
      var k = String(r[J.k] || ''), id = String(r[J.id] || '');
      // 📊 Todos los movimientos de cada factura (para el estado de cuenta y la ficha): [clave, fecha, modalidad, monto, origen, operación, banco, monto del voucher, fuente, id pago, nota]
      if (porClave[k]) movs.push([k, MESA_fecha_(r[J.f]), String(r[J.mod] || ''), Number(r[J.m]) || 0, String(r[J.o] || ''), String(r[J.op] || ''), String(r[J.bco] || ''),
        Number(r[J.mp]) || 0, String(r[J.fu] || ''), id, String(r[J.nota] || '').slice(0, 80)]);
      // 🧾 Retenciones de SUNAT (y las ya reasignadas): para el modo «Retenciones»
      if (porClave[k] && r[J.mod] === MODALIDAD.RETENCION && /^(CRE|REASIG)\|/.test(id)) {
        var re = id.match(/^REASIG\|(\d+)\|(.*)$/);
        rets.push({ u: re ? re[2] : id, k: k, m: Number(r[J.m]) || 0, fila: re ? Number(re[1]) : 0, op: String(r[J.op] || ''), f: MESA_fecha_(r[J.f]) });
        return;
      }
      if (!porClave[k] || r[J.mod] !== MODALIDAD.PAGO || !porId[id]) return;
      var kk = id + '\u0001' + k;
      if (junta[kk]) { junta[kk].m = redondear2_(junta[kk].m + (Number(r[J.m]) || 0)); return; }
      junta[kk] = { p: id, k: k, m: Number(r[J.m]) || 0, o: String(r[J.o] || '') };
      links.push(junta[kk]);
    });
  }

  // ---- Sugerencias del motor (✅ Conciliar)
  var sug = [];
  var shC = ss.getSheetByName(HOJA.CONC);
  if (shC && shC.getLastRow() > 1) {
    var dc = shC.getDataRange().getValues(), ec = null;
    dc.forEach(function (r) {
      if (r[0] === '✔ Aplicar') { ec = indiceColumnas_(r); return; }
      if (!ec) return;
      if (typeof r[0] !== 'boolean') { ec = null; return; }   // terminó la tabla de sugerencias
      if (r[1] === true) return;                               // ✖ ya descartada
      var id = String(r[ec('ID pago')] || ''), ks = String(r[ec('Claves')] || '').split(',').filter(function (k) { return porClave[k]; });
      if (porId[id] && ks.length) sug.push({ p: id, ks: ks, n: String(r[ec('Motivo')] || ''), de: 'motor' });
    });
  }

  // ---- ↩️ Devoluciones ya aplicadas (para no mostrar como «sin aplicar» un depósito que el proveedor ya devolvió)
  var devs = [];
  var shDv = ss.getSheetByName(HOJA.DEVOLUCIONES);
  if (shDv && shDv.getLastRow() > 1) {
    var vd = shDv.getRange(1, 1, shDv.getLastRow(), shDv.getLastColumn()).getValues(), cd = indiceColumnas_(vd[0]);
    var iFu = cd('Fuente'), iJs = cd('Detalle (para la Mesa)'), iTx = cd('Descontado de'), iPr = cd('RUC proveedor');
    var porOp = {};   // para leer el texto «op 5344 del …» cuando aún no está la columna nueva
    vouchers.forEach(function (x) { var dg = String(x.op).replace(/\D/g, '').replace(/^0+/, ''); if (dg) (porOp[dg] = porOp[dg] || []).push(x); });
    vd.slice(1).forEach(function (r) {
      var de = String(r[iFu] || ''); if (!de) return;
      var lista = [];
      try { lista = iJs >= 0 && r[iJs] ? JSON.parse(r[iJs]) : null; } catch (e) { lista = null; }
      if (!lista) {
        lista = [];
        String(r[iTx] || '').split(' · ').forEach(function (t) {
          var m = t.match(/op\s+(\S+).*?:\s*([\d.]+)\s*$/);
          if (!m) return;
          var cands = (porOp[String(m[1]).replace(/\D/g, '').replace(/^0+/, '')] || []).filter(function (x) { return !iPr || x.br === String(r[iPr]) || x.pr === String(r[iPr]); });
          if (cands.length === 1) lista.push({ fu: cands[0].fu, m: Number(m[2]) });
        });
      }
      lista.forEach(function (a) { if (a.fu) devs.push({ de: de, a: a.fu, m: Number(a.m) || 0 }); else if (a.k) devs.push({ de: de, k: a.k, m: Number(a.m) || 0 }); });
    });
  }

  // ---- 🔁 Reasignar retenciones: filas que ya existen (para quitarlas desde la Mesa)
  var reas = [];
  var shR = ss.getSheetByName(HOJA_REASIGNAR_);
  if (shR && shR.getLastRow() > 3) {
    shR.getRange(4, 1, shR.getLastRow() - 3, 7).getDisplayValues().forEach(function (r, i) {
      if (r[0] || r[2] || r[3]) reas.push({ fila: i + 4, v: r.slice(0, 5), res: r[6] });
    });
  }

  var ultima = '';
  try { ultima = PropertiesService.getScriptProperties().getProperty('MESA_ULTIMA') || ''; } catch (e) {}
  try { ultima = PropertiesService.getDocumentProperties().getProperty('ultimaActualizacion') || ultima; } catch (e) {}
  return { lado: lado, empresas: empresas, docs: docs, vouchers: vouchers, links: links, sug: sug, ultima: ultima, rets: rets, reas: reas, copias: copias, movs: movs, devs: devs,
    modalidades: MODALIDADES_MANUAL_,
    recalculando: !!PropertiesService.getScriptProperties().getProperty('MESA_PEDIDO') };
}

/* ============================================================ guardar */

/**
 * cambios: [{id, fu, dups, antes, refs, quitar:[claves], benef, usu, reemplazar}]
 * Devuelve {mensaje, ok:[id], conflictos:[{id, fu, motivo}]}
 */
function MESA_guardar(tk, cambios) { var a = arguments; return MESA_escribiendo_(function () { return MESA_reintentar_(function () { return MESA_guardar_.apply(null, a); }); }); }
function MESA_guardar_(tk, cambios) {
  var quien = MESA_ok_(tk);
  cambios = (cambios || []).slice(0, 500);
  if (!cambios.length) return { mensaje: 'No hay cambios.', ok: [], conflictos: [] };
  var ss = ssPrincipal_(), cfg = leerConfig_(ss);
  var ssV = SpreadsheetApp.openById(cfg.idVouchers);
  var lote = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
  var ahora = new Date(), firma = '🧩 Mesa · ' + (quien || '¿?') + ' · ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy HH:mm');
  var hojas = {}, log = [], dec = [], ok = [], conflictos = [], avisos = [];

  function hoja(nombre) {
    if (hojas[nombre]) return hojas[nombre];
    var sh = ssV.getSheetByName(nombre);
    if (!sh) return (hojas[nombre] = null);
    var c = indiceColumnas_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
    return (hojas[nombre] = { sh: sh, refs: c('Tipo y N Doc', 'Tipo y Nro Doc', 'Tipo y No Doc'), benef: c('ID Beneficiario'), usu: c('ID Usuario') });
  }
  function celda(fuente, cual) {
    var p = String(fuente).split('!'), h = hoja(p[0]);
    if (!h || h[cual] < 0) return null;
    return h.sh.getRange(parseInt(p[1], 10), h[cual] + 1);
  }
  function escribir(rg, fuente, columna, antes, despues, id, texto) {
    if (String(despues) === String(antes)) return;
    if (/^\d{8,11}$/.test(String(despues))) rg.setNumberFormat('@');
    rg.setValue(despues);
    try { rg.setNote(firma + (texto ? '\n' + texto : '') + (antes !== '' ? '\nAntes: ' + antes : '')); } catch (e) {}
    log.push([ahora, quien, lote, fuente, columna, String(antes), String(despues), id]);
  }

  cambios.forEach(function (x) {
    try {
      var rR = celda(x.fu, 'refs');
      if (!rR) { conflictos.push({ id: x.id, fu: x.fu, motivo: 'No encontré la columna «Tipo y Nº Doc.» en ' + x.fu }); return; }
      var actual = String(rR.getDisplayValue() || '').trim();
      if (actual === String(x.refs || '').trim() && actual !== String(x.antes || '').trim()) { ok.push(x.id); return; }   // ya quedó guardado (reintento)
      if (actual !== String(x.antes || '').trim()) {
        conflictos.push({ id: x.id, fu: x.fu, motivo: 'Otra persona cambió «Tipo y Nº Doc.» mientras usted trabajaba (ahora dice «' + actual + '»). Recargue y revise.' });
        return;
      }
      var nuevo = String(x.refs || '').trim();
      escribir(rR, x.fu, 'Tipo y Nº Doc.', actual, nuevo, x.id, nuevo ? 'Facturas: ' + nuevo : 'Se quitaron las facturas');
      // Copias del mismo voucher (Fotos): si tienen facturas escritas, se dejan iguales (si no, el motor tomaría las viejas)
      (x.dups || []).forEach(function (fu) {
        var rd = celda(fu, 'refs');
        if (!rd) return;
        var a = String(rd.getDisplayValue() || '').trim();
        if (a && a !== nuevo && !RX_DEVOLUCION_.test(a)) escribir(rd, fu, 'Tipo y Nº Doc.', a, nuevo, x.id, 'Igual que ' + x.fu);
      });
      if (nuevo && x.benef) {
        var rB = celda(x.fu, 'benef');
        if (rB) {
          var b = aRuc_(rB.getValue());
          if (!b) escribir(rB, x.fu, 'ID Beneficiario', '', String(x.benef), x.id, 'RUC del emisor de la factura');
          else if (b !== x.benef) {
            if (x.reemplazar) escribir(rB, x.fu, 'ID Beneficiario', b, String(x.benef), x.id, 'Reemplazado: el emisor de la factura es ' + x.benef);
            else avisos.push(x.fu + ': ID Beneficiario dice ' + b + ' y la factura es de ' + x.benef + ' (no lo cambié).');
          }
        }
      }
      if (nuevo && x.usu) {
        var rU = celda(x.fu, 'usu');
        if (rU && !aRuc_(rU.getValue())) escribir(rU, x.fu, 'ID Usuario', '', String(x.usu), x.id, 'Empresa que paga (receptor de la factura)');
      }
      // Cruces automáticos quitados: que el motor no los vuelva a poner
      (x.quitar || []).forEach(function (k) { dec.push([x.id + '#NO#' + k, 'NO', k, ahora]); });
      if (!nuevo) dec.push([x.id, 'NO', '', ahora]);   // anula un ✔ confirmado anterior
      ok.push(x.id);
    } catch (e) {
      conflictos.push({ id: x.id, fu: x.fu, motivo: e.message });
    }
  });

  // 🔒 montos de cruce (MontosCruce.js): la celda queda solo con las facturas; los montos fijos van a Cobranzas
  var monCambio = false;
  cambios.forEach(function (x) {
    if (ok.indexOf(x.id) < 0 || !x.montos) return;
    try { if (MON_guardar_(ss, x.id, x.fu, x.montos, quien)) { monCambio = true; log.push([ahora, quien, lote, x.fu, '🔒 Montos de cruce', '', Object.keys(x.montos).map(function (d) { return d + '=' + Number(x.montos[d]).toFixed(2); }).join(',') || '(pasados a la celda)', x.id]); } }
    catch (e) { avisos.push(x.fu + ': no pude guardar los montos (' + e.message + ')'); }
  });
  if (dec.length) {
    var shDec = obtenerOCrearHoja_(ss, HOJA.DECISIONES);
    shDec.getRange(shDec.getLastRow() + 1, 1, dec.length, 4).setValues(dec);
    dec.forEach(function (d) { log.push([ahora, quien, lote, '_Decisiones', 'Decisión', '', d[0] + ' = NO', d[0].split('#')[0]]); });
  }
  if (log.length) {
    var shL = MESA_hojaLog_(ss);
    shL.getRange(shL.getLastRow() + 1, 1, log.length, MESA_ENC_LOG_.length).setValues(log);
    MESA_programarRecalculo_();
  }
  var msg = '💾 Guardado: ' + ok.length + ' voucher(s)' + (conflictos.length ? ' · ⚠️ ' + conflictos.length + ' sin guardar' : '') +
    (log.length ? ' · Cobranzas se recalcula en ~1 minuto.' : ' (no había nada distinto).');
  return { mensaje: msg, ok: ok, conflictos: conflictos, avisos: avisos, lote: log.length ? lote : '' };
}

/**
 * 🔁 Reasignar retenciones desde la Mesa: escribe (o borra) filas en la pestaña 🔁 Reasignar retenciones, igual
 * que a mano. nuevos: [{cre, agente, origen, destino, monto}] · quitar: [{fila, antes:[A..E]}]
 */
function MESA_reasignar(tk, nuevos, quitar, token) { var a = arguments; return MESA_escribiendo_(function () { return MESA_reintentar_(function () { return MESA_reasignar_.apply(null, a); }); }); }
function MESA_reasignar_(tk, nuevos, quitar, token) {
  var quien = MESA_ok_(tk);
  var ss = ssPrincipal_(), sh = hojaReasignar_(ss);
  var lote = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
  var ahora = new Date(), log = [], hechos = 0, avisos = [];
  // Si este mismo guardado ya se escribió (un reintento después de que Google tardó), no se repite
  var marca = token ? ' · L:' + String(token).replace(/[^a-z0-9]/gi, '') : '';
  if (marca && sh.getLastRow() >= 4 && sh.getRange(4, 6, sh.getLastRow() - 3, 1).getValues().some(function (r) { return String(r[0]).indexOf(marca) >= 0; }))
    return { mensaje: '🔁 Ya estaba guardado (no se duplicó).', lote: '', avisos: [] };
  (quitar || []).forEach(function (q) {
    var fila = Number(q.fila);
    if (!(fila >= 4)) return;
    var rg = sh.getRange(fila, 1, 1, 5), actual = rg.getDisplayValues()[0];
    if (actual.every(function (c) { return !String(c).trim(); })) return;   // ya estaba borrada
    if (JSON.stringify(actual.map(String)) !== JSON.stringify((q.antes || []).map(String))) { avisos.push('Fila ' + fila + ' cambió desde que abrió la Mesa: no la borré.'); return; }
    var crudo = rg.getValues()[0];
    sh.getRange(fila, 1, 1, 7).clearContent();
    log.push([ahora, quien, lote, HOJA_REASIGNAR_ + '!' + fila, 'Fila borrada', JSON.stringify(crudo), '', '']);
    hechos++;
  });
  // Las filas nuevas van al PRIMER HUECO de las columnas A–E (desde la fila 4). Antes iban después de la última
  // fila usada de toda la pestaña, que incluye el cuadro 💡 SUGERIDAS de la derecha, y quedaban filas vacías.
  var ultA = Math.max(sh.getLastRow(), 4);
  var libres = sh.getRange(4, 1, ultA - 3, 5).getDisplayValues().map(function (r, i) { return r.every(function (c) { return !String(c).trim(); }) ? i + 4 : 0; }).filter(Boolean);
  var siguiente = function () { return libres.length ? libres.shift() : ++ultA; };
  (nuevos || []).forEach(function (x) {
    if (!x.cre || !x.origen || !x.destino) return;
    var fila = siguiente();
    var valores = [String(x.cre), String(x.agente || ''), String(x.origen), String(x.destino), Number(x.monto) > 0 ? redondear2_(Number(x.monto)) : '',
      '🧩 Mesa · ' + (quien || '') + ' · ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy HH:mm') + marca];
    sh.getRange(fila, 1, 1, 4).setNumberFormat('@');
    sh.getRange(fila, 1, 1, 6).setValues([valores]);
    log.push([ahora, quien, lote, HOJA_REASIGNAR_ + '!' + fila, 'Fila nueva', '', JSON.stringify(valores), '']);
    hechos++;
  });
  if (log.length) { var shL = MESA_hojaLog_(ss); shL.getRange(shL.getLastRow() + 1, 1, log.length, MESA_ENC_LOG_.length).setValues(log); MESA_programarRecalculo_(); }
  return { mensaje: '🔁 Retenciones: ' + hechos + ' cambio(s) en «' + HOJA_REASIGNAR_ + '»' + (hechos ? ' · Cobranzas se recalcula en ~1 minuto.' : '') + (avisos.length ? ' · ⚠️ ' + avisos.join(' ') : ''), lote: log.length ? lote : '', avisos: avisos };
}

/**
 * ✍️ Pago sin voucher (efectivo, compensación, retención o detracción manual…): una fila en ✍️ Registro manual,
 * igual que a mano. x = {fecha:'yyyy-mm-dd', modalidad, pagador, benef, doc, monto, moneda, op, banco, obs}
 */
/**
 * ✏️ Completar datos de un voucher en la hoja de Vouchers (empresa, RUC y nombre del beneficiario, nota).
 * x = {id, fu, dups, campos: {'ID Usuario': ..., 'Empresa': ..., 'ID Beneficiario': ..., 'Proveedor (Beneficiario)': ..., 'Nota': ...}}
 * Cada celda queda con una nota y en _Mesa (↩️ Deshacer último guardado la devuelve). Las copias en Fotos se completan
 * solo si están vacías. Repetir el mismo pedido no duplica nada.
 */
function MESA_completar(tk, x, token) { var a = arguments; return MESA_escribiendo_(function () { return MESA_reintentar_(function () { return MESA_completar_.apply(null, a); }); }); }
function MESA_completar_(tk, x, token) {
  var quien = MESA_ok_(tk);
  var ss = ssPrincipal_(), cfg = leerConfig_(ss), ssV = SpreadsheetApp.openById(cfg.idVouchers);
  var lote = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
  var ahora = new Date(), firma = '✏️ Mesa · ' + (quien || '¿?') + ' · ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy HH:mm');
  var log = [], avisos = [], hechos = 0, cols = {};
  function columna(hoja, titulo) {
    var sh = ssV.getSheetByName(hoja); if (!sh) return null;
    if (!cols[hoja]) cols[hoja] = indiceColumnas_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
    var i = cols[hoja](titulo);
    return i >= 0 ? { sh: sh, i: i } : null;
  }
  function poner(fuente, titulo, valor, soloVacia) {
    var p = String(fuente).split('!'), c = columna(p[0], titulo);
    if (!c) { if (!soloVacia) avisos.push('«' + titulo + '» no existe en ' + p[0] + '.'); return; }
    var rg = c.sh.getRange(parseInt(p[1], 10), c.i + 1), antes = String(rg.getDisplayValue() || '').trim();
    if (antes === String(valor)) return;
    if (soloVacia && antes) return;
    if (/^\d{8,11}$/.test(String(valor))) rg.setNumberFormat('@');
    rg.setValue(valor);
    try { rg.setNote(firma + (antes ? '\nAntes: ' + antes : '')); } catch (e) {}
    log.push([ahora, quien, lote, fuente, titulo, antes, String(valor), x.id || '']);
    hechos++;
  }
  Object.keys(x.campos || {}).forEach(function (titulo) {
    var val = String(x.campos[titulo] == null ? '' : x.campos[titulo]).trim();
    if (!val) return;
    poner(x.fu, titulo, val, false);
    if (titulo !== 'Nota') (x.dups || []).forEach(function (fu) { poner(fu, titulo, val, true); });
  });
  if (log.length) {
    var shL = MESA_hojaLog_(ss);
    shL.getRange(shL.getLastRow() + 1, 1, log.length, MESA_ENC_LOG_.length).setValues(log);
    MESA_programarRecalculo_();
  }
  return { mensaje: hechos ? '✏️ ' + hechos + ' dato(s) escritos en ' + x.fu + ' · Cobranzas se recalcula en ~1 minuto.' : '✏️ No había nada que cambiar (ya estaba así).', lote: log.length ? lote : '', avisos: avisos };
}

/**
 * 🏢 Asignar la empresa del grupo a VARIOS vouchers de una vez (los que no la tienen). lista: [{id, fu, dups, er}].
 * Por pagar escribe «ID Usuario» y «Empresa»; por cobrar, «ID Beneficiario». Cada celda lleva su nota y se puede deshacer.
 */
function MESA_empresaVarios(tk, lado, lista) {
  return MESA_escribiendo_(function () {
    var cfg = leerConfig_(ssPrincipal_()), pagar = lado !== 'Por cobrar', n = 0, avisos = [];
    (lista || []).slice(0, 80).forEach(function (x) {
      if (cfg.grupo.indexOf(String(x.er)) < 0) return;
      var campos = {};
      if (pagar) { campos['ID Usuario'] = x.er; campos['Empresa'] = cfg.nombreEmpresa[x.er] || ''; } else campos['ID Beneficiario'] = x.er;
      try { var r = MESA_completar_(tk, { id: x.id, fu: x.fu, dups: x.dups || [], campos: campos }, null); if (!r.error) n++; (r.avisos || []).forEach(function (a) { if (avisos.indexOf(a) < 0) avisos.push(a); }); }
      catch (e) { avisos.push(x.fu + ': ' + e.message); }
    });
    return { mensaje: '🏢 Empresa escrita en ' + n + ' voucher(s) de la hoja de Vouchers (cada celda con su nota) · Cobranzas se recalcula en ~1 minuto.', avisos: avisos.slice(0, 5) };
  });
}

function MESA_manual(tk, x, token) { var a = arguments; return MESA_escribiendo_(function () { return MESA_reintentar_(function () { return MESA_manual_.apply(null, a); }); }); }
function MESA_manual_(tk, x, token) {
  var quien = MESA_ok_(tk);
  x = x || {};
  var monto = Number(x.monto);
  if (!(monto > 0)) return { error: 'Escriba un monto mayor a cero.' };
  if (!parsearReferencias_(x.doc).refs.length) return { error: 'Falta la factura (ej. 01_E001-123).' };
  if (MODALIDADES_MANUAL_.indexOf(x.modalidad) < 0) return { error: 'Elija la modalidad.' };
  var m = String(x.fecha || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  var fecha = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  var ss = ssPrincipal_(), sh = ss.getSheetByName(HOJA.MANUAL);
  if (!sh) return { error: 'Falta la hoja ' + HOJA.MANUAL + ' (⚙️ Instalar / reparar).' };
  var marca = token ? ' · L:' + String(token).replace(/[^a-z0-9]/gi, '') : '';
  if (marca && sh.getLastRow() >= 2 && sh.getRange(2, 10, sh.getLastRow() - 1, 1).getValues().some(function (r) { return String(r[0]).indexOf(marca) >= 0; }))
    return { mensaje: '✍️ Ya estaba registrado (no se duplicó).', fila: 0, lote: '' };
  // primera fila libre (columna Documento y Monto vacías)
  var n = Math.max(sh.getLastRow(), 1), v = n > 1 ? sh.getRange(2, 1, n - 1, 6).getValues() : [], fila = n + 1;
  for (var i = 0; i < v.length; i++) { if (!v[i][4] && !v[i][5] && !v[i][0]) { fila = i + 2; break; } }
  var ahora = new Date();
  var valores = [fecha, x.modalidad, String(x.pagador || ''), String(x.benef || ''), String(x.doc), redondear2_(monto), String(x.moneda || 'PEN'),
    String(x.op || ''), String(x.banco || (/efectivo/i.test(x.modalidad) ? 'EFECTIVO' : '')),
    (String(x.obs || '').trim() ? String(x.obs).trim() + ' · ' : '') + '🧩 Mesa · ' + (quien || '') + ' · ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy HH:mm') + marca];
  sh.getRange(fila, 3, 1, 2).setNumberFormat('@');
  sh.getRange(fila, 1, 1, 10).setValues([valores]);
  var shL = MESA_hojaLog_(ss), lote = Utilities.formatDate(ahora, 'America/Lima', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
  shL.getRange(shL.getLastRow() + 1, 1, 1, MESA_ENC_LOG_.length).setValues([[ahora, quien, lote, HOJA.MANUAL + '!' + fila, 'Fila nueva', '', JSON.stringify(valores.map(function (z) { return z instanceof Date ? Utilities.formatDate(z, 'America/Lima', 'dd/MM/yyyy') : z; })), '']]);
  MESA_programarRecalculo_();
  return { mensaje: '✍️ Registrado en ' + HOJA.MANUAL + ' (fila ' + fila + '): ' + x.modalidad + ' ' + (x.moneda || 'PEN') + ' ' + redondear2_(monto).toFixed(2) + ' a ' + x.doc + '. Cobranzas se recalcula en ~1 minuto.', fila: fila, lote: lote };
}

/**
 * 📜 Historial de guardados: lo último escrito desde la Mesa (o copiado de Fotos), y si cada celda de Vouchers
 * SIGUE diciendo lo que se escribió (✅) o alguien la cambió después (⚠️).
 */
function MESA_historial(tk) {
  var quien = MESA_ok_(tk);
  return MESA_reintentar_(function () {
    var ss = ssPrincipal_(), sh = ss.getSheetByName(MESA_HOJA_LOG_);
    if (!sh || sh.getLastRow() < 2) return { filas: [] };
    var n = Math.min(80, sh.getLastRow() - 1), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, MESA_ENC_LOG_.length).getValues().reverse();
    var cfg = leerConfig_(ss), ssV = null, cols = {}, shs = {};
    var filas = v.map(function (r) {
      var f = { fecha: r[0] instanceof Date ? Utilities.formatDate(r[0], 'America/Lima', 'dd/MM HH:mm') : String(r[0]), quien: String(r[1]), lote: String(r[2]), fuente: String(r[3]), col: String(r[4]),
        antes: String(r[5]).slice(0, 80), despues: String(r[6]).slice(0, 80), mio: String(r[1]) === quien, sigue: '' };
      var p = f.fuente.split('!');
      if (/^(Originales|Fotos)$/.test(p[0]) && f.col && !/^Fila /.test(f.col)) {
        try {
          ssV = ssV || SpreadsheetApp.openById(cfg.idVouchers);
          var shV = shs[p[0]] = shs[p[0]] || ssV.getSheetByName(p[0]);
          if (!cols[p[0]]) cols[p[0]] = indiceColumnas_(shV.getRange(1, 1, 1, shV.getLastColumn()).getValues()[0]);
          var ci = f.col === 'Tipo y Nº Doc.' ? cols[p[0]]('Tipo y N Doc', 'Tipo y Nro Doc', 'Tipo y No Doc') : cols[p[0]](f.col);
          if (ci >= 0) { var act = String(shV.getRange(parseInt(p[1], 10), ci + 1).getDisplayValue()).trim(); f.ahora = act.slice(0, 80); f.sigue = act.toUpperCase() === String(r[6]).trim().toUpperCase() ? 'si' : 'no'; }
        } catch (e) {}
      }
      return f;
    });
    var et = MESA_etapa_();
    return { filas: filas, recalc: PropertiesService.getScriptProperties().getProperty('MESA_PEDIDO') ? (et ? et.e : 'cola') : '', ultima: PropertiesService.getScriptProperties().getProperty('MESA_ULTIMA') || '' };
  });
}

function MESA_hojaLog_(ss) {
  var sh = ss.getSheetByName(MESA_HOJA_LOG_);
  if (!sh) {
    sh = ss.insertSheet(MESA_HOJA_LOG_);
    sh.getRange(1, 1, 1, MESA_ENC_LOG_.length).setValues([MESA_ENC_LOG_]).setFontWeight('bold');
    sh.setFrozenRows(1);
    try { sh.hideSheet(); } catch (e) {}
  }
  return sh;
}

/** ↩️ Deshacer el último guardado de esta persona (solo lo que nadie cambió después). */
function MESA_deshacer(tk) { var q = MESA_ok_(tk); return MESA_escribiendo_(function () { return MESA_reintentar_(function () { return MESA_deshacerQuien_(q, ''); }); }); }

/**
 * ✍️ Mientras la Mesa escribe en las hojas (💾 Guardar, retenciones, pago sin voucher, ↩️ Deshacer), queda una
 * marca con la hora. El recálculo (⚡ Recalcular ahora o el automático) espera a que se borre, para no
 * calcular con los datos a medio escribir. Si quedara colgada (Google cortó), vale solo 3 minutos.
 */
function MESA_escribiendo_(fn) {
  var p = PropertiesService.getScriptProperties(), marca = String(Date.now()) + Math.random();
  p.setProperty('MESA_ESCRIBIENDO', marca);
  try { return fn(); } finally { MESA_tocar_(); if (p.getProperty('MESA_ESCRIBIENDO') === marca) p.deleteProperty('MESA_ESCRIBIENDO'); }
}
/** Espera (hasta ~90 s) a que termine de escribirse lo que se está guardando. Devuelve los segundos que esperó. */
function MESA_esperarEscritura_() {
  var p = PropertiesService.getScriptProperties(), t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    var m = p.getProperty('MESA_ESCRIBIENDO');
    if (!m || Date.now() - parseFloat(m) > 180000) break;
    Utilities.sleep(2000);
  }
  return Math.round((Date.now() - t0) / 1000);
}

/** Deshace el último lote (sin deshacer) de «quien»; con prefijo, solo lotes que empiezan así (ej. 'VCO-'). */
function MESA_deshacerQuien_(quien, prefijo) {
  var ss = ssPrincipal_(), sh = ss.getSheetByName(MESA_HOJA_LOG_);
  if (!sh || sh.getLastRow() < 2) return { mensaje: 'No hay nada guardado desde la Mesa.' };
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, MESA_ENC_LOG_.length).getValues();
  // El guardado más reciente de esta persona que todavía no se deshizo (se puede deshacer uno tras otro)
  var deshechos = {}, lote = '';
  v.forEach(function (r) { if (/^↩️ /.test(String(r[2]))) deshechos[String(r[2]).slice(3)] = 1; });
  for (var i = v.length - 1; i >= 0; i--) {
    var l = String(v[i][2]);
    if (String(v[i][1]) === quien && !/^↩️/.test(l) && !deshechos[l] && (!prefijo || l.indexOf(prefijo) === 0)) { lote = l; break; }
  }
  if (!lote) return { mensaje: 'No encontré cambios suyos (sin deshacer) para deshacer.' };
  var cfg = leerConfig_(ss), ssV = SpreadsheetApp.openById(cfg.idVouchers), cols = {};
  var filas = v.filter(function (r) { return String(r[2]) === lote; }).reverse();
  var hechos = 0, saltados = [], log = [], ahora = new Date();
  filas.forEach(function (r) {
    var fuente = String(r[3]), columna = String(r[4]);
    if (columna === 'Fila nueva' || columna === 'Fila borrada') {   // ✍️ Registro manual / 🔁 Reasignar (en esta hoja)
      var q = fuente.split('!'), shX = ss.getSheetByName(q[0]), fx = parseInt(q[1], 10);
      if (!shX) return;
      var ncol = q[0] === HOJA.MANUAL ? 10 : 6;
      var rgx = shX.getRange(fx, 1, 1, ncol), act = rgx.getValues()[0].map(function (c) {
        return c instanceof Date ? Utilities.formatDate(c, 'America/Lima', 'dd/MM/yyyy') : c;
      });
      if (columna === 'Fila nueva') {
        var esperado = JSON.parse(String(r[6]) || '[]');
        var igual = act.every(function (c, i) {
          var e = esperado[i];
          if (e == null) return true;
          if (typeof e === 'number') return Math.abs(aNumero_(c) - e) < 0.005;
          return String(c).trim() === String(e).trim();
        });
        if (!igual) { saltados.push(fuente + ' (alguien la cambió)'); return; }
        shX.getRange(fx, 1, 1, q[0] === HOJA.MANUAL ? 10 : 7).clearContent();
      } else {
        if (act.some(function (c) { return String(c == null ? '' : c).trim(); })) { saltados.push(fuente + ' (ya tiene otros datos)'); return; }
        var vals = JSON.parse(String(r[5]) || '[]');
        if (vals.length) shX.getRange(fx, 1, 1, vals.length).setValues([vals]);
      }
      log.push([ahora, quien, '↩️ ' + lote, fuente, columna, String(r[6]), String(r[5]), '']);
      hechos++;
      return;
    }
    if (fuente === '_Decisiones') {
      var shDec = ss.getSheetByName(HOJA.DECISIONES), clave = String(r[6]).replace(/ = NO$/, '');
      if (!shDec || shDec.getLastRow() < 2) return;
      var dv = shDec.getRange(2, 1, shDec.getLastRow() - 1, 2).getValues();
      for (var j = dv.length - 1; j >= 0; j--) {
        if (String(dv[j][0]) === clave && dv[j][1] === 'NO') { shDec.deleteRow(j + 2); hechos++; break; }
      }
      return;
    }
    var p = fuente.split('!'), shV = ssV.getSheetByName(p[0]);
    if (!shV) return;
    if (!cols[p[0]]) cols[p[0]] = indiceColumnas_(shV.getRange(1, 1, 1, shV.getLastColumn()).getValues()[0]);
    var ci = columna === 'Tipo y Nº Doc.' ? cols[p[0]]('Tipo y N Doc', 'Tipo y Nro Doc', 'Tipo y No Doc') : cols[p[0]](columna);
    if (ci < 0) return;
    var rg = shV.getRange(parseInt(p[1], 10), ci + 1), actual = String(rg.getDisplayValue() || '').trim();
    if (actual.toUpperCase() !== String(r[6]).trim().toUpperCase()) { saltados.push(fuente + ' (' + columna + ' ya dice «' + actual + '»)'); return; }
    rg.setValue(r[5]);
    try { rg.setNote('↩️ Deshecho desde la Mesa · ' + quien + ' · ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy HH:mm')); } catch (e) {}
    log.push([ahora, quien, '↩️ ' + lote, fuente, columna, String(r[6]), String(r[5]), r[7]]);
    hechos++;
  });
  if (!log.length) log.push([ahora, quien, '↩️ ' + lote, '', '', '', '', '']);
  sh.getRange(sh.getLastRow() + 1, 1, log.length, MESA_ENC_LOG_.length).setValues(log);
  MESA_programarRecalculo_();
  return { mensaje: '↩️ Deshice ' + hechos + ' cambio(s) del guardado ' + lote + (saltados.length ? '. No toqué ' + saltados.length + ' porque alguien los cambió después: ' + saltados.slice(0, 5).join('; ') : '') + '. Cobranzas se recalcula en ~1 minuto.' };
}

/* ============================================================ recálculo después de guardar */

function MESA_programarRecalculo_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('MESA_PEDIDO', String(Date.now()));
  var et = MESA_etapa_();
  if (!et || et.e !== 'calc') props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'cola', t: Date.now() }));
  var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'MESA_recalcular'; });
  if (!ya) ScriptApp.newTrigger('MESA_recalcular').timeBased().after(30 * 1000).create();
}
function MESA_etapa_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('MESA_ETAPA') || 'null'); } catch (e) { return null; } }

function MESA_recalcular__reg() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'MESA_recalcular') ScriptApp.deleteTrigger(t); });
  MESA_esperarEscritura_();
  var props = PropertiesService.getScriptProperties(), pedido = props.getProperty('MESA_PEDIDO');
  props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'calc', t: Date.now() }));
  var r = '';
  try { r = actualizarTodo_(true); } catch (e) { r = 'ERROR ' + e.message; }
  if (/en curso/.test(r)) {   // la actualización automática de cada 10 min está corriendo: se espera a que termine
    props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'espera', t: Date.now() }));
    ScriptApp.newTrigger('MESA_recalcular').timeBased().after(60 * 1000).create(); return;
  }
  props.setProperty('MESA_RESULTADO', String(r).slice(0, 300));
  if (props.getProperty('MESA_PEDIDO') === pedido) { props.deleteProperty('MESA_PEDIDO'); props.deleteProperty('MESA_ETAPA'); }
  else { props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'cola', t: Date.now() })); ScriptApp.newTrigger('MESA_recalcular').timeBased().after(30 * 1000).create(); }   // alguien guardó mientras tanto
  props.setProperty('MESA_ULTIMA', new Date().toISOString());
}

/**
 * ⚡ Recalcular ahora: recalcula Cobranzas en este mismo momento (sin esperar el arranque de Google ni la
 * actualización de cada 10 minutos). Si ya hay un recálculo corriendo, lo dice y no empieza otro.
 */
function MESA_recalcularAhora(tk) {
  MESA_ok_(tk);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    var et = MESA_etapa_();
    return { enCurso: true, mensaje: '⏳ Ya se está recalculando' + (et && et.e === 'calc' ? ' (lleva ' + Math.round((Date.now() - et.t) / 1000) + ' s)' : '') + ': espere a que termine, la Mesa se recarga sola.' };
  }
  lock.releaseLock();
  var esperado = MESA_esperarEscritura_();   // si alguien está guardando, primero termina de escribir
  try { TG_ss_(); } catch (e) {}   // en la ventana aparte no hay «hoja activa»: se fija la de Cobranzas
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'MESA_recalcular') ScriptApp.deleteTrigger(t); });
  var props = PropertiesService.getScriptProperties(), pedido = props.getProperty('MESA_PEDIDO'), t0 = Date.now();
  props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'calc', t: t0 }));
  if (!pedido) props.setProperty('MESA_PEDIDO', String(t0));
  var r;
  try { r = actualizarTodo_(true); } catch (e) {
    props.deleteProperty('MESA_ETAPA');
    MESA_programarRecalculo_();   // que lo intente de nuevo solo
    return { error: '❌ No terminó: ' + e.message + ' · Se vuelve a intentar solo en ~1 minuto.' };
  }
  if (/en curso/.test(r)) { props.setProperty('MESA_ETAPA', JSON.stringify({ e: 'espera', t: Date.now() })); MESA_programarRecalculo_(); return { enCurso: true, mensaje: '⏳ ' + r }; }
  props.deleteProperty('MESA_PEDIDO'); props.deleteProperty('MESA_ETAPA');
  props.setProperty('MESA_RESULTADO', String(r).slice(0, 300)); props.setProperty('MESA_ULTIMA', new Date().toISOString());
  return { ok: true, mensaje: (esperado > 2 ? '⏳ Esperó ' + esperado + ' s a que terminara de guardarse · ' : '') + '✅ ' + r };
}

/**
 * La página pregunta si ya terminó el recálculo: {recalculando, etapa, seg, cortado, resultado}.
 * Si Google cortó el recálculo (límite de 6 minutos por ejecución), el aviso no se queda pegado: se libera y
 * la actualización automática de cada 10 minutos lo completa.
 */
function MESA_estado(tk) {
  MESA_ok_(tk);
  var p = PropertiesService.getScriptProperties(), pedido = Number(p.getProperty('MESA_PEDIDO') || 0), et = MESA_etapa_(), ahora = Date.now();
  var res = { recalculando: !!pedido, ultima: p.getProperty('MESA_ULTIMA') || '', resultado: p.getProperty('MESA_RESULTADO') || '' };
  if (!pedido) return res;
  res.etapa = et ? et.e : 'cola'; res.seg = Math.round((ahora - (et ? et.t : pedido)) / 1000); res.total = Math.round((ahora - pedido) / 1000);
  var hayTrigger = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'MESA_recalcular'; });
  if (res.etapa === 'calc' && res.seg > 420) {   // pasó el límite de Google: se cortó
    p.deleteProperty('MESA_PEDIDO'); p.deleteProperty('MESA_ETAPA');
    return { recalculando: false, cortado: true, ultima: res.ultima, resultado: res.resultado };
  }
  if (res.etapa !== 'calc' && !hayTrigger && res.seg > 120) ScriptApp.newTrigger('MESA_recalcular').timeBased().after(10 * 1000).create();   // se perdió el aviso: se vuelve a pedir
  return res;
}

/* ============================================================ ver voucher y factura */

/** Archivo para ver en la Mesa: {nombre, mime, b64} o {url} o {error}. tipo = 'v' (fuente) | 'f' (enlace PDF). */
function MESA_archivo(tk, tipo, ref) { var a = arguments; return MESA_reintentar_(function () { return MESA_archivo_.apply(null, a); }); }
/**
 * 🧾 Comprobante de retención (CRE): lo busca en la hoja «Retenciones · Grupo» (pestañas Emitidas y Recibidas)
 * por su número y las dos empresas, y devuelve su PDF (copiado a Drive por esa hoja) con sus datos.
 * q = {cre: 'E001-51', emp: RUC de la empresa del grupo, contra: RUC del proveedor o del agente}
 */
function MESA_comprobanteRet_(cfg, q) {
  if (!cfg.idRetenciones) return { error: 'Falta el ID de la hoja de Retenciones en ⚙️ Config de Cobranzas.' };
  var norm = function (s) { var m = String(s || '').toUpperCase().match(/([A-Z0-9]{4})\s*-\s*0*(\d+)/); return m ? m[1] + '-' + Number(m[2]) : String(s || '').trim(); };
  var buscado = norm(q.cre), ss = SpreadsheetApp.openById(cfg.idRetenciones), hallado = null;
  ['Emitidas', 'Recibidas'].some(function (nombre) {
    var sh = ss.getSheetByName(nombre);
    if (!sh || sh.getLastRow() < 4) return false;
    var enc = sh.getRange(3, 1, 1, sh.getLastColumn()).getValues()[0], c = indiceColumnas_(enc);
    var iC = c('Comprobante'), iE = c('RUC empresa'), iO = c(nombre === 'Emitidas' ? 'RUC proveedor' : 'RUC agente'), iP = c('PDF');
    if (iC < 0 || iE < 0) return false;
    var n = sh.getLastRow() - 3, v = sh.getRange(4, 1, n, sh.getLastColumn()).getValues();
    for (var i = 0; i < n; i++) {
      if (norm(v[i][iC]) !== buscado) continue;
      var e = aRuc_(v[i][iE]), o = iO >= 0 ? aRuc_(v[i][iO]) : '';
      if (q.emp && e && e !== q.emp && e !== q.contra) continue;
      if (q.contra && o && o !== q.contra && o !== q.emp) continue;
      var url = '';
      if (iP >= 0) {
        var rg = sh.getRange(i + 4, iP + 1);
        try { var rt = rg.getRichTextValue(); url = rt && rt.getLinkUrl() || ''; } catch (x) {}
        if (!url) { var fo = String(rg.getFormula() || ''); var mm = fo.match(/HYPERLINK\("([^"]+)"/i); url = mm ? mm[1] : ''; }
      }
      var dato = function (t) { var j = c(t); return j >= 0 ? v[i][j] : ''; };
      var f = dato('Fecha emisión');
      hallado = { url: url, pestana: nombre, datos: {
        comprobante: String(v[i][iC]), fecha: f instanceof Date ? Utilities.formatDate(f, 'America/Lima', 'dd/MM/yyyy') : String(f || ''),
        empresa: String(dato('Empresa') || ''), contraparte: String(dato(nombre === 'Emitidas' ? 'Proveedor (retenido)' : 'Agente de retención') || ''),
        retenido: Number(dato('Importe retenido S/')) || 0, pagado: Number(dato('Importe pagado S/')) || 0,
        facturas: Number(dato('N° facturas')) || 0, estado: String(dato('Estado') || ''), tasa: dato('Tasa %') } };
      return true;
    }
    return false;
  });
  if (!hallado) return { error: 'No encontré el comprobante ' + buscado + ' en la hoja de Retenciones (¿falta descargarlo de SUNAT?).' };
  if (!hallado.url) return { error: 'El comprobante ' + buscado + ' está en la hoja de Retenciones (' + hallado.pestana + ') pero su PDF aún no se copió a Drive (hoja Retenciones → 🔄 Actualizar).', datos: hallado.datos };
  var r = MESA_factura_(hallado.url);
  r.datos = hallado.datos;
  return r;
}

function MESA_archivo_(tk, tipo, ref) {
  MESA_ok_(tk);
  var ss = ssPrincipal_(), cfg = leerConfig_(ss);
  try {
    if (tipo === 'd') {   // un archivo de Drive elegido de la lista (cuando hay varios con el mismo nombre)
      var fd = DriveApp.getFileById(String(ref));
      return MESA_blob_(fd.getBlob(), fd.getUrl());
    }
    if (tipo === 'f') return MESA_factura_(String(ref || ''));
    if (tipo === 'r') return MESA_comprobanteRet_(cfg, JSON.parse(String(ref)));
    var p = String(ref).split('!'), sh = SpreadsheetApp.openById(cfg.idVouchers).getSheetByName(p[0]);
    if (!sh) return { error: 'No existe la pestaña ' + p[0] + ' en la hoja de Vouchers.' };
    var fila = parseInt(p[1], 10), enc = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], c = indiceColumnas_(enc);
    var iArch = c('Archivo Original'), iPag = c('Pagina', 'Página');
    var archivo = iArch >= 0 ? String(sh.getRange(fila, iArch + 1).getValue() || '').trim() : '';
    var pagina = iPag >= 0 ? Number(sh.getRange(fila, iPag + 1).getValue()) || 1 : 1;
    var norm = enc.map(normHeader_), celdaImg = null;
    for (var i = 0; i < norm.length; i++) {
      if (!/imagen/.test(norm[i])) continue;
      var val = sh.getRange(fila, i + 1).getValue();
      if (val && typeof val === 'object' && typeof val.getContentUrl === 'function') { celdaImg = val; break; }
    }
    // Archivos con ese nombre en Drive (sin los de la papelera), el más nuevo primero
    var archivos = [];
    if (archivo) {
      var it = DriveApp.getFilesByName(archivo);
      while (it.hasNext() && archivos.length < 8) { var f = it.next(); if (!f.isTrashed()) archivos.push(f); }
    }
    archivos.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
    var info = { archivo: archivo, pagina: pagina, fuente: String(ref),
      archivos: archivos.map(function (f) { return { id: f.getId(), nombre: f.getName(), fecha: Utilities.formatDate(f.getDateCreated(), 'America/Lima', 'dd/MM/yyyy HH:mm'), mb: Math.round(f.getSize() / 104857.6) / 10 }; }) };
    var mezcla = function (r) { for (var k in info) if (r[k] == null) r[k] = info[k]; return r; };
    // 1) La imagen de la celda es la de ESTA fila (la más segura cuando hay varios archivos con el mismo nombre)
    if (celdaImg) {
      var u = '';
      try { u = celdaImg.getContentUrl(); } catch (e) {}
      if (u) {
        try {
          var resp = UrlFetchApp.fetch(u, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
          if (resp.getResponseCode() === 200) return mezcla(MESA_blob_(resp.getBlob(), ''));
        } catch (e) {}
        info.urlImg = u;
      }
    }
    // 2) El archivo original (si es PDF, la página de la fila se muestra en la Mesa)
    if (archivos.length) {
      var r = mezcla(MESA_blob_(archivos[0].getBlob(), archivos[0].getUrl()));
      if (archivos.length > 1) r.aviso = 'Hay ' + archivos.length + ' archivos llamados «' + archivo + '»: se muestra el más nuevo. Elija otro abajo si no es este.';
      return r;
    }
    if (info.urlImg) { info.url = info.urlImg; return info; }
    info.error = !archivo ? 'Esta fila no tiene «Archivo Original» ni imagen en la celda.' :
      'No hay imagen en la celda y no existe en Drive ningún archivo llamado «' + archivo + '» (¿se borró o se le cambió el nombre?).';
    return info;
  } catch (e) {
    return { error: e.message, fuente: String(ref) };
  }
}

/** PDF de la factura: un archivo de Drive o el enlace público donde el robot del SIRE guarda los PDF. */
function MESA_factura_(url) {
  if (!url) return { error: 'Esta factura no tiene PDF guardado (columna PDF vacía en 📋 Documentos).' };
  var drive = url.match(/(?:drive|docs)\.google\.com\/.*?(?:\/d\/|[?&]id=)([-\w]{20,})/);
  if (drive) return MESA_blob_(DriveApp.getFileById(drive[1]).getBlob(), url);
  if (!/^https?:\/\//i.test(url)) return { error: 'El enlace del PDF no es válido: ' + url.slice(0, 120) };
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  var code = resp.getResponseCode();
  if (code !== 200) return { url: url, error: code === 404 ? 'El PDF ya no está en ese enlace (404). Puede volver a descargarlo con el robot del SIRE.' : 'No pude descargar el PDF (HTTP ' + code + ').' };
  var blob = resp.getBlob(), tipo = String(blob.getContentType() || '');
  if (!/pdf|image/i.test(tipo) && /\.pdf(\?|$)/i.test(url)) blob.setContentType('application/pdf');
  return MESA_blob_(blob, url);
}

function MESA_blob_(blob, url) {
  var b = blob.getBytes();
  if (b.length > 15 * 1024 * 1024) return { url: url, error: 'El archivo pesa ' + Math.round(b.length / 1048576) + ' MB: es muy grande para verlo aquí. Ábralo con el enlace.' };
  var mime = blob.getContentType() || '';
  if (!mime || mime === 'application/octet-stream') { var h = b.slice(0, 4).map(function (x) { return String.fromCharCode(x & 255); }).join(''); if (h === '%PDF') mime = 'application/pdf'; }
  return { nombre: blob.getName(), mime: mime, b64: Utilities.base64Encode(b), url: url };
}

/* ============================================================ 🤖 IA y 🔎 RUC */

/**
 * La IA propone qué facturas paga cada voucher de UNA contraparte y empresa (la misma IA de 🤝 Conciliar con IA).
 * vids: vouchers a conciliar; ks: facturas candidatas (con saldo). Devuelve [{p, ks, n, conf}] (líneas punteadas).
 */
function MESA_ia(tk, vouchers, docs, contra) {
  MESA_ok_(tk);
  var ss = ssPrincipal_();
  var ia = CIA_ia_(CIA_hoja_(ss));
  if (!ia.clave) return { error: 'Falta la clave de IA: menú 🧠 Asistente IA → 🔑 Guardar clave de IA (de esta pestaña).' };
  var f = function (s) { var m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  var gv = (vouchers || []).slice(0, 40).map(function (v) {
    return { p: { fecha: f(v.f), banco: v.bco, operacion: v.op, monto: Number(v.m) || 0, moneda: v.mon, beneficiarioNombre: v.bn, descripcion: v.des }, regla: null, det: { ruc: contra.ruc || 'x', candidatos: [] } };
  });
  var ds = (docs || []).slice(0, 150).map(function (d) {
    return { doc: d.doc, k: d.k, emision: f(d.f), vence: f(d.ve), total: +d.tot || 0, nc: +d.nc || 0, retencion: +d.ret || 0, detraccion: +d.det || 0, pagado: +d.pag || 0, saldo: +d.sal || 0, moneda: d.mon };
  });
  if (!gv.length || !ds.length) return { error: 'Elija un proveedor (o cliente) con vouchers sin aplicar y facturas con saldo.' };
  var r = CIA_preguntarIA_(ia, gv, ds, { porCobrar: !!contra.porCobrar, nombre: contra.nombre || '', ruc: contra.ruc || '', empresa: contra.empresa || '' });
  var out = [];
  Object.keys(r).forEach(function (i) {
    var a = r[i];
    if (!a.docs.length) return;
    out.push({ p: vouchers[i].id, ks: a.docs.map(function (d) { return d.k; }), n: '🤖 ' + a.tipo + ' · ' + a.confianza + '% · ' + a.motivo, conf: a.confianza, de: 'ia' });
  });
  return { sug: out, mensaje: '🤖 La IA propuso ' + out.length + ' cruce(s) para ' + gv.length + ' voucher(s).' };
}

function MESA_filas_(fuentes) {
  return (fuentes || []).slice(0, 300).filter(function (f) { return /^[^!]+!\d+$/.test(String(f)); });
}
function MESA_rucRapido(tk, fuentes) { MESA_ok_(tk); return TGQ_rucDeFilas_(ssPrincipal_(), MESA_filas_(fuentes)); }
function MESA_rucAplicar(tk, ids) { MESA_ok_(tk); MESA_tocar_(); return ANX_aplicarDet_(ssPrincipal_(), ids || [], false); }
function MESA_rucExternos(tk, fuentes) { MESA_ok_(tk); return TGQ_rucExternos_(ssPrincipal_(), MESA_filas_(fuentes)); }
function MESA_rucEstado(tk, id) { MESA_ok_(tk); return TGQ_rucEstado_(String(id || '')); }
function MESA_rucOtro(tk, nombre, filas) { MESA_ok_(tk); return TGQ_rucOtroNombre_(ssPrincipal_(), nombre, filas); }
function MESA_rucElegir(tk, prov, filas, ruc, det) { MESA_ok_(tk); MESA_tocar_(); return TGQ_rucElegirFilas_(ssPrincipal_(), prov, filas, ruc, det); }

/* ============================================================ Telegram / WhatsApp: «mesa» */

var MESA_RX_ = /^\s*\/?(mesa|mesa de conciliaci[oó]n|abrir (la )?mesa)\s*[.!]?\s*$/i;

function MESA_textoEnlace_(quien) {
  var url = MESA_enlace_(quien);
  return { url: url, texto: '🧩 Mesa de conciliación (facturas ↔ vouchers). Ábrala aquí (vale 6 horas desde el último uso; no la reenvíe):\n' + url };
}
