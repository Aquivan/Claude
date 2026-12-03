/**
 * 📒 Comprobantes Pro — CP_Panel.js: 📊 Panel (empresas × meses del año elegido) y la pestaña oculta _Estado (un renglón por
 * empresa y mes, lo que dejó la última descarga). El año se cambia en la celda de arriba (lista) y el panel se rehace solo.
 */

var CP_EST_COLS_ = ['Clave', 'RUC', 'Período', 'Comprobantes', 'Completos', 'Faltan', 'Sin XML', 'Base S/', 'IGV S/', 'Total S/', 'N/C S/',
  'Con detracción', 'Detracción neta S/', 'Observados', 'SSCO', 'Motor', 'Actualizado', 'Libro', 'Carpeta', 'Error'];

function CP_hojaEst_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_EST);
  if (h) return h;
  h = ss.insertSheet(CP_.H_EST);
  h.getRange(1, 1, 1, CP_EST_COLS_.length).setValues([CP_EST_COLS_]).setFontWeight('bold');
  h.setFrozenRows(1);
  h.hideSheet();
  return h;
}

function CP_estadoFila_(h, clave) {
  var n = h.getLastRow();
  if (n < 2) return 0;
  var v = h.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === clave) return i + 2;
  return 0;
}

/** Clave de _Estado: «RUC|AAAAMM» para compras y «RUC|AAAAMM|V» para ventas. */
function CP_estClave_(ruc, periodo, lib) { return ruc + '|' + periodo + (CP_lib_(lib) === 'venta' ? '|V' : ''); }
function CP_estEsVenta_(clave) { return /\|V$/.test(String(clave)); }

function CP_estadoGuardar_(ruc, periodo, x, motor, libroId, carpetaId, lib) {
  var h = CP_hojaEst_(), k = CP_estClave_(ruc, periodo, lib), fila = CP_estadoFila_(h, k), prev = fila ? h.getRange(fila, 1, 1, CP_EST_COLS_.length).getValues()[0] : null;
  var r = function (v) { return Math.round((v || 0) * 100) / 100; };
  var vals = [k, ruc, periodo, x.n || 0, x.completos || 0, x.falta || 0, x.sinxml || 0, r(x.base), r(x.igv), r(x.total), r(x.ncs), x.det || 0, r(x.detn),
    x.obs || 0, x.ssco || 0, motor || (prev ? prev[15] : ''), CP_ahora_(), libroId || (prev ? prev[17] : ''), carpetaId || (prev ? prev[18] : ''), ''];
  if (fila) h.getRange(fila, 1, 1, vals.length).setValues([vals]); else h.appendRow(vals);
}

function CP_estadoError_(ruc, periodo, error, lib) {
  var h = CP_hojaEst_(), k = CP_estClave_(ruc, periodo, lib), fila = CP_estadoFila_(h, k);
  if (fila) h.getRange(fila, 20).setValue(error);
  else { var v = new Array(CP_EST_COLS_.length).fill(''); v[0] = k; v[1] = ruc; v[2] = periodo; v[16] = CP_ahora_(); v[19] = error; h.appendRow(v); }
}

function CP_estados_() {
  var h = CP_hojaEst_(), n = h.getLastRow() - 1, out = {};
  if (n < 1) return out;
  h.getRange(2, 1, n, CP_EST_COLS_.length).getValues().forEach(function (f) { out[String(f[0])] = f; });
  return out;
}

/* ============================================================ panel */

function CP_menuPanel() { CP_panel_(); SpreadsheetApp.getActive().toast('Panel actualizado.', CP_.TITULO, 4); }

