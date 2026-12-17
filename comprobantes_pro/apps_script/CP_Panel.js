/**
 * ⚡ Kontaflux — CP_Panel.js: 📊 Panel (empresas × meses del año elegido) y la pestaña oculta _Estado (un renglón por
 * empresa y mes, lo que dejó la última descarga). El año se cambia en la celda de arriba (lista) y el panel se rehace solo.
 */

var CP_EST_COLS_ = ['Clave', 'RUC', 'Período', 'Comprobantes', 'Completos', 'Faltan', 'Sin XML', 'Base S/', 'IGV S/', 'Total S/', 'N/C S/',
  'Con detracción', 'Detracción neta S/', 'Observados', 'SSCO', 'Motor', 'Actualizado', 'Libro', 'Carpeta', 'Error', 'SIRE', 'SIRE detalle', 'SIRE carpeta'];

function CP_hojaEst_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_EST);
  if (h) {
    if (h.getMaxColumns() < CP_EST_COLS_.length) h.insertColumnsAfter(h.getMaxColumns(), CP_EST_COLS_.length - h.getMaxColumns());
    if (h.getLastColumn() < CP_EST_COLS_.length) h.getRange(1, 1, 1, CP_EST_COLS_.length).setValues([CP_EST_COLS_]).setFontWeight('bold');   // columnas nuevas (SIRE)
    return h;
  }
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

function CP_estadoGuardar_(ruc, periodo, x, motor, libroId, carpetaId, lib, sire) {
  var h = CP_hojaEst_(), k = CP_estClave_(ruc, periodo, lib), fila = CP_estadoFila_(h, k), prev = fila ? h.getRange(fila, 1, 1, CP_EST_COLS_.length).getValues()[0] : null;
  var r = function (v) { return Math.round((v || 0) * 100) / 100; };
  var vals = [k, ruc, periodo, x.n || 0, x.completos || 0, x.falta || 0, x.sinxml || 0, r(x.base), r(x.igv), r(x.total), r(x.ncs), x.det || 0, r(x.detn),
    x.obs || 0, x.ssco || 0, motor || (prev ? prev[15] : ''), CP_ahora_(), libroId || (prev ? prev[17] : ''), carpetaId || (prev ? prev[18] : ''), '',
    sire ? sire.estado || '' : (prev ? prev[20] || '' : ''), sire ? CP_sireDetalle_(sire) : (prev ? prev[21] || '' : ''), sire ? sire.carpeta || '' : (prev ? prev[22] || '' : '')];
  if (fila) h.getRange(fila, 1, 1, vals.length).setValues([vals]); else h.appendRow(vals);
}

