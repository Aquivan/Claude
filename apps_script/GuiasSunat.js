/**
 * 🚚 GuiasSunat.js — Guías de remisión de SUNAT (03/12/2026): bajar las guías EMITIDAS y RECIBIDAS (Remitente 09 y
 * Transportista 31) de cada empresa, con su XML y su PDF oficial, ordenadas en Drive, y un REPORTE por empresa y año.
 *
 * Camino directo, sin navegador (descubierto el 03/12/2026, ver gre_sunat/scripts/guias_recibidas_directo.py):
 *   ingreso a SOL por formulario → menú «Consulta de GRE» (62.1.5.1.1) entrega el permiso → lista por fechas
 *   (máximo 30 días por consulta) → …/descarga/xml y …/descarga/pdf de cada guía (SUNAT también las da una por una).
 *
 * Dos motores (menú 🚚 Guías SUNAT → Configuración): GitHub (por defecto, más rápido: gre-descarga.yml) o esta hoja.
 * En los dos casos ESTA hoja lleva el control (pestaña ✔ Control del reporte) y arma el reporte desde los XML.
 *
 * Drive:  🚚 Guías de remisión SUNAT / RUC · Empresa / 📊 Guías Empresa AAAA (reporte)
 *                                                   / AAAA / AAAAMM / Remitente · Emitidas | Remitente · Recibidas |
 *                                                                     Transportista · Emitidas | Transportista · Recibidas
 * Control: cada guía de la lista de SUNAT debe terminar con XML y PDF verificados (o «SUNAT no tiene XML»); si algo
 * falla se reintenta y queda ⏳ hasta la siguiente vuelta. Nada se pierde: la lista de SUNAT es el universo.
 *
 * Opcional (encender / apagar): descarga diaria (los últimos N días + lo que faltó) y verificación semanal de anuladas
 * (vuelve a leer la lista de los últimos meses para ver qué guías pasaron a «Baja»). Deshacer: menú → Deshacer un mes.
 * Si algo falla no traba nada más: es un módulo aparte del SIRE. Funciones GRE_.
 */

var GRE_RAIZ_ = '🚚 Guías de remisión SUNAT';
var GRE_API_ = 'https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes';
var GRE_SOL_ = {
  sec: 'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc857746a/oauth2',
  orig: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/AutenticaMenuInternet.htm',
  menu: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
  state: 'rO0ABXNyABFqYXZhLnV0aWwuSGFzaE1hcAUH2sHDFmDRAwACRgAKbG9hZEZhY3RvckkACXRocmVzaG9sZHhwP0AAAAAAAAx3CAAAABAAAAADdAADZXhlcHQABnBhcmFtc3QASyomKiYvY2wtdGktaXRtZW51L01lbnVJbnRlcm5ldC5odG0mYjY0ZDI2YThiNWFmMDkxOTIzYjIzYjY0MDdhMWMxZGI0MWU3MzNhNnQABGV4ZWNweA==',
  gre: '62.1.5.1.1'
};
// sin estos encabezados (los que manda un navegador) SUNAT corta la conexión al bajar el XML o el PDF de una guía
var GRE_NAVEGADOR_ = { Accept: 'application/json, text/plain, */*', 'Accept-Language': 'es-PE,es;q=0.9',
  Origin: 'https://e-factura.sunat.gob.pe', Referer: 'https://e-factura.sunat.gob.pe/', 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'cors',
  'sec-fetch-dest': 'empty', 'sec-ch-ua': '"Chromium";v="129", "Not=A?Brand";v="8"', 'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Windows"' };
var GRE_UA_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
var GRE_TIPOS_ = { '09': 'Remitente', '31': 'Transportista' };
var GRE_MOTIVO_ = { '01': 'Venta', '02': 'Compra', '03': 'Venta con entrega a terceros', '04': 'Traslado entre establecimientos de la misma empresa',
  '05': 'Consignación', '06': 'Devolución', '07': 'Recojo de bienes transformados', '08': 'Importación', '09': 'Exportación', '13': 'Otros',
  '14': 'Venta sujeta a confirmación del comprador', '17': 'Traslado de bienes para transformación', '18': 'Traslado emisor itinerante CP',
  '19': 'Traslado a zona primaria' };   // catálogo 20
var GRE_TOPE_MS_ = 270000;   // cada vuelta trabaja ~4.5 min (Apps Script corta a los 6)

/* ================================================================ configuración */

function GRE_cfg_() {
  var c = {};
  try { c = JSON.parse(PropertiesService.getScriptProperties().getProperty('GRE_CFG') || '{}'); } catch (e) {}
  return { motor: c.motor || 'github', dias: Number(c.dias) || 15, paralelo: Number(c.paralelo) || 20, auto: !!c.auto, hora: c.hora == null ? 6 : Number(c.hora),
    verificar: !!c.verificar, verificarMeses: Number(c.verificarMeses) || 3, workflow: c.workflow || 'gre-descarga.yml',
    reporteGithub: c.reporteGithub !== false, repaso: c.repaso !== false };   // 📊 reporte armado por GitHub (alternativa; apagado = la hoja lee los XML como siempre)
}

function GRE_guardarCfg_(c) { PropertiesService.getScriptProperties().setProperty('GRE_CFG', JSON.stringify(c)); }

/** Empresas con claves SOL guardadas en esta hoja (las del ⚡ SIRE directo). */
function GRE_empresasConClave_() {
  return Object.keys(PropertiesService.getUserProperties().getProperties()).filter(function (k) { return /^SDIR_\d{11}$/.test(k); })
    .map(function (k) { return k.slice(5); });
}

function GRE_nombre_(ruc) {
  var c = CacheService.getScriptCache(), k = 'GRE_N_' + ruc, v = c.get(k);
  if (v !== null) return v;
  var n = '';
  try { n = obtenerNombreEmpresaPorRuc_(ruc) || ''; } catch (e) {}
  try { c.put(k, n, 21600); } catch (e2) {}
  return n;
}

/* ================================================================ menú */

function GRE_menu_() {
  SpreadsheetApp.getUi().createMenu('🚚 Guías SUNAT')
    .addItem('⬇️ Descargar los últimos días (todas las empresas)', 'GRE_menuDescargarDias')
    .addItem('⬇️ Descargar una empresa / un mes…', 'GRE_menuDescargarMes')
    .addItem('🔁 Reintentar lo que faltó', 'GRE_menuReintentar')
    .addItem('🚫 Verificar anuladas (guías que pasaron a Baja)…', 'GRE_menuVerificar')
    .addSeparator()
    .addItem('📊 Actualizar el reporte de una empresa…', 'GRE_menuReporte')
    .addItem('📥 Bajar el reporte en Excel…', 'GRE_menuExcel')
    .addItem('📁 Abrir la carpeta de guías', 'GRE_menuAbrir')
    .addItem('📋 Ver cómo va (última corrida)', 'GRE_menuEstado')
    .addSeparator()
    .addItem('⚙️ Configuración (motor, días, a la vez)…', 'GRE_menuConfigurar')
    .addItem('⏰ Descarga automática diaria: encender / apagar', 'GRE_menuAuto')
    .addItem('🗓 Verificación semanal de anuladas: encender / apagar', 'GRE_menuVerificarAuto')
    .addItem('↩️ Deshacer un mes de una empresa…', 'GRE_menuDeshacer')
    .addItem('❓ Ayuda', 'GRE_menuAyuda')
    .addToUi();
}

function GRE_ui_() { return SpreadsheetApp.getUi(); }

