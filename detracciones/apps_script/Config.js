/**
 * Detracciones · Grupo — Config.js
 * Menú, parámetros (pestaña "Config") y el token de GitHub.
 *
 * Cómo funciona (igual que Declaraciones):
 *   1. GitHub Actions entra a SUNAT SOL de cada empresa (Mis declaraciones y pagos →
 *      Consulta de Pago de Detracciones) y manda los depósitos de cada mes y sus constancias
 *      DIRECTO a esta hoja (aplicación web, Web.js) con una llave de un solo uso. En el
 *      repositorio (público) no queda nada.
 *   2. Esta hoja los guarda en «_Datos» (oculta) y arma Panel, Detracciones, Por proveedor y Por mes.
 */

var DET_HOJA = {
  PANEL: 'Panel',
  DETALLE: 'Detracciones',
  PROVEEDOR: 'Por proveedor',
  MES: 'Por mes',
  CONFIG: 'Config',
  ARCHIVOS: '_Archivos',
};

var DET_MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

var DET_PARAMETROS = [
  ['Repositorio', 'Aquivan/Claude', 'Dueño/nombre del repositorio de GitHub donde corre el robot (los datos ya no se guardan ahí: llegan directo a esta hoja).'],
  ['Rama', 'claude/python-codes-izve18', 'Rama del repositorio que se lee.'],
  ['Desde (AAAAMM)', '202601', 'Se muestran en la hoja los depósitos pagados desde este mes (fecha de pago).'],
  ['Días para "nuevo"', '7', 'Los depósitos pagados en los últimos N días se resaltan en amarillo.'],
  ['Descargar constancias de SUNAT', 'SI', 'SI = al pedir a SUNAT (a mano o la descarga diaria) también baja la Constancia de Depósito de cada detracción nueva (~5 KB c/u; las ya bajadas no se repiten). NO = solo la lista.'],
  ['Copiar constancias a Drive', 'SI', 'SI = convierte a PDF las constancias descargadas y las ordena en Drive por empresa / año / mes, con enlace en la pestaña Detracciones. NO = no copia.'],
  ['Carpeta de constancias', 'PDF Detracciones', 'Nombre de la carpeta (junto a esta hoja) donde se ordenan los PDF de las constancias.'],
  ['Motor de descarga', 'GitHub', 'GitHub = el robot de GitHub entra a SUNAT (como siempre). Apps Script = lo hace esta misma hoja, sin GitHub (más lento: por tramos de 4,5 min). Para Apps Script primero use 🔑 Traer claves SOL desde GitHub. Si la hoja no logra entrar a SUNAT, esa empresa se pide sola a GitHub (respaldo). Hoy SUNAT exige para la Plataforma Única una dirección más larga de lo que Google permite a Apps Script, así que por ahora siempre termina en el respaldo. Para volver atrás, ponga GitHub.'],
  ['Última actualización', '', 'Se llena sola.'],
];

function onOpen() {
  try { if (typeof EMP_menu_ === 'function') EMP_menu_(); } catch (e) { /* 🏢 Empresas: la misma ventanita en todas las hojas */ }
  SpreadsheetApp.getUi().createMenu('🏦 Detracciones')
    .addItem('🔄 Actualizar todo (datos + constancias en Drive)', 'DET_menuActualizar')
    .addItem('📄 Solo ordenar constancias en Drive', 'DET_menuConstancias')
    .addSeparator()
    .addItem('⬇ Pedir a SUNAT lo nuevo (últimos 30 días)', 'DET_menuPedirDescarga')
    .addItem('⬇ Pedir a SUNAT: elegir meses y empresa…', 'DET_menuPedirRango')
    .addSeparator()
    .addItem('⏰ Activar actualización diaria', 'DET_activarDiario')
    .addItem('⏸ Desactivar actualización diaria', 'DET_desactivarDiario')
    .addSeparator()
    .addItem('🔑 Guardar token de GitHub', 'DET_guardarToken')
    .addItem('🔌 Probar conexión', 'DET_probarConexion')
    .addItem('🔑 Traer claves SOL desde GitHub (motor Apps Script)', 'DET_menuTraerClaves')
    .addItem('🗝️ Borrar claves SOL guardadas', 'DET_menuBorrarClaves')
    .addItem('🔧 Tareas de mantenimiento…', 'DET_menuTareas')
    .addSeparator()
    .addItem('📸 Copiar selección como imagen', 'CPI_abrir')
    .addToUi();
}

/** Lee la pestaña Config (la crea con valores por defecto si no existe). */
function DET_leerConfig_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hoja = ss.getSheetByName(DET_HOJA.CONFIG);
  if (!hoja) hoja = DET_crearConfig_(ss);
  else DET_completarConfig_(hoja);
  var valores = hoja.getRange(4, 1, DET_PARAMETROS.length, 2).getDisplayValues();
  var mapa = {};
  valores.forEach(function (f) { mapa[f[0]] = String(f[1] || '').trim(); });
  var repo = (mapa['Repositorio'] || DET_PARAMETROS[0][1]).split('/');
  return {
    owner: repo[0],
    repo: repo[1],
    rama: mapa['Rama'] || DET_PARAMETROS[1][1],
    desde: (mapa['Desde (AAAAMM)'] || DET_PARAMETROS[2][1]).replace(/\D/g, ''),
    diasNuevo: parseInt(mapa['Días para "nuevo"'], 10) || 7,
    bajarConstancias: !/^NO/i.test(mapa['Descargar constancias de SUNAT'] || 'SI'),
    copiarConstancias: !/^NO/i.test(mapa['Copiar constancias a Drive'] || 'SI'),
    carpetaPdf: mapa['Carpeta de constancias'] || 'PDF Detracciones',
    motor: mapa['Motor de descarga'] || 'GitHub',
    token: PropertiesService.getScriptProperties().getProperty('DET_GITHUB_TOKEN') || '',
  };
}

