/**
 * ⚡ Kontaflux — CP_Consolidado.js: 🧮 Consolidado IGV de todas las empresas (lo principal de cada liquidación).
 * Arriba se elige el año (C2) y el mes (F2, o «Todo el año»). Se arma con lo guardado en _Liq; el menú
 * «🧮 Consolidado … (actualizar)» vuelve a leer cada liquidación (así entran los cambios hechos a mano).
 */

var CP_CONS_COLS_ = ['Empresa', 'RUC', 'Ventas S/', 'Compras S/', 'IGV débito', 'IGV crédito del mes', 'IGV crédito de meses anteriores', 'IGV crédito (total)',
  '🟡 IGV no usado (no anotado)', 'IGV del mes', 'Saldo a favor', 'IGV a pagar', 'Renta', 'TOTAL A PAGAR', 'SIRE ventas', 'SIRE compras', '✏️', 'Liquidación'];
var CP_CONS_NUM_ = 12;   // columnas con importes: de la 3 («Ventas S/») a la 14 («TOTAL A PAGAR»)

function CP_menuConsolidado() {
  var anio = CP_anioCons_(), emp = CP_empresas_(false), n = 0;
  emp.forEach(function (e) {
    try { var l = CP_liqLibro_(e.ruc, anio, false); if (l) { CP_liqAlDia_(l, e.ruc, anio); CP_liqMarcarEditados_(l.getSheetByName(CP_LIQ_H_.LIQ)); CP_liqGuardarResultados_(e.ruc, anio, l); n++; } }
    catch (x) { CP_log_('⚠️ Consolidado', e.nombre, x.message); }
  });
  CP_consolidado_();
  SpreadsheetApp.getActive().toast('Consolidado ' + anio + ': ' + n + ' liquidación(es) leídas.', CP_.TITULO, 5);
}

function CP_anioCons_() {
  var h = CP_ss_().getSheetByName(CP_.H_CONS), v = h ? String(h.getRange('C2').getValue()) : '';
  return /^20\d\d$/.test(v) ? v : CP_anioPanel_();
}

