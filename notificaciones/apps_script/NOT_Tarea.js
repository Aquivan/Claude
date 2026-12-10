/**
 * 🔧 Notificaciones — Tareas de mantenimiento (igual que ⚡ Kontaflux).
 * Una sola lista fija de tareas (NOT_TAREAS_) que se usa por dos entradas:
 *   1) la puerta remota (aplicación web): exige una clave persistente; el repositorio público guarda
 *      SOLO su huella SHA-256 (NOT_TAREA_SHA_, la escribe el workflow de despliegue); la clave nunca va al repo;
 *   2) el menú de la hoja «🔧 Tareas de mantenimiento…» (NOT_menuTareas): no pide clave porque quien lo usa
 *      ya entró con su cuenta de Google. Desde el editor de Apps Script también se puede correr NOT_menuTareas.
 * Solo tareas de mantenimiento o revisión: no borra ni mueve nada. Si una tarea falla, no toca lo demás.
 */
var NOT_TAREAS_ = [
  // [clave, qué hace, (pregunta para un dato), (nombre del dato)]
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['descargar', '⬇ Revisar ahora lo nuevo del Buzón SUNAT (todas las empresas)'],
  ['rehacer', '🔄 Rehacer las pestañas con lo ya descargado (Notificaciones, Mensajes, Panel)'],
  ['diario_ver', '⏰ Ver a qué horas se actualiza sola la hoja (solo mira)'],
  ['diario_activar', '⏰ Activar las 3 revisiones diarias (8, 13 y 17 h; rehace los horarios)'],
  ['pdf_drive', '📁 Pasar a Drive los PDF que falten (los de antes siguen solos por tramos) y poner los enlaces'],
  ['motor_estado', '⚙️ Motor Apps Script: ver estado (motor elegido, claves, cola; solo mira)'],
  ['motor_claves', '🔑 Motor Apps Script: traer claves SOL desde GitHub'],
  ['motor_probar', '🧪 Motor Apps Script: probar entrar al Buzón (solo cuenta, no guarda ni abre nada)', '¿Qué empresa? (número de la lista de claves; vacío = 1)', 'idx'],
  ['motor_descargar', '⬇ Motor Apps Script: revisar ahora lo nuevo SIN GitHub (todas las empresas)']
];

function NOT_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function NOT_tareaAuth_(clave) {
  if (typeof NOT_TAREA_SHA_ === 'undefined' || !NOT_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return NOT_tareaSha_(clave) === String(NOT_TAREA_SHA_);
}

/** Corre una tarea de la lista (quien llama ya revisó la clave o es el menú de la hoja). */
function NOT_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'notificaciones', v: 2,
    puerta: (typeof NOT_TAREA_SHA_ !== 'undefined' && NOT_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)' };
  if (t === 'descargar') { var cfg = NOT_leerConfig_(); NOT_despachar_(cfg, 'todas', cfg.bajarPdf, '', true); return { ok: true, res: 'Pedido enviado a GitHub (solo lo nuevo' + (cfg.bajarPdf ? ', con PDF' : '') + ')' }; }
  if (t === 'rehacer') { var dd = NOT_conCandado_(NOT_actualizarDatos_); return { ok: true, res: dd.notif.length + ' notificaciones y ' + dd.msj.length + ' mensajes en la hoja' }; }
  if (t === 'diario_ver') return { ok: true, res: NOT_tareaHorarios_() };
  if (t === 'diario_activar') {
    NOT_desactivarDiario(true);
    [8, 13, 17].forEach(function (h) { ScriptApp.newTrigger('NOT_actualizacionAutomatica').timeBased().everyDays(1).atHour(h).create(); });
    return { ok: true, res: NOT_tareaHorarios_() };
  }
  if (t === 'pdf_drive') {
    var antes = NOT_archivosEnHoja_().length, enMapa = Object.keys(NOT_mapaArchivos_()).length;
    var rp = NOT_conCandado_(function () { return NOT_ordenarPdf_(); });
    var hn = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NOT_HOJA.NOTIF), conEnlace = 0, filas = 0;
    if (hn && hn.getLastRow() > 3) {
      NOT_ponerEnlacesPdf_(hn);
      SpreadsheetApp.flush();
      hn.getRange(4, NOT_COL.PDF, hn.getLastRow() - 3, 1).getRichTextValues().forEach(function (r) {
        filas++;
        var hay = false;
        try { r[0].getRuns().forEach(function (x) { if (x.getLinkUrl()) hay = true; }); } catch (e) {}
        if (hay) conEnlace++;
      });
    }
    return { ok: !rp.error || rp.nuevos > 0, filas_notif: filas, filas_con_enlace_pdf: conEnlace, col_pdf: NOT_COL.PDF, pdf_en_la_hoja: antes, ya_en_drive_antes: enMapa, copiados_ahora: rp.nuevos, faltan: rp.pendientes,
      no_encontrados: rp.sin_archivo, apagado: !!rp.apagado, error: rp.error };
  }
  if (t === 'motor_estado') return NOT_motorEstado_();
  if (t === 'motor_claves') { NOT_pedirClaves_(NOT_leerConfig_()); return { ok: true, res: 'Pedido enviado: en 1 a 2 minutos las claves quedan guardadas' }; }
  if (t === 'motor_probar') return NOT_motorProbar_(d.idx);
  if (t === 'motor_descargar') { var c2 = NOT_leerConfig_(), q = NOT_motorEncolar_(c2, 'todas', c2.bajarPdf, '', true); return { ok: true, res: 'En cola ' + q.empresas + ' empresa(s); la hoja trabaja sola por tramos y al final rehace las pestañas' }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Texto con los horarios diarios que tiene la hoja (disparadores de NOT_actualizacionAutomatica). */
function NOT_tareaHorarios_() {
  var n = ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === 'NOT_actualizacionAutomatica'; }).length;
  return n ? n + ' revisión(es) diaria(s) activa(s)' + (n === 3 ? ' (8, 13 y 17 h)' : ' — use «Activar las 3 revisiones diarias» para tener las tres') : 'la actualización diaria está apagada';
}

