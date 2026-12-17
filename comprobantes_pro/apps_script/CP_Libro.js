/**
 * ⚡ Kontaflux — CP_Libro.js: el libro de cada empresa y año: «📊 Compras AAAA · Empresa» (en la carpeta del año) y
 * «📊 Ventas AAAA · Empresa» (en la subcarpeta «Ventas» del año). Mismas pestañas; en ventas la columna es «Cliente».
 *
 *   📋 Resumen        un renglón por mes: cantidades, base, IGV, total, notas, detracciones, observados, SSCO.
 *   🧾 Comprobantes   un renglón por comprobante; 📦 Productos en UNA celda (separados con ┃ y en colores; al pasar el mouse,
 *                     la lista completa) · al final: N/C aplicadas, Neto, Detracción neta, ✔ Validez SUNAT y ⚠ SSCO.
 *   📦 Productos      un renglón por producto (cantidad, unidad, precios, valor en S/) — para filtrar y sumar.
 *   🏷 Por producto   como un almacén: cada producto con su cantidad y valor del año, precio promedio y último, proveedores.
 *   🔻 Notas          notas de crédito y débito con el comprobante que modifican y cómo queda.
 *   🏦 Detracciones   facturas con detracción: % , monto del comprobante y cómo queda restando las notas de crédito.
 * Cada mes se REEMPLAZA entero cuando llega de nuevo (nunca se duplica). Las pestañas de análisis se rehacen solas.
 */

var CP_COLS_ = [
  ['Fecha', 82, 'dd/mm/yyyy'], ['Tipo', 92], ['Serie-N°', 104], ['RUC', 96, '@'], ['Proveedor', 250], ['Mon.', 44], ['T.C.', 52, '0.000'],
  ['Base imponible', 100, '#,##0.00;[Red]-#,##0.00'], ['IGV', 86, '#,##0.00;[Red]-#,##0.00'], ['No gravado', 86, '#,##0.00;[Red]-#,##0.00'],
  ['Otros trib.', 76, '#,##0.00;[Red]-#,##0.00'], ['Total', 100, '#,##0.00;[Red]-#,##0.00'], ['Total S/', 104, '#,##0.00;[Red]-#,##0.00'],
  ['📦 Productos', 340], ['Ítems', 46, '0'], ['Vence', 82, 'dd/mm/yyyy'], ['Forma de pago', 104], ['Detracción (bien)', 170],
  ['Det. %', 54, '0.0#'], ['Det. S/', 80, '#,##0.00'], ['Doc. modificado', 130], ['📄 PDF', 62], ['🧾 XML', 62], ['Archivos', 130],
  ['N/C aplicadas S/', 104, '#,##0.00;[Red]-#,##0.00'], ['Neto S/', 104, '#,##0.00;[Red]-#,##0.00'], ['Det. neta S/', 92, '#,##0.00'],
  ['📋 Registro SIRE', 190], ['✔ Validez SUNAT', 200], ['⚠ SSCO', 150], ['🧾 Retención 3%', 240], ['Ret. 3% S/', 86, '#,##0.00;[Red]-#,##0.00;""'], ['Observaciones', 220], ['Período', 64, '@'],
  ['Clave', 60, '@'], ['Clave modificado', 60, '@'], ['Detalle productos', 60], ['Motivo', 60], ['ID PDF', 60, '@'], ['ID XML', 60, '@']
];
var CP_C_ = {};
CP_COLS_.forEach(function (c, i) { CP_C_[c[0]] = i; });
var CP_OCULTAS_ = ['Clave', 'Clave modificado', 'Detalle productos', 'Motivo', 'ID PDF', 'ID XML'];

var CP_PCOLS_ = [
  ['Fecha', 82, 'dd/mm/yyyy'], ['Tipo', 92], ['Serie-N°', 104], ['RUC', 96, '@'], ['Proveedor', 230], ['#', 34, '0'], ['Código', 90, '@'],
  ['Descripción', 330], ['U.M.', 80], ['Cantidad', 80, '#,##0.####'], ['V. unit.', 84, '#,##0.00####'], ['P. unit. c/IGV', 90, '#,##0.00####'],
  ['Valor venta', 96, '#,##0.00;[Red]-#,##0.00'], ['Tipo IGV', 120], ['IGV', 84, '#,##0.00;[Red]-#,##0.00'], ['Total', 100, '#,##0.00;[Red]-#,##0.00'],
  ['Mon.', 44], ['Valor S/', 100, '#,##0.00;[Red]-#,##0.00'], ['Período', 64, '@'], ['Clave', 60, '@']
];
var CP_P_ = {};
CP_PCOLS_.forEach(function (c, i) { CP_P_[c[0]] = i; });

/**
 * Lee 📦 Productos en el orden actual de columnas. Si el libro tiene el formato anterior (sin Tipo IGV / IGV / Total),
 * lo pasa al nuevo, y a las filas que no tienen IGV se les calcula: Total = cantidad × precio con IGV; IGV = Total − Valor
 * venta (tipo «calculado»). Escribe la pestaña solo si cambió algo.
 */
function CP_leerProd_(hp) {
  var nc = hp.getLastColumn(), P = CP_P_;
  if (nc < 1 || hp.getLastRow() < 1) return [];
  var enc = hp.getRange(1, 1, 1, nc).getValues()[0].map(String), nombres = CP_PCOLS_.map(function (c) { return c[0]; });
  var cliente = enc.indexOf('Cliente') >= 0;
  var viejo = enc.length !== nombres.length || nombres.some(function (n, i) { return enc[i] !== n && !(n === 'Proveedor' && enc[i] === 'Cliente'); });
  var filas = CP_leer_(hp, nc);
  if (viejo) {
    var pos = nombres.map(function (n) { var i = enc.indexOf(n); if (i < 0 && n === 'Proveedor') i = enc.indexOf('Cliente'); return i; });
    filas = filas.map(function (f) { return pos.map(function (i) { return i >= 0 ? f[i] : ''; }); });
  }
  var llenas = 0, r2 = function (x) { return Math.round(x * 100) / 100; };
  filas.forEach(function (f) {
    if (f[P['IGV']] !== '' || f[P['Valor venta']] === '' || f[P['Cantidad']] === '' || f[P['P. unit. c/IGV']] === '') return;
    var v = Number(f[P['Valor venta']]), tot = r2(Math.abs(Number(f[P['Cantidad']])) * Number(f[P['P. unit. c/IGV']])) * (v < 0 ? -1 : 1);
    var igv = r2(tot - v);
    if (Math.abs(igv) < 0.01) igv = 0;
    f[P['IGV']] = igv; f[P['Total']] = tot; f[P['Tipo IGV']] = igv ? '10 · Gravado (calculado)' : 'Sin IGV';
    llenas++;
  });
  if (viejo) {
    hp.showColumns(1, hp.getMaxColumns());
    CP_hojaDatos_(hp, CP_PCOLS_);
    if (cliente) hp.getRange(1, P['Proveedor'] + 1).setValue('Cliente');
  }
  if (viejo || llenas) CP_volcar_(hp, filas, CP_PCOLS_.length, CP_PCOLS_);
  return filas;
}