function GRE_pedir_(titulo, texto, defecto) {
  var ui = GRE_ui_(), r = ui.prompt(titulo, texto + (defecto ? '\n\n(vacío = ' + defecto + ')' : ''), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  return String(r.getResponseText() || '').trim() || (defecto || '');
}

function GRE_menuDescargarDias() {
  var c = GRE_cfg_(), d = GRE_pedir_('Descargar los últimos días', '¿Cuántos días hacia atrás? (además se reintenta lo que faltó)', String(c.dias));
  if (d === null) return;
  GRE_arrancar_({ modo: 'dias', dias: Math.min(Math.max(Number(d) || c.dias, 1), 62), ruc: 'todas' }, true);
}

function GRE_menuDescargarMes() {
  var ruc = GRE_pedir_('Descargar guías', 'RUC de la empresa (o «todas»)', 'todas');
  if (ruc === null) return;
  var per = GRE_pedir_('Descargar guías', 'Mes AAAAMM (o rango AAAAMM-AAAAMM)', Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMM'));
  if (per === null) return;
  var m = per.replace(/\s/g, '').match(/^(\d{6})(?:-(\d{6}))?$/);
  if (!m) return GRE_ui_().alert('Mes no válido. Ejemplo: 202611 o 202609-202611');
  GRE_arrancar_({ modo: 'mes', desde: m[1], hasta: m[2] || m[1], ruc: /^\d{11}$/.test(ruc) ? ruc : 'todas' }, true);
}

function GRE_menuReintentar() { GRE_arrancar_({ modo: 'dias', dias: 1, ruc: 'todas' }, true); }

function GRE_menuVerificar() {
  var c = GRE_cfg_(), m = GRE_pedir_('Verificar anuladas', '¿Cuántos meses hacia atrás revisar? Solo se lee la lista de SUNAT (no se baja nada) y se marcan las guías que pasaron a «Baja».', String(c.verificarMeses));
  if (m === null) return;
  GRE_arrancar_({ modo: 'verificar', meses: Math.min(Math.max(Number(m) || 3, 1), 24), ruc: 'todas' }, true);
}

function GRE_menuReporte() {
  var ruc = GRE_pedir_('Actualizar reporte', 'RUC de la empresa', '');
  if (!ruc || !/^\d{11}$/.test(ruc)) return;
  var a = GRE_pedir_('Actualizar reporte', 'Año', Utilities.formatDate(new Date(), 'America/Lima', 'yyyy'));
  if (!a) return;
  GRE_encolar_([{ tipo: 'reporte', ruc: ruc, anio: a, completo: true }]);
  GRE_trabajar();
  GRE_ui_().alert('Reporte', 'Listo (o sigue solo en un minuto si era largo):\n' + GRE_libro_(ruc, a).getUrl(), GRE_ui_().ButtonSet.OK);
}

function GRE_menuExcel() {
  var ruc = GRE_pedir_('Reporte en Excel', 'RUC de la empresa', '');
  if (!ruc || !/^\d{11}$/.test(ruc)) return;
  var a = GRE_pedir_('Reporte en Excel', 'Año', Utilities.formatDate(new Date(), 'America/Lima', 'yyyy'));
  if (!a) return;
  var ss = GRE_libro_(ruc, a);
  GRE_ui_().alert('Reporte en Excel', 'Abra este enlace para bajarlo como Excel (.xlsx):\n\nhttps://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx\n\nVer en Google: ' + ss.getUrl(), GRE_ui_().ButtonSet.OK);
}

function GRE_menuAbrir() { GRE_ui_().alert('Carpeta de guías', GRE_raiz_().getUrl(), GRE_ui_().ButtonSet.OK); }

function GRE_menuEstado() {
  var p = PropertiesService.getScriptProperties(), u = p.getProperty('GRE_ULTIMA') || 'Todavía no hubo corridas.', cola = GRE_cola_();
  GRE_ui_().alert('Guías SUNAT · cómo va', u + (cola.length ? '\n\nEn cola: ' + cola.length + ' trabajo(s) (siguen solos).' : '\n\nNada en cola.'), GRE_ui_().ButtonSet.OK);
}

function GRE_menuConfigurar() {
  var c = GRE_cfg_(), ui = GRE_ui_();
  var m = GRE_pedir_('Motor de descarga', 'github = GitHub (más rápido, por defecto) · hoja = solo Apps Script (sin GitHub)', c.motor === 'gs' ? 'hoja' : 'github');
  if (m === null) return;
  c.motor = /hoja|apps|gs/i.test(m) ? 'gs' : 'github';
  var d = GRE_pedir_('Días hacia atrás', 'En cada descarga diaria, ¿cuántos días hacia atrás revisar? (las guías se emiten en el día; 15 deja margen)', String(c.dias));
  if (d === null) return;
  c.dias = Math.min(Math.max(Number(d) || 15, 1), 62);
  var p = GRE_pedir_('Pedidos a la vez', 'Cuántas descargas a la vez (si SUNAT frena, se baja sola a la mitad)', String(c.paralelo));
  if (p === null) return;
  c.paralelo = Math.min(Math.max(Number(p) || 20, 2), 30);
  var v = GRE_pedir_('Verificación de anuladas', '¿Cuántos meses hacia atrás revisa la verificación de anuladas?', String(c.verificarMeses));
  if (v === null) return;
  c.verificarMeses = Math.min(Math.max(Number(v) || 3, 1), 24);
  var rg = GRE_pedir_('📊 Reporte armado por GitHub', 'sí = el robot de GitHub lee los XML y manda los datos del reporte listos (mucho más rápido) · ' +
    'no = esta hoja abre cada XML desde Drive (como antes). Si GitHub no manda algo, la hoja lo arma igual.', c.reporteGithub ? 'sí' : 'no');
  if (rg === null) return;
  c.reporteGithub = !/^n/i.test(String(rg).trim());
  var rp = GRE_pedir_('🔁 Repaso semanal', 'sí = una vez por semana (con la descarga diaria) vuelve a bajar el mes anterior y el actual completos, para que no quede ninguna guía sin bajar · no = solo los últimos días', c.repaso ? 'sí' : 'no');
  if (rp === null) return;
  c.repaso = !/^n/i.test(String(rp).trim());
  GRE_guardarCfg_(c);
  ui.alert('Configuración guardada', 'Motor: ' + (c.motor === 'gs' ? 'esta hoja (Apps Script)' : 'GitHub') + '\nDías hacia atrás: ' + c.dias + '\nA la vez: ' + c.paralelo +
    '\nVerificación de anuladas: ' + c.verificarMeses + ' meses\nReporte armado por GitHub: ' + (c.reporteGithub ? 'sí' : 'no') + '\nRepaso semanal (mes anterior y actual completos): ' + (c.repaso ? 'sí' : 'no') + '\nDescarga diaria: ' + (c.auto ? 'ENCENDIDA (' + c.hora + ':00)' : 'apagada') +
    '\nVerificación semanal: ' + (c.verificar ? 'ENCENDIDA (lunes)' : 'apagada'), ui.ButtonSet.OK);
}

function GRE_quitarDisparadores_(fn) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t); });
}

function GRE_menuAuto() {
  var c = GRE_cfg_(), ui = GRE_ui_();
  GRE_quitarDisparadores_('GRE_diario');
  if (c.auto) { c.auto = false; GRE_guardarCfg_(c); return ui.alert('Descarga automática diaria: APAGADA'); }
  var h = GRE_pedir_('Descarga automática diaria', 'Hora de Perú (0-23)', String(c.hora));
  if (h === null) return;
  c.hora = Math.min(Math.max(Number(h) || 6, 0), 23); c.auto = true; GRE_guardarCfg_(c);
  ScriptApp.newTrigger('GRE_diario').timeBased().everyDays(1).atHour(c.hora).inTimezone('America/Lima').create();
  ui.alert('Descarga automática diaria: ENCENDIDA', 'Cada día a las ' + c.hora + ':00 baja las guías de los últimos ' + c.dias + ' días de todas las empresas y reintenta lo que faltó (motor: ' + (c.motor === 'gs' ? 'esta hoja' : 'GitHub') + ').', ui.ButtonSet.OK);
}

function GRE_menuVerificarAuto() {
  var c = GRE_cfg_(), ui = GRE_ui_();
  GRE_quitarDisparadores_('GRE_verificarSemanal');
  if (c.verificar) { c.verificar = false; GRE_guardarCfg_(c); return ui.alert('Verificación semanal de anuladas: APAGADA'); }
  c.verificar = true; GRE_guardarCfg_(c);
  ScriptApp.newTrigger('GRE_verificarSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).inTimezone('America/Lima').create();
  ui.alert('Verificación semanal de anuladas: ENCENDIDA', 'Cada lunes 7:00 vuelve a leer la lista de SUNAT de los últimos ' + c.verificarMeses + ' meses (sin bajar archivos) y marca las guías que pasaron a «Baja».', ui.ButtonSet.OK);
}

function GRE_menuDeshacer() {
  var ui = GRE_ui_(), ruc = GRE_pedir_('Deshacer un mes', 'RUC de la empresa', '');
  if (!ruc || !/^\d{11}$/.test(ruc)) return;
  var per = GRE_pedir_('Deshacer un mes', 'Mes AAAAMM', '');
  if (!per || !/^\d{6}$/.test(per)) return;
  var emp = GRE_carpetaEmpresa_(ruc), it = emp.getFoldersByName(per.slice(0, 4)), anio = it.hasNext() ? it.next() : null;
  var it2 = anio ? anio.getFoldersByName(per) : null, mes = it2 && it2.hasNext() ? it2.next() : null;
  var n = 0, lista = [];
  if (mes) { var sub = mes.getFolders(); while (sub.hasNext()) { var f = sub.next(), k = 0, a = f.getFiles(); while (a.hasNext()) { a.next(); k++; } n += k; lista.push(f.getName() + ': ' + k + ' archivos'); } }
  var r = ui.alert('¿Deshacer ' + per + '?', 'Se mandará a la papelera de Drive (30 días para recuperar) la carpeta ' + per + ' de ' + (GRE_nombre_(ruc) || ruc) + ':\n' +
    (lista.join('\n') || '(no hay archivos)') + '\nTotal: ' + n + ' archivos.\nTambién se quitan esas guías del reporte.', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  if (mes) mes.setTrashed(true);
  var ss = GRE_libro_(ruc, per.slice(0, 4));
  ['✔ Control', '🚚 Remitente', '🚛 Transportista'].forEach(function (nh) {
    var h = ss.getSheetByName(nh); if (!h || h.getLastRow() < 2) return;
    var col = nh === '✔ Control' ? 2 : 2, v = h.getRange(2, col, h.getLastRow() - 1, 1).getValues();
    for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === per) h.deleteRow(i + 2);
  });
  GRE_encolar_([{ tipo: 'reporte', ruc: ruc, anio: per.slice(0, 4) }]); GRE_trabajar();
  ui.alert('Listo: ' + per + ' deshecho. Para volver a bajarlo: «Descargar una empresa / un mes».');
}

function GRE_menuAyuda() {
  var ui = GRE_ui_();
  ui.alert('🚚 Guías SUNAT · Ayuda',
    'Baja de SUNAT las guías de remisión EMITIDAS y RECIBIDAS (Remitente y Transportista) de cada empresa, con su XML y su PDF oficial, ' +
    'directo y sin navegador, a Drive: «' + GRE_RAIZ_ + '» / empresa / año / mes / tipo.\n\n' +
    '• Reporte por empresa y año («📊 Guías …»): 📋 Panel, 🏛 SUNAT (igual al Excel de SUNAT), 🚚 Remitente y 🚛 Transportista (todos los datos del XML, emitidas y recibidas juntas, con enlaces Ver XML / Ver PDF) y ✔ Control (cada guía: XML y PDF ✅, 📕 SUNAT no tiene XML, ⏳ pendiente, 🚫 Baja).\n' +
    '• Nada se queda sin bajar: la lista de SUNAT es el universo; lo que falla se reintenta y queda ⏳ hasta la siguiente vuelta.\n' +
    '• Días con más de 100 guías: SUNAT entrega máximo 100 por pedido; los números que faltan se piden uno por uno. 🔁 Repaso semanal: una vez por semana se baja de nuevo el mes anterior y el actual completos (⚙️ Configuración lo apaga).\n' +
    '• SUNAT permite máximo 30 días por consulta: cada mes se pide en dos partes.\n' +
    '• Descarga diaria (encender/apagar): los últimos N días (15 por defecto) + lo que faltó.\n' +
    '• Verificación de anuladas (botón o semanal): vuelve a leer la lista de los últimos meses sin bajar archivos y marca las que pasaron a Baja.\n' +
    '• Motor: GitHub (por defecto, más rápido) o esta hoja. Las claves SOL de cada empresa: las del ⚡ SIRE directo (hoja) o las de GitHub.\n' +
    '• 📊 Reporte armado por GitHub (⚙️ Configuración, encendido por defecto): el robot lee los XML y manda los datos listos; la hoja solo los escribe (minutos en vez de horas en un año grande). ' +
    'Además completa solo lo que haya quedado atrasado. Apagado, la hoja abre cada XML como antes.\n' +
    '• Varias empresas a la vez: la hoja arma los reportes por turnos, así una empresa grande no hace esperar a las demás.\n' +
    '• Deshacer un mes: manda la carpeta a la papelera (30 días) y quita esas filas del reporte.', ui.ButtonSet.OK);
}

/* ================================================================ arranque, cola y disparadores */

/** Arranca una descarga según el motor. o: {modo:'dias'|'mes'|'verificar', dias, desde, hasta, meses, ruc}. */
function GRE_arrancar_(o, avisar) {
  var c = GRE_cfg_(), rango = GRE_rango_(o, c);
  if (c.motor === 'github' && o.modo !== 'verificar') {
    try {
      var cfg = cargarConfigGitHub_();
      githubFetch_(cfg, '/repos/' + cfg.GITHUB_OWNER + '/' + cfg.GITHUB_REPO + '/actions/workflows/' + c.workflow + '/dispatches', { method: 'post',
        payload: { ref: cfg.GITHUB_BRANCH, inputs: { empresa: o.ruc || 'todas', desde: rango.ini, hasta: rango.fin, modo: o.modo, paralelo: String(c.paralelo) } } });
      GRE_ultima_('▶️ Pedido a GitHub: ' + (o.ruc || 'todas') + ' · ' + rango.ini + ' a ' + rango.fin);
      if (avisar) SpreadsheetApp.getActive().toast('GitHub ya está bajando las guías (' + rango.ini + ' a ' + rango.fin + '). En unos minutos quedan en Drive y en el reporte. Menú → «Ver cómo va».', '🚚 Guías SUNAT', 15);
      return;
    } catch (e) {
      GRE_ultima_('⚠️ GitHub no respondió (' + String(e.message).slice(0, 120) + '): se baja con la hoja.');
    }
  }
  var rucs = o.ruc && o.ruc !== 'todas' ? [o.ruc] : GRE_empresasConClave_();
  if (!rucs.length) { if (avisar) GRE_ui_().alert('No hay empresas con claves SOL guardadas en esta hoja (⚡ SIRE directo). Use el motor GitHub o guarde las claves.'); return; }
  GRE_encolar_(rucs.map(function (r) { return { tipo: o.modo === 'verificar' ? 'verificar' : 'descargar', ruc: r, ini: rango.ini, fin: rango.fin, reintentar: o.modo !== 'verificar' }; }));
  var r = GRE_trabajar();
  if (avisar) GRE_ui_().alert('Guías SUNAT', (r && r.quedan ? 'Avanzando… siguen ' + r.quedan + ' trabajo(s) solos en un minuto.\n\n' : 'Listo.\n\n') + (PropertiesService.getScriptProperties().getProperty('GRE_ULTIMA') || ''), GRE_ui_().ButtonSet.OK);
}

function GRE_rango_(o, c) {
  var hoy = new Date(), f = function (d) { return Utilities.formatDate(d, 'America/Lima', 'yyyy-MM-dd'); };
  if (o.modo === 'mes') {
    var a2 = Number(o.hasta.slice(0, 4)), m2 = Number(o.hasta.slice(4, 6));
    return { ini: o.desde.slice(0, 4) + '-' + o.desde.slice(4, 6) + '-01', fin: f(new Date(Math.min(new Date(a2, m2, 0).getTime(), hoy.getTime()))) };
  }
  if (o.modo === 'verificar') { var d = new Date(hoy.getFullYear(), hoy.getMonth() - ((o.meses || c.verificarMeses) - 1), 1); return { ini: f(d), fin: f(hoy) }; }
  return { ini: f(new Date(hoy.getTime() - ((o.dias || c.dias) - 1) * 86400000)), fin: f(hoy) };
}

function GRE_diario() {
  var c = GRE_cfg_();
  if (!c.auto) return;
  GRE_arrancar_({ modo: 'dias', dias: c.dias, ruc: 'todas' }, false);
  // 🔁 Repaso semanal (10/12/2026): una vez por semana se vuelve a pedir el mes anterior y el actual COMPLETOS, para que
  // ninguna guía quede sin bajar (días con más de 100, guías emitidas tarde, una corrida que falló). Lo ya bajado no se repite.
  // Se apaga en ⚙️ Configuración (repaso semanal = no). Si falla, la descarga diaria sigue igual.
  try {
    var pr = PropertiesService.getScriptProperties(), ult = Number(pr.getProperty('GRE_REPASO') || 0);
    if (c.repaso && Date.now() - ult > 6.5 * 864e5) {
      var hoy = new Date(), mes = function (d) { return Utilities.formatDate(d, 'America/Lima', 'yyyyMM'); };
      GRE_arrancar_({ modo: 'mes', desde: mes(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)), hasta: mes(hoy), ruc: 'todas' }, false);
      pr.setProperty('GRE_REPASO', String(Date.now()));
    }
  } catch (e) { console.warn('Repaso semanal de guías: ' + e.message); }
}

