/**
 * ⚡ Kontaflux — CP_Grupo.js: 🛒 Compras · Grupo y 💰 Ventas · Grupo (todas las empresas en una sola pestaña).
 *
 * Arriba se elige Empresa («Todas», una, o «☑ Varias» = las marcadas en la fila 5), Año, Mes («Todo el año» o uno) y Registro SIRE; la tabla cambia sola con
 * fórmulas (FILTER) sobre una pestaña oculta (_GCompras / _GVentas) que el script llena leyendo el libro de cada empresa.
 * Se pone al día al terminar la descarga de cada empresa y con el menú «🗂️ Compras y ventas del grupo (actualizar)».
 * Solo lee los libros: no cambia nada en ellos. Se apaga en ⚙️ Opciones.
 */

var CP_GRP_ = {
  compra: { vista: '🛒 Compras · Grupo', datos: '_GCompras', color: '#38761D', quien: 'Proveedor' },
  venta: { vista: '💰 Ventas · Grupo', datos: '_GVentas', color: '#1155CC', quien: 'Cliente' }
};
// columnas de la pestaña oculta (A…Z)
var CP_GRP_DCOLS_ = ['Empresa', 'RUC empresa', 'Año', 'Mes', 'Período', 'Fecha', 'Tipo', 'Serie-N°', 'RUC', 'Nombre', 'Mon.', 'Base imponible', 'IGV',
  'No gravado', 'Total', 'Total S/', 'Neto S/', 'Detracción (bien)', 'Det. S/', '📋 Registro SIRE', '✔ Validez SUNAT', '⚠ SSCO', 'Archivos', 'url PDF', 'url XML', 'url Libro', '📦 Productos', '🏦 Det. pagada', 'url constancia'];

/** Años con libro guardado (de las propiedades), los 3 más recientes. */
function CP_grpAnios_() {
  var a = {};
  CP_props_().getKeys().forEach(function (k) { var m = k.match(/^CP_LIBROV?_\d{11}_(20\d\d)$/); if (m) a[m[1]] = 1; });
  return Object.keys(a).sort().reverse().slice(0, 3);
}

/** Filas de un libro (compras o ventas) de una empresa y año → filas para _GCompras / _GVentas. */
function CP_grpFilasLibro_(e, anio, lib) {
  var libro = CP_libro_(e.ruc, anio, false, lib);
  if (!libro) return [];
  var C = CP_C_, url = function (id) { return id ? 'https://drive.google.com/file/d/' + id + '/view' : ''; };
  return CP_leer_(libro.getSheetByName('🧾 Comprobantes'), CP_COLS_.length).map(function (f) {
    var per = CP_grpPeriodo_(f[C['Período']]);
    return [e.nombre, e.ruc, +anio, +per.slice(5, 7) || '', per, CP_sinHora_(f[C['Fecha']]), f[C['Tipo']], f[C['Serie-N°']], String(f[C['RUC']]), f[C['Proveedor']], f[C['Mon.']],
      f[C['Base imponible']], f[C['IGV']], f[C['No gravado']], f[C['Total']], f[C['Total S/']], f[C['Neto S/']], f[C['Detracción (bien)']], f[C['Det. S/']],
      f[C['📋 Registro SIRE']], f[C['✔ Validez SUNAT']], f[C['⚠ SSCO']], f[C['Archivos']], url(f[C['ID PDF']]), url(f[C['ID XML']]), libro.getUrl(),
      String(f[C['📦 Productos']] || '').slice(0, 2000)];
  });
}

/** Período siempre como texto «AAAA-MM» (aunque venga como fecha o como número de fecha de Sheets). */
function CP_grpPeriodo_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM');
  if (typeof v === 'number' && v > 20000 && v < 80000) return Utilities.formatDate(new Date(Math.round((v - 25569) * 86400000)), 'GMT', 'yyyy-MM');
  var t = String(v == null ? '' : v).trim(), m = /^(\d{4})[-\/](\d{1,2})/.exec(t);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : t;
}

