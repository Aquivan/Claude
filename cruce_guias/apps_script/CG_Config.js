/**
 * 🔗 Cruce Facturas y Guías · Grupo — CG_Config.js: la hoja de control.
 *
 *   📊 Panel          una fila por empresa y año: cuántas facturas, ✅ / 🔎 / ⚠️ / ❌, guías sin factura y el enlace a su libro.
 *   🏢 Empresas       RUC, nombre, activa y los libros que usa (se encuentran solos; un enlace pegado manda).
 *   ⚙️ Configuración  días de tolerancia, % de cantidades, palabras que deciden si es servicio, flete, etc. (SÍ/NO para encender).
 *   📌 Reglas         por proveedor o cliente: «Servicio», «Flete», «Requiere guía» o «No requiere» (gana a lo automático).
 *   🧾 Registro       qué se hizo y cuándo.  ·  📖 Ayuda.
 *
 * El reporte de cada empresa y año es un libro aparte en Drive: «🔗 Cruce Facturas-Guías AAAA · Empresa», dentro de la
 * carpeta «🔗 Cruce Facturas y Guías». Este proyecto SOLO LEE los libros de Kontaflux y de Guías: no cambia nada.
 */

var CG_ = {
  TITULO: '🔗 Cruce Facturas y Guías', RAIZ: '🔗 Cruce Facturas y Guías', ZONA: 'America/Lima',
  H_PANEL: '📊 Panel', H_EMP: '🏢 Empresas', H_CFG: '⚙️ Configuración', H_REG: '🧾 Registro', H_REGLAS: '📌 Reglas', H_AYUDA: '📖 Ayuda',
  ACENTO: '#0F4C5C', SUAVE: '#EEF6F7', TOPE_MS: 270000
};

/* ================================================================ menú */

function onOpen() {
  try { CG_preparar_(); } catch (e) {}
  SpreadsheetApp.getUi().createMenu('🔗 Cruce')
    .addItem('▶️ Cruzar todas las empresas (año actual)', 'CG_menuCruzarTodo')
    .addItem('🐙 Cruzar todas · leer XML en GitHub', 'CG_menuCruzarTodoGh')
    .addItem('📄 Cruzar todas · leer XML en la hoja (.gs)', 'CG_menuCruzarTodoHoja')
    .addItem('🏢 Cruzar una empresa y año…', 'CG_menuCruzarUna')
    .addItem('⚡ Solo rehacer los reportes (sin leer XML nuevos)', 'CG_menuSoloReporte')
    .addSeparator()
    .addItem('🔍 Buscar empresas y libros', 'CG_menuBuscar')
    .addItem('📂 Abrir la carpeta de reportes', 'CG_menuCarpeta')
    .addItem('⏳ ¿Cómo va?', 'CG_menuEstado')
    .addItem('⏹ Detener lo que está en cola', 'CG_menuDetener')
    .addSeparator()
    .addSubMenu(SpreadsheetApp.getUi().createMenu('⚙️ Automático')
      .addItem('⏰ Encender: cruzar todo cada noche', 'CG_menuAutoSi')
      .addItem('⏸ Apagar el cruce automático', 'CG_menuAutoNo')
      .addItem('🧹 Borrar lo leído de los XML (se vuelve a leer)', 'CG_menuBorrarIndice')
      .addItem('🔑 Guardar token de GitHub (leer XML en GitHub)', 'CG_menuTokenGh'))
    .addItem('🔧 Tareas de mantenimiento…', 'CG_menuTareas')
    .addItem('📖 Ayuda', 'CG_menuAyuda')
    .addSeparator()
    .addItem('📸 Copiar selección como imagen', 'CPI_abrir')
    .addToUi();
}

function CG_ss_() { return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('CG_HOJA')); }
function CG_ui_() { return SpreadsheetApp.getUi(); }
function CG_ahora_() { return Utilities.formatDate(new Date(), CG_.ZONA, 'dd/MM/yyyy HH:mm'); }

/* ================================================================ pestañas */

