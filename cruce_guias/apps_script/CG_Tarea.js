/**
 * 🔧 Cruce Facturas y Guías — Tareas de mantenimiento (igual que en las demás hojas).
 * Una sola lista fija (CG_TAREAS_) para dos entradas:
 *   1) la puerta remota (aplicación web, doPost): exige una clave; el repositorio público guarda SOLO su huella SHA-256
 *      (CG_TAREA_SHA_, la escribe el workflow de despliegue);
 *   2) el menú 🔗 Cruce → «🔧 Tareas de mantenimiento…» (sin clave: ya se entró con la cuenta de Google).
 * Lo que devuelve NO lleva nombres ni RUC de empresas (los registros de GitHub son públicos): «Empresa 1, 2…» y números.
 * No borra ni mueve nada; si una tarea falla, no toca lo demás.
 */
var CG_TAREAS_ = [
  // [clave, qué hace, (pregunta para un dato), (nombre del dato)]
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['estado', '⏳ ¿Cómo va? Empresas, libros encontrados, cola, panel y últimos registros (solo mira)'],
  ['buscar', '🔍 Buscar empresas y libros (arma la hoja si hace falta)'],
  ['cruzar', '▶️ Cruzar todas las empresas activas (sigue sola por turnos)', '¿Qué año? (vacío = año actual)', 'anio'],
  ['cruzar_una', '🏢 Cruzar UNA empresa ahora (pasa adelante en la cola; año actual)', '¿Qué empresa? (número de la lista de 🏢 Empresas)', 'idx'],
  ['reportes', '⚡ Solo rehacer los reportes con lo ya leído (año actual)'],
  ['github', '🐙 Probar GitHub: la hoja pide al robot que lea los XML que falten de UNA empresa (año actual)', '¿Qué empresa? (número de la lista de 🏢 Empresas)', 'idx'],
  ['detener', '⏹ Detener lo que está en cola (lo leído queda guardado)']
];

function CG_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}
function CG_tareaAuth_(clave) {
  if (typeof CG_TAREA_SHA_ === 'undefined' || !CG_TAREA_SHA_ || !clave) return false;   // puerta cerrada si no hay huella
  return CG_tareaSha_(clave) === String(CG_TAREA_SHA_);
}

/** Texto sin RUC (11 dígitos) ni nombres para los registros públicos. */
function CG_tapar_(s) { return String(s || '').replace(/\d{11}/g, '#').slice(0, 220); }