var CP_TIPO_ = { '01': 'Factura', '03': 'Boleta', '04': 'Liquidación', '07': 'N. crédito', '08': 'N. débito', '14': 'Serv. público',
  '02': 'Rec. honorarios', '12': 'Ticket', '50': 'DUA', '00': 'Otro' };
var CP_EST_CP_ = { '0': '❌ NO EXISTE en SUNAT', '1': '✅ Aceptado', '2': '❌ ANULADO (baja)', '3': '✅ Autorizado', '4': '❌ NO AUTORIZADO' };
var CP_EST_RUC_ = { '00': '', '01': 'RUC baja provisional', '02': 'RUC baja prov. de oficio', '03': 'RUC suspensión temporal',
  '10': 'RUC BAJA DEFINITIVA', '11': 'RUC BAJA DE OFICIO', '22': 'RUC inhabilitado' };
var CP_DOMI_ = { '00': '', '09': 'domicilio pendiente', '11': 'domicilio por verificar', '12': 'NO HABIDO', '20': 'NO HALLADO' };

/* ============================================================ el libro */

/** Libro que se está armando (compra | venta): cambia los títulos «Proveedor» ↔ «Cliente» de las pestañas de análisis. */
var CP_VENTA_ = false;
function CP_lib_(l) { return l === 'venta' ? 'venta' : 'compra'; }
function CP_quien_() { return CP_VENTA_ ? 'Cliente' : 'Proveedor'; }

/** ¿La carpeta del año tiene meses de compras sueltos (orden antiguo, sin la subcarpeta «Compras»)? */
function CP_mesesSueltos_(c) {
  var out = [], it = c.getFolders();
  while (it.hasNext()) { var f = it.next(); if (/^\d\d · /.test(f.getName())) out.push(f); }
  return out;
}

/**
 * Carpeta de un libro: año → «Compras» o año → «Ventas». Si el año aún tiene los meses de compras sueltos (orden antiguo)
 * y no tiene «Compras», se sigue usando el año hasta ordenarlo con ⚙️ → 📁 Ordenar compras (así no quedan partidos).
 */
function CP_carpetaLibro_(ruc, anio, lib, crear) {
  var emp = CP_carpetaEmpresa_(ruc), c;
  if (crear) c = CP_sub_(emp, String(anio));
  else { var it = emp.getFoldersByName(String(anio)); c = it.hasNext() ? it.next() : null; }
  if (!c) return null;
  var nombre = CP_lib_(lib) === 'venta' ? 'Ventas' : 'Compras';
  var iv = c.getFoldersByName(nombre);
  if (iv.hasNext()) return iv.next();
  if (nombre === 'Compras' && CP_mesesSueltos_(c).length) return c;   // orden antiguo
  return crear ? c.createFolder(nombre) : null;
}

/* ============================================================ 📁 ordenar compras en «Compras» */

/** Lo que falta ordenar: por empresa y año, los meses sueltos y el libro de compras. */
function CP_porOrdenar_() {
  var out = [];
  CP_empresas_(false).forEach(function (e) {
    var emp;
    try { emp = CP_carpetaEmpresa_(e.ruc); } catch (x) { return; }
    var ia = emp.getFolders();
    while (ia.hasNext()) {
      var a = ia.next();
      if (!/^20\d\d$/.test(a.getName())) continue;
      var meses = CP_mesesSueltos_(a), libros = [], il = a.getFiles();
      while (il.hasNext()) { var f = il.next(); if (/^📊 Compras /.test(f.getName())) libros.push(f); }
      if (meses.length || libros.length) out.push({ empresa: e.nombre, anio: a, meses: meses, libros: libros });
    }
  });
  return out;
}

