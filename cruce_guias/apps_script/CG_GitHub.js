/**
 * 🔗 Cruce Facturas y Guías — CG_GitHub.js: leer los XML en GitHub (opcional, más rápido y en paralelo).
 *
 * ⚙️ Configuración → «leerXml» = GITHUB (por defecto) o HOJA. Con GITHUB y el token guardado (⚙️ Automático →
 * 🔑 Guardar token de GitHub), cuando a una empresa le faltan muchos XML la hoja le pide al robot
 * «Cruce · leer XML en GitHub» (cruce-guias-xml.yml) que los lea todos de golpe (decenas a la vez). El robot:
 *   1) pide a esta hoja la lista de XML que faltan (puerta de tareas, con clave: tarea «xml_pedido»);
 *   2) los baja de Drive y los lee (lo mismo que CG_leerGuia_ y CG_refsFactura_), y los suma al «_indice_cruce.json»;
 *   3) avisa a la hoja (tarea «xml_listo») y la empresa sigue sola con el cruce y el reporte.
 * No gasta las conexiones diarias de Google (no cuenta para el tope «topeXml»). Nada de las facturas queda en GitHub:
 * el registro público solo muestra números.
 * Si GitHub falla o no responde en 60 minutos, la empresa sigue leyendo con la hoja, como siempre (no traba nada).
 * Para volver a lo de antes: «leerXml» = HOJA.
 */
var CG_GH_ = { OWNER: 'Aquivan', REPO: 'Claude', RAMA: 'claude/python-codes-izve18', WORKFLOW: 'cruce-guias-xml.yml', MIN: 300, ESPERA_MIN: 60 };

function CG_ghProps_() { return PropertiesService.getScriptProperties(); }
function CG_ghToken_() { return CG_ghProps_().getProperty('CG_GITHUB_TOKEN') || ''; }
function CG_ghHoy_() { return Utilities.formatDate(new Date(), CG_.ZONA, 'yyyyMMdd'); }

/** Cómo leer los XML: 'GITHUB' (siempre en GitHub), 'AUTO' (GitHub solo si faltan CG_GH_.MIN o más) u 'HOJA'.
 *  t.leer (elegido en el menú para esa corrida) manda sobre ⚙️ Configuración → leerXml. */
function CG_ghModo_(cfg, t) {
  var m = String((t && t.leer) || cfg.leerXml || 'AUTO').toUpperCase();
  return /^GIT/.test(m) ? 'GITHUB' : /^HOJ|^GS|^\.GS/.test(m) ? 'HOJA' : 'AUTO';
}

/** ¿Se lee con GitHub esta empresa? (modo GitHub/Auto, token, puerta abierta y GitHub no falló hoy con ella). */
function CG_ghUsar_(cfg, ruc, t) {
  if (CG_ghModo_(cfg, t) === 'HOJA' || (t && t.ghHecho)) return false;   // ghHecho: GitHub ya leyó en esta corrida (no se vuelve a pedir)
  if (!CG_ghToken_() || typeof CG_TAREA_SHA_ === 'undefined' || !CG_TAREA_SHA_) return false;
  return CG_ghProps_().getProperty('CG_GHNO_' + ruc) !== CG_ghHoy_();
}

/** ¿La empresa está esperando a GitHub? Pasados 60 min sin respuesta, deja de esperar y sigue con la hoja. */
function CG_ghEsperando_(ruc, nombre) {
  var p = CG_ghProps_(), ts = Number(p.getProperty('CG_GHW_' + ruc) || 0);
  if (!ts) return false;
  if (Date.now() - ts < CG_GH_.ESPERA_MIN * 60000) return true;
  p.deleteProperty('CG_GHW_' + ruc);
  p.setProperty('CG_GHNO_' + ruc, CG_ghHoy_());
  CG_log_('⚠️ GitHub', nombre || ruc, 'no terminó de leer en ' + CG_GH_.ESPERA_MIN + ' min: sigue leyendo con la hoja (hoy no se vuelve a pedir a GitHub)');
  return false;
}

/** Número de la empresa en 🏢 Empresas (1, 2…): es lo único que viaja a GitHub (el registro es público). */
function CG_ghIdx_(ruc) {
  var l = CG_empresas_(false);
  for (var i = 0; i < l.length; i++) if (l[i].ruc === ruc) return i + 1;
  return 0;
}

/** Pide al robot de GitHub que lea los XML de una empresa. */
function CG_ghPedir_(e, anio) {
  var idx = CG_ghIdx_(e.ruc);
  if (!idx) throw new Error('la empresa no está en 🏢 Empresas');
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + CG_GH_.OWNER + '/' + CG_GH_.REPO + '/actions/workflows/' + CG_GH_.WORKFLOW + '/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + CG_ghToken_(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: CG_GH_.RAMA, inputs: { empresa: String(idx), anio: String(anio) } })
  });
  var c = r.getResponseCode();
  if (c !== 204) throw new Error('GitHub respondió HTTP ' + c + (c === 401 || c === 403 || c === 404 ? ' (revise el token: necesita «Actions: Read and write»)' : ''));
  CG_ghProps_().setProperty('CG_GHW_' + e.ruc, String(Date.now()));
}

