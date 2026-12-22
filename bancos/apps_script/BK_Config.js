/**
 * 🏦 Bancos · Grupo — BK_Config.js: constantes, menú, ⚙️ Config y empresas.
 *
 * La hoja junta los estados de cuenta de TODOS los bancos y empresas del grupo. Los PDF (o Excel/CSV) se guardan en
 * Drive en «🏦 Estados de cuenta / Empresa / Año / Banco» (o se sueltan en «📥 Entrada»). El robot de GitHub
 * (bancos-leer.yml, bancos/scripts) los lee, comprueba que cuadren y manda aquí los movimientos.
 * Nada del banco queda en GitHub: el repositorio es público.
 */
var BK_ = {
  ZONA: 'America/Lima',
  H_PANEL: '🏠 Panel', H_GEN: '🏢 General', H_MOV: '🔎 Movimientos', H_ARCH: '📂 Archivos', H_CFG: '⚙️ Config',
  H_REG: '🩺 Registro', H_AYU: '📖 Ayuda', H_GRU: '👥 Grupos', H_CRU: '🔗 Cruces', H_DARCH: '_Arch', H_DMOV: '_Mov',
  RAIZ: '🏦 Estados de cuenta', ENTRADA: '📥 Entrada',
  GH: { OWNER: 'Aquivan', REPO: 'Claude', RAMA: 'claude/python-codes-izve18', WORKFLOW: 'bancos-leer.yml' },
  MES: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'],
  C: { tinta: '#0f2b46', titulo: '#12355b', banda: '#1d4e89', claro: '#eaf2fb', gris: '#f3f4f6', borde: '#c7d2e0',
       ok: '#d1fae5', okT: '#065f46', mal: '#fde2e2', malT: '#9b1c1c', duda: '#fef3c7', dudaT: '#92400e', falta: '#f3f4f6', fucsia: '#fce7f3' }
};

// Mismos bancos que bancos/scripts/bk_bancos.py (clave → nombre de carpeta).
var BK_BANCOS_ = [['BCP', 'BCP'], ['BBVA', 'BBVA'], ['INTERBANK', 'Interbank'], ['SCOTIABANK', 'Scotiabank'], ['NACION', 'Banco de la Nación'],
  ['BANBIF', 'BanBif'], ['PICHINCHA', 'Pichincha'], ['GNB', 'GNB'], ['CITI', 'Citibank'], ['MIBANCO', 'Mibanco'], ['COMERCIO', 'Banco de Comercio'],
  ['ALFIN', 'Alfin Banco'], ['CMAC_AQP', 'Caja Arequipa'], ['CMAC_HYO', 'Caja Huancayo'], ['CMAC_PIURA', 'Caja Piura'], ['CMAC_CUSCO', 'Caja Cusco'],
  ['CMAC_TRU', 'Caja Trujillo'], ['CMAC_SULLANA', 'Caja Sullana'], ['CMAC_ICA', 'Caja Ica'], ['OTRO', 'Otro banco']];

