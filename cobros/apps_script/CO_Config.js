/**
 * 💰 Cobros · Grupo — CO_Config.js: constantes, menú, ⚙️ Config y registro.
 *
 * Quién nos debe, quién pagó y qué factura pagó. La lista nace del DINERO que entró al banco (hoja 🏦 Bancos · Grupo) y al
 * costado se pone la factura que paga; el voucher, el «ya deposité» y el efectivo son avisos que ayudan, no son obligatorios.
 * Las facturas salen de Cobranzas (📋 Documentos). Las dos hojas solo se LEEN. No se mezcla con los vouchers de pagos.
 */
var CO_ = {
  ZONA: 'America/Lima',
  H_LISTA: '💰 Lista de cobros', H_COBRAR: '📋 Por cobrar', H_AVISOS: '📝 Avisos y caja', H_PANEL: '🎯 Panel', H_CFG: '⚙️ Config', H_REG: '🩺 Registro', H_AYU: '📖 Ayuda',
  T_FAC: '_Fac', T_DEP: '_Dep', T_APL: '_Apl', T_AVI: '_Avi', T_RGL: '_Rgl', T_HIS: '_His',
  RAIZ: '💰 Cobros', TTL: 21600,
  C: { tinta: '#111111', gris: '#ececec', claro: '#f5f5f2', borde: '#cfcfca', amarillo: '#ffe600', suave: '#fffbe0', rojo: '#b3180c', texto: '#5a5a56' }
};

// ⚙️ Config: [clave, valor por defecto, qué es]
var CO_CFG_ = [
  ['empresas', '', 'Con qué empresas trabajar. Vacío = todas. Para probar con una: su nombre corto o su RUC (varias, separadas con coma).'],
  ['facturasDesde', '2026-01-01', 'Facturas emitidas desde esta fecha (aaaa-mm-dd).'],
  ['depositosDesde', '2026-01-01', 'Depósitos del banco desde esta fecha (aaaa-mm-dd).'],
  ['autoSeguras', 'NO', 'SI = al actualizar, aplica solo los depósitos seguros (se sabe el cliente y el monto calza con una única combinación de facturas). NO = quedan como sugerencia y usted los acepta. Siempre se puede deshacer.'],
  ['recordarPagador', 'SI', 'Recordar quién deposita por cada cliente (ej. el dueño paga desde su cuenta) para reconocer su próximo depósito.'],
  ['cadaHora', 'SI', 'Traer solo, cada hora, las facturas y los depósitos nuevos. NO = solo con el botón Actualizar.'],
  ['telegram', 'SI', 'Permitir ver y registrar cobros desde el bot de Telegram. NO = apagado.'],
  ['iaLeer', 'SI', 'Leer con IA (Gemini) la foto o el PDF del voucher al registrarlo. NO = se escribe a mano.'],
  ['iaModelo', 'gemini-3.5-flash-lite', 'Modelo de IA que lee los vouchers.'],
  ['hojaCobranzas', '', 'Hoja «Cuentas por Cobrar y Pagar · Grupo» (enlace o ID). Vacío = se busca sola en su Drive.'],
  ['hojaBancos', '', 'Hoja «Bancos · Grupo» (enlace o ID). Vacío = se busca sola en su Drive.'],
  ['carpeta', '', 'Carpeta de Drive donde se guardan los vouchers de clientes (Empresa / Año / Mes). Vacío = se crea sola «💰 Cobros».'],
  ['firma', 'Le agradeceremos revisar este estado de cuenta y avisarnos si encuentra alguna diferencia.', 'Texto al pie del PDF que se manda al cliente.']
];

function CO_ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function CO_props_() { return PropertiesService.getScriptProperties(); }
function CO_ahora_() { return Utilities.formatDate(new Date(), CO_.ZONA, 'yyyy-MM-dd HH:mm'); }
function CO_hoy_() { return Utilities.formatDate(new Date(), CO_.ZONA, 'yyyy-MM-dd'); }
function CO_si_(v) { return /^(SI|SÍ|S|1|TRUE|VERDADERO)$/i.test(String(v == null ? '' : v).trim()); }

/* ------------------------------------------------------------ menú */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('💰 Cobros')
    .addItem('Abrir la ventana de Cobros', 'CO_menuAbrir')
    .addItem('Enlace para abrirla en el celular u otra PC', 'CO_menuEnlace')
    .addSeparator()
    .addItem('Actualizar facturas y depósitos', 'CO_menuActualizar')
    .addItem('Aplicar los depósitos seguros', 'CO_menuSeguras')
    .addItem('Deshacer lo último', 'CO_menuDeshacer')
    .addSeparator()
    .addItem('Dar por cobradas las facturas anteriores a una fecha', 'CO_menuAntes')
    .addItem('Carpeta de vouchers de clientes', 'CO_menuCarpeta')
    .addItem('Ayuda', 'CO_menuAyuda')
    .addToUi();
  if (typeof EMP_menu_ === 'function') EMP_menu_();   // 🏢 Empresas y 🔑 Claves de IA (las mismas ventanitas en todas las hojas)
}

