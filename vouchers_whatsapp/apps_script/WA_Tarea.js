/**
 * 🔧 Vouchers WhatsApp — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Ejecuta tareas de MANTENIMIENTO/diagnóstico sin abrir la hoja. Se entra por el doPost con
 * canal='tarea' y una clave persistente: el repositorio público guarda SOLO su huella SHA-256
 * (WA_TAREA_SHA_, la escribe el workflow desde el secret fijo CLASPRC_JSON). Solo lista fija.
 * A diferencia de los demás proyectos, aquí la respuesta se devuelve con ContentService (JSON),
 * para que quien sigue la redirección de Apps Script (302 → GET) pueda leer el resultado.
 */
function WA_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function WA_tareaAuth_(clave) {
  if (typeof WA_TAREA_SHA_ === 'undefined' || !WA_TAREA_SHA_) return false;
  if (!clave) return false;
  return WA_tareaSha_(clave) === String(WA_TAREA_SHA_);
}

function WA_tareaSalida_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function WA_tareaWeb_(e) {
  var d = {};
  try { d = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { d = {}; }
  if (!WA_tareaAuth_(d.clave)) return WA_tareaSalida_({ ok: false, error: 'no autorizado' });
  var t = String(d.tarea || '');
  try {
    if (t === 'ping') return WA_tareaSalida_({ ok: true, pong: true, proyecto: 'vouchers_whatsapp', v: 1 });
    return WA_tareaSalida_({ ok: false, error: 'tarea desconocida: ' + t });
  } catch (x) { return WA_tareaSalida_({ ok: false, error: String(x && x.message || x).slice(0, 300) }); }
}
