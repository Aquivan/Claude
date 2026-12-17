/**
 * ⚡ Kontaflux — CP_Liquidacion.js: 🧮 Liquidación de IGV por empresa y año (con fórmulas a la vista) y 🗂️ estado del SIRE.
 *
 * Un libro «🧮 Liquidación IGV AAAA · Empresa» en la carpeta del año de la empresa, con:
 *   🧮 Liquidación  → 12 meses; columnas principales a la vista y el detalle en grupos que se abren con [+].
 *                     Todo es fórmula (SUMAR.SI.CONJUNTO sobre _Datos). Si alguien escribe encima de una fórmula, la celda
 *                     queda marcada «✏️ editado» (color + nota con la fórmula original) y se respeta al actualizar.
 *                     Percepciones y retenciones se escriben a mano (celdas amarillas).
 *   🗂️ SIRE        → por mes y libro: propuesta y registro aceptado (cantidad, total, diferencias, archivos en Drive).
 *   ⚙️ Parámetros  → saldo a favor inicial, prorrata DGNG, percepciones/retenciones iniciales, coeficiente de renta.
 *   _Datos          → (oculta) los importes de cada comprobante por casilla del SIRE.
 * Se puede apagar en ⚙️ Opciones («Liquidación de IGV»). Si algo falla, no detiene la descarga.
 */

var CP_LIQ_VER_ = '8';   // súbalo cada vez que cambien las columnas: así los libros que ya existen se rehacen solos
/** 🟣 Lo escrito a mano se pinta de fucsia (fondo de la celda). Opción ⚙️ «manoFucsia» (apagada = naranja como antes, sin marcar percepciones/retenciones). */
var CP_MANO_ = { bg: '#F0ABFC', fg: '#701A75', bgViejo: '#FFEDD5', fgViejo: '#C2410C' };
function CP_manoFucsia_() { try { return CP_cfg_().manoFucsia !== false; } catch (e) { return true; } }
/** La versión guardada en el libro lleva la opción: al cambiarla, el libro se rehace solo (conservando lo escrito a mano). */
function CP_liqVer_() { return CP_LIQ_VER_ + (CP_manoFucsia_() ? '' : '-sinfucsia'); }
var CP_LIQ_H_ = { LIQ: '🧮 Liquidación', SIRE: '🗂️ SIRE', PAR: '⚙️ Parámetros', DAT: '_Datos' };
var CP_LIQ_CAMPOS_ = ['exp', 'bi', 'dbi', 'igv', 'digv', 'exo', 'inaf', 'bivap', 'ivap', 'bdg', 'idg', 'bdgng', 'idgng', 'bdng', 'idng', 'ng', 'isc', 'icb', 'otros', 'total', 'ajigv'];
// ajigv: ✏️ cuánto cambió el IGV de compras por los ajustes posteriores del SIRE (informativo: ya está dentro del IGV crédito)
var CP_LIQ_F0_ = 6;   // primera fila de meses (6 a 17) · 18 = total

/** Letra de una columna (1 → A). */
function CP_colL_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

