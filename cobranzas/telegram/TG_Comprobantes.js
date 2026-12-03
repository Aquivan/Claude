/**
 * 🧾 Comprobantes rápido (proyecto aparte, 03/12/2026) — el robot de GitHub comprobantes-rapido.yml baja el XML y los datos
 * (JSON) de las facturas de COMPRA por la vía «controlcpe» de SUNAT (credenciales API, la misma que usa Darwin IA), arma
 * el PDF y lo guarda en el Google Drive de la persona (nada queda en GitHub, que es público).
 *
 * Este archivo solo le da al robot, MIENTRAS CORRE (el run se valida contra GitHub en TG_Captcha.js), un permiso temporal
 * de Drive y la carpeta raíz «🧾 Comprobantes SUNAT (XML · JSON · PDF)» (junto a la hoja de Cobranzas), y anota el
 * resultado en el 🩺 Registro técnico. No toca la descarga diaria (sire-cadena-completa.yml).
 * Deshacer: borrar la carpeta en Drive (va a la papelera 30 días).
 */

var CPR_CARPETA_ = '🧾 Comprobantes SUNAT (XML · JSON · PDF)';

function CPR_carpeta_(ss) {
  var padre = DriveApp.getFileById(ss.getId()).getParents();
  padre = padre.hasNext() ? padre.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName(CPR_CARPETA_);
  return it.hasNext() ? it.next() : padre.createFolder(CPR_CARPETA_);
}

/** doPost ?canal=gh, accion cpr_* (ya validado: el run es de comprobantes-rapido.yml y sigue corriendo). */
function CPR_gh_(q) {
  var ss = TG_ss_();
  if (q.accion === 'cpr_inicio') {
    var cfg = TG_cfg_(ss), nombres = {};
    try { Object.keys(cfg.cob.nombreEmpresa || {}).forEach(function (r) { nombres[r] = cfg.cob.nombreEmpresa[r]; }); } catch (e) {}
    return { ok: true, drive: ScriptApp.getOAuthToken(), raiz: CPR_carpeta_(ss).getId(), nombres: nombres };
  }
  if (q.accion === 'cpr_fin') {   // solo cantidades (sin datos de facturas)
    try { REG_anotar_('Comprobantes', 'comprobantes rápido · ' + String(q.empresa || '').slice(0, 40), String(q.seg || ''), String(q.resumen || '').slice(0, 400)); } catch (e) {}
    return { ok: true };
  }
  return { ok: false, error: 'accion desconocida' };
}
