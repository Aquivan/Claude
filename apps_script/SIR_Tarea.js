/**
 * 🔧 Panel SIRE — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Ejecuta tareas de MANTENIMIENTO/diagnóstico sin abrir la hoja. Se entra por el doPost con
 * accion='tarea' y una clave persistente: el repositorio público guarda SOLO su huella SHA-256
 * (SIR_TAREA_SHA_, la escribe el workflow desde el secret fijo CLASPRC_JSON). Solo lista fija.
 */
function SIR_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function SIR_tareaAuth_(clave) {
  if (typeof SIR_TAREA_SHA_ === 'undefined' || !SIR_TAREA_SHA_) return false;
  if (!clave) return false;
  return SIR_tareaSha_(clave) === String(SIR_TAREA_SHA_);
}

function SIR_tareaWeb_(d) {
  if (!SIR_tareaAuth_(d.clave)) return { ok: false, error: 'no autorizado' };
  var t = String(d.tarea || '');
  try {
    if (t === 'ping') return { ok: true, pong: true, proyecto: 'panel_sire', v: 1 };
    return { ok: false, error: 'tarea desconocida: ' + t };
  } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}