/** Texto corto del estado del SIRE para notas: propuesta vs aceptado. */
function CP_sireDetalle_(s) {
  var p = s.propuesta, a = s.registro, t = [];
  if (p) t.push('propuesta ' + p.n + ' (S/ ' + Number(p.total || 0).toFixed(2) + ')');
  if (a) t.push('aceptado ' + a.n + ' (S/ ' + Number(a.total || 0).toFixed(2) + ')');
  var d = [];
  if ((s.agregados || []).length) d.push('+' + s.agregados.length + ' agregados');
  if ((s.quitados || []).length) d.push('−' + s.quitados.length + ' quitados');
  if ((s.cambiados || []).length) d.push(s.cambiados.length + ' con otro importe');
  return t.join(' · ') + (d.length ? ' · ' + d.join(', ') : '') + (s.versiones_nuevas ? ' · versión anterior guardada' : '');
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

/* ============================================================ 📊 panel (diseño 12/2026) */

var CP_PNL_ = { COLS: 20, MAPA: { '✅': ['#DCFCE7', '#166534'], '🔁': ['#EDE9FE', '#5B21B6'], '🟡': ['#FEF9C3', '#854D0E'], '⏳': ['#FEF3C7', '#92400E'],
  '⚠️': ['#FFE4E6', '#9F1239'], '❌': ['#FEE2E2', '#991B1B'], '·': ['#FFFFFF', '#CBD5E1'] } };

function CP_menuPanel() { CP_panel_(); SpreadsheetApp.getActive().toast('Panel actualizado.', CP_.TITULO, 4); }

/** Estado de un mes de una empresa (compras + ventas) → [ícono, nota, comprobantes, ventas S/, compras S/]. */
function CP_pnlMes_(est, ruc, per, libros) {
  var ic = '·', nota = [], n = 0, ve = 0, co = 0, peso = { '·': 0, '✅': 1, '🟡': 2, '🔁': 3, '⏳': 4, '⚠️': 5, '❌': 6 };
  libros.forEach(function (lib) {
    var x = est[CP_estClave_(ruc, per, lib)], nom = lib === 'venta' ? '💰 Ventas' : '🛒 Compras';
    if (!x) { nota.push(nom + ': sin descargar'); return; }
    var c = +x[3] || 0, falta = +x[5] || 0, err = String(x[19] || ''), sire = String(x[20] || '');
    var i = err && !c ? '❌' : falta ? '⏳' : /^🔁/.test(sire) ? '🔁' : /^🟡/.test(sire) ? '🟡' : /^⚠/.test(sire) ? '⚠️' : '✅';
    if (peso[i] > peso[ic]) ic = i;
    n += c;
    if (lib === 'venta') ve += +x[9] || 0; else co += +x[9] || 0;
    nota.push(nom + ': ' + c + ' comprobante(s)' + (falta ? ' · faltan ' + falta : '') + ' · total S/ ' + Number(x[9] || 0).toFixed(2) + ' · IGV S/ ' + Number(x[8] || 0).toFixed(2) +
      (sire ? '\n   SIRE: ' + sire + (x[21] ? ' — ' + x[21] : '') : '') + (+x[13] ? '\n   ⚠ observados SUNAT: ' + x[13] : '') + (+x[14] ? '\n   ⛔ SSCO: ' + x[14] : '') +
      (err ? '\n   ❌ ' + err : '') + '\n   actualizado ' + String(x[16]).slice(0, 16));
  });
  return [ic, nota.join('\n'), n, ve, co];
}

function CP_panel_(anio) {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_PANEL) || ss.insertSheet(CP_.H_PANEL, 0), N = CP_PNL_.COLS;
  var est = CP_estados_(), anios = {}, liq = {};
  try { liq = CP_liqResultados_(); } catch (e) {}
  Object.keys(est).forEach(function (k) { anios[String(est[k][2]).slice(0, 4)] = 1; });
  anios[String(new Date().getFullYear())] = 1;
  anio = String(anio || h.getRange('C2').getValue() || CP_mesAtras_(1).slice(0, 4));
  var lista = Object.keys(anios).sort().reverse(), emp = CP_empresas_(false), libros = CP_cfg_().libros || ['compra', 'venta'];
  var hoy = Utilities.formatDate(new Date(), CP_.ZONA, 'yyyyMM'), mesesHasta = anio < hoy.slice(0, 4) ? 12 : anio > hoy.slice(0, 4) ? 0 : Math.max(0, +hoy.slice(4) - 1);

  h.clear(); h.clearNotes(); h.setConditionalFormatRules([]);
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations(); } catch (e) {}
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}
  CP_recortar_(h, 14 + emp.length + Math.ceil(emp.length / 4) * 5 + 6, N);
  h.getRange(1, 1, h.getMaxRows(), N).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle').setFontColor('#0F172A');
  h.setHiddenGridlines(true);
  h.setColumnWidth(1, 160); h.setColumnWidth(2, 40);
  for (var c = 3; c <= 14; c++) h.setColumnWidth(c, 50);
  [80, 110, 110, 84, 84, 84].forEach(function (w, i) { h.setColumnWidth(15 + i, w); });

  // ── cabecera
  h.getRange(1, 1, 1, N).merge().setValue('  ⚡ Kontaflux').setFontSize(20).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(CP_.ACENTO);
  h.setRowHeight(1, 46);
  h.getRange('A2').setValue('  Año').setFontColor(CP_.GRIS).setFontWeight('bold');
  h.getRange('C2:D2').merge();
  h.getRange('C2').setValue(anio).setFontWeight('bold').setFontSize(13).setHorizontalAlignment('center').setBackground('#E0E7FF').setFontColor('#3730A3')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(lista, true).build());
  h.getRange(2, 6, 1, N - 5).merge().setValue('Compras y ventas del SIRE con XML, datos, PDF, versiones del SIRE y liquidación de IGV · actualizado ' + CP_ahora_().slice(0, 16))
    .setFontColor(CP_.GRIS).setFontSize(9).setHorizontalAlignment('right');
  h.setRowHeight(2, 30);

  // ── números del año
  var filas = [], notas = [], fondos = [], colores = [], tot = { n: 0, ve: 0, co: 0, ok: 0, meses: 0, alDia: 0, igvV: 0, igvC: 0 }, porEmp = [];
  emp.forEach(function (e) {
    var f = [e.nombre + (e.activa ? '' : ' (inactiva)'), ''], nt = ['', ''], fo = ['#FFFFFF', '#FFFFFF'], fc = ['#0F172A', '#0F172A'];
    var sv = [], sc = [], suma = 0, ultimo = null, todoOk = true, ve = 0, co = 0;
    for (var m = 1; m <= 12; m++) {
      var per = anio + ('0' + m).slice(-2), x = CP_pnlMes_(est, e.ruc, per, libros), col = CP_PNL_.MAPA[x[0]];
      f.push(x[0]); nt.push(CP_.MESES[m] + ' ' + anio + '\n' + x[1]); fo.push(col[0]); fc.push(col[1]);
      sv.push(Math.round(x[3])); sc.push(Math.round(x[4])); suma += x[2]; ve += x[3]; co += x[4];
      if (x[0] !== '·') ultimo = { m: m, ic: x[0] };
      if (m <= mesesHasta && e.activa) { tot.meses++; if (x[0] === '✅' || x[0] === '🔁' || x[0] === '🟡') tot.ok++; else todoOk = false; }
      libros.forEach(function (lib) { var z = est[CP_estClave_(e.ruc, per, lib)]; if (z) { if (lib === 'venta') tot.igvV += +z[8] || 0; else tot.igvC += +z[8] || 0; } });
    }
    if (e.activa && todoOk) tot.alDia++;
    tot.n += suma; tot.ve += ve; tot.co += co;
    var spark = function (v, color) { return v.some(function (z) { return z; }) ? '=SPARKLINE({' + v.join(',') + '},{"charttype","column";"color","' + color + '";"empty","zero"})' : ''; };
    var lk = function (id, txt) { return id ? '=HYPERLINK("https://docs.google.com/spreadsheets/d/' + id + '/edit","' + txt + '")' : '—'; };
    var libC = CP_prop_('CP_LIBRO_' + e.ruc + '_' + anio), libV = CP_prop_('CP_LIBROV_' + e.ruc + '_' + anio), libL = CP_prop_('CP_LIQ_' + e.ruc + '_' + anio);
    f.push(suma || ''); f.push(spark(sv, '#1155CC')); f.push(spark(sc, '#38761D')); f.push(lk(libC, '🛒 Compras')); f.push(lk(libV, '💰 Ventas')); f.push(lk(libL, '🧮 IGV'));
    for (var q = 0; q < 6; q++) { nt.push(''); fo.push(q === 0 ? '#F8FAFC' : '#FFFFFF'); fc.push('#0F172A'); }
    filas.push(f); notas.push(nt); fondos.push(fo); colores.push(fc);
    // para la tarjeta
    var pag = 0, ult = null;
    for (var mm = 1; mm <= 12; mm++) { var l = liq[e.ruc + '|' + anio + ('0' + mm).slice(-2)]; if (l) { pag += +l[11] || 0; if ((+l[3] || +l[4]) && mm <= Math.max(mesesHasta, 1)) ult = l; } }
    porEmp.push({ e: e, ve: ve, co: co, pag: pag, ult: ultimo, liqUlt: ult, ok: todoOk });
  });
  var pagarAnio = porEmp.reduce(function (a, x) { return a + x.pag; }, 0);

  var activas = emp.filter(function (e) { return e.activa; }).length;
  var tiles = [
    ['🏢 EMPRESAS', activas, '0', tot.alDia + ' con todo al día', '#1F3A5F'],
    ['✅ AVANCE DEL AÑO', tot.meses ? tot.ok / tot.meses : 0, '0%', tot.ok + ' de ' + tot.meses + ' meses completos', '#15803D'],
    ['🧾 COMPROBANTES', tot.n, '#,##0', libros.length > 1 ? 'compras y ventas' : (libros[0] === 'venta' ? 'ventas' : 'compras'), '#0E7490'],
    ['💰 VENTAS S/', tot.ve, '#,##0', 'IGV S/ ' + Math.round(tot.igvV).toLocaleString('es-PE'), '#1155CC'],
    ['🛒 COMPRAS S/', tot.co, '#,##0', 'IGV S/ ' + Math.round(tot.igvC).toLocaleString('es-PE'), '#38761D'],
    ['🧮 IGV + RENTA A PAGAR', pagarAnio, '#,##0', 'según las liquidaciones', '#674EA7']];
  tiles.forEach(function (t, i) {
    var c0 = i === 0 ? 1 : 5 + (i - 1) * 3, w = i === 0 || i === tiles.length - 1 ? 4 : 3;   // la primera A:D, la última Q:T
    var r = h.getRange(4, c0, 3, w);
    r.setBackground('#F8FAFC').setBorder(true, true, true, true, false, false, CP_.LINEA, SpreadsheetApp.BorderStyle.SOLID);
    h.getRange(4, c0, 1, w).merge().setValue(t[0]).setFontSize(8).setFontWeight('bold').setFontColor(t[4]).setHorizontalAlignment('center');
    h.getRange(5, c0, 1, w).merge().setValue(Math.round(t[1] * 100) / 100).setNumberFormat(t[2]).setFontSize(18).setFontWeight('bold').setFontColor(t[4]).setHorizontalAlignment('center');
    h.getRange(6, c0, 1, w).merge().setValue(t[3]).setFontSize(8).setFontColor(CP_.GRIS).setHorizontalAlignment('center');
    h.getRange(4, c0, 1, w).setBorder(true, null, null, null, null, null, t[4], SpreadsheetApp.BorderStyle.SOLID_THICK);
  });
  h.setRowHeight(4, 22); h.setRowHeight(5, 36); h.setRowHeight(6, 20);

  // ── mapa del año
  var f0 = 8;
  h.getRange(f0, 1, 1, N).merge().setValue('🗓️  MAPA DEL AÑO  ·  ✅ completo y aceptado  🔁 aceptado con cambios  🟡 solo propuesta  ⏳ faltan archivos  ⚠️ presentado sin comprobantes  ❌ error  · sin descargar')
    .setFontWeight('bold').setFontColor(CP_.ACENTO).setFontSize(9);
  var cab = ['Empresa', ''].concat(CP_.MES3.slice(1)).concat(['Comprob.', 'Ventas', 'Compras', 'Libro', 'Libro', 'Liquidación']);
  h.getRange(f0 + 1, 1, 1, N).setValues([cab]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#334155').setHorizontalAlignment('center').setFontSize(9);
  h.getRange(f0 + 1, 1, 1, 2).merge().setHorizontalAlignment('left');
  if (filas.length) {
    var rg = h.getRange(f0 + 2, 1, filas.length, N);
    rg.setValues(filas).setNotes(notas).setBackgrounds(fondos).setFontColors(colores).setHorizontalAlignment('center');
    for (var i = 0; i < filas.length; i++) h.getRange(f0 + 2 + i, 1, 1, 2).merge().setHorizontalAlignment('left').setFontWeight('bold');
    h.getRange(f0 + 2, 3, filas.length, 12).setFontSize(12);
    h.getRange(f0 + 2, 15, filas.length, 1).setNumberFormat('#,##0').setFontWeight('bold');
    h.getRange(f0 + 1, 1, filas.length + 1, N).setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    try { h.setRowHeightsForced(f0 + 2, filas.length, 28); } catch (e) {}
  } else {
    h.getRange(f0 + 2, 1).setValue('Aún no hay empresas: menú ⚡ Kontaflux → ⚙️ Configuración → 🏢 Empresas: cargar las del grupo.').setFontColor(CP_.GRIS);
  }

  // ── tarjetas por empresa (4 por fila, 5 columnas cada una)
  var fk = f0 + 3 + Math.max(1, filas.length);
  h.getRange(fk, 1, 1, N).merge().setValue('🏢  POR EMPRESA  ·  ' + anio).setFontWeight('bold').setFontColor(CP_.ACENTO).setFontSize(9);
  fk++;
  var M0 = function (v) { return 'S/ ' + Math.round(v).toLocaleString('es-PE'); };
  porEmp.filter(function (x) { return x.e.activa || x.ve || x.co; }).forEach(function (x, i) {
    var r = fk + Math.floor(i / 4) * 5, c0 = 1 + (i % 4) * 5, acento = x.ok ? '#15803D' : '#B45309';
    var l = x.liqUlt, lineas = [
      [x.e.nombre, 'bold', 10, '#0F172A'],
      ['💰 ' + M0(x.ve) + '   🛒 ' + M0(x.co), '', 9, '#334155'],
      ['🧮 A pagar en el año: ' + M0(x.pag) + (l && +l[8] ? '   · saldo a favor ' + M0(+l[8]) : ''), '', 9, x.pag ? '#B91C1C' : '#15803D'],
      [x.ult ? 'Último mes: ' + CP_.MESES[x.ult.m] + ' ' + x.ult.ic + (l && l[12] ? '  · SIRE ' + String(l[12]).slice(0, 2) + String(l[13]).slice(0, 2) : '') : 'Sin descargas en ' + anio, '', 9, CP_.GRIS]];
    lineas.forEach(function (z, k) {
      h.getRange(r + k, c0, 1, 5).merge().setValue(z[0]).setFontWeight(z[1] || 'normal').setFontSize(z[2]).setFontColor(z[3]).setHorizontalAlignment('left');
    });
    h.getRange(r, c0, 4, 5).setBackground(i % 2 ? '#FFFFFF' : '#FBFDFF').setBorder(true, true, true, true, false, false, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    h.getRange(r, c0, 4, 1).setBorder(null, true, null, null, null, null, acento, SpreadsheetApp.BorderStyle.SOLID_THICK);
  });
  var nfil = Math.ceil(porEmp.filter(function (x) { return x.e.activa || x.ve || x.co; }).length / 4);
  var fin = fk + nfil * 5;
  h.getRange(fin, 1, 1, N).merge().setValue('Pase el mouse por un mes para ver sus números y el estado del SIRE. Cambie el año en la celda de arriba. ' +
    'Consolidado de IGV de todas las empresas: pestaña 🧮 Consolidado IGV.').setFontColor(CP_.GRIS).setFontSize(8);
  h.setFrozenRows(2);
  ss.setActiveSheet(h);
}

/** Al cambiar el año (o el mes) arriba, se rehace el panel o el consolidado. */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var h = e.range.getSheet(), a1 = e.range.getA1Notation();
    if (h.getName() === CP_.H_PANEL && (a1 === 'C2' || a1 === 'C2:D2')) CP_panel_(String(e.value || ''));
    if (h.getName() === CP_.H_CONS) CP_consEditar_(e);   // filtros de la fila 2 o casillas ☑
  } catch (x) { console.warn(x); }
}
