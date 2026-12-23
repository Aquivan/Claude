/**
 * 💰 Cobros · Grupo — CO_Hojas.js: las pestañas que se ven. En «💰 Lista de cobros» se escribe la factura al costado del
 * depósito (columna amarilla); en las demás solo se mira. Se rehacen al actualizar.
 */
var CO_LCOL_ = ['Fecha', 'Empresa', 'Banco', 'N° operación', 'Detalle del banco', 'Moneda', 'Monto', 'Cliente', 'Factura que paga', 'Estado', 'Sugerencia', 'Aceptar', 'clave'];
var CO_LF_ = 4;   // primera fila de datos de la lista
var CO_VER_ = ['Por aplicar', 'Con sugerencia', 'Aplicados', 'No son cobros', 'Todos'];

function CO_cab_(h, fila, tits, anchos) {
  if (h.getMaxColumns() < tits.length) h.insertColumnsAfter(h.getMaxColumns(), tits.length - h.getMaxColumns());
  h.getRange(fila, 1, 1, tits.length).setValues([tits]).setFontWeight('bold').setBackground(CO_.C.tinta).setFontColor('#ffffff').setVerticalAlignment('middle').setWrap(true);
  anchos.forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
}
function CO_hojaV_(n, pos) { var ss = CO_ss_(), h = ss.getSheetByName(n); if (!h) { h = ss.insertSheet(n, pos); h.setHiddenGridlines(true); } return h; }

function CO_pintar_(R) {
  R = R || CO_estado_();
  CO_pintarPanel_(R); CO_pintarLista_(R); CO_pintarCobrar_(R); CO_pintarAvisos_(R);
  try { var v = CO_ss_().getSheetByName('Hoja 1') || CO_ss_().getSheetByName('Sheet1'); if (v && !v.getLastRow()) CO_ss_().deleteSheet(v); } catch (e) {}
}

function CO_filaLista_(R, d) {
  var z = CO_mDeposito_(R, d), s = R.sug[d.k], N = R.nom || (R.nom = CO_rNombres_(R));
  var est = { ok: 'Aplicado', cuenta: 'A cuenta', no: 'No es cobro', sug: 'Con sugerencia', libre: d.no || 'Por identificar' }[z.st];
  if (z.sobra && z.st === 'ok') est = 'Aplicado, sobran ' + CO_fm_(z.sobra); if (d.perdido) est += ' (ya no está en Bancos)';
  return [CO_fecha_(d.f), d.en, d.b, d.op, d.g, CO_sim_(d.mo), d.m, z.c ? N[z.c] || z.c : '', z.st === 'cuenta' ? 'A cuenta' : z.st === 'no' ? 'No' : z.txt, est, z.st === 'sug' ? (s.cn ? s.cn + ': ' : '') + s.txt + (s.seguro ? ' (seguro)' : '') : '', false, d.k];
}
function CO_fecha_(iso) { var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : ''; }