function CO_menuAbrir() {
  CO_preparar_();
  var tk = CO_llaveNueva_('En la hoja');
  SpreadsheetApp.getUi().showModelessDialog(CO_html_(tk, 'hoja').setWidth(1500).setHeight(900), 'Cobros · Grupo');
}

function CO_menuEnlace() {
  var u = CO_enlace_('Enlace'), ui = SpreadsheetApp.getUi();
  if (!u) { ui.alert('El enlace estará listo después del próximo despliegue de esta hoja.'); return; }
  ui.showModalDialog(HtmlService.createHtmlOutput('<p style="font:14px Arial">Ábralo en el celular o en otra PC. Vale 6 horas desde el último uso.</p><p style="font:14px Arial"><a target="_blank" href="' + u + '">Abrir Cobros</a></p>' +
    '<textarea readonly onclick="this.select()" style="width:100%;height:70px">' + u + '</textarea>').setWidth(460).setHeight(210), 'Enlace de Cobros');
}

function CO_menuActualizar() {
  CO_preparar_();
  var r = CO_actualizar_('En la hoja'), ui = SpreadsheetApp.getUi();
  ui.alert('Actualizado', r.facs + ' facturas y ' + r.deps + ' depósitos.\n' + (r.seguras ? r.seguras + ' depósitos seguros se aplicaron solos.\n' : '') + (r.avisos.length ? '\n' + r.avisos.join('\n') : ''), ui.ButtonSet.OK);
}