/** Reemplaza en la pestaña oculta las filas de esas empresas y años. rucs/anios null = todas / los 3 últimos. → n.° de filas. */
function CP_grpActualizar_(lib, rucs, anios, t0) {
  var g = CP_GRP_[lib], ss = CP_ss_(), h = ss.getSheetByName(g.datos);
  if (!h) { h = ss.insertSheet(g.datos); h.hideSheet(); }
  if (h.getMaxColumns() < CP_GRP_DCOLS_.length) h.insertColumnsAfter(h.getMaxColumns(), CP_GRP_DCOLS_.length - h.getMaxColumns());
  h.getRange(1, 1, 1, CP_GRP_DCOLS_.length).setValues([CP_GRP_DCOLS_]).setFontWeight('bold');
  anios = (anios || CP_grpAnios_()).map(String);
  var emp = CP_empresas_(false).filter(function (e) { return !rucs || rucs.indexOf(e.ruc) >= 0; }), nc = CP_GRP_DCOLS_.length;
  var nuevas = [], hechas = {}, completo = true;
  CP_VENTA_ = lib === 'venta';
  emp.forEach(function (e) {
    anios.forEach(function (a) {
      if (t0 && Date.now() - t0 > 300000) { completo = false; return; }
      try { nuevas = nuevas.concat(CP_grpFilasLibro_(e, a, lib)); hechas[e.ruc + '|' + a] = 1; } catch (x) { console.warn('grupo ' + e.nombre + ' ' + a + ': ' + x.message); }
    });
  });
  var n = h.getLastRow() - 1;
  var viejas = n > 0 ? h.getRange(2, 1, n, nc).getValues().filter(function (f) { return f[0] !== '' && !hechas[String(f[1]) + '|' + f[2]]; }) : [];
  viejas.forEach(function (f) { f[4] = CP_grpPeriodo_(f[4]); });   // filas de antes: el período pudo quedar como fecha (46023)
  var todas = viejas.concat(nuevas).sort(function (a, b) {
    var fa = a[5] instanceof Date ? a[5].getTime() : 0, fb = b[5] instanceof Date ? b[5].getTime() : 0;
    return String(a[0]).localeCompare(String(b[0])) || fa - fb || String(a[7]).localeCompare(String(b[7]));
  });
  todas.forEach(function (f) { while (f.length < nc) f.push(''); f.length = nc; });
  var det = null;
  try { det = CP_grpDetPagadas_(lib, todas); } catch (e) { console.warn('detracción pagada: ' + e.message); det = { error: String(e.message).slice(0, 120) }; }   // si falla, la columna queda vacía y lo demás sigue
  if (n > 0) h.getRange(2, 1, n, nc).clearContent();
  if (h.getMaxRows() < todas.length + 1) h.insertRowsAfter(h.getMaxRows(), todas.length + 1 - h.getMaxRows());
  if (todas.length) {
    // Texto ANTES de escribir: si no, Sheets convierte «2026-01» en fecha y la tabla muestra 46023.
    h.getRange(2, 5, todas.length, 1).setNumberFormat('@');
    h.getRange(2, 9, todas.length, 1).setNumberFormat('@');
    h.getRange(2, 28, todas.length, 2).setNumberFormat('@');
    h.getRange(2, 1, todas.length, nc).setValues(todas);
  }
  CP_grpVista_(lib, todas);
  return { filas: todas.length, completo: completo, det: det };
}