/** Las columnas de la liquidación. g: grupo · d: detalle (se agrupa y se pliega) · m: se llena a mano · f(r, L): fórmula. */
function CP_liqCols_() {
  var P = "'" + CP_LIQ_H_.PAR + "'!", D = CP_LIQ_H_.DAT + '!';
  var dc = function (campo) { return D + '$' + CP_colL_(7 + CP_LIQ_CAMPOS_.indexOf(campo)) + ':$' + CP_colL_(7 + CP_LIQ_CAMPOS_.indexOf(campo)); };
  var S = function (r, campo, lib, origen) {
    return 'SUMIFS(' + dc(campo) + ',' + D + '$B:$B,$B' + r + ',' + D + '$C:$C,"' + lib + '"' + (origen ? ',' + D + '$D:$D,' + (/&/.test(origen) ? origen : '"' + origen + '"') : '') + ')';
  };
  // 🟡 No anotados: van en _Datos con libro «CN» (nunca «C»), así NO entran en ninguna suma de compras ni en el cálculo.
  // En su columna Origen llevan el último período en que aún se pueden anotar (emisión + 12 meses, Ley 29215 art. 2).
  var HOY = '(YEAR(TODAY())*100+MONTH(TODAY()))';
  var NA = function (r, origen) { return S(r, 'idg', 'CN', origen) + '+' + S(r, 'idgng', 'CN', origen) + '+' + S(r, 'idng', 'CN', origen); };
  var M = '#,##0.00;[Red]-#,##0.00;"–"', E = '#,##0;[Red]-#,##0;"–"';
  return [
    { k: 'mes', t: 'Mes', w: 64 },
    { k: 'per', t: 'Período', w: 64, fmt: '0' },
    { k: 'sv', t: 'SIRE ventas', w: 150, f: function (r) { return 'IFERROR(INDEX(\'' + CP_LIQ_H_.SIRE + '\'!$D:$D,MATCH($B' + r + '&"|V",\'' + CP_LIQ_H_.SIRE + '\'!$A:$A,0)),"·")'; } },
    { k: 'sc', t: 'SIRE compras', w: 150, f: function (r) { return 'IFERROR(INDEX(\'' + CP_LIQ_H_.SIRE + '\'!$D:$D,MATCH($B' + r + '&"|C",\'' + CP_LIQ_H_.SIRE + '\'!$A:$A,0)),"·")'; } },
    // 💰 ventas  (sin «IGV débito del mes / de meses anteriores» ni «Gravadas del mes / de meses anteriores»: las ventas se anotan en su mes)
    { k: 'vg', g: 'v', t: 'Ventas gravadas', fmt: M, f: function (r) { return S(r, 'bi', 'V') + '+' + S(r, 'dbi', 'V') + '+' + S(r, 'bivap', 'V'); } },
    { k: 'vng', g: 'v', t: 'Ventas no gravadas', fmt: M, f: function (r) { return S(r, 'exp', 'V') + '+' + S(r, 'exo', 'V') + '+' + S(r, 'inaf', 'V'); } },
    { k: 'deb', g: 'v', t: 'IGV débito', fmt: M, f: function (r) { return S(r, 'igv', 'V') + '+' + S(r, 'digv', 'V') + '+' + S(r, 'ivap', 'V'); } },
    { k: 'vexp', g: 'v', d: 1, t: 'Exportación', fmt: M, f: function (r) { return S(r, 'exp', 'V'); } },
    { k: 'vexo', g: 'v', d: 1, t: 'Exonerado', fmt: M, f: function (r) { return S(r, 'exo', 'V'); } },
    { k: 'vina', g: 'v', d: 1, t: 'Inafecto', fmt: M, f: function (r) { return S(r, 'inaf', 'V'); } },
    { k: 'votr', g: 'v', d: 1, t: 'ISC, ICBPER y otros', fmt: M, f: function (r) { return S(r, 'isc', 'V') + '+' + S(r, 'icb', 'V') + '+' + S(r, 'otros', 'V'); } },
    { k: 'vtot', g: 'v', d: 1, t: 'Total ventas (importe total)', fmt: M, f: function (r) { return S(r, 'total', 'V'); },
      h: 'Suma del «Total» de cada comprobante de venta del mes: base + IGV + exonerado + inafecto + exportación + ISC, ICBPER y otros (las notas de crédito restan). Sirve para cuadrar con el registro.' },
    { k: 'vn', g: 'v', d: 1, t: 'N.° comprobantes', fmt: '0;-0;"–"', f: function (r) { return 'COUNTIFS(' + D + '$B:$B,$B' + r + ',' + D + '$C:$C,"V")'; } },
    // 🛒 compras  (a: títulos anteriores de la columna, para conservar lo escrito a mano al rehacer el libro)
    { k: 'cg', g: 'c', t: 'Compras gravadas (DG)', fmt: M, f: function (r) { return S(r, 'bdg', 'C'); } },
    { k: 'cmes', g: 'c', t: 'IGV crédito del mes', fmt: M, f: function (r) { return S(r, 'idg', 'C', 'Del mes'); },
      h: 'IGV de las facturas emitidas en este mismo mes y anotadas en el SIRE de este mes.' },
    { k: 'cant', g: 'c', t: 'IGV crédito de meses anteriores', a: ['IGV crédito de otros meses'], fmt: M, f: function (r, L) { return L('cre') + r + '-' + L('cmes') + r; },
      h: 'IGV de facturas emitidas en meses anteriores (dentro de los 12 meses) que se anotaron en este mes. La nota de cada celda dice de qué meses vienen.' },
    { k: 'cre', g: 'c', t: 'IGV crédito usado (total)', a: ['IGV crédito (DG)'], fmt: M, f: function (r) { return S(r, 'idg', 'C'); },
      h: 'IGV de compras que entra al cálculo = del mes + de meses anteriores. La prorrata DGNG (en el detalle [+]) se resta aparte en «IGV del mes».' },
    { k: 'cng', g: 'c', t: 'Compras no gravadas', fmt: M, f: function (r) { return S(r, 'ng', 'C'); } },
    { k: 'caj', g: 'c', t: '✏️ IGV por ajustes posteriores', fmt: M, f: function (r) { return S(r, 'ajigv', 'C'); },
      h: 'SOLO INFORMATIVO (ya está incluido en el IGV crédito: NO se suma otra vez). Cuánto subió (+) o bajó (−) el IGV de compras del mes ' +
        'por los ajustes posteriores que se hicieron en el SIRE. El detalle de cada factura está en Observaciones del libro de compras.' },
    { k: 'cna', g: 'c', t: '🟡 IGV no usado (no anotado)', fmt: M, f: function (r) { return NA(r); },
      h: 'SOLO INFORMATIVO (no entra en el cálculo). IGV de facturas que estuvieron en la propuesta del SIRE y no se anotaron en ningún registro aceptado del año. ' +
        'Sale en el último mes en que aparecieron. Detalle [+]: cuánto aún está a tiempo (12 meses) y cuánto ya venció.' },
    { k: 'crp', g: 'c', d: 1, t: 'IGV DGNG que se usa (prorrata)', fmt: M, f: function (r) { return 'ROUND(' + S(r, 'idgng', 'C') + '*' + P + '$B$4,2)'; },
      h: 'Sí entra en el cálculo: se resta en «IGV del mes». Solo tiene cifra si en el SIRE se anotaron compras como «gravadas y no gravadas» (DGNG).' },
    { k: 'cbgn', g: 'c', d: 1, t: 'Base DGNG', fmt: M, f: function (r) { return S(r, 'bdgng', 'C'); } },
    { k: 'cign', g: 'c', d: 1, t: 'IGV DGNG (total)', fmt: M, f: function (r) { return S(r, 'idgng', 'C'); } },
    { k: 'cbn', g: 'c', d: 1, t: 'Base DNG', fmt: M, f: function (r) { return S(r, 'bdng', 'C'); } },
    { k: 'cin', g: 'c', d: 1, t: 'IGV DNG (no da crédito)', fmt: M, f: function (r) { return S(r, 'idng', 'C'); } },
    { k: 'cotr', g: 'c', d: 1, t: 'ISC, ICBPER y otros', fmt: M, f: function (r) { return S(r, 'isc', 'C') + '+' + S(r, 'icb', 'C') + '+' + S(r, 'otros', 'C'); } },
    { k: 'ctot', g: 'c', d: 1, t: 'Total compras (importe total)', fmt: M, f: function (r) { return S(r, 'total', 'C'); },
      h: 'Suma del «Total» de cada comprobante de compra anotado en el mes: bases DG, DGNG y DNG + sus IGV + no gravado + ISC, ICBPER y otros (las notas de crédito restan). No incluye los 🟡 no anotados.' },
    { k: 'cn', g: 'c', d: 1, t: 'N.° comprobantes', fmt: '0;-0;"–"', f: function (r) { return 'COUNTIFS(' + D + '$B:$B,$B' + r + ',' + D + '$C:$C,"C")'; } },
    { k: 'cnant', g: 'c', d: 1, t: 'N.° de meses anteriores', fmt: '0;-0;"–"', f: function (r) { return 'COUNTIFS(' + D + '$B:$B,$B' + r + ',' + D + '$C:$C,"C",' + D + '$D:$D,"Anterior")'; } },
    { k: 'cnn', g: 'c', d: 1, t: '🟡 N.° no anotados', fmt: '0;-0;"–"', f: function (r) { return 'COUNTIFS(' + D + '$B:$B,$B' + r + ',' + D + '$C:$C,"CN")'; } },
    { k: 'cnat', g: 'c', d: 1, t: '🟡 No usado: aún a tiempo', fmt: M, f: function (r) { return NA(r, '">="&' + HOY); },
      h: 'Parte del IGV no usado que todavía se puede anotar (no pasaron los 12 meses desde el mes siguiente a su emisión). Se recalcula sola cada día.' },
    { k: 'cnav', g: 'c', d: 1, t: '🟡 No usado: ya vencido', fmt: M, f: function (r) { return NA(r, '"<"&' + HOY); },
      h: 'Parte del IGV no usado cuyo plazo de 12 meses ya pasó.' },
    // 🧮 IGV
    { k: 'igvm', g: 'i', t: 'IGV del mes', fmt: M, f: function (r, L) { return L('deb') + r + '-' + L('cre') + r + '-' + L('crp') + r; } },
    { k: 'sfa', g: 'i', t: 'Saldo a favor anterior', fmt: M, f: function (r, L) { return r === CP_LIQ_F0_ ? P + '$B$3' : L('sfp') + (r - 1); } },
    { k: 'neto', g: 'i', t: 'IGV neto', fmt: M, f: function (r, L) { return L('igvm') + r + '-' + L('sfa') + r; } },
    { k: 'sfp', g: 'i', t: 'Saldo a favor que pasa', fmt: M, f: function (r, L) { return 'MAX(0,-' + L('neto') + r + ')'; } },
    // 🧾 percepciones y retenciones
    { k: 'per_', g: 'p', m: 1, t: 'Percepciones del mes', fmt: M },
    { k: 'ret', g: 'p', m: 1, t: 'Retenciones del mes', fmt: M },
    { k: 'pra', g: 'p', t: 'De meses anteriores', fmt: M, f: function (r, L) { return r === CP_LIQ_F0_ ? P + '$B$5' : L('prp') + (r - 1); } },
    { k: 'pagar', g: 'p', t: 'IGV a pagar', fmt: E, f: function (r, L) { return 'ROUND(MAX(0,MAX(0,' + L('neto') + r + ')-(' + L('per_') + r + '+' + L('ret') + r + '+' + L('pra') + r + ')),0)'; } },
    { k: 'prp', g: 'p', t: 'Percep./ret. que pasan', fmt: M, f: function (r, L) { return 'MAX(0,' + L('per_') + r + '+' + L('ret') + r + '+' + L('pra') + r + '-MAX(0,' + L('neto') + r + '))'; } },
    // 📈 renta
    { k: 'ing', g: 'r', t: 'Ingresos netos', fmt: M, f: function (r, L) { return L('vg') + r + '+' + L('vng') + r; } },
    { k: 'coef', g: 'r', t: 'Coeficiente', fmt: '0.00%', f: function () { return P + '$B$6'; } },
    { k: 'renta', g: 'r', t: 'Renta a cuenta', fmt: E, f: function (r, L) { return 'ROUND(MAX(0,' + L('ing') + r + ')*' + L('coef') + r + ',0)'; } },
    // ✅
    { k: 'total', g: 't', t: 'TOTAL A PAGAR', fmt: E, w: 110, f: function (r, L) { return L('pagar') + r + '+' + L('renta') + r; } },
    { k: 'edit', g: 't', t: '✏️', w: 84 }
  ];
}

var CP_LIQ_GRUPOS_ = { v: ['💰 VENTAS', '#1155CC'], c: ['🛒 COMPRAS', '#38761D'], i: ['🧮 IGV', '#674EA7'], p: ['🧾 PERCEPCIONES Y RETENCIONES', '#B45F06'],
  r: ['📈 RENTA', '#A64D79'], t: ['✅ RESULTADO', '#0F172A'] };

/** {clave: n.° de columna}. */
function CP_liqIdx_() { var o = {}; CP_liqCols_().forEach(function (c, i) { o[c.k] = i + 1; }); return o; }

/* ============================================================ libro */

function CP_liqNombre_(ruc, anio) { return '🧮 Liquidación IGV ' + anio + ' · ' + (CP_empresa_(ruc).nombre || ruc); }

