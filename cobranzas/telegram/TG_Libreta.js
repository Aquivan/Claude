/**
 * 📝 LIBRETA DENTRO DE TELEGRAM (prueba pedida por el usuario, 02/12/2026) — Mini App de Telegram.
 *
 * /libreta (o «libreta») → botón «📝 Abrir libreta» que abre una TABLA DE CELDAS dentro de Telegram, sin salir del chat y sin
 * iniciar sesión: el botón lleva una llave única de ese chat (como la 🧩 Mesa). Se escribe, se pulsa 💾 Guardar y queda en
 * una pestaña de esta hoja de Cobranzas («📝 Libreta <nombre>»); al volver a abrir, sigue ahí. No se descarga ningún archivo.
 * Por WhatsApp se manda el mismo enlace (se abre en el navegador). Funciones TGL_.
 */

var TGL_FILAS_ = 40, TGL_COLS_ = 8;

function TGL_llave_(chatId) {
  var p = PropertiesService.getScriptProperties(), k = 'TGL_C_' + chatId, tk = p.getProperty(k);
  if (!tk) { tk = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); p.setProperty(k, tk); p.setProperty('TGL_T_' + tk, String(chatId)); }
  return tk;
}
function TGL_chat_(tk) {
  var c = PropertiesService.getScriptProperties().getProperty('TGL_T_' + String(tk || '').replace(/\W/g, ''));
  if (!c) throw new Error('Este enlace de la libreta ya no vale. Pida uno nuevo con /libreta.');
  return c;
}

function TGL_hoja_(chatId) {
  var ss = TG_ss_(), p = PropertiesService.getScriptProperties(), k = 'TGL_H_' + chatId, nom = p.getProperty(k);
  var h = nom && ss.getSheetByName(nom);
  if (!h) {
    var u = null; try { u = TG_usuario_(ss, chatId); } catch (e) {}
    nom = ('📝 Libreta ' + ((u && u.nombre) || chatId)).slice(0, 90);
    h = ss.getSheetByName(nom) || ss.insertSheet(nom);
    p.setProperty(k, nom);
  }
  return h;
}

/** Comando /libreta (Telegram) */
function TGL_tg_(ctx) {
  var url = TG_urlWebApp_();
  if (!url) return TG_enviar_(ctx.chatId, '⚠️ La aplicación web del bot aún no está publicada.');
  var enlace = url + '?libreta=' + TGL_llave_(ctx.chatId);
  TGL_hoja_(ctx.chatId);
  return TG_enviar_(ctx.chatId, '📝 <b>Su libreta</b>: una tabla de celdas que se abre aquí mismo en Telegram. Escriba, pulse <b>💾 Guardar</b> y ciérrela; al volver a abrirla sigue igual. Se guarda en su hoja de Google, no se descarga nada.',
    [[{ text: '📝 Abrir libreta', web_app: { url: enlace } }]]);
}

/** «libreta» por WhatsApp: el mismo enlace (se abre en el navegador del teléfono). */
function TGL_wa_(numeroClave) {
  var url = TG_urlWebApp_();
  if (!url) return null;
  TGL_hoja_(numeroClave);
  return '📝 Su libreta (tabla de celdas que se guarda en su hoja de Google; no se descarga nada): ' + url + '?libreta=' + TGL_llave_(numeroClave);
}

/** doGet ?libreta=llave */
function TGL_pagina_(tk) {
  try { TGL_chat_(tk); } catch (e) {
    return HtmlService.createHtmlOutput('<p style="font:15px Arial;padding:20px">⏰ ' + e.message.replace(/</g, '&lt;') + '</p>').setTitle('📝 Libreta');
  }
  var t = HtmlService.createTemplateFromFile('telegram/TG_LibretaVista');
  t.TK = tk;
  return t.evaluate().setTitle('📝 Libreta').addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

/** google.script.run: celdas de la libreta (mínimo 40 × 8). */
function TGL_leer(tk) {
  var h = TGL_hoja_(TGL_chat_(tk));
  var nf = Math.max(TGL_FILAS_, h.getLastRow()), nc = Math.max(TGL_COLS_, h.getLastColumn());
  return { titulo: h.getName(), datos: h.getRange(1, 1, nf, nc).getDisplayValues(), guardado: PropertiesService.getScriptProperties().getProperty('TGL_G_' + h.getSheetId()) || '' };
}

/** google.script.run: guarda TODA la tabla (texto tal cual). */
function TGL_guardar(tk, datos) {
  var chat = TGL_chat_(tk), h = TGL_hoja_(chat);
  if (!Array.isArray(datos) || !datos.length) throw new Error('nada que guardar');
  var nc = Math.max.apply(null, datos.map(function (r) { return r.length; }));
  var m = datos.map(function (r) { var x = r.slice(0, nc).map(function (v) { return String(v == null ? '' : v).slice(0, 5000); }); while (x.length < nc) x.push(''); return x; });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    h.getRange(1, 1, Math.max(h.getMaxRows(), m.length), Math.max(h.getMaxColumns(), nc)).clearContent();
    if (h.getMaxRows() < m.length) h.insertRowsAfter(h.getMaxRows(), m.length - h.getMaxRows());
    if (h.getMaxColumns() < nc) h.insertColumnsAfter(h.getMaxColumns(), nc - h.getMaxColumns());
    h.getRange(1, 1, m.length, nc).setNumberFormat('@').setValues(m);
  } finally { lock.releaseLock(); }
  var cuando = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm');
  PropertiesService.getScriptProperties().setProperty('TGL_G_' + h.getSheetId(), cuando);
  try { REG_anotar_('Telegram', 'libreta · guardada', '', h.getName() + ' · ' + m.length + ' filas'); } catch (e) {}
  return cuando;
}
