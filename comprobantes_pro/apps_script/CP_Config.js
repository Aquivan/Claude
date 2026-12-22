/**
 * ⚡ Kontaflux — CP_Config.js: menú, configuración, GitHub y utilidades comunes.
 *
 * Proyecto APARTE (no depende de ninguna otra hoja). Baja las COMPRAS del SIRE con su XML, sus datos (JSON) y un PDF armado
 * con esos datos, los guarda en Drive y arma un libro por empresa y año (comprobantes, productos, notas, detracciones).
 * Dos motores: 🚀 GitHub (rápido, muchos a la vez) y ⚙️ Apps Script (sin GitHub, por tramos de 4,5 min).
 * Claves: en Propiedades del script (nunca en la hoja ni en el código). Funciones CP_.
 */

var CP_ = {
  TITULO: '⚡ Kontaflux',
  RAIZ: '⚡ Kontaflux', RAIZ_ANTES: '📒 Comprobantes SUNAT · Pro',   // nombre anterior (hasta el 08/12/2026)
  OWNER: 'Aquivan', REPO: 'Claude', RAMA: 'claude/python-codes-izve18', WORKFLOW: 'comprobantes-pro.yml',
  ZONA: 'America/Lima',
  H_PANEL: '📊 Panel', H_EMP: '🏢 Empresas', H_REG: '🩺 Registro', H_AYUDA: '📖 Ayuda', H_EST: '_Estado', H_CONS: '🧮 Consolidado IGV',
  ACENTO: '#1F3A5F', SUAVE: '#F1F5F9', LINEA: '#CBD5E1', GRIS: '#64748B',
  MESES: ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  MES3: ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic']
};

var CP_CFG_DEF_ = { motor: 'github', paralelo: 24, xml: true, json: true, pdf: true, validar: true, libros: ['compra', 'venta'],
  auto: false, autoHora: 1, autoMeses: 1, autoGracia: 7, autoRepaso: '14,25,ult', validarAuto: false, sireVersiones: true, noAnotados: true, liquidacion: true, grupo: true, sinRepetidos: true, comprasUsdSire: true, sireLimpiar: true, fechasSinHora: true, manoFucsia: true, sireAjustes: true, detPagada: true };

/* ============================================================ menú */

