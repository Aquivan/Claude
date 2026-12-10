/**
 * 🔧 Retenciones — Puerta de tareas remotas (10/12/2026, igual que Detracciones y ⚡ Kontaflux).
 * La aplicación web de esta hoja SOLO atiende tareas de revisión con una clave: el repositorio público guarda solo su
 * huella SHA-256 (RET_TAREA_SHA_, la escribe el workflow de despliegue). No recibe datos de nadie más.
 * Tareas: ping · leer (cuenta lo que hay en Drive y en GitHub, sin escribir nada) · importar (lo mismo que la
 * actualización diaria: trae lo descargado a la hoja y ordena los PDF).
 * Si falla, no toca nada más de la hoja.
 */
var RET_TAREAS_ = [
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['leer', '🔒 Contar lo que hay en Drive y en GitHub (solo mira, no escribe)'],
  ['importar', '📥 Actualizar la hoja con lo descargado (lo mismo que la actualización diaria)']
];

function RET_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function doPost(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.accion !== 'tarea') return salida({ ok: false, error: 'accion desconocida' });
    if (!RET_TAREA_SHA_ || !d.clave || RET_tareaSha_(d.clave) !== String(RET_TAREA_SHA_)) return salida({ ok: false, error: 'clave' });
    return salida(RET_tareaCorrer_(d));
  } catch (err) { return salida({ ok: false, error: String(err && err.message || err).slice(0, 300) }); }
}

function doGet() { return ContentService.createTextOutput('ok'); }

function RET_tareaCorrer_(d) {
  var t = String((d && d.tarea) || 'ping');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'retenciones' };
  if (t === 'leer') {
    var cfg = RET_leerConfig_(), arch = RET_listarArchivos_(cfg);
    var dr = arch.filter(function (a) { return a.drive; }), gh = arch.filter(function (a) { return !a.drive; });
    var csv = arch.filter(function (a) { return /^\d{11}\/\d{4}\/\d{2}\/(cre|detalle)\.csv$/.test(a.path); }).map(function (a) { return a.path; });
    var tx = RET_leerTextos_(cfg, csv), filas = 0, leidos = 0;
    csv.forEach(function (r) { if (tx[r] != null) { leidos++; filas += RET_csvObjetos_(tx[r]).length; } });
    var pdf = dr.filter(function (a) { return /\.pdf$/i.test(a.path); }), ok = '';
    if (pdf.length) { var b = RET_leerBlob_(cfg, pdf[0].path, 'prueba.pdf'); ok = b && b.getBytes().length > 500 ? 'sí' : 'no'; }
    return { ok: true, en_drive: dr.length, solo_en_github: gh.length, listas_csv: csv.length, listas_leidas: leidos, filas: filas, pdf_desde_drive: ok || '(no hay)' };
  }
  if (t === 'importar') { var t0 = Date.now(); RET_importarAhora_(); return { ok: true, res: 'Hoja actualizada en ' + Math.round((Date.now() - t0) / 1000) + ' s' }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}
