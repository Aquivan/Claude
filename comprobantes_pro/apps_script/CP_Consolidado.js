/**
 * ⚡ Kontaflux — CP_Consolidado.js: 🧮 Consolidado IGV de todas las empresas (lo principal de cada liquidación).
 * Arriba (fila 2) se eligen: Año · Desde · Hasta (meses) · Empresas (todas / solo las marcadas ☑) · Vista (Resumen /
 * Completa / Mes por mes) · Orden. Debajo: aviso 🟡 del IGV no usado (siempre visible), tarjetas con los totales y la tabla.
 * Se arma con lo guardado en _Liq; el menú «🧮 Consolidado … (actualizar)» vuelve a leer cada liquidación (así entran los
 * cambios hechos a mano). Al cambiar un filtro o una casilla ☑ se rehace sola (onEdit en CP_Panel.js).
 */

// celdas de los filtros (fila 2) · fila donde empieza la tabla
var CP_CONS_CTL_ = { anio: 'C2', de: 'E2', a: 'G2', emp: 'I2', vista: 'K2', orden: 'M2' };   // las de siempre (Resumen)
/** Dónde quedaron los filtros la última vez: en las vistas completas se ponen solo en columnas que no se pliegan. */
function CP_consPos_() { var p = CP_json_('CP_CONS_POS', null); return p && p.anio ? p : CP_CONS_CTL_; }
var CP_CONS_F_ = 9;
var CP_CONS_VISTAS_ = ['Resumen', 'Completa', 'Resumen mes por mes', 'Completa mes por mes'];
var CP_CONS_ORDEN_ = ['Total a pagar', 'IGV no usado', 'Nombre'];
var CP_CONS_EMP_ = ['Todas', 'Solo marcadas ☑'];   // + el nombre de cada empresa (ver una sola, mes por mes)

/** Columnas de la vista Resumen. v(x, c) = valor de un mes (x: fila de _Liq · c: cifras completas del mes) · u: 'ult' = el del último mes. */
function CP_consColsResumen_() {
  var n = function (j) { return function (x) { return +x[j] || 0; }; };
  return [
    { t: 'Ventas S/', g: 'v', s: ['vg', 'vng'], v: n(3) }, { t: 'IGV débito', g: 'v', s: ['deb'], v: n(5) },
    { t: 'Compras S/', g: 'c', s: ['cg', 'cng'], v: n(4) }, { t: 'Crédito del mes', g: 'c', s: ['cmes'], v: n(17) }, { t: 'Crédito meses ant.', g: 'c', s: ['cant'], v: n(18) },
    { t: '✏️ Ajustes', g: 'c', s: ['caj'], v: function (x, c) { return +c.caj || 0; }, h: 'IGV que cambió por ajustes posteriores del SIRE (ya incluido en el crédito; solo informativo).' },
    { t: '🟡 IGV no usado', g: 'c', k: 'cna', u: 'acum', s: ['cna'], v: n(19), h: 'SOLO INFORMATIVO. IGV de facturas que estuvieron en la propuesta del SIRE y NO se anotaron. Una fila por empresa: lo PENDIENTE acumulado de enero al mes «Hasta» (así se ve en cualquier mes). Mes por mes: lo que apareció en ESE mes, y el subtotal es lo pendiente acumulado. La nota dice cuánto aún se puede anotar y cuánto ya venció. No cambia el IGV a pagar.' },
    { t: 'IGV del mes', g: 'i', s: ['igvm'], v: n(7) }, { t: 'Saldo a favor', g: 'i', k: 'sfp', u: 'ult', s: ['sfp'], v: n(8), h: 'El saldo a favor que pasa al mes siguiente (el del último mes elegido).' },
    { t: 'Percep. / Reten.', g: 'i', s: ['per_', 'ret'], v: function (x, c) { return (+c.per_ || 0) + (+c.ret || 0); } },
    { t: 'IGV a pagar', g: 'p', k: 'pagar', s: ['pagar'], v: n(9) }, { t: 'Renta', g: 'p', s: ['renta'], v: n(10) }, { t: 'TOTAL', g: 'p', k: 'total', s: ['total'], v: n(11) }
  ];
}