// ⚙️ Config: [clave, valor por defecto, qué es]
var BK_CFG_ = [
  ['carpeta', '', 'Carpeta «🏦 Estados de cuenta» en Drive (enlace o ID). Vacío = se crea sola junto a esta hoja.'],
  ['automatico', 'SI', 'SI = el robot revisa la carpeta solo (cada «cadaHoras», dentro del «horario») y lee lo nuevo. NO = solo con 📥 Leer ahora.'],
  ['cadaHoras', '2', '⏰ Cada cuántas horas revisa el robot la carpeta: 1, 2, 3, 4, 6, 8, 12 o 24.'],
  ['horario', '7-19', '⏰ Entre qué horas trabaja lo automático (hora de Lima), ej. 7-19. 0-24 = todo el día.'],
  ['vigilar', 'SI', '👀 Con el token de GitHub guardado (menú 🔑): la hoja mira la carpeta cada 15 minutos y, si llegó algo nuevo, llama al robot al momento sin esperar las horas. NO = solo a las horas.'],
  ['ordenarAuto', 'SI', '📂 Después de cada lectura, ordenar solo (sin preguntar): de 📥 Entrada a Empresa / Año / Banco, la otra copia del mismo estado de cuenta a la papelera y el de otro formato a «📑 Otros formatos». Queda en 🩺 Registro y se deshace con ↩️. NO = solo con el menú 📂 Ordenar.'],
  ['desbloquear', 'SI', '🔓 Si un PDF tiene contraseña y el robot la abre (con las guardadas en 🔐 o el RUC de la empresa), lo deja SIN contraseña en el mismo archivo de Drive (mismo nombre y lugar). Drive guarda la versión con contraseña: se deshace con 🔐 Volver a poner la contraseña. NO = no los toca.'],
  ['renombrar', 'SI', '✏️ Poner a cada estado de cuenta un nombre claro con lo que leyó el robot: «2026-03 · BCP · S · 1234 · EMPRESA A.pdf» (año-mes, banco, moneda, últimos 4 de la cuenta, empresa). Se hace solo al ordenar y con lo nuevo que llega a la carpeta de su empresa; lo ya ordenado, con el menú ✏️ Renombrar. Se deshace con ↩️ Volver a los nombres de antes. NO = no cambia nombres.'],
  ['ocr', 'SI', 'Leer PDF escaneados con OCR (RapidOCR, modelos PP-OCR de PaddleOCR).'],
  ['reintentarOcr', 'SI', 'Si un PDF con texto no cuadra, probar también leyéndolo con OCR.'],
  ['docling', 'NO', 'Respaldo pesado (Docling) para formatos raros que no cuadran. Tarda más.'],
  ['iaEmpresa', 'SI', '🤖 Si un estado de cuenta queda sin empresa (sin RUC, sin nombre parecido, sin cuenta conocida), la IA lee la primera página y dice quién es el titular y a cuál de sus empresas corresponde (aunque el nombre esté en otro orden o mal escrito). El sistema comprueba que esa empresa esté en su lista. Necesita la clave de IA (menú 🔑). NO = no se pregunta.'],
  ['ia', 'NO', 'Último respaldo: la IA (Gemini) lee el PDF si nada cuadra. Necesita la clave (menú 🏦 Bancos → 🔑).'],
  ['iaModelo', 'gemini-2.5-flash', 'Modelo de IA de respaldo.'],
  ['libros', 'SI', 'Rehacer solos los libros «🏦 Bancos Empresa Año» en Drive cuando llegan movimientos nuevos.'],
  ['maxPorCorrida', '40', 'Archivos que lee el robot en cada vuelta (lo demás sigue en la siguiente).'],
  ['grupos', 'SI', 'Grupos de empresas que usted arma (menú 🏦 Bancos → 👥): salen como «👥 Nombre» en el filtro Empresa del Panel, General y Movimientos. NO = no se usan.'],
  ['tcCierre', 'compra', 'Total en soles de los saldos: los dólares se convierten con el tipo de cambio SBS de cierre de cada mes (BCRP). compra (lo usual para saldos en bancos) o venta. NO = no convertir.'],
  ['mismos', 'SI', '📑 El mismo estado de cuenta en dos archivos (dos copias, o PDF y Excel del mismo mes): se usa solo uno y el otro no se suma. Con 📂 Ordenar, la copia va a la papelera y el de otro formato a «📑 Otros formatos» (pregunta antes). NO = apagado.'],
  ['verCruces', 'SI', '👁️ Mostrar la columna 🔗 Cruce en 🔎 Movimientos y en los libros. NO = oculta (los cruces se siguen haciendo). También con el menú 🔗 Mostrar / ocultar cruces.'],
  ['cruces', 'SI', '🔗 Segunda etapa: cruzar cada movimiento con detracciones, pagos a SUNAT y facturas (solo LEE esas hojas). NO = apagado (no cambia nada).'],
  ['hojaDetracciones', '', 'Hoja «Detracciones · Grupo» para los cruces (enlace o ID). Vacío = se busca sola en su Drive por el nombre. NO = no usarla.'],
  ['hojaDeclaraciones', '', 'Hoja «Declaraciones · Grupo» (pagos a SUNAT) para los cruces (enlace o ID). Vacío = se busca sola. NO = no usarla.'],
  ['hojaKontaflux', '', 'Hoja «⚡ Kontaflux» (compras y ventas del grupo) para los cruces (enlace o ID). Vacío = se busca sola. NO = no usarla.'],
  ['cruceDias', '3', 'Días de diferencia permitidos entre el banco y la detracción o el pago a SUNAT.'],
  ['cruceDiasFactura', '120', 'Hasta cuántos días después de la fecha de la factura se busca su cobro o pago en el banco.']
];