function CG_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'cruce_guias', v: 1,
    puerta: (typeof CG_TAREA_SHA_ !== 'undefined' && CG_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)' };
  if (t === 'estado') return CG_tareaEstado_();
  // 🐙 las usa SOLO el robot «Cruce · leer XML en GitHub» (no salen en el menú)
  if (t === 'xml_pedido') return CG_ghPedido_(d);
  if (t === 'xml_listo') return CG_ghListo_(d);
  if (t === 'xml_fallo') return CG_ghListo_(d, true);
  if (t === 'xml_token') return { ok: true, token: ScriptApp.getOAuthToken() };
  if (t === 'buscar') { var n = CG_buscar_(); var st = CG_tareaEstado_(); st.agregadas = n; return st; }
  if (t === 'cruzar') {
    CG_preparar_();
    var anio = parseInt(d.anio, 10) || new Date().getFullYear(), emp = CG_empresas_(true);
    if (!emp.length) { CG_buscar_(); emp = CG_empresas_(true); }
    if (!emp.length) return { ok: false, error: 'no hay empresas activas (🔍 Buscar empresas y libros no encontró ninguna)' };
    CG_encolar_(emp.map(function (e) { return { ruc: e.ruc, anio: anio }; }));
    CG_log_('▶️ Cruzar todo', '', emp.length + ' empresa(s) · ' + anio + ' (tarea de mantenimiento)');
    CG_seguirLuego_();
    return { ok: true, res: 'En cola ' + emp.length + ' empresa(s) de ' + anio + '; empieza en 1 minuto y sigue sola por turnos' };
  }
  if (t === 'cruzar_una') {
    var lista = CG_empresas_(false), k = parseInt(d.idx, 10), e1 = lista[k - 1], a1 = parseInt(d.anio, 10) || new Date().getFullYear();
    if (!e1) return { ok: false, error: 'no hay empresa número ' + d.idx + ' (hay ' + lista.length + ')' };
    var q1 = CG_cola_().filter(function (x) { return !(x.ruc === e1.ruc && x.anio === a1); });
    q1.unshift({ ruc: e1.ruc, anio: a1 });
    CG_guardarCola_(q1);
    CG_log_('🏢 Cruzar una', e1.nombre, a1 + ' (tarea de mantenimiento, pasa adelante)');
    CG_seguirLuego_();
    return { ok: true, res: 'Empresa ' + k + ' (' + a1 + ') primera en la cola; empieza en 1 minuto' };
  }
  if (t === 'reportes') {
    CG_preparar_();
    var a2 = new Date().getFullYear(), e2 = CG_empresas_(true);
    CG_encolar_(e2.map(function (e) { return { ruc: e.ruc, anio: a2, solo: true }; }));
    CG_log_('⚡ Solo reportes', '', e2.length + ' empresa(s) (tarea de mantenimiento)');
    CG_seguirLuego_();
    return { ok: true, res: 'En cola ' + e2.length + ' empresa(s) (solo reportes)' };
  }
  if (t === 'github') {
    var l3 = CG_empresas_(false), e3 = l3[parseInt(d.idx, 10) - 1], a3 = parseInt(d.anio, 10) || new Date().getFullYear();
    if (!e3) return { ok: false, error: 'no hay empresa número ' + d.idx + ' (hay ' + l3.length + ')' };
    if (!CG_ghToken_()) return { ok: false, error: 'falta guardar el token (🔗 Cruce → ⚙️ Automático → 🔑 Guardar token de GitHub)' };
    CG_ghPedir_(e3, a3);
    CG_log_('🐙 GitHub', e3.nombre, a3 + ' · prueba: pedido enviado (tarea de mantenimiento)');
    return { ok: true, res: 'GitHub aceptó el pedido con el token de la hoja: el robot «Cruce · leer XML en GitHub» arranca en segundos para la empresa ' + d.idx };
  }
  if (t === 'detener') { CG_guardarCola_([]); CG_quitar_('CG_seguir'); CG_log_('⏹ Detener', '', 'cola vaciada (tarea de mantenimiento)'); return { ok: true, res: 'Cola vaciada' }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Solo mira: qué tiene la hoja, sin nombres ni RUC. */
function CG_tareaEstado_() {
  var ss = CG_ss_(), out = { ok: true };
  var h = ss.getSheetByName(CG_.H_EMP);
  if (!h) return { ok: true, hoja: 'todavía sin armar (use «buscar»)' };
  var emp = CG_empresas_(false), n = emp.length;
  out.empresas = n; out.activas = emp.filter(function (e) { return e.activa; }).length;
  if (n) {
    var v = h.getRange(2, 4, n, 5).getDisplayValues();
    var hay = function (c) { return v.filter(function (f) { return f[c] && f[c].indexOf('no encontrado') < 0; }).length; };
    out.libros_encontrados = 'compras ' + hay(0) + '/' + n + ' · ventas ' + hay(1) + '/' + n + ' · guías ' + hay(2) + '/' + n;
    out.resultado = v.map(function (f, i) { return 'Empresa ' + (i + 1) + ': ' + (CG_tapar_(f[4]) || '—') + (f[3] ? ' (' + f[3] + ')' : ''); });
  }
  var q = CG_cola_();
  out.en_cola = q.length;
  var pr = PropertiesService.getScriptProperties().getProperties();
  out.github = 'leerXml ' + (CG_cfg_().leerXml || '') + ' · token ' + (pr.CG_GITHUB_TOKEN ? 'sí' : 'no') + ' · esperando a GitHub: ' +
    Object.keys(pr).filter(function (k) { return /^CG_GHW_/.test(k); }).length;
  try { if (CG_vigia_(1)) { out.reanudado = 'la cola estaba parada: se reanudó (sigue en 1 minuto)'; CG_log_('🛟 Cola reanudada', '', 'había ' + q.length + ' trabajo(s) en cola sin turno programado'); } } catch (e) {}
  out.trabajando = ScriptApp.getProjectTriggers().some(function (x) { return x.getHandlerFunction() === 'CG_seguir'; });
  var p = ss.getSheetByName(CG_.H_PANEL);
  if (p && p.getLastRow() > 1) {
    out.panel = p.getRange(2, 3, p.getLastRow() - 1, 9).getValues().map(function (f, i) {
      return 'Fila ' + (i + 1) + ' · ' + f[0] + ': compras ' + f[1] + ', ventas ' + f[2] + ' · ✅ ' + f[3] + ' · 🔎 ' + f[4] + ' · ⚠️ ' + f[5] + ' · ❌ ' + f[6] + ' · ➖ ' + f[7] + ' · 🚚 sin factura ' + (f[8] || 0);
    });
  }
  var g = ss.getSheetByName(CG_.H_REG);
  if (g && g.getLastRow() > 1) out.ultimos_registros = g.getRange(2, 1, Math.min(8, g.getLastRow() - 1), 4).getDisplayValues()
    .map(function (f) { return f[0] + ' ' + f[1] + (/Error|⚠️|⏱|Cruce$|GitHub/.test(f[1]) ? ' · ' + CG_tapar_(f[3]).slice(0, 140) : ''); });
  return out;
}

/** Puerta remota (aplicación web). */
function doPost(e) {
  var d = {}, res;
  try { d = JSON.parse(e.postData.contents); } catch (x) { d = {}; }
  if (d.accion !== 'tarea') res = { ok: false, error: 'acción desconocida' };
  else if (!CG_tareaAuth_(d.clave)) res = { ok: false, error: 'no autorizado' };
  else { try { res = CG_tareaCorrer_(d); } catch (x) { res = { ok: false, error: CG_tapar_(x && x.message || x) }; } }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('🔗 Cruce Facturas y Guías: aplicación web activa.'); }

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja. */
function CG_menuTareas() {
  var ui = CG_ui_(), lista = CG_TAREAS_;
  var r = ui.prompt('🔧 Tareas de mantenimiento · Cruce', lista.map(function (y, i) { return (i + 1) + '. ' + y[1]; }).join('\n') + '\n\nEscriba el número (vacío = 1):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var k = parseInt(r.getResponseText(), 10) || 1;
  if (k < 1 || k > lista.length) { ui.alert('Ese número no está en la lista.'); return null; }
  var x = lista[k - 1], d = { tarea: x[0] };
  if (x[2]) {
    var r2 = ui.prompt('🔧 ' + x[1], x[2], ui.ButtonSet.OK_CANCEL);
    if (r2.getSelectedButton() !== ui.Button.OK) return null;
    d[x[3] || 'dato'] = String(r2.getResponseText() || '').trim();
  }
  var res;
  try { res = CG_tareaCorrer_(d); } catch (e) { res = { ok: false, error: String(e && e.message || e).slice(0, 300) }; }
  var cuerpo = res && (res.res || res) || {};
  var lineas = typeof cuerpo !== 'object' ? [String(cuerpo)] : Object.keys(cuerpo).filter(function (q) { return q !== 'ok'; }).map(function (q) {
    var v = cuerpo[q]; return '• ' + q + ': ' + (Array.isArray(v) ? '\n   ' + v.join('\n   ') : typeof v === 'object' ? JSON.stringify(v) : v);
  });
  ui.alert('🔧 Tareas de mantenimiento · Cruce', (res && res.ok ? '✅ Listo: ' : '❌ No se pudo: ') + x[1] + '\n\n' + lineas.join('\n').slice(0, 1800), ui.ButtonSet.OK);
  return res;
}