function DET_crearConfig_(ss) {
  var hoja = ss.insertSheet(DET_HOJA.CONFIG);
  hoja.getRange('A1').setValue('⚙️ Configuración').setFontSize(14).setFontWeight('bold');
  hoja.getRange('A2').setValue('El token de GitHub NO va aquí: use el menú 🏦 Detracciones → 🔑 Guardar token de GitHub.')
    .setFontColor('#666666');
  hoja.getRange(3, 1, 1, 3).setValues([['Parámetro', 'Valor', 'Ayuda']])
    .setFontWeight('bold').setBackground('#1f3b5c').setFontColor('#ffffff');
  hoja.getRange(4, 1, DET_PARAMETROS.length, 3).setValues(DET_PARAMETROS);
  hoja.getRange(4, 1, DET_PARAMETROS.length, 1).setFontWeight('bold');
  hoja.getRange(4, 2, DET_PARAMETROS.length, 1).setBackground('#fff8e1').setNumberFormat('@');
  hoja.getRange(8, 2, 2, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SI', 'NO']).build());
  hoja.getRange(4 + n - 2, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['GitHub', 'Apps Script']).build());
  hoja.getRange(4 + DET_PARAMETROS.length - 1, 2).setBackground('#f3f3f3');
  hoja.setColumnWidth(1, 170); hoja.setColumnWidth(2, 260); hoja.setColumnWidth(3, 460);
  hoja.setFrozenRows(3);
  return hoja;
}

/** Si la pestaña Config es de una versión anterior, le agrega los parámetros nuevos (conserva lo escrito). */
function DET_completarConfig_(hoja) {
  var n = DET_PARAMETROS.length;
  var actuales = hoja.getRange(4, 1, n, 2).getDisplayValues();
  if (actuales.every(function (f, i) { return f[0] === DET_PARAMETROS[i][0]; })) return;
  var valores = {};
  hoja.getRange(4, 1, Math.max(hoja.getLastRow() - 3, 1), 2).getDisplayValues().forEach(function (f) { if (f[0]) valores[f[0]] = f[1]; });
  hoja.getRange(4, 1, n, 3).setValues(DET_PARAMETROS.map(function (p) { return [p[0], valores[p[0]] !== undefined ? valores[p[0]] : p[1], p[2]]; }));
  hoja.getRange(4, 1, n, 1).setFontWeight('bold');
  hoja.getRange(4, 2, n, 1).setBackground('#fff8e1').setNumberFormat('@');
  hoja.getRange(8, 2, 2, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SI', 'NO']).build());
  hoja.getRange(4 + n - 1, 2).setBackground('#f3f3f3');
}

function DET_marcarActualizacion_(texto) {
  var hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DET_HOJA.CONFIG);
  if (!hoja) return;
  hoja.getRange(4 + DET_PARAMETROS.length - 1, 2).setValue(texto);
}

function DET_guardarToken() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('🔑 Token de GitHub',
    'Pegue un token de GitHub con permiso de lectura (Contents) sobre el repositorio ' +
    '(y Actions si quiere usar "Pedir a SUNAT lo nuevo"). Puede usar el mismo token de las hojas SIRE, Retenciones, Honorarios o Notificaciones.\n' +
    'Se guarda oculto en las Propiedades del script, no en la hoja.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim();
  if (!t) return;
  PropertiesService.getScriptProperties().setProperty('DET_GITHUB_TOKEN', t);
  ui.alert('Token guardado. Ahora use 🔌 Probar conexión.');
}

function DET_probarConexion() {
  var ui = SpreadsheetApp.getUi();
  try {
    var cfg = DET_leerConfig_();
    var empresas = DET_listarEmpresas_(cfg);
    var claves = {}; DET_datosLeer_().forEach(function (o) { claves[o.clave] = 1; });
    var meses = Object.keys(claves).length;
    var cons = Object.keys(DET_rutasConstancias_()).length;
    var res = DET_resultados_(), errores = Object.keys(res).filter(function (r) { return !res[r].ok; });
    ui.alert('✅ Conexión correcta con ' + cfg.owner + '/' + cfg.repo + ' (' + cfg.rama + ').\n\n' +
      'Empresas: ' + empresas.length + '\nMeses con datos (todas las empresas): ' + meses + '\nConstancias descargadas: ' + cons +
      '\nAplicación web de la hoja: ' + (DET_DEPLOYMENT_ID_ ? 'publicada' : '⚠️ aún no publicada') +
      (errores.length ? '\n\n⚠️ Con error en la última descarga: ' + errores.map(function (r) { return r + ' (' + (res[r].error || 'sin respuesta') + ')'; }).join('; ') : ''));
  } catch (e) {
    ui.alert('❌ ' + e.message);
  }
}

/* ------------------------------------------------------------ disparadores */

function DET_activarDiario() {
  DET_desactivarDiario(true);
  ScriptApp.newTrigger('DET_actualizacionAutomatica').timeBased().everyDays(1).atHour(8).create();
  SpreadsheetApp.getUi().alert('⏰ Listo: todos los días cerca de las 8 a. m. se piden a SUNAT los depósitos de los últimos 30 días (con constancias si Config lo dice) y la hoja se actualiza sola.');
}

function DET_desactivarDiario(silencioso) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['DET_actualizacionAutomatica', 'DET_importarTrasDescarga', 'DET_continuarConstancias', 'DET_reintentar', 'DET_trasReintento', 'DET_trasDescarga'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  if (silencioso !== true) SpreadsheetApp.getUi().alert('⏸ Actualización diaria desactivada.');
}