function BK_ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function BK_props_() { return PropertiesService.getScriptProperties(); }
function BK_ahora_() { return Utilities.formatDate(new Date(), BK_.ZONA, 'yyyy-MM-dd HH:mm'); }
function BK_si_(v) { return /^(SI|SÍ|S|1|TRUE|VERDADERO)$/i.test(String(v || '').trim()); }

/* ------------------------------------------------------------ menú */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🏦 Bancos')
    .addItem('📥 Leer ahora lo nuevo de la carpeta', 'BK_menuLeer')
    .addItem('🔄 Rehacer pestañas', 'BK_menuRehacer')
    .addItem('📚 Rehacer libros por empresa y año (Drive)', 'BK_menuLibros')
    .addSeparator()
    .addItem('👥 Grupos de empresas (elegir cuáles van juntas)', 'BK_menuGrupos')
    .addItem('💱 Tipo de cambio de cierre (ver o corregir)', 'BK_menuTC')
    .addSeparator()
    .addItem('🔗 Cruzar ahora (detracciones, pagos SUNAT y facturas)', 'BK_menuCruzar')
    .addItem('🗑️ Quitar cruces (deshacer)', 'BK_menuQuitarCruces')
    .addItem('👁️ Mostrar / ocultar la columna 🔗 Cruce', 'BK_menuVerCruces')
    .addSeparator()
    .addItem('📂 Ordenar 📥 Entrada y repetidos (muestra la lista antes)', 'BK_menuOrdenar')
    .addItem('↩️ Deshacer el último ordenar', 'BK_menuDeshacerOrden')
    .addItem('✏️ Renombrar estados de cuenta (año-mes · banco · cuenta · empresa)', 'BK_menuRenombrar')
    .addItem('↩️ Volver a los nombres de antes', 'BK_menuRenDeshacer')
    .addItem('🔁 Volver a leer TODO (después de mejorar el lector)', 'BK_menuReleer')
    .addSeparator()
    .addItem('📁 Abrir la carpeta de estados de cuenta', 'BK_menuCarpeta')
    .addItem('🔑 Guardar token de GitHub (para 📥 Leer ahora)', 'BK_menuToken')
    .addItem('🔑 Guardar clave de IA de respaldo (Gemini)', 'BK_menuClaveIA')
    .addItem('🔐 Guardar contraseñas de los PDF', 'BK_menuContrasenas')
    .addItem('🔐 Volver a poner la contraseña (PDF que quedaron sin ella)', 'BK_menuDeshacerDesbloqueo')
    .addItem('📖 Ayuda', 'BK_menuAyuda')
    .addToUi();
  if (typeof EMP_menu_ === 'function') EMP_menu_();   // 🏢 Empresas (la misma ventanita en todas las hojas)
}