function GRE_verificarSemanal() {
  var c = GRE_cfg_();
  if (!c.verificar) return;
  var cfg = null;
  if (c.motor === 'github') { try { cfg = cargarConfigGitHub_(); } catch (e) {} }
  if (cfg) {   // con GitHub: el robot lee la lista y la manda a la hoja
    var rg = GRE_rango_({ modo: 'verificar', meses: c.verificarMeses }, c);
    try {
      githubFetch_(cfg, '/repos/' + cfg.GITHUB_OWNER + '/' + cfg.GITHUB_REPO + '/actions/workflows/' + c.workflow + '/dispatches', { method: 'post',
        payload: { ref: cfg.GITHUB_BRANCH, inputs: { empresa: 'todas', desde: rg.ini, hasta: rg.fin, modo: 'verificar', paralelo: String(c.paralelo) } } });
      GRE_ultima_('▶️ Verificación de anuladas pedida a GitHub · ' + rg.ini + ' a ' + rg.fin);
      return;
    } catch (e2) {}
  }
  GRE_arrancar_({ modo: 'verificar', meses: c.verificarMeses, ruc: 'todas' }, false);
}

function GRE_cola_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('GRE_COLA') || '[]'); } catch (e) { return []; } }
function GRE_guardarCola_(q) { PropertiesService.getScriptProperties().setProperty('GRE_COLA', JSON.stringify(q)); }

/** Deja trabajos para el trabajador SIN esperar el candado (cada pedido en su propia llave: nada se pisa aunque
 *  otra corrida esté trabajando). El trabajador los junta a la cola al empezar. */
function GRE_encolar_(trabajos) {
  if (!trabajos || !trabajos.length) return;
  PropertiesService.getScriptProperties().setProperty('GRE_ENC_' + Date.now() + '_' + Math.floor(Math.random() * 1e6), JSON.stringify(trabajos));
  try { GRE_seguirEn1Min_(); } catch (e) {}
}

function GRE_juntarEncolados_(q) {
  var p = PropertiesService.getScriptProperties(), todo = p.getProperties();
  Object.keys(todo).filter(function (k) { return k.indexOf('GRE_ENC_') === 0; }).sort().forEach(function (k) {
    try {
      JSON.parse(todo[k]).forEach(function (t) { var j = JSON.stringify(t); if (!q.some(function (x) { return JSON.stringify(x) === j; })) q.push(t); });
    } catch (e) {}
    p.deleteProperty(k);
  });
  return q;
}

/** Trabaja la cola ~4.5 min; si queda algo, se programa para seguir en 1 minuto. */
function GRE_trabajar(tope) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(1000)) { try { GRE_seguirEn1Min_(); } catch (e) {} return { ocupado: true }; }   // ocupada: se reintenta en 1 min (la cola no se queda parada)
  var t0 = Date.now(), lim = t0 + (tope || GRE_TOPE_MS_), hechos = [];
  try {
    var q = GRE_juntarEncolados_(GRE_cola_());
    GRE_guardarCola_(q);
    while (q.length && Date.now() < lim - 20000) {
      var t = q[0], r;
      try { r = GRE_hacer_(t, lim); } catch (e) { r = { listo: true, texto: '❌ ' + (t.ruc || '') + ': ' + String(e.message || e).replace(/\b\d{12,}\b/g, '…').slice(0, 200) }; }
      if (r.texto) hechos.push(r.texto);
      q.shift();
      if (!r.listo) q.push(r.trabajo || t);   // lo que no terminó pasa al final: una empresa grande no hace esperar a las demás
      if (r.extra) r.extra.forEach(function (x) { var k = JSON.stringify(x); if (!q.some(function (y) { return JSON.stringify(y) === k; })) q.push(x); });
      GRE_guardarCola_(q);
      if (!r.listo) break;
    }
    if (q.length) GRE_seguirEn1Min_();
    if (hechos.length) GRE_ultima_(hechos.join('\n'));
    return { quedan: q.length };
  } finally { l.releaseLock(); }
}

function GRE_seguir(e) {
  try { REG_disparadorUsado_(e); } catch (x) {}
  GRE_trabajar();
}

function GRE_seguirEn1Min_() {
  if (ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'GRE_seguir'; })) return;
  ScriptApp.newTrigger('GRE_seguir').timeBased().after(60000).create();
}

function GRE_ultima_(t) {
  var s = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM HH:mm') + ' · ' + t;
  PropertiesService.getScriptProperties().setProperty('GRE_ULTIMA', s.slice(0, 8000));
  try { REG_anotar_('Guías SUNAT', 'guías', '', s.replace(/\b\d{11}\b/g, function (r) { return GRE_nombre_(r) || r; }).slice(0, 900)); } catch (e) {}
}

/* ================================================================ un trabajo */

function GRE_hacer_(t, lim) {
  if (t.tipo === 'reporte') return GRE_trabajoReporte_(t, lim);
  var raw = PropertiesService.getUserProperties().getProperty('SDIR_' + t.ruc);
  if (!raw) return { listo: true, texto: '⚠️ ' + (GRE_nombre_(t.ruc) || t.ruc) + ': sin claves SOL en esta hoja (⚡ SIRE directo) → use el motor GitHub' };
  var c = JSON.parse(raw), tk = GRE_tokenSol_(t.ruc, c), nom = GRE_nombre_(t.ruc) || t.ruc;
  if (!t.listado) {   // 1) lista de SUNAT (4 tipos) → ✔ Control
    var items = GRE_listarTodo_(tk, t.ruc, t.ini, t.fin);
    var reg = GRE_registrarLista_(t.ruc, items);
    t.listado = true; t.n = items.length; t.novedades = reg.novedades; t.incompletos = GRE_INCOMPLETOS_.slice(0, 10);
    if (t.tipo === 'verificar') {
      return { listo: true, extra: reg.anios.map(function (a) { return { tipo: 'reporte', ruc: t.ruc, anio: a }; }),
        texto: '🚫 ' + nom + ' · verificación ' + t.ini + ' a ' + t.fin + ': ' + items.length + ' guías · ' + (reg.novedades.length ? reg.novedades.length + ' cambio(s): ' + reg.novedades.slice(0, 5).join(' · ') : 'sin cambios') };
    }
  }
  // 2) bajar lo pendiente (de este rango, y si reintentar: todo lo ⏳/❌ del año y del anterior)
  var res = GRE_bajarPendientes_(tk, t, lim);
  t.bajados = (t.bajados || 0) + res.ok; t.fallas = res.fallas;
  if (res.quedan) return { listo: false, trabajo: t };
  var anios = GRE_aniosDe_(t.ini, t.fin);
  return { listo: true, extra: anios.map(function (a) { return { tipo: 'reporte', ruc: t.ruc, anio: a }; }),
    texto: '✅ ' + nom + ' · ' + t.ini + ' a ' + t.fin + ': ' + t.n + ' guías en SUNAT · ' + t.bajados + ' archivos nuevos' + (res.fallas ? ' · ⏳ ' + res.fallas + ' por reintentar' : ' · nada pendiente') +
      (t.novedades && t.novedades.length ? ' · 🚫 ' + t.novedades.length + ' cambio(s) de estado' : '') +
      (t.incompletos && t.incompletos.length ? ' · ⚠️ días con más de 100 guías (SUNAT no da más): ' + t.incompletos.join(', ') : '') };
}