/** La pestaña visible: selectores arriba y la tabla con fórmulas. Solo se rearma si falta (los selectores se conservan). */
function CP_grpVista_(lib, datos) {
  var g = CP_GRP_[lib], ss = CP_ss_(), h = ss.getSheetByName(g.vista), D = g.datos + '!';
  var nombres = CP_empresas_(false).map(function (e) { return e.nombre; });
  var empresas = ['Todas', CP_GRP_VARIAS_].concat(nombres);
  var anios = {}; (datos || []).forEach(function (f) { if (f[2]) anios[f[2]] = 1; });
  var listaAnios = Object.keys(anios).sort().reverse();
  if (!listaAnios.length) listaAnios = [CP_mesAtras_(1).slice(0, 4)];
  var meses = ['Todo el año'].concat(CP_.MESES.slice(1)), sire = ['Todos', '✅ Aceptados', '🟡 No anotados', '🔵 Propuesta', '⚠️ Solo propuesta'];
  var fA4 = '="🧾 "&TEXT(COUNTA(A7:A),"#,##0")&" comprobantes   ·   Base S/ "&TEXT(SUMIF(S7:S,"<>🟡*",J7:J),"#,##0.00")&"   ·   IGV S/ "&TEXT(SUMIF(S7:S,"<>🟡*",K7:K),"#,##0.00")' +
      '&"   ·   Total S/ "&TEXT(SUMIF(S7:S,"<>🟡*",N7:N),"#,##0.00")&"   ·   Detracciones S/ "&TEXT(SUMIF(S7:S,"<>🟡*",Q7:Q),"#,##0")&"   ·   🟡 No anotados (no suman): "&COUNTIF(S7:S,"🟡*")';   // 🟡 No anotados: se cuentan aparte y no suman
  var nueva = !h;
  if (nueva) h = ss.insertSheet(g.vista, Math.min(3, ss.getSheets().length));
  var regla = function (lista) { return SpreadsheetApp.newDataValidation().requireValueInList(lista, true).setAllowInvalid(false).build(); };
  if (!nueva && String(h.getRange('A1').getValue()).indexOf('·') < 0) nueva = true;
  if (!nueva && (String(h.getRange('A1').getNote() || '').charAt(0) !== '*' || h.getMaxColumns() < 30 || h.getRange(6, 8).getValue() !== '📦 Productos' || h.getRange(6, 18).getValue() !== '🏦')) nueva = true;   // sin la columna 🏦: se rearma una vez   // pestaña de antes: se rearma una vez   // pestaña de antes de «☑ Varias»: se rearma una vez
  if (nueva) {
    try { h.setFrozenRows(0); h.setFrozenColumns(0); } catch (e) {}   // al rearmar: sin inmovilizar, si no Sheets no deja combinar
    try { if (h.getFilter()) h.getFilter().remove(); } catch (e) {}   // un filtro con criterio esconde la fila 7 y ahí no se puede escribir la fórmula
    h.clear(); h.setConditionalFormatRules([]);
    try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}
    CP_recortar_(h, Math.max(200, (datos || []).length + 10), 30);
    h.getRange(1, 1, h.getMaxRows(), 30).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
    h.setHiddenGridlines(true);
    h.getRange(1, 1, 1, 30).merge().setValue('  ' + g.vista + '  ·  todas las empresas').setFontSize(17).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(g.color);
    h.setRowHeight(1, 42);
    [[2, 'EMPRESA'], [7, 'AÑO'], [9, 'MES'], [12, '📋 REGISTRO SIRE']].forEach(function (x) { h.getRange(2, x[0]).setValue(x[1]).setFontSize(8).setFontWeight('bold').setFontColor(CP_.GRIS); });
    h.getRange('B3:E3').merge(); h.getRange('I3:J3').merge(); h.getRange('L3:N3').merge();
    h.getRange('B3').setValue('Todas'); h.getRange('G3').setValue(+listaAnios[0]); h.getRange('I3').setValue('Todo el año'); h.getRange('L3').setValue('Todos');
    ['B3', 'G3', 'I3', 'L3'].forEach(function (a) { h.getRange(a).setFontWeight('bold').setFontSize(11).setBackground('#EEF2FF').setFontColor('#3730A3').setHorizontalAlignment('center'); });
    h.getRange('P2:Z3').merge().setFontColor(CP_.GRIS).setFontSize(8).setWrap(true);
    h.setRowHeight(3, 28);
    // resumen de lo que se ve
    h.getRange('A4:AD4').merge().setFormula(fA4)
      .setFontWeight('bold').setFontColor(g.color).setBackground('#F8FAFC');
    h.setRowHeight(4, 30);
    var tit = ['Empresa', 'Período', 'Fecha', 'Tipo', 'Serie-N°', 'RUC', g.quien, '📦 Productos', 'Mon.', 'Base imponible', 'IGV', 'No gravado', 'Total', 'Total S/', 'Neto S/',
      'Detracción (bien)', 'Det. S/', '🏦', '📋 Registro SIRE', '✔ Validez SUNAT', '⚠ SSCO', 'Archivos', 'url PDF', 'url XML', 'url Libro', 'det', 'url const',
      '📄 PDF', '🧾 XML', '📊 Libro'];
    h.getRange(6, 1, 1, 30).setValues([tit]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#334155').setWrap(true).setHorizontalAlignment('center');
    h.setRowHeight(6, 34);
    h.getRange(6, 15).setNote('Neto S/ = Total S/ menos las notas de crédito aplicadas a ese comprobante. En ROSADO: la factura tuvo nota de crédito (la diferencia con «Total S/» es lo que restó). ' +
      'En las notas de crédito mismas va vacío. El detalle («N/C aplicadas S/») está en el libro de cada empresa.');
    h.getRange(6, 18).setNote('🏦 Detracción pagada (de la hoja «Detracciones · Grupo», constancias de SUNAT):\n✔ = hay constancia de depósito de esta factura; clic para abrir la constancia.\n' +
      '✔≠ = hay constancia pero el monto no es el de «Det. S/».\n✖ = la factura tiene detracción y no se encontró su constancia.\nVacío = sin detracción. «Detracción (bien)» y «Det. S/» salen de la factura (XML o SIRE): lo que corresponde detraer. Se apaga en ⚙️ Opciones (🏦).');
    [180, 64, 82, 110, 104, 96, 240, 300, 44, 100, 90, 90, 100, 104, 104, 170, 80, 34, 200, 180, 120, 120, 40, 40, 40, 40, 40, 64, 64, 70].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
    h.hideColumns(23, 5);
    // la tabla: una sola fórmula (se escribe en CP_grpVarias_, abajo)
    var cond = '*((' + D + '$C$2:$C&"")=($G$3&""))*((($I$3="Todo el año")+IFERROR(' + D + '$D$2:$D=MATCH($I$3,{"' + CP_.MESES.slice(1).join('","') + '"},0),FALSE))>0)' +
      '*((($L$3="Todos")+ISNUMBER(SEARCH(LEFT($L$3,FIND(" ",$L$3)-1),' + D + '$T$2:$T)))>0)';
    h.getRange('A1').setNote(cond);   // resto de la condición (año, mes, SIRE): la usa CP_grpVarias_
    var M = '#,##0.00;[Red]-#,##0.00', nf = h.getMaxRows() - 6;
    h.getRange(7, 3, nf, 1).setNumberFormat('dd/mm/yyyy');
    h.getRange(7, 6, nf, 1).setNumberFormat('@');
    h.getRange(7, 2, nf, 1).setNumberFormat('yyyy-mm').setHorizontalAlignment('center');   // Período (si llegara como fecha, se ve AAAA-MM)
    h.getRange(7, 10, nf, 6).setNumberFormat(M); h.getRange(7, 17, nf, 1).setNumberFormat('#,##0.00');
    h.getRange(7, 18, nf, 1).setHorizontalAlignment('center').setFontWeight('bold');
    h.getRange(7, 1, nf, 30).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
    h.getRange(7, 1, nf, 1).setFontWeight('bold');
    var R = h.getRange(7, 19, nf, 1), V = h.getRange(7, 20, nf, 1), S = h.getRange(7, 21, nf, 1), B = h.getRange(7, 18, nf, 1);
    h.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🟡').setBackground('#FEF9C3').setFontColor('#854D0E').setRanges([R]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🔵').setBackground('#DBEAFE').setFontColor('#1E40AF').setRanges([R]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⚠').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([R]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains('·').setBackground('#EDE9FE').setFontColor('#5B21B6').setRanges([R]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✅').setBackground('#DCFCE7').setFontColor('#166534').setRanges([R]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✖').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([B]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✔≠').setBackground('#FEF3C7').setFontColor('#92400E').setRanges([B]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✔').setBackground('#DCFCE7').setFontColor('#166534').setRanges([B]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains('❌').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([V]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains('⛔').setBackground('#FEE2E2').setFontColor('#991B1B').setBold(true).setRanges([S]).build(),
      // 🧾 factura con nota de crédito: «Neto S/» (Total menos las N/C aplicadas) distinto del «Total S/» → rosado
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(ISNUMBER($O7),ISNUMBER($N7),ABS($O7-$N7)>0.005)').setBackground('#FCE7F3').setFontColor('#9D174D').setBold(true).setRanges([h.getRange(7, 15, nf, 1)]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($A7<>"",ISEVEN(ROW()))').setBackground('#F8FAFC').setRanges([h.getRange(7, 1, nf, 17)]).build()]);
    h.setFrozenRows(6);
    try { h.setFrozenColumns(1); } catch (e) {}   // con el título combinado de lado a lado Sheets puede no dejar: se sigue sin inmovilizar la columna
  } else if (h.getMaxRows() < (datos || []).length + 10) {
    h.insertRowsAfter(h.getMaxRows(), (datos || []).length + 10 - h.getMaxRows());
  }
  if (String(h.getRange('A4').getFormula()).indexOf('SUMIF') < 0) h.getRange('A4').setFormula(fA4);   // pestaña de antes: totales sin 🟡
  // listas al día (las empresas y los años cambian)
  h.getRange('B3').setDataValidation(regla(empresas));
  CP_GRP_ERR_ = '';
  try { CP_grpVarias_(h, D, nombres); } catch (e) { CP_GRP_ERR_ = String(e.message).slice(0, 160); console.warn('grupo varias: ' + e.message); }
  h.getRange('G3').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(listaAnios, true).setAllowInvalid(true).build());
  h.getRange('I3').setDataValidation(regla(meses));
  h.getRange('L3').setDataValidation(regla(sire));
  if (empresas.indexOf(String(h.getRange('B3').getValue())) < 0) h.getRange('B3').setValue('Todas');
}