var BK_EN_ONEDIT_ = false;   // en onEdit (activador simple) no se puede pedir nada a internet: el tipo de cambio sale de lo guardado
function onEdit(e) {
  BK_EN_ONEDIT_ = true;
  try { if (e && e.range && BK_cruEditar_(e)) return; } catch (x) { console.warn(x); }
  try { BK_vistaEditar_(e); } catch (x) { console.warn(x); }
  try {
    if (e && e.range && e.range.getSheet().getName() === BK_EXTRA_.HOJA && e.range.getColumn() === 1)
      BK_ss_().toast('Anotado. Se aplica sola en unos 15 minutos, o al instante con 🏦 Bancos → 🔄 Rehacer pestañas.', '🏢 Empresas extra', 6);
  } catch (x) { console.warn(x); }
}

/* ------------------------------------------------------------ ⚙️ Config */

function BK_hojaCfg_() {
  var ss = BK_ss_(), h = ss.getSheetByName(BK_.H_CFG);
  if (!h) {
    h = ss.insertSheet(BK_.H_CFG);
    h.getRange(1, 1, 1, 3).setValues([['Opción', 'Valor', 'Qué hace']]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff');
    h.getRange(2, 1, BK_CFG_.length, 3).setValues(BK_CFG_);
    h.getRange(2, 2, BK_CFG_.length, 1).setBackground('#fffbe6');
    h.setColumnWidth(1, 150); h.setColumnWidth(2, 260); h.setColumnWidth(3, 620);
    var f0 = BK_CFG_.length + 4;
    h.getRange(f0, 1, 1, 5).setValues([['🏦 Cuentas conocidas', 'Cuenta', 'Empresa (RUC)', 'Banco', 'Moneda']])
      .setFontWeight('bold').setBackground(BK_.C.banda).setFontColor('#fff');
    h.getRange(f0 + 1, 1).setValue('Se llenan solas al leer cada estado de cuenta; corrija aquí si una cuenta quedó en otra empresa.')
      .setFontColor('#6b7280').setFontStyle('italic');
    h.setFrozenRows(1);
  }
  BK_cfgNuevas_(h);
  return h;
}

/** Opciones nuevas (de una versión posterior) que aún no están en la pestaña: se agregan al final de la lista, sin tocar lo demás. */
function BK_cfgNuevas_(h) {
  var p = BK_props_();
  if (p.getProperty('BK_CFG_N') === String(BK_CFG_.length)) return;
  try {
    var v = h.getRange(2, 1, BK_CFG_.length + 2, 1).getValues().map(function (f) { return String(f[0]); });
    var n = 0;
    while (n < v.length && v[n] && v[n].indexOf('Cuentas conocidas') < 0) n++;   // opciones que hay hoy
    var hay = {};
    v.slice(0, n).forEach(function (k) { hay[k] = 1; });
    var faltan = BK_CFG_.filter(function (o) { return !hay[o[0]]; });
    if (faltan.length) {
      h.insertRowsAfter(1 + n, faltan.length);
      h.getRange(2 + n, 1, faltan.length, 3).setValues(faltan).setFontWeight('normal').setFontColor('#000000').setBackground(null);
      h.getRange(2 + n, 2, faltan.length, 1).setBackground('#fffbe6');
    }
    p.setProperty('BK_CFG_N', String(BK_CFG_.length));
  } catch (e) { console.warn('config: ' + e.message); }
}

function BK_cfg_() {
  var c = {};
  BK_CFG_.forEach(function (o) { c[o[0]] = o[1]; });
  var h = BK_hojaCfg_();
  h.getRange(2, 1, BK_CFG_.length + 2, 2).getValues().forEach(function (f) { if (f[0] && c.hasOwnProperty(f[0]) && String(f[1]).trim() !== '') c[f[0]] = String(f[1]).trim(); });
  return c;
}

/** Fila donde empieza la tabla de cuentas conocidas (título). */
function BK_filaCuentas_(h) {
  var v = h.getRange(1, 1, Math.max(h.getLastRow(), 1), 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]).indexOf('Cuentas conocidas') >= 0) return i + 1;
  return 0;
}