/** Columnas de la vista Completa: todas las cifras de la liquidación, con sus grupos. */
function CP_consColsCompleta_() {
  var primero = { sfa: 1, pra: 1 }, ultimo = { sfp: 1, prp: 1, coef: 1 }, acum = { cna: 1, cnat: 1, cnav: 1, cnn: 1 };
  return CP_liqCols_().filter(function (c) { return c.fmt && ['per', 'mes'].indexOf(c.k) < 0; }).map(function (c) {
    return { t: c.t, g: c.g, k: c.k, s: [c.k], d: !!c.d,
      u: primero[c.k] ? 'pri' : ultimo[c.k] ? 'ult' : acum[c.k] ? 'acum' : '', fmt: c.fmt, h: c.h || '', v: function (x, m) { return +m[c.k] || 0; } };
  });
}

function CP_menuConsolidado() {
  var anio = CP_anioCons_(), emp = CP_empresas_(false), n = 0;
  emp.forEach(function (e) {
    try { var l = CP_liqLibro_(e.ruc, anio, false); if (l) { CP_liqAlDia_(l, e.ruc, anio); CP_liqMarcarEditados_(l.getSheetByName(CP_LIQ_H_.LIQ)); CP_liqGuardarResultados_(e.ruc, anio, l); n++; } }
    catch (x) { CP_log_('⚠️ Consolidado', e.nombre, x.message); }
  });
  CP_consolidado_();
  try { SpreadsheetApp.getActive().toast('Consolidado ' + anio + ': ' + n + ' liquidación(es) leídas.', CP_.TITULO, 5); } catch (e) {}
  return n;
}

function CP_anioCons_() {
  var h = CP_ss_().getSheetByName(CP_.H_CONS), v = h ? String(h.getRange(CP_consPos_().anio).getValue()) : '';
  return /^20\d\d$/.test(v) ? v : CP_anioPanel_();
}

/** Empresas desmarcadas (☐) en el consolidado: se guardan aparte para que no se pierdan al rehacer la hoja. */
function CP_consNo_() { return CP_json_('CP_CONS_NO', []); }

/** onEdit: cambió un filtro o una casilla ☑ → se rehace. */
function CP_consEditar_(e) {
  var r = e.range, a1 = r.getCell(1, 1).getA1Notation(), pos = CP_consPos_(), ctl = Object.keys(pos).map(function (k) { return pos[k]; });
  if (ctl.indexOf(a1) >= 0) { CP_consolidado_(); return; }
  if (r.getColumn() === 1 && r.getRow() >= CP_CONS_F_ && r.getNumColumns() === 1) {
    var filas = CP_json_('CP_CONS_FILAS', {}), ruc = filas[String(r.getRow())];
    if (!ruc) return;
    var no = CP_consNo_().filter(function (x) { return x !== ruc; });
    if (r.getValue() !== true) no.push(ruc);
    CP_guardarJson_('CP_CONS_NO', no);
    CP_consolidado_();
  }
}

