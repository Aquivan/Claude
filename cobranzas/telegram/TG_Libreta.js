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

/** google.script.run: celdas de la libreta (mínimo 40 × 8) + miniaturas de las celdas con imagen + enlace a Sheets. */
function TGL_leer(tk) {
  var h = TGL_hoja_(TGL_chat_(tk));
  var nf = Math.max(TGL_FILAS_, h.getLastRow()), nc = Math.max(TGL_COLS_, h.getLastColumn());
  var rg = h.getRange(1, 1, nf, nc), datos = rg.getDisplayValues(), notas = rg.getNotes(), imgs = {};
  notas.forEach(function (r, i) { r.forEach(function (n, j) {
    var id = TGL_idImagen_(n);
    if (!id) return;
    datos[i][j] = '';
    try { imgs[i + ',' + j] = { id: id, mini: 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(id).getThumbnail().getBytes()) }; } catch (e) {}
  }); });
  return { titulo: h.getName(), datos: datos, imgs: imgs, sheets: TG_ss_().getUrl().replace(/\/edit.*$/, '') + '/edit#gid=' + h.getSheetId(),
    guardado: PropertiesService.getScriptProperties().getProperty('TGL_G_' + h.getSheetId()) || '' };
}

/* 🖼 imágenes en celdas: el archivo queda PRIVADO en Drive («📝 Libreta · imágenes», junto a esta hoja); en la hoja de Google
 * la celda lleva la imagen DENTRO (CellImage desde los datos, sin compartir nada) y una nota «🖼 libreta:ID» que la ubica. */
function TGL_idImagen_(nota) { var m = String(nota || '').match(/🖼 libreta:([-\w]{20,})/); return m ? m[1] : ''; }

function TGL_carpetaImg_() {
  var padre = DriveApp.getFileById(TG_ss_().getId()).getParents();
  padre = padre.hasNext() ? padre.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName('📝 Libreta · imágenes');
  return it.hasNext() ? it.next() : padre.createFolder('📝 Libreta · imágenes');
}

function TGL_ponerImagen_(h, fila, col, id) {
  var f = DriveApp.getFileById(id), b = f.getBlob(), c = h.getRange(fila, col);
  try {
    var img = SpreadsheetApp.newCellImage().setSourceUrl('data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes()))
      .setAltTextTitle(f.getName()).build();
    c.setValue(img);
  } catch (e) {   // si Google no acepta la imagen desde los datos: enlace a la foto (privada) en Drive
    console.warn('Imagen en celda: ' + e.message);
    c.setRichTextValue(SpreadsheetApp.newRichTextValue().setText('🖼 Ver imagen').setLinkUrl(f.getUrl()).build());
  }
  c.setNote('🖼 libreta:' + id);
}

/** google.script.run: guarda una foto (ya achicada en el teléfono) en la celda f,c (base 0). → miniatura */
function TGL_subirImagen(tk, f, c, base64, mime) {
  var chat = TGL_chat_(tk), h = TGL_hoja_(chat);
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime || 'image/jpeg', 'libreta ' + Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HHmmss') + '.jpg');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var previo = TGL_idImagen_(h.getRange(f + 1, c + 1).getNote());
    var file = TGL_carpetaImg_().createFile(blob);
    TGL_ponerImagen_(h, f + 1, c + 1, file.getId());
    if (previo) { try { DriveApp.getFileById(previo).setTrashed(true); } catch (e) {} }
    try { REG_anotar_('Telegram', 'libreta · imagen', '', h.getName() + ' · ' + String.fromCharCode(65 + (c % 26)) + (f + 1)); } catch (e) {}
    return { id: file.getId(), mini: 'data:image/jpeg;base64,' + Utilities.base64Encode(file.getThumbnail().getBytes()) };
  } finally { lock.releaseLock(); }
}

/** google.script.run: quita la imagen de la celda (el archivo va a la papelera de Drive, recuperable 30 días). */
function TGL_quitarImagen(tk, f, c) {
  var h = TGL_hoja_(TGL_chat_(tk)), cel = h.getRange(f + 1, c + 1), id = TGL_idImagen_(cel.getNote());
  cel.clearContent(); cel.clearNote();
  if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
  return true;
}

/** google.script.run: la imagen en grande (para verla al tocarla). */
function TGL_verImagen(tk, id) {
  TGL_chat_(tk);
  var b = DriveApp.getFileById(id).getBlob();
  return 'data:' + (b.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(b.getBytes());
}

/** google.script.run: guarda TODA la tabla (texto tal cual). */
function TGL_guardar(tk, datos) {
  var chat = TGL_chat_(tk), h = TGL_hoja_(chat);
  if (!Array.isArray(datos) || !datos.length) throw new Error('nada que guardar');
  var nc = Math.max.apply(null, datos.map(function (r) { return r.length; }));
  var m = datos.map(function (r) { var x = r.slice(0, nc).map(function (v) { return String(v == null ? '' : v).slice(0, 5000); }); while (x.length < nc) x.push(''); return x; });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    // 🖼 celdas con imagen: se recuerdan por su nota y se vuelven a poner después de escribir el texto
    var nAnt = Math.min(h.getMaxRows(), Math.max(m.length, h.getLastRow(), 1)), cAnt = Math.min(h.getMaxColumns(), Math.max(nc, h.getLastColumn(), 1));
    var conImg = [];
    h.getRange(1, 1, nAnt, cAnt).getNotes().forEach(function (r, i) { r.forEach(function (n, j) { var id = TGL_idImagen_(n); if (id) conImg.push([i + 1, j + 1, id]); }); });
    h.getRange(1, 1, Math.max(h.getMaxRows(), m.length), Math.max(h.getMaxColumns(), nc)).clearContent();
    if (h.getMaxRows() < m.length) h.insertRowsAfter(h.getMaxRows(), m.length - h.getMaxRows());
    if (h.getMaxColumns() < nc) h.insertColumnsAfter(h.getMaxColumns(), nc - h.getMaxColumns());
    h.getRange(1, 1, m.length, nc).setNumberFormat('@').setValues(m);
    conImg.forEach(function (x) { try { TGL_ponerImagen_(h, x[0], x[1], x[2]); } catch (e) { console.warn('Imagen de la libreta: ' + e.message); } });
  } finally { lock.releaseLock(); }
  var cuando = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm');
  PropertiesService.getScriptProperties().setProperty('TGL_G_' + h.getSheetId(), cuando);
  try { REG_anotar_('Telegram', 'libreta · guardada', '', h.getName() + ' · ' + m.length + ' filas'); } catch (e) {}
  return cuando;
}