function GRE_aniosDe_(ini, fin) {
  var a = Number(ini.slice(0, 4)), b = Number(fin.slice(0, 4)), out = [];
  for (var x = a; x <= b; x++) out.push(String(x));
  return out;
}

/* ================================================================ SUNAT: ingreso SOL, lista, archivos */

/** Ingreso a SOL por formulario (sin navegador) y permiso de «Consulta de GRE». Cookies a mano: UrlFetchApp no las guarda. */
function GRE_tokenSol_(ruc, c) {
  var cache = CacheService.getUserCache(), k = 'GRE_TK_' + ruc, ya = cache.get(k);
  if (ya) return ya;
  var jar = {}, S = GRE_SOL_;
  var host = function (u) { return String(u).replace(/^https?:\/\//, '').split('/')[0]; };
  var guardar = function (u, r) {
    var h = r.getAllHeaders()['Set-Cookie'] || r.getAllHeaders()['set-cookie'];
    if (!h) return;
    (Array.isArray(h) ? h : [h]).forEach(function (x) {
      var kv = String(x).split(';')[0], i = kv.indexOf('='), dom = (String(x).match(/domain=\.?([^;]+)/i) || [])[1] || host(u);
      if (i > 0) { jar[dom] = jar[dom] || {}; jar[dom][kv.slice(0, i).trim()] = kv.slice(i + 1); }
    });
  };
  var cookies = function (u) {
    var h = host(u), out = [];
    Object.keys(jar).forEach(function (d) { if (h === d || h.slice(-(d.length + 1)) === '.' + d) Object.keys(jar[d]).forEach(function (n) { out.push(n + '=' + jar[d][n]); }); });
    return out.join('; ');
  };
  var pedir = function (u, payload, seguir) {
    var r;
    for (var i = 0; i < 8; i++) {
      var op = { method: payload ? 'post' : 'get', followRedirects: false, muteHttpExceptions: true, headers: { Cookie: cookies(u), 'User-Agent': GRE_UA_ } };
      if (payload) op.payload = payload;
      r = UrlFetchApp.fetch(u, op);
      guardar(u, r);
      var loc = r.getAllHeaders()['Location'] || r.getAllHeaders()['location'];
      if (!(r.getResponseCode() >= 300 && r.getResponseCode() < 400 && loc) || seguir === false) return r;
      u = /^https?:/.test(loc) ? loc : 'https://' + host(u) + loc; payload = null;
    }
    return r;
  };
  pedir(S.sec + '/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl=' + S.orig + '&state=' + S.state);
  var r = pedir(S.sec + '/j_security_check', { tipo: '2', dni: '', custom_ruc: ruc, j_username: SDIR_usuario_(ruc, c.u), j_password: c.c,
    captcha: '', originalUrl: S.orig, state: S.state });
  if (String(r.getContentText()).indexOf('Men') < 0) throw new Error('SOL no aceptó el ingreso (usuario o clave SOL)');
  pedir(S.menu, { action: 'prevApp' });
  var r2 = pedir(S.menu + '?action=execute&code=' + S.gre, null, false);
  var loc = String(r2.getAllHeaders()['Location'] || r2.getAllHeaders()['location'] || ''), m = loc.match(/token=([^&]+)/);
  if (!m) throw new Error('SOL no entregó el permiso de «Consulta de GRE»');
  var tk = decodeURIComponent(m[1]);
  try { cache.put(k, tk, 2700); } catch (e) {}   // dura 60 min: se reusa 45
  return tk;
}

function GRE_cab_(tk) { var h = JSON.parse(JSON.stringify(GRE_NAVEGADOR_)); h.Authorization = 'Bearer ' + tk; return h; }

/** Tramos de ≤30 días que no cruzan de mes (SUNAT rechaza más de 30 días: error 2026). */
function GRE_tramos_(ini, fin) {
  var out = [], d = new Date(ini + 'T12:00:00'), f = new Date(fin + 'T12:00:00'), fmt = function (x) { return Utilities.formatDate(x, 'America/Lima', 'yyyy-MM-dd'); };
  while (d <= f) {
    var finMes = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12), corte = d.getDate() <= 15 ? new Date(d.getFullYear(), d.getMonth(), 15, 12) : finMes;
    var b = corte < f ? corte : f;
    out.push([fmt(d), fmt(b)]);
    d = new Date(b.getTime() + 86400000);
  }
  return out;
}

/** Emitidas (nuestro RUC emisor) y recibidas (nuestro RUC receptor), Remitente y Transportista, en todo el rango.
 *  SUNAT no da más de 100 por pedido (error 2021): el tramo se parte en mitades hasta un día; un día se pide por franjas de
 *  horas (rangoHoras 1…8); una franja con más de 100, serie por serie; si aun así no se puede, aviso sin detener el resto. */
var GRE_INCOMPLETOS_ = [];
function GRE_listarTodo_(tk, ruc, ini, fin) {
  var todas = {}, h = GRE_cab_(tk);
  GRE_INCOMPLETOS_ = [];
  var tramo = function (cuales, tip, cod, a, b, serie, horas) {
    for (var pag = 1; pag < 50; pag++) {
      var q = { numRucEmisor: cuales === 'emitidas' ? ruc : '', numRucReceptor: cuales === 'recibidas' ? ruc : '', codCpe: cod, numSerie: serie || '', numCpe: '',
        fecEmisionIni: a, fecEmisionFin: b, codEstado: '', codSubEstado: '', rangoHoras: horas || '', page: String(pag), per_page: '100', tipBusqueda: tip };
      var url = GRE_API_ + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'), r = null;
      for (var i = 0; i < 3; i++) {
        r = UrlFetchApp.fetch(url, { headers: h, muteHttpExceptions: true });
        if (r.getResponseCode() === 200 || (r.getResponseCode() >= 400 && r.getResponseCode() < 500 && r.getResponseCode() !== 429)) break;
        Utilities.sleep(2000 * (i + 1));
      }
      var txt = String(r.getContentText());
      if (r.getResponseCode() === 422 && /"cod"\s*:\s*2021/.test(txt)) {
        if (a < b) {   // SUNAT no dice cuántas hay si pasan de 100: directo día por día (sin partir en mitades)
          var da = new Date(a + 'T12:00:00').getTime(), db = new Date(b + 'T12:00:00').getTime();
          for (var t = da; t <= db; t += 86400000) { var dia = Utilities.formatDate(new Date(t), 'America/Lima', 'yyyy-MM-dd'); tramo(cuales, tip, cod, dia, dia); }
          return;
        }
        if (!horas && !serie) { for (var hh = 1; hh <= 6; hh++) tramo(cuales, tip, cod, a, b, '', String(hh)); return; }   // franjas de horas (1…6)
        var series = {};
        if (!serie && cuales === 'emitidas') Object.keys(todas).forEach(function (k) { var x = todas[k]; if (x.codCpe === cod && String(x.rucEmisor) === ruc) series[x.numSerie] = 1; });
        Object.keys(series).sort().forEach(function (se) { tramo(cuales, tip, cod, a, b, se, horas); });
        if (serie || !Object.keys(series).length) GRE_INCOMPLETOS_.push(cuales + ' ' + cod + ' ' + a + ' franja ' + horas + (serie ? ' serie ' + serie : ''));
        return;
      }
      if (r.getResponseCode() === 422 && horas) return;   // franja que SUNAT no reconoce: no hay más
      if (r.getResponseCode() !== 200) throw new Error('SUNAT no dio la lista de guías ' + cuales + ' ' + cod + ' (HTTP ' + r.getResponseCode() + ' ' + txt.replace(/\d{6,}/g, '…').slice(0, 160) + ')');
      var items = (JSON.parse(txt).items || []);
      items.forEach(function (x) { todas[GRE_clave_(x)] = x; });
      if (items.length < 100) break;
    }
  };
  GRE_tramos_(ini, fin).forEach(function (tr) {
    [['emitidas', '2'], ['recibidas', '2']].forEach(function (s) {
      ['09', '31'].forEach(function (cod) { tramo(s[0], s[1], cod, tr[0], tr[1]); });
    });
  });
  if (GRE_INCOMPLETOS_.length) console.warn('Días con más de 100 guías: ' + GRE_INCOMPLETOS_.join(', '));
  return Object.keys(todas).map(function (k) { return todas[k]; });
}

function GRE_clave_(x) { return x.rucEmisor + '-' + x.codCpe + '-' + x.numSerie + '-' + x.numCpe; }

/** «16/11/2026 18:26» o «2026-11-16…» → Date. */
function GRE_fecha_(s) {
  s = String(s || '');
  var m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/) || null;
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0));
  m = s.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  return null;
}

function GRE_periodo_(x) { var d = GRE_fecha_(x.fecEmision); return d ? Utilities.formatDate(d, 'America/Lima', 'yyyyMM') : ''; }

/* ================================================================ Drive */

function GRE_sub_(padre, nombre) { var it = padre.getFoldersByName(nombre); return it.hasNext() ? it.next() : padre.createFolder(nombre); }

function GRE_raiz_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('GRE_RAIZ_ID');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(GRE_RAIZ_), r = it.hasNext() ? it.next() : DriveApp.createFolder(GRE_RAIZ_);
  p.setProperty('GRE_RAIZ_ID', r.getId());
  return r;
}

function GRE_carpetaEmpresa_(ruc) {
  var raiz = GRE_raiz_(), it = raiz.getFolders();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf(ruc) === 0) return f; }
  var n = GRE_nombre_(ruc);
  return raiz.createFolder(ruc + (n ? ' · ' + n : ''));
}

var GRE_CARPETAS_ = {};
function GRE_carpetaGuia_(ruc, periodo, cod, sentido) {
  var k = ruc + periodo + cod + sentido;
  if (GRE_CARPETAS_[k]) return GRE_CARPETAS_[k];
  var cache = CacheService.getScriptCache(), id = cache.get('GRE_C_' + k);
  if (id) { try { GRE_CARPETAS_[k] = DriveApp.getFolderById(id); return GRE_CARPETAS_[k]; } catch (e) {} }
  var mes = GRE_sub_(GRE_sub_(GRE_carpetaEmpresa_(ruc), periodo.slice(0, 4)), periodo);
  var f = GRE_sub_(mes, GRE_TIPOS_[cod] + ' · ' + (sentido === 'Emitida' ? 'Emitidas' : 'Recibidas'));
  try { cache.put('GRE_C_' + k, f.getId(), 21600); } catch (e2) {}
  GRE_CARPETAS_[k] = f;
  return f;
}

