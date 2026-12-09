/**
 * 🔧 Notificaciones — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Ejecuta tareas de MANTENIMIENTO/diagnóstico sin abrir la hoja. Se entra por el doPost con
 * accion='tarea' y una clave persistente: el repositorio público guarda SOLO su huella SHA-256
 * (NOT_TAREA_SHA_, la escribe el workflow desde el secret fijo CLASPRC_JSON). Solo lista fija.
 */
function NOT_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function NOT_tareaAuth_(clave) {
  if (typeof NOT_TAREA_SHA_ === 'undefined' || !NOT_TAREA_SHA_) return false;
  if (!clave) return false;
  return NOT_tareaSha_(clave) === String(NOT_TAREA_SHA_);
}

function NOT_tareaWeb_(d) {
  if (!NOT_tareaAuth_(d.clave)) return { ok: false, error: 'no autorizado' };
  var t = String(d.tarea || '');
  try {
    if (t === 'ping') return { ok: true, pong: true, proyecto: 'notificaciones', v: 1 };
    return { ok: false, error: 'tarea desconocida: ' + t };
  } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}