function CO_pintarLista_(R) {
  var h = CO_ss_().getSheetByName(CO_.H_LISTA), nueva = !h; h = CO_hojaV_(CO_.H_LISTA, 0);
  if (nueva) {
    h.getRange(1, 1, 1, 7).setValues([['Empresa', 'Todas', 'Mostrar', 'Por aplicar', 'Escriba en la columna amarilla: F001-234, o varias F001-234, 235. Una parte: F001-239=500. «no» = no es cobro. Vacío = libre.', '', '']]);
    h.getRange(1, 5, 1, 7).merge().setWrap(true).setFontColor(CO_.C.texto); h.setRowHeight(1, 40);
    h.getRange('B1').setBackground(CO_.C.suave); h.getRange('D1').setBackground(CO_.C.suave).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CO_VER_, true).build());
    CO_cab_(h, CO_LF_ - 1, CO_LCOL_, [82, 110, 95, 105, 250, 60, 95, 230, 210, 170, 260, 65, 20]);
    h.setFrozenRows(CO_LF_ - 1); h.hideColumns(CO_LCOL_.length);
  }
  var es = {}; R.D.deps.forEach(function (d) { es[d.en] = 1; });
  h.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Todas'].concat(Object.keys(es).sort()), true).setAllowInvalid(true).build());
  var fe = String(h.getRange('B1').getValue() || 'Todas'), ver = String(h.getRange('D1').getValue() || 'Por aplicar');
  var per = Object.keys(R.P).map(function (k) { return R.P[k]; }).filter(function (d) { return d.perdido; });
  var l = R.D.deps.concat(per).filter(function (d) {
    if (fe !== 'Todas' && d.en !== fe) return false; if (ver === 'Todos') return true;
    var st = CO_mDeposito_(R, d).st, no = st === 'no' || (d.no && (st === 'libre' || st === 'sug'));
    return ver === 'No son cobros' ? no : ver === 'Aplicados' ? st === 'ok' || st === 'cuenta' : ver === 'Con sugerencia' ? st === 'sug' : !no && (st === 'sug' || st === 'libre');
  }).sort(function (a, b) { return a.f < b.f ? 1 : a.f > b.f ? -1 : 0; });
  var tot = l.length; l = l.slice(0, 1500);
  CO_props_().setProperty('CO_PINTADO', String(Date.now()));   // ver onEdit: las filas pudieron moverse
  var nc = CO_LCOL_.length, hay = Math.max(1, h.getLastRow() - CO_LF_ + 1);
  h.getRange(CO_LF_, 1, Math.max(hay, 1), nc).clearContent().clearDataValidations().setBackground(null);
  h.getRange(2, 1, 1, 5).setValues([[tot + (tot === 1 ? ' depósito' : ' depósitos') + (tot > 1500 ? ' (se ven los 1500 más recientes)' : '') + ' · actualizado ' + (R.D.cuando || ''), '', '', '', '']]).setFontColor(CO_.C.texto);
  if (l.length) {
    if (h.getMaxRows() < CO_LF_ + l.length) h.insertRowsAfter(h.getMaxRows(), CO_LF_ + l.length - h.getMaxRows());
    var fm = ['dd/mm/yyyy', '@', '@', '@', '@', '@', '#,##0.00', '@', '@', '@', '@', 'General', '@'];
    var g = h.getRange(CO_LF_, 1, l.length, nc); g.setNumberFormats(l.map(function () { return fm; })).setValues(l.map(function (d) { return CO_filaLista_(R, d); })).setFontSize(10).setVerticalAlignment('middle');
    h.getRange(CO_LF_, 9, l.length, 1).setBackground(CO_.C.suave).setFontWeight('bold');
    var con = l.map(function (d) { return [R.sug[d.k] && !R.porDep[d.k] ? CO_casilla_() : null]; });
    h.getRange(CO_LF_, 12, l.length, 1).setDataValidations(con);
  }
}
var CO_CAS_ = null; function CO_casilla_() { return CO_CAS_ || (CO_CAS_ = SpreadsheetApp.newDataValidation().requireCheckbox().build()); }

function CO_simpleTabla_(nombre, pos, tits, anchos, filas, formatos, nota) {
  var h = CO_hojaV_(nombre, pos); if (h.getFilter()) h.getFilter().remove();
  h.clearContents(); h.getRange(1, 1).setValue(nota).setFontColor(CO_.C.texto); CO_cab_(h, 2, tits, anchos); h.setFrozenRows(2);
  if (h.getMaxRows() > 2) h.getRange(3, 1, h.getMaxRows() - 2, tits.length).setBackground(null).setFontWeight('normal').setFontColor('#111111');
  if (!filas.length) return h;
  if (h.getMaxRows() < filas.length + 2) h.insertRowsAfter(h.getMaxRows(), filas.length + 2 - h.getMaxRows());
  h.getRange(3, 1, filas.length, tits.length).setNumberFormats(filas.map(function () { return formatos; })).setValues(filas).setFontSize(10);
  h.getRange(2, 1, filas.length + 1, tits.length).createFilter();
  return h;
}