var GRE_NOMBRES_ = {};
function GRE_nombresCache_(carpeta) { var id = carpeta.getId(); return GRE_NOMBRES_[id] || (GRE_NOMBRES_[id] = GRE_nombresEn_(carpeta)); }

function GRE_nombresEn_(carpeta) {
  var out = {}, it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); out[f.getName()] = f; }
  return out;
}

/* ================================================================ reporte: libro, control */

var GRE_COLS_CONTROL_ = ['Clave', 'Periodo', 'Tipo GRE', 'Sentido', 'Numeración', 'RUC emisor', 'RUC receptor', 'Fecha emisión', 'Fecha constancia SUNAT',
  'Estado SUNAT', 'Detalle del estado', 'GRE por evento', 'XML', 'PDF', 'Intentos', 'Primera vez', 'Última revisión', 'Novedad', 'Enlace XML', 'Enlace PDF'];
var GRE_COLS_DET_ = ['Clave', 'Periodo', 'Sentido', 'Numeración', 'Fecha', 'Hora', 'Estado SUNAT', 'RUC emisor', 'Emisor', 'RUC destinatario', 'Destinatario',
  'RUC remitente', 'Remitente', 'Motivo', 'Detalle motivo', 'Modalidad', 'Inicio traslado', 'Peso bruto', 'Unidad', 'Bultos', 'Ubigeo partida', 'Punto de partida',
  'Ubigeo llegada', 'Punto de llegada', 'RUC transportista', 'Transportista', 'Registro MTC', 'Placas', 'Conductores', 'Pagador flete / indicadores',
  'Documentos relacionados', 'Nº ítems', 'Productos', 'Observaciones', '📄 XML', '📕 PDF'];

var GRE_LIBROS_ = {};
function GRE_libro_(ruc, anio) {
  var k = ruc + anio;
  if (GRE_LIBROS_[k]) return GRE_LIBROS_[k];
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('GRE_L_' + k), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); if (DriveApp.getFileById(id).isTrashed()) ss = null; } catch (e) { ss = null; } }
  if (!ss) {
    var emp = GRE_carpetaEmpresa_(ruc), nom = '📊 Guías ' + (GRE_nombre_(ruc) || ruc) + ' ' + anio, it = emp.getFilesByName(nom);
    if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
    else { ss = SpreadsheetApp.create(nom); DriveApp.getFileById(ss.getId()).moveTo(emp); }
    p.setProperty('GRE_L_' + k, ss.getId());
  }
  GRE_prepararLibro_(ss);
  GRE_LIBROS_[k] = ss;
  return ss;
}

function GRE_prepararLibro_(ss) {
  var hoja = function (nombre, cols, color) {
    var h = ss.getSheetByName(nombre);
    if (!h) {
      h = ss.insertSheet(nombre);
      if (cols) {
        h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground(color).setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
        h.setFrozenRows(1); h.setRowHeight(1, 36);
      }
    }
    return h;
  };
  hoja('📋 Panel', null); hoja('🏛 SUNAT', null);
  var r = hoja('🚚 Remitente', GRE_COLS_DET_, '#1565C0'), t = hoja('🚛 Transportista', GRE_COLS_DET_, '#6A1B9A'), c = hoja('✔ Control', GRE_COLS_CONTROL_, '#37474F');
  [r, t].forEach(function (h) { if (!h.isColumnHiddenByUser(1)) h.hideColumns(1); });
  if (!c.isColumnHiddenByUser(1)) c.hideColumns(1);
  var s1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
}

