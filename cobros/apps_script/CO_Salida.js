/** 💰 Cobros · Grupo — CO_Salida.js: los reportes en PDF (para mandar al cliente) y en Excel. Mismos números que la ventana. */
function CO_h_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function CO_n_(x) { return x == null || x === '' ? '' : Math.abs(x) < 0.005 ? '0.00' : x < 0 ? '(' + CO_fm_(-x) + ')' : CO_fm_(x); }
function CO_titulo_(R, q) {
  var cn = q.c ? CO_rNombres_(R)[q.c] || q.c : '', en = q.e ? (R.D.facs.filter(function (f) { return f.e === q.e; })[0] || {}).en || '' : '';
  return { cn: cn, en: en, t: q.t === 'emp' ? 'Cobros por empresa' : cn ? 'Estado de cuenta' : 'Cuentas por cobrar', sub: [cn && !/^S\/RUC/.test(q.c) ? cn + ' · RUC ' + q.c : cn, en, { sal: 'con saldo', ven: 'solo vencidas', can: 'ya cobradas' }[q.ver] || '', q.desde || q.hasta ? 'emitidas ' + (q.desde ? 'desde ' + CO_ff_(q.desde) : '') + (q.hasta ? ' hasta ' + CO_ff_(q.hasta) : '') : ''].filter(String).join(' · '),
    arch: ((q.t === 'emp' ? 'Cobros por empresa' : cn ? 'Estado de cuenta ' + cn : 'Cuentas por cobrar') + (en ? ' ' + en : '') + ' ' + CO_hoy_()).replace(/[\\\/:*?"<>|]+/g, ' ').slice(0, 100) };
}

function CO_pdfHtml_(R, q) {
  var T = CO_titulo_(R, q), b = '', td = function (x, c, s) { return '<td' + (c ? ' class="' + c + '"' : '') + (s ? ' colspan="' + s + '"' : '') + '>' + x + '</td>'; };
  if (q.t === 'emp') CO_rPorEmpresa_(R, q).forEach(function (x) {
    b += '<h2>' + CO_h_(x.en) + ', ' + (x.mo === 'USD' ? 'dólares' : 'soles') + '</h2><table><tr><th>Cliente</th><th class="n">Ventas</th><th class="n">Cobrado</th><th class="n">Por cobrar</th><th class="n">De eso, vencido</th></tr>' +
      x.cl.map(function (c) { return '<tr>' + td(CO_h_(c.cn)) + c.t.map(function (v) { return td(CO_n_(v), 'n'); }).join('') + '</tr>'; }).join('') + '<tr class="t">' + td('Total') + x.t.map(function (v) { return td(CO_n_(v), 'n'); }).join('') + '</tr></table>';
  });
  else if (q.t === 'cli') CO_rPorCliente_(R, q).forEach(function (c) {
    b += '<h2>' + CO_h_(c.cn) + ' · ' + CO_h_(c.en) + ' · ' + (c.mo === 'USD' ? 'dólares' : 'soles') + '</h2>' + c.gs.map(function (g) {
      return '<h3>' + g.g + ' (' + g.n + ')</h3><table><tr><th style="width:65px">Fecha</th><th style="width:130px">Documento</th><th>Concepto</th><th class="n" style="width:85px">Monto ' + CO_sim_(c.mo) + '</th></tr>' + g.l.map(function (l) { return '<tr>' + td(CO_ff_(l.f)) + td(CO_h_(l.d)) + td(CO_h_(l.k)) + td(CO_n_(l.m), 'n') + '</tr>'; }).join('') + '<tr class="t">' + td('Total', '', 3) + td(CO_n_(g.tot), 'n') + '</tr></table>';
    }).join('') + '<table class="s"><tr><td>' + (c.sal < 0 ? 'Saldo a su favor' : 'Saldo por pagar') + '</td><td class="n">' + CO_sim_(c.mo) + ' ' + CO_fm_(Math.abs(c.sal)) + '</td></tr></table>';
  });
  else {
    var P = CO_rPorFactura_(R, q), am = function (v) { return P.ms.map(function (m) { return v[m].map(function (x) { return td(CO_n_(x), 'n'); }).join(''); }).join(''); }, va = 3 * P.ms.length;
    b = '<table><tr><th>Documento</th><th>Tipo</th><th>Fecha</th><th>Vence</th><th>Operación</th>' + P.ms.map(function (m) { return ['Total', 'Abonos', 'Saldo'].map(function (l) { return '<th class="n">' + l + ' ' + CO_sim_(m) + '</th>'; }).join(''); }).join('') + '</tr>' +
      P.cl.map(function (c) {
        return (q.c ? '' : '<tr class="c">' + td(CO_h_(c.cn), '', 5) + am(c.tot) + '</tr>') + c.facs.map(function (f) {
          if (q.res) return '<tr>' + td('<b>' + f.doc + '</b>') + td(f.et) + td(CO_ff_(f.f)) + td(CO_ff_(f.v)) + td(CO_h_(f.en)) + am(f.tot) + '</tr>';
          return '<tr class="f">' + td('<b>' + f.doc + '</b>') + td('Factura') + td(CO_ff_(f.f)) + td(CO_ff_(f.v)) + td(CO_h_(f.en)) + am(f.ini) + '</tr>' + f.movs.map(function (m) { return '<tr>' + td('') + td(m.q) + td(CO_ff_(m.f)) + td('') + td(CO_h_(m.op)) + am(m.v) + '</tr>'; }).join('') + '<tr class="sf">' + td('Saldo de ' + f.doc + ': ' + f.et.toLowerCase(), '', 5) + am(f.tot) + '</tr>';
        }).join('') + c.cta.map(function (x) { return '<tr class="sf">' + td('A cuenta') + td(x.q) + td(CO_ff_(x.f)) + td('') + td(CO_h_(x.op)) + am(x.v) + '</tr>'; }).join('');
      }).join('') + '<tr class="t">' + td('Total', '', 5) + am(P.tot) + '</tr></table>';
  }
  return '<html><head><meta charset="utf-8"><style>@page{margin:14mm 10mm}body{font-family:Arial,sans-serif;font-size:' + (q.t === 'fac' && !q.mon ? '8' : '9.5') + 'px;color:#111}h1{font-size:19px;font-weight:normal;margin:0}h2{font-size:12.5px;margin:16px 0 4px;border-top:2px solid #111;padding-top:6px}h3{font-size:10.5px;margin:8px 0 2px}p{margin:3px 0 10px;color:#555}' +
    'table{border-collapse:collapse;width:100%}th{background:#111;color:#fff;text-align:left;padding:4px;font-weight:normal}td{padding:3px 4px;border-top:1px solid #ddd}.n{text-align:right;white-space:nowrap}.t td{font-weight:bold;border-top:1.5px solid #111;background:#f5f5f2}.c td{font-weight:bold;background:#ececec;border-top:1.5px solid #111}.sf td{font-weight:bold;border-top:1px solid #111}.s{margin-top:8px}.s td{background:#ffe600;font-weight:bold;font-size:12px;padding:7px;border:0}</style></head><body><h1>' + T.t + '</h1><p>' + CO_h_(T.sub) + (T.sub ? '<br>' : '') + 'Al ' + CO_ff_(R.D.hoy) + '</p>' +
    (b || '<p>No hay facturas con esos filtros.</p>') + (q.c ? '<p style="margin-top:14px">' + CO_h_(CO_cfg_().firma) + '</p>' : '') + '</body></html>';
}
function CO_pdf_(R, q) { return Utilities.newBlob(CO_pdfHtml_(R, q), 'text/html', 'r.html').getAs('application/pdf').setName(CO_titulo_(R, q).arch + '.pdf'); }

/** Filas del Excel: {filas, dinero:[columnas], fechas:[columnas], negrita:[filas]} (números y fechas de verdad, para sumar y filtrar). */
function CO_xlsFilas_(R, q) {
  var F = [], N = [], D = CO_fecha_;
  if (q.t === 'emp') { F.push(['Empresa', 'Moneda', 'Cliente', 'Ventas', 'Cobrado', 'Por cobrar', 'De eso, vencido']); CO_rPorEmpresa_(R, q).forEach(function (x) { x.cl.forEach(function (c) { F.push([x.en, CO_sim_(x.mo), c.cn].concat(c.t)); }); F.push([x.en, CO_sim_(x.mo), 'Total'].concat(x.t)); N.push(F.length); }); return { filas: F, dinero: [4, 5, 6, 7], fechas: [], negrita: N }; }
  if (q.t === 'cli') { F.push(['Cliente', 'Empresa', 'Moneda', 'Grupo', 'Fecha', 'Documento', 'Concepto', 'Monto']); CO_rPorCliente_(R, q).forEach(function (c) { var y = [c.cn, c.en, CO_sim_(c.mo)]; c.gs.forEach(function (g) { g.l.forEach(function (l) { F.push(y.concat([g.g, D(l.f), l.d, l.k, g.resta ? -l.m : l.m])); }); }); F.push(y.concat(['Saldo', '', '', '', c.sal])); N.push(F.length); }); return { filas: F, dinero: [8], fechas: [5], negrita: N }; }
  var P = CO_rPorFactura_(R, q), am = function (v) { return [].concat.apply([], P.ms.map(function (m) { return v[m].map(function (x) { return x == null ? '' : x; }); })); };
  F.push(['Cliente', 'Documento', 'Tipo', 'Fecha', 'Vence', 'Empresa o banco', 'T.C.'].concat([].concat.apply([], P.ms.map(function (m) { return ['Total ', 'Abonos ', 'Saldo '].map(function (l) { return l + CO_sim_(m); }); })), ['Detalle']));
  P.cl.forEach(function (c) {
    c.facs.forEach(function (f) {
      if (!q.res) { F.push([c.cn, f.doc, 'Factura', D(f.f), D(f.v), f.en, f.tc].concat(am(f.ini), [f.gl])); f.movs.forEach(function (m) { F.push([c.cn, f.doc, m.q, D(m.f), '', m.op, ''].concat(am(m.v), [''])); }); }
      F.push([c.cn, f.doc, 'Saldo: ' + f.et, D(f.f), D(f.v), f.en, f.tc].concat(am(f.tot), [f.gl])); if (!q.res) N.push(F.length);
    });
    c.cta.forEach(function (x) { F.push([c.cn, 'A cuenta', x.q, D(x.f), '', x.op, ''].concat(am(x.v), [''])); });
    F.push([c.cn, 'Total del cliente', '', '', '', '', ''].concat(am(c.tot), [''])); N.push(F.length);
  });
  F.push(['Total general', '', '', '', '', '', ''].concat(am(P.tot), [''])); N.push(F.length);
  return { filas: F, dinero: P.ms.length === 2 ? [8, 9, 10, 11, 12, 13] : [8, 9, 10], fechas: [4, 5], negrita: N };
}
function CO_excel_(R, q) {
  var X = CO_xlsFilas_(R, q), T = CO_titulo_(R, q), ss = SpreadsheetApp.create('cobros_tmp', X.filas.length + 5, X.filas[0].length), id = ss.getId();
  try {
    var h = ss.getSheets()[0], n = X.filas.length, m = X.filas[0].length; h.setName('Reporte');
    h.getRange(1, 1).setValue(T.t + (T.sub ? ' · ' + T.sub : '') + ' · al ' + CO_ff_(R.D.hoy)).setFontWeight('bold').setFontSize(13);
    h.getRange(3, 1, n, m).setNumberFormat('@'); X.dinero.forEach(function (c) { h.getRange(4, c, n, 1).setNumberFormat('#,##0.00;[Red]-#,##0.00'); }); X.fechas.forEach(function (c) { h.getRange(4, c, n, 1).setNumberFormat('dd/mm/yyyy'); });
    if (q.t === 'fac' || !q.t) h.getRange(4, 7, n, 1).setNumberFormat('0.000');
    h.getRange(3, 1, n, m).setValues(X.filas); h.getRange(3, 1, 1, m).setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
    if (X.negrita.length) h.getRangeList(X.negrita.map(function (f) { return 'A' + (f + 2) + ':' + String.fromCharCode(64 + m) + (f + 2); })).setFontWeight('bold').setBackground('#f5f5f2');
    h.setFrozenRows(3); if (n > 1) h.getRange(3, 1, n, m).createFilter(); h.setColumnWidth(1, 250); for (var i = 2; i <= m; i++) h.setColumnWidth(i, i === m && q.t !== 'emp' && q.t !== 'cli' ? 260 : 115); if (q.t === 'cli') h.setColumnWidth(7, 260);
    SpreadsheetApp.flush();
    var r = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Google no entregó el Excel. Pruebe otra vez.');
    return r.getBlob().setName(T.arch + '.xlsx');
  } finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
}