/* ============================================================ ☑ varias empresas */

var CP_GRP_VARIAS_ = '☑ Varias (marcar en la fila 5)';
var CP_GRP_ERR_ = '';   // último error al escribir la fórmula de la tabla (lo informa la tarea «grupo»)

/** Fila 5: una casilla por empresa (hasta 8). Con «☑ Varias» arriba, la tabla muestra solo las marcadas. Las marcas se conservan
 *  al ponerse al día. También (re)escribe la fórmula de la tabla, así las pestañas ya hechas reciben la opción sin rearmarse. */
function CP_grpVarias_(h, D, nombres) {
  var MAX = 8, previas = {};
  var f5 = h.getRange(5, 1, 1, 24).getValues()[0];
  for (var i = 0; i < MAX; i++) if (f5[i * 3 + 1]) previas[String(f5[i * 3 + 1])] = f5[i * 3] === true;
  var r5 = h.getRange(5, 1, 1, 24);
  try { r5.breakApart(); } catch (e) {}
  r5.clearContent().clearDataValidations().setBackground('#F8FAFC').setFontSize(8).setFontColor('#334155');
  var lista = nombres.slice(0, MAX);
  lista.forEach(function (n, i) {
    var c = 1 + i * 3;
    h.getRange(5, c).insertCheckboxes().setValue(previas[n] === true).setHorizontalAlignment('right');
    h.getRange(5, c + 1, 1, 2).merge().setValue(n).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setHorizontalAlignment('left');
  });
  h.setRowHeight(5, 24);
  var cas = [], nom = [];
  lista.forEach(function (n, i) { cas.push('$' + String.fromCharCode(65 + i * 3) + '$5'); nom.push('$' + String.fromCharCode(66 + i * 3) + '$5'); });
  var marcadas = lista.length ? 'ISNUMBER(MATCH(' + D + '$A$2:$A,{' + lista.map(function (n, i) { return 'IF(' + cas[i] + ',' + nom[i] + ',"§")'; }).join(',') + '},0))' : 'FALSE';
  var emp = '((($B$3="Todas")+(' + D + '$A$2:$A=$B$3)+(($B$3="' + CP_GRP_VARIAS_ + '")*' + marcadas + '))>0)';
  var resto = String(h.getRange('A1').getNote() || '');
  if (resto.charAt(0) !== '*') return;   // pestaña de antes: se rearma en la próxima puesta al día
  // Si la tabla tiene un filtro con criterio (▾), la fila 7 puede quedar escondida y Sheets NO guarda fórmulas ahí: se quita el filtro,
  // se escriben las fórmulas y se vuelve a poner con los mismos criterios.
  var crit = [], fil = h.getFilter(), rf = null;
  if (fil) {
    try { rf = fil.getRange(); for (var k = rf.getColumn(); k <= rf.getLastColumn(); k++) { var cr = fil.getColumnFilterCriteria(k); if (cr) crit.push([k, cr]); } } catch (e) {}
    fil.remove();
  }
  // dos fórmulas con el mismo filtro: A…Q y S…AA; en medio (R) va el ✔ de la detracción pagada con su enlace (una fórmula aparte)
  h.getRange('A7').setFormula('=IFERROR(FILTER({' + D + '$A$2:$A,' + D + '$E$2:$J,' + D + '$AA$2:$AA,' + D + '$K$2:$S},' + D + '$A$2:$A<>"",' + emp + resto + '),"Sin comprobantes con lo elegido")');
  h.getRange('S7').setFormula('=IFERROR(FILTER({' + D + '$T$2:$W,' + D + '$X$2:$Z,' + D + '$AB$2:$AC},' + D + '$A$2:$A<>"",' + emp + resto + '),"")');
  h.getRange('R7').setFormula('=ARRAYFORMULA(IF(AA7:AA="",Z7:Z,HYPERLINK(AA7:AA,Z7:Z)))');   // 🏦 ✔ con enlace a la constancia
  h.getRange('AB7').setFormula('=ARRAYFORMULA(IF(W7:W="",,HYPERLINK(W7:W,"📄 PDF")))');
  h.getRange('AC7').setFormula('=ARRAYFORMULA(IF(X7:X="",,HYPERLINK(X7:X,"🧾 XML")))');
  h.getRange('AD7').setFormula('=ARRAYFORMULA(IF(Y7:Y="",,HYPERLINK(Y7:Y,"📊 Abrir")))');
  try {
    var nf = h.getMaxRows() - 5, nuevo = h.getRange(6, 1, nf, 22).createFilter();
    crit.forEach(function (x) { if (x[0] <= 22) nuevo.setColumnFilterCriteria(x[0], x[1]); });
  } catch (e) { console.warn('filtro: ' + e.message); }
  h.getRange('P2').setValue('Elija arriba y la tabla cambia sola. Para ver VARIAS empresas: en EMPRESA elija «☑ Varias» y marque las casillas de la fila 5.' +
    (nombres.length > MAX ? ' (Casillas para las primeras ' + MAX + '; para las demás use el filtro ▾ de la columna Empresa.)' : ''));
}