function CP_panel_(anio) {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_PANEL) || ss.insertSheet(CP_.H_PANEL, 0);
  var est = CP_estados_(), anios = {};
  Object.keys(est).forEach(function (k) { anios[String(est[k][2]).slice(0, 4)] = 1; });
  anios[String(new Date().getFullYear())] = 1;
  anio = String(anio || h.getRange('C2').getValue() || CP_mesAtras_(1).slice(0, 4));
  var lista = Object.keys(anios).sort().reverse();
  var emp = CP_empresas_(false);
  h.clear(); h.clearNotes();
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations(); } catch (e) {}
  CP_recortar_(h, Math.max(40, emp.length * 2 + 30), 16);
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}   // el diseño cambió: sin uniones viejas
  h.getRange(1, 1, h.getMaxRows(), 16).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  h.setHiddenGridlines(true);

  // título
  h.getRange('A1:P1').merge().setValue(CP_.TITULO).setFontSize(16).setFontWeight('bold').setFontColor(CP_.ACENTO);
  h.setRowHeight(1, 36);
  h.getRange('A2').setValue('Año').setFontColor(CP_.GRIS);
  h.getRange('C2').setValue(anio).setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(lista, true).build()).setBackground('#EEF2FF');
  h.getRange('E2:P2').merge().setValue('Compras y ventas del SIRE con XML, datos y PDF · motor 🚀 GitHub / ⚙️ Apps Script · actualizado ' + CP_ahora_().slice(0, 16))
    .setFontColor(CP_.GRIS).setFontSize(9);

  // dos matrices empresas × meses: 🛒 Compras y 💰 Ventas
  var fila = 4, tots = {};
  [['compra', '🛒 COMPRAS'], ['venta', '💰 VENTAS']].forEach(function (b) {
    var r = CP_panelMatriz_(h, fila, emp, est, anio, b[0], b[1]);
    tots[b[0]] = r.tot; fila = r.siguiente + 1;
  });

  // tarjetas del año (una fila para compras y otra para ventas)
  var tc = tots.compra, tv = tots.venta;
  fila = CP_panelTarjetas_(h, fila, '🛒 Compras ' + anio, [['Comprobantes', tc.n, '0'], ['Total compras S/', tc.total, '#,##0.00'], ['IGV S/', tc.igv, '#,##0.00'],
    ['Notas de crédito S/', tc.ncs, '#,##0.00;-#,##0.00'], ['Detracción neta S/', tc.detn, '#,##0'], ['Observados SUNAT', tc.obs, '0'], ['Proveedores SSCO', tc.ssco, '0'], ['Por completar', tc.falta, '0']]);
  fila = CP_panelTarjetas_(h, fila, '💰 Ventas ' + anio, [['Comprobantes', tv.n, '0'], ['Total ventas S/', tv.total, '#,##0.00'], ['IGV S/', tv.igv, '#,##0.00'],
    ['Notas de crédito S/', tv.ncs, '#,##0.00;-#,##0.00'], ['Detracción neta S/', tv.detn, '#,##0'], ['Observados SUNAT', tv.obs, '0'], ['IGV ventas − compras', tv.igv - tc.igv, '#,##0.00;[Red]-#,##0.00'], ['Por completar', tv.falta, '0']]);
  h.getRange(fila, 1, 1, 16).merge().setValue('Leyenda: ✅ completo · ⏳ hechos/total (faltan) · ❌ con error · · sin descargar. Pase el mouse por un mes para ver sus números. ' +
    'Naranja suave = tiene observados de SUNAT o proveedores SSCO. «IGV ventas − compras» es solo referencial (no es la declaración).').setFontColor(CP_.GRIS).setFontSize(9);
  h.setColumnWidth(1, 150); h.setColumnWidth(2, 110);
  for (var c = 3; c <= 14; c++) h.setColumnWidth(c, 74);
  h.setColumnWidth(15, 70); h.setColumnWidth(16, 80);
  h.setFrozenRows(0);
  ss.setActiveSheet(h);
}

