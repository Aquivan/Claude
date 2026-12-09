/**
 * 🔧 Cobranzas / Telegram — Puerta de tareas remotas (igual que ⚡ Kontaflux).
 * Permite ejecutar tareas de MANTENIMIENTO (no borrar, no mover) desde fuera, sin abrir la hoja.
 * Se entra por la aplicación web con ?canal=tarea y una clave persistente: el repositorio público
 * guarda SOLO su huella SHA-256 (TG_TAREA_SHA_, la escribe el workflow «Desplegar Cobranzas» desde
 * el secret fijo CLASPRC_JSON); la clave en sí nunca va al repositorio. Solo corre tareas de una
 * lista fija (whitelist). NO afecta en nada a los mensajes del bot de Telegram (es otro canal).
 */
function TG_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function TG_tareaAuth_(clave) {
  if (typeof TG_TAREA_SHA_ === 'undefined' || !TG_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return TG_tareaSha_(clave) === String(TG_TAREA_SHA_);
}

/** Ejecuta una tarea de la lista fija. Devuelve JSON. */
function TG_tareaWeb_(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var d; try { d = JSON.parse(e.postData.contents); } catch (x) { return salida({ ok: false, error: 'pedido ilegible' }); }
  if (!TG_tareaAuth_(d.clave)) return salida({ ok: false, error: 'no autorizado' });
  var t = String(d.tarea || '');
  try {
    if (t === 'ping') return salida({ ok: true, pong: true, proyecto: 'cobranzas', v: 1 });
    return salida({ ok: false, error: 'tarea desconocida: ' + t });
  } catch (x) { return salida({ ok: false, error: String(x && x.message || x).slice(0, 300) }); }
}