function onOpen() {
  try { if (typeof EMP_menu_ === 'function') EMP_menu_(); } catch (e) { /* 🏢 Empresas: la misma ventanita en todas las hojas */ }
  try { CP_empNuevas_(); } catch (e) {}   // 🏢 empresas nuevas de la ventanita → pestaña 🏢 Empresas
  var ui = SpreadsheetApp.getUi();
  try { var ss = SpreadsheetApp.getActiveSpreadsheet(); if (/Comprobantes SUNAT/.test(ss.getName())) ss.rename(CP_.TITULO); } catch (e) {}   // nombre nuevo
  ui.createMenu('⚡ Kontaflux')
    .addItem('⬇️ Descargar…', 'CP_menuDescargar')
    .addItem('⚡ Mes anterior (todas las empresas)', 'CP_menuMesAnterior')
    .addItem('🔁 Completar lo que falta (año en el panel)', 'CP_menuCompletar')
    .addSeparator()
    .addItem('📊 Actualizar panel', 'CP_menuPanel')
    .addItem('📂 Abrir libro de una empresa…', 'CP_menuAbrirLibro')
    .addItem('📁 Abrir carpeta en Drive', 'CP_menuAbrirCarpeta')
    .addItem('📤 Exportar un libro a Excel…', 'CP_menuExcel')
    .addItem('🗂️ Compras y ventas del grupo (actualizar)', 'CP_menuGrupo')
    .addSubMenu(ui.createMenu('🧮 Liquidación IGV')
      .addItem('🧮 Consolidado de todas las empresas (actualizar)', 'CP_menuConsolidado')
      .addItem('📂 Abrir la liquidación de una empresa…', 'CP_menuLiqAbrir')
      .addItem('🧮 Armar liquidaciones con lo ya descargado (año del panel)', 'CP_menuLiqArmar')
      .addItem('↩️ Volver a la fórmula (celdas editadas)…', 'CP_menuLiqVolver'))
    .addSubMenu(ui.createMenu('🧾 Retención 3%')
      .addItem('🧾 Actualizar (padrones SUNAT, libros y resumen del grupo)', 'CP_menuRetencion')
      .addItem('🔛 Encender / apagar la columna de retención', 'CP_menuRetencionOnOff'))
    .addItem('🧮 Rehacer libros del año (Tipo IGV, IGV y Total en Productos)', 'CP_menuRehacerLibros')
    .addSubMenu(ui.createMenu('🚚 Guías SUNAT')
      .addItem('⬇️ Bajar los últimos 15 días (todas las empresas)', 'CP_menuGreDias')
      .addItem('⬇️ Bajar una empresa / meses…', 'CP_menuGreMeses')
      .addItem('🚫 Verificar anuladas (últimos 3 meses)', 'CP_menuGreVerificar')
      .addItem('📊 Rehacer el reporte del año…', 'CP_menuGreReporte')
      .addItem('📋 Ver cómo va', 'CP_menuGreEstado')
      .addItem('📁 Abrir la carpeta de guías', 'CP_menuGreCarpeta'))
    .addSeparator()
    .addSubMenu(ui.createMenu('✔️ Validar')
      .addItem('✔️ Revalidar en SUNAT un mes…', 'CP_menuRevalidar')
      .addItem('⚠️ Actualizar lista SSCO y revisar', 'CP_menuSsco'))
    .addSubMenu(ui.createMenu('⚙️ Configuración')
      .addItem('🏢 Empresas: cargar las del grupo', 'CP_menuCargarEmpresas')
      .addItem('🔑 Guardar token de GitHub', 'CP_menuToken')
      .addItem('🔑 Traer claves SUNAT desde GitHub (para el motor Apps Script)', 'CP_menuTraerClaves')
      .addItem('🔑 Escribir claves de una empresa…', 'CP_menuClaveEmpresa')
      .addItem('🔑 Credencial de validación (Consulta Integrada)…', 'CP_menuValidezCred')
      .addItem('⚙️ Opciones…', 'CP_menuOpciones')
      .addItem('⏰ Descarga automática diaria (encender / apagar)', 'CP_menuAuto')
      .addItem('📁 Ordenar compras en carpeta «Compras» (todas las empresas)', 'CP_menuOrdenarCompras')
      .addItem('↩️ Deshacer el último orden de carpetas', 'CP_menuDeshacerOrden')
      .addItem('🧪 Probar conexión', 'CP_menuProbar')
      .addItem('🔧 Tareas de mantenimiento…', 'CP_menuTareas'))
    .addItem('🩺 Estado y registro', 'CP_menuEstado')
    .addItem('↩️ Deshacer un mes…', 'CP_menuDeshacer')
    .addItem('❓ Ayuda', 'CP_menuAyuda')
    .addSeparator()
    .addItem('📸 Copiar selección como imagen', 'CPI_abrir')
    .addToUi();
}

/* ============================================================ configuración y propiedades */