/** Control del libro en memoria: {hoja, filas: [[...]], idx: {clave: i}}. */
function GRE_control_(ss) {
  var h = ss.getSheetByName('✔ Control'), n = h.getLastRow() - 1, filas = n > 0 ? h.getRange(2, 1, n, GRE_COLS_CONTROL_.length).getValues() : [], idx = {};
  var form = n > 0 ? h.getRange(2, 19, n, 2).getFormulas() : [];
  filas.forEach(function (f, i) {
    idx[f[0]] = i;
    [18, 19].forEach(function (c, j) { var m = String(form[i][j] || '').match(/HYPERLINK\("([^"]+)"/i); if (m) f[c] = m[1]; });   // el enlace corto guarda la dirección dentro
  });
  return { hoja: h, filas: filas, idx: idx, n0: n };
}

function GRE_guardarControl_(ctl) {
  if (!ctl.filas.length) return;
  var h = ctl.hoja;
  h.getRange(2, 1, ctl.filas.length, GRE_COLS_CONTROL_.length).setValues(ctl.filas.map(function (f) {
    var g = f.slice();
    if (/^https?:/.test(String(g[18]))) g[18] = '=HYPERLINK("' + g[18] + '","📄 Ver XML")';   // enlace corto en vez de la dirección larga
    if (/^https?:/.test(String(g[19]))) g[19] = '=HYPERLINK("' + g[19] + '","📕 Ver PDF")';
    return g;
  }));
  GRE_filasParejas_(h, ctl.filas.length, GRE_COLS_CONTROL_.length);
  h.getRange(2, 8, ctl.filas.length, 2).setNumberFormat('dd/mm/yyyy hh:mm');
  h.getRange(2, 16, ctl.filas.length, 2).setNumberFormat('dd/mm/yyyy hh:mm');
}

/** Todas las filas de la misma altura: el texto largo no se reparte en varias líneas (se ve entero al tocar la celda). */
function GRE_filasParejas_(h, n, cols) {
  if (!n) return;
  try {
    h.getRange(2, 1, n, cols).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setVerticalAlignment('middle');
    h.setRowHeightsForced(2, n, 21);
  } catch (e) {}
}

/** Pone la lista de SUNAT en ✔ Control (nuevas como ⏳; cambios de estado como «Novedad»). */
function GRE_registrarLista_(ruc, items) {
  var porAnio = {}, novedades = [], ahora = new Date();
  items.forEach(function (x) { var p = GRE_periodo_(x); if (!p) return; (porAnio[p.slice(0, 4)] = porAnio[p.slice(0, 4)] || []).push(x); });
  Object.keys(porAnio).forEach(function (a) {
    var ctl = GRE_control_(GRE_libro_(ruc, a));
    porAnio[a].forEach(function (x) {
      var k = GRE_clave_(x), est = x.desEstado || '', sub = x.desSubEstado || '', i = ctl.idx[k];
      if (i == null) {
        ctl.idx[k] = ctl.filas.length;
        ctl.filas.push([k, GRE_periodo_(x), GRE_TIPOS_[x.codCpe] || x.codCpe, String(x.rucEmisor) === ruc ? 'Emitida' : 'Recibida', x.numSerie + '-' + x.numCpe,
          String(x.rucEmisor), String(x.rucReceptor || ''), GRE_fecha_(x.fecEmision) || '', GRE_fecha_(x.fecGenCdr) || '', est, sub, x.cantGreXEvento || 0,
          '⏳', '⏳', 0, ahora, ahora, /baja/i.test(est) ? '🚫 De baja' : '', '', '']);
      } else {
        var f = ctl.filas[i];
        if (String(f[9]) !== est || String(f[10]) !== sub) {
          var nov = (/baja|anul|revert/i.test(est + ' ' + sub) ? '🚫 ' : '🔄 ') + 'Pasó de «' + (f[9] || '?') + '» a «' + est + (sub ? ' / ' + sub : '') + '» el ' + Utilities.formatDate(ahora, 'America/Lima', 'dd/MM/yyyy');
          f[17] = nov; novedades.push(f[4] + ' ' + nov);
          f[9] = est; f[10] = sub;
        }
        f[16] = ahora; f[8] = GRE_fecha_(x.fecGenCdr) || f[8];
      }
    });
    GRE_guardarControl_(ctl);
  });
  return { novedades: novedades, anios: Object.keys(porAnio) };
}

/** Pedidos pendientes del rango (o todos los ⏳/❌ si reintentar), por libro. → [{ss, ctl, i, tip, clave}] */
function GRE_pendientes_(ruc, t) {
  var anios = GRE_aniosDe_(t.ini, t.fin);
  if (t.reintentar) { var ant = String(Number(anios[0]) - 1); if (anios.indexOf(ant) < 0) anios.unshift(ant); }
  var out = [], pIni = t.ini.replace(/-/g, '').slice(0, 6), pFin = t.fin.replace(/-/g, '').slice(0, 6);
  anios.forEach(function (a) {
    var id = PropertiesService.getScriptProperties().getProperty('GRE_L_' + ruc + a);
    if (!id && GRE_aniosDe_(t.ini, t.fin).indexOf(a) < 0) return;   // año anterior sin reporte: nada que reintentar
    var ss = GRE_libro_(ruc, a), ctl = GRE_control_(ss);
    ctl.filas.forEach(function (f, i) {
      var enRango = String(f[1]) >= pIni && String(f[1]) <= pFin;
      if (!enRango && !t.reintentar) return;
      [['xml', 12], ['pdf', 13]].forEach(function (p) {
        var v = String(f[p[1]]);
        var desde = /^🔄/.test(v) ? GRE_fecha_(v) : null, reservado = !!desde && Date.now() - desde.getTime() < 20 * 60000;   // otra corrida lo está bajando (reserva de 20 min)
        if ((v === '⏳' || /^❌/.test(v) || /^🔄/.test(v) || (v === '' && enRango)) && !reservado) out.push({ a: a, ctl: ctl, ss: ss, i: i, tip: p[0], clave: f[0] });
      });
    });
  });
  return out;
}

/** Baja XML y PDF pendientes, verifica cada archivo y anota el resultado en ✔ Control. */
function GRE_bajarPendientes_(tk, t, lim) {
  var ped = GRE_pendientes_(t.ruc, t), h = GRE_cab_(tk), cfg = GRE_cfg_(), lote = cfg.paralelo, ok = 0, ahora = new Date(), ctls = {};
  ped.forEach(function (p) { ctls[p.a] = p.ctl; });
  // lo que ya está en Drive (de otra corrida o del motor GitHub) se marca ✅ sin volver a bajarlo
  var faltan = [];
  ped.forEach(function (p) {
    var f = p.ctl.filas[p.i], sentido = f[3], cod = f[0].split('-')[1], car = GRE_carpetaGuia_(t.ruc, String(f[1]), cod, sentido);
    var nombres = GRE_nombresCache_(car), ya = nombres[p.clave + '.' + p.tip];
    p.car = car;
    if (ya && ya.getSize() > 0) { f[p.tip === 'xml' ? 12 : 13] = '✅'; f[p.tip === 'xml' ? 18 : 19] = ya.getUrl(); } else faltan.push(p);
  });
  var intentos = {};
  while (faltan.length && Date.now() < lim - 25000) {
    var grupo = faltan.splice(0, lote), resp = null;
    try {
      resp = UrlFetchApp.fetchAll(grupo.map(function (p) { return { url: GRE_API_ + '/' + p.clave + '/descarga/' + p.tip, headers: h, muteHttpExceptions: true }; }));
    } catch (e) {
      resp = grupo.map(function (p) { try { return UrlFetchApp.fetch(GRE_API_ + '/' + p.clave + '/descarga/' + p.tip, { headers: h, muteHttpExceptions: true }); } catch (e2) { return null; } });
    }
    var frenos = 0;
    grupo.forEach(function (p, k) {
      var r = resp[k], f = p.ctl.filas[p.i], col = p.tip === 'xml' ? 12 : 13, motivo = '';
      f[14] = Number(f[14] || 0) + 1; f[16] = ahora;
      try {
        var code = r ? r.getResponseCode() : 0;
        if (code === 200) {
          var b = Utilities.base64Decode(JSON.parse(r.getContentText())[p.tip] || ''), bien = false;
          if (p.tip === 'xml') {
            var s = Utilities.newBlob(b).getDataAsString('UTF-8').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'), num = p.clave.split('-').slice(2).join('-').replace(/-0*(\d+)$/, '-$1');
            var ides = (s.match(/<(?:\w+:)?ID(?:\s[^>]*)?>[^<]+<\//g) || []).map(function (x) { return x.replace(/^<[^>]+>|<\/$/g, '').trim().replace(/-0*(\d+)$/, '-$1').toUpperCase(); });
            bien = /DespatchAdvice/.test(s) && ides.indexOf(num.toUpperCase()) >= 0;
            if (!bien) motivo = 'el XML no corresponde a la guía';
          } else {
            bien = b.length > 100 && b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70;   // %PDF
            if (!bien) motivo = 'el PDF llegó dañado';
          }
          if (bien) {
            var arch = p.car.createFile(Utilities.newBlob(b, p.tip === 'xml' ? 'application/xml' : 'application/pdf', p.clave + '.' + p.tip));
            f[col] = '✅'; f[p.tip === 'xml' ? 18 : 19] = arch.getUrl(); ok++;
            return;
          }
        } else if (p.tip === 'xml' && /2101/.test(r.getContentText())) { f[col] = '📕 SUNAT no tiene XML'; return; }
        else { motivo = code ? 'HTTP ' + code : 'sin respuesta'; if (!code || code === 429 || code >= 500) frenos++; }
      } catch (e) { motivo = String(e.message || e).slice(0, 60); }
      intentos[p.clave + p.tip] = (intentos[p.clave + p.tip] || 0) + 1;
      if (intentos[p.clave + p.tip] < 3) faltan.push(p); else f[col] = '❌ ' + motivo;
    });
    if (frenos) { lote = Math.max(4, Math.floor(lote / 2)); Utilities.sleep(3000); }   // SUNAT frena: la mitad a la vez
  }
  var quedan = faltan.length;
  faltan.forEach(function (p) { var f = p.ctl.filas[p.i]; if (f[p.tip === 'xml' ? 12 : 13] === '') f[p.tip === 'xml' ? 12 : 13] = '⏳'; });
  Object.keys(ctls).forEach(function (a) { GRE_guardarControl_(ctls[a]); });
  var fallas = 0;
  Object.keys(ctls).forEach(function (a) { ctls[a].filas.forEach(function (f) { if (/^❌|^⏳/.test(String(f[12])) || /^❌|^⏳/.test(String(f[13]))) fallas++; }); });
  return { ok: ok, quedan: quedan, fallas: fallas };
}

/* ================================================================ reporte: datos del XML, SUNAT, Panel */

function GRE_trabajoReporte_(t, lim) {
  var pre = GRE_cfg_().reporteGithub ? GRE_leerPre_(t.ruc, t.anio) : { mapa: null, archivos: [] };
  var ss = GRE_libro_(t.ruc, t.anio), ctl = GRE_control_(ss), r = GRE_detalle_(ss, ctl, lim, t.completo, pre.mapa);
  pre.archivos.forEach(function (f) { try { f.setTrashed(true); } catch (e) {} });   // ya escritos en el reporte
  if (r.quedan) { t.completo = false; return { listo: false, trabajo: t }; }
  GRE_hojaSunat_(ss, ctl, t.ruc, t.anio);
  GRE_panel_(ss, ctl, t.ruc, t.anio);
  return { listo: true, texto: '📊 Reporte ' + (GRE_nombre_(t.ruc) || t.ruc) + ' ' + t.anio + ' al día (' + ctl.filas.length + ' guías)' };
}

// navegar el XML por nombre local (sin importar prefijos)
function GRE_x_(el, ruta) {
  var partes = ruta.split('/'), cur = [el];
  partes.forEach(function (p) {
    var sig = [];
    cur.forEach(function (c) { c.getChildren().forEach(function (h) { if (h.getName() === p) sig.push(h); }); });
    cur = sig;
  });
  return cur;
}
function GRE_t_(el, ruta) { var e = GRE_x_(el, ruta)[0]; return e ? String(e.getText() || '').replace(/&amp;/g, '&').trim() : ''; }
/** Texto del XML con su codificación (algunos emisores usan ISO-8859-1, no UTF-8). */
function GRE_textoXml_(blob) {   // muchos dicen «iso-8859-1» pero vienen en UTF-8: se prueba UTF-8 y, si sale dañado, Latin-1
  var u = blob.getDataAsString('UTF-8');
  return u.indexOf('\uFFFD') < 0 ? u : blob.getDataAsString('ISO-8859-1');
}
function GRE_a_(el, ruta, attr) { var e = GRE_x_(el, ruta)[0], a = e ? e.getAttribute(attr) : null; return a ? a.getValue() : ''; }
function GRE_dir_(el) { if (!el) return ''; return GRE_t_(el, 'AddressLine/Line') || GRE_t_(el, 'StreetName'); }

/** Una fila del reporte desde el XML de la guía. */
function GRE_leerXml_(s, f) {
  s = String(s).replace(/^\uFEFF?\s*<\?xml[^>]*\?>/, '');   // el texto ya está bien leído: sin la cabecera, el lector no lo vuelve a convertir (tildes)
  var raiz = XmlService.parse(s).getRootElement(), cod = GRE_t_(raiz, 'DespatchAdviceTypeCode');
  var parte = function (ruta) { var p = GRE_x_(raiz, ruta)[0]; return p ? [GRE_t_(p, 'PartyIdentification/ID'), GRE_t_(p, 'PartyLegalEntity/RegistrationName')] : ['', '']; };
  var em = parte('DespatchSupplierParty/Party'), de = parte('DeliveryCustomerParty/Party');
  var sh = GRE_x_(raiz, 'Shipment')[0], st = sh ? GRE_x_(sh, 'ShipmentStage') : [], del = sh ? GRE_x_(sh, 'Delivery')[0] : null;
  var rem = del ? GRE_x_(del, 'Despatch/DespatchParty')[0] : null;
  var remR = rem ? [GRE_t_(rem, 'PartyIdentification/ID'), GRE_t_(rem, 'PartyLegalEntity/RegistrationName')] : (cod === '09' ? em : ['', '']);
  var car = st.length ? GRE_x_(st[0], 'CarrierParty')[0] : null;
  var conductores = [], placas = [];
  st.forEach(function (s0) {
    GRE_x_(s0, 'DriverPerson').forEach(function (d) {
      conductores.push((GRE_t_(d, 'JobTitle') ? GRE_t_(d, 'JobTitle') + ': ' : '') + (GRE_t_(d, 'FirstName') + ' ' + GRE_t_(d, 'FamilyName')).trim() +
        ' · DNI ' + GRE_t_(d, 'ID') + (GRE_t_(d, 'IdentityDocumentReference/ID') ? ' · Lic. ' + GRE_t_(d, 'IdentityDocumentReference/ID') : ''));
    });
    GRE_x_(s0, 'TransportMeans/RoadTransport/LicensePlateID').forEach(function (p) { placas.push(p.getText()); });
  });
  if (sh) GRE_x_(sh, 'TransportHandlingUnit/TransportEquipment').forEach(function (te) {
    placas.push(GRE_t_(te, 'ID')); GRE_x_(te, 'AttachedTransportEquipment').forEach(function (a) { placas.push(GRE_t_(a, 'ID')); });
  });
  var ind = sh ? GRE_x_(sh, 'SpecialInstructions').map(function (e) { return String(e.getText()).replace(/^SUNAT_Envio_Indicador/, '').replace(/_/g, ' '); }) : [];
  var orig = parte('OriginatorCustomerParty/Party');
  if (orig[1] && /PagadorFlete/i.test(ind.join(' '))) ind.push('Pagador: ' + orig[1] + ' (' + orig[0] + ')');
  var docs = GRE_x_(raiz, 'AdditionalDocumentReference').map(function (d) { return (GRE_t_(d, 'DocumentType') || 'Doc ' + GRE_t_(d, 'DocumentTypeCode')) + ' ' + GRE_t_(d, 'ID') + (GRE_t_(d, 'IssuerParty/PartyIdentification/ID') ? ' (RUC ' + GRE_t_(d, 'IssuerParty/PartyIdentification/ID') + ')' : ''); });
  var lineas = GRE_x_(raiz, 'DespatchLine'), prods = lineas.slice(0, 5).map(function (l) {
    return GRE_t_(l, 'DeliveredQuantity') + ' ' + GRE_a_(l, 'DeliveredQuantity', 'unitCode') + ' ' + GRE_t_(l, 'Item/Description').slice(0, 80);
  });
  var mot = sh ? GRE_t_(sh, 'HandlingCode') : '', modal = st.length ? GRE_t_(st[0], 'TransportModeCode') : '';
  var notas = GRE_x_(raiz, 'Note').map(function (n) { return n.getText(); }).join(' · ');
  var d0 = GRE_t_(raiz, 'IssueDate');
  return [f[0], f[1], f[3], f[4], d0 ? new Date(d0 + 'T12:00:00') : '', GRE_t_(raiz, 'IssueTime'), f[9] + (f[10] ? ' / ' + f[10] : ''), em[0], em[1], de[0], de[1], remR[0], remR[1],
    mot ? mot + ' · ' + (GRE_MOTIVO_[mot] || '') : '', sh ? GRE_t_(sh, 'HandlingInstructions') : '', modal === '01' ? 'Público' : modal === '02' ? 'Privado' : modal,
    st.length && GRE_t_(st[0], 'TransitPeriod/StartDate') ? new Date(GRE_t_(st[0], 'TransitPeriod/StartDate') + 'T12:00:00') : '',
    sh ? Number(GRE_t_(sh, 'GrossWeightMeasure')) || '' : '', sh ? GRE_a_(sh, 'GrossWeightMeasure', 'unitCode') : '', sh ? GRE_t_(sh, 'TotalTransportHandlingUnitQuantity') : '',
    del ? GRE_t_(del, 'Despatch/DespatchAddress/ID') : '', del ? GRE_dir_(GRE_x_(del, 'Despatch/DespatchAddress')[0]) : '',
    del ? GRE_t_(del, 'DeliveryAddress/ID') : '', del ? GRE_dir_(GRE_x_(del, 'DeliveryAddress')[0]) : '',
    car ? GRE_t_(car, 'PartyIdentification/ID') : '', car ? GRE_t_(car, 'PartyLegalEntity/RegistrationName') : '', car ? GRE_t_(car, 'PartyLegalEntity/CompanyID') : '',
    placas.filter(Boolean).join(' · '), conductores.join(' | '), ind.join(' · '), docs.join(' · '), lineas.length, prods.join(' | ') + (lineas.length > 5 ? ' | …' : ''), notas,
    f[18] ? '=HYPERLINK("' + f[18] + '","📄 Ver XML")' : (String(f[12]).indexOf('📕') === 0 ? 'SUNAT no tiene XML' : ''),
    f[19] ? '=HYPERLINK("' + f[19] + '","📕 Ver PDF")' : ''];
}

/** Llena 🚚 Remitente y 🚛 Transportista con las guías que aún no están (o actualiza estado y enlaces). */
function GRE_detalle_(ss, ctl, lim, completo, pre) {
  var hojas = { Remitente: ss.getSheetByName('🚚 Remitente'), Transportista: ss.getSheetByName('🚛 Transportista') }, quedan = 0;
  Object.keys(hojas).forEach(function (tipo) {
    var h = hojas[tipo], n = h.getLastRow() - 1, ya = {}, filas = n > 0 ? h.getRange(2, 1, n, GRE_COLS_DET_.length).getFormulas() : [];
    var vals = n > 0 ? h.getRange(2, 1, n, GRE_COLS_DET_.length).getValues() : [];
    vals.forEach(function (v, i) { filas[i] = v.map(function (x, j) { return filas[i][j] || x; }); ya[v[0]] = i; });
    var nuevas = [];
    ctl.filas.forEach(function (f) {
      if (f[2] !== tipo) return;
      var i = ya[f[0]], est = f[9] + (f[10] ? ' / ' + f[10] : '');
      if (i != null && !completo) {   // ya está: solo estado y enlaces
        filas[i][6] = est;
        if (f[19] && !filas[i][35]) filas[i][35] = '=HYPERLINK("' + f[19] + '","📕 Ver PDF")';
        var danada = /Ã[\u0080-\u00BF]|\uFFFD|ï¿½/.test(filas[i].join(' '));   // tildes mal leídas: se vuelve a leer
        if (!danada && !(f[18] && !/HYPERLINK/i.test(String(filas[i][34])))) return;   // si llegó el XML, se vuelve a leer la fila
      }
      var fila = null, pd = pre && pre[f[0]];
      if (pd && pd.length >= 30) fila = GRE_filaPre_(pd, f);   // 📊 ya leído por GitHub: no se abre el XML
      else if (Date.now() > lim - 30000) { quedan++; return; }
      if (!fila && f[18]) {
        try { var id = String(f[18]).match(/[-\w]{25,}/)[0]; fila = GRE_leerXml_(GRE_textoXml_(DriveApp.getFileById(id).getBlob()), f); } catch (e) { fila = null; }
      }
      if (!fila) {   // sin XML (SUNAT no lo tiene o aún pendiente): fila con lo de la lista
        fila = GRE_COLS_DET_.map(function () { return ''; });
        fila[0] = f[0]; fila[1] = f[1]; fila[2] = f[3]; fila[3] = f[4]; fila[4] = f[7]; fila[6] = est; fila[7] = f[5]; fila[9] = f[6];
        fila[34] = String(f[12]).indexOf('📕') === 0 ? 'SUNAT no tiene XML' : (f[12] === '✅' ? '' : '⏳'); fila[35] = f[19] ? '=HYPERLINK("' + f[19] + '","📕 Ver PDF")' : '';
      }
      if (i != null) filas[i] = fila; else { ya[f[0]] = filas.length; filas.push(fila); nuevas.push(fila); }
    });
    if (!filas.length) return;
    filas.sort(function (a, b) { return (b[4] || 0) - (a[4] || 0); });
    filas = filas.map(function (f) { return f.map(function (v) { return typeof v === 'string' && v.charAt(0) !== '=' ? v.replace(/\s*[\r\n]+\s*/g, ' · ') : v; }); });   // textos en una línea
    h.getRange(2, 1, filas.length, GRE_COLS_DET_.length).setValues(filas);
    GRE_filasParejas_(h, filas.length, GRE_COLS_DET_.length);
    h.getRange(2, 5, filas.length, 1).setNumberFormat('dd/mm/yyyy'); h.getRange(2, 17, filas.length, 1).setNumberFormat('dd/mm/yyyy');
    if (!h.getFilter()) h.getRange(1, 1, h.getLastRow(), GRE_COLS_DET_.length).createFilter();
    // de baja en rojo
    var est = h.getRange(2, 7, filas.length, 1).getValues();
    h.getRange(2, 1, filas.length, GRE_COLS_DET_.length).setBackgrounds(est.map(function (e) { var c = /baja|anul|revert/i.test(e[0]) ? '#FFEBEE' : null; return GRE_COLS_DET_.map(function () { return c; }); }));
  });
  return { quedan: quedan };
}

/** 🏛 SUNAT: el mismo formato del «ConsultaGRE.xlsx» que baja la página de SUNAT (filtros arriba + lista). */
function GRE_hojaSunat_(ss, ctl, ruc, anio) {
  var h = ss.getSheetByName('🏛 SUNAT'); h.clear();
  var filas = ctl.filas.slice().sort(function (a, b) { return (a[7] || 0) - (b[7] || 0); });
  var cab = [['CONSULTA DE GRE', '', '', '', '', '', '', ''], ['Tipo de consulta:', 'GRE emitidas y GRE recibidas', '', '', '', '', '', ''],
    ['Tipo de búsqueda:', 'Masiva', '', '', '', '', '', ''], ['Tipo de GRE:', 'GRE - Remitente y GRE - Transportista', '', '', '', '', '', ''],
    ['Fecha inicio:', '01/01/' + anio, '', '', '', '', '', ''], ['Fecha fin:', '31/12/' + anio, '', '', '', '', '', ''],
    ['Ruc:', ruc + ' · ' + (GRE_nombre_(ruc) || ''), '', '', '', '', '', ''], ['', '', '', '', '', '', '', ''],
    ['RESULTADO DE LA CONSULTA DE GRE', '', '', '', '', '', '', ''],
    ['Tipo de GRE', 'Numeración de GRE', 'Ruc del emisor', 'Fecha y hora de emisión', 'Estado actual', 'Cantidad de GRE-por evento', 'Emitida / Recibida', 'Ruc del receptor']];
  h.getRange(1, 1, cab.length, 8).setValues(cab);
  h.getRange(1, 1).setFontWeight('bold').setFontSize(14); h.getRange(9, 1).setFontWeight('bold').setFontSize(12);
  h.getRange(10, 1, 1, 8).setFontWeight('bold').setBackground('#1F4E79').setFontColor('#ffffff');
  if (filas.length) {
    h.getRange(11, 1, filas.length, 8).setValues(filas.map(function (f) { return ['GRE - ' + f[2], f[4], f[5], f[7], f[9] + (f[10] ? ' / ' + f[10] : ''), f[11], f[3], f[6]]; }));
    h.getRange(11, 4, filas.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  }
  h.setColumnWidths(1, 8, 170);
}

/** 📋 Panel: por mes, cuántas guías de cada tipo y sentido, de baja, completas y pendientes. */
function GRE_panel_(ss, ctl, ruc, anio) {
  var h = ss.getSheetByName('📋 Panel'); h.clear();
  var meses = {}, tot = { re: 0, rr: 0, te: 0, tr: 0, baja: 0, comp: 0, pdf: 0, pend: 0 }, alertas = [];
  ctl.filas.forEach(function (f) {
    var m = meses[f[1]] = meses[f[1]] || { re: 0, rr: 0, te: 0, tr: 0, baja: 0, comp: 0, pdf: 0, pend: 0 };
    var k = (f[2] === 'Remitente' ? 'r' : 't') + (f[3] === 'Emitida' ? 'e' : 'r');
    m[k]++; tot[k]++;
    if (/baja|anul|revert/i.test(f[9] + ' ' + f[10])) { m.baja++; tot.baja++; }
    var x = String(f[12]), p = String(f[13]);
    if (x === '✅' && p === '✅') { m.comp++; tot.comp++; } else if (x.indexOf('📕') === 0 && p === '✅') { m.pdf++; tot.pdf++; } else { m.pend++; tot.pend++; }
    if (f[17] && /^🚫|^🔄/.test(String(f[17]))) alertas.push([f[4], f[2] + ' · ' + f[3], String(f[17])]);
  });
  var nom = GRE_nombre_(ruc) || ruc, total = ctl.filas.length;
  h.getRange(1, 1).setValue('🚚 Guías de remisión · ' + nom + ' · ' + anio).setFontSize(15).setFontWeight('bold');
  h.getRange(2, 1).setValue('RUC ' + ruc + ' · actualizado ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm') + ' · ' + total + ' guías · ' +
    (tot.pend ? '⏳ ' + tot.pend + ' con archivos pendientes' : '✅ todas con sus archivos') + (tot.baja ? ' · 🚫 ' + tot.baja + ' de baja' : '')).setFontColor('#555555');
  var cab = ['Mes', 'Remitente emitidas', 'Remitente recibidas', 'Transportista emitidas', 'Transportista recibidas', '🚫 De baja', '✅ Completas (XML+PDF)', '📕 Solo PDF (SUNAT no tiene XML)', '⏳ Pendientes'];
  var nm = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var filas = Object.keys(meses).sort().map(function (p) { var m = meses[p]; return [nm[Number(p.slice(4, 6))] + ' ' + p.slice(0, 4), m.re, m.rr, m.te, m.tr, m.baja, m.comp, m.pdf, m.pend]; });
  filas.push(['TOTAL', tot.re, tot.rr, tot.te, tot.tr, tot.baja, tot.comp, tot.pdf, tot.pend]);
  h.getRange(4, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#263238').setFontColor('#ffffff').setWrap(true);
  h.getRange(5, 1, filas.length, cab.length).setValues(filas);
  h.getRange(4 + filas.length, 1, 1, cab.length).setFontWeight('bold').setBackground('#ECEFF1');
  var fila = 6 + filas.length;
  h.getRange(fila, 1).setValue('Novedades de estado (anuladas o cambios)').setFontWeight('bold');
  if (alertas.length) h.getRange(fila + 1, 1, Math.min(alertas.length, 200), 3).setValues(alertas.slice(0, 200));
  else h.getRange(fila + 1, 1).setValue('Sin novedades.').setFontColor('#777777');
  h.setColumnWidth(1, 150); h.setColumnWidths(2, cab.length - 1, 120); h.setRowHeight(4, 42);
  ss.setActiveSheet(h); ss.moveActiveSheet(1);
}

/* ================================================================ puente con GitHub (motor GitHub) */

/** doPost accion 'gre' (con el secreto del webhook). paso: 'lista' | 'resultado'. */
function GRE_puente_(b) {
  var sec = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
  if (!sec || String(b.secreto || '') !== sec) return { ok: false, error: 'secreto incorrecto' };
  var ruc = String(b.ruc || '').replace(/\D/g, '');
  if (ruc.length !== 11) return { ok: false, error: 'falta RUC' };
  var t0 = Date.now();
  if (b.paso === 'lista') {   // GitHub leyó la lista de SUNAT: se anota y se le devuelve qué bajar y dónde guardarlo
    var reg = GRE_registrarLista_(ruc, b.items || []);
    if (b.modo === 'verificar') {
      GRE_encolar_(reg.anios.map(function (a) { return { tipo: 'reporte', ruc: ruc, anio: a }; })); GRE_trabajar(150000);
      GRE_ultima_('🚫 ' + (GRE_nombre_(ruc) || ruc) + ' · verificación (GitHub): ' + (b.items || []).length + ' guías · ' + (reg.novedades.length ? reg.novedades.length + ' cambio(s)' : 'sin cambios'));
      return { ok: true, novedades: reg.novedades.length, pedidos: [] };
    }
    var t = { ruc: ruc, ini: String(b.ini), fin: String(b.fin), reintentar: true }, ped = GRE_pendientes_(ruc, t), out = [], ctls = {};
    ped.forEach(function (p) {
      var f = p.ctl.filas[p.i], car = GRE_carpetaGuia_(ruc, String(f[1]), f[0].split('-')[1], f[3]);
      var nombres = GRE_nombresCache_(car), ya = nombres[p.clave + '.' + p.tip];
      if (ya && ya.getSize() > 0) { f[p.tip === 'xml' ? 12 : 13] = '✅'; f[p.tip === 'xml' ? 18 : 19] = ya.getUrl(); ctls[p.a] = p.ctl; return; }
      out.push({ clave: p.clave, tip: p.tip, carpeta: car.getId() });
      f[p.tip === 'xml' ? 12 : 13] = '🔄 bajando desde ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm'); ctls[p.a] = p.ctl;   // reservado: otra corrida a la vez no lo repite
    });
    Object.keys(ctls).forEach(function (a) { GRE_guardarControl_(ctls[a]); });
    return { ok: true, pedidos: out, drive: ScriptApp.getOAuthToken(), novedades: reg.novedades.length, s: Math.round((Date.now() - t0) / 1000),
      reporte_github: GRE_cfg_().reporteGithub };
  }
  if (b.paso === 'resultado') {   // GitHub ya subió los archivos a Drive: se anota cada uno y se arma el reporte
    var porClave = {};
    (b.resultados || []).forEach(function (r) { (porClave[r.clave] = porClave[r.clave] || []).push(r); });
    var tocados = {}, usarPre = GRE_cfg_().reporteGithub;
    GRE_aniosDe_(String(b.ini), String(b.fin)).concat([String(Number(String(b.ini).slice(0, 4)) - 1)]).forEach(function (a) {
      if (!PropertiesService.getScriptProperties().getProperty('GRE_L_' + ruc + a)) return;
      var ctl = GRE_control_(GRE_libro_(ruc, a)), cambio = false, pre = {};
      Object.keys(porClave).forEach(function (k) {
        var i = ctl.idx[k]; if (i == null) return;
        var f = ctl.filas[i];
        porClave[k].forEach(function (r) {
          if (usarPre && r.datos) pre[k] = r.datos;
          var col = r.tip === 'xml' ? 12 : 13;
          f[14] = Number(f[14] || 0) + (r.intentos || 1); f[16] = new Date();
          if (r.estado === 'ok') { f[col] = '✅'; f[r.tip === 'xml' ? 18 : 19] = 'https://drive.google.com/file/d/' + r.id + '/view'; }
          else if (r.estado === 'no_xml') f[col] = '📕 SUNAT no tiene XML';
          else f[col] = '❌ ' + String(r.motivo || 'falló').slice(0, 60);
        });
        cambio = true;
      });
      if (cambio) { GRE_guardarControl_(ctl); tocados[a] = 1; }
      if (Object.keys(pre).length) { try { GRE_guardarPre_(ruc, a, pre); } catch (e) { console.warn('reporte GitHub: ' + e.message); } }
    });
    GRE_encolar_(Object.keys(tocados).concat(GRE_aniosDe_(String(b.ini), String(b.fin))).filter(function (a, i, l) { return l.indexOf(a) === i; })
      .map(function (a) { return { tipo: 'reporte', ruc: ruc, anio: a }; }));
    if (b.ultimo === false) return { ok: true, reporte: 'sigue', s: Math.round((Date.now() - t0) / 1000) };   // parte intermedia: solo se anota
    var r = GRE_trabajar(150000);   // lo que no alcance sigue solo en 1 minuto
    var ok = b.okTotal != null ? b.okTotal : (b.resultados || []).filter(function (x) { return x.estado === 'ok'; }).length;
    var mal = b.malTotal != null ? b.malTotal : (b.resultados || []).filter(function (x) { return x.estado === 'error'; }).length;
    GRE_ultima_('✅ ' + (GRE_nombre_(ruc) || ruc) + ' · ' + b.ini + ' a ' + b.fin + ' (GitHub): ' + (b.total || 0) + ' guías en SUNAT · ' + ok + ' archivos nuevos' + (mal ? ' · ⏳ ' + mal + ' por reintentar' : ' · nada pendiente'));
    return { ok: true, reporte: r && (r.quedan || r.ocupado) ? 'sigue solo' : 'al día', s: Math.round((Date.now() - t0) / 1000) };
  }
  if (b.paso === 'faltan') {   // 📊 guías ya bajadas que aún no están en el reporte: GitHub lee sus XML y manda los datos
    if (!GRE_cfg_().reporteGithub) return { ok: true, xmls: [] };
    return { ok: true, xmls: GRE_faltanReporte_(ruc), drive: ScriptApp.getOAuthToken() };
  }
  if (b.paso === 'filas') {   // datos del reporte ya leídos por GitHub
    var porAnio = {};
    (b.filas || []).forEach(function (x) { if (x && x.clave && x.datos && x.anio) (porAnio[x.anio] = porAnio[x.anio] || {})[x.clave] = x.datos; });
    Object.keys(porAnio).forEach(function (a) { GRE_guardarPre_(ruc, a, porAnio[a]); });
    GRE_encolar_(Object.keys(porAnio).map(function (a) { return { tipo: 'reporte', ruc: ruc, anio: a }; }));
    var rt = b.ultimo ? GRE_trabajar(150000) : null;
    return { ok: true, reporte: rt && (rt.quedan || rt.ocupado) ? 'sigue solo' : 'al día' };
  }
  return { ok: false, error: 'paso desconocido' };
}

/* ================================================================ 📊 reporte armado por GitHub (alternativa) */

/** Los datos que GitHub leyó de los XML se guardan en archivos temporales («_reporte_github» de la empresa) hasta que
 *  el turno del reporte los escribe; luego van a la papelera. */
function GRE_carpetaPre_(ruc) { return GRE_sub_(GRE_carpetaEmpresa_(ruc), '_reporte_github'); }

function GRE_guardarPre_(ruc, anio, mapa) {
  GRE_carpetaPre_(ruc).createFile(anio + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6) + '.json', JSON.stringify(mapa), 'application/json');
}

function GRE_leerPre_(ruc, anio) {
  var mapa = {}, archivos = [], it = GRE_carpetaPre_(ruc).getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf(anio + '_') !== 0) continue;
    try { var m = JSON.parse(f.getBlob().getDataAsString('UTF-8')); Object.keys(m).forEach(function (k) { mapa[k] = m[k]; }); archivos.push(f); } catch (e) {}
  }
  return { mapa: mapa, archivos: archivos, n: archivos.length };
}

/** Fila del reporte desde los datos de GitHub (mismo orden que GRE_leerXml_). */
function GRE_filaPre_(d, f) {
  var fecha = function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? new Date(x + 'T12:00:00') : ''; };
  var fila = [f[0], f[1], f[3], f[4]].concat(d.slice(0, 30));
  fila[4] = fecha(d[0]); fila[6] = f[9] + (f[10] ? ' / ' + f[10] : '');
  var mot = String(d[9] || ''); fila[13] = mot ? mot + ' · ' + (GRE_MOTIVO_[mot] || '') : '';
  fila[16] = fecha(d[12]); fila[17] = Number(d[13]) || '';
  fila.push(f[18] ? '=HYPERLINK("' + f[18] + '","📄 Ver XML")' : (String(f[12]).indexOf('📕') === 0 ? 'SUNAT no tiene XML' : ''));
  fila.push(f[19] ? '=HYPERLINK("' + f[19] + '","📕 Ver PDF")' : '');
  return fila;
}