/** Entrada de la puerta remota: revisa la clave y corre la tarea. Devuelve {ok, ...}. */
function NOT_tareaWeb_(d) {
  if (!NOT_tareaAuth_(d && d.clave)) return { ok: false, error: 'no autorizado' };
  try { return NOT_tareaCorrer_(d); } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja. */
function NOT_menuTareas() { return NOT_tareaMenu_(NOT_TAREAS_, NOT_tareaCorrer_, 'Notificaciones'); }

function NOT_tareaMenu_(lista, correr, nombre) {
  var ui = null; try { ui = SpreadsheetApp.getUi(); } catch (e) { ui = null; }   // sin hoja (editor): corre la 1.ª
  var d = { tarea: lista[0][0] }, x = lista[0];
  if (ui) {
    if (lista.length > 1) {
      var r = ui.prompt('🔧 Tareas de mantenimiento · ' + nombre,
        lista.map(function (y, i) { return (i + 1) + '. ' + y[1]; }).join('\n') + '\n\nEscriba el número (vacío = 1):', ui.ButtonSet.OK_CANCEL);
      if (r.getSelectedButton() !== ui.Button.OK) return null;
      var n = parseInt(r.getResponseText(), 10) || 1;
      if (n < 1 || n > lista.length) { ui.alert('Ese número no está en la lista.'); return null; }
      x = lista[n - 1]; d.tarea = x[0];
    }
    if (x[2]) {
      var r2 = ui.prompt('🔧 ' + x[1], x[2], ui.ButtonSet.OK_CANCEL);
      if (r2.getSelectedButton() !== ui.Button.OK) return null;
      d[x[3] || 'dato'] = String(r2.getResponseText() || '').trim();
    }
  }
  var res;
  try { res = correr(d); } catch (e) { res = { ok: false, error: String(e && e.message || e).slice(0, 300) }; }
  var cuerpo = res && (res.res || res) || {};
  var lineas = typeof cuerpo !== 'object' ? [String(cuerpo)] : Object.keys(cuerpo).filter(function (k) { return k !== 'ok'; }).map(function (k) {
    var v = cuerpo[k]; return '• ' + k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v);
  });
  var msg = (res && res.ok ? '✅ Listo: ' : '❌ No se pudo: ') + x[1] + '\n\n' + lineas.join('\n').slice(0, 1500);
  if (ui) ui.alert('🔧 Tareas de mantenimiento · ' + nombre, msg, ui.ButtonSet.OK); else Logger.log(msg);
  return res;
}
