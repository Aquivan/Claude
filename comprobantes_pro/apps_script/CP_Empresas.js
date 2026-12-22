/**
 * ⚡ Kontaflux — CP_Empresas.js: pestaña 🏢 Empresas, claves SUNAT (para el motor Apps Script) y carpetas de Drive.
 * Drive:  ⚡ Kontaflux / «Empresa (RUC)» / AAAA / «MM · Mes» / (PDF + XML juntos, mismo nombre) + _datos/ (JSON)
 *         y en cada año el libro «📊 Compras AAAA · Empresa».
 */

var CP_EMP_COLS_ = ['RUC', 'Empresa', 'Activa', 'Claves (motor Apps Script)', 'Carpeta', 'Último pedido'];

function CP_hojaEmp_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_EMP);
  if (h) return h;
  h = ss.insertSheet(CP_.H_EMP);
  CP_encabezado_(h, CP_EMP_COLS_, [110, 340, 70, 190, 110, 260]);
  return h;
}

/** [{ruc, nombre, activa, fila}] */
function CP_empresas_(soloActivas) {
  var h = CP_hojaEmp_(), n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, 3).getValues().map(function (f, i) {
    return { ruc: String(f[0]).replace(/\D/g, ''), nombre: String(f[1] || '').trim(), activa: f[2] === true, fila: i + 2 };
  }).filter(function (e) { return e.ruc.length === 11 && (!soloActivas || e.activa); });
}
function CP_empresa_(ruc) { return CP_empresas_(false).filter(function (e) { return e.ruc === ruc; })[0] || { ruc: ruc, nombre: ruc }; }