/** Tarea «xml_pedido» (la llama el robot): lista de XML que faltan + permiso de Drive por una hora. */
function CG_ghPedido_(d) {
  var lista = CG_empresas_(false), k = parseInt(d.idx, 10), e = lista[k - 1], anio = parseInt(d.anio, 10) || new Date().getFullYear();
  if (!e) return { ok: false, error: 'no hay empresa número ' + d.idx + ' (hay ' + lista.length + ')' };
  CG_ghProps_().setProperty('CG_GHW_' + e.ruc, String(Date.now()));   // mientras tanto la hoja no lee esta empresa
  var P = CG_prep_({ ruc: e.ruc, anio: anio });
  if (P.vacio) { CG_ghProps_().deleteProperty('CG_GHW_' + e.ruc); return { ok: true, n: k, faltan: [], nota: 'sin libros de Kontaflux' }; }
  var carpeta = CG_carpetaEmpresa_(e), ind = CG_indice_(carpeta), faltan = CG_faltan_(ind, P.facturas, P.control);
  CG_marcarEmpresa_(e, '⏳ ' + anio + ': leyendo ' + faltan.length + ' XML en GitHub (rápido, en paralelo)…');
  CG_log_('🐙 GitHub', e.nombre, anio + ' · ' + faltan.length + ' XML por leer en GitHub');
  return { ok: true, n: k, anio: anio, carpeta: carpeta.getId(), indice: ind._archivo ? ind._archivo.getId() : '', faltan: faltan, token: ScriptApp.getOAuthToken() };
}

/** Tarea «xml_listo» (la llama el robot al terminar): la empresa pasa adelante en la cola y sigue con el cruce. */
function CG_ghListo_(d, fallo) {
  var lista = CG_empresas_(false), k = parseInt(d.idx, 10), e = lista[k - 1], anio = parseInt(d.anio, 10) || new Date().getFullYear();
  if (!e) return { ok: false, error: 'no hay empresa número ' + d.idx };
  CG_ghProps_().deleteProperty('CG_GHW_' + e.ruc);
  if (fallo) {   // GitHub no pudo: hoy esta empresa sigue con la hoja
    CG_ghProps_().setProperty('CG_GHNO_' + e.ruc, CG_ghHoy_());
    CG_log_('⚠️ GitHub', e.nombre, anio + ' · no pudo leer los XML: sigue leyendo con la hoja');
  }
  var q = CG_cola_().filter(function (x) { return !(x.ruc === e.ruc && x.anio === anio); });
  q.unshift({ ruc: e.ruc, anio: anio, ghHecho: true });
  CG_guardarCola_(q);
  if (!fallo) CG_log_('🐙 GitHub', e.nombre, anio + ' · leídos ' + (d.leidos || 0) + ' XML' + (d.errores ? ' · ' + d.errores + ' no se pudieron leer' : '') + ' · sigue el cruce');
  CG_seguirLuego_();
  return { ok: true, res: 'Empresa ' + k + ' (' + anio + ') sigue con el cruce en 1 minuto' };
}

/* ================================================================ menú */

function CG_menuTokenGh() {
  var ui = CG_ui_();
  var r = ui.prompt('🔑 Token de GitHub', 'Para leer los XML en GitHub (más rápido). Pegue un token de GitHub con permiso «Actions: Read and write» sobre el repositorio ' +
    CG_GH_.OWNER + '/' + CG_GH_.REPO + ' (puede usar el mismo de Kontaflux u otras hojas). Se guarda solo en este proyecto; no se ve en la hoja.\n\n' +
    'Escriba BORRAR para quitarlo (vuelve a leer con la hoja).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim();
  if (/^borrar$/i.test(t)) { CG_ghProps_().deleteProperty('CG_GITHUB_TOKEN'); CG_log_('🔑 Token GitHub', '', 'borrado'); ui.alert('Token borrado: los XML se leen con la hoja.'); return; }
  if (!/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}$/.test(t)) { ui.alert('Eso no parece un token de GitHub.'); return; }
  CG_ghProps_().setProperty('CG_GITHUB_TOKEN', t);
  var c = UrlFetchApp.fetch('https://api.github.com/repos/' + CG_GH_.OWNER + '/' + CG_GH_.REPO + '/actions/workflows/' + CG_GH_.WORKFLOW, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' } }).getResponseCode();
  CG_log_('🔑 Token GitHub', '', 'guardado' + (c === 200 ? ' y probado' : ' (prueba HTTP ' + c + ')'));
  ui.alert(c === 200 ? '✅ Token guardado y probado. Los XML se leerán en GitHub (⚙️ Configuración → leerXml).' : '⚠️ Token guardado, pero la prueba respondió HTTP ' + c + '. Revise el permiso «Actions: Read and write».');
}
