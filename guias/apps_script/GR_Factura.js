/**
 * 🚚 Guías — datos de la factura desde ⚡ Kontaflux (la descarga nueva): cliente y productos con su cantidad.
 * Lee el libro «📊 Ventas AAAA · Empresa» de la carpeta ⚡ Kontaflux / «Empresa (RUC)» / AAAA (pestañas
 * 🧾 Comprobantes y 📦 Productos). Ya no usa nada de la descarga SIRE antigua (GitHub).
 *   - Con N° de factura: llena el destinatario y, si la guía es parcial, la descripción de cada producto
 *     (se reconoce por la cantidad).
 *   - Sin N° de factura (solo cotización): busca la factura cuyos productos tienen esas cantidades.
 */

var GR_KF_RAIZ_ = ['⚡ Kontaflux', '📒 Comprobantes SUNAT · Pro'];

/** (Se deja por compatibilidad con el menú antiguo: ya no hace falta token de GitHub.) */
function GR_menuToken() { GR_guardia_();
  SpreadsheetApp.getUi().alert('Ya no hace falta token: las facturas se leen de ⚡ Kontaflux en Drive.');
}

/** ID del libro de ventas de Kontaflux de una empresa y año (se recuerda), o '' si no hay. */
function GR_kfLibro_(ruc, anio) {
  var p = PropertiesService.getScriptProperties(), k = 'GR_KF_' + ruc + '_' + anio, id = p.getProperty(k);
  if (id) { try { if (!DriveApp.getFileById(id).isTrashed()) return id; } catch (e) {} }
  var raiz = null;
  for (var i = 0; i < GR_KF_RAIZ_.length && !raiz; i++) { var it = DriveApp.getFoldersByName(GR_KF_RAIZ_[i]); if (it.hasNext()) raiz = it.next(); }
  if (!raiz) throw new Error('no encuentro la carpeta ⚡ Kontaflux en Drive');
  var ie = raiz.getFolders(), emp = null;
  while (ie.hasNext()) { var fe = ie.next(); if (fe.getName().indexOf('(' + ruc + ')') >= 0) { emp = fe; break; } }
  if (!emp) return '';
  var ia = emp.getFoldersByName(String(anio));
  if (!ia.hasNext()) return '';
  var fa = ia.next(), pref = '📊 Ventas ' + anio, busca = function (c) {
    var it = c.getFiles();
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf(pref) === 0 && f.getMimeType() === MimeType.GOOGLE_SHEETS) return f.getId(); }
    return '';
  };
  var sub = fa.getFoldersByName('Ventas');
  id = (sub.hasNext() && busca(sub.next())) || busca(fa);
  if (id) p.setProperty(k, id);
  return id;
}

/** Facturas de ventas de una empresa en un periodo: [{serie, numero, fecha, ruc, cliente, items:[{desc, cant}]}]. */
var GR_VENTAS_CACHE_ = {};
function GR_ventas_(ruc, periodo) {
  var k = ruc + '|' + periodo;
  if (GR_VENTAS_CACHE_[k]) return GR_VENTAS_CACHE_[k];
  var out = [], id = GR_kfLibro_(ruc, String(periodo).slice(0, 4)), per = String(periodo).slice(0, 4) + '-' + String(periodo).slice(4);
  if (id) {
    var ss = SpreadsheetApp.openById(id);
    var tabla = function (nombre) {
      var h = ss.getSheetByName(nombre);
      if (!h || h.getLastRow() < 2) return { v: [], c: function () { return -1; } };
      var v = h.getRange(1, 1, h.getLastRow(), h.getLastColumn()).getValues(), cab = v[0].map(function (x) { return GR_norm_(x); });
      return { v: v.slice(1), c: function () { for (var i = 0; i < arguments.length; i++) { var j = cab.indexOf(GR_norm_(arguments[i])); if (j >= 0) return j; } return -1; } };
    };
    var C = tabla('🧾 Comprobantes'), P = tabla('📦 Productos');
    var cP = P.c('Período'), cK = P.c('Clave'), cD = P.c('Descripción'), cQ = P.c('Cantidad'), items = {};
    P.v.forEach(function (f) {
      if (cP >= 0 && String(f[cP]) !== per) return;
      var kk = String(f[cK]); (items[kk] = items[kk] || []).push({ desc: String(f[cD] || '').trim(), cant: Number(f[cQ]) || 0 });
    });
    var iF = C.c('Fecha'), iT = C.c('Tipo'), iSN = C.c('Serie-N°'), iR = C.c('RUC'), iC = C.c('Cliente', 'Proveedor'), iTot = C.c('Total'),
      iMon = C.c('Mon.'), iBI = C.c('Base imponible'), iIGV = C.c('IGV'), iP = C.c('Período'), iK = C.c('Clave');
    C.v.forEach(function (f) {
      if (iP >= 0 && String(f[iP]) !== per) return;
      var tipo = String(f[iT] || '').match(/^\s*(\d{1,2})/);
      if (!tipo || ['01', '03', '1', '3'].indexOf(tipo[1]) < 0) return;
      var sn = String(f[iSN] || '').trim(), j = sn.lastIndexOf('-');
      if (j <= 0) return;
      out.push({ serie: sn.slice(0, j), numero: Number(sn.slice(j + 1)), fecha: f[iF], ruc: String(f[iR]).trim(), cliente: String(f[iC] || '').trim(),
        total: iTot >= 0 ? f[iTot] : '', moneda: iMon >= 0 ? f[iMon] : '', bi: iBI >= 0 ? f[iBI] : '', igv: iIGV >= 0 ? f[iIGV] : '',
        items: (items[String(f[iK])] || []).filter(function (x) { return x.cant > 0 || x.desc; }) });
    });
  }
  GR_VENTAS_CACHE_[k] = out;
  return out;
}

