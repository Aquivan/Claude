/**
 * 🔧 Declaraciones — Tareas de mantenimiento (igual que ⚡ Kontaflux).
 * Una sola lista fija de tareas (DEC_TAREAS_) que se usa por dos entradas:
 *   1) la puerta remota (aplicación web): exige una clave persistente; el repositorio público guarda
 *      SOLO su huella SHA-256 (DEC_TAREA_SHA_, la escribe el workflow de despliegue); la clave nunca va al repo;
 *   2) el menú de la hoja «🔧 Tareas de mantenimiento…» (DEC_menuTareas): no pide clave porque quien lo usa
 *      ya entró con su cuenta de Google. Desde el editor de Apps Script también se puede correr DEC_menuTareas.
 * Solo tareas de mantenimiento o revisión: no borra ni mueve nada. Si una tarea falla, no toca lo demás.
 */
var DEC_TAREAS_ = [
  // [clave, qué hace, (pregunta para un dato), (nombre del dato)]
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['descargar', '⬇ Pedir a SUNAT las declaraciones (todas las empresas)', '¿Qué periodo? (aaaamm o aaaamm-aaaamm; vacío = los meses de Configuración)', 'anio']
];

function DEC_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function DEC_tareaAuth_(clave) {
  if (typeof DEC_TAREA_SHA_ === 'undefined' || !DEC_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return DEC_tareaSha_(clave) === String(DEC_TAREA_SHA_);
}

/** Corre una tarea de la lista (quien llama ya revisó la clave o es el menú de la hoja). */
function DEC_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'declaraciones', v: 2,
    puerta: (typeof DEC_TAREA_SHA_ !== 'undefined' && DEC_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)' };
  if (t === 'descargar') {
    // un mes (aaaamm) o un rango (aaaamm-aaaamm, lo usa el bot de Telegram/WhatsApp); vacío = los meses de Configuración
    var cfg = DEC_cfg_(), ps = String(d.anio || '').split(/[-–a]+/).map(function (x) { return x.replace(/\D/g, ''); }).filter(String);
    var okP = function (x) { return /^20\d{2}(0[1-9]|1[0-2])$/.test(x); };
    if (ps.length > 2 || !ps.every(okP)) return { ok: false, error: 'periodo no válido (use aaaamm o aaaamm-aaaamm)' };
    var de = ps[0] || '', ha = ps[1] || de;
    if (ha < de) { var x0 = de; de = ha; ha = x0; }
    var r = DEC_pedir_(cfg, { empresa: 'todas', desde: de || DEC_mesAtras_(cfg.meses), hasta: ha || DEC_mesAtras_(1) });
    return { ok: true, res: 'Pedido enviado a GitHub: ' + r.desde + ' a ' + r.hasta + ', todas las empresas' };
  }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Entrada de la puerta remota: revisa la clave y corre la tarea. Devuelve {ok, ...}. */
function DEC_tareaWeb_(d) {
  if (!DEC_tareaAuth_(d && d.clave)) return { ok: false, error: 'no autorizado' };
  try { return DEC_tareaCorrer_(d); } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja. */
function DEC_menuTareas() { return DEC_tareaMenu_(DEC_TAREAS_, DEC_tareaCorrer_, 'Declaraciones'); }

function DEC_tareaMenu_(lista, correr, nombre) {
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
