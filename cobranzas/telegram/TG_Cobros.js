/**
 * 💰 Cobros por Telegram — TG_Cobros.js: puente entre el bot y la hoja «💰 Cobros · Grupo» (proyecto aparte, cobros/).
 * Aquí no hay cálculos ni datos: se pasa lo que la persona tocó o escribió (en un sobre cerrado con la llave del grupo) y se
 * muestra lo que esa hoja responde. Lo de clientes no toca los vouchers de pagos.
 *   cobros · depósitos · cuenta CLIENTE · avisó rosita 640 · efectivo rosita 640 · foto → «Es un cobro de un cliente»
 * Se apaga en la hoja de Cobros (⚙️ Config → telegram). Si esa hoja no responde, el resto del bot sigue igual.
 */
var TGCO_RX_ = /^\s*(\/?cobros?|\/?dep[oó]sitos?(\s+por\s+aplicar)?|cuenta\s+(?!por\b|corriente\b|bancaria\b|de\s+detracc).{3,60}|avis[oó]\s+.*\d.*|efectivo\s+.*\d.*)\s*$/i;

/** Dirección de la hoja de Cobros: la deja ella misma en sus metadatos (clave CO_WEB). */
function TGCO_url_(forzar) {
  var c = CacheService.getScriptCache(), u = !forzar && c.get('TGCO_URL');
  if (u) return u === '-' ? '' : u;
  u = '';
  try {
    var it = DriveApp.searchFiles('title contains "Cobros" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false');
    while (it.hasNext() && !u) {
      var f = it.next(); if (!/Cobros\s*·\s*Grupo/i.test(f.getName())) continue;
      var m = SpreadsheetApp.openById(f.getId()).createDeveloperMetadataFinder().withKey('CO_WEB').find();
      if (m.length) u = 'https://script.google.com/macros/s/' + m[0].getValue() + '/exec';
    }
  } catch (e) { console.warn('Cobros: ' + e.message); }
  c.put('TGCO_URL', u || '-', u ? 21600 : 300);
  return u;
}

function TGCO_pedir_(ctx, o) {
  var u = TGCO_url_();
  if (!u) throw new Error('La hoja de Cobros todavía no está lista: ábrala una vez, menú 💰 Cobros → Actualizar facturas y depósitos.');
  o.chat = String(ctx.chatId); o.quien = (ctx.usuario && ctx.usuario.nombre) || ctx.nombre || '';
  var r = UrlFetchApp.fetch(u, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ accion: 'cobros', sobre: EMP_sellar_(o) }) }), j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { TGCO_url_(true); throw new Error('La hoja de Cobros no respondió. Pruebe otra vez en un minuto.'); }
  if (!j.ok) throw new Error(j.error || 'La hoja de Cobros no aceptó el pedido.');
  return j;
}

function TGCO_mostrar_(ctx, r) {
  var ch = ctx.chatId, c = CacheService.getScriptCache(), k = 'tgco_' + ch;
  if (r.espera) c.put(k, '1', 1800); else c.remove(k);
  if (r.arch) return TG_enviarArchivo_(ch, Utilities.newBlob(Utilities.base64Decode(r.arch.b64), r.arch.mime, r.arch.nombre), TG_esc_(r.arch.nombre));
  var tec = (r.b || []).map(function (f) { return f.map(function (b) { return b.url ? { text: b.t, url: b.url } : { text: b.t, callback_data: 'k:' + TG_guardarBoton_({ t: 'cob', a: b.a }) }; }); });
  if (ctx.esBoton && ctx.msgId && !ctx.efimeroMsg && TG_editar_(ch, ctx.msgId, r.html, tec)) return;
  TG_enviar_(ch, r.html, tec);
}

/** Lo escrito. true = era de Cobros (o respuesta a lo que Cobros preguntó); false = el bot sigue como siempre. */
function TGCO_tg_(ctx, texto) {
  var suyo = TGCO_RX_.test(texto), espera = !suyo && CacheService.getScriptCache().get('tgco_' + ctx.chatId) && texto.length <= 90 && texto.charAt(0) !== '/' && texto.indexOf('?') < 0;
  if (!suyo && !espera) return false;
  try {
    if (suyo) TG_accion_(ctx.chatId, 'typing');
    var r = TGCO_pedir_(ctx, { txt: texto.trim() });
    if (r.paso) return false;
    TGCO_mostrar_(ctx, r);
  } catch (e) {
    if (!/^\s*\/?(cobros?|dep[oó]sitos?)\b/i.test(texto)) { console.warn('Cobros: ' + e.message); return false; }
    TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message));
  }
  return true;
}

function TGCO_boton_(ctx, datos) {
  try {
    var a = datos.a || {}; if (/^(pdf|xls|foto)$/.test(a.x)) TG_accion_(ctx.chatId, a.x === 'foto' ? 'typing' : 'upload_document');
    TGCO_mostrar_(ctx, TGCO_pedir_(ctx, { a: a }));
  } catch (e) { TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message)); }
}

/** Una o varias fotos marcadas como «Es un cobro de un cliente»: se lee la primera; las demás quedan con su botón. */
function TGCO_fotos_(ctx, adjs) {
  var l = (adjs || []).filter(function (a) { return /^image\/|pdf/i.test(a.mime || '') || /\.(jpe?g|png|pdf)$/i.test(a.nombre || ''); });
  if (!l.length) return TG_enviar_(ctx.chatId, 'Para un cobro mande una foto o un PDF del voucher.');
  if (l.length === 1) { var c = {}; Object.keys(ctx).forEach(function (k) { c[k] = ctx[k]; }); c.esBoton = false; return TGCO_boton_(c, { a: { x: 'foto', arch: l[0].id } }); }
  TG_enviar_(ctx.chatId, 'Son ' + l.length + ' vouchers. Toque uno por uno: lo leo, usted revisa y guarda.', l.slice(0, 10).map(function (a, i) { return [{ text: 'Voucher ' + (i + 1), callback_data: 'k:' + TG_guardarBoton_({ t: 'cob', a: { x: 'foto', arch: a.id }, aparte: 1 }) }]; }));
}