var CP_LIQ_REHECHO_ = {};   // libros cuya hoja se rehízo en esta ejecución (hay que volver a poner las notas)
function CP_liqLibro_(ruc, anio, crear) {
  var k = 'CP_LIQ_' + ruc + '_' + anio, id = CP_prop_(k), libro = null;
  if (id) { try { if (!DriveApp.getFileById(id).isTrashed()) libro = SpreadsheetApp.openById(id); } catch (e) {} }
  if (!libro) {
    var emp = CP_carpetaEmpresa_(ruc), ia = emp.getFoldersByName(String(anio));
    var cAnio = ia.hasNext() ? ia.next() : (crear ? emp.createFolder(String(anio)) : null);
    if (!cAnio) return null;
    var it = cAnio.getFilesByName(CP_liqNombre_(ruc, anio));
    if (it.hasNext()) libro = SpreadsheetApp.open(it.next());
    else if (!crear) return null;
    else { libro = SpreadsheetApp.create(CP_liqNombre_(ruc, anio)); DriveApp.getFileById(libro.getId()).moveTo(cAnio); }
    CP_props_().setProperty(k, libro.getId());
  }
  if (crear && CP_liqPreparar_(libro, ruc, anio)) CP_LIQ_REHECHO_[libro.getId()] = true;
  return libro;
}

/** Pone al día el diseño de un libro que ya existe ANTES de leerlo por posición de columna (consolidado, ↩️ volver,
 *  quitar no anotados). Si lo rehízo, repone la fórmula de «Retenciones del mes» (CRE recibidos), como CP_liqMes_. */
function CP_liqAlDia_(libro, ruc, anio) {
  if (!libro || !CP_liqPreparar_(libro, ruc, String(anio))) return;
  SpreadsheetApp.flush();
  try { CP_liqRetenciones_(libro, ruc, String(anio)); } catch (e) { try { CP_log_('⚠️ Liquidación', CP_empresa_(ruc).nombre, 'CRE recibidos: ' + e.message); } catch (z) {} }
}

/** _Datos de un libro viejo puede tener menos columnas que los campos actuales: se agregan (vacías) antes de leerlo. */
function CP_liqAncho_(hd) {
  var nc = 6 + CP_LIQ_CAMPOS_.length;
  if (hd && hd.getMaxColumns() < nc) hd.insertColumnsAfter(hd.getMaxColumns(), nc - hd.getMaxColumns());
  return hd;
}

/** Arma las pestañas si faltan o si cambió el diseño (conserva lo escrito a mano). → true si rehízo la hoja. */
function CP_liqPreparar_(libro, ruc, anio) {
  var ver = '';
  try { libro.getDeveloperMetadata().forEach(function (m) { if (m.getKey() === 'kf_liq_ver') ver = m.getValue(); }); } catch (e) {}
  if (ver === CP_liqVer_() && libro.getSheetByName(CP_LIQ_H_.LIQ)) return false;
  libro.setSpreadsheetTimeZone(CP_.ZONA);
  try { libro.setSpreadsheetLocale('es_PE'); } catch (e) {}
  var hl = libro.getSheetByName(CP_LIQ_H_.LIQ);
  if (!hl) { var p0 = libro.getSheets()[0]; hl = p0.getName() === 'Hoja 1' || p0.getName() === 'Sheet1' ? p0.setName(CP_LIQ_H_.LIQ) : libro.insertSheet(CP_LIQ_H_.LIQ, 0); }
  if (!libro.getSheetByName(CP_LIQ_H_.SIRE)) CP_liqHojaSire_(libro.insertSheet(CP_LIQ_H_.SIRE, 1));
  if (!libro.getSheetByName(CP_LIQ_H_.PAR)) CP_liqHojaPar_(libro.insertSheet(CP_LIQ_H_.PAR, 2));
  var hd = libro.getSheetByName(CP_LIQ_H_.DAT), ncD = 6 + CP_LIQ_CAMPOS_.length;
  if (!hd) { hd = libro.insertSheet(CP_LIQ_H_.DAT); hd.setFrozenRows(1); hd.hideSheet(); }
  // _Datos más angosto que los campos (p. ej. al sumarse «ajigv»): se agregan las columnas que faltan y se repone el encabezado
  if (hd.getMaxColumns() < ncD) hd.insertColumnsAfter(hd.getMaxColumns(), ncD - hd.getMaxColumns());
  hd.getRange(1, 1, 1, ncD).setValues([['Clave', 'Período', 'Libro', 'Origen', 'Fecha', 'Comprobante'].concat(CP_LIQ_CAMPOS_)]).setFontWeight('bold');
  CP_liqHojaLiq_(hl, ruc, anio);
  try {
    libro.getDeveloperMetadata().forEach(function (m) { if (m.getKey() === 'kf_liq_ver') m.remove(); });
    libro.addDeveloperMetadata('kf_liq_ver', CP_liqVer_());
  } catch (e) {}
  return true;
}

function CP_liqHojaPar_(h) {
  h.getRange('A1').setValue('⚙️ Parámetros de la liquidación').setFontSize(14).setFontWeight('bold').setFontColor(CP_.ACENTO);
  h.getRange('A2').setValue('Cambie solo las celdas amarillas. La 🧮 Liquidación las usa en sus fórmulas.').setFontColor(CP_.GRIS);
  h.getRange('A3:C6').setValues([
    ['Saldo a favor de IGV al inicio del año (S/)', 0, 'El de diciembre del año anterior (casilla 145 / saldo que pasa).'],
    ['Prorrata del IGV de compras DGNG (%)', 1, '100% si todo es gravado; si hay ventas no gravadas, el % del art. 6 del Reglamento.'],
    ['Percepciones y retenciones no aplicadas al inicio (S/)', 0, 'Lo que quedó pendiente al cierre del año anterior.'],
    ['Coeficiente de renta (pago a cuenta)', 0.015, '1.5% o el coeficiente que corresponda; en un mes distinto puede escribirse encima en la liquidación.']]);
  h.getRange('B3:B6').setBackground('#FEF9C3').setFontWeight('bold');
  h.getRange('B3').setNumberFormat('#,##0.00'); h.getRange('B5').setNumberFormat('#,##0.00'); h.getRange('B4').setNumberFormat('0.00%'); h.getRange('B6').setNumberFormat('0.00%');
  h.setColumnWidth(1, 360); h.setColumnWidth(2, 120); h.setColumnWidth(3, 560);
  h.getRange('C3:C6').setFontColor(CP_.GRIS).setFontSize(9);
  h.getRange(1, 1, h.getMaxRows(), 3).setFontFamily('Arial');
  h.setHiddenGridlines(true);
}

var CP_LIQ_SCOLS_ = ['Clave', 'Mes', 'Libro', 'Estado', 'Propuesta: comprob.', 'Propuesta: total S/', 'Aceptado: comprob.', 'Aceptado: total S/', 'Agregados', 'Quitados', 'Con otro importe', 'Revisado', 'Archivos'];

function CP_liqHojaSire_(h) {
  CP_encabezado_(h, CP_LIQ_SCOLS_, [60, 90, 80, 210, 110, 130, 110, 130, 90, 90, 110, 130, 130]);
  h.hideColumns(1);
  h.setFrozenColumns(3);
  var r = h.getRange('D2:D300');
  h.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✅').setBackground('#DCFCE7').setRanges([r]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🔁').setBackground('#EDE9FE').setFontColor('#5B21B6').setRanges([r]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🟡').setBackground('#FEF9C3').setRanges([r]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⚠').setBackground('#FEE2E2').setFontColor('#991B1B').setRanges([r]).build()]);
}