function CP_menuOrdenarCompras() {
  var ui = SpreadsheetApp.getUi(), lista = CP_porOrdenar_();
  if (!lista.length) { ui.alert('📁 Ordenar compras', 'Ya está todo ordenado: las compras de cada empresa están en año → «Compras» → mes.', ui.ButtonSet.OK); return; }
  var txt = lista.map(function (x) {
    return '• ' + x.empresa + ' · ' + x.anio.getName() + ': ' + x.meses.map(function (m) { return m.getName(); }).sort().join(', ') +
      (x.libros.length ? (x.meses.length ? ' + ' : '') + 'libro de compras' : '');
  }).join('\n');
  if (ui.alert('📁 Ordenar compras', 'Se MOVERÁN (no se borra nada; los enlaces de los libros siguen funcionando) a la subcarpeta «Compras» de cada año, igual que «Ventas»:\n\n' +
    txt + '\n\n¿Mover?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var hecho = [], avisos = [];
  lista.forEach(function (x) {
    var dest = CP_sub_(x.anio, 'Compras');
    x.meses.concat(x.libros).forEach(function (f) {
      if (dest.getFoldersByName(f.getName()).hasNext()) { avisos.push(x.empresa + ' · ' + x.anio.getName() + ' · ' + f.getName() + ' (ya había una con ese nombre en «Compras»: quedó donde estaba)'); return; }
      f.moveTo(dest);
      hecho.push({ id: f.getId(), de: x.anio.getId() });
    });
  });
  CP_props_().setProperty('CP_ORDEN_ULT', JSON.stringify({ t: new Date().toISOString(), m: hecho }).slice(0, 8500));
  try { CP_log_('📁 Ordenar compras', '', hecho.length + ' carpeta(s)/libro(s) movidos a «Compras»'); } catch (e) {}
  ui.alert('📁 Ordenar compras', '✅ ' + hecho.length + ' movido(s) a «Compras».' + (avisos.length ? '\n\n⚠️ ' + avisos.join('\n⚠️ ') : '') +
    '\n\nPara volver como estaba: ⚙️ Configuración → ↩️ Deshacer el último orden de carpetas.', ui.ButtonSet.OK);
}

function CP_menuDeshacerOrden() {
  var ui = SpreadsheetApp.getUi(), u = JSON.parse(CP_prop_('CP_ORDEN_ULT') || 'null');
  if (!u || !u.m || !u.m.length) { ui.alert('No hay un orden de carpetas para deshacer.'); return; }
  if (ui.alert('↩️ Deshacer orden', 'Se devolverán ' + u.m.length + ' carpeta(s)/libro(s) a la carpeta del año (como estaban antes del ' + u.t.slice(0, 10) + '). ¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var n = 0;
  u.m.forEach(function (x) {
    try { var dest = DriveApp.getFolderById(x.de), f; try { f = DriveApp.getFolderById(x.id); } catch (e) { f = DriveApp.getFileById(x.id); } f.moveTo(dest); n++; } catch (e) {}
  });
  CP_props_().deleteProperty('CP_ORDEN_ULT');
  ui.alert('↩️ ' + n + ' devuelto(s) a su lugar.');
}

function CP_libro_(ruc, anio, crear, lib) {
  var venta = CP_lib_(lib) === 'venta';
  var k = (venta ? 'CP_LIBROV_' : 'CP_LIBRO_') + ruc + '_' + anio, id = CP_prop_(k);
  if (id) {
    try { var ss = SpreadsheetApp.openById(id); if (!DriveApp.getFileById(id).isTrashed()) { try { CP_compAlDia_(ss); } catch (e) { console.warn('columnas: ' + e.message); } return ss; } } catch (e) {}
  }
  if (!crear) return null;
  var nombre = (venta ? '📊 Ventas ' : '📊 Compras ') + anio + ' · ' + (CP_empresa_(ruc).nombre || ruc);
  var carpeta = CP_carpetaLibro_(ruc, anio, lib, true);
  var it = carpeta.getFilesByName(nombre);
  var libro = it.hasNext() ? SpreadsheetApp.open(it.next()) : null;
  if (!libro) {
    libro = SpreadsheetApp.create(nombre);
    DriveApp.getFileById(libro.getId()).moveTo(carpeta);
    CP_prepararLibro_(libro);
    if (venta) {
      libro.getSheetByName('🧾 Comprobantes').getRange(1, CP_C_['Proveedor'] + 1).setValue('Cliente');
      libro.getSheetByName('📦 Productos').getRange(1, 5).setValue('Cliente');
    }
  }
  CP_props_().setProperty(k, libro.getId());
  try { CP_compAlDia_(libro); } catch (e) { console.warn('columnas: ' + e.message); }
  return libro;
}

function CP_prepararLibro_(libro) {
  libro.setSpreadsheetTimeZone(CP_.ZONA);
  libro.setSpreadsheetLocale('es_PE');
  var hojas = [['📋 Resumen'], ['🧾 Comprobantes', CP_COLS_], ['📦 Productos', CP_PCOLS_], ['🏷 Por producto'], ['🔻 Notas'], ['🏦 Detracciones']];
  var primera = libro.getSheets()[0];
  hojas.forEach(function (x, i) {
    var h = i === 0 ? primera.setName(x[0]) : libro.insertSheet(x[0]);
    if (x[1]) CP_hojaDatos_(h, x[1]);
  });
  CP_reglasComp_(libro.getSheetByName('🧾 Comprobantes'));
}

/** Colores de 🧾 Comprobantes (registro SIRE, validez, SSCO, archivos). */
function CP_reglasComp_(h) {
  var n = h.getMaxRows();
  var col = function (nombre) { return h.getRange(2, CP_C_[nombre] + 1, Math.max(1, n - 1), 1); };
  var R = col('📋 Registro SIRE');
  var reglas = [
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🟡').setBackground('#FEF9C3').setFontColor('#854D0E').setRanges([R]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🔵').setBackground('#DBEAFE').setFontColor('#1E40AF').setRanges([R]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⚠').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([R]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('·').setBackground('#EDE9FE').setFontColor('#5B21B6').setRanges([R]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✅').setBackground('#DCFCE7').setFontColor('#166534').setRanges([R]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('❌').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([col('✔ Validez SUNAT')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('⚠').setBackground('#FEF3C7').setRanges([col('✔ Validez SUNAT')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('⛔').setBackground('#FEE2E2').setFontColor('#991B1B').setBold(true).setRanges([col('⚠ SSCO')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('📕').setBackground('#FEF3C7').setRanges([col('Archivos')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('❌').setBackground('#FEE2E2').setRanges([col('Archivos')]).build()
  ];
  h.setConditionalFormatRules(reglas);
}

/**
 * Si 🧾 Comprobantes tiene el orden de columnas anterior (p. ej. sin «📋 Registro SIRE»), lo pasa al nuevo leyendo por
 * título de columna: no se pierde nada; la columna nueva queda vacía hasta la próxima descarga de ese mes.
 */
function CP_compAlDia_(libro) {
  var h = libro.getSheetByName('🧾 Comprobantes');
  if (!h) return;
  var nc = h.getLastColumn(), tit = h.getRange(1, 1, 1, Math.max(1, nc)).getValues()[0].map(String);
  var nuevos = CP_COLS_.map(function (c) { return c[0]; });
  if (tit.length === nuevos.length && tit.every(function (t, i) { return t === nuevos[i] || (i === CP_C_['Proveedor'] && t === 'Cliente'); })) return;
  var pos = {};
  tit.forEach(function (t, i) { pos[t === 'Cliente' ? 'Proveedor' : t] = i; });
  var cliente = tit.indexOf('Cliente') >= 0;
  var n = h.getLastRow() - 1, datos = n > 0 ? h.getRange(2, 1, n, nc).getValues() : [];
  var filas = datos.filter(function (f) { return f.some(function (x) { return x !== ''; }); }).map(function (f) {
    return nuevos.map(function (t) { return pos[t] === undefined ? '' : f[pos[t]]; });
  });
  if (h.getFilter()) h.getFilter().remove();
  h.showColumns(1, h.getMaxColumns());
  CP_recortar_(h, filas.length + 1, nuevos.length);
  CP_encabezado_(h, nuevos, CP_COLS_.map(function (c) { return c[1]; }));
  if (cliente) h.getRange(1, CP_C_['Proveedor'] + 1).setValue('Cliente');
  CP_COLS_.forEach(function (c, i) { if (CP_OCULTAS_.indexOf(c[0]) >= 0) h.hideColumns(i + 1); });
  CP_reponerLinks_(filas);
  CP_volcar_(h, filas, nuevos.length);
  CP_productosCelda_(h, filas);
  CP_reglasComp_(h);
}

/** Pestaña de datos: encabezado, anchos, formatos, columnas ocultas, filas parejas con color alterno. */
function CP_hojaDatos_(h, cols) {
  CP_encabezado_(h, cols.map(function (c) { return c[0]; }), cols.map(function (c) { return c[1]; }));
  CP_recortar_(h, 1, cols.length);
  h.setFrozenColumns(3);
  cols.forEach(function (c, i) { if (CP_OCULTAS_.indexOf(c[0]) >= 0 && cols === CP_COLS_) h.hideColumns(i + 1); });
  if (cols === CP_PCOLS_) h.hideColumns(cols.length);
}

/* ============================================================ escribir un mes (lo que llega del robot o del motor Apps Script) */

/** paq: {ruc, periodo, comprobantes:[…], ssco_revisado, motor} → reemplaza ese mes en el libro y rehace todo. */
function CP_escribirMes_(paq) {
  var t0 = Date.now(), ruc = paq.ruc, periodo = String(paq.periodo), anio = periodo.slice(0, 4), lib = CP_lib_(paq.libro);
  CP_VENTA_ = lib === 'venta';
  var libro = CP_libro_(ruc, anio, true, lib);
  var per = periodo.slice(0, 4) + '-' + periodo.slice(4);
  var vistos = {}, regs0 = (paq.comprobantes || []).filter(function (r) {   // 🛡 el mismo comprobante dos veces en el paquete: va una vez
    if (CP_cfg_().sinRepetidos === false || !r.clave) return true;
    var k = String(r.clave), ya = vistos[k];
    if (ya && !(/^🟡/.test(String(ya.sire_estado || '')) && !/^🟡/.test(String(r.sire_estado || '')))) return false;
    if (ya) ya._fuera = true;
    vistos[k] = r; return true;
  }).filter(function (r) { return !r._fuera; });
  var regs = regs0.slice().sort(function (a, b) { return (a.fecha + a.serie + ('000000000' + a.numero).slice(-9)) < (b.fecha + b.serie + ('000000000' + b.numero).slice(-9)) ? -1 : 1; });

  // 🧾 Comprobantes
  var h = libro.getSheetByName('🧾 Comprobantes'), nc = CP_COLS_.length;
  var viejas = CP_leer_(h, nc).filter(function (f) { return String(f[CP_C_['Período']]) !== per; });
  var nuevas = regs.map(function (r) { return CP_fila_(r, per, paq); });
  var todas = viejas.concat(nuevas).sort(CP_orden_);
  var sr = CP_sinRepetidos_(todas); todas = sr.filas;   // 🛡 una sola fila por comprobante
  if (sr.n) CP_log_('🛡 Sin repetidos', CP_empresa_(ruc).nombre, periodo + ': ' + sr.n + ' fila(s) repetida(s) quitada(s) (queda la aceptada / la más reciente)');
  CP_reponerLinks_(todas);
  CP_derivados_(todas, CP_notasDe_(ruc, +anio + 1, lib));
  try { CP_retencion_(todas, ruc, lib); } catch (eR) { console.warn('Retención 3%: ' + eR.message); }   // 🧾 CP_Retencion.js
  CP_volcar_(h, todas, nc);
  CP_productosCelda_(h, todas);

  // 📦 Productos
  var hp = libro.getSheetByName('📦 Productos'), np = CP_PCOLS_.length;
  var pv = CP_leerProd_(hp).filter(function (f) { return String(f[CP_P_['Período']]) !== per; });
  var pn = [];
  regs.forEach(function (r) {
    (r.productos || []).forEach(function (p) {
      var tc = r.moneda === 'PEN' ? 1 : (Number(r.tc) || 1);
      pn.push([CP_fecha_(r.fecha), CP_tipoTxt_(r.tipo), r.serie + '-' + r.numero, r.ruc, r.nombre, p.n, p.cod || '', p.desc || '', p.um || '',
        p.cant == null ? '' : p.cant, p.vu == null ? '' : p.vu, p.pu == null ? '' : p.pu, p.valor == null ? '' : p.valor,
        p.tigv || '', p.igv == null ? '' : p.igv, p.ptotal == null ? '' : p.ptotal, r.moneda,
        p.valor == null ? '' : Math.round(p.valor * tc * 100) / 100, per, r.clave]);
    });
  });
  var ptodas = CP_prodSin_(pv.concat(pn), sr.quitadas).sort(function (a, b) { return CP_orden_(a, b) || (a[5] - b[5]); });
  CP_volcar_(hp, ptodas, np, CP_PCOLS_);

  // análisis
  CP_porProducto_(libro, ptodas);
  CP_notas_(libro, todas);
  CP_detracciones_(libro, todas);
  var res = CP_resumen_(libro, todas, anio);
  CP_estadoGuardar_(ruc, periodo, res[periodo] || {}, paq.motor || '', libro.getId(), paq.carpeta || '', lib, paq.sire || null);
  // 🧮 liquidación de IGV (opcional; si falla, la descarga sigue igual)
  if (CP_cfg_().liquidacion) {
    try { CP_liqMes_(paq); } catch (e) { console.warn('liquidación: ' + e.message); CP_log_('⚠️ Liquidación IGV', CP_empresa_(ruc).nombre, periodo + ': ' + e.message); }
  }
  // notas de este mes que modifican comprobantes del año anterior → se rehace ese libro (su «Neto» y «Detracción neta»)
  var claves = {};
  todas.forEach(function (f) { claves[String(f[CP_C_['Clave']])] = 1; });
  var tardias = nuevas.some(function (f) { var k = String(f[CP_C_['Clave modificado']] || ''); return k && !claves[k]; });
  if (tardias) { try { CP_rehacerLibro_(ruc, +anio - 1, lib); } catch (e) { console.warn('libro anterior: ' + e.message); } }
  // 🛡 enero a marzo: si algo quedó «No anotado» en el año anterior y ahora está aceptado aquí, se quita de allá
  if (+periodo.slice(4) <= 3) {
    try {
      var acep = {};
      nuevas.forEach(function (f) { if (!/^🟡/.test(String(f[CP_C_['📋 Registro SIRE']]))) acep[String(f[CP_C_['Clave']])] = 1; });
      CP_quitarNoAnotadosAnterior_(ruc, +anio - 1, lib, acep);
    } catch (e) { console.warn('sin repetidos (año anterior): ' + e.message); }
    if (lib === 'compra' && CP_cfg_().sinRepetidos !== false) {   // 🟡 también fuera de «IGV no usado» de la liquidación del año anterior
      try { CP_liqQuitarNoAnotados_(ruc, +anio - 1, acep); } catch (e) { console.warn('liquidación (año anterior): ' + e.message); }
    }
  }
  return { texto: (CP_VENTA_ ? 'ventas: ' : 'compras: ') + regs.length + ' comprobante(s) · ' + pn.length + ' producto(s) · ' + Math.round((Date.now() - t0) / 1000) + ' s' };
}

/** 🛡 Nunca dos filas del mismo comprobante (misma Clave) en el libro del año. Si se repite, queda UNA: la aceptada
 *  antes que la «🟡 No anotada» y, entre iguales, la del período más reciente (p. ej. no anotada en octubre y aceptada
 *  en noviembre → queda la de noviembre). Se apaga en ⚙️ Opciones (sinRepetidos). → {filas, quitadas: {'per|clave':1}, n} */
function CP_sinRepetidos_(filas) {
  var out = { filas: filas, quitadas: {}, n: 0 };
  if (CP_cfg_().sinRepetidos === false) return out;
  var C = CP_C_, mejor = {};
  var rango = function (f) { return (/^🟡/.test(String(f[C['📋 Registro SIRE']])) ? '0' : '1') + String(f[C['Período']]); };
  filas.forEach(function (f, i) {
    var k = String(f[C['Clave']] || '');
    if (!k) return;
    if (mejor[k] === undefined || rango(f) > rango(filas[mejor[k]])) mejor[k] = i;
  });
  out.filas = filas.filter(function (f, i) {
    var k = String(f[C['Clave']] || '');
    if (!k || mejor[k] === i) return true;
    var pq = String(f[C['Período']]);
    if (pq !== String(filas[mejor[k]][C['Período']])) out.quitadas[pq + '|' + k] = 1;   // mismo mes: sus productos son los de la que queda
    out.n++;
    return false;
  });
  return out;
}
function CP_prodSin_(prod, quitadas) {
  return prod.filter(function (p) { return !quitadas[String(p[CP_P_['Período']]) + '|' + String(p[CP_P_['Clave']])]; });
}

/** 🛡 Compras «🟡 No anotadas» del año anterior que ahora quedaron aceptadas en este libro: se quitan de allá. */
function CP_quitarNoAnotadosAnterior_(ruc, anio, lib, aceptadas) {
  if (CP_cfg_().sinRepetidos === false || !Object.keys(aceptadas).length) return 0;
  var libro = CP_libro_(ruc, String(anio), false, lib), h = libro ? libro.getSheetByName('🧾 Comprobantes') : null;
  if (!h) return 0;
  var filas = CP_leer_(h, CP_COLS_.length), q = {}, n = 0;
  var quedan = filas.filter(function (f) {
    var k = String(f[CP_C_['Clave']]);
    if (/^🟡/.test(String(f[CP_C_['📋 Registro SIRE']])) && aceptadas[k]) { q[String(f[CP_C_['Período']]) + '|' + k] = 1; n++; return false; }
    return true;
  });
  if (!n) return 0;
  CP_volcar_(h, quedan, CP_COLS_.length);
  var hp = libro.getSheetByName('📦 Productos');
  CP_volcar_(hp, CP_prodSin_(CP_leerProd_(hp), q), CP_PCOLS_.length, CP_PCOLS_);
  CP_rehacerLibro_(ruc, anio, lib);
  CP_log_('🛡 Sin repetidos', CP_empresa_(ruc).nombre, n + ' «No anotada(s)» de ' + anio + ' ya aceptada(s) en ' + (+anio + 1) + ': quitada(s) de ' + anio);
  return n;
}

function CP_leer_(h, nc) {
  var n = h.getLastRow() - 1;
  if (n < 1) return [];
  var v = h.getRange(2, 1, n, nc).getValues();
  return v.filter(function (f) { return f.some(function (x) { return x !== ''; }); });
}

function CP_orden_(a, b) {
  var fa = a[0] instanceof Date ? a[0].getTime() : 0, fb = b[0] instanceof Date ? b[0].getTime() : 0;
  if (fa !== fb) return fa - fb;
  return String(a[2]) < String(b[2]) ? -1 : String(a[2]) > String(b[2]) ? 1 : 0;
}

function CP_fecha_(iso) {
  var m = String(iso || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  // 📅 sin hora (00:00 de Lima): así el filtro «entre 01/11 y 30/11» incluye el día 30. Antes iba a las 12:00 (se puede volver
  // a eso con la opción «fechasSinHora: false»).
  return m ? new Date(+m[1], +m[2] - 1, +m[3], CP_FSH_() ? 0 : 12) : '';
}
var CP_FSH_CACHE_ = null;
function CP_FSH_() { if (CP_FSH_CACHE_ === null) { try { CP_FSH_CACHE_ = CP_cfg_().fechasSinHora !== false; } catch (e) { CP_FSH_CACHE_ = true; } } return CP_FSH_CACHE_; }
/** Una fecha con hora → la misma fecha (día de Lima) a las 00:00. Lo que no es fecha queda igual. */
function CP_sinHora_(v) {
  if (!(v instanceof Date) || isNaN(v.getTime()) || !CP_FSH_()) return v;
  var s = Utilities.formatDate(v, CP_.ZONA, 'yyyy-MM-dd').split('-');
  return new Date(+s[0], +s[1] - 1, +s[2]);
}
function CP_tipoTxt_(t) { return t + ' · ' + (CP_TIPO_[t] || 'Otro'); }
function CP_link_(id, txt) { return id ? '=HYPERLINK("https://drive.google.com/file/d/' + id + '/view","' + txt + '")' : ''; }
function CP_num_(v) { return v == null || v === '' || isNaN(Number(v)) ? '' : Number(v); }

/** Un comprobante del paquete → fila de 🧾 Comprobantes (los derivados se calculan después con todo el año). */
function CP_fila_(r, per, paq) {
  var f = new Array(CP_COLS_.length).fill(''), C = CP_C_;
  var q = function (v) { return v == null ? '' : String(Math.round(Number(v) * 1000) / 1000); };
  f[C['Fecha']] = CP_fecha_(r.fecha); f[C['Tipo']] = CP_tipoTxt_(r.tipo); f[C['Serie-N°']] = r.serie + '-' + r.numero; f[C['RUC']] = r.ruc;
  f[C['Proveedor']] = r.nombre; f[C['Mon.']] = r.moneda; f[C['T.C.']] = r.moneda === 'PEN' ? '' : CP_num_(r.tc);
  f[C['Base imponible']] = CP_num_(r.base); f[C['IGV']] = CP_num_(r.igv); f[C['No gravado']] = CP_num_(r.nograv); f[C['Otros trib.']] = CP_num_(r.otros);
  f[C['Total']] = CP_num_(r.total); f[C['Total S/']] = CP_num_(r.total_pen);
  // 💱 compras en dólares del SIRE: SUNAT ya da el total en soles. «Total S/» es ese monto y «Total» el de la factura (÷ T.C.).
  // Antes «Total S/» salía multiplicado dos veces por el tipo de cambio. Se puede apagar con la opción «comprasUsdSire: false».
  var tcU = Number(r.tc) || 0;
  if (r.liq && r.moneda && r.moneda !== 'PEN' && tcU > 0 && CP_lib_(paq && paq.libro) !== 'venta' && CP_cfg_().comprasUsdSire !== false) {
    f[C['Total']] = Math.round(Number(r.total) / tcU * 100) / 100; f[C['Total S/']] = CP_num_(r.total);
  }
  var pr = r.productos || [];
  f[C['📦 Productos']] = pr.map(function (p) { return (p.desc || '(sin descripción)') + (p.cant != null ? ' ×' + q(p.cant) : ''); }).join(' ┃ ');
  f[C['Ítems']] = pr.length || '';
  f[C['Detalle productos']] = pr.map(function (p) {
    return p.n + '. ' + (p.desc || '') + ' — ' + q(p.cant) + ' ' + (p.um || '') + (p.pu != null ? ' × ' + Number(p.pu).toFixed(2) : '') +
      (p.valor != null ? ' = ' + Number(p.valor).toFixed(2) : '');
  }).join('\n').slice(0, 4500);
  f[C['Vence']] = CP_fecha_(r.vence);
  f[C['Forma de pago']] = (r.forma || '') + (r.cuotas && r.cuotas.length ? ' · ' + r.cuotas.length + ' cuota(s)' : '');
  if (r.det) {
    f[C['Detracción (bien)']] = r.det.cod ? r.det.cod + ' · ' + (r.det.bien || '') : '✔ con detracción (SIRE)';
    f[C['Det. %']] = CP_num_(r.det.pct); f[C['Det. S/']] = CP_num_(r.det.monto);
  }
  if (r.mod) { f[C['Doc. modificado']] = (CP_TIPO_[r.mod.tipo] || r.mod.tipo) + ' ' + r.mod.serie + '-' + r.mod.numero; f[C['Clave modificado']] = r.mod.clave || ''; }
  var a = r.archivos || {}, elec = !(r.obs || []).some(function (o) { return /no electrónico/.test(o); });
  f[C['📄 PDF']] = CP_link_(a.pdf, '📄 PDF'); f[C['🧾 XML']] = CP_link_(a.xml, '🧾 XML');
  f[C['ID PDF']] = a.pdf || ''; f[C['ID XML']] = a.xml || '';
  f[C['Archivos']] = !elec ? '— no electrónico' : (r.obs || []).some(function (o) { return /^error/.test(o); }) ? '❌ reintentar' :
    a.xml && a.pdf ? '✅ completo' : !a.xml && a.pdf ? '📕 sin XML (SUNAT)' : a.xml && !a.pdf ? '⏳ falta PDF' : '❌ sin archivos';
  f[C['📋 Registro SIRE']] = r.sire_estado || (paq.modo === 'registro' ? '✅ Aceptado' : paq.modo === 'propuesta' ? '🔵 Propuesta (mes sin presentar)' : '');
  f[C['✔ Validez SUNAT']] = CP_validezTxt_(r.validez);
  f[C['⚠ SSCO']] = r.ssco ? '⛔ SSCO · publicado ' + String(r.ssco.publicada || '').split('-').reverse().join('/') : (paq.ssco_revisado ? '✅ No' : '—');
  f[C['Observaciones']] = (r.obs || []).filter(function (o) { return !/no electrónico/.test(o); }).join('; ');
  f[C['Período']] = per; f[C['Clave']] = r.clave; f[C['Motivo']] = r.motivo || '';
  return f;
}

function CP_validezTxt_(v) {
  if (!v || !v.cp) return '—';
  if (v.cp === 'E') return '⚠️ ' + String(v.obs || 'sin respuesta').slice(0, 80);
  var extra = [CP_EST_RUC_[v.ruc] || (v.ruc && v.ruc !== '00' ? 'RUC ' + v.ruc : ''), CP_DOMI_[v.dom] || ''].filter(String);
  var t = (CP_EST_CP_[v.cp] || 'estado ' + v.cp) + (extra.length ? ' · ⚠ ' + extra.join(' · ') : '');
  return t + (v.fecha ? ' (' + String(v.fecha).split('-').reverse().join('/').slice(0, 5) + ')' : '');
}

/** N/C aplicadas, Neto y Detracción neta de cada comprobante. «extra»: notas del libro del año siguiente (notas tardías). */
function CP_derivados_(filas, extra) {
  var C = CP_C_, notas = {};
  var sumar = function (f) {
    if (!/^0[78]/.test(String(f[C['Tipo']]))) return;
    var k = String(f[C['Clave modificado']] || '');
    if (k) notas[k] = (notas[k] || 0) + (Number(f[C['Total S/']]) || 0);
  };
  filas.forEach(sumar);
  (extra || []).forEach(sumar);
  filas.forEach(function (f) {
    if (/^0[78]/.test(String(f[C['Tipo']]))) { f[C['N/C aplicadas S/']] = ''; f[C['Neto S/']] = ''; f[C['Det. neta S/']] = ''; return; }
    var aj = Math.round((notas[String(f[C['Clave']])] || 0) * 100) / 100, tot = Number(f[C['Total S/']]) || 0;
    f[C['N/C aplicadas S/']] = aj ? aj : '';
    f[C['Neto S/']] = Math.round((tot + aj) * 100) / 100;
    var pct = Number(f[C['Det. %']]);
    f[C['Det. neta S/']] = pct ? Math.round((tot + aj) * pct / 100) : '';   // el SPOT se deposita en soles sin decimales
  });
}

/** Notas (07/08) de otro libro de la misma empresa (para las notas de enero que modifican facturas de diciembre). */
function CP_notasDe_(ruc, anio, lib) {
  var l = CP_libro_(ruc, String(anio), false, lib);
  if (!l) return [];
  return CP_leer_(l.getSheetByName('🧾 Comprobantes'), CP_COLS_.length).filter(function (f) { return /^0[78]/.test(String(f[CP_C_['Tipo']])); });
}

/** Rehace un libro completo (derivados y pestañas de análisis) sin bajar nada: tras notas tardías, o desde el menú. */
/** 🧮 Rehace todos los libros (compras y ventas) del año del panel: pasa 📦 Productos al formato con Tipo IGV / IGV / Total. */
function CP_menuRehacerLibros() {
  var ui = SpreadsheetApp.getUi(), anio = String(new Date().getFullYear());
  try { var v = String(CP_hojaPanel_().getRange('B2').getDisplayValue()).match(/20\d\d/); if (v) anio = v[0]; } catch (e) {}
  var r = ui.prompt('🧮 Rehacer libros', 'Año (se rehacen los libros de compras y ventas de todas las empresas; no se baja nada de SUNAT):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  anio = (r.getResponseText().match(/20\d\d/) || [anio])[0];
  var t0 = Date.now(), hechos = [], faltan = [];
  CP_empresas_(false).forEach(function (e) {
    ['compra', 'venta'].forEach(function (lib) {
      if (Date.now() - t0 > 300000) { faltan.push(e.nombre + (lib === 'venta' ? ' (ventas)' : '')); return; }
      try { if (CP_rehacerLibro_(e.ruc, anio, lib)) hechos.push(e.nombre + (lib === 'venta' ? ' (ventas)' : '')); }
      catch (x) { faltan.push(e.nombre + ': ' + x.message); }
    });
  });
  ui.alert('🧮 Rehacer libros ' + anio, '✅ ' + (hechos.join('\n✅ ') || 'ningún libro') + (faltan.length ? '\n\n⏳ Falta (vuelva a usar el menú): ' + faltan.join(', ') : ''), ui.ButtonSet.OK);
}

function CP_rehacerLibro_(ruc, anio, lib) {
  lib = CP_lib_(lib);
  CP_VENTA_ = lib === 'venta';
  var libro = CP_libro_(ruc, String(anio), false, lib);
  if (!libro) return null;
  var h = libro.getSheetByName('🧾 Comprobantes'), todas = CP_leer_(h, CP_COLS_.length).sort(CP_orden_);
  var sr = CP_sinRepetidos_(todas); todas = sr.filas;   // 🛡 una sola fila por comprobante
  CP_derivados_(todas, CP_notasDe_(ruc, +anio + 1, lib));
  try { CP_retencion_(todas, ruc, lib); } catch (eR) { console.warn('Retención 3%: ' + eR.message); }   // 🧾 CP_Retencion.js
  CP_reponerLinks_(todas);
  CP_volcar_(h, todas, CP_COLS_.length);
  CP_productosCelda_(h, todas);
  var hpr = libro.getSheetByName('📦 Productos'), ptodas = CP_leerProd_(hpr);
  if (sr.n) { ptodas = CP_prodSin_(ptodas, sr.quitadas); CP_volcar_(hpr, ptodas, CP_PCOLS_.length, CP_PCOLS_); }
  CP_porProducto_(libro, ptodas);
  CP_notas_(libro, todas);
  CP_detracciones_(libro, todas);
  var res = CP_resumen_(libro, todas, String(anio));
  Object.keys(res).forEach(function (p) { CP_estadoGuardar_(ruc, p, res[p], '', libro.getId(), '', lib); });
  return libro;
}

/** Al leer la hoja, los enlaces llegan como texto («📄 PDF»): se rearman con el ID guardado en las columnas ocultas. */
function CP_reponerLinks_(filas) {
  var C = CP_C_;
  filas.forEach(function (f) {
    f[C['📄 PDF']] = CP_link_(f[C['ID PDF']], '📄 PDF');
    f[C['🧾 XML']] = CP_link_(f[C['ID XML']], '🧾 XML');
  });
}

/** Escribe todas las filas de una vez, con formatos, filtro y filas parejas. */
function CP_volcar_(h, filas, nc, defs) {
  defs = defs || CP_COLS_;
  var n = filas.length;
  CP_recortar_(h, n + 1, nc);
  if (h.getFilter()) h.getFilter().remove();
  var maxR = h.getMaxRows();
  if (maxR > 1) h.getRange(2, 1, maxR - 1, nc).clearContent();
  if (n) {
    var colF = []; defs.forEach(function (d, i) { if (i < nc && /^dd\/mm\/yyyy$/.test(String(d[2] || ''))) colF.push(i); });
    if (colF.length) filas.forEach(function (f) { colF.forEach(function (i) { f[i] = CP_sinHora_(f[i]); }); });   // 📅 sin hora
    h.getRange(2, 1, n, nc).setValues(filas);
    defs.forEach(function (c, i) { if (c[2]) h.getRange(2, i + 1, n, 1).setNumberFormat(c[2]); });
  }
  h.getRange(1, 1, Math.max(2, n + 1), nc).createFilter();
  CP_filasParejas_(h, 2, Math.max(1, n), nc);
  CP_bandas_(h, n, nc);
}

/** Filas con color alterno (suave) — con una regla de formato que no se pierde al reescribir. */
function CP_bandas_(h, n, nc) {
  try {
    h.getBandings().forEach(function (b) { b.remove(); });
    if (n < 1) return;
    var b = h.getRange(1, 1, n + 1, nc).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false);
    b.setHeaderRowColor(CP_.ACENTO).setFirstRowColor('#FFFFFF').setSecondRowColor(CP_.SUAVE);
    h.getRange(1, 1, 1, nc).setFontColor('#FFFFFF').setFontWeight('bold');
  } catch (e) { console.warn('bandas: ' + e.message); }
}

/** 📦 Productos en una celda: cada producto en color alterno (azul / verde), la cantidad en gris y el separador ┃ tenue.
 * Al pasar el mouse se ve la lista completa (nota de la celda). */
function CP_productosCelda_(h, filas) {
  var C = CP_C_, n = filas.length;
  if (!n) return;
  var est = [SpreadsheetApp.newTextStyle().setForegroundColor('#1F3A5F').build(), SpreadsheetApp.newTextStyle().setForegroundColor('#0F766E').build()];
  var gris = SpreadsheetApp.newTextStyle().setForegroundColor('#94A3B8').build(), sep = SpreadsheetApp.newTextStyle().setForegroundColor('#CBD5E1').setBold(true).build();
  var rt = filas.map(function (f) {
    var t = String(f[C['📦 Productos']] || ''), b = SpreadsheetApp.newRichTextValue().setText(t);
    if (t) {
      var pos = 0;
      t.split(' ┃ ').forEach(function (seg, i) {
        var x = seg.lastIndexOf(' ×');
        b.setTextStyle(pos, pos + seg.length, est[i % 2]);
        if (x > 0) b.setTextStyle(pos + x, pos + seg.length, gris);
        pos += seg.length;
        if (pos < t.length) { b.setTextStyle(pos, pos + 3, sep); pos += 3; }
      });
    }
    return [b.build()];
  });
  h.getRange(2, C['📦 Productos'] + 1, n, 1).setRichTextValues(rt);
  h.getRange(2, C['📦 Productos'] + 1, n, 1).setNotes(filas.map(function (f) { return [String(f[C['Detalle productos']] || '')]; }));
}

/* ============================================================ pestañas de análisis */

function CP_tabla_(libro, nombre, titulos, anchos, filas, formatos) {
  var h = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
  h.clear();
  if (h.getFilter()) h.getFilter().remove();
  CP_encabezado_(h, titulos, anchos);
  CP_recortar_(h, filas.length + 1, titulos.length);
  if (filas.length) {
    h.getRange(2, 1, filas.length, titulos.length).setValues(filas);
    (formatos || []).forEach(function (fm, i) { if (fm) h.getRange(2, i + 1, filas.length, 1).setNumberFormat(fm); });
  }
  h.getRange(1, 1, Math.max(2, filas.length + 1), titulos.length).createFilter();
  CP_filasParejas_(h, 2, Math.max(1, filas.length), titulos.length);
  CP_bandas_(h, filas.length, titulos.length);
  return h;
}

/** 🏷 Por producto: agrupa por descripción (sin mayúsculas/espacios de más) y unidad. */
function CP_porProducto_(libro, prod) {
  var g = {}, M = '#,##0.00;[Red]-#,##0.00';
  prod.forEach(function (p) {
    var desc = String(p[7] || '').trim();
    if (!desc) return;
    var k = desc.toUpperCase().replace(/\s+/g, ' ') + '|' + String(p[8] || '').toUpperCase();
    var x = g[k] || (g[k] = { desc: desc, um: p[8], cant: 0, val: 0, n: 0, prov: {}, ult: null, prim: null, pu: '', uprov: '' });
    x.cant += Number(p[9]) || 0; x.val += Number(p[CP_P_['Valor S/']]) || 0; x.n++; x.prov[p[3]] = 1;
    var f = p[0] instanceof Date ? p[0] : null;
    if (f && (!x.ult || f >= x.ult)) { x.ult = f; x.pu = p[11] !== '' ? p[11] : p[10]; x.uprov = p[4]; }
    if (f && (!x.prim || f < x.prim)) x.prim = f;
  });
  var filas = Object.keys(g).map(function (k) { var x = g[k];
    return [x.desc, x.um, Math.round(x.cant * 1000) / 1000, Math.round(x.val * 100) / 100, x.cant ? Math.round(x.val / x.cant * 100) / 100 : '',
      x.pu, x.n, Object.keys(x.prov).length, x.uprov, x.ult || '', x.prim || ''];
  }).sort(function (a, b) { return b[3] - a[3]; });
  var v = CP_VENTA_;
  CP_tabla_(libro, '🏷 Por producto', ['Producto', 'U.M.', 'Cantidad', 'Valor S/ (sin IGV)', 'Precio prom. S/', 'Último P. unit.', v ? 'Ventas' : 'Compras', v ? 'Clientes' : 'Proveedores',
    v ? 'Último cliente' : 'Último proveedor', v ? 'Última venta' : 'Última compra', v ? 'Primera venta' : 'Primera compra'],
    [360, 80, 90, 120, 100, 100, 70, 84, 240, 92, 92], filas, ['', '', '#,##0.###', M, '#,##0.00', '#,##0.00##', '0', '0', '', 'dd/mm/yyyy', 'dd/mm/yyyy']);
}

/** 🔻 Notas de crédito y débito: a qué comprobante modifican y cómo queda. */
function CP_notas_(libro, filas) {
  var C = CP_C_, M = '#,##0.00;[Red]-#,##0.00', porClave = {};
  filas.forEach(function (f) { porClave[String(f[C['Clave']])] = f; });
  var out = filas.filter(function (f) { return /^0[78]/.test(String(f[C['Tipo']])); }).map(function (f) {
    var o = porClave[String(f[C['Clave modificado']])];
    return [f[C['Fecha']], f[C['Tipo']], f[C['Serie-N°']], f[C['RUC']], f[C['Proveedor']], f[C['Motivo']], f[C['Doc. modificado']], f[C['Total S/']],
      o ? o[C['Total S/']] : '', o ? o[C['Neto S/']] : '', o ? '✅ en este libro' : f[C['Clave modificado']] ? '⚠ no está en este año' : '—', f[C['Período']]];
  });
  CP_tabla_(libro, '🔻 Notas', ['Fecha', 'Tipo', 'Serie-N°', 'RUC', CP_quien_(), 'Motivo', 'Doc. modificado', 'Nota S/', 'Doc. original S/', 'Neto del doc. S/', '¿Encontrado?', 'Período'],
    [82, 92, 104, 96, 240, 240, 130, 100, 110, 110, 150, 64], out, ['dd/mm/yyyy', '', '', '@', '', '', '', M, M, M, '', '@']);
}

/** 🏦 Detracciones: lo del comprobante y cómo queda restando las notas de crédito. */
function CP_detracciones_(libro, filas) {
  var C = CP_C_, M = '#,##0.00;[Red]-#,##0.00';
  var out = filas.filter(function (f) { return f[C['Detracción (bien)']] !== '' && !/^0[78]/.test(String(f[C['Tipo']])); }).map(function (f) {
    var det = Number(f[C['Det. S/']]) || 0, neta = f[C['Det. neta S/']];
    return [f[C['Fecha']], f[C['Serie-N°']], f[C['RUC']], f[C['Proveedor']], f[C['Detracción (bien)']], f[C['Det. %']], f[C['Total S/']],
      det || '', f[C['N/C aplicadas S/']], f[C['Neto S/']], neta, neta !== '' && det ? Math.round((neta - det) * 100) / 100 : '', f[C['Período']]];
  });
  CP_tabla_(libro, '🏦 Detracciones', ['Fecha', 'Serie-N°', 'RUC', CP_quien_(), 'Bien / servicio', '%', 'Total S/', 'Detracción (comprobante) S/', 'N/C aplicadas S/', 'Neto S/', 'Detracción neta S/', 'Diferencia S/', 'Período'],
    [82, 104, 96, 240, 220, 50, 100, 150, 110, 100, 120, 100, 64], out, ['dd/mm/yyyy', '', '@', '', '', '0.0#', M, M, M, M, '#,##0', M, '@']);
}

/** 📋 Resumen por mes (y devuelve los números de cada mes para el panel). */
function CP_resumen_(libro, filas, anio) {
  var C = CP_C_, M = '#,##0.00;[Red]-#,##0.00', mes = {};
  filas.forEach(function (f) {
    if (/^🟡/.test(String(f[C['📋 Registro SIRE']]))) return;   // no anotado en el registro aceptado: no suma
    var p = String(f[C['Período']]).replace('-', ''), x = mes[p] || (mes[p] = { n: 0, fac: 0, nc: 0, nd: 0, base: 0, igv: 0, total: 0, ncs: 0, neto: 0, det: 0, detn: 0, obs: 0, ssco: 0, sinxml: 0, completos: 0, falta: 0 });
    var t = String(f[C['Tipo']]).slice(0, 2), tc = Number(f[C['T.C.']]) || 1;
    x.n++; if (t === '07') x.nc++; else if (t === '08') x.nd++; else x.fac++;
    x.base += (Number(f[C['Base imponible']]) || 0) * tc; x.igv += (Number(f[C['IGV']]) || 0) * tc; x.total += Number(f[C['Total S/']]) || 0;
    if (t === '07') x.ncs += Number(f[C['Total S/']]) || 0;
    if (f[C['Detracción (bien)']] !== '' && t !== '07') { x.det++; x.detn += Number(f[C['Det. neta S/']]) || 0; }
    if (/❌|⚠/.test(String(f[C['✔ Validez SUNAT']]))) x.obs++;
    if (/⛔/.test(String(f[C['⚠ SSCO']]))) x.ssco++;
    var a = String(f[C['Archivos']]);
    if (/^📕/.test(a)) x.sinxml++;
    if (/^✅|^📕|^—/.test(a)) x.completos++; else x.falta++;
  });
  var r2 = function (v) { return Math.round(v * 100) / 100; }, filasR = [], tot = null;
  for (var m = 1; m <= 12; m++) {
    var p = anio + ('0' + m).slice(-2), x = mes[p];
    if (!x) { filasR.push([CP_.MESES[m], '', '', '', '', '', '', '', '', '', '', '', '', '']); continue; }
    filasR.push([CP_.MESES[m], x.n, x.fac, x.nc, x.nd, r2(x.base), r2(x.igv), r2(x.total), r2(x.ncs), x.det, r2(x.detn), x.obs, x.ssco,
      x.falta ? '⏳ faltan ' + x.falta : x.sinxml ? '✅ (' + x.sinxml + ' sin XML en SUNAT)' : '✅ completo']);
    tot = tot || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    [x.n, x.fac, x.nc, x.nd, x.base, x.igv, x.total, x.ncs, x.det, x.detn, x.obs, x.ssco].forEach(function (v, i) { tot[i] += v; });
  }
  if (tot) filasR.push(['TOTAL ' + anio].concat(tot.map(function (v, i) { return i >= 4 && i <= 7 || i === 9 ? r2(v) : v; })).concat(['']));
  var h = CP_tabla_(libro, '📋 Resumen', ['Mes', 'Comprobantes', 'Facturas y otros', 'N. crédito', 'N. débito', 'Base S/', 'IGV S/', 'Total S/ (ya resta N/C)', 'N/C S/', 'Con detracción', 'Detracción neta S/', 'Observados SUNAT', 'SSCO', 'Archivos'],
    [96, 96, 110, 80, 80, 120, 110, 150, 110, 104, 130, 120, 60, 190], filasR, ['', '0', '0', '0', '0', M, M, M, M, '0', '#,##0', '0', '0', '']);
  h.setFrozenColumns(1);
  if (filasR.length) h.getRange(2, 1, 12, 1).setFontWeight('bold');
  if (tot) h.getRange(filasR.length + 1, 1, 1, 14).setFontWeight('bold').setBackground('#E2E8F0');
  var out = {};
  Object.keys(mes).forEach(function (p) { out[p] = mes[p]; });
  return out;
}
