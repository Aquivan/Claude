/**
 * ⚡ SIRE rápido DIRECTO desde el bot (Telegram y WhatsApp) — 02/12/2026.
 *
 * Antes el «⚡ SIRE rápido» del bot iba siempre por GitHub (minutos: esperar una máquina, instalar, etc.). Ahora el bot le
 * pide el reporte a la hoja «Descarga Sire completa» (su aplicación web, acción 'sdir' de Webhook.js → SDIR_puente_ en
 * SireDirecto.js): lo mismo que el menú de la hoja «⚡ Actualizar SIRE directo de SUNAT (sin GitHub)», que tarda segundos.
 *  · Todas las empresas a la vez (UrlFetchApp.fetchAll); cada llamada trabaja hasta 45 s y se repite hasta ~4 min
 *    (lo que SUNAT no terminó se retoma con el MISMO pedido).
 *  · Lo que no se pudo directo (empresa sin credenciales del SIRE directo, error, o SUNAT muy lento) se pide por
 *    GitHub como antes, solo para esas empresas, y se avisa.
 * La dirección de la hoja la escribe el workflow «Desplegar Cobranzas» en TG_SireWeb.js; la llave va en los metadatos
 * de la hoja del SIRE ('SIRE_PUENTE'). Apagar: «sire directo: no» (todo por GitHub, como antes) · «sire directo: sí».
 */

var TGSD_ONOFF_RX_ = /^\s*\/?sire\s+directo\s*:?\s*(s[ií]|no)\s*[.!]?\s*$/i;
var TGSD_MAX_ = 36;          // combinaciones empresa × mes por pedido directo (más: GitHub)
var TGSD_TOTAL_MS_ = 230000; // tiempo total del bot esperando a la hoja del SIRE

function TGSD_onOff_(texto) {
  var m = String(texto || '').match(TGSD_ONOFF_RX_);
  if (!m) return null;
  var no = /^no$/i.test(m[1]);
  PropertiesService.getScriptProperties().setProperty('TGSD_NO', no ? '1' : '0');
  return no ? '⚪ Listo: el ⚡ SIRE rápido vuelve a ir por GitHub (minutos). Para volver al directo: «sire directo: sí».'
    : '🟢 Listo: el ⚡ SIRE rápido va directo a SUNAT (segundos), como el menú de la hoja. Para ir por GitHub: «sire directo: no».';
}

/** ¿Se puede ir directo? (encendido y la hoja del SIRE tiene su aplicación web anotada) */
function TGSD_puede_() {
  try {
    if (PropertiesService.getScriptProperties().getProperty('TGSD_NO') === '1') return false;
    if (typeof TG_kfActivo_ === 'function' && TG_kfActivo_()) return false;   // ⚡ con Kontaflux no se usa la hoja SIRE antigua
    return typeof TG_SIRE_WEB_ !== 'undefined' && /^https:\/\/script\.google\.com\//.test(TG_SIRE_WEB_);
  } catch (e) { return false; }
}