/** La pestaña 🧮 Liquidación: títulos, grupos, fórmulas, formatos. Conserva lo escrito a mano (por título de columna). */
function CP_liqHojaLiq_(h, ruc, anio) {
  var cols = CP_liqCols_(), n = cols.length, I = CP_liqIdx_(), F0 = CP_LIQ_F0_;
  var L = function (k) { return CP_colL_(I[k]); };
  // lo que había escrito a mano (si es una versión anterior del diseño)
  var previo = {};
  if (h.getLastRow() >= F0 + 11) {
    var tit = h.getRange(5, 1, 1, h.getLastColumn()).getValues()[0], fo = h.getRange(F0, 1, 12, tit.length).getFormulas(), va = h.getRange(F0, 1, 12, tit.length).getValues();
    tit.forEach(function (t, j) { for (var i = 0; i < 12; i++) if (!fo[i][j] && va[i][j] !== '' && j > 1) (previo[t] = previo[t] || {})[i] = va[i][j]; });
  }
  h.clear(); h.clearNotes(); h.setConditionalFormatRules([]);
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}
  CP_liqQuitarGrupos_(h);   // los grupos [+] del diseño anterior: si quedaran, se juntan con los nuevos y esconden columnas
  CP_recortar_(h, 22, n);
  h.getRange(1, 1, h.getMaxRows(), n).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  h.setHiddenGridlines(true);

  // 📌 filas 1-3 combinadas en dos partes (A:B y C:fin) para poder inmovilizar «Mes» y «Período» al deslizar a la derecha
  h.getRange(1, 1, 1, 2).merge().setValue('🧮 ' + anio).setFontSize(16).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(CP_.ACENTO).setHorizontalAlignment('center');
  h.getRange(1, 3, 1, n - 2).merge().setValue('Liquidación de IGV y renta ' + anio).setFontSize(16).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(CP_.ACENTO);
  h.setRowHeight(1, 38);
  h.getRange(2, 1, 1, 2).merge();
  h.getRange(2, 3, 1, n - 2).merge().setValue((CP_empresa_(ruc).nombre || '') + ' · RUC ' + ruc + ' · datos del SIRE descargados con ⚡ Kontaflux').setFontColor(CP_.GRIS);
  h.getRange(3, 1, 1, 2).merge();
  h.getRange(3, 3, 1, n - 2).merge().setValue('Todo es fórmula. Puede escribir encima de cualquier cifra: quedará marcada ✏️ (fondo fucsia, con la fórmula original en la nota). ' +
    'Percepciones y retenciones van a mano (amarillo). Abra el detalle con los botones [+] de arriba. Parámetros en ⚙️.').setFontColor(CP_.GRIS).setFontSize(9);

  // fila 4: grupos · fila 5: títulos
  var g0 = null;
  for (var j = 0; j <= n; j++) {
    var g = j < n ? cols[j].g || '' : '#';
    if (g0 === null) { g0 = { g: g, c: j }; continue; }
    if (g !== g0.g) {
      if (g0.g && CP_LIQ_GRUPOS_[g0.g]) h.getRange(4, g0.c + 1, 1, j - g0.c).merge().setValue(CP_LIQ_GRUPOS_[g0.g][0]).setBackground(CP_LIQ_GRUPOS_[g0.g][1])
        .setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
      g0 = { g: g, c: j };
    }
  }
  h.getRange(5, 1, 1, n).setValues([cols.map(function (c) { return c.t; })]).setFontWeight('bold').setWrap(true).setHorizontalAlignment('center')
    .setBackgrounds([cols.map(function (c) { return c.g ? (c.d ? '#E2E8F0' : '#CBD5E1') : '#CBD5E1'; })]);
  h.setRowHeight(5, 46);
  h.getRange(5, 1, 1, n).setNotes([cols.map(function (c) { return c.h || ''; })]);   // qué es cada columna (nota del título)

  // meses
  var val = [];
  for (var i = 0; i < 12; i++) {
    var r = F0 + i, fila = [];
    cols.forEach(function (c) {
      if (c.k === 'mes') return fila.push(CP_.MESES[i + 1]);
      if (c.k === 'per') return fila.push(+(anio + ('0' + (i + 1)).slice(-2)));
      if (c.k === 'edit') return fila.push('=' + CP_liqFormulaEdit_(cols, r));
      var pv = previo[c.t] || (c.a || []).map(function (t) { return previo[t]; }).filter(function (x) { return x; })[0];   // también con el título anterior
      if (c.m) fila.push(pv && pv[i] !== undefined ? pv[i] : '');
      else if (pv && pv[i] !== undefined) fila.push(pv[i]);   // ✏️ lo que el usuario escribió
      else fila.push('=' + c.f(r, L));
    });
    val.push(fila);
  }
  h.getRange(F0, 1, 12, n).setValues(val);
  // total del año
  var tot = cols.map(function (c, j) {
    if (c.k === 'mes') return 'TOTAL';
    if (!c.g || /^(sfa|sfp|pra|prp|coef|edit|neto)$/.test(c.k)) return '';
    return '=SUM(' + CP_colL_(j + 1) + F0 + ':' + CP_colL_(j + 1) + (F0 + 11) + ')';
  });
  h.getRange(F0 + 12, 1, 1, n).setValues([tot]).setFontWeight('bold').setBackground('#E2E8F0');
  cols.forEach(function (c, j) { if (c.fmt) h.getRange(F0, j + 1, 13, 1).setNumberFormat(c.fmt); h.setColumnWidth(j + 1, c.w || (c.d ? 104 : 116)); });
  h.getRange(F0, 1, 12, 1).setFontWeight('bold');
  h.getRange(F0, 2, 13, 1).setFontColor(CP_.GRIS);
  h.getRange(F0, I.per_, 12, 2).setBackground('#FEF9C3');
  [I.cna, I.cnn, I.cnat, I.cnav].forEach(function (j) { h.getRange(4 + 1, j, 1, 1).setBackground('#FEF3C7'); h.getRange(F0, j, 13, 1).setFontColor('#92400E').setFontStyle('italic'); });   // 🟡 solo informativo
  h.getRange(F0, I.total, 13, 1).setFontWeight('bold').setFontSize(11);
  h.getRange(F0, I.pagar, 13, 1).setFontWeight('bold');
  h.getRange(4, 1, 15, n).setBorder(true, true, true, true, true, true, CP_.LINEA, SpreadsheetApp.BorderStyle.SOLID);
  try { h.setRowHeightsForced(F0, 13, 24); } catch (e) {}
  h.setFrozenRows(5);
  // 📌 «Mes» y «Período» quedan fijos al deslizar (los títulos de arriba ya no cruzan esa línea). Si fallara, sigue igual.
  try { h.setFrozenColumns(2); } catch (e) { try { CP_log_('🧮 Liquidación', '', 'no se inmovilizaron columnas: ' + e.message); } catch (z) {} }

  // colores: ✏️ editado, a pagar, saldo a favor, estado SIRE
  var forms = [], R = function (k, filas) { return h.getRange(F0, I[k], filas || 12, 1); };
  cols.forEach(function (c) { if (c.f) forms.push(R(c.k)); });
  var a0 = CP_colL_(forms[0].getColumn()) + F0;   // la fórmula es relativa a la primera celda del primer rango
  var fuc = CP_manoFucsia_(), mBg = fuc ? CP_MANO_.bg : CP_MANO_.bgViejo, mFg = fuc ? CP_MANO_.fg : CP_MANO_.fgViejo;
  var reglas = [SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(LEN(' + a0 + ')>0,NOT(ISFORMULA(' + a0 + ')))')
    .setBackground(mBg).setFontColor(mFg).setBold(true).setRanges(forms).build()];
  // 🟣 Percepciones y retenciones escritas a mano (las retenciones que llegan solas de los CRE son fórmula: siguen amarillas)
  if (fuc) { var p0 = L('per_') + F0; reglas.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(LEN(' + p0 + ')>0,NOT(ISFORMULA(' + p0 + ')))')
    .setBackground(mBg).setFontColor(mFg).setBold(true).setRanges([h.getRange(F0, I.per_, 12, 2)]).build()); }
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#B91C1C').setRanges([R('pagar', 13), R('total', 13), R('renta', 13)]).build());
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#15803D').setBold(true).setRanges([R('sfp'), R('prp')]).build());
  [['✅', '#DCFCE7', '#166534'], ['🔁', '#EDE9FE', '#5B21B6'], ['🟡', '#FEF9C3', '#854D0E'], ['⚠', '#FEE2E2', '#991B1B']].forEach(function (x) {
    reglas.push(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(x[0]).setBackground(x[1]).setFontColor(x[2]).setRanges([R('sv'), R('sc')]).build());
  });
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✏️').setBackground(mBg).setFontColor(mFg).setRanges([R('edit')]).build());
  h.setConditionalFormatRules(reglas);
  forms = null;

  // detalle plegable
  var d0 = null;
  for (var c = 0; c <= n; c++) {
    var det = c < n && cols[c].d;
    if (det && d0 === null) d0 = c;
    if (!det && d0 !== null) {
      try { h.getRange(1, d0 + 1, 1, c - d0).shiftColumnGroupDepth(1); h.getColumnGroup(d0 + 1, 1).collapse(); } catch (e) { console.warn('grupo: ' + e.message); }
      d0 = null;
    }
  }
  CP_liqMarcarEditados_(h);
}