/** Periodos AAAAMM a revisar: el de la fecha de traslado, el anterior y el actual. */
function GR_periodos_(fecha) {
  var d = fecha instanceof Date ? fecha : new Date(), out = [];
  [0, -1].forEach(function (m) { var x = new Date(d.getFullYear(), d.getMonth() + m, 1); out.push(Utilities.formatDate(x, 'America/Lima', 'yyyyMM')); });
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMM');
  if (out.indexOf(hoy) < 0) out.unshift(hoy);
  return out;
}

/**
 * Empareja las líneas de la guía con los productos de la factura por cantidad:
 * igual → esa línea (completa); menor → la línea de la factura que queda sin usar con cantidad mayor (parcial).
 * Devuelve [{i (línea de la factura), completa}] o null si alguna no se puede reconocer sin dudas.
 */
function GR_emparejar_(items, cantidades) {
  var usados = {}, out = [];
  for (var j = 0; j < cantidades.length; j++) {
    var q = cantidades[j], i = -1;
    for (var a = 0; a < items.length; a++) if (!usados[a] && Math.abs(items[a].cant - q) < 0.001) { i = a; break; }
    if (i >= 0) { usados[i] = true; out.push({ i: i, completa: true }); continue; }
    var mayores = items.map(function (x, a) { return a; }).filter(function (a) { return !usados[a] && items[a].cant > q; });
    if (mayores.length !== 1) return null;
    usados[mayores[0]] = true; out.push({ i: mayores[0], completa: false });
  }
  return out;
}

/** Busca la factura: por serie-número, o (sin número) por las cantidades de sus productos. → {f, emp} o {error}. */
function GR_buscarFactura_(empresaRuc, serie, numero, fecha, cantidades) {
  var pers = GR_periodos_(fecha);
  for (var k = 0; k < pers.length; k++) {
    var fs = GR_ventas_(empresaRuc, pers[k]);
    if (numero) {
      var f = fs.filter(function (x) { return x.numero === Number(numero) && (!serie || x.serie === serie); })[0];
      if (f) return { f: f };
    }
  }
  if (numero) return { error: 'la factura ' + (serie || '') + '-' + numero + ' no está en las ventas de ⚡ Kontaflux de ' + pers.join(', ') + ' (¿ya se descargó?)' };
  if (!cantidades || !cantidades.length) return { error: 'sin N° de factura ni productos con cantidad para buscarla' };
  var hits = [];
  pers.forEach(function (p) {
    GR_ventas_(empresaRuc, p).forEach(function (x) {
      if (cantidades.every(function (q) { return x.items.some(function (it) { return Math.abs(it.cant - q) < 0.001; }); })) hits.push(x);
    });
  });
  if (hits.length === 1) return { f: hits[0], porCantidad: true };
  return { error: hits.length ? hits.length + ' facturas tienen esas cantidades: ponga el N°' : 'ninguna factura de ⚡ Kontaflux tiene esas cantidades (puede que aún no se emita o no se descargue)' };
}