/** Carga las empresas activas del grupo desde empresas.json del repositorio (solo RUC y nombre; no trae claves). */
function CP_menuCargarEmpresas() {
  var ui = SpreadsheetApp.getUi();
  try {
    var lista;
    if (typeof EMPRESAS_PRIVADAS_ !== 'undefined') lista = EMPRESAS_PRIVADAS_.empresas || [];   // instalada con la hoja
    else {
      var j = CP_gh_('/contents/empresas.json?ref=' + encodeURIComponent(CP_.RAMA));
      lista = JSON.parse(Utilities.newBlob(Utilities.base64Decode(j.content.replace(/\n/g, ''))).getDataAsString('UTF-8')).empresas || [];
    }
    var h = CP_hojaEmp_(), ya = {}, nuevas = 0;
    CP_empresas_(false).forEach(function (e) { ya[e.ruc] = 1; });
    lista.filter(function (e) { return e.activo; }).forEach(function (e) {
      if (ya[e.ruc]) return;
      h.appendRow([String(e.ruc), String(e.nombre || '').trim(), true, '', '', '']);
      nuevas++;
    });
    CP_formatoEmp_();
    ui.alert('🏢 ' + nuevas + ' empresa(s) agregada(s). Puede desmarcar «Activa» en las que no quiera descargar.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

/** 🏢 Empresas nuevas de la lista del grupo (agregadas con la ventanita 🏢 Empresas): se suman SOLAS a esta pestaña,
 *  cada RUC una sola vez (si después borra la fila a propósito, no vuelve). Sin avisos; si falla no traba nada.
 *  La primera vez solo anota las que ya están (no agrega de golpe las que usted dejó fuera). Devuelve cuántas agregó. */
function CP_empNuevas_() {
  try {
    if (typeof EMPRESAS_PRIVADAS_ === 'undefined') return 0;
    var p = PropertiesService.getScriptProperties(), vistas = JSON.parse(p.getProperty('CP_EMP_VISTAS') || 'null');
    var lista = (EMPRESAS_PRIVADAS_.empresas || []).filter(function (e) { return e.activo !== false && /^\d{11}$/.test(String(e.ruc)); });
    var ya = {}; CP_empresas_(false).forEach(function (e) { ya[e.ruc] = 1; });
    if (!vistas) {   // primera vez: lo que ya estaba en la lista cuenta como visto, salvo lo nuevo de la ventanita
      vistas = {};
      lista.forEach(function (e) { if (ya[String(e.ruc)]) vistas[String(e.ruc)] = 1; });
    }
    var h = CP_hojaEmp_(), n = 0;
    lista.forEach(function (e) {
      var r = String(e.ruc);
      if (vistas[r]) return;
      vistas[r] = 1;
      if (ya[r]) return;
      h.appendRow([r, String(e.razon_social || e.nombre || '').trim(), true, '', '', '']);
      n++;
    });
    p.setProperty('CP_EMP_VISTAS', JSON.stringify(vistas));
    if (n) { try { CP_formatoEmp_(); } catch (x) {} try { CP_log_('🏢 Empresa nueva', n + ' empresa(s)', 'agregada(s) desde la ventanita 🏢 Empresas'); } catch (x) {} }
    return n;
  } catch (e) { return 0; }
}

function CP_formatoEmp_() {
  var h = CP_hojaEmp_(), n = Math.max(1, h.getLastRow() - 1);
  h.getRange(2, 1, n, 1).setNumberFormat('@');
  h.getRange(2, 3, n, 1).insertCheckboxes();
  CP_empresas_(false).forEach(function (e) {
    h.getRange(e.fila, 4).setValue(CP_cred_(e.ruc) ? '✅ guardadas' : '— (solo GitHub)');
    var id = CP_prop_('CP_CARP_' + e.ruc);
    if (id) h.getRange(e.fila, 5).setFormula('=HYPERLINK("https://drive.google.com/drive/folders/' + id + '","📁 Abrir")');
  });
  CP_filasParejas_(h, 2, n, CP_EMP_COLS_.length);
}

/* ============================================================ claves SUNAT (solo para el motor Apps Script) */

function CP_cred_(ruc) { return CP_json_('CP_CRED_' + ruc, null); }
function CP_guardarCred_(ruc, c) {
  if (!c || !c.u || !c.c || !c.id || !c.s) throw new Error('faltan datos de la credencial');
  CP_guardarJson_('CP_CRED_' + ruc, { u: String(c.u).trim(), c: String(c.c), id: String(c.id).trim(), s: String(c.s).trim() });
}

function CP_menuClaveEmpresa() {
  var html = '<style>body{font:13px Arial;padding:8px;color:#0F172A}label{display:block;margin:8px 0 3px;color:#64748B;font-size:12px}' +
    'input,select{width:100%;padding:7px;box-sizing:border-box;border:1px solid #CBD5E1;border-radius:6px}button{margin-top:12px;padding:8px 14px;border:0;border-radius:6px;background:#1F3A5F;color:#fff;cursor:pointer}</style>' +
    '<div style="color:#64748B">Solo para el motor ⚙️ Apps Script (el de GitHub usa sus propios secretos). Se guarda en las propiedades del script: no se ve en la hoja.</div>' +
    '<label>Empresa</label><select id=r>' + CP_empresas_(false).map(function (e) { return '<option value="' + e.ruc + '">' + CP_esc_(e.nombre) + ' (' + e.ruc + ')</option>'; }).join('') + '</select>' +
    '<label>Usuario SOL (sin el RUC)</label><input id=u autocomplete=off><label>Clave SOL</label><input id=c type=password autocomplete=new-password>' +
    '<label>client_id (API SUNAT del SIRE)</label><input id=i autocomplete=off><label>client_secret</label><input id=s type=password autocomplete=new-password>' +
    '<button onclick="var v=function(x){return document.getElementById(x).value};this.disabled=true;google.script.run.withSuccessHandler(function(t){document.body.innerHTML=t}).withFailureHandler(function(e){alert(e.message)}).CP_dlgGuardarCred(v(\'r\'),{u:v(\'u\'),c:v(\'c\'),id:v(\'i\'),s:v(\'s\')})">🔑 Guardar y probar</button>';
  CP_html_(html, '🔑 Claves SUNAT de una empresa', 460, 470);
}

function CP_dlgGuardarCred(ruc, c) {
  CP_guardarCred_(ruc, c);
  var msg;
  try { CP_tokenSunat_(ruc, 'sire'); msg = '✅ Guardadas y probadas: SUNAT las aceptó.'; }
  catch (e) { msg = '⚠️ Guardadas, pero SUNAT no las aceptó: ' + CP_esc_(e.message); }
  CP_formatoEmp_();
  return '<div style="font:14px Arial;padding:16px">' + msg + '</div>';
}

/** Pide al robot de GitHub que copie aquí las claves de cada empresa (desde sus secretos), para usar el motor Apps Script. */
function CP_menuTraerClaves() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('🔑 Traer claves desde GitHub', 'El robot de GitHub enviará a esta hoja (por conexión segura y con una llave de un solo uso) ' +
    'el usuario SOL, la clave SOL y la credencial API del SIRE de cada empresa activa. Se guardan en las propiedades del script (no se ven en la hoja) ' +
    'y solo sirven para el motor ⚙️ Apps Script.\n\n¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  try {
    var emp = CP_empresas_(true).map(function (e) { return e.ruc; });
    CP_pedirGithub_({ rucs: emp, periodos: [], opciones: {}, modo: 'claves' });
    ui.alert('✅ Pedido enviado. En 1 a 2 minutos las claves quedan guardadas (columna «Claves» de 🏢 Empresas; vuelva a abrir la hoja para verla).');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

/* ============================================================ Drive */

function CP_sub_(padre, nombre) { var it = padre.getFoldersByName(nombre); return it.hasNext() ? it.next() : padre.createFolder(nombre); }

function CP_raiz_() {
  var id = CP_prop_('CP_RAIZ');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) { if (f.getName() !== CP_.RAIZ) f.setName(CP_.RAIZ); return f; } } catch (e) {} }
  // nombre nuevo (08/12/2026): si existe la carpeta con el nombre anterior, se le cambia el nombre (no se crea otra)
  var it = DriveApp.getFoldersByName(CP_.RAIZ), viejo = DriveApp.getFoldersByName(CP_.RAIZ_ANTES);
  var c = it.hasNext() ? it.next() : viejo.hasNext() ? viejo.next().setName(CP_.RAIZ) : DriveApp.createFolder(CP_.RAIZ);
  CP_props_().setProperty('CP_RAIZ', c.getId());
  return c;
}

function CP_nombreCarpeta_(ruc) {
  var n = CP_empresa_(ruc).nombre || ruc;
  return String(n).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) + ' (' + ruc + ')';
}

function CP_carpetaEmpresa_(ruc) {
  var id = CP_prop_('CP_CARP_' + ruc);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var c = CP_sub_(CP_raiz_(), CP_nombreCarpeta_(ruc));
  CP_props_().setProperty('CP_CARP_' + ruc, c.getId());
  return c;
}

function CP_carpetaMes_(ruc, periodo) {
  var anio = CP_sub_(CP_carpetaEmpresa_(ruc), periodo.slice(0, 4)), m = +periodo.slice(4);
  var mes = CP_sub_(anio, ('0' + m).slice(-2) + ' · ' + CP_.MESES[m]);
  return { anio: anio, mes: mes, datos: CP_sub_(mes, '_datos') };
}