/** Quita TODOS los grupos de columnas [+] de la hoja (columna por columna, del nivel más hondo al primero) y vuelve a
 *  mostrar las columnas que un grupo plegado dejó escondidas. Si algo falla, sigue igual (solo es presentación). */
function CP_liqQuitarGrupos_(h) {
  var nc = h.getMaxColumns();
  for (var c = 1; c <= nc; c++) {
    var d = 0;
    try { d = h.getColumnGroupDepth(c); } catch (e) { d = 0; }
    for (var k = d; k >= 1; k--) {
      try { var g = h.getColumnGroup(c, k); if (g) g.remove(); } catch (e) {}
    }
  }
  try { h.showColumns(1, nc); } catch (e) {}
}

/** «✏️ editado» si alguna celda de fórmula de la fila ya no es fórmula. */
function CP_liqFormulaEdit_(cols, r) {
  var c = [];
  var fuc = CP_manoFucsia_();
  cols.forEach(function (x, j) {
    var a = CP_colL_(j + 1) + r;
    if (x.f) c.push('NOT(ISFORMULA(' + a + '))');
    else if (fuc && (x.k === 'per_' || x.k === 'ret')) c.push('AND(LEN(' + a + ')>0,NOT(ISFORMULA(' + a + ')))');   // 🟣 percepción / retención a mano
  });
  return 'IF(OR(' + c.join(',') + '),"✏️ editado","")';
}

/** Pone la nota «✏️ editado» (con la fórmula original) en las celdas escritas a mano encima de una fórmula. → n.° de celdas. */
function CP_liqMarcarEditados_(h) {
  var cols = CP_liqCols_(), I = CP_liqIdx_(), F0 = CP_LIQ_F0_, n = cols.length;
  var L = function (k) { return CP_colL_(I[k]); };
  var fo = h.getRange(F0, 1, 12, n).getFormulas(), va = h.getRange(F0, 1, 12, n).getValues(), no = h.getRange(F0, 1, 12, n).getNotes(), cambio = false, cuenta = 0;
  for (var i = 0; i < 12; i++) {
    cols.forEach(function (c, j) {
      if (!c.f) return;
      var editado = !fo[i][j] && va[i][j] !== '';
      if (editado) cuenta++;
      var nota = editado ? '✏️ Editado a mano. Fórmula original:\n=' + c.f(F0 + i, L) + '\n(Menú ⚡ Kontaflux → 🧮 Liquidación IGV → ↩️ Volver a la fórmula)' : '';
      if (editado && !/^✏️/.test(no[i][j])) { no[i][j] = nota; cambio = true; }
      if (!editado && /^✏️/.test(no[i][j])) { no[i][j] = ''; cambio = true; }
    });
  }
  if (cambio) h.getRange(F0, 1, 12, n).setNotes(no);
  return cuenta;
}

/* ============================================================ datos de un mes */

/** Importes del comprobante por casilla del SIRE (si el robot no los trajo, se aproximan con base, IGV y no gravado). */
function CP_liqImportes_(r, venta, paq) {
  var q = r.liq, mon = String(r.moneda || 'PEN'), tcF = Number(r.tc) || 0;
  // 💱 compras en dólares: el TXT del SIRE YA trae los importes en soles (comprobado contra el JSON de SUNAT). Los paquetes
  // bajados antes de «sire_soles_compras» los multiplicaron otra vez por el tipo de cambio: aquí se deshace esa segunda vez.
  if (!venta && mon !== 'PEN' && tcF > 0 && q && !(paq && paq.sire_soles_compras)) {
    var q2 = {}; Object.keys(q).forEach(function (k) { q2[k] = (Number(q[k]) || 0) / tcF; }); q = q2;
  }
  if (!q) {
    var tc = r.moneda === 'PEN' || !venta ? 1 : (Number(r.tc) || 1), b = (Number(r.base) || 0) * tc, g = (Number(r.igv) || 0) * tc, ng = (Number(r.nograv) || 0) * tc;
    q = venta ? { bi: b, igv: g, exo: ng } : { bdg: b, idg: g, ng: ng };
    q.otros = (Number(r.otros) || 0) * tc; q.total = Number(r.total_pen != null ? r.total_pen : (Number(r.total) || 0) * tc) || 0;
  }
  // ✏️ ajuste posterior (solo compras): lo pone el robot en r.aj_igv; ya está dentro de los importes, aquí solo se informa
  var aj = !venta && CP_cfg_().sireAjustes !== false ? (Number(r.aj_igv) || 0) : 0;
  return CP_LIQ_CAMPOS_.map(function (k) { return Math.round((k === 'ajigv' ? aj : (Number(q[k]) || 0)) * 100) / 100; });
}

/** Lo llama CP_escribirMes_: pone el mes en _Datos, el estado del SIRE en 🗂️ SIRE y guarda los resultados para el consolidado. */
function CP_liqMes_(paq) { return CP_liqLote_([paq]); }

/** Fila de _Datos → texto para comparar (las fechas que la hoja guarda como fecha vuelven a «AAAA-MM-DD»). */
function CP_liqFilaTxt_(f) {
  return f.map(function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, CP_.ZONA, 'yyyy-MM-dd');
    if (typeof v === 'number') return String(Math.round(v * 100) / 100);
    return String(v == null ? '' : v);
  }).join('\u0001');
}

/**
 * ⚡ Pone en _Datos VARIOS meses de UNA empresa y UN libro (compra o venta) de una sola vez: una lectura, una escritura,
 * un recálculo, una vez las notas y una vez los resultados (antes era todo eso por cada mes: 12 veces por libro).
 * Escribe SOLO lo que cambió: busca la primera fila distinta y escribe desde ahí (las filas van ordenadas por período, así
 * que si cambió un mes solo se tocan ese mes y los siguientes); si nada cambió, no escribe nada. Nunca borra antes de
 * escribir (eso hacía que la hoja quedara vacía un instante y las cifras «parpadearan»): escribe encima y al final limpia
 * solo las filas que sobran.
 */