/** {cuenta normalizada: {cuenta, ruc, banco, moneda}} */
function BK_cuentas_() {
  var h = BK_hojaCfg_(), f0 = BK_filaCuentas_(h), out = {};
  if (!f0 || h.getLastRow() <= f0 + 1) return out;
  h.getRange(f0 + 2, 2, h.getLastRow() - f0 - 1, 4).getValues().forEach(function (f) {
    var k = BK_normCuenta_(f[0]);
    if (k) out[k] = { cuenta: String(f[0]), ruc: String(f[1]).replace(/\D/g, ''), banco: String(f[2] || ''), moneda: String(f[3] || '') };
  });
  return out;
}

function BK_guardarCuenta_(cuenta, ruc, banco, moneda) {
  var k = BK_normCuenta_(cuenta);
  if (!k || !ruc) return;
  var c = BK_cuentas_();
  if (c[k]) return;
  var h = BK_hojaCfg_();
  var f = h.getLastRow() + 1;
  h.getRange(f, 2, 1, 4).setNumberFormat('@').setValues([[String(cuenta), String(ruc), banco || '', moneda || '']]);
}

function BK_normCuenta_(c) { return String(c || '').replace(/\D/g, ''); }

/* ------------------------------------------------------------ empresas */

/** [{ruc, nombre, activo}] — la lista del grupo que instala el despliegue (_EmpresasPrivadas.js, cifrada en el repositorio). */
var BK_EMP_CACHE_ = null;
function BK_empresas_() {
  if (BK_EMP_CACHE_) return BK_EMP_CACHE_.slice();
  var l = (typeof EMPRESAS_PRIVADAS_ === 'undefined' ? [] : (EMPRESAS_PRIVADAS_.empresas || [])).map(function (e) {
    return { ruc: String(e.ruc).trim(), nombre: String(e.nombre || '').trim(), activo: e.activo !== false };
  }).filter(function (e) { return e.ruc; });
  var hay = {}; l.forEach(function (e) { hay[e.ruc] = 1; });
  // 🏢 Empresas extra (personas o empresas fuera de la lista del grupo que usted agregó con su RUC)
  if (typeof BK_extra_ === 'function') BK_extra_().forEach(function (e) { if (!hay[e.ruc]) { hay[e.ruc] = 1; l.push(e); } });
  BK_EMP_CACHE_ = l;
  return l.slice();
}

function BK_empresaPorRuc_(ruc) {
  var l = BK_empresas_();
  for (var i = 0; i < l.length; i++) if (l[i].ruc === ruc) return l[i];
  return null;
}

/** Comparar nombres de empresa sin tildes, puntos ni «S.A.C.». */
function BK_plano_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/\b(S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?|E\.?\s?I\.?\s?R\.?\s?L\.?|S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?\s?A\.?)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ').trim();
}

function BK_empresaPorNombre_(nombre) {
  var p = BK_plano_(nombre);
  if (!p) return null;
  var l = BK_empresas_(), mejor = null, largo = 0;
  for (var i = 0; i < l.length; i++) {
    var q = BK_plano_(l[i].nombre);
    if (!q) continue;
    if (q === p) return l[i];                              // primero el nombre exacto
    var corto = q.length < p.length ? q : p, largo2 = q.length < p.length ? p : q;
    if (largo2.indexOf(corto + ' ') === 0 && corto.length > largo) { mejor = l[i]; largo = corto.length; }   // si no, el más parecido, con palabra completa
  }
  return mejor;
}

/* ------------------------------------------------------------ 🩺 Registro */