function CO_menuSeguras() {
  var ui = SpreadsheetApp.getUi(), E = CO_estado_(), l = CO_listaSeguras_(E, '');
  if (!l.length) { ui.alert('No hay depósitos seguros por aplicar.'); return; }
  var s = l.reduce(function (t, d) { return d.mo === 'PEN' ? t + d.m : t; }, 0);
  if (ui.alert('Aplicar los depósitos seguros', 'Son ' + l.length + ' depósitos (S/ ' + CO_fm_(s) + ' en soles). Se sabe el cliente y el monto calza con una sola combinación de facturas.\nSe puede deshacer. ¿Aplicar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = CO_aplicarSeguras_('', 'En la hoja'); CO_pintar_(); ui.alert(r.msg);
}

function CO_menuDeshacer() {
  var ui = SpreadsheetApp.getUi(), u = CO_ultimoLote_();
  if (!u) { ui.alert('No hay nada que deshacer.'); return; }
  if (ui.alert('Deshacer lo último', u.que + '\n' + u.cuando + ' · ' + u.quien + '\n\n¿Deshacer?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = CO_deshacer_('En la hoja'); CO_pintar_(); ui.alert(r.msg);
}

function CO_menuAntes() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Dar por cobradas las facturas anteriores', 'Sirve para empezar con los saldos correctos. Las facturas con saldo emitidas ANTES de la fecha que escriba quedan como «Cobrada antes» (se puede deshacer).\n\nFecha (dd/mm/aaaa). Para una sola empresa agregue su nombre, ej.: 01/10/2026 EMPRESA A', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(.*)$/);
  if (!m) { ui.alert('No entendí la fecha. Escriba, por ejemplo, 01/10/2026'); return; }
  var iso = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2), e = '';
  if (m[4]) { var x = CO_buscarEmpresa_(m[4]); if (!x) { ui.alert('No encuentro la empresa «' + m[4] + '».'); return; } e = x.ruc; }
  var l = CO_facturasAntes_(CO_estado_(), iso, e);
  if (!l.length) { ui.alert('No hay facturas con saldo antes de esa fecha.'); return; }
  if (ui.alert('Confirmar', l.length + ' facturas' + (e ? ' de ' + x.nombre : ' de todas las empresas') + ' quedarán como cobradas antes. ¿Seguir?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var o = CO_darPorCobradas_(l.map(function (f) { return f.k; }), iso, 'En la hoja'); CO_pintar_(); ui.alert(o.msg);
}

function CO_menuCarpeta() {
  var u = CO_raiz_().getUrl();
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput('<p style="font:14px Arial"><a target="_blank" href="' + u + '">Abrir la carpeta de vouchers de clientes</a></p>').setWidth(360).setHeight(90), 'Carpeta');
}

function CO_menuAyuda() { var h = CO_ayuda_(); CO_ss_().setActiveSheet(h); }

/* ------------------------------------------------------------ ⚙️ Config */

function CO_hojaCfg_() {
  var ss = CO_ss_(), h = ss.getSheetByName(CO_.H_CFG);
  if (!h) {
    h = ss.insertSheet(CO_.H_CFG);
    h.getRange(1, 1, 1, 3).setValues([['Opción', 'Valor', 'Qué hace']]).setFontWeight('bold').setBackground(CO_.C.tinta).setFontColor('#ffffff');
    h.getRange(2, 2, 60, 1).setNumberFormat('@');
    h.setColumnWidth(1, 150); h.setColumnWidth(2, 280); h.setColumnWidth(3, 700); h.setFrozenRows(1);
  }
  var n = h.getLastRow() - 1, hay = {};
  if (n > 0) h.getRange(2, 1, n, 1).getValues().forEach(function (f) { hay[String(f[0])] = 1; });
  var faltan = CO_CFG_.filter(function (o) { return !hay[o[0]]; });
  if (faltan.length) {
    h.getRange(2 + Math.max(0, n), 2, faltan.length, 1).setNumberFormat('@').setBackground(CO_.C.suave);
    h.getRange(2 + Math.max(0, n), 1, faltan.length, 3).setValues(faltan).setVerticalAlignment('top').setWrap(true);
  }
  return h;
}

function CO_ponerCfg_(k, v) {
  var h = CO_hojaCfg_(), l = h.getRange(2, 1, h.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < l.length; i++) if (l[i][0] === k) { if (String(l[i][1]) !== v) { h.getRange(i + 2, 2).setNumberFormat('@').setValue(v); CO_log_('Config', k + ': ' + l[i][1] + ' → ' + v, 'Mantenimiento'); } return; }
}

function CO_cfg_() {
  var o = {}, h = CO_ss_().getSheetByName(CO_.H_CFG);
  CO_CFG_.forEach(function (c) { o[c[0]] = c[1]; });
  if (h && h.getLastRow() > 1) h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(function (f) {
    if (!(f[0] in o)) return;
    o[f[0]] = f[1] instanceof Date ? Utilities.formatDate(f[1], CO_.ZONA, 'yyyy-MM-dd') : String(f[1]).trim();
  });
  ['facturasDesde', 'depositosDesde'].forEach(function (k) { var m = o[k].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) o[k] = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); if (!/^\d{4}-\d{2}-\d{2}$/.test(o[k])) o[k] = '2026-01-01'; });
  return o;
}

/** Empresas del grupo (de la lista privada que pone el despliegue): {ruc, nombre}. */
function CO_empresas_() {
  return (typeof EMPRESAS_PRIVADAS_ === 'undefined' ? [] : (EMPRESAS_PRIVADAS_.empresas || [])).filter(function (e) { return /^\d{11}$/.test(String(e.ruc)) && e.activo !== false; })
    .map(function (e) { return { ruc: String(e.ruc), nombre: String(e.corto || e.nombre || e.ruc).trim(), largo: String(e.nombre || '').trim() }; });
}
function CO_buscarEmpresa_(t) {
  var p = CO_plano_(t), l = CO_empresas_();
  return l.filter(function (e) { return e.ruc === p || CO_plano_(e.nombre) === p; })[0] || (p.length > 2 && l.filter(function (e) { return CO_plano_(e.nombre + ' ' + e.largo).indexOf(p) >= 0; })[0]) || null;
}
/** Filtro de empresas de ⚙️ Config (para el piloto): null = todas; si no, {ruc:1}. */
function CO_filtroEmp_(cfg) {
  var t = String(cfg.empresas || '').trim(); if (!t || /^todas$/i.test(t)) return null;
  var o = {}; t.split(/[,;]/).forEach(function (x) { var e = x.trim() && CO_buscarEmpresa_(x); if (e) o[e.ruc] = 1; else if (/^\d{11}$/.test(x.trim())) o[x.trim()] = 1; });
  return o;
}

/** Pestañas y el trabajo de cada hora (la primera vez que se usa). */
function CO_preparar_() {
  CO_hojaCfg_();
  if (!CO_ss_().getSheetByName(CO_.H_AYU)) CO_ayuda_();
  try { CO_dejarUrl_(); } catch (e) { console.warn('dirección: ' + e.message); }   // así la encuentra el bot de Telegram
  try {
    var quiere = CO_si_(CO_cfg_().cadaHora), hay = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'CO_cadaHora'; });
    if (quiere && !hay.length) ScriptApp.newTrigger('CO_cadaHora').timeBased().everyHours(1).create();
    if (!quiere) hay.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  } catch (e) { console.warn('activador: ' + e.message); }
}
function CO_cadaHora() {
  if (!CO_si_(CO_cfg_().cadaHora)) return;
  try { CO_actualizar_('Automático'); } catch (e) { CO_log_('Actualizar', 'No se pudo: ' + e.message); }
}

function CO_log_(que, detalle, quien) {
  try {
    var ss = CO_ss_(), h = ss.getSheetByName(CO_.H_REG);
    if (!h) {
      h = ss.insertSheet(CO_.H_REG);
      h.getRange(1, 1, 1, 4).setValues([['Cuándo', 'Qué', 'Detalle', 'Quién']]).setFontWeight('bold').setBackground(CO_.C.tinta).setFontColor('#ffffff');
      h.setColumnWidth(1, 130); h.setColumnWidth(2, 200); h.setColumnWidth(3, 640); h.setColumnWidth(4, 160); h.setFrozenRows(1);
    }
    h.insertRowAfter(1);
    h.getRange(2, 1, 1, 4).setNumberFormat('@').setFontWeight('normal').setFontColor('#111111').setBackground(null).setValues([[CO_ahora_(), String(que).slice(0, 80), String(detalle || '').slice(0, 800), String(quien || '').slice(0, 60)]]);
    if (h.getLastRow() > 2500) h.deleteRows(2001, h.getLastRow() - 2000);
  } catch (e) { console.warn('registro: ' + e.message); }
}