function CP_liqLote_(paqs) {
  paqs = (paqs || []).filter(Boolean);
  if (!paqs.length) return null;
  var p0 = paqs[0], ruc = p0.ruc, anio = String(p0.periodo).slice(0, 4), venta = CP_lib_(p0.libro) === 'venta', lb = venta ? 'V' : 'C';
  var libro = CP_liqLibro_(ruc, anio, true), rehecho = !!CP_LIQ_REHECHO_[libro.getId()];
  var hd = CP_liqAncho_(libro.getSheetByName(CP_LIQ_H_.DAT)), nc = 6 + CP_LIQ_CAMPOS_.length, nf = Math.max(0, hd.getLastRow() - 1);
  var antes = nf > 0 ? hd.getRange(2, 1, nf, nc).getValues() : [];
  var pers = {}; paqs.forEach(function (p) { pers[String(p.periodo)] = 1; });
  var viejas = antes.filter(function (f) { return !(pers[String(f[1])] && (f[2] === lb || (!venta && f[2] === 'CN'))) && f[0] !== ''; });
  // «sire_estado» es la marca de Kontaflux (✅ / 🟡 No anotado…). «est_sire» es otra cosa (el estado del comprobante que trae el
  // archivo del SIRE, p. ej. «1»): antes se miraba primero y tapaba la marca 🟡, así que las No anotadas sumaban como compras.
  var noAno = function (r) { return /^🟡/.test(String(r.sire_estado || '')); };
  var nuevas = [], conNA = !venta && CP_cfg_().noAnotados !== false;
  paqs.forEach(function (paq) {
    var periodo = String(paq.periodo);
    (paq.comprobantes || []).forEach(function (r) {
      var pe = String(r.fecha || '').replace(/-/g, '').slice(0, 6), cab = (r.serie || '') + '-' + (r.numero || '');
      if (!noAno(r)) nuevas.push([r.clave, +periodo, lb, pe && pe < periodo ? 'Anterior' : 'Del mes', r.fecha || '', cab].concat(CP_liqImportes_(r, venta, paq)));
      // 🟡 compras No anotadas: libro «CN» (no suman en nada); Origen = último período en que aún se pueden anotar (emisión + 12 meses)
      else if (conNA) nuevas.push([r.clave, +periodo, 'CN', /^\d{6}$/.test(pe) ? +pe + 100 : 999999, r.fecha || '', cab].concat(CP_liqImportes_(r, false, paq)));
    });
  });
  var todas = viejas.concat(nuevas);
  // 🛡 una «No anotada» que luego se anotó (aceptada en cualquier mes del año) ya no cuenta como no usada
  var acep = {};
  todas.forEach(function (f) { if (f[2] === 'C' && f[0]) acep[String(f[0])] = 1; });
  todas = todas.filter(function (f) { return f[2] !== 'CN' || !acep[String(f[0])]; });
  todas.sort(function (a, b) { return a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0); });
  // ✍️ solo lo que cambió
  var i0 = 0, lim = Math.min(antes.length, todas.length);
  while (i0 < lim && CP_liqFilaTxt_(antes[i0]) === CP_liqFilaTxt_(todas[i0])) i0++;
  var cambio = i0 < todas.length || antes.length !== todas.length;
  if (cambio) {
    if (todas.length > i0) {
      if (hd.getMaxRows() < todas.length + 1) hd.insertRowsAfter(hd.getMaxRows(), todas.length + 1 - hd.getMaxRows());
      hd.getRange(2 + i0, 1, todas.length - i0, nc).setValues(todas.slice(i0));
    }
    if (antes.length > todas.length) hd.getRange(2 + todas.length, 1, antes.length - todas.length, nc).clearContent();
  }
  // Estado SIRE del mes en la columna «SIRE ventas/compras»: con el detalle del SIRE si vino en la
  // descarga; si el mes es viejo (sin ese detalle), al menos ✅ Aceptado / 🔵 Propuesta según «modo».
  paqs.forEach(function (paq) {
    var periodo = String(paq.periodo);
    if (paq.sire) CP_liqSireFila_(libro, periodo, lb, paq.sire);
    else CP_liqSireFila_(libro, periodo, lb, { estado: paq.modo === 'registro' ? '✅ Aceptado' : paq.modo === 'propuesta' ? '🔵 Propuesta (mes sin presentar)' : '' });
  });
  try { CP_liqRetenciones_(libro, ruc, anio); } catch (eR) { try { CP_log_('⚠️ Liquidación', CP_empresa_(ruc).nombre, 'CRE recibidos: ' + eR.message); } catch (z) {} }   // 🧾 CP_Retencion.js
  SpreadsheetApp.flush();
  // las notas dependen de _Datos: si no cambió nada y la hoja no se rehízo, ya están bien
  if (cambio || rehecho) { try { CP_liqNotas_(libro, todas); } catch (eN) { console.warn('notas liquidación: ' + eN.message); } }
  CP_liqMarcarEditados_(libro.getSheetByName(CP_LIQ_H_.LIQ));
  CP_liqGuardarResultados_(ruc, anio, libro);
  delete CP_LIQ_REHECHO_[libro.getId()];
  return libro;
}

/** Notas en las celdas (solo las que siguen con su fórmula): «IGV crédito de meses anteriores» → de qué meses vienen;
 *  «🟡 IGV no usado» → hasta cuándo se puede anotar. Si algo falla, no toca nada más. */
