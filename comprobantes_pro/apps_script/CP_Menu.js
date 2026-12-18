/**
 * ⚡ Kontaflux — CP_Menu.js: lo que hace cada opción del menú (descargar, completar, abrir, exportar, validar,
 * opciones, automático, estado, deshacer).
 */

/* ============================================================ descargar */

function CP_menuDescargar() {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutputFromFile('CP_Descargar').setWidth(580).setHeight(680), '⬇️ Descargar');
}

function CP_dlgDatos() {
  var c = CP_cfg_(), per = Utilities.formatDate(new Date(), CP_.ZONA, 'yyyyMM');   // por defecto: el período actual
  return { ajustes: c.sireAjustes !== false, empresas: CP_empresas_(false).map(function (e) { return { ruc: e.ruc, nombre: e.nombre, activa: e.activa, cred: !!CP_cred_(e.ruc) }; }),
    desde: per.slice(0, 4) + '-' + per.slice(4), hasta: per.slice(0, 4) + '-' + per.slice(4), motor: c.motor, libros: c.libros, xml: c.xml, json: c.json, pdf: c.pdf, validar: c.validar };
}

function CP_dlgPedir(o) {
  var per = CP_periodos_(String(o.desde).replace('-', ''), String(o.hasta || o.desde).replace('-', ''));
  var op = o.opciones || {};
  var gc = { motor: o.motor, xml: !!op.xml, json: !!op.json, pdf: !!op.pdf, validar: !!op.validar };
  if (!op.solo_ajustes) gc.libros = op.libros || ['compra'];   // «solo buscar ajustes» no cambia los libros guardados
  if (o.ajustes != null) gc.sireAjustes = !!o.ajustes;          // ✏️ la misma opción de ⚙️ Opciones
  CP_guardarCfg_(gc);
  return CP_lanzar_({ rucs: o.rucs, periodos: per, opciones: op, motor: o.motor });
}

/** Lanza un pedido con el motor elegido. Si GitHub falla (token, caída), ofrece el motor Apps Script. */
function CP_lanzar_(p) {
  var meses = p.periodos.length === 1 ? p.periodos[0] : p.periodos[0] + ' a ' + p.periodos[p.periodos.length - 1];
  if (p.motor !== 'hoja') {
    try {
      CP_pedirGithub_(p);
      return '🚀 Pedido enviado a GitHub: ' + p.rucs.length + ' empresa(s), ' + meses + '.\nVa empresa por empresa, ~1 min por mes. ' +
        'El avance se ve en 🏢 Empresas («Último pedido») y el resultado en 📊 Panel y en el libro de cada empresa.';
    } catch (e) {
      if (!p.respaldo) return '❌ GitHub: ' + e.message + '\nPuede elegir el motor ⚙️ Apps Script en la misma ventana.';
    }
  }
  var sinClave = p.rucs.filter(function (r) { return !CP_cred_(r); });
  if (sinClave.length) return '❌ El motor Apps Script necesita las claves de ' + sinClave.length + ' empresa(s): ⚙️ Configuración → 🔑 Traer claves SUNAT desde GitHub.';
  var n = CP_encolar_(p);
  return '⚙️ En cola para el motor Apps Script: ' + n + ' tarea(s) (empresa y mes), ' + meses + '.\nTrabaja por tramos de 4,5 min en segundo plano; ' +
    'puede cerrar la hoja. Avance: 🩺 Estado y registro.';
}

