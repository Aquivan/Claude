/**
 * 🔗 Cruce Facturas y Guías — CG_Reporte.js: el libro de cada empresa y año «🔗 Cruce Facturas-Guías AAAA · Empresa».
 *
 *   📋 Resumen            semáforo de compras y ventas, por mes, y lo más urgente.
 *   🛒 Compras / 💰 Ventas una fila por comprobante: estado, clase, guías (enlace a su PDF), cómo se unieron, traslado,
 *                         transportista, guía transportista, factura de flete, cantidades y observaciones.
 *   🚚 Sin factura        guías de proveedores sin compra registrada y guías emitidas sin venta.
 *   📦 Otros traslados    guías que no van con una factura (traslados entre locales, transportista, etc.).
 *   📖 Leyenda            qué significa cada estado.
 * Las columnas «✔ Revisado» y «✍️ Nota» son suyas: se conservan cuando el reporte se rehace.
 */

var CG_COLS_F_ = [
  ['Estado', 130], ['Fecha', 82], ['Tipo', 80], ['Serie-N°', 100], ['RUC', 96], ['Proveedor', 230], ['Total S/', 90], ['Clase', 90],
  ['Por qué esa clase', 200], ['🚚 Guía(s) remitente', 160], ['Cómo se unió', 210], ['Motivo traslado', 150], ['Modalidad', 80],
  ['Inicio traslado', 82], ['Transportista', 190], ['🚛 Guía(s) transportista', 150], ['💵 Factura de flete', 130], ['Placa · Conductor', 200],
  ['Partida → Llegada', 260], ['Peso bruto', 80], ['Cantidades (factura / guía)', 220], ['% parecido', 70], ['Observaciones', 520],
  ['📄 Factura', 70], ['✔ Revisado', 70], ['✍️ Nota', 220], ['Clave', 60]
];
var CG_COLS_G_ = [
  ['Qué es', 240], ['Fecha', 82], ['Guía', 110], ['Tipo', 110], ['Emisor', 220], ['Destinatario', 220], ['Motivo', 170], ['Modalidad', 80],
  ['Transportista', 190], ['Productos', 320], ['Estado SUNAT', 120], ['Observación', 380], ['✔ Revisado', 70], ['✍️ Nota', 220], ['Clave', 60]
];
var CG_ESTADOS_ = [
  ['✅ Conforme', '#DCFCE7', 'La guía se encontró por referencia exacta (la factura cita la guía o la guía cita la factura) y todo cuadra.'],
  ['🔎 Aproximada', '#DBEAFE', 'No hay referencia exacta: se unió por fecha cercana y productos parecidos. Revise que sea la guía correcta.'],
  ['⚠️ Revisar', '#FEF3C7', 'Hay guía, pero algo no cuadra: cantidades, motivo, destinatario, falta la guía del transportista, fechas, etc. Lea «Observaciones».'],
  ['❌ Falta guía', '#FDE2E1', 'Es venta o compra de bienes y no se encontró ninguna guía. Es lo primero que hay que resolver.'],
  ['❌ Guía con problemas', '#FDE2E1', 'La guía está de baja en SUNAT u otro problema grave.'],
  ['⏳ Sin guías del mes', '#E0E7FF', 'Ese mes no tiene ninguna guía descargada: no se puede saber si falta. Descargue las guías del mes (🚚 Guías SUNAT) y vuelva a cruzar.'],
  ['➖ No requiere', '#F1F5F9', 'Servicio, anticipo, nota de crédito/débito, consumo al paso u otro comprobante que no lleva guía.'],
  ['🚫 Anulado', '#E5E7EB', 'El comprobante está anulado o no existe en SUNAT.']
];

