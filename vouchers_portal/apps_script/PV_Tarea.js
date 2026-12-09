/**
 * 🔧 Portal de Vouchers — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Permite ejecutar tareas de MANTENIMIENTO sobre la hoja «Sistema de Vouchers» (que este portal ya
 * lee y escribe por su ID) desde fuera, sin abrir nada. Se entra por el doPost con f='tarea' y una
 * clave persistente: el repositorio público guarda SOLO su huella SHA-256 (PV_TAREA_SHA_, la escribe
 * el workflow desde el secret fijo CLASPRC_JSON); la clave nunca va al repo. Solo tareas de lista fija.
 */
function PV_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function PV_tareaAuth_(clave) {
  if (typeof PV_TAREA_SHA_ === 'undefined' || !PV_TAREA_SHA_) return false;
  if (!clave) return false;
  return PV_tareaSha_(clave) === String(PV_TAREA_SHA_);
}

/** Ejecuta una tarea de la lista fija. Devuelve {ok, ...}. */
function PV_tareaWeb_(q) {
  if (!PV_tareaAuth_(q.clave)) return { ok: false, error: 'no autorizado' };
  var t = String(q.tarea || '');
  try {
    if (t === 'ping') return { ok: true, pong: true, proyecto: 'vouchers_portal', v: 1 };
    return { ok: false, error: 'tarea desconocida: ' + t };
  } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}
