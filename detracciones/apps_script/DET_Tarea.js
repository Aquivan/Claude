/**
 * 🔧 Detracciones — Tareas de mantenimiento (igual que ⚡ Kontaflux).
 * Una sola lista fija de tareas (DET_TAREAS_) que se usa por dos entradas:
 *   1) la puerta remota (aplicación web): exige una clave persistente; el repositorio público guarda
 *      SOLO su huella SHA-256 (DET_TAREA_SHA_, la escribe el workflow de despliegue); la clave nunca va al repo;
 *   2) el menú de la hoja «🔧 Tareas de mantenimiento…» (DET_menuTareas): no pide clave porque quien lo usa
 *      ya entró con su cuenta de Google. Desde el editor de Apps Script también se puede correr DET_menuTareas.
 * Solo tareas de mantenimiento o revisión: no borra ni mueve nada. Si una tarea falla, no toca lo demás.
 */
var DET_TAREAS_ = [
  // [clave, qué hace, (pregunta para un dato), (nombre del dato)]
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['descargar', '⬇ Pedir a SUNAT los depósitos de los últimos 30 días (todas las empresas; con el motor elegido)'],
  ['motor_estado', '⚙️ Estado del motor Apps Script (motor elegido, empresas con clave, cola)'],
  ['motor_claves', '🔑 Traer claves SOL desde GitHub (para el motor Apps Script)'],
  ['motor_probar', '🧪 Probar el motor Apps Script: entrar a SUNAT y contar un mes (no guarda nada)', '¿Qué mes? (aaaamm; vacío = este mes)', 'anio'],
  ['motor_descargar', '⚙️ Descargar los últimos 30 días con el motor Apps Script (aunque Config diga GitHub)']
];

function DET_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function DET_tareaAuth_(clave) {
  if (typeof DET_TAREA_SHA_ === 'undefined' || !DET_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return DET_tareaSha_(clave) === String(DET_TAREA_SHA_);
}

/** Corre una tarea de la lista (quien llama ya revisó la clave o es el menú de la hoja). */
function DET_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'detracciones', v: 2,
    puerta: (typeof DET_TAREA_SHA_ !== 'undefined' && DET_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)' };
  if (t === 'descargar') { var cfg = DET_leerConfig_(); DET_despachar_(cfg, 'todas', '', ''); return { ok: true, res: 'Pedido enviado ' + (DET_motorAS_(cfg) ? 'al motor Apps Script' : 'a GitHub') + ' (últimos 30 días, todas las empresas' + (cfg.bajarConstancias ? ', con constancias' : '') + ')' }; }
  if (t === 'motor_estado') return DET_motorEstado_();
  if (t === 'motor_claves') { DET_pedirClaves_(DET_leerConfig_()); return { ok: true, res: 'Pedido enviado: en 1 a 2 minutos las claves quedan guardadas' }; }
  if (t === 'motor_probar') return DET_motorProbar_(d.anio, d.idx);
  if (t === 'motor_descargar') { var r = DET_motorEncolar_(DET_leerConfig_(), 'todas', '', ''); return { ok: true, res: 'En cola para el motor Apps Script: ' + r.empresas + ' empresa(s)' + (r.sinClave ? ' · sin clave: ' + r.sinClave : '') }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Entrada de la puerta remota: revisa la clave y corre la tarea. Devuelve {ok, ...}. */
function DET_tareaWeb_(d) {
  if (!DET_tareaAuth_(d && d.clave)) return { ok: false, error: 'no autorizado' };
  try { return DET_tareaCorrer_(d); } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja. */
function DET_menuTareas() { return DET_tareaMenu_(DET_TAREAS_, DET_tareaCorrer_, 'Detracciones'); }

function DET_tareaMenu_(lista, correr, nombre) {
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