/** Llave del puente (metadato 'SIRE_PUENTE' en la hoja del SIRE; se crea la primera vez). */
function TGSD_llave_(cfg) {
  if (!cfg.idSire) throw new Error('falta el «ID Sheet del SIRE» en la pestaña 🤖 Telegram');
  var libro = SpreadsheetApp.openById(cfg.idSire);
  var m = libro.createDeveloperMetadataFinder().withKey('SIRE_PUENTE').find(), k = m.length ? String(m[0].getValue() || '') : '';
  if (k.length < 40) {
    k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    m.forEach(function (x) { try { x.remove(); } catch (e) {} });
    libro.addDeveloperMetadata('SIRE_PUENTE', k, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
  }
  return k;
}

/**
 * Baja directo. acc = {empresa:'todas'|'ruc,ruc', desde, hasta, tipo}; aviso(texto) se llama con el avance.
 * → {hechos:[{ruc, periodo, ...}], github:[{ruc, periodos, motivo}], seg}
 */
function TGSD_bajar_(cfg, acc, aviso) {
  var t0 = Date.now(), k = TGSD_llave_(cfg);
  var rucs = acc.empresa === 'todas' || !acc.empresa ? cfg.cob.grupo.slice() : String(acc.empresa).split(',');
  var hasta = acc.hasta || acc.desde || TG_mes_(0), desde = acc.desde || hasta;
  var meses = TGS_meses_(desde, hasta);
  var pend = {}; rucs.forEach(function (r) { pend[r] = meses.slice(); });
  var ultimo = {}, github = [], ronda = 0, tRonda = 0;
  while (Object.keys(pend).length && Date.now() - t0 < TGSD_TOTAL_MS_ - 20000) {
    if (ronda++) Utilities.sleep(Date.now() - tRonda < 8000 ? 5000 : 500);   // SUNAT respondió «aún no» al instante: se le da un respiro
    var tRonda = Date.now(), lista = Object.keys(pend);
    var tope = Math.min(45, Math.floor((TGSD_TOTAL_MS_ - (Date.now() - t0)) / 1000) - 10);
    var resp = UrlFetchApp.fetchAll(lista.map(function (r) {
      return { url: TG_SIRE_WEB_, method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true,
        payload: JSON.stringify({ accion: 'sdir', k: k, ruc: r, periodos: pend[r], tipo: acc.tipo || 'ambos', tope: tope }) };
    }));
    lista.forEach(function (r, i) {
      var j = null;
      try { j = JSON.parse(resp[i].getContentText()); } catch (e) {}
      if (!j || !j.ok) {
        github.push({ ruc: r, periodos: pend[r], motivo: j && j.error ? j.error : 'la hoja del SIRE no respondió (HTTP ' + resp[i].getResponseCode() + ')' });
        delete pend[r];
        return;
      }
      (j.res || []).forEach(function (x) { ultimo[r + '|' + x.periodo] = x; });
      var malos = (j.res || []).filter(function (x) { return !x.ok && !x.pendiente; }).map(function (x) { return x.periodo; });
      if (malos.length) github.push({ ruc: r, periodos: malos, motivo: (j.res.filter(function (x) { return x.error; })[0] || {}).error || 'error' });
      if ((j.faltan || []).length) pend[r] = j.faltan; else delete pend[r];
    });
    if (aviso) {
      var listos = Object.keys(ultimo).filter(function (x) { return ultimo[x].ok && !ultimo[x].pendiente; }).length;
      aviso('⚡ Bajando directo de SUNAT (sin GitHub) · ' + Math.round((Date.now() - t0) / 1000) + ' s\n' + listos + ' de ' + rucs.length * meses.length + ' listos' +
        (Object.keys(pend).length ? ' · esperando a SUNAT: ' + Object.keys(pend).map(function (r) { return TG_nombreEmpresa_(cfg, r); }).join(', ') : ''));
    }
  }
  Object.keys(pend).forEach(function (r) { github.push({ ruc: r, periodos: pend[r], motivo: 'SUNAT tardó más de ' + Math.round(TGSD_TOTAL_MS_ / 60000) + ' min' }); });
  try { REG_anotar_('Telegram', 'SIRE directo', Math.round((Date.now() - t0) / 1000), rucs.length + ' empresa(s) × ' + meses.length + ' mes(es) · ' + ronda + ' ronda(s) · por GitHub: ' + github.length); } catch (e) {}
  return { hechos: Object.keys(ultimo).map(function (x) { var p = x.split('|'); return Object.assign({ ruc: p[0] }, ultimo[x]); }), github: github, seg: Math.round((Date.now() - t0) / 1000), rucs: rucs, meses: meses };
}

/** Texto final (sin HTML). */
function TGSD_resumen_(cfg, r) {
  var lin = [];
  r.rucs.forEach(function (ruc) {
    var de = r.hechos.filter(function (x) { return x.ruc === ruc; });
    if (!de.length) return;
    lin.push((de.every(function (x) { return x.ok && !x.pendiente; }) ? '✅ ' : '⚠️ ') + TG_nombreEmpresa_(cfg, ruc) + ': ' + de.map(function (x) {
      return x.periodo + ' ' + (x.pendiente ? '⏳' : x.ok ? (x.filas || 0) + ' comprobantes' : '❌');
    }).join(' · '));
  });
  var gh = r.github.map(function (g) { return '↪ ' + TG_nombreEmpresa_(cfg, g.ruc) + ' ' + g.periodos.join(',') + ' va por GitHub: ' + String(g.motivo).slice(0, 90); });
  return '⚡ SIRE directo de SUNAT · ' + r.seg + ' s\n' + lin.concat(gh).join('\n') +
    (lin.length ? '\nLa hoja «Descarga Sire completa» ya quedó actualizada con esos meses.' : '');
}

/** Lo que no salió directo → GitHub (como antes), una corrida por empresa. */
function TGSD_porGitHub_(cfg, acc, g, chat, msg) {
  var p = TG_PROYECTOS_.sire_rapido;
  g.forEach(function (x) {
    var ps = x.periodos.slice().sort(), a = { t: 'descarga', proyecto: 'sire_rapido', empresa: x.ruc, desde: ps[0], hasta: ps[ps.length - 1], tipo: acc.tipo || 'ambos' };
    var inputs = p.inputs(a);
    try {
      TG_gh_(cfg, '/actions/workflows/' + p.wf + '/dispatches', 'post', { ref: cfg.rama, inputs: inputs });
      TG_seguir_(chat, p.wf, null, TG_textoDescarga_(a, cfg.cob), { tipo: 'sire_rapido', titulo: TGS_titulo_(inputs), dm: { p: 'sire_rapido', e: x.ruc, d: a.desde, h: a.hasta } }, msg || 0);
    } catch (e) { console.warn('SIRE por GitHub: ' + e.message); }
  });
}

/** Telegram: true si lo atendió directo (aunque algo haya ido por GitHub). */
function TGSD_tg_(ctx, acc) {
  if (acc.proyecto !== 'sire_rapido' || !TGSD_puede_()) return false;
  var cfg = TG_cfg_(ctx.ss), n = (acc.empresa === 'todas' ? cfg.cob.grupo.length : String(acc.empresa).split(',').length) *
    TGS_meses_(acc.desde || acc.hasta || TG_mes_(0), acc.hasta || acc.desde || TG_mes_(0)).length;
  if (n > TGSD_MAX_) return false;
  var msg = TG_enviar_(ctx.chatId, '⚡ <b>Bajando directo de SUNAT</b> (sin GitHub): ' + TG_esc_(TG_textoDescarga_(acc, cfg.cob)) + '…');
  var r;
  try {
    r = TGSD_bajar_(cfg, acc, function (t) { try { TG_editar_(ctx.chatId, msg, TG_esc_(t)); } catch (e) {} });
  } catch (e) {
    console.warn('SIRE directo: ' + e.message);
    TG_editar_(ctx.chatId, msg, '⚠️ No pude ir directo (' + TG_esc_(e.message) + '): lo pido por GitHub.');
    return false;
  }
  if (r.github.length) TGSD_porGitHub_(cfg, acc, r.github, ctx.chatId, 0);
  var ok = r.hechos.filter(function (x) { return x.ok && !x.pendiente; });
  ok.forEach(function (x) { TGDM_anotarHecho_({ p: 'sire_rapido', e: x.ruc, d: x.periodo, h: x.periodo }); });
  TG_editar_(ctx.chatId, msg, TG_esc_(TGSD_resumen_(cfg, r)), [[{ text: '⬇ Menú de descargas', callback_data: 'dm:menu' }]]);
  return true;
}

/** WhatsApp: texto de respuesta, o null si no corresponde ir directo. */
function TGSD_wa_(ss, acc, numero) {
  if (acc.proyecto !== 'sire_rapido' || !TGSD_puede_()) return null;
  var cfg = TG_cfg_(ss), n = (acc.empresa === 'todas' ? cfg.cob.grupo.length : String(acc.empresa).split(',').length) *
    TGS_meses_(acc.desde || acc.hasta || TG_mes_(0), acc.hasta || acc.desde || TG_mes_(0)).length;
  if (n > TGSD_MAX_) return null;
  try { TGC_wa_({ tipo: 'texto', texto: '⚡ Bajando directo de SUNAT (sin GitHub): ' + TG_textoDescarga_(acc, cfg.cob) + '…', numero: String(numero) }); } catch (e) {}
  var r;
  try { r = TGSD_bajar_(cfg, acc, null); } catch (e) { console.warn('SIRE directo WA: ' + e.message); return null; }
  if (r.github.length) TGSD_porGitHub_(cfg, acc, r.github, 'wa' + String(numero).replace(/\D/g, ''), 0);
  return TGSD_resumen_(cfg, r);
}