function CO_pintarCobrar_(R) {
  var l = R.D.facs.filter(function (f) { return f.sal !== 0; }).sort(function (a, b) { return a.cn < b.cn ? -1 : a.cn > b.cn ? 1 : a.f < b.f ? -1 : 1; });
  var h = CO_simpleTabla_(CO_.H_COBRAR, 1, ['Empresa', 'Cliente', 'RUC', 'Factura', 'Emitida', 'Vence', 'Moneda', 'Total', 'Notas, retención, detracción y descuentos', 'Cobrado', 'Saldo', 'Estado', 'Detalle'], [110, 260, 100, 100, 85, 85, 60, 95, 130, 95, 95, 190, 280],
    l.map(function (f) { return [f.en, f.cn, f.c, f.doc, CO_fecha_(f.f), CO_fecha_(f.v), CO_sim_(f.mo), f.t, CO_r2_(f.t - CO_mNeto_(f)), f.pag, f.sal, f.et, f.gl]; }), ['@', '@', '@', '@', 'dd/mm/yyyy', 'dd/mm/yyyy', '@', '#,##0.00', '#,##0.00;-#,##0.00;""', '#,##0.00;-#,##0.00;""', '#,##0.00', '@', '@'],
    'Facturas con saldo. Solo para mirar y filtrar: los cobros se ponen en «' + CO_.H_LISTA + '» o en la ventana (menú 💰 Cobros).');
  if (l.length) { h.getRange(3, 11, l.length, 1).setFontWeight('bold'); h.getRange(3, 12, l.length, 1).setFontColors(l.map(function (f) { return [f.st === 'vencida' ? CO_.C.rojo : '#111111']; })); }
}

function CO_pintarAvisos_(R) {
  var l = (R.D.avisos || []).slice().sort(function (a, b) { return a.f < b.f ? 1 : -1; }), T = { voucher: 'Voucher', aviso: 'Aviso sin voucher', caja: 'Efectivo', antes: 'Cobrada antes' };
  var h = CO_simpleTabla_(CO_.H_AVISOS, 2, ['Fecha', 'Tipo', 'Recibo', 'Empresa', 'Cliente', 'Moneda', 'Monto', 'Banco', 'N° operación', 'Facturas', 'Estado', 'Quién lo anotó', 'Voucher'], [85, 130, 60, 110, 260, 60, 95, 95, 110, 190, 220, 150, 260],
    l.map(function (a) { return [CO_fecha_(a.f), T[a.t], a.n || '', a.en, a.cn, CO_sim_(a.mo), a.m, a.b, a.op, (a.fs || []).map(function (k) { return (R.F[k] || {}).doc || ''; }).join(', '), a.et, a.quien, a.arch || '']; }), ['dd/mm/yyyy', '@', '@', '@', '@', '@', '#,##0.00', '@', '@', '@', '@', '@', '@'],
    'Vouchers, avisos y efectivo registrados. Se agregan desde la ventana o desde Telegram.');
  if (l.length) h.getRange(3, 11, l.length, 1).setFontColors(l.map(function (a) { return [a.st === 'no' ? CO_.C.rojo : '#111111']; }));
}