function CP_menuMesAnterior() {
  var ui = SpreadsheetApp.getUi(), c = CP_cfg_(), rucs = CP_empresas_(true).map(function (e) { return e.ruc; }), per = CP_mesAtras_(1);
  if (ui.alert('⚡ Mes anterior', 'Descargar ' + per.slice(4) + '/' + per.slice(0, 4) + ' de ' + rucs.length + ' empresa(s) activa(s) con el motor ' +
    (c.motor === 'hoja' ? '⚙️ Apps Script' : '🚀 GitHub') + '?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  ui.alert(CP_lanzar_({ rucs: rucs, periodos: [per], opciones: { xml: c.xml, json: c.json, pdf: c.pdf, validar: c.validar, libros: c.libros }, motor: c.motor }));
}

/** Vuelve a pedir los meses del año del panel que tienen algo por completar (o con error). */
function CP_menuCompletar() {
  var ui = SpreadsheetApp.getUi(), c = CP_cfg_(), est = CP_estados_();
  var anio = String(CP_ss_().getSheetByName(CP_.H_PANEL) ? CP_ss_().getSheetByName(CP_.H_PANEL).getRange('C2').getValue() : '') || CP_mesAtras_(1).slice(0, 4);
  var porEmp = {};   // ruc|libro → meses
  Object.keys(est).forEach(function (k) {
    var x = est[k];
    if (String(x[2]).slice(0, 4) !== anio) return;
    var g = x[1] + '|' + (CP_estEsVenta_(k) ? 'venta' : 'compra');
    if ((+x[5] || 0) > 0 || String(x[19] || '')) (porEmp[g] = porEmp[g] || []).push(String(x[2]));
  });
  var grupos = Object.keys(porEmp);
  if (!grupos.length) { ui.alert('✅ En ' + anio + ' no hay nada por completar.'); return; }
  var txt = [];
  grupos.forEach(function (g) {
    var per = porEmp[g].sort(), p = g.split('|');
    txt.push((p[1] === 'venta' ? '💰 ' : '🛒 ') + CP_lanzar_({ rucs: [p[0]], periodos: CP_periodos_(per[0], per[per.length - 1]),
      opciones: { xml: c.xml, json: c.json, pdf: c.pdf, validar: c.validar, libros: [p[1]] }, motor: c.motor }).split('\n')[0]);
  });
  ui.alert('🔁 Completar ' + anio, txt.join('\n'), ui.ButtonSet.OK);
}

/* ============================================================ abrir / exportar */

function CP_elegirLibro_(titulo) {
  var ui = SpreadsheetApp.getUi(), emp = CP_empresas_(false);
  var lista = emp.map(function (e, i) { return (i + 1) + '. ' + e.nombre; }).join('\n');
  var r = ui.prompt(titulo, 'Escriba el número de la empresa y el año, por ejemplo «2 2026» (compras) o «2 2026 v» (ventas):\n\n' + lista, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var m = r.getResponseText().match(/(\d+)\s+(20\d{2})\s*(v)?/i);
  if (!m || !emp[+m[1] - 1]) { ui.alert('No entendí. Ejemplo: 2 2026  ·  ventas: 2 2026 v'); return null; }
  var lib = m[3] ? 'venta' : 'compra', e = emp[+m[1] - 1], libro = CP_libro_(e.ruc, m[2], false, lib);
  if (!libro) { ui.alert('Aún no hay libro de ' + (lib === 'venta' ? 'ventas' : 'compras') + ' de ' + e.nombre + ' en ' + m[2] + '.'); return null; }
  return { e: e, anio: m[2], libro: libro, lib: lib };
}

function CP_abrirUrl_(url, texto) {
  CP_html_('<div style="font:14px Arial;padding:14px"><a href="' + url + '" target="_blank" onclick="setTimeout(function(){google.script.host.close()},300)">' + CP_esc_(texto) +
    '</a></div><script>window.open("' + url + '","_blank");</script>', texto, 380, 90);
}

function CP_menuAbrirLibro() { var x = CP_elegirLibro_('📂 Abrir libro'); if (x) CP_abrirUrl_(x.libro.getUrl(), '📊 ' + x.libro.getName()); }
function CP_menuAbrirCarpeta() { var c = CP_raiz_(); CP_abrirUrl_(c.getUrl(), '📁 ' + c.getName()); }

function CP_menuExcel() {
  var x = CP_elegirLibro_('📤 Exportar a Excel');
  if (!x) return;
  CP_abrirUrl_('https://docs.google.com/spreadsheets/d/' + x.libro.getId() + '/export?format=xlsx', '📤 Descargar ' + x.libro.getName() + '.xlsx');
}

/* ============================================================ validar */

function CP_menuRevalidar() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('✔️ Revalidar en SUNAT', 'Mes a revalidar (AAAAMM), por ejemplo ' + CP_mesAtras_(1) + '. Se vuelve a consultar cada comprobante ' +
    '(existe, aceptado, anulado; RUC activo y habido) y la lista SSCO. Usa el motor elegido en ⬇️ Descargar (no vuelve a bajar archivos que ya están).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var per = r.getResponseText().replace(/\D/g, '');
  if (!/^\d{6}$/.test(per)) { ui.alert('Escriba el mes como AAAAMM.'); return; }
  var c = CP_cfg_();
  ui.alert(CP_lanzar_({ rucs: CP_empresas_(true).map(function (e) { return e.ruc; }), periodos: [per],
    opciones: { xml: c.xml, json: c.json, pdf: c.pdf, validar: true, libros: c.libros }, motor: c.motor }));
}

/** Baja el padrón SSCO de SUNAT y marca de nuevo la columna ⚠ SSCO de todos los libros (sin volver a bajar comprobantes). */
function CP_menuSsco() {
  var ss = CP_ss_();
  ss.toast('Bajando la lista SSCO de SUNAT…', CP_.TITULO, 10);
  var lista = CP_sscoBajar_(), n = 0, marcados = 0, est = CP_estados_(), libros = {};
  Object.keys(est).forEach(function (k) { if (est[k][17] && !CP_estEsVenta_(k)) libros[est[k][1] + '|' + String(est[k][2]).slice(0, 4)] = 1; });   // SSCO: solo compras
  Object.keys(libros).forEach(function (k) {
    var p = k.split('|'), libro = CP_libro_(p[0], p[1], false);
    if (!libro) return;
    var h = libro.getSheetByName('🧾 Comprobantes'), filas = h.getLastRow() - 1;
    if (filas < 1) return;
    var rg = h.getRange(2, CP_C_['RUC'] + 1, filas, 1).getValues(), out = rg.map(function (f) {
      var x = lista[String(f[0])];
      if (x) marcados++;
      return [x ? '⛔ SSCO · publicado ' + String(x.publicada || '').split('-').reverse().join('/') : '✅ No'];
    });
    h.getRange(2, CP_C_['⚠ SSCO'] + 1, filas, 1).setValues(out);
    CP_rehacerLibro_(p[0], p[1]);
    n++;
  });
  CP_log_('⚠️ SSCO', '', Object.keys(lista).length + ' en el padrón · ' + n + ' libro(s) revisados · ' + marcados + ' comprobante(s) de proveedores SSCO');
  CP_panel_();
  SpreadsheetApp.getUi().alert('⚠️ Lista SSCO: ' + Object.keys(lista).length + ' contribuyentes. Revisados ' + n + ' libro(s): ' + marcados + ' comprobante(s) de proveedores SSCO.');
}

/** Padrón SSCO (Excel público de SUNAT) → {ruc: {nombre, publicada}}. */
function CP_sscoBajar_() {
  var r = UrlFetchApp.fetch('https://www.sunat.gob.pe/padronesnotificaciones/ssco/sujesincapacidadOperativa.xlsx', { muteHttpExceptions: true,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36' } });
  if (r.getResponseCode() !== 200) throw new Error('SUNAT respondió ' + r.getResponseCode() + ' al bajar la lista SSCO');
  var partes = {};
  Utilities.unzip(r.getBlob().setContentType('application/zip')).forEach(function (b) { partes[b.getName()] = b; });
  var textos = [];
  if (partes['xl/sharedStrings.xml']) (partes['xl/sharedStrings.xml'].getDataAsString('UTF-8').match(/<si>[\s\S]*?<\/si>/g) || []).forEach(function (si) {
    textos.push((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join(''));
  });
  var out = {}, iPub = -1, iNom = -1;
  (partes['xl/worksheets/sheet1.xml'].getDataAsString('UTF-8').match(/<row[\s\S]*?<\/row>/g) || []).forEach(function (row, ri) {
    var f = {};
    (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach(function (c) {
      var ref = (c.match(/\br="([A-Z]+)\d+"/) || [])[1]; if (!ref) return;
      var t = (c.match(/\bt="(\w+)"/) || [])[1], v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      f[ref.charCodeAt(0) - 65 + (ref.length > 1 ? 26 * (ref.charCodeAt(0) - 64) : 0)] = t === 's' ? textos[+v] : v;
    });
    if (iPub < 0) {
      Object.keys(f).forEach(function (k) { var h = String(f[k] || '').toLowerCase(); if (/publicaci/.test(h)) iPub = +k; if (/raz.n social/.test(h)) iNom = +k; });
      return;
    }
    var ruc = String(f[0] || '').replace(/\.0+$/, '').replace(/\D/g, '');
    if (ruc.length !== 11) return;
    var pub = f[iPub], d = /^\d+(\.\d+)?$/.test(String(pub)) ? new Date(Date.UTC(1899, 11, 30) + Number(pub) * 864e5) : null;
    out[ruc] = { nombre: f[iNom] || '', publicada: d ? Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd') : String(pub || '') };
  });
  return out;
}

/* ============================================================ opciones, automático, estado, deshacer */

function CP_menuOpciones() {
  var c = CP_cfg_();
  var html = '<style>body{font:13px Arial;padding:8px}label{display:block;margin:7px 0}input[type=number]{width:70px;padding:5px}select{padding:5px}' +
    'button{margin-top:10px;padding:8px 14px;border:0;border-radius:6px;background:#1F3A5F;color:#fff}</style>' +
    '<label>Motor por defecto <select id=m><option value=github' + (c.motor !== 'hoja' ? ' selected' : '') + '>🚀 GitHub</option><option value=hoja' + (c.motor === 'hoja' ? ' selected' : '') + '>⚙️ Apps Script</option></select></label>' +
    '<label>Comprobantes a la vez (GitHub) <input type=number id=p min=4 max=32 value=' + c.paralelo + '></label>' +
    '<label>Descarga automática: hora <input type=number id=h min=0 max=23 value=' + c.autoHora + '></label>' +
    '<label>Mes anterior: bajarlo cada día hasta el día <input type=number id=g min=0 max=28 value=' + c.autoGracia + '> del mes siguiente · y repasarlo los días <input id=rp style="width:110px;padding:5px" value="' + CP_esc_(c.autoRepaso) + '"> <span style="color:#64748B">(ej. 14,25,ult · «ult» = último día)</span></label>' +
    '<label><input type=checkbox id=sv' + (c.sireVersiones ? ' checked' : '') + '> 🗂️ Guardar la propuesta y el registro aceptado del SIRE (y compararlos)</label>' +
    '<label><input type=checkbox id=na' + (c.noAnotados !== false ? ' checked' : '') + '> 🟡 Agregar las compras «No anotadas» del año (estuvieron en una propuesta y no quedaron en ningún aceptado)</label>' +
    '<label><input type=checkbox id=fh' + (c.fechasSinHora !== false ? ' checked' : '') + '> 📅 Fechas sin hora (el filtro «entre 01/11 y 30/11» incluye el día 30)</label>' +
    '<label><input type=checkbox id=mf' + (c.manoFucsia !== false ? ' checked' : '') + '> 🟣 Liquidación: pintar de fucsia (fondo) lo escrito a mano, también percepciones y retenciones</label>' +
    '<label><input type=checkbox id=aj' + (c.sireAjustes !== false ? ' checked' : '') + '> ✏️ Compras ya presentadas: bajar también ajustes posteriores, ajustes de periodos anteriores y el consolidado (respaldo en «_sire») y marcar las facturas con ajuste</label>' +
    '<label><input type=checkbox id=sl' + (c.sireLimpiar !== false ? ' checked' : '') + '> 🧹 «_sire» sin copias de más: la versión anterior va a la papelera si el archivo nuevo ya trae todas sus facturas</label>' +
    '<label><input type=checkbox id=us' + (c.comprasUsdSire !== false ? ' checked' : '') + '> 💱 Compras en dólares: tomar el total en soles tal como lo da el SIRE (sin volver a multiplicar por el tipo de cambio)</label>' +
    '<label><input type=checkbox id=sr' + (c.sinRepetidos !== false ? ' checked' : '') + '> 🛡 Sin repetidos: una sola fila por comprobante (queda la aceptada; la «No anotada» de otro mes se quita)</label>' +
    '<label><input type=checkbox id=lq' + (c.liquidacion ? ' checked' : '') + '> 🧮 Liquidación de IGV por empresa y año</label>' +
    '<label><input type=checkbox id=gr' + (c.grupo ? ' checked' : '') + '> 🗂️ Compras y ventas del grupo (al terminar cada empresa)</label>' +
    '<label><input type=checkbox id=dp' + (c.detPagada !== false ? ' checked' : '') + '> 🏦 Compras y ventas del grupo: columna ✔ «detracción pagada» con enlace a la constancia (lee la hoja Detracciones · Grupo)</label>' +
    '<button onclick="google.script.run.withSuccessHandler(function(){google.script.host.close()}).CP_dlgOpciones({motor:document.getElementById(\'m\').value,paralelo:+document.getElementById(\'p\').value,autoHora:+document.getElementById(\'h\').value,autoGracia:+document.getElementById(\'g\').value,autoRepaso:document.getElementById(\'rp\').value,sireVersiones:document.getElementById(\'sv\').checked,noAnotados:document.getElementById(\'na\').checked,comprasUsdSire:document.getElementById(\'us\').checked,sireLimpiar:document.getElementById(\'sl\').checked,sireAjustes:document.getElementById(\'aj\').checked,fechasSinHora:document.getElementById(\'fh\').checked,manoFucsia:document.getElementById(\'mf\').checked,sinRepetidos:document.getElementById(\'sr\').checked,liquidacion:document.getElementById(\'lq\').checked,grupo:document.getElementById(\'gr\').checked,detPagada:document.getElementById(\'dp\').checked})">Guardar</button>';
  CP_html_(html, '⚙️ Opciones', 520, 570);
}
function CP_dlgOpciones(o) {
  o.paralelo = Math.max(4, Math.min(32, o.paralelo || 24)); o.autoHora = Math.max(0, Math.min(23, o.autoHora || 7)); o.autoGracia = Math.max(0, Math.min(28, isNaN(+o.autoGracia) ? 7 : +o.autoGracia)); o.autoRepaso = String(o.autoRepaso || '').replace(/[^0-9a-zA-Z, ]/g, '').slice(0, 40);
  var c = CP_guardarCfg_(o);
  if (c.auto) CP_programarAuto_(true);
}

function CP_menuAuto() {
  var ui = SpreadsheetApp.getUi(), c = CP_cfg_();
  if (c.auto) {
    if (ui.alert('⏰ Descarga automática', 'Está ENCENDIDA: todos los días a las ' + c.autoHora + ':00 baja el mes en curso; el mes anterior también hasta el día ' + c.autoGracia + ' y los días ' + c.autoRepaso + '. ¿Apagarla?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    CP_guardarCfg_({ auto: false }); CP_programarAuto_(false); ui.alert('⏰ Apagada.'); return;
  }
  if (ui.alert('⏰ Descarga automática', 'Todos los días a las ' + c.autoHora + ':00 baja el mes en curso de las empresas activas; el mes anterior también del día 1 al ' + c.autoGracia + ' y en los días de repaso ' + c.autoRepaso + ' ' +
    '(cada bajada reemplaza el mes, no duplica), con el motor ' + (c.motor === 'hoja' ? '⚙️ Apps Script' : '🚀 GitHub (si falla, Apps Script)') + '. ¿Encenderla?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  CP_guardarCfg_({ auto: true }); CP_programarAuto_(true); ui.alert('⏰ Encendida.');
}

function CP_programarAuto_(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'CP_diario') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('CP_diario').timeBased().everyDays(1).atHour(CP_cfg_().autoHora).nearMinute(17).create();
}

/** ⏰ Descarga diaria (disparador): mes en curso + los anteriores configurados. Si GitHub falla, usa Apps Script. */
function CP_diario() {
  var c = CP_cfg_();
  if (!c.auto) return;
  var rucs = CP_empresas_(true).map(function (e) { return e.ruc; });
  if (!rucs.length) return;
  var pa = CP_periodosAuto_(new Date(), c);
  CP_props_().setProperty('CP_DIARIO_ULT', CP_hoy_());
  var t = CP_lanzar_({ rucs: rucs, periodos: pa.periodos, opciones: { xml: c.xml, json: c.json, pdf: c.pdf, validar: c.validar, libros: c.libros }, motor: c.motor, respaldo: true });
  CP_log_('⏰ Automático', rucs.length + ' empresa(s)', pa.periodos.join(' + ') + ' (' + pa.motivo + ') · ' + t.split('\n')[0]);
}

function CP_menuEstado() {
  var reg = CP_hojaReg_(), n = Math.min(15, reg.getLastRow() - 1), ult = n > 0 ? reg.getRange(2, 1, n, 4).getValues() : [];
  var cola = CP_json_('CP_COLA', []), c = CP_cfg_();
  var html = '<div style="font:13px Arial;padding:6px"><b>Motor:</b> ' + (c.motor === 'hoja' ? '⚙️ Apps Script' : '🚀 GitHub') + ' · <b>Automático:</b> ' + (c.auto ? 'encendido (' + c.autoHora + ':00)' : 'apagado') +
    '<br><b>Cola Apps Script:</b> ' + (cola.length ? cola.length + ' tarea(s): ' + cola.slice(0, 6).map(function (t) { return CP_esc_(CP_empresa_(t.ruc).nombre) + ' ' + t.periodo + ' (' + t.fase + ')'; }).join(' · ') : 'vacía') +
    '<br><br><b>Últimos movimientos</b><table style="border-collapse:collapse;font-size:12px;margin-top:4px">' + ult.map(function (f) {
      return '<tr><td style="padding:2px 8px 2px 0;color:#64748B;white-space:nowrap">' + CP_esc_(String(f[0]).slice(5, 16)) + '</td><td style="padding:2px 8px 2px 0">' + CP_esc_(f[1]) +
        '</td><td style="padding:2px 8px 2px 0">' + CP_esc_(f[2]) + '</td><td style="color:#334155">' + CP_esc_(String(f[3]).slice(0, 140)) + '</td></tr>';
    }).join('') + '</table></div>';
  CP_html_(html, '🩺 Estado y registro', 760, 480);
}

/** ↩️ Deshacer un mes: muestra lo que se va a borrar y pide confirmación (carpeta a la papelera 30 días + filas del libro). */
function CP_menuDeshacer() {
  var ui = SpreadsheetApp.getUi(), emp = CP_empresas_(false);
  var r = ui.prompt('↩️ Deshacer un mes', 'Número de empresa y mes AAAAMM, por ejemplo «2 202611» (compras) o «2 202611 v» (ventas):\n\n' + emp.map(function (e, i) { return (i + 1) + '. ' + e.nombre; }).join('\n'), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().match(/(\d+)\s+(20\d{4})\s*(v)?/i);
  if (!m || !emp[+m[1] - 1]) { ui.alert('No entendí. Ejemplo: 2 202611  ·  ventas: 2 202611 v'); return; }
  var lib = m[3] ? 'venta' : 'compra', nomLib = lib === 'venta' ? 'VENTAS' : 'COMPRAS';
  var e = emp[+m[1] - 1], per = m[2], anio = per.slice(0, 4), mesTxt = ('0' + (+per.slice(4))).slice(-2) + ' · ' + CP_.MESES[+per.slice(4)];
  var cAnio = CP_carpetaLibro_(e.ruc, anio, lib, false), carp = cAnio ? cAnio.getFoldersByName(mesTxt) : null;
  carp = carp && carp.hasNext() ? carp.next() : null;
  var nArch = 0;
  if (carp) { var it = carp.getFiles(); while (it.hasNext()) { it.next(); nArch++; } }
  var libro = CP_libro_(e.ruc, anio, false, lib);
  if (ui.alert('↩️ Confirmar', 'Se hará lo siguiente con ' + e.nombre + ' · ' + nomLib + ' ' + per + ':\n\n• Carpeta «' + mesTxt + '» (' + nArch + ' archivo(s) + _datos) → a la PAPELERA de Drive (se puede recuperar 30 días).\n' +
    '• Filas de ese mes en el libro «' + (libro ? libro.getName() : '—') + '» → se quitan y se rehacen los resúmenes.\n\n¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  if (carp) carp.setTrashed(true);
  if (libro) {
    var perTxt = anio + '-' + per.slice(4);
    var h = libro.getSheetByName('🧾 Comprobantes');
    var quedan = CP_leer_(h, CP_COLS_.length).filter(function (f) { return String(f[CP_C_['Período']]) !== perTxt; });
    CP_reponerLinks_(quedan);
    CP_volcar_(h, quedan, CP_COLS_.length);
    var hp = libro.getSheetByName('📦 Productos');
    CP_volcar_(hp, CP_leerProd_(hp).filter(function (f) { return String(f[CP_P_['Período']]) !== perTxt; }), CP_PCOLS_.length, CP_PCOLS_);
    CP_rehacerLibro_(e.ruc, anio, lib);
  }
  try {   // 🧮 la liquidación deja de contar ese mes
    var lq = CP_liqLibro_(e.ruc, anio, false);
    if (lq) CP_liqMes_({ ruc: e.ruc, periodo: per, libro: lib, comprobantes: [] });
  } catch (x) { console.warn('liquidación: ' + x.message); }
  var he = CP_hojaEst_(), fila = CP_estadoFila_(he, CP_estClave_(e.ruc, per, lib));
  if (fila) he.deleteRow(fila);
  CP_log_('↩️ Deshacer ' + nomLib.toLowerCase() + ' ' + per, e.nombre, nArch + ' archivo(s) a la papelera; filas quitadas del libro');
  CP_panel_();
  ui.alert('↩️ Listo.');
}