/** Menú 🔎: para las filas seleccionadas de 🚚 Guías. */
function GR_menuTraerFactura() { GR_guardia_();
  var ss = SpreadsheetApp.getActive(), sh = ss.getActiveSheet();
  if (sh.getName() !== GR_HOJA_) return SpreadsheetApp.getUi().alert('Seleccione una o varias filas de 🚚 Guías.');
  var rg = sh.getActiveRange(), f0 = Math.max(rg.getRow(), GR_FILA1_), f1 = rg.getLastRow(), msgs = [];
  for (var f = f0; f <= f1; f++) {
    try { var m = GR_traerFactura_(ss, f); if (m) msgs.push(m); } catch (e) { msgs.push('Fila ' + f + ': ⚠️ ' + e.message); }
  }
  SpreadsheetApp.getUi().alert('🔎 Datos de la factura', msgs.join('\n') || 'No había guías en esas filas.', SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Completa una guía con su factura del SIRE. Devuelve un texto con lo que hizo. */
function GR_traerFactura_(ss, fila) {
  var sh = ss.getSheetByName(GR_HOJA_), x = GR_leerGuias_(sh, fila, fila)[0].r, ctx = GR_contexto_(ss);
  if (!x.id) return '';
  var emp = ctx.emp[String(x.empresa).trim()];
  if (!emp) return x.id + ': falta la empresa';
  if (String(x.docrel) === 'Ninguno') return x.id + ': guía sin comprobante, no hay factura que leer';
  var lineas = ctx.prod[x.id] || [];
  var r = GR_buscarFactura_(emp.ruc, String(x.serie || emp.serieFact || '').toUpperCase(), String(x.numero || '').replace(/\D/g, ''), x.fecha,
    lineas.map(function (p) { return p.cant; }).filter(function (q) { return q > 0; }));
  if (r.error) return x.id + ': ' + r.error;
  var fac = r.f, hecho = [];
  var poner = function (k, v) { if (v !== '' && v != null && String(x[k]) !== String(v)) { sh.getRange(fila, GR_col_(k)).setValue(v); hecho.push(k); } };
  if (!x.serie) poner('serie', fac.serie);
  if (!x.numero) poner('numero', fac.numero);
  if (!x.ndest) { poner('tdest', fac.ruc.length === 11 ? GR_TIPODOC_[0] : GR_TIPODOC_[1]); poner('ndest', fac.ruc); poner('dest', fac.cliente); }
  // Productos: descripción por cantidad; y si la guía lleva todo lo de la factura.
  if (lineas.length) {
    var par = GR_emparejar_(fac.items, lineas.map(function (p) { return p.cant; }));
    if (!par) hecho.push('⚠️ no pude reconocer qué producto es cada línea por la cantidad: revíselas');
    else {
      GR_ponerDescripciones_(ss, x.id, par.map(function (pp) { return { desc: fac.items[pp.i].desc, completa: pp.completa ? 'SI' : 'NO' }; }));
      var todo = par.length === fac.items.length && par.every(function (pp) { return pp.completa; });
      poner('total', todo ? 'SI' : 'NO');
      hecho.push('productos');
    }
  }
  GR_procesarFilas_(ss, fila, fila, ['ndest', 'productos', 'serie', 'numero']);
  GR_registrar_(x.id, '🔎 Factura del SIRE', fac.serie + '-' + fac.numero + ' · ' + fac.cliente + (r.porCantidad ? ' (encontrada por cantidades)' : ''));
  return x.id + ': ' + fac.serie + '-' + fac.numero + ' de ' + fac.cliente + (r.porCantidad ? ' (encontrada por las cantidades)' : '') + (hecho.length ? ' → ' + hecho.join(', ') : ' (ya estaba completa)');
}

/** Escribe descripción y ¿Completa? en las líneas de 📦 Productos de esa guía (en su orden). */
function GR_ponerDescripciones_(ss, id, datos) {
  var p = ss.getSheetByName(GR_PROD_);
  if (p.getLastRow() < 2) return;
  var v = p.getRange(2, 1, p.getLastRow() - 1, 1).getValues(), k = 0;
  for (var i = 0; i < v.length && k < datos.length; i++) {
    if (String(v[i][0]) !== id) continue;
    var d = p.getRange(i + 2, 4);
    if (!String(d.getValue()).trim()) d.setValue(datos[k].desc);
    p.getRange(i + 2, 10).setValue(datos[k].completa);
    k++;
  }
}
