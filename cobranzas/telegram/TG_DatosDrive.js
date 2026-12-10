/**
 * 🔒 Datos de los robots en Drive (10/12/2026). Los robots de Retenciones y Honorarios ya NO guardan lo que bajan de SUNAT
 * en GitHub (el repositorio es público): lo suben al Drive de la persona, a «🔒 Datos robot · Retenciones» y
 * «🔒 Datos robot · Honorarios» (junto a la hoja de Cobranzas), con la misma estructura <RUC>/<AAAA>/<MM>/… y un índice
 * «_indice.json» por empresa (scripts/datos_drive.py).
 *
 * Este archivo le da al robot, SOLO mientras corre (el run se valida contra GitHub en TG_Captcha.js), un permiso temporal
 * de Drive y la carpeta de su proyecto. También lo usa el bot para leer esos datos (constancias de retención).
 * Volver a GitHub (deshacer): variable del repositorio DATOS_EN_GITHUB = si.
 */

var DAT_CARPETAS_ = { retenciones: '🔒 Datos robot · Retenciones', honorarios: '🔒 Datos robot · Honorarios' };

function DAT_carpeta_(proyecto, crear) {
  var nombre = DAT_CARPETAS_[proyecto];
  if (!nombre) throw new Error('proyecto desconocido');
  var p = PropertiesService.getScriptProperties(), k = 'DAT_ID_' + proyecto, id = p.getProperty(k);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} p.deleteProperty(k); }
  var it = DriveApp.getFoldersByName(nombre);
  while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) { p.setProperty(k, x.getId()); return x; } }
  if (crear === false) return null;
  var padre = DriveApp.getFileById(TG_ss_().getId()).getParents();
  padre = padre.hasNext() ? padre.next() : DriveApp.getRootFolder();
  var c = padre.createFolder(nombre);
  p.setProperty(k, c.getId());
  return c;
}

/** doPost ?canal=gh, accion dat_* (ya validado: el run es de un robot permitido y sigue corriendo). */
function DAT_gh_(q) {
  if (q.accion === 'dat_inicio') return { ok: true, drive: ScriptApp.getOAuthToken(), raiz: DAT_carpeta_(String(q.proyecto || '')).getId() };
  return { ok: false, error: 'accion desconocida' };
}

/** Índice de una empresa: {ruta: {id, md5, size}} (se recuerda 10 min). */
function DAT_indice_(proyecto, ruc) {
  var c = CacheService.getScriptCache(), k = 'dat_ix_' + proyecto + '_' + ruc, s = null;
  try { s = c.get(k); } catch (e) {}
  if (s) return JSON.parse(s);
  var raiz = DAT_carpeta_(proyecto, false);
  if (!raiz) return null;
  var it = raiz.getFoldersByName(ruc);
  if (!it.hasNext()) return {};
  var fi = it.next().getFilesByName('_indice.json');
  var ix = fi.hasNext() ? JSON.parse(fi.next().getBlob().getDataAsString('UTF-8') || '{}') : {};
  try { var t = JSON.stringify(ix); if (t.length < 95000) c.put(k, t, 600); } catch (e) {}
  return ix;
}

/** Un archivo guardado por el robot (ruta = <RUC>/AAAA/MM/…) como Blob, o null. */
function DAT_blob_(proyecto, ruta) {
  var ruc = String(ruta).split('/')[0], ix = DAT_indice_(proyecto, ruc), x = ix && ix[ruta];
  if (!x) return null;
  try { return DriveApp.getFileById(x.id).getBlob(); } catch (e) { return null; }
}