function CP_consolidado_() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_CONS) || ss.insertSheet(CP_.H_CONS, 1);
  var pos0 = CP_consPos_(), leer = function (k) { try { return String(h.getRange(pos0[k]).getValue() || ''); } catch (e) { return ''; } };
  var anio = CP_anioCons_(), liq = CP_liqResultados_(), emp = CP_empresas_(false), MES = CP_.MESES;
  var anios = {}; Object.keys(liq).forEach(function (k) { anios[k.split('|')[1].slice(0, 4)] = 1; }); anios[anio] = 1;
  // mes por defecto: el último con datos del año
  var ultimo = 0;
  Object.keys(liq).forEach(function (k) { var p = k.split('|')[1]; if (p.slice(0, 4) === anio && (+liq[k][3] || +liq[k][4])) ultimo = Math.max(ultimo, +p.slice(4)); });
  var m1 = MES.indexOf(leer('de')), m2 = MES.indexOf(leer('a'));
  if (m1 < 1) m1 = ultimo || 1;
  if (m2 < 1) m2 = m1;
  if (m2 < m1) { var tt = m1; m1 = m2; m2 = tt; }
  var vista = leer('vista') === 'Mes por mes' ? 'Resumen mes por mes' : CP_CONS_VISTAS_.indexOf(leer('vista')) >= 0 ? leer('vista') : 'Resumen';
  var completa = /^Completa/.test(vista);
  var orden = CP_CONS_ORDEN_.indexOf(leer('orden')) >= 0 ? leer('orden') : 'Total a pagar';
  var selEmp = leer('emp'), soloMarc = selEmp === CP_CONS_EMP_[1];
  var unaEmp = emp.filter(function (e) { return e.nombre === selEmp; })[0] || null;   // 🏢 una sola empresa: se ve mes por mes, como su liquidación
  var mensual = /mes por mes/.test(vista) || !!unaEmp;
  var no = {}; CP_consNo_().forEach(function (r) { no[r] = 1; });
  var meses = []; for (var mm = m1; mm <= m2; mm++) meses.push(mm);
  var nomPer = m1 === m2 ? MES[m1] + ' ' + anio : m1 === 1 && m2 === 12 ? 'todo el año ' + anio : MES[m1] + ' a ' + MES[m2] + ' ' + anio;
  var cols = completa ? CP_consColsCompleta_() : CP_consColsResumen_(), K = cols.length;
  var ci = function (k) { for (var j = 0; j < K; j++) if (cols[j].k === k) return j; return -1; };
  var iNA = ci('cna'), iSF = ci('sfp'), iPag = ci('pagar'), iTot = ci('total');
  var completo = function (x) { try { return x && x[21] ? JSON.parse(x[21]) : {}; } catch (e) { return {}; } };
  var faltaCompleto = false;
  // severidad del estado del SIRE (para mostrar el peor del período)
  var sev = function (s) { s = String(s || ''); return /^⚠/.test(s) ? 5 : /^⚪/.test(s) && /presentad/i.test(s) ? 4 : /^🟡/.test(s) ? 3 : /^🔁/.test(s) ? 2 : /^✅/.test(s) ? 1 : 0; };
  var revisar = function (s) { return sev(s) >= 4; };

  /** cifras de una empresa en una lista de meses → {v: [..K], sv, sc, ed, libro, hay, at, av, alertas: []} */
  var calc = function (e, ms, flujo) {   // flujo: fila de UN mes en «mes por mes» → lo no usado de ese mes (no el acumulado)
    var o = { v: new Array(K).fill(0), sv: '', sc: '', ed: '', libro: '', hay: false, at: 0, av: 0, alertas: [], mano: {} }, pri = {};
    ms.forEach(function (m) {
      var x = liq[e.ruc + '|' + anio + ('0' + m).slice(-2)];
      if (!x) return;
      var c = completo(x);
      if (!x[21]) faltaCompleto = true;
      o.hay = o.hay || !!(+x[3] || +x[4] || +x[11]); o.libro = x[15] || o.libro;
      (c._ed || []).forEach(function (k) { cols.forEach(function (col, j) { if ((col.s || []).indexOf(k) >= 0) { var lm = o.mano[j] = o.mano[j] || []; if (lm[lm.length - 1] !== MES[m]) lm.push(MES[m]); } }); });
      cols.forEach(function (col, j) {
        if (col.u === 'acum' && !flujo) return;   // se suma aparte: de enero al último mes
        var val = col.v(x, c);
        if (col.u === 'ult') o.v[j] = val; else if (col.u === 'pri') { if (!pri[j]) { o.v[j] = val; pri[j] = 1; } } else o.v[j] += val;
      });
      if (sev(x[12]) >= sev(o.sv)) o.sv = String(x[12] || ''); if (sev(x[13]) >= sev(o.sc)) o.sc = String(x[13] || '');
      if (revisar(x[12])) o.alertas.push(MES[m] + ' · ventas: ' + x[12]);
      if (revisar(x[13])) o.alertas.push(MES[m] + ' · compras: ' + x[13]);
      if (x[14]) o.ed = '✏️';
    });
    // 🟡 acumulado: de enero hasta el último mes pedido (lo no anotado sale en el último mes en que apareció en la propuesta)
    var hasta = Math.max.apply(null, ms);
    for (var ma = flujo ? hasta : 1; ma <= hasta; ma++) {
      var xa = liq[e.ruc + '|' + anio + ('0' + ma).slice(-2)];
      if (!xa) continue;
      var ca = completo(xa);
      if (!flujo) cols.forEach(function (col, j) { if (col.u === 'acum') o.v[j] += col.v(xa, ca); });
      o.at += +xa[20] || 0; o.av += (+xa[19] || 0) - (+xa[20] || 0);
    }
    o.v = o.v.map(function (z) { return Math.round(z * 100) / 100; });
    return o;
  };

  // empresas con sus cifras del período
  var lista = [];
  emp.forEach(function (e) {
    var o = calc(e, meses);
    if (!o.hay && !e.activa) return;
    o.e = e; o.marc = !no[e.ruc];
    if (soloMarc && !o.marc) return;
    if (unaEmp && e.ruc !== unaEmp.ruc) return;
    if (unaEmp) o.marc = true;
    lista.push(o);
  });
  lista.sort(function (a, b) {
    if (orden === 'Nombre') return a.e.nombre < b.e.nombre ? -1 : 1;
    var j = orden === 'IGV no usado' ? iNA : iTot;
    return (j >= 0 ? b.v[j] - a.v[j] : 0) || (a.e.nombre < b.e.nombre ? -1 : 1);
  });
  var marc = lista.filter(function (o) { return o.marc; });
  var sum = function (arr, j) { return Math.round(arr.reduce(function (s, o) { return s + (o.v[j] || 0); }, 0) * 100) / 100; };
  // 🟡 en el año (aunque el período elegido no tenga): para que nunca pase desapercibido
  var naAnio = 0, naEmp = 0;
  marc.forEach(function (o) {
    var s = 0; for (var m = 1; m <= 12; m++) { var x = liq[o.e.ruc + '|' + anio + ('0' + m).slice(-2)]; if (x) s += +x[19] || 0; }
    naAnio += s; if (s) naEmp++;
  });

  // ── la hoja
  var nCol = 2 + K + 4;   // ☑ · Empresa · cifras · SIRE ventas · SIRE compras · ✏️ · RUC
  var filasMes = mensual ? marc.length * (meses.length + 2) : 0;
  try { CP_liqQuitarGrupos_(h); } catch (e) {}   // los [+] de la vista anterior
  h.clear(); h.clearNotes(); h.setConditionalFormatRules([]);
  try { h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations(); h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart(); } catch (e) {}
  try { h.showRows(1, h.getMaxRows()); } catch (e) {}
  CP_recortar_(h, CP_CONS_F_ + lista.length + filasMes + 12, Math.max(nCol, 20));
  var NC = Math.max(nCol, 20), M = '#,##0.00;[Red]-#,##0.00;"–"', GRIS = CP_.GRIS;
  h.getRange(1, 1, h.getMaxRows(), NC).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  h.setHiddenGridlines(true);
  // 📌 filas combinadas en dos partes (A:B y C:fin) para poder inmovilizar ☑ y Empresa al deslizar a la derecha
  h.getRange(1, 1, 1, 2).merge().setBackground('#674EA7');
  h.getRange(1, 3, 1, NC - 2).merge().setValue('🧮 Consolidado de IGV y renta · todas las empresas').setFontSize(18).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#674EA7');
  h.setRowHeight(1, 44);

  // fila 2: filtros
  // columnas que nunca se pliegan: ahí van filtros y tarjetas (en las vistas completas el detalle se esconde en [+])
  var vis = [1, 2];
  cols.forEach(function (c, j) { if (!c.d) vis.push(3 + j); });
  for (var vs = 3 + K; vs <= nCol; vs++) vis.push(vs);
  while (vis.length < 20) vis.push(vis[vis.length - 1] + 1);   // por si hubiera pocas columnas
  var tramo = function (fila, a, b) { return h.getRange(fila, vis[a], 1, vis[b] - vis[a] + 1); };
  var pos = {};
  var dd = function (i, k, val, opciones, etiqueta) {
    h.getRange(2, vis[1 + 3 * i]).setValue(etiqueta).setFontWeight('bold').setFontColor(GRIS).setHorizontalAlignment('right');
    var r = tramo(2, 2 + 3 * i, 3 + 3 * i).merge();
    pos[k] = r.getCell(1, 1).getA1Notation();
    r.setValue(val).setFontWeight('bold').setFontSize(11).setHorizontalAlignment('center').setBackground('#EDE9FE')
      .setBorder(true, true, true, true, false, false, '#C4B5FD', SpreadsheetApp.BorderStyle.SOLID)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(opciones, true).setAllowInvalid(false).build());
  };
  h.getRange(2, 1, 1, NC).setBackground('#F5F3FF');
  dd(0, 'anio', anio, Object.keys(anios).sort().reverse(), 'Año');
  dd(1, 'de', MES[m1], MES.slice(1), 'Desde');
  dd(2, 'a', MES[m2], MES.slice(1), 'Hasta');
  dd(3, 'emp', unaEmp ? unaEmp.nombre : soloMarc ? CP_CONS_EMP_[1] : CP_CONS_EMP_[0], CP_CONS_EMP_.concat(emp.map(function (e) { return e.nombre; })), 'Empresas');
  dd(4, 'vista', vista, CP_CONS_VISTAS_, 'Vista');
  dd(5, 'orden', orden, CP_CONS_ORDEN_, 'Orden');
  CP_guardarJson_('CP_CONS_POS', pos);
  h.setRowHeight(2, 30);

  // fila 3: 🟡 aviso del IGV no usado (siempre visible)
  var naPer = iNA >= 0 ? sum(marc, iNA) : 0, atPer = marc.reduce(function (s, o) { return s + o.at; }, 0), avPer = marc.reduce(function (s, o) { return s + o.av; }, 0);
  var fx = function (z) {
    var t = (Math.round(Math.abs(z) * 100) / 100).toFixed(2).split('.');
    return (z < 0 ? '-' : '') + 'S/ ' + t[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + t[1];
  };
  var nEmpNA = iNA >= 0 ? marc.filter(function (o) { return o.v[iNA]; }).length : 0;
  var aviso = naAnio || naPer
    ? '🟡  IGV NO USADO pendiente (facturas no anotadas, acumulado de enero a ' + MES[m2] + ' ' + anio + '): ' + fx(naPer) + ' en ' + nEmpNA + ' empresa(s)' +
      (naPer ? ' — aún a tiempo de anotar: ' + fx(atPer) + ' · ya vencido: ' + fx(Math.max(0, avPer)) : '') +
      (m2 < 12 && naAnio !== naPer ? '   |   en todo ' + anio + ': ' + fx(naAnio) : '') + '. Solo informativo: no cambia el IGV a pagar.'
    : '✅  Sin IGV no usado (no anotado) en ' + anio + ' en las empresas marcadas.';
  h.getRange(3, 1, 1, 2).merge().setValue(naAnio || naPer ? '🟡 IGV NO USADO' : '✅ IGV no usado').setFontWeight('bold').setFontSize(11)
    .setBackground(naAnio || naPer ? '#FFEDD5' : '#DCFCE7').setFontColor(naAnio || naPer ? '#9A3412' : '#166534');
  h.getRange(3, 3, 1, NC - 2).merge().setValue(aviso.replace(/^🟡\s+IGV NO USADO\s*/, '').replace(/^✅\s+/, '')).setFontWeight('bold').setFontSize(11).setWrap(true)
    .setBackground(naAnio || naPer ? '#FFEDD5' : '#DCFCE7').setFontColor(naAnio || naPer ? '#9A3412' : '#166534')
    .setBorder(null, true, null, null, null, null, naAnio || naPer ? '#EA580C' : '#16A34A', SpreadsheetApp.BorderStyle.SOLID_THICK);
  h.setRowHeight(3, 34);

  // filas 4-5: tarjetas
  var iVen = 0, iCom = 2, iIgv = -1;
  cols.forEach(function (c, j) { if (c.t === 'IGV del mes') iIgv = j; if (c.t === 'Ventas S/') iVen = j; if (c.t === 'Compras S/') iCom = j; });
  if (completa) { iVen = -1; iCom = -1; }
  var tarj = [
    ['Ventas', completa ? marc.reduce(function (s, o) { return s + (o.v[ci('vg')] || 0) + (o.v[ci('vng')] || 0); }, 0) : sum(marc, iVen), '#0F172A', '#FFFFFF'],
    ['Compras', completa ? marc.reduce(function (s, o) { return s + (o.v[ci('cg')] || 0) + (o.v[ci('cng')] || 0); }, 0) : sum(marc, iCom), '#0F172A', '#FFFFFF'],
    ['IGV del mes', iIgv >= 0 ? sum(marc, iIgv) : 0, '#0F172A', '#FFFFFF'],
    ['Saldo a favor', iSF >= 0 ? sum(marc, iSF) : 0, '#15803D', '#FFFFFF'],
    ['TOTAL A PAGAR', iTot >= 0 ? sum(marc, iTot) : 0, '#B91C1C', '#FFFFFF'],
    ['🟡 IGV no usado (acumulado)', naPer, '#9A3412', '#FFF7ED']
  ];
  tarj.forEach(function (t, i) {
    tramo(4, 2 + 3 * i, 4 + 3 * i).merge().setValue(t[0]).setFontColor(GRIS).setFontSize(9).setHorizontalAlignment('center').setBackground(t[3]);
    tramo(5, 2 + 3 * i, 4 + 3 * i).merge().setValue(Math.round(t[1] * 100) / 100).setNumberFormat(M).setFontSize(15).setFontWeight('bold')
      .setFontColor(t[2]).setHorizontalAlignment('center').setBackground(t[3]);
    h.getRange(4, vis[2 + 3 * i], 2, vis[4 + 3 * i] - vis[2 + 3 * i] + 1).setBorder(true, true, true, true, null, null, '#CBD5E1', SpreadsheetApp.BorderStyle.SOLID);
  });
  h.setRowHeight(4, 20); h.setRowHeight(5, 32);
  h.getRange(6, 1, 1, 2).merge().setValue('📅  ' + nomPer.toUpperCase()).setFontWeight('bold').setFontColor('#674EA7');
  h.getRange(6, 3, 1, NC - 2).merge().setValue((unaEmp ? '🏢 ' + unaEmp.nombre + ' mes por mes (' + (completa ? 'completa' : 'resumen') + ')' :
    vista.toLowerCase() + ' · ' + marc.length + ' de ' + lista.length + ' empresa(s) marcada(s)') +
    (faltaCompleto && completa ? '   ⚠️ algunas cifras faltan: use el menú «Consolidado (actualizar)» una vez' : '') +
    '   ·   actualizado ' + CP_fechaHora_(CP_ahora_())).setFontWeight('bold').setFontColor('#674EA7');

  // filas 7-8: grupos y títulos
  var GR = { v: ['💰 VENTAS', '#1D4ED8'], c: ['🛒 COMPRAS', '#15803D'], i: ['🧮 IGV', '#7C3AED'], p: ['💵 A PAGAR', '#B91C1C'], r: ['📈 RENTA', '#A64D79'] };
  if (completa) { GR.p = ['🧾 PERCEPCIONES Y RETENCIONES', '#B45309']; GR.t = ['✅ RESULTADO', '#0F172A']; }
  var gc = 3;
  while (gc - 3 < K) {
    var g = cols[gc - 3].g, n = 0; while (gc - 3 + n < K && cols[gc - 3 + n].g === g) n++;
    var gg = GR[g] || ['', '#334155'];
    h.getRange(7, gc, 1, n).merge().setValue(gg[0]).setBackground(gg[1]).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
    gc += n;
  }
  h.getRange(7, 1, 1, 2).setBackground('#334155');
  h.getRange(7, 3 + K, 1, 4).merge().setValue('SIRE').setBackground('#334155').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  var tit = [mensual ? '' : '☑', mensual ? 'Empresa / mes' : 'Empresa'].concat(cols.map(function (c) { return c.t; })).concat(['SIRE ventas', 'SIRE compras', '✏️', 'RUC']);
  h.getRange(8, 1, 1, nCol).setValues([tit]).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#334155').setHorizontalAlignment('center').setWrap(true).setFontSize(9);
  h.getRange(8, 1, 1, nCol).setNotes([['Marque ☑ / desmarque las empresas: los totales y tarjetas suman solo las marcadas. «Empresas → Solo marcadas ☑» oculta las demás.', '']
    .concat(cols.map(function (c) { return c.h || ''; })).concat(['', '', 'Celdas de la liquidación escritas a mano.', ''])]);
  if (iNA >= 0) h.getRange(8, 3 + iNA).setBackground('#C2410C');
  h.setRowHeight(8, 40);

  // tabla
  var F = CP_CONS_F_, filas = [], notas = [], mapa = {}, manos = [], fondos = [], negritas = [], chk = [];
  var link = function (o, txt) { return o.libro ? '=HYPERLINK("https://docs.google.com/spreadsheets/d/' + o.libro + '/edit","' + String(txt).replace(/"/g, '""') + '")' : txt; };
  var notaNA = function (o) { return iNA >= 0 && o.v[iNA] ? 'Solo informativo.\nA tiempo de anotar (12 meses): ' + fx(o.at) + '\nYa vencido: ' + fx(Math.max(0, o.av)) : ''; };
  var filaDe = function (o, nombre, conChk) {
    var nt = new Array(nCol).fill('');
    if (o.alertas.length) nt[1] = '⚠️ Revisar:\n' + o.alertas.join('\n');
    if (iNA >= 0) nt[2 + iNA] = notaNA(o);
    if (o.sv && meses.length > 1) nt[2 + K] = 'El peor estado del período.';
    Object.keys(o.mano || {}).forEach(function (j) {   // ✏️ cifra escrita a mano en la liquidación → fucsia, como allá
      j = +j; manos.push([F + filas.length, 3 + j]);
      nt[2 + j] = ('✏️ Escrito a mano en la liquidación' + (o.mano[j].length > 1 || meses.length > 1 ? ': ' + o.mano[j].join(', ') : '') + '.\n' + nt[2 + j]).trim();
    });
    notas.push(nt);
    return [conChk ? o.marc : '', link(o, nombre + (o.alertas.length ? ' ⚠️' : ''))].concat(o.v).concat([o.sv, o.sc, o.ed, o.e.ruc]);
  };
  if (!mensual) {
    lista.forEach(function (o, i) { mapa[String(F + i)] = o.e.ruc; filas.push(filaDe(o, o.e.nombre, true)); if (!o.marc) fondos.push([F + i, '#F1F5F9']); });
    chk.push([F, lista.length]);
  } else {
    marc.forEach(function (o) {
      filas.push(['', link(o, '🏢 ' + o.e.nombre + (o.alertas.length ? ' ⚠️' : ''))].concat(new Array(K).fill('')).concat(['', '', '', o.e.ruc]));
      notas.push(new Array(nCol).fill('')); fondos.push([F + filas.length - 1, '#E0E7FF']); negritas.push(F + filas.length - 1);
      meses.forEach(function (m) {
        var x = calc(o.e, [m], true); x.e = o.e;
        filas.push(filaDe(x, '   ' + MES[m], false));
      });
      var st = filaDe(o, '   Subtotal', false); st[2 + K] = ''; st[3 + K] = ''; filas.push(st); fondos.push([F + filas.length - 1, '#F1F5F9']); negritas.push(F + filas.length - 1);
    });
  }
  CP_guardarJson_('CP_CONS_FILAS', mapa);
  if (filas.length) {
    h.getRange(F, 1, filas.length, nCol).setValues(filas).setNotes(notas);
    h.getRange(F, 3, filas.length + 1, K).setNumberFormat(M);
    cols.forEach(function (c, j) { if (c.fmt && c.fmt !== M && !/#,##0\.00/.test(c.fmt)) h.getRange(F, 3 + j, filas.length + 1, 1).setNumberFormat(c.fmt); });
    h.getRange(F, 2, filas.length, 1).setFontWeight('bold');
    h.getRange(F, 3 + K, filas.length, 3).setHorizontalAlignment('center');
    h.getRange(F, 6 + K, filas.length, 1).setNumberFormat('@').setFontColor(GRIS).setFontSize(8);
    chk.forEach(function (c) { if (c[1]) h.getRange(c[0], 1, c[1], 1).insertCheckboxes().setHorizontalAlignment('center'); });
    fondos.forEach(function (f) { h.getRange(f[0], 1, 1, nCol).setBackground(f[1]); });
    negritas.forEach(function (r) { h.getRange(r, 1, 1, nCol).setFontWeight('bold'); });
    if (iNA >= 0) h.getRange(F, 3 + iNA, filas.length + 1, 1).setBackground('#FFEDD5').setFontColor('#9A3412').setFontWeight('bold');
    if (iTot >= 0) h.getRange(F, 3 + iTot, filas.length + 1, 1).setFontWeight('bold');
    var mc = CP_manoFucsia_() ? CP_MANO_ : { bg: CP_MANO_.bgViejo, fg: CP_MANO_.fgViejo };
    manos.forEach(function (z) { h.getRange(z[0], z[1]).setBackground(mc.bg).setFontColor(mc.fg).setFontWeight('bold'); });
  }
  var ft = F + filas.length;
  var tot = cols.map(function (c, j) { return sum(marc, j); });
  h.getRange(ft, 1, 1, nCol).setValues([['', 'TOTAL (' + marc.length + (marc.length < lista.length ? ' marcadas' : '') + ')'].concat(tot).concat(['', '', '', ''])])
    .setFontWeight('bold').setBackground('#EDE9FE').setNumberFormat(M);
  h.getRange(ft, 2).setNumberFormat('@');
  if (iNA >= 0) h.getRange(ft, 3 + iNA).setBackground('#FED7AA');
  h.getRange(8, 1, filas.length + 2, nCol).setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
  try { h.setRowHeightsForced(F, filas.length + 1, 26); } catch (e) {}

  var reglas = [];
  var rS = h.getRange(F, 3 + K, Math.max(1, filas.length), 2);
  [['✅', '#DCFCE7', '#166534'], ['🔁', '#EDE9FE', '#5B21B6'], ['🟡', '#FEF9C3', '#854D0E'], ['⚠', '#FEE2E2', '#991B1B'], ['⚪', '#FEE2E2', '#991B1B']].forEach(function (x) {
    reglas.push(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(x[0]).setBackground(x[1]).setFontColor(x[2]).setRanges([rS]).build());
  });
  [iPag, iTot].forEach(function (j) { if (j >= 0) reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#B91C1C').setRanges([h.getRange(F, 3 + j, filas.length + 1, 1)]).build()); });
  if (iSF >= 0) reglas.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#15803D').setRanges([h.getRange(F, 3 + iSF, filas.length + 1, 1)]).build());
  reglas.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains('⚠️').setFontColor('#B91C1C').setRanges([h.getRange(F, 2, Math.max(1, filas.length), 1)]).build());
  h.setConditionalFormatRules(reglas);

  h.getRange(ft + 2, 3, 1, NC - 2).merge().setValue('SIRE: ✅ aceptado tal cual · 🔁 aceptado con cambios · 🟡 solo propuesta · ⚪ sin movimiento · ⚠️ revisar. ' +
    'Rojo = a pagar; verde = saldo a favor; naranja = IGV no usado (solo informativo); 🟣 fucsia = cifra escrita a mano en la liquidación (la nota dice en qué mes). Clic en el nombre → abre su liquidación. ' +
    'Saldo a favor de un período = el del último mes. Las cifras vienen de las fórmulas de cada liquidación (con lo editado a mano).').setFontColor(GRIS).setFontSize(8).setWrap(true);
  h.setRowHeight(ft + 2, 30);
  h.setColumnWidth(1, 28); h.setColumnWidth(2, 165);
  try { h.getRange(F, 2, Math.max(1, filas.length + 1), 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP); } catch (e) {}   // 📌 columna fija: angosta para que no ocupe media pantalla (el nombre completo está en la liquidación)
  for (var c = 3; c < 3 + K; c++) h.setColumnWidth(c, completa ? 92 : 100);
  h.setColumnWidth(3 + K, 150); h.setColumnWidth(4 + K, 150); h.setColumnWidth(5 + K, 40); h.setColumnWidth(6 + K, 90);
  for (var c2 = nCol + 1; c2 <= NC; c2++) h.setColumnWidth(c2, 60);
  // [+] columnas de detalle plegadas (como en la liquidación): se abren con el botón de arriba
  var d0 = null;
  for (var cc = 0; cc <= K; cc++) {
    var det = cc < K && cols[cc].d;
    if (det && d0 === null) d0 = cc;
    if (!det && d0 !== null) {
      try { h.getRange(1, 3 + d0, 1, cc - d0).shiftColumnGroupDepth(1); h.getColumnGroup(3 + d0, 1).collapse(); } catch (e) { console.warn('grupo: ' + e.message); }
      d0 = null;
    }
  }
  try { h.setFrozenColumns(2); } catch (e) { console.warn('inmovilizar: ' + e.message); }   // 📌 ☑ y Empresa fijos al deslizar
  h.setFrozenRows(8);
}