function CP_props_() { return PropertiesService.getScriptProperties(); }
function CP_prop_(k, def) { var v = CP_props_().getProperty(k); return v == null ? (def === undefined ? '' : def) : v; }
function CP_json_(k, def) { try { var v = CP_props_().getProperty(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function CP_guardarJson_(k, v) { CP_props_().setProperty(k, JSON.stringify(v)); }

function CP_cfg_() {
  var c = CP_json_('CP_CFG', {}), o = {};
  Object.keys(CP_CFG_DEF_).forEach(function (k) { o[k] = c[k] === undefined ? CP_CFG_DEF_[k] : c[k]; });
  return o;
}
function CP_guardarCfg_(o) { var c = CP_cfg_(); Object.keys(o).forEach(function (k) { if (k in CP_CFG_DEF_) c[k] = o[k]; }); CP_guardarJson_('CP_CFG', c); return c; }

function CP_ss_() {
  try { var a = SpreadsheetApp.getActiveSpreadsheet(); if (a) return a; } catch (e) {}
  if (CP_HOJA_ID_) return SpreadsheetApp.openById(CP_HOJA_ID_);
  var id = CP_prop_('CP_HOJA_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('No encuentro la hoja (falta el despliegue).');
}

function CP_ahora_() { return Utilities.formatDate(new Date(), CP_.ZONA, 'yyyy-MM-dd HH:mm:ss'); }
/** Fecha y hora para leer: «22/12/2026 15:47» (la hoja a veces devuelve la fecha como fecha y otras como texto). */
function CP_fechaHora_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, CP_.ZONA, 'dd/MM/yyyy HH:mm');
  var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[4] : '') : String(v || '');
}
function CP_hoy_() { return Utilities.formatDate(new Date(), CP_.ZONA, 'yyyy-MM-dd'); }

/** AAAAMM del mes anterior (o de n meses atrás). */
function CP_mesAtras_(n) {
  var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (n || 1));
  return Utilities.formatDate(d, CP_.ZONA, 'yyyyMM');
}
/** ⏰ Meses que baja el automático en una fecha: siempre el mes en curso (del 1 a hoy); el MES ANTERIOR también
 *  del día 1 al «autoGracia» (facturas que llegan tarde) y en los días de repaso «autoRepaso» (ej. «14,25,ult»:
 *  propuesta y aceptado al declarar). Cada bajada REEMPLAZA el mes en el libro, así que nunca se duplica. */
function CP_periodosAuto_(fecha, c) {
  c = c || CP_cfg_(); fecha = fecha || new Date();
  var hoy = Utilities.formatDate(fecha, CP_.ZONA, 'yyyyMMdd'), dia = +hoy.slice(6), y = +hoy.slice(0, 4), m = +hoy.slice(4, 6);
  var ult = new Date(y, m, 0).getDate(), pm = m - 1, py = y;
  if (pm < 1) { pm = 12; py--; }
  var ant = py + ('0' + pm).slice(-2), act = hoy.slice(0, 6);
  var rep = String(c.autoRepaso || '').toLowerCase().split(/[^0-9a-z]+/).filter(String).map(function (x) { return x === 'ult' || x === 'ultimo' ? ult : +x; });
  var conAnt = dia <= (+c.autoGracia || 0) || rep.indexOf(dia) >= 0;
  return { periodos: conAnt ? [ant, act] : [act], motivo: conAnt ? (dia <= (+c.autoGracia || 0) ? 'mes anterior (hasta el día ' + c.autoGracia + ')' : 'repaso del mes anterior (día ' + dia + ')') : 'solo mes en curso' };
}

/** ['202601', … '202603'] entre dos AAAAMM (máximo 36). */
function CP_periodos_(desde, hasta) {
  desde = String(desde).replace(/\D/g, ''); hasta = String(hasta || desde).replace(/\D/g, '');
  if (!/^\d{6}$/.test(desde) || !/^\d{6}$/.test(hasta) || hasta < desde) throw new Error('Periodo inválido (AAAAMM).');
  var out = [], a = +desde.slice(0, 4), m = +desde.slice(4);
  while (true) {
    var p = a + ('0' + m).slice(-2);
    if (p > hasta || out.length >= 36) break;
    out.push(p); m++; if (m > 12) { m = 1; a++; }
  }
  return out;
}

/* ============================================================ registro (🩺) */

function CP_log_(que, empresa, detalle) {
  try {
    var h = CP_hojaReg_();
    h.insertRowAfter(1);
    h.getRange(2, 1, 1, 4).setValues([[CP_ahora_(), String(que).slice(0, 80), String(empresa || '').slice(0, 60), String(detalle || '').slice(0, 500)]]);
    if (h.getLastRow() > 1500) h.deleteRows(1201, h.getLastRow() - 1200);
  } catch (e) { console.warn('registro: ' + e.message); }
}

function CP_hojaReg_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_REG);
  if (h) return h;
  h = ss.insertSheet(CP_.H_REG);
  CP_encabezado_(h, ['Fecha', 'Qué', 'Empresa', 'Detalle'], [150, 200, 220, 620]);
  return h;
}

/* ============================================================ formato común */