function CP_liqNotas_(libro, datos) {
  var h = libro.getSheetByName(CP_LIQ_H_.LIQ), I = CP_liqIdx_(), F0 = CP_LIQ_F0_, ig = 6 + CP_LIQ_CAMPOS_.indexOf('idg');
  var ign = 6 + CP_LIQ_CAMPOS_.indexOf('idgng'), idn = 6 + CP_LIQ_CAMPOS_.indexOf('idng');
  var nomMes = function (p) { p = String(p); return CP_.MES3[+p.slice(4)] + ' ' + p.slice(0, 4); };
  var ant = {}, na = {};
  datos.forEach(function (f) {
    var mes = +String(f[1]).slice(4), d;
    if (!(mes >= 1 && mes <= 12)) return;
    if (f[2] === 'C' && f[3] === 'Anterior') {
      var pe = f[4] instanceof Date ? Utilities.formatDate(f[4], CP_.ZONA, 'yyyyMM') : String(f[4] || '').replace(/-/g, '').slice(0, 6);   // la hoja puede devolverla como fecha
      d = ant[mes] = ant[mes] || {}; d[pe] = (d[pe] || 0) + (+f[ig] || 0);
    } else if (f[2] === 'CN') {
      d = na[mes] = na[mes] || {}; d[f[3]] = (d[f[3]] || 0) + (+f[ig] || 0) + (+f[ign] || 0) + (+f[idn] || 0);
    }
  });
  var S2 = function (x) { return 'S/ ' + (Math.round(x * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var hoy = +Utilities.formatDate(new Date(), CP_.ZONA, 'yyyyMM');
  [['cant', ant, function (d) {
    return 'Vienen de (mes de emisión):\n' + Object.keys(d).sort().reverse().map(function (p) { return '• ' + (/^\d{6}$/.test(p) ? nomMes(p) : 'sin fecha') + ': ' + S2(d[p]); }).join('\n');
  }], ['cna', na, function (d) {
    return '🟡 Solo informativo (no entra en el cálculo).\nSe pueden anotar hasta (período):\n' + Object.keys(d).sort().map(function (p) {
      return '• ' + (+p === 999999 ? 'sin fecha de emisión' : nomMes(p) + (+p < hoy ? ' (ya venció)' : '')) + ': ' + S2(d[p]);
    }).join('\n');
  }]].forEach(function (x) {
    if (!I[x[0]]) return;
    var rg = h.getRange(F0, I[x[0]], 12, 1), fo = rg.getFormulas(), no = rg.getNotes(), cambio = false;
    for (var i = 0; i < 12; i++) {
      if (!fo[i][0] || /^✏️/.test(no[i][0])) continue;   // escrita a mano: su nota ✏️ se respeta
      var t = x[1][i + 1] ? x[2](x[1][i + 1]) : '';
      if (no[i][0] !== t) { no[i][0] = t; cambio = true; }
    }
    if (cambio) rg.setNotes(no);
  });
}

function CP_liqSireFila_(libro, periodo, lb, s) {
  var h = libro.getSheetByName(CP_LIQ_H_.SIRE), k = periodo + '|' + lb, n = h.getLastRow() - 1, fila = 0;
  if (n > 0) h.getRange(2, 1, n, 1).getValues().forEach(function (v, i) { if (String(v[0]) === k) fila = i + 2; });
  var p = s.propuesta || {}, a = s.registro || {};
  var vals = [k, CP_.MES3[+periodo.slice(4)] + ' ' + periodo.slice(0, 4), lb === 'V' ? 'Ventas' : 'Compras', s.estado || '',
    p.n != null ? p.n : '', p.total != null ? p.total : '', a.n != null ? a.n : '', a.total != null ? a.total : '',
    (s.agregados || []).length || '', (s.quitados || []).length || '', (s.cambiados || []).length || '', String(s.revisado || '').slice(0, 16),
    s.carpeta ? '=HYPERLINK("https://drive.google.com/drive/folders/' + s.carpeta + '","📁 Propuesta y aceptado")' : ''];
  if (!fila) { fila = Math.max(2, h.getLastRow() + 1); }
  h.getRange(fila, 1, 1, vals.length).setValues([vals]);
  var lista = function (x, t) { return x && x.length ? t + ' (' + x.length + '):\n' + x.slice(0, 40).join('\n') + (x.length > 40 ? '\n…' : '') : ''; };
  h.getRange(fila, 9, 1, 3).setNotes([[lista(s.agregados, 'En el aceptado y no en la propuesta'), lista(s.quitados, 'En la propuesta y no en el aceptado'),
    lista(s.cambiados, 'Con otro importe')]]);
  h.getRange(fila, 4).setNote((s.nota ? s.nota + '\n' : '') + (s.versiones_nuevas ? '🗂️ Se guardó la versión anterior del archivo con la fecha (no se borró).' : ''));
  h.getRange(fila, 6).setNumberFormat('#,##0.00'); h.getRange(fila, 8).setNumberFormat('#,##0.00');
  // orden por clave
  var m = h.getLastRow() - 1;
  if (m > 1) h.getRange(2, 1, m, CP_LIQ_SCOLS_.length).sort([{ column: 1, ascending: true }]);
}

/* ============================================================ resultados (para el consolidado y el panel) */

var CP_LIQ_RCOLS_ = ['Clave', 'RUC', 'Período', 'Ventas S/', 'Compras S/', 'IGV débito', 'IGV crédito', 'IGV del mes', 'Saldo a favor', 'IGV a pagar',
  'Renta', 'Total a pagar', 'SIRE ventas', 'SIRE compras', 'Editado', 'Libro', 'Actualizado',
  'IGV crédito del mes', 'IGV crédito de meses anteriores', 'IGV no usado (no anotado)', 'IGV no usado: aún a tiempo', 'Completo'];   // Completo: todas las cifras del mes (JSON) para la vista «Completa» del consolidado   // al final: lo anterior no se mueve

function CP_hojaLiqR_() {
  var ss = CP_ss_(), h = ss.getSheetByName('_Liq');
  if (h) {
    if (h.getMaxColumns() < CP_LIQ_RCOLS_.length) h.insertColumnsAfter(h.getMaxColumns(), CP_LIQ_RCOLS_.length - h.getMaxColumns());
    if (h.getLastColumn() < CP_LIQ_RCOLS_.length) h.getRange(1, 1, 1, CP_LIQ_RCOLS_.length).setValues([CP_LIQ_RCOLS_]).setFontWeight('bold');   // columnas nuevas al final
    return h;
  }
  h = ss.insertSheet('_Liq');
  h.getRange(1, 1, 1, CP_LIQ_RCOLS_.length).setValues([CP_LIQ_RCOLS_]).setFontWeight('bold');
  h.setFrozenRows(1); h.hideSheet();
  return h;
}

/** Lee los 12 meses calculados de la liquidación y los guarda en _Liq (de esta hoja). */
function CP_liqGuardarResultados_(ruc, anio, libro) {
  CP_liqAlDia_(libro, ruc, anio);   // un libro con el diseño anterior se rehace antes de leerlo por posición
  var hl = libro.getSheetByName(CP_LIQ_H_.LIQ), I = CP_liqIdx_(), n = CP_liqCols_().length;
  var v = hl.getRange(CP_LIQ_F0_, 1, 12, n).getValues(), fo = hl.getRange(CP_LIQ_F0_, 1, 12, n).getFormulas(), ahora = CP_ahora_();
  var colsL = CP_liqCols_();
  // ✏️ qué cifras están escritas a mano (sin fórmula): las fórmulas pisadas y percepciones / retenciones tecleadas
  var aMano = function (i) { return colsL.filter(function (c, j) { return (c.f || c.m) && c.k !== 'edit' && !fo[i][j] && v[i][j] !== '' && v[i][j] !== null; }).map(function (c) { return c.k; }); };
  var g = function (f, k) { var x = f[I[k] - 1]; return typeof x === 'number' ? Math.round(x * 100) / 100 : x === '' ? 0 : x; };
  var numCols = CP_liqCols_().filter(function (c) { return c.fmt && ['per', 'mes'].indexOf(c.k) < 0; });
  var todoMes = function (f) { var o = {}; numCols.forEach(function (c) { var x = f[I[c.k] - 1]; if (typeof x === 'number' && x) o[c.k] = Math.round(x * 10000) / 10000; }); return o; };
  var filas = v.map(function (f, i) {
    var p = anio + ('0' + (i + 1)).slice(-2);
    return [ruc + '|' + p, ruc, p, g(f, 'vg') + g(f, 'vng'), g(f, 'cg') + g(f, 'cng'), g(f, 'deb'), g(f, 'cre') + g(f, 'crp'), g(f, 'igvm'), g(f, 'sfp'), g(f, 'pagar'),
      g(f, 'renta'), g(f, 'total'), String(f[I.sv - 1] || ''), String(f[I.sc - 1] || ''), String(f[I.edit - 1] || ''), libro.getId(), ahora,
      g(f, 'cmes'), g(f, 'cant'), g(f, 'cna'), g(f, 'cnat'), JSON.stringify((function (o) { var ed = aMano(i); if (ed.length) o._ed = ed; return o; })(todoMes(f)))];
  });
  var h = CP_hojaLiqR_(), nr = h.getLastRow() - 1, todo = nr > 0 ? h.getRange(2, 1, nr, CP_LIQ_RCOLS_.length).getValues() : [];
  todo = todo.filter(function (f) { return !(String(f[1]) === ruc && String(f[2]).slice(0, 4) === anio); }).concat(filas);
  if (nr > 0) h.getRange(2, 1, nr, CP_LIQ_RCOLS_.length).clearContent();
  h.getRange(2, 1, todo.length, 3).setNumberFormat('@');
  h.getRange(2, 1, todo.length, CP_LIQ_RCOLS_.length).setValues(todo.map(function (f) { return f.map(function (x, j) { return j < 3 ? String(x) : x; }); }));
  h.getRange(2, 4, todo.length, 9).setNumberFormat('#,##0.00');
  h.getRange(2, 18, todo.length, 4).setNumberFormat('#,##0.00');
}

/** {ruc|AAAAMM: fila de _Liq}. */
function CP_liqResultados_() {
  var h = CP_hojaLiqR_(), n = h.getLastRow() - 1, out = {};
  if (n < 1) return out;
  h.getRange(2, 1, n, Math.max(h.getLastColumn(), CP_LIQ_RCOLS_.length)).getValues().forEach(function (f) { out[String(f[0])] = f; });
  return out;
}

/* ============================================================ menú */

function CP_liqElegir_(titulo, extra) {
  var ui = SpreadsheetApp.getUi(), emp = CP_empresas_(false), anio = CP_anioPanel_();
  var r = ui.prompt(titulo, 'Número de empresa (y año si no es ' + anio + '), por ejemplo «2» o «2 2025»' + (extra || '') + ':\n\n' +
    emp.map(function (e, i) { return (i + 1) + '. ' + e.nombre; }).join('\n'), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var m = r.getResponseText().match(/(\d+)(?:\s+(20\d\d))?/);
  if (!m || !emp[+m[1] - 1]) { ui.alert('No entendí. Ejemplo: 2   o   2 2025'); return null; }
  return { e: emp[+m[1] - 1], anio: m[2] || anio };
}

function CP_anioPanel_() {
  var h = CP_ss_().getSheetByName(CP_.H_PANEL), v = h ? String(h.getRange('C2').getValue()) : '';
  return /^20\d\d$/.test(v) ? v : CP_mesAtras_(1).slice(0, 4);
}

function CP_menuLiqAbrir() {
  var x = CP_liqElegir_('🧮 Abrir liquidación de IGV');
  if (!x) return;
  var l = CP_liqLibro_(x.e.ruc, x.anio, false);
  if (!l) { SpreadsheetApp.getUi().alert('Aún no hay liquidación de ' + x.e.nombre + ' ' + x.anio + '. Se arma sola al descargar, o con «🧮 Armar liquidaciones con lo ya descargado».'); return; }
  CP_html_('<script>window.open(' + JSON.stringify(l.getUrl()) + ');google.script.host.close();</script><p style="font:13px Arial">Abriendo… <a target=_blank href="' + CP_esc_(l.getUrl()) + '">clic aquí</a></p>', '🧮 ' + x.e.nombre, 360, 90);
}

/** ↩️ Vuelve a poner la fórmula en las celdas editadas a mano (muestra la lista y pide confirmación). */
function CP_menuLiqVolver() {
  var ui = SpreadsheetApp.getUi(), x = CP_liqElegir_('↩️ Volver a la fórmula');
  if (!x) return;
  var l = CP_liqLibro_(x.e.ruc, x.anio, false);
  if (!l) { ui.alert('No hay liquidación de ' + x.e.nombre + ' ' + x.anio + '.'); return; }
  CP_liqAlDia_(l, x.e.ruc, x.anio);
  var h = l.getSheetByName(CP_LIQ_H_.LIQ), cols = CP_liqCols_(), I = CP_liqIdx_(), F0 = CP_LIQ_F0_, n = cols.length;
  var L = function (k) { return CP_colL_(I[k]); };
  var fo = h.getRange(F0, 1, 12, n).getFormulas(), va = h.getRange(F0, 1, 12, n).getValues(), lista = [];
  for (var i = 0; i < 12; i++) cols.forEach(function (c, j) { if (c.f && !fo[i][j] && va[i][j] !== '') lista.push({ i: i, j: j, c: c, v: va[i][j] }); });
  if (!lista.length) { ui.alert('✅ No hay celdas editadas a mano en ' + x.e.nombre + ' ' + x.anio + '.'); return; }
  if (ui.alert('↩️ Volver a la fórmula', 'Celdas escritas a mano (' + lista.length + '):\n\n' + lista.slice(0, 30).map(function (z) {
    return '• ' + CP_.MESES[z.i + 1] + ' · ' + z.c.t + ' = ' + z.v;
  }).join('\n') + (lista.length > 30 ? '\n…' : '') + '\n\n¿Volver a poner la fórmula en TODAS? (Lo escrito se pierde; las percepciones y retenciones no se tocan.)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  lista.forEach(function (z) { h.getRange(F0 + z.i, z.j + 1).setFormula('=' + z.c.f(F0 + z.i, L)).setNote(''); });
  SpreadsheetApp.flush();
  CP_liqGuardarResultados_(x.e.ruc, x.anio, l);
  CP_log_('↩️ Volver a la fórmula', x.e.nombre, x.anio + ' · ' + lista.length + ' celda(s)');
  ui.alert('↩️ Listo: ' + lista.length + ' celda(s) con su fórmula otra vez.');
}

/**
 * 🧮 Arma (o rehace) las liquidaciones del año con lo ya descargado: lee el _paquete.json de cada mes en Drive.
 * Por tramos: si se acaba el tiempo, sigue en 1 minuto solo.
 */
/** Cola PEQUEÑA: un elemento por empresa y libro (NO por mes), para que quepa en la propiedad
 *  (PropertiesService corta a ~9 KB y, con varias empresas, una cola de meses la rebasaba y no
 *  guardaba nada). Los meses de cada empresa+libro se resuelven en el momento, recorriendo Drive:
 *  año → «Compras»/«Ventas» → cada carpeta de mes «MM · …». */
function CP_liqColaDrive_(anio) {
  var cola = [];
  CP_empresas_(false).forEach(function (e) {
    ['compra', 'venta'].forEach(function (lib) { cola.push({ ruc: e.ruc, anio: String(anio), lib: lib }); });
  });
  return cola;
}

/** Igual que el menú pero SIN interfaz: lo usa la puerta de tareas remotas (CP_Web 'tarea').
 *  No usa SpreadsheetApp.getUi() ni la hoja activa; escribe en los libros de liquidación por su id. */
function CP_liqArmarHeadless(anio) {
  anio = String(anio || '').replace(/\D/g, '');
  if (anio.length !== 4) throw new Error('año inválido');
  CP_guardarJson_('CP_LIQ_COLA', CP_liqColaDrive_(anio));
  CP_liqTrabajar();
  return { anio: anio, pendientes: CP_json_('CP_LIQ_COLA', []).length };
}

function CP_menuLiqArmar() {
  var ui = SpreadsheetApp.getUi(), anio = CP_anioPanel_();
  if (ui.alert('🧮 Armar liquidaciones ' + anio, 'Se arma la liquidación de IGV ' + anio + ' de cada empresa con los meses ya descargados (sin volver a SUNAT). ' +
    'Lo escrito a mano en las liquidaciones se respeta.\n\nLos meses bajados antes de esta versión no traen el detalle DG/DGNG/DNG: se toma todo como «gravado DG». ' +
    'Para el detalle exacto, vuelva a descargar esos meses.\n\n¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  CP_guardarJson_('CP_LIQ_COLA', CP_liqColaDrive_(anio));
  CP_liqTrabajar();
  var q = CP_json_('CP_LIQ_COLA', []);
  ui.alert('🧮 ' + (q.length ? 'Va avanzando; lo que falta (compras/ventas de ' + q.length + ' bloque(s)) sigue solo en segundo plano. Abra (o recargue) la liquidación en un minuto.'
    : '✅ Liquidaciones ' + anio + ' listas. Abra (o recargue) la liquidación de cada empresa.'));
}

function CP_liqTrabajar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'CP_liqTrabajar') ScriptApp.deleteTrigger(t); });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { ScriptApp.newTrigger('CP_liqTrabajar').timeBased().after(60000).create(); return; }
  try {
    var t0 = Date.now(), hechos = 0;
    while (Date.now() - t0 < 240000) {
      var cola = CP_json_('CP_LIQ_COLA', []);
      if (!cola.length) break;
      var x = cola[0];   // {ruc, anio, lib}: se resuelve una empresa y libro completos por vuelta
      try {
        var cl = null; try { cl = CP_carpetaLibro_(x.ruc, x.anio, x.lib, false); } catch (z) { cl = null; }
        if (cl) {
          var it = cl.getFolders(), paqs = [];
          while (it.hasNext()) {
            var mf = it.next(); if (!/^\d\d · /.test(mf.getName())) continue;
            var dd = mf.getFoldersByName('_datos'), paq = null;
            if (dd.hasNext()) { var ff = dd.next().getFilesByName('_paquete.json'); if (ff.hasNext()) paq = JSON.parse(ff.next().getBlob().getDataAsString('UTF-8')); }
            if (paq && (paq.comprobantes || []).length && String(paq.periodo).slice(0, 4) === String(x.anio)) { paq.libro = paq.libro || x.lib; paq.ruc = paq.ruc || x.ruc; paqs.push(paq); }
          }
          // ⚡ todos los meses de la empresa y el libro de una vez; si eso falla, como antes: mes por mes
          if (paqs.length) {
            try { CP_liqLote_(paqs); hechos += paqs.length; }
            catch (eL) {
              try { CP_log_('⚠️ Liquidación', CP_empresa_(x.ruc).nombre, 'de una vez falló (' + eL.message + '); se sigue mes por mes'); } catch (z) {}
              paqs.forEach(function (pq) { CP_liqLote_([pq]); hechos++; });
            }
          }
        }
      } catch (e) { try { CP_log_('⚠️ Liquidación', CP_empresa_(x.ruc).nombre, x.anio + ' ' + x.lib + ': ' + e.message); } catch (z) {} }
      cola = CP_json_('CP_LIQ_COLA', []);
      cola = cola.filter(function (c) { return !(c.ruc === x.ruc && c.lib === x.lib && String(c.anio) === String(x.anio)); });
      CP_guardarJson_('CP_LIQ_COLA', cola);
    }
    if (CP_json_('CP_LIQ_COLA', []).length) ScriptApp.newTrigger('CP_liqTrabajar').timeBased().after(60000).create();
    else { try { CP_consolidado_(); CP_panel_(); } catch (e) {} }
    if (hechos) CP_log_('🧮 Liquidaciones', '', hechos + ' mes(es) armados');
  } finally { lock.releaseLock(); }
}

/** 🛡 Compras «🟡 No anotadas» de la liquidación de un año que ya quedaron aceptadas (p. ej. en el año siguiente): se quitan
 *  de «🟡 IGV no usado». Solo toca filas «CN» de _Datos (nunca entran en el cálculo). → n.° de filas quitadas. */
function CP_liqQuitarNoAnotados_(ruc, anio, aceptadas) {
  if (!CP_cfg_().liquidacion || !Object.keys(aceptadas || {}).length) return 0;
  var libro = CP_liqLibro_(ruc, String(anio), false), hd = libro && libro.getSheetByName(CP_LIQ_H_.DAT);
  if (!hd || hd.getLastRow() < 2) return 0;
  CP_liqAncho_(hd);
  var nc = 6 + CP_LIQ_CAMPOS_.length, nf = hd.getLastRow() - 1, datos = hd.getRange(2, 1, nf, nc).getValues();
  var quedan = datos.filter(function (f) { return !(f[2] === 'CN' && aceptadas[String(f[0])]); });
  if (quedan.length === datos.length) return 0;
  hd.getRange(2, 1, nf, nc).clearContent();
  if (quedan.length) hd.getRange(2, 1, quedan.length, nc).setValues(quedan);
  SpreadsheetApp.flush();
  CP_liqAlDia_(libro, ruc, anio);
  try { CP_liqNotas_(libro, quedan); } catch (e) {}
  CP_liqGuardarResultados_(ruc, String(anio), libro);
  return datos.length - quedan.length;
}