/* ============================================================ menú y robot */

function CP_menuGrupo() {
  var t0 = Date.now(), r1 = CP_grpActualizar_('compra', null, null, t0), r2 = CP_grpActualizar_('venta', null, null, t0);
  CP_log_('🗂️ Grupo', '', 'compras ' + r1.filas + ' · ventas ' + r2.filas + ' fila(s)');
  SpreadsheetApp.getUi().alert('🗂️ Compras y ventas del grupo', '✅ ' + CP_GRP_.compra.vista + ': ' + r1.filas + ' comprobante(s)\n✅ ' + CP_GRP_.venta.vista + ': ' + r2.filas +
    ' comprobante(s)\n(años: ' + CP_grpAnios_().join(', ') + ')' + (r1.completo && r2.completo ? '' : '\n\n⏳ No alcanzó el tiempo para todo: vuelva a usar el menú.'),
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Al terminar el robot con una empresa: se ponen al día solo sus filas (compras y ventas) de los años del pedido. */
function CP_grpEmpresa_(ruc, periodos) {
  if (CP_cfg_().grupo === false) return;
  var anios = {};
  (periodos || []).forEach(function (p) { anios[String(p).slice(0, 4)] = 1; });
  var lista = Object.keys(anios);
  if (!lista.length) lista = null;
  ['compra', 'venta'].forEach(function (lib) {
    try { CP_grpActualizar_(lib, [ruc], lista); } catch (e) { console.warn('grupo: ' + e.message); }
  });
}

/* ============================================================ 🏦 detracción pagada (constancias de «Detracciones · Grupo») */

/** La hoja «Detracciones · Grupo»: se busca sola en Drive por su nombre (y se recuerda). null si no está. */
function CP_hojaDetracciones_() {
  var p = CP_props_(), id = p.getProperty('CP_DET_ID');
  if (id) { try { var ss = SpreadsheetApp.openById(id); if (ss.getSheetByName('Detracciones')) return ss; } catch (e) {} }
  var it = DriveApp.searchFiles('title contains "Detracciones" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false'), mejor = null;
  while (it.hasNext()) {
    var f = it.next();
    if (!/Detracciones\s*·\s*Grupo/i.test(f.getName())) continue;
    if (!mejor || f.getLastUpdated() > mejor.getLastUpdated()) mejor = f;
  }
  if (!mejor) return null;
  p.setProperty('CP_DET_ID', mejor.getId());
  return SpreadsheetApp.openById(mejor.getId());
}

/** «F002-00006757», «01_F002-6757», «Factura F002-6757» → «F002-6757». */
function CP_serieNum_(t) {
  var m = String(t || '').toUpperCase().replace(/^\d\d_/, '').match(/([A-Z0-9]{1,4})\s*-\s*0*(\d+)\s*$/);
  return m ? m[1] + '-' + m[2] : '';
}

/** Constancias de detracción por factura: {rucEmpresa|rucOtro|SERIE-N: {n, monto, url}}. lib: 'compra' (pagué) o 'venta' (me depositaron). */
function CP_detConstancias_(lib) {
  var ss = CP_hojaDetracciones_();
  if (!ss) return null;
  var h = ss.getSheetByName('Detracciones');
  if (!h || h.getLastRow() < 4) return {};
  var n = h.getLastRow() - 3, nc = h.getLastColumn(), cab = h.getRange(3, 1, 1, nc).getValues()[0].map(String);
  var c = function (t) { return cab.indexOf(t); };
  var I = { emp: c('RUC empresa'), rol: c('Rol'), prov: c('RUC proveedor'), adq: c('RUC adquiriente'), ref: c('Ref. documento'), comp: c('Comprobante'),
            monto: c('Monto S/'), pdf: c('Constancia PDF') };
  if (I.emp < 0 || I.rol < 0 || I.prov < 0 || I.monto < 0) return {};
  var v = h.getRange(4, 1, n, nc).getValues();
  var links = I.pdf >= 0 ? h.getRange(4, I.pdf + 1, n, 1).getRichTextValues() : [];
  var out = {};
  v.forEach(function (r, i) {
    var rol = String(r[I.rol]), compra = /pagu|adquir|COMPRA/i.test(rol), venta = /deposit|proveedor|VENTA/i.test(rol) && !compra;
    if ((lib === 'compra' && !compra) || (lib === 'venta' && !venta)) return;
    var otro = String(lib === 'compra' ? r[I.prov] : (I.adq >= 0 ? r[I.adq] : '')).replace(/\D/g, '');
    var doc = CP_serieNum_(I.ref >= 0 && r[I.ref] ? r[I.ref] : (I.comp >= 0 ? r[I.comp] : ''));
    if (!doc) return;
    var k = String(r[I.emp]).replace(/\D/g, '') + '|' + otro + '|' + doc, x = out[k] || (out[k] = { n: 0, monto: 0, url: '' });
    x.n++; x.monto += Number(r[I.monto]) || 0;
    var u = links[i] && links[i][0] && links[i][0].getLinkUrl();
    if (u && !x.url) x.url = u;
  });
  return out;
}

/** Llena «🏦 Det. pagada» (✔ / ✔≠ / ✖) y «url constancia» en las filas de _GCompras / _GVentas. Apagado en ⚙️ Opciones → vacío. */
function CP_grpDetPagadas_(lib, filas) {
  var C = {}; CP_GRP_DCOLS_.forEach(function (t, i) { C[t] = i; });
  var iT = C['🏦 Det. pagada'], iU = C['url constancia'];
  filas.forEach(function (f) { f[iT] = ''; f[iU] = ''; });
  if (CP_cfg_().detPagada === false) return { apagado: true };
  var mapa = CP_detConstancias_(lib), con = 0, falta = 0;
  if (!mapa) return { hoja: false };
  filas.forEach(function (f) {
    if (/^0[78]/.test(String(f[C['Tipo']])) || /^🟡/.test(String(f[C['📋 Registro SIRE']]))) return;   // notas y «No anotadas»: no
    var x = mapa[String(f[C['RUC empresa']]) + '|' + String(f[C['RUC']]).replace(/\D/g, '') + '|' + CP_serieNum_(f[C['Serie-N°']])];
    var det = Number(f[C['Det. S/']]) || 0, tiene = det > 0 || String(f[C['Detracción (bien)']] || '') !== '';
    if (x) {
      f[iT] = det > 0 && Math.abs(Math.round(x.monto) - Math.round(det)) > 1 ? '✔≠' : '✔';
      if (x.n > 1) f[iT] += '×' + x.n;
      f[iU] = x.url; con++;
    } else if (tiene) { f[iT] = '✖'; falta++; }
  });
  return { hoja: true, con: con, falta: falta };
}