function CP_consolidado_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_CONS) || ss.insertSheet(CP_.H_CONS, 1), N = CP_CONS_COLS_.length;
  var anio = CP_anioCons_(), mesTxt = String(h.getRange('F2').getValue() || ''), liq = CP_liqResultados_(), emp = CP_empresas_(false);
  var anios = {}; Object.keys(liq).forEach(function (k) { anios[k.split('|')[1].slice(0, 4)] = 1; }); anios[anio] = 1;
  // mes por defecto: el último con datos del año
  var ultimo = 0;
  Object.keys(liq).forEach(function (k) { var p = k.split('|')[1]; if (p.slice(0, 4) === anio && (+liq[k][3] || +liq[k][4])) ultimo = Math.max(ultimo, +p.slice(4)); });
  var opciones = CP_.MESES.slice(1).concat(['Todo el año']), m = opciones.indexOf(mesTxt) + 1;
  if (!m) { m = ultimo || 1; mesTxt = CP_.MESES[m]; }
  var todo = m === 13;

  h.clear(); h.clearNotes(); h.setConditionalFormatRules([]);
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations(); h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}
  CP_recortar_(h, emp.length * 2 + 20, Math.max(N, 16));
  var NC = Math.max(N, 16);
  h.getRange(1, 1, h.getMaxRows(), NC).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  h.setHiddenGridlines(true);
  h.getRange(1, 1, 1, NC).merge().setValue('  🧮 Consolidado de IGV y renta · todas las empresas').setFontSize(18).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#674EA7');
  h.setRowHeight(1, 44);
  h.getRange('A2').setValue('  Año').setFontWeight('bold').setFontColor(CP_.GRIS);
  h.getRange('C2').setValue(anio).setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center').setBackground('#EDE9FE')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(anios).sort().reverse(), true).build());
  h.getRange('E2').setValue('Mes').setFontWeight('bold').setFontColor(CP_.GRIS).setHorizontalAlignment('right');
  h.getRange('F2').setValue(mesTxt).setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center').setBackground('#EDE9FE')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(opciones, true).build());
  h.getRange(2, 8, 1, NC - 7).merge().setValue('De las liquidaciones 🧮 de cada empresa · actualizado ' + CP_ahora_().slice(0, 16) + ' · menú 🧮 Liquidación IGV → Consolidado (actualizar)')
    .setFontColor(CP_.GRIS).setFontSize(9).setHorizontalAlignment('right');
  h.setRowHeight(2, 30);

  // ── tabla del mes (o del año)
  var f0 = 4;
  h.getRange(f0, 1, 1, N).merge().setValue((todo ? '📅  TODO EL AÑO ' + anio : '📅  ' + CP_.MESES[m].toUpperCase() + ' ' + anio)).setFontWeight('bold').setFontColor('#674EA7');
  h.getRange(f0 + 1, 1, 1, N).setValues([CP_CONS_COLS_]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#334155').setHorizontalAlignment('center').setWrap(true);
  h.setRowHeight(f0 + 1, 34);
  // importes de _Liq: [ventas 3, compras 4, débito 5, crédito del mes 17, de meses anteriores 18, crédito total 6, 🟡 no usado 19,
  //   IGV del mes 7, saldo a favor 8 (el del último mes), a pagar 9, renta 10, total 11] (las columnas 17-19 están al final de _Liq)
  var SRC = [3, 4, 5, 17, 18, 6, 19, 7, 8, 9, 10, 11], SALDO = 8, K = CP_CONS_NUM_;
  var filas = [], sumas = new Array(K).fill(0), noUsoAtiempo = [];
  emp.forEach(function (e) {
    var meses = todo ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [m], v = new Array(K).fill(0), sv = '', sc = '', ed = '', libro = '', hay = false, at = 0;
    meses.forEach(function (mm) {
      var x = liq[e.ruc + '|' + anio + ('0' + mm).slice(-2)];
      if (!x) return;
      hay = true; libro = x[15];
      SRC.forEach(function (j, i) { if (j === SALDO) v[i] = +x[j] || 0; else v[i] += +x[j] || 0; });   // saldo a favor: el del último mes
      at += +x[20] || 0;
      if (!todo || x[12] !== '·') sv = String(x[12] || ''); if (!todo || x[13] !== '·') sc = String(x[13] || '');
      if (x[14]) ed = '✏️';
    });
    if (!hay && !e.activa) return;
    v.forEach(function (z, i) { sumas[i] += z; });
    noUsoAtiempo.push(at);
    filas.push([e.nombre, e.ruc].concat(v.map(function (z) { return Math.round(z * 100) / 100; })).concat([todo ? '' : sv, todo ? '' : sc, ed,
      libro ? '=HYPERLINK("https://docs.google.com/spreadsheets/d/' + libro + '/edit","🧮 Abrir")' : '—']));
  });
  var M = '#,##0.00;[Red]-#,##0.00;"–"', cS = 3 + K, cT = 2 + K;   // cS: primera columna SIRE · cT: TOTAL A PAGAR
  if (filas.length) {
    h.getRange(f0 + 2, 1, filas.length, N).setValues(filas);
    h.getRange(f0 + 2, 3, filas.length + 1, K).setNumberFormat(M);
    h.getRange(f0 + 2, cT, filas.length + 1, 1).setFontWeight('bold');
    h.getRange(f0 + 2, 1, filas.length, 1).setFontWeight('bold');
    h.getRange(f0 + 2, cS, filas.length, 4).setHorizontalAlignment('center');
    for (var i = 0; i < filas.length; i++) if (i % 2) h.getRange(f0 + 2 + i, 1, 1, N).setBackground('#F8FAFC');
    // 🟡 no usado: solo informativo (cursiva) y en la nota cuánto aún está a tiempo
    h.getRange(f0 + 2, 9, filas.length + 1, 1).setFontColor('#92400E').setFontStyle('italic');
    h.getRange(f0 + 2, 9, filas.length, 1).setNotes(noUsoAtiempo.map(function (z, i) {
      return filas[i][8] ? [(todo ? 'En el año' : 'En el mes') + ' · solo informativo.\nAún a tiempo de anotar (12 meses): S/ ' + (Math.round(z * 100) / 100).toFixed(2)] : [''];
    }));
  }
  var ft = f0 + 2 + filas.length;
  h.getRange(ft, 1, 1, N).setValues([['TOTAL GRUPO', filas.length + ' empresa(s)'].concat(sumas.map(function (z) { return Math.round(z * 100) / 100; })).concat(['', '', '', ''])])
    .setFontWeight('bold').setBackground('#EDE9FE').setNumberFormat(M);
  h.getRange(ft, 2).setNumberFormat('@');
  h.getRange(f0 + 1, 1, filas.length + 2, N).setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
  try { h.setRowHeightsForced(f0 + 2, filas.length + 1, 26); } catch (e) {}
  // notas en los títulos
  h.getRange(f0 + 1, 6, 1, 4).setNotes([['IGV de facturas emitidas en el mismo mes.', 'IGV de facturas de meses anteriores (dentro de 12 meses) anotadas en este mes.',
    'IGV de compras que entra al cálculo (del mes + meses anteriores + prorrata DGNG si la hay).', 'SOLO INFORMATIVO: IGV de facturas que estuvieron en la propuesta del SIRE y no se anotaron. No cambia el IGV a pagar.']]);
  h.getRange(f0 + 1, 9).setBackground('#B45309');
  var reglas = [];
  var rS = h.getRange(f0 + 2, cS, Math.max(1, filas.length), 2);
  [['✅', '#DCFCE7', '#166534'], ['🔁', '#EDE9FE', '#5B21B6'], ['🟡', '#FEF9C3', '#854D0E'], ['⚠', '#FEE2E2', '#991B1B']].forEach(function (x) {
    reglas.push(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(x[0]).setBackground(x[1]).setFontColor(x[2]).setRanges([rS]).build());
  });
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#B91C1C').setRanges([h.getRange(f0 + 2, cT - 2, filas.length + 1, 3)]).build());
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#15803D').setRanges([h.getRange(f0 + 2, cT - 3, filas.length + 1, 1)]).build());

  // ── matriz: total a pagar por empresa y mes
  var g0 = ft + 2;
  h.getRange(g0, 1, 1, 15).merge().setValue('🗓️  TOTAL A PAGAR (IGV + RENTA) POR MES · S/').setFontWeight('bold').setFontColor('#674EA7');
  h.getRange(g0 + 1, 1, 1, 15).setValues([['Empresa', ''].concat(CP_.MES3.slice(1)).concat(['Año'])]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#334155').setHorizontalAlignment('center');
  var mat = [], notas = [], colT = new Array(13).fill(0);
  emp.forEach(function (e) {
    var f = [e.nombre, ''], nt = ['', ''], s = 0, hay = false;
    for (var mm = 1; mm <= 12; mm++) {
      var x = liq[e.ruc + '|' + anio + ('0' + mm).slice(-2)];
      var t = x ? +x[11] || 0 : '';
      if (x && (+x[3] || +x[4])) hay = true;
      f.push(x && (+x[3] || +x[4] || t) ? t : '');
      nt.push(x && (+x[3] || +x[4]) ? 'IGV a pagar S/ ' + (+x[9] || 0) + ' · renta S/ ' + (+x[10] || 0) + ' · saldo a favor S/ ' + (+x[8] || 0) +
        '\nSIRE ventas: ' + x[12] + '\nSIRE compras: ' + x[13] + (x[14] ? '\n✏️ con celdas editadas a mano' : '') : '');
      s += +t || 0; colT[mm - 1] += +t || 0;
    }
    if (!hay && !e.activa) return;
    colT[12] += s;
    f.push(s); nt.push('');
    mat.push(f); notas.push(nt);
  });
  if (mat.length) {
    h.getRange(g0 + 2, 1, mat.length, 15).setValues(mat).setNotes(notas).setNumberFormat('#,##0;[Red]-#,##0;"–"').setHorizontalAlignment('center');
    h.getRange(g0 + 2, 1, mat.length, 1).setFontWeight('bold').setHorizontalAlignment('left');
    for (var k = 0; k < mat.length; k++) h.getRange(g0 + 2 + k, 1, 1, 2).merge();
    h.getRange(g0 + 2, 15, mat.length, 1).setFontWeight('bold').setBackground('#F8FAFC');
    reglas.push(SpreadsheetApp.newConditionalFormatRule().setGradientMinpointWithValue('#FFFFFF', SpreadsheetApp.InterpolationType.NUMBER, '0')
      .setGradientMaxpoint('#F87171').setRanges([h.getRange(g0 + 2, 3, mat.length, 12)]).build());
  }
  var gt = g0 + 2 + mat.length;
  h.getRange(gt, 1, 1, 15).setValues([['TOTAL GRUPO', ''].concat(colT.map(function (z) { return Math.round(z); }))]).setFontWeight('bold').setBackground('#EDE9FE')
    .setNumberFormat('#,##0;[Red]-#,##0;"–"').setHorizontalAlignment('center');
  h.getRange(gt, 1, 1, 2).merge().setHorizontalAlignment('left');
  h.getRange(g0 + 1, 1, mat.length + 2, 15).setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
  try { h.setRowHeightsForced(g0 + 2, mat.length + 1, 24); } catch (e) {}
  h.getRange(gt + 2, 1, 1, NC).merge().setValue('Colores del SIRE: ✅ aceptado tal cual · 🔁 aceptado con cambios · 🟡 solo propuesta · ⚠️ presentado sin comprobantes. ' +
    'Rojo = a pagar; verde = saldo a favor. Las cifras vienen de las fórmulas de cada liquidación (con lo editado a mano).').setFontColor(CP_.GRIS).setFontSize(8);
  h.setConditionalFormatRules(reglas);
  h.setColumnWidth(1, 190); h.setColumnWidth(2, 100);
  for (var c = 3; c <= cT; c++) h.setColumnWidth(c, 96);
  h.setColumnWidth(cS, 150); h.setColumnWidth(cS + 1, 150); h.setColumnWidth(cS + 2, 70); h.setColumnWidth(cS + 3, 90);
  for (var c2 = cS + 4; c2 <= NC; c2++) h.setColumnWidth(c2, 60);
  h.setFrozenRows(2);
}