function CG_encabezado_(h, titulos, anchos, color) {
  h.getRange(1, 1, 1, titulos.length).setValues([titulos]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(color || CG_.ACENTO)
    .setVerticalAlignment('middle').setWrap(true);
  h.setFrozenRows(1);
  h.setRowHeight(1, 34);
  (anchos || []).forEach(function (w, i) { if (w) h.setColumnWidth(i + 1, w); });
  return h;
}

/** Filas de ⚙️ Configuración (función: CG_DEF_ está en otro archivo que se carga después). */
function CG_cfgFilas_() { return [
  ['diasGuia', 'Días para unir factura y guía por cercanía de fecha (cuando ninguna cita a la otra)', 15],
  ['aproximar', 'Unir por cercanía de fecha y productos cuando no hay referencia exacta (SÍ / NO)', 'SÍ'],
  ['diasFlete', 'Días hacia atrás para unir una factura de flete con las guías del transportista', 45],
  ['tolCant', '% de diferencia aceptada entre cantidades de la factura y de la guía', 3],
  ['minDesc', '% mínimo de palabras en común entre productos de la factura y de la guía', 34],
  ['diasEmision', 'Ventas: días que puede pasar entre el inicio del traslado y la factura sin observarlo', 3],
  ['topeDetFlete', 'Flete mayor a este monto (S/) debería tener detracción', 400],
  ['topeXml', 'Máximo de XML que se leen por día. Google da unas 20 000 conexiones diarias a TODAS las hojas juntas: el resto queda libre para Notificaciones, Detracciones, Kontaflux… Al llegar al tope, el cruce sigue solo al día siguiente', 8000],
  ['leerXml', 'Leer los XML con: GITHUB (siempre en GitHub, muchos a la vez; necesita el token en ⚙️ Automático → 🔑 Guardar token de GitHub), AUTO (GitHub solo si faltan 300 o más; si son pocos, la hoja) u HOJA (la hoja .gs, por turnos y con tope diario). Si GitHub falla, sigue solo con la hoja. En el menú también se puede elegir para una corrida', 'GITHUB'],
  ['palServicio', 'Palabras que indican SERVICIO (no pide guía)', CG_DEF_.palServicio],
  ['palFlete', 'Palabras que indican FLETE / transporte', CG_DEF_.palFlete],
  ['palAnticipo', 'Palabras que indican ANTICIPO', CG_DEF_.palAnticipo],
  ['palSinGuia', 'Palabras de consumo al paso (combustible, comida…): normalmente sin guía', CG_DEF_.palSinGuia],
  ['auto', 'Cruce automático cada noche (SÍ / NO) — se enciende con el menú', 'NO']
]; }

function CG_preparar_() {
  var ss = CG_ss_();
  PropertiesService.getScriptProperties().setProperty('CG_HOJA', ss.getId());
  ss.setSpreadsheetTimeZone(CG_.ZONA);
  var crear = function (n) { return ss.getSheetByName(n) || ss.insertSheet(n); };
  var p = crear(CG_.H_PANEL);
  if (p.getLastRow() < 1) CG_encabezado_(p, ['Empresa', 'RUC', 'Año', 'Compras', 'Ventas', '✅ Conforme', '🔎 Aproximada', '⚠️ Revisar', '❌ Falta / problema',
    '➖ No requiere', '🚚 Guías sin factura', '📊 Reporte', 'Actualizado', 'Notas'], [200, 96, 50, 70, 70, 80, 86, 76, 90, 80, 96, 110, 120, 320]);
  var e = crear(CG_.H_EMP);
  if (e.getLastRow() < 1) {
    CG_encabezado_(e, ['RUC', 'Empresa', 'Activa', '📊 Compras (libro)', '📊 Ventas (libro)', '🚚 Guías (libro)', 'Última revisión', 'Resultado'],
      [100, 200, 60, 150, 150, 150, 120, 380]);
    e.getRange('D1').setNote('Se encuentra solo (🔍 Buscar empresas y libros). Si quiere otro libro, pegue aquí su enlace.');
  }
  var c = crear(CG_.H_CFG);
  if (c.getLastRow() < 1) {
    CG_encabezado_(c, ['Clave', 'Qué es', 'Valor'], [100, 520, 420]);
    c.getRange(2, 1, CG_cfgFilas_().length, 3).setValues(CG_cfgFilas_());
    c.hideColumns(1);
    c.getRange(2, 3, CG_cfgFilas_().length, 1).setBackground('#FFF8E1').setWrap(true);
  } else {   // filas nuevas que aún no estén
    var ya = c.getRange(2, 1, Math.max(1, c.getLastRow() - 1), 1).getValues().map(function (r) { return r[0]; });
    CG_cfgFilas_().forEach(function (f) { if (ya.indexOf(f[0]) < 0) c.appendRow(f); });
  }
  var r = crear(CG_.H_REGLAS);
  if (r.getLastRow() < 1) {
    CG_encabezado_(r, ['RUC proveedor / cliente', 'Nombre (referencia)', 'Regla', 'Por qué'], [150, 260, 140, 380]);
    r.getRange(2, 3, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Requiere guía', 'Servicio', 'Flete', 'No requiere'], true).setAllowInvalid(false).build());
    r.getRange(2, 1, 300, 1).setNumberFormat('@');
  }
  var g = crear(CG_.H_REG);
  if (g.getLastRow() < 1) CG_encabezado_(g, ['Cuándo', 'Qué', 'Empresa', 'Detalle'], [120, 220, 180, 600]);
  if (!ss.getSheetByName(CG_.H_AYUDA)) CG_hojaAyuda_();
  ['Hoja 1', 'Sheet1'].forEach(function (n) { var s = ss.getSheetByName(n); if (s && ss.getSheets().length > 1) ss.deleteSheet(s); });
}

function CG_log_(que, empresa, detalle) {
  try {
    var h = CG_ss_().getSheetByName(CG_.H_REG);
    h.insertRowAfter(1);
    h.getRange(2, 1, 1, 4).setValues([[CG_ahora_(), String(que).slice(0, 80), String(empresa || '').slice(0, 60), String(detalle || '').slice(0, 500)]]);
    if (h.getLastRow() > 1500) h.deleteRows(1201, h.getLastRow() - 1200);
  } catch (e) { console.warn('registro: ' + e.message); }
}

/** Parámetros de ⚙️ Configuración (los que falten o estén mal, por defecto). */
function CG_cfg_() {
  var cfg = JSON.parse(JSON.stringify(CG_DEF_));
  try {
    var h = CG_ss_().getSheetByName(CG_.H_CFG), n = h.getLastRow() - 1;
    if (n > 0) h.getRange(2, 1, n, 3).getValues().forEach(function (f) {
      var k = f[0], v = f[2];
      if (!(k in CG_DEF_) && k !== 'auto') return;
      if (typeof CG_DEF_[k] === 'number') { if (v !== '' && isFinite(Number(v))) cfg[k] = Number(v); }
      else if (typeof CG_DEF_[k] === 'boolean') cfg[k] = !/^NO/i.test(String(v));
      else if (String(v).trim()) cfg[k] = String(v);
    });
  } catch (e) {}
  return cfg;
}

/** Reglas por RUC de 📌 Reglas → {ruc: regla}. */
function CG_reglas_() {
  var out = {};
  try {
    var h = CG_ss_().getSheetByName(CG_.H_REGLAS), n = h.getLastRow() - 1;
    if (n > 0) h.getRange(2, 1, n, 3).getValues().forEach(function (f) { var r = String(f[0]).replace(/\D/g, ''); if (r && f[2]) out[r] = String(f[2]); });
  } catch (e) {}
  return out;
}

/* ================================================================ empresas */

function CG_empresas_(soloActivas) {
  var h = CG_ss_().getSheetByName(CG_.H_EMP), n = h.getLastRow() - 1;
  if (n < 1) return [];
  var v = h.getRange(2, 1, n, 6).getValues(), rt = h.getRange(2, 4, n, 3).getRichTextValues();
  var id = function (val, rich) {
    if (!/^https?:/.test(String(val || '').trim())) return '';   // lo que pone 🔍 Buscar («📊 Compras AAAA») no se toma como fijo
    var u = String(val).trim(), m = u.match(/\/d\/([-\w]{20,})/);
    return m ? m[1] : '';
  };
  return v.map(function (f, i) {
    return { ruc: String(f[0]).replace(/\D/g, ''), nombre: String(f[1] || '').trim(), activa: f[2] === true, fila: i + 2,
      fijo: { compra: id(f[3], rt[i][0]), venta: id(f[4], rt[i][1]), guias: id(f[5], rt[i][2]) } };
  }).filter(function (e) { return e.ruc.length === 11 && (!soloActivas || e.activa); });
}

function CG_menuBuscar() {
  var nuevas = CG_buscar_(), anio = new Date().getFullYear();
  CG_ui_().alert('🔍 Empresas y libros', (nuevas ? '➕ ' + nuevas + ' empresa(s) agregada(s).\n\n' : '') +
    'En 🏢 Empresas se ve qué libros encontró de ' + anio + ' para cada empresa. Desmarque «Activa» en las que no quiera cruzar.', CG_ui_().ButtonSet.OK);
}

/** Busca empresas y sus libros del año (sin ventanas: lo usan el menú y la puerta de tareas). Devuelve cuántas agregó. */
function CG_buscar_() {
  CG_preparar_();
  var h = CG_ss_().getSheetByName(CG_.H_EMP), hay = {}, anio = new Date().getFullYear();
  CG_empresas_(false).forEach(function (e) { hay[e.ruc] = e; });
  var drive = CG_empresasEnDrive_(), nuevas = 0;
  Object.keys(drive).forEach(function (ruc) {
    if (hay[ruc]) return;
    h.appendRow([ruc, drive[ruc] || ruc, true, '', '', '', '', '']);
    nuevas++;
  });
  h.getRange(2, 1, Math.max(1, h.getLastRow() - 1), 1).setNumberFormat('@');
  h.getRange(2, 3, Math.max(1, h.getLastRow() - 1), 1).insertCheckboxes();
  CG_empresas_(false).forEach(function (e) {
    var L = CG_buscarLibros_(e.ruc, anio), cel = function (id, txt) {
      return id ? SpreadsheetApp.newRichTextValue().setText(txt).setLinkUrl('https://docs.google.com/spreadsheets/d/' + id + '/edit').build()
        : SpreadsheetApp.newRichTextValue().setText('— no encontrado').build();
    };
    var g = (L.guias.filter(function (x) { return x.anio === anio; })[0] || {}).id;
    h.getRange(e.fila, 4, 1, 3).setRichTextValues([[
      e.fijo.compra ? h.getRange(e.fila, 4).getRichTextValue() : cel(L.compra, '📊 Compras ' + anio),
      e.fijo.venta ? h.getRange(e.fila, 5).getRichTextValue() : cel(L.venta, '📊 Ventas ' + anio),
      e.fijo.guias ? h.getRange(e.fila, 6).getRichTextValue() : cel(g, '🚚 Guías ' + anio)]]);
  });
  CG_log_('🔍 Buscar empresas y libros', '', nuevas + ' empresa(s) nueva(s)');
  return nuevas;
}

/* ================================================================ carpetas del reporte */

function CG_raiz_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('CG_RAIZ');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(CG_.RAIZ), r = it.hasNext() ? it.next() : DriveApp.createFolder(CG_.RAIZ);
  p.setProperty('CG_RAIZ', r.getId());
  return r;
}
function CG_carpetaEmpresa_(e) {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('CG_CARP_' + e.ruc);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (x) {} }
  var raiz = CG_raiz_(), c = CG_subCarpeta_(raiz, function (n) { return n.indexOf('(' + e.ruc + ')') >= 0; });
  if (!c) c = raiz.createFolder(String(e.nombre || e.ruc).replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80) + ' (' + e.ruc + ')');
  p.setProperty('CG_CARP_' + e.ruc, c.getId());
  return c;
}
function CG_menuCarpeta() { CG_ui_().alert('📂 Reportes del cruce', CG_raiz_().getUrl(), CG_ui_().ButtonSet.OK); }