/** Una matriz del panel (compras o ventas) desde la fila f0 → {tot, siguiente}. */
function CP_panelMatriz_(h, f0, emp, est, anio, lib, titulo) {
  h.getRange(f0, 1, 1, 16).merge().setValue(titulo).setFontWeight('bold').setFontColor(CP_.ACENTO).setFontSize(11);
  f0++;
  var cab = ['Empresa', ''].concat(CP_.MES3.slice(1)).concat(['Año', 'Libro']);
  h.getRange(f0, 1, 1, 16).setValues([cab]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(CP_.ACENTO).setHorizontalAlignment('center');
  h.getRange(f0, 1, 1, 2).merge().setHorizontalAlignment('left');
  var filas = [], notas = [], colores = [], tot = { n: 0, total: 0, igv: 0, ncs: 0, detn: 0, obs: 0, ssco: 0, falta: 0 };
  emp.forEach(function (e) {
    var f = [e.nombre + (e.activa ? '' : ' (inactiva)'), ''], nt = ['', ''], co = ['#FFFFFF', '#FFFFFF'], suma = 0, libro = '';
    for (var m = 1; m <= 12; m++) {
      var x = est[CP_estClave_(e.ruc, anio + ('0' + m).slice(-2), lib)];
      if (!x) { f.push('·'); nt.push(''); co.push('#FFFFFF'); continue; }
      libro = x[17] || libro;
      var n = +x[3] || 0, falta = +x[5] || 0, err = String(x[19] || '');
      suma += n;
      f.push(err && !n ? '❌' : falta ? '⏳ ' + (n - falta) + '/' + n : '✅ ' + n);
      co.push(err && !n ? '#FEE2E2' : falta ? '#FEF3C7' : (+x[13] || +x[14]) ? '#FFF7ED' : '#ECFDF5');
      nt.push('Comprobantes: ' + n + (falta ? ' · faltan ' + falta : '') + (+x[6] ? ' · sin XML en SUNAT: ' + x[6] : '') +
        '\nTotal S/ ' + Number(x[9]).toFixed(2) + ' · IGV S/ ' + Number(x[8]).toFixed(2) + (+x[10] ? ' · N/C S/ ' + Number(x[10]).toFixed(2) : '') +
        (+x[11] ? '\nCon detracción: ' + x[11] + ' · neta S/ ' + x[12] : '') + (+x[13] ? '\n⚠ Observados SUNAT: ' + x[13] : '') + (+x[14] ? '\n⛔ SSCO: ' + x[14] : '') +
        '\n' + (x[15] ? 'Motor: ' + x[15] + ' · ' : '') + 'actualizado ' + String(x[16]).slice(0, 16) + (err ? '\n❌ ' + err : ''));
      tot.n += n; tot.total += +x[9] || 0; tot.igv += +x[8] || 0; tot.ncs += +x[10] || 0; tot.detn += +x[12] || 0; tot.obs += +x[13] || 0; tot.ssco += +x[14] || 0; tot.falta += falta;
    }
    f.push(suma || ''); nt.push(''); co.push('#F8FAFC');
    f.push(libro ? '=HYPERLINK("https://docs.google.com/spreadsheets/d/' + libro + '/edit","📊 Abrir")' : ''); nt.push(''); co.push('#FFFFFF');
    filas.push(f); notas.push(nt); colores.push(co);
  });
  if (filas.length) {
    var rg = h.getRange(f0 + 1, 1, filas.length, 16);
    rg.setValues(filas).setNotes(notas).setBackgrounds(colores).setHorizontalAlignment('center');
    for (var i = 0; i < filas.length; i++) h.getRange(f0 + 1 + i, 1, 1, 2).merge().setHorizontalAlignment('left');
    h.getRange(f0 + 1, 15, filas.length, 1).setFontWeight('bold');
    h.getRange(f0, 1, filas.length + 1, 16).setBorder(true, true, true, true, true, true, CP_.LINEA, SpreadsheetApp.BorderStyle.SOLID);
    try { h.setRowHeightsForced(f0 + 1, filas.length, 26); } catch (e) {}
  } else {
    h.getRange(f0 + 1, 1).setValue('Aún no hay empresas: menú 📒 Comprobantes Pro → ⚙️ Configuración → 🏢 Empresas: cargar las del grupo.').setFontColor(CP_.GRIS);
  }
  return { tot: tot, siguiente: f0 + Math.max(1, filas.length) + 1 };
}

/** Una fila de tarjetas (8 cifras) con su título → devuelve la fila libre siguiente. */
function CP_panelTarjetas_(h, fk, titulo, tarj) {
  h.getRange(fk, 1, 1, 16).merge().setValue(titulo).setFontWeight('bold').setFontColor(CP_.GRIS).setFontSize(9);
  fk++;
  tarj.forEach(function (t, i) {
    var c = 1 + i * 2;
    h.getRange(fk, c, 1, 2).merge().setValue(t[0]).setFontColor(CP_.GRIS).setFontSize(9).setHorizontalAlignment('center');
    h.getRange(fk + 1, c, 1, 2).merge().setValue(Math.round(t[1] * 100) / 100).setNumberFormat(t[2]).setFontSize(15).setFontWeight('bold')
      .setHorizontalAlignment('center').setFontColor(i >= 5 && i !== 6 && t[1] ? '#B45309' : CP_.ACENTO);
    h.getRange(fk, c, 2, 2).setBackground('#F8FAFC').setBorder(true, true, true, true, false, false, CP_.LINEA, SpreadsheetApp.BorderStyle.SOLID);
  });
  h.setRowHeight(fk + 1, 34);
  return fk + 3;
}

/** Al cambiar el año en la celda C2 del panel, se rehace. */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var h = e.range.getSheet();
    if (h.getName() === CP_.H_PANEL && e.range.getA1Notation() === 'C2') CP_panel_(String(e.value || ''));
  } catch (x) { console.warn(x); }
}