/** Guías con XML en Drive que aún no están (bien) en 🚚 Remitente / 🚛 Transportista → [{clave, id, anio}]. */
function GRE_faltanReporte_(ruc) {
  var out = [], p = PropertiesService.getScriptProperties().getProperties();
  Object.keys(p).filter(function (k) { return k.indexOf('GRE_L_' + ruc) === 0; }).forEach(function (k) {
    var anio = k.slice(('GRE_L_' + ruc).length), ss = GRE_libro_(ruc, anio), ctl = GRE_control_(ss), ya = {};
    ['🚚 Remitente', '🚛 Transportista'].forEach(function (nom) {
      var h = ss.getSheetByName(nom), n = h ? h.getLastRow() - 1 : 0;
      if (n < 1) return;
      var cl = h.getRange(2, 1, n, 1).getValues(), fx = h.getRange(2, 35, n, 1).getFormulas();
      cl.forEach(function (c, i) { if (/HYPERLINK/i.test(fx[i][0])) ya[String(c[0])] = 1; });
    });
    ctl.filas.forEach(function (f) {
      if (!f[18] || ya[f[0]]) return;
      var m = String(f[18]).match(/[-\w]{25,}/);
      if (m) out.push({ clave: f[0], id: m[0], anio: anio });
    });
  });
  return out;
}