function BK_log_(que, detalle) {
  try {
    var ss = BK_ss_(), h = ss.getSheetByName(BK_.H_REG);
    if (!h) {
      h = ss.insertSheet(BK_.H_REG);
      h.getRange(1, 1, 1, 3).setValues([['Cuándo', 'Qué', 'Detalle']]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff');
      h.setColumnWidth(1, 130); h.setColumnWidth(2, 220); h.setColumnWidth(3, 700); h.setFrozenRows(1);
    }
    h.insertRowAfter(1);
    h.getRange(2, 1, 1, 3).setValues([[BK_ahora_(), String(que).slice(0, 80), String(detalle || '').slice(0, 800)]]);
    if (h.getLastRow() > 1500) h.deleteRows(1201, h.getLastRow() - 1200);
  } catch (e) { console.warn('registro: ' + e.message); }
}

/* ------------------------------------------------------------ claves (Propiedades del script, nunca en la hoja) */

function BK_menuToken() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('🔑 Token de GitHub', 'Pegue un token con permiso «Actions: Read and write» del repositorio. Se guarda en las propiedades del proyecto (no en la hoja). Vacío = borrar.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = String(r.getResponseText() || '').trim();
  if (t) BK_props_().setProperty('BK_GITHUB_TOKEN', t); else BK_props_().deleteProperty('BK_GITHUB_TOKEN');
  var vig = BK_asegurarVigilante_();   // 👀 con token: mira la carpeta cada 15 minutos (⚙️ Config → vigilar)
  ui.alert(t ? '✅ Token guardado.' + (vig ? ' 👀 La hoja ahora mira la carpeta cada 15 minutos y llama al robot apenas llega algo nuevo.' : '') : 'Token borrado.');
}

function BK_menuClaveIA() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('🔑 Clave de IA (Gemini)', 'Solo se usa si en ⚙️ Config «ia» = SI y un estado de cuenta no cuadra con nada más. Vacío = borrar.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = String(r.getResponseText() || '').trim();
  if (t) BK_props_().setProperty('BK_IA_CLAVE', t); else BK_props_().deleteProperty('BK_IA_CLAVE');
  try { if (t && typeof EMP_iaCambioLocal_ === 'function') EMP_iaCambioLocal_('BK_IA_CLAVE'); } catch (e) {}   // 🔑 la nueva pasa a la ventanita central (y a las demás hojas)
  ui.alert(t ? '✅ Clave guardada.' : 'Clave borrada.');
}

function BK_menuContrasenas() {
  var ui = SpreadsheetApp.getUi();
  var n = BK_contrasenas_().length;
  var r = ui.prompt('🔐 Contraseñas de los PDF', 'Hay ' + n + ' guardada(s). Escriba las contraseñas con que el banco protege los PDF, separadas por coma ' +
    '(se prueban todas, además del RUC de cada empresa). Se guardan en las propiedades del proyecto, no en la hoja. «borrar» = quitar todas.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = String(r.getResponseText() || '').trim();
  if (/^borrar$/i.test(t)) { BK_props_().deleteProperty('BK_CLAVES_PDF'); ui.alert('Contraseñas borradas.'); return; }
  var l = BK_contrasenas_();
  t.split(',').map(function (x) { return x.trim(); }).filter(String).forEach(function (x) { if (l.indexOf(x) < 0) l.push(x); });
  BK_props_().setProperty('BK_CLAVES_PDF', JSON.stringify(l));
  ui.alert('✅ ' + l.length + ' contraseña(s) guardada(s).');
}

function BK_contrasenas_() {
  try { return JSON.parse(BK_props_().getProperty('BK_CLAVES_PDF') || '[]'); } catch (e) { return []; }
}

/** 🔑 Clave de Gemini: la de la ventanita «🔑 Claves de IA» (todas las hojas), o la de esta hoja si no hay. */
function BK_iaClave_() {
  try { if (typeof EMP_iaSync_ === 'function') EMP_iaSync_(); } catch (e) {}
  return BK_props_().getProperty('BK_IA_CLAVE') || '';
}