function CO_pintarPanel_(R) {
  var h = CO_hojaV_(CO_.H_PANEL, 0), T = CO_rTotales_(R, ''), E = CO_rPorEmpresa_(R, {}), no = R.D.avisos.filter(function (a) { return a.st === 'no'; }).length, sg = CO_listaSeguras_(R, '').length;
  h.clear(); h.setHiddenGridlines(true);
  var v = [['Cobros · Grupo', '', '', '', '', ''], ['Actualizado ' + (R.D.cuando || '—') + '. Para trabajar: menú 💰 Cobros → Abrir la ventana de Cobros.', '', '', '', '', ''], ['', '', '', '', '', ''], ['', 'Por cobrar', 'De eso, vencido', 'Cobrado', 'Depósitos por aplicar', 'Cuántos'],
    ['Soles', T.PEN.pc, T.PEN.ve, T.PEN.co, T.PEN.li, T.PEN.nl], ['Dólares', T.USD.pc, T.USD.ve, T.USD.co, T.USD.li, T.USD.nl], ['', '', '', '', '', ''], ['Depósitos seguros por aceptar: ' + sg + ' · Avisos que no están en el banco: ' + no, '', '', '', '', ''], ['', '', '', '', '', ''], ['Empresa', 'Moneda', 'Ventas', 'Cobrado', 'Por cobrar', 'De eso, vencido']]
    .concat(E.map(function (x) { return [x.en, x.mo === 'USD' ? 'Dólares' : 'Soles', x.t[0], x.t[1], x.t[2], x.t[3]]; }));
  h.getRange(1, 1, v.length, 6).setValues(v); h.getRange(5, 2, v.length, 5).setNumberFormat('#,##0.00'); h.getRange(5, 6, 2, 1).setNumberFormat('0');
  h.getRange(1, 1).setFontSize(20); h.getRange(2, 1).setFontColor(CO_.C.texto); h.getRange(8, 1).setFontWeight('bold');
  [4, 10].forEach(function (f) { h.getRange(f, 1, 1, 6).setFontWeight('bold').setBackground(CO_.C.tinta).setFontColor('#ffffff'); });
  h.getRange(5, 3, 2, 1).setFontColor(CO_.C.rojo); h.getRange(5, 5, 2, 1).setBackground(CO_.C.amarillo);
  h.setColumnWidth(1, 200); for (var i = 2; i < 7; i++) h.setColumnWidth(i, 150);
}

/* ------------------------------------------------------------ lo que se escribe en la hoja */

function onEdit(e) {
  try {
    if (!e || !e.range) return; var h = e.range.getSheet(); if (h.getName() !== CO_.H_LISTA) return;
    var f = e.range.getRow(), c = e.range.getColumn(), ss = CO_ss_();
    if (f === 1 && (c === 2 || c === 4)) { CO_pintarLista_(CO_estado_()); return; }
    if (f < CO_LF_ || (c !== 9 && c !== 12)) return;
    if (e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) { CO_pintarLista_(CO_estado_()); ss.toast('Escriba las facturas de una en una (pegar varias celdas juntas no se guarda).', 'Cobros', 8); return; }
    if (Date.now() - Number(CO_props_().getProperty('CO_PINTADO') || 0) < 6000) {   // la lista se acaba de rehacer: la fila pudo ser otra
      CO_pintarLista_(CO_estado_()); ss.toast('La lista se estaba actualizando. Escríbalo otra vez.', 'Cobros', 8); return;
    }
    var dk = String(h.getRange(f, CO_LCOL_.length).getValue()); if (!dk) return;
    if (c === 12 && String(e.value).toUpperCase() !== 'TRUE') return;
    var val = e.value === undefined ? '' : String(e.value), r = CO_aplicar_(dk, c === 12 ? { sug: 1 } : { texto: val }, 'En la hoja'), R = CO_estado_(), d = R.P[dk], cel = h.getRange(f, 9);
    if (!r.ok) { ss.toast(r.error, 'No se guardó', 10); cel.setNote('No se guardó «' + val + '»: ' + r.error); }
    else { cel.clearNote(); ss.toast(r.msg, 'Guardado', 6); }
    if (d) { h.getRange(f, 1, 1, CO_LCOL_.length).setValues([CO_filaLista_(R, d)]); h.getRange(f, 12).setDataValidation(R.sug[dk] && !R.porDep[dk] ? CO_casilla_() : null); }
  } catch (x) { try { CO_ss_().toast(x.message, 'Cobros', 8); } catch (y) {} }
}