/** Encabezado sobrio: fondo acento, letra blanca, fila fija, anchos dados. */
function CP_encabezado_(h, titulos, anchos) {
  h.getRange(1, 1, 1, titulos.length).setValues([titulos]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(CP_.ACENTO)
    .setVerticalAlignment('middle').setWrap(false);
  h.setFrozenRows(1);
  h.setRowHeight(1, 28);
  (anchos || []).forEach(function (w, i) { if (w) h.setColumnWidth(i + 1, w); });
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).setFontFamily('Arial').setFontSize(10);
  return h;
}

/** Filas parejas: misma altura, texto recortado (no se agranda la fila), alineado al medio. */
function CP_filasParejas_(h, desde, n, cols) {
  if (n <= 0) return;
  h.getRange(desde, 1, n, cols).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setVerticalAlignment('middle');
  try { h.setRowHeightsForced(desde, n, 21); } catch (e) { h.setRowHeights(desde, n, 21); }
}

/** Deja solo las filas y columnas necesarias (+ margen) para que la hoja pese poco. */
function CP_recortar_(h, filas, cols) {
  var mf = h.getMaxRows(), mc = h.getMaxColumns(), qf = Math.max(filas + 20, 30);
  if (mf > qf) h.deleteRows(qf + 1, mf - qf); else if (mf < qf) h.insertRowsAfter(mf, qf - mf);
  if (mc > cols) h.deleteColumns(cols + 1, mc - cols); else if (mc < cols) h.insertColumnsAfter(mc, cols - mc);
}

function CP_html_(html, titulo, ancho, alto) {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(ancho || 520).setHeight(alto || 420), titulo);
}

function CP_esc_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/* ============================================================ GitHub */

function CP_gh_(ruta, metodo, cuerpo) {
  var tk = CP_prop_('CP_GITHUB_TOKEN');
  if (!tk) throw new Error('Falta el token de GitHub (menú ⚡ Kontaflux → ⚙️ Configuración → 🔑 Guardar token de GitHub).');
  var op = { method: metodo || 'get', muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (cuerpo) op.payload = JSON.stringify(cuerpo);
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + CP_.OWNER + '/' + CP_.REPO + ruta, op), c = r.getResponseCode();
  if (c >= 300) throw new Error('GitHub respondió HTTP ' + c + (c === 401 || c === 403 ? ' (revise el token: necesita «Actions: Read and write» y «Contents: Read»)' : '') + '.');
  var t = r.getContentText();
  try { return t ? JSON.parse(t) : {}; } catch (e) { return t; }
}

function CP_menuToken() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('🔑 Token de GitHub', 'Pegue un token de GitHub con permiso «Actions: Read and write» y «Contents: Read» sobre el repositorio ' +
    CP_.OWNER + '/' + CP_.REPO + ' (puede usar el mismo de las otras hojas). Se guarda solo en este proyecto; no se ve en la hoja.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim();
  if (!/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}$/.test(t)) { ui.alert('Eso no parece un token de GitHub.'); return; }
  CP_props_().setProperty('CP_GITHUB_TOKEN', t);
  try { CP_gh_('/actions/workflows/' + CP_.WORKFLOW); ui.alert('✅ Token guardado y probado.'); }
  catch (e) { ui.alert('⚠️ Token guardado, pero la prueba falló: ' + e.message); }
}

function CP_menuProbar() {
  var ui = SpreadsheetApp.getUi(), L = [];
  try { var w = CP_gh_('/actions/workflows/' + CP_.WORKFLOW); L.push('✅ GitHub: robot «' + w.name + '» (' + w.state + ')'); } catch (e) { L.push('❌ GitHub: ' + e.message); }
  L.push(CP_DEPLOYMENT_ID_ ? '✅ Aplicación web publicada' : '❌ Falta publicar la aplicación web (workflow «Desplegar Kontaflux»)');
  var emp = CP_empresas_(true);
  L.push('🏢 Empresas activas: ' + emp.length + ' · con claves para el motor Apps Script: ' + emp.filter(function (e) { return CP_cred_(e.ruc); }).length);
  try { var c = CP_raiz_(); L.push('✅ Carpeta en Drive: ' + c.getName()); } catch (e) { L.push('❌ Drive: ' + e.message); }
  ui.alert('🧪 Prueba de conexión', L.join('\n'), ui.ButtonSet.OK);
}
