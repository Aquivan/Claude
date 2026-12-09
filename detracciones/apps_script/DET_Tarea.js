/**
 * 🔧 Detracciones — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Ejecuta tareas de MANTENIMIENTO/diagnóstico sin abrir la hoja. Se entra por el doPost con
 * accion='tarea' y una clave persistente: el repositorio público guarda SOLO su huella SHA-256
 * (DET_TAREA_SHA_, la escribe el workflow desde el secret fijo CLASPRC_JSON). Solo lista fija.
 */
function DET_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function DET_tareaAuth_(clave) {
  if (typeof DET_TAREA_SHA_ === 'undefined' || !DET_TAREA_SHA_) return false;
  if (!clave) return false;
  return DET_tareaSha_(clave) === String(DET_TAREA_SHA_);
}

function DET_tareaWeb_(d) {
  if (!DET_tareaAuth_(d.clave)) return { ok: false, error: 'no autorizado' };
  var t = String(d.tarea || '');
  try {
    if (t === 'ping') return { ok: true, pong: true, proyecto: 'detracciones', v: 1 };
    return { ok: false, error: 'tarea desconocida: ' + t };
  } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}