function CG_libroReporte_(e, anio, carpeta) {
  var p = PropertiesService.getScriptProperties(), k = 'CG_LIB_' + e.ruc + '_' + anio, id = p.getProperty(k), ss = null;
  if (id) { try { if (!DriveApp.getFileById(id).isTrashed()) ss = SpreadsheetApp.openById(id); } catch (x) {} }
  if (!ss) {
    var nom = '🔗 Cruce Facturas-Guías ' + anio + ' · ' + (e.nombre || e.ruc), f = CG_archivoEn_(carpeta, function (n) { return n === nom; });
    if (f) ss = SpreadsheetApp.openById(f.getId());
    else { ss = SpreadsheetApp.create(nom); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
    p.setProperty(k, ss.getId());
  }
  ss.setSpreadsheetTimeZone(CG_.ZONA);
  ['📋 Resumen', '🛒 Compras', '💰 Ventas', '🚚 Sin factura', '📦 Otros traslados', '📖 Leyenda'].forEach(function (n, i) {
    if (!ss.getSheetByName(n)) { if (i === 0 && ss.getSheets().length === 1 && /^(Hoja|Sheet)/.test(ss.getSheets()[0].getName())) ss.getSheets()[0].setName(n); else ss.insertSheet(n); }
  });
  return ss;
}

/** Lo que la persona escribió (✔ Revisado y ✍️ Nota) por clave, para no perderlo al rehacer. */
function CG_suyo_(h, ncols) {
  var out = {}, n = h.getLastRow() - 1;
  if (n < 1 || h.getLastColumn() < ncols) return out;
  h.getRange(2, ncols - 2, n, 3).getValues().forEach(function (f) { if (f[2] && (f[0] === true || f[1])) out[f[2]] = [f[0] === true, f[1]]; });
  return out;
}

function CG_rich_(txt, url) {
  var b = SpreadsheetApp.newRichTextValue().setText(txt || '');
  if (url && txt) b.setLinkUrl(url);
  return b.build();
}
/** Varias guías en una celda, cada una con su propio enlace. */
function CG_richGuias_(gs) {
  var txt = gs.map(function (g) { return g.serie + '-' + g.numero; }).join(' · ');
  var b = SpreadsheetApp.newRichTextValue().setText(txt), pos = 0;
  gs.forEach(function (g) {
    var t = g.serie + '-' + g.numero, url = g.pdf || g.xml;
    if (url) b.setLinkUrl(pos, pos + t.length, url);
    pos += t.length + 3;
  });
  return b.build();
}

function CG_tipoTxt_(t) { return t + ' · ' + (CG_DOC_[t] || 'Otro'); }
function CG_fechaD_(iso) { var m = String(iso || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : ''; }

var CG_CLASE_TXT_ = { BIEN: '📦 Bien', SERVICIO: '🛠 Servicio', FLETE: '🚛 Flete', ANTICIPO: '💳 Anticipo', SIN_GUIA: '⛽ Consumo', NOTA: '🔻 Nota', NO_APLICA: '➖ Otro', ANULADO: '🚫 Anulado' };

function CG_escribirReporte_(e, anio, res, L, carpeta) {
  var ss = CG_libroReporte_(e, anio, carpeta);
  var orden = function (a, b) { return String(a.F.fecha).localeCompare(String(b.F.fecha)) || String(a.F.serie + a.F.numero).localeCompare(String(b.F.serie + b.F.numero)); };
  ['compra', 'venta'].forEach(function (lib) {
    var h = ss.getSheetByName(lib === 'venta' ? '💰 Ventas' : '🛒 Compras');
    var filas = res.filas.filter(function (R) { return R.F.lib === lib; }).sort(orden);
    CG_tablaFacturas_(h, filas, lib, anio);
  });
  CG_tablaGuias_(ss.getSheetByName('🚚 Sin factura'), res.huerfanas, '#B45309');
  CG_tablaGuias_(ss.getSheetByName('📦 Otros traslados'), res.otras, '#475569');
  CG_resumen_(ss.getSheetByName('📋 Resumen'), e, anio, res, L);
  CG_leyenda_(ss.getSheetByName('📖 Leyenda'));
  return ss;
}

function CG_tablaFacturas_(h, filas, lib, anio) {
  var cols = CG_COLS_F_.map(function (c) { return c.slice(); }), nc = cols.length;
  if (lib === 'venta') cols[5][0] = 'Cliente';
  var suyo = CG_suyo_(h, nc);
  h.clear(); h.clearConditionalFormatRules();
  if (h.getFilter()) h.getFilter().remove();
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations();
  if (h.getMaxColumns() < nc) h.insertColumnsAfter(h.getMaxColumns(), nc - h.getMaxColumns());
  CG_encabezado_(h, cols.map(function (c) { return c[0]; }), cols.map(function (c) { return c[1]; }), lib === 'venta' ? '#166534' : '#0F4C5C');
  if (!filas.length) { h.getRange(2, 1).setValue('Sin comprobantes de ' + (lib === 'venta' ? 'ventas' : 'compras') + ' en ' + anio + '.'); return; }
  var vals = [], rich = [];
  filas.forEach(function (R) {
    var F = R.F, g0 = R.grr[0] || R.grt[0] || {}, s = suyo[F.clave] || [false, ''];
    var trans = R.grr.map(function (g) { return g.modal === '01' ? (g.transpNom || g.transp) : ''; }).filter(String);
    var pc = R.grr.map(function (g) { return [(g.placas || []).join(' '), (g.conductores || [])[0] || ''].filter(String).join(' · '); }).filter(String);
    var rutas = R.grr.map(function (g) { return (g.partida || g.partidaUb || '?') + ' → ' + (g.llegada || g.llegadaUb || '?'); });
    vals.push([R.estado || '', CG_fechaD_(F.fecha), CG_tipoTxt_(F.tipo), F.serie + '-' + F.numero, F.ruc, F.nombre, F.total, CG_CLASE_TXT_[R.clase] || R.clase,
      R.por, '', R.como, R.grr.map(function (g) { return g.motivoTxt || g.motivo || ''; }).filter(String).join(' · '),
      R.grr.map(function (g) { return g.modal === '01' ? 'Público' : g.modal === '02' ? 'Privado' : g.m1l ? 'M1/L' : ''; }).filter(String).join(' · '),
      CG_fechaD_(g0.inicio || g0.fecha), trans.join(' · '), '', R.fletes.map(function (x) { return x.id + (x.exacta ? '' : ' (aprox.)'); }).join(' · '),
      pc.join(' | '), rutas.join(' | '), R.grr.reduce(function (t, g) { return t + (Number(g.peso) || 0); }, 0) || '', R.cant || '',
      R.cob == null ? '' : R.cob / 100, R.obs.join('\n'), '', s[0], s[1], F.clave]);
    rich.push([CG_richGuias_(R.grr), CG_richGuias_(R.grt), CG_rich_(F.idPdf ? '📄 PDF' : '', F.idPdf ? 'https://drive.google.com/file/d/' + F.idPdf + '/view' : '')]);
  });
  var n = vals.length;
  h.getRange(2, 1, n, nc).setValues(vals);
  h.getRange(2, 10, n, 1).setRichTextValues(rich.map(function (r) { return [r[0]]; }));
  h.getRange(2, 16, n, 1).setRichTextValues(rich.map(function (r) { return [r[1]]; }));
  h.getRange(2, 24, n, 1).setRichTextValues(rich.map(function (r) { return [r[2]]; }));
  h.getRange(2, 2, n, 1).setNumberFormat('dd/mm/yyyy'); h.getRange(2, 14, n, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(2, 5, n, 1).setNumberFormat('@'); h.getRange(2, 7, n, 1).setNumberFormat('#,##0.00;[Red]-#,##0.00');
  h.getRange(2, 20, n, 1).setNumberFormat('#,##0.##'); h.getRange(2, 22, n, 1).setNumberFormat('0%');
  h.getRange(2, 25, n, 1).insertCheckboxes();
  h.getRange(2, 1, n, nc).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  h.getRange(2, 1, n, 1).setFontWeight('bold');
  try { h.setRowHeightsForced(2, n, 21); } catch (x) {}
  h.getRange(2, 26, n, 1).setBackground('#FFFDE7');
  h.hideColumns(nc);
  h.setFrozenColumns(4);
  h.getRange(1, 1, n + 1, nc).createFilter();
  var col1 = h.getRange(2, 1, n, 1);
  h.setConditionalFormatRules(CG_ESTADOS_.map(function (x) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(x[0].split(' ')[0]).setBackground(x[1]).setRanges([col1]).build();
  }));
}

function CG_tablaGuias_(h, lista, color) {
  var nc = CG_COLS_G_.length, suyo = CG_suyo_(h, nc);
  h.clear(); h.clearConditionalFormatRules();
  if (h.getFilter()) h.getFilter().remove();
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations();
  CG_encabezado_(h, CG_COLS_G_.map(function (c) { return c[0]; }), CG_COLS_G_.map(function (c) { return c[1]; }), color);
  if (!lista.length) { h.getRange(2, 1).setValue('✅ Nada aquí.'); return; }
  lista.sort(function (a, b) { return String(a.g.fecha).localeCompare(String(b.g.fecha)); });
  var vals = lista.map(function (o) {
    var g = o.g, s = suyo[g.clave] || [false, ''];
    return [o.que, CG_fechaD_(g.fecha), '', g.tipo === '31' ? '🚛 Transportista' : '🚚 Remitente', (g.emisorNom || '') + (g.emisor ? ' (' + g.emisor + ')' : ''),
      (g.destNom || '') + (g.dest ? ' (' + g.dest + ')' : ''), g.motivoTxt || g.motivo || '', g.modal === '01' ? 'Público' : g.modal === '02' ? 'Privado' : '',
      g.transpNom || g.transp || '', (g.lineas || []).slice(0, 4).map(function (l) { return l.cant + ' ' + l.um + ' ' + l.desc; }).join(' | ') + ((g.lineas || []).length > 4 ? ' | …' : ''),
      g.estado || '', o.obs + (g.sinXml ? ' (sin XML: datos incompletos)' : ''), s[0], s[1], g.clave];
  });
  var n = vals.length;
  h.getRange(2, 1, n, nc).setValues(vals);
  h.getRange(2, 3, n, 1).setRichTextValues(lista.map(function (o) { return [CG_richGuias_([o.g])]; }));
  h.getRange(2, 2, n, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(2, 13, n, 1).insertCheckboxes();
  h.getRange(2, 1, n, nc).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  try { h.setRowHeightsForced(2, n, 21); } catch (x) {}
  h.getRange(2, 14, n, 1).setBackground('#FFFDE7');
  h.hideColumns(nc);
  h.getRange(1, 1, n + 1, nc).createFilter();
}

function CG_resumen_(h, e, anio, res, L) {
  h.clear();
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations();
  h.setColumnWidth(1, 230); for (var c = 2; c <= 14; c++) h.setColumnWidth(c, 74);
  h.getRange('A1').setValue('🔗 Cruce de facturas y guías de remisión · ' + (e.nombre || e.ruc) + ' · ' + anio).setFontSize(15).setFontWeight('bold').setFontColor(CG_.ACENTO);
  h.getRange('A2').setValue('RUC ' + e.ruc + ' · actualizado ' + CG_ahora_() + ' · fuentes: ' + [L.compra ? '📊 Compras' : '', L.venta ? '📊 Ventas' : '',
    L.guias.length ? '🚚 Guías (' + L.guias.map(function (x) { return x.anio; }).join(', ') + ')' : '⚠️ sin libro de guías'].filter(String).join(' · ')).setFontColor('#64748B');
  var est = CG_ESTADOS_.map(function (x) { return x[0]; }), fila = 4;
  if (res.mesesSinGuias && res.mesesSinGuias.length) {
    h.getRange('A3').setValue('⚠️ Meses sin ninguna guía descargada: ' + res.mesesSinGuias.join(', ') + ' → descárguelas en 🚚 Guías SUNAT y vuelva a cruzar (esas facturas salen «⏳ Sin guías del mes», no «Falta guía»).')
      .setFontColor('#B45309').setFontWeight('bold');
  }
  // 1) semáforo compras / ventas
  var tab = [['Estado', 'Compras', 'Ventas', 'Total']];
  est.forEach(function (s) {
    var k = s.split(' ')[0], a = res.filas.filter(function (R) { return R.F.lib === 'compra' && String(R.estado).indexOf(s) === 0; }).length;
    var b = res.filas.filter(function (R) { return R.F.lib === 'venta' && String(R.estado).indexOf(s) === 0; }).length;
    tab.push([s, a, b, a + b]);
  });
  tab.push(['🚚 Guías sin factura', res.huerfanas.filter(function (o) { return /proveedor|propia/.test(o.que); }).length,
    res.huerfanas.filter(function (o) { return /emitida/.test(o.que); }).length, res.huerfanas.length]);
  h.getRange(fila, 1, tab.length, 4).setValues(tab);
  h.getRange(fila, 1, 1, 4).setFontWeight('bold').setBackground(CG_.ACENTO).setFontColor('#FFFFFF');
  CG_ESTADOS_.forEach(function (x, i) { h.getRange(fila + 1 + i, 1).setBackground(x[1]); });
  fila += tab.length + 2;
  // 2) por mes
  var meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  h.getRange(fila, 1).setValue('Por mes (compras + ventas)').setFontWeight('bold').setFontColor(CG_.ACENTO);
  fila++;
  var pm = [['Estado'].concat(meses)];
  est.forEach(function (s) {
    pm.push([s].concat(meses.map(function (m, i) {
      var mm = anio + '-' + (i < 9 ? '0' : '') + (i + 1);
      return res.filas.filter(function (R) { return String(R.F.fecha).indexOf(mm) === 0 && String(R.estado).indexOf(s) === 0; }).length || '';
    })));
  });
  h.getRange(fila, 1, pm.length, 13).setValues(pm);
  h.getRange(fila, 1, 1, 13).setFontWeight('bold').setBackground('#E2E8F0');
  fila += pm.length + 2;
  // 3) lo más urgente: proveedores/clientes con más faltas
  var cuenta = {};
  res.filas.forEach(function (R) {
    if (!/^❌|^⚠️/.test(R.estado || '')) return;
    var k = (R.F.lib === 'venta' ? '💰 ' : '🛒 ') + (R.F.nombre || R.F.ruc);
    cuenta[k] = cuenta[k] || [0, 0, 0];
    if (/^❌/.test(R.estado)) cuenta[k][0]++; else cuenta[k][1]++;
    cuenta[k][2] += Math.abs(R.F.total || 0);
  });
  var top = Object.keys(cuenta).map(function (k) { return [k].concat(cuenta[k]); }).sort(function (a, b) { return b[1] - a[1] || b[2] - a[2] || b[3] - a[3]; }).slice(0, 15);
  h.getRange(fila, 1).setValue('Dónde empezar: proveedores y clientes con más pendientes').setFontWeight('bold').setFontColor(CG_.ACENTO);
  fila++;
  if (top.length) {
    h.getRange(fila, 1, top.length + 1, 4).setValues([['Proveedor / cliente', '❌', '⚠️', 'Monto S/']].concat(top));
    h.getRange(fila, 1, 1, 4).setFontWeight('bold').setBackground('#E2E8F0');
    h.getRange(fila + 1, 4, top.length, 1).setNumberFormat('#,##0.00');
    fila += top.length + 2;
  } else { h.getRange(fila, 1).setValue('✅ Sin pendientes.'); fila += 2; }
  // 4) tipos de observación más frecuentes
  var tipos = {};
  res.filas.forEach(function (R) { R.obs.forEach(function (o) { if (!/^(⚠️|❌)/.test(o)) return; var k = o.replace(/\d[\d.,]*/g, '#').replace(/«[^»]*»/g, '«…»').replace(/\(.*?\)/g, '').slice(0, 90); tipos[k] = (tipos[k] || 0) + 1; }); });
  var tt = Object.keys(tipos).map(function (k) { return [k, tipos[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12);
  if (tt.length) {
    h.getRange(fila, 1).setValue('Observaciones más frecuentes').setFontWeight('bold').setFontColor(CG_.ACENTO);
    h.getRange(fila + 1, 1, tt.length, 2).setValues(tt);
  }
  h.getRange(1, 1, h.getMaxRows(), 14).setFontFamily('Arial');
  h.setHiddenGridlines(true);
}

function CG_leyenda_(h) {
  h.clear();
  h.setColumnWidth(1, 200); h.setColumnWidth(2, 760);
  var f = [['Estado', 'Qué significa']].concat(CG_ESTADOS_.map(function (x) { return [x[0], x[2]]; })).concat([
    ['', ''], ['Cómo se unen', ''],
    ['🎯 Exacta', 'La factura trae en su XML el número de la guía, o la guía trae el número de la factura («Documento relacionado»). Es lo más seguro.'],
    ['🔎 Aproximada', 'Sin referencia: mismo proveedor/cliente, fecha cercana (⚙️ días) y productos parecidos. Cada guía se da a UNA sola factura (la más parecida).'],
    ['', ''], ['Clases', ''],
    ['📦 Bien', 'Venta o compra de bienes: debe tener guía de remisión remitente (y la del transportista si el transporte es público).'],
    ['🚛 Flete', 'Servicio de transporte: se busca la GRE Transportista del transportista y se revisa la detracción (más de S/ 400).'],
    ['🛠 Servicio · 💳 Anticipo · ⛽ Consumo · 🔻 Nota', 'No llevan guía propia (salvo una nota de crédito por DEVOLUCIÓN física: motivo 06).'],
    ['', ''], ['Columnas suyas', '«✔ Revisado» y «✍️ Nota» no se borran cuando el reporte se rehace.'],
    ['Enlaces', 'Las guías y la factura tienen enlace a su PDF (o XML) en Drive.'],
    ['Reglas', 'Si un proveedor siempre es servicio (o siempre debe traer guía), anótelo en 📌 Reglas de la hoja del cruce.']]);
  h.getRange(1, 1, f.length, 2).setValues(f).setWrap(true).setVerticalAlignment('top').setFontFamily('Arial');
  h.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground(CG_.ACENTO).setFontColor('#FFFFFF');
  CG_ESTADOS_.forEach(function (x, i) { h.getRange(i + 2, 1).setBackground(x[1]).setFontWeight('bold'); });
}