/* ================================================================ automático */

function CG_quitar_(fn) { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t); }); }
function CG_ponerCfg_(k, v) {
  var h = CG_ss_().getSheetByName(CG_.H_CFG), n = h.getLastRow() - 1, f = h.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < n; i++) if (f[i][0] === k) { h.getRange(i + 2, 3).setValue(v); return; }
}
function CG_menuAutoSi() {
  CG_quitar_('CG_nocturno');
  ScriptApp.newTrigger('CG_nocturno').timeBased().everyDays(1).atHour(2).nearMinute(17).inTimezone(CG_.ZONA).create();
  CG_ponerCfg_('auto', 'SÍ');
  CG_log_('⏰ Automático', '', 'encendido (cada noche, ~2 a. m.)');
  CG_ui_().alert('⏰ Encendido: cada noche (cerca de las 2 a. m.) se cruzan todas las empresas activas del año. Se apaga con ⏸.');
}
function CG_menuAutoNo() {
  CG_quitar_('CG_nocturno'); CG_ponerCfg_('auto', 'NO'); CG_log_('⏸ Automático', '', 'apagado');
  CG_ui_().alert('⏸ Apagado. Los reportes que ya existen quedan como están.');
}
function CG_nocturno() {
  if (/^NO/i.test(String(CG_cfg_().auto))) return;
  var anio = Number(Utilities.formatDate(new Date(), CG_.ZONA, 'yyyy')), mes = Number(Utilities.formatDate(new Date(), CG_.ZONA, 'MM'));
  var trab = [];
  CG_empresas_(true).forEach(function (e) {
    trab.push({ ruc: e.ruc, anio: anio });
    if (mes === 1) trab.push({ ruc: e.ruc, anio: anio - 1 });   // en enero se cierra también el año anterior
  });
  CG_encolar_(trab);
  CG_trabajar();
}
