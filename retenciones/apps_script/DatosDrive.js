/**
 * Retenciones · Grupo — DatosDrive.js (10/12/2026)
 * Lo que baja el robot de SUNAT ya NO se guarda en GitHub (el repositorio es público): va al Drive, a la carpeta
 * «🔒 Datos robot · Retenciones» (la crea el bot de Cobranzas junto a su hoja), con la misma estructura <RUC>/<AAAA>/<MM>/… y un
 * índice «_indice.json» por empresa. Esta hoja lee de ahí; lo que aún esté solo en GitHub (lo antiguo) se sigue
 * leyendo de GitHub, así que no se pierde nada durante el cambio.
 * Volver a leer solo de GitHub (deshacer): propiedad del script RET_FUENTE = github.
 */
var RET_CARPETA_DRIVE = '🔒 Datos robot · Retenciones';

function RET_ddActivo_() {
  return PropertiesService.getScriptProperties().getProperty('RET_FUENTE') !== 'github';
}

function RET_ddRaiz_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('RET_DD_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} p.deleteProperty('RET_DD_ID'); }
  var it = DriveApp.getFoldersByName(RET_CARPETA_DRIVE);
  while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) { p.setProperty('RET_DD_ID', x.getId()); return x; } }
  return null;
}

/** {ruta: {id, md5, size}} de todas las empresas guardadas en Drive (null si no hay carpeta). */
function RET_ddIndice_() {
  if (RET_DD_CACHE_) return RET_DD_CACHE_;
  var raiz = RET_ddActivo_() ? RET_ddRaiz_() : null;
  if (!raiz) return null;
  var out = {}, it = raiz.getFolders();
  while (it.hasNext()) {
    var c = it.next(), fi = c.getFilesByName('_indice.json');
    if (!fi.hasNext()) continue;
    try { var ix = JSON.parse(fi.next().getBlob().getDataAsString('UTF-8') || '{}'); Object.keys(ix).forEach(function (k) { out[k] = ix[k]; }); } catch (e) {}
  }
  RET_DD_CACHE_ = out;
  return out;
}
var RET_DD_CACHE_ = null;
