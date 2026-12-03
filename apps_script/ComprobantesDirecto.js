/**
 * 🧾 ComprobantesDirecto.js — 🧪 PRUEBA (03/12/2026): «Comprobantes rápido» hecho SOLO en Apps Script (sin GitHub).
 *
 * Para una empresa y un mes, todo desde la hoja «Descarga Sire completa»:
 *  1. Lista de compras del SIRE (SireDirecto.js, modo 'lista': no toca la hoja).
 *  2. Facturas y notas: XML (controlcpe/consultaxml, ZIP) + datos JSON (controlcpe/comprobantes/{palabra}) con el permiso de
 *     API de la empresa (client_id/secret + usuario SOL: las credenciales del SIRE directo), varios a la vez (fetchAll).
 *  3. PDF armado con los datos del JSON (HTML → PDF de Google), con el QR de SUNAT (biblioteca QR_qrcode.js).
 *  4. Guías de remisión RECIBIDAS (remitente 09 y transportista 31): ingreso a SOL por formulario (sin navegador), permiso de
 *     «Consulta de GRE» (menú 62.1.5.1.1), lista por fechas y XML de cada guía (descubierto el 03/12/2026).
 * Guarda en «🧾 Comprobantes SUNAT · prueba Apps Script» / empresa / AAAAMM (y «Guías»). Lo que ya está no se vuelve a bajar.
 * Apps Script corta a los 6 min: cada llamada trabaja ~4.5 min y, si falta, responde «pendiente» y la siguiente sigue.
 * Opcional y aparte: no toca la descarga diaria ni las hojas. Deshacer: borrar la carpeta (papelera 30 días). Funciones CPRD_.
 */

var CPRD_RAIZ_ = '🧾 Comprobantes SUNAT · prueba Apps Script';
var CPRD_CPE_ = 'https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe';
var CPRD_GRE_ = 'https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes';
var CPRD_PALABRA_ = { '01': 'factura', '07': 'facturanotacredito', '08': 'facturanotadebito' };
var CPRD_NOMBRE_ = { '01': 'FACTURA ELECTRÓNICA', '03': 'BOLETA DE VENTA ELECTRÓNICA', '07': 'NOTA DE CRÉDITO ELECTRÓNICA', '08': 'NOTA DE DÉBITO ELECTRÓNICA' };
var CPRD_MOTIVO_NC_ = { '01': 'Anulación de la operación', '02': 'Anulación por error en el RUC', '03': 'Corrección por error en la descripción',
  '04': 'Descuento global', '05': 'Descuento por ítem', '06': 'Devolución total', '07': 'Devolución por ítem', '08': 'Bonificación',
  '09': 'Disminución en el valor', '10': 'Otros conceptos', '11': 'Ajustes de operaciones de exportación', '12': 'Ajustes afectos al IVAP',
  '13': 'Corrección del monto pendiente de pago o de las fechas de pago' };   // catálogo 09
var CPRD_SOL_ = {
  sec: 'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc857746a/oauth2',
  orig: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/AutenticaMenuInternet.htm',
  menu: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
  state: 'rO0ABXNyABFqYXZhLnV0aWwuSGFzaE1hcAUH2sHDFmDRAwACRgAKbG9hZEZhY3RvckkACXRocmVzaG9sZHhwP0AAAAAAAAx3CAAAABAAAAADdAADZXhlcHQABnBhcmFtc3QASyomKiYvY2wtdGktaXRtZW51L01lbnVJbnRlcm5ldC5odG0mYjY0ZDI2YThiNWFmMDkxOTIzYjIzYjY0MDdhMWMxZGI0MWU3MzNhNnQABGV4ZWNweA==',
  gre: '62.1.5.1.1'
};
// sin estos encabezados (los que manda un navegador) SUNAT corta la conexión al bajar el XML de una guía
var CPRD_NAVEGADOR_ = { Accept: 'application/json, text/plain, */*', 'Accept-Language': 'es-PE,es;q=0.9',
  Origin: 'https://e-factura.sunat.gob.pe', Referer: 'https://e-factura.sunat.gob.pe/', 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'cors',
  'sec-fetch-dest': 'empty', 'sec-ch-ua': '"Chromium";v="129", "Not=A?Brand";v="8"', 'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Windows"' };

/* ------------------------------------------------ entrada */

/** doPost accion 'cprd' (GitHub con el secreto del webhook, o el menú). → solo cantidades y tiempos (nada de datos). */
function CPRD_puente_(b) {
  var sec = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
  if (!sec || String(b.secreto || '') !== sec) return { ok: false, error: 'secreto incorrecto' };
  return CPRD_correr(String(b.ruc || ''), String(b.periodo || ''), { guias: b.guias !== false, facturas: b.facturas !== false,
    tope: Number(b.tope) || 270, paralelo: Number(b.paralelo) || 8, rehacer: !!b.rehacer });
}

/** Una empresa y un mes. o: {facturas, guias, tope (s), paralelo, rehacer}. */
function CPRD_correr(ruc, periodo, o) {
  o = o || {};
  var t0 = Date.now(), tope = Math.min(Math.max(o.tope || 270, 30), 320) * 1000, res = { ok: true, pasos: [] };
  var paso = function (t) { res.pasos.push(t + ' · ' + Math.round((Date.now() - t0) / 100) / 10 + ' s'); };
  try {
    ruc = ruc.replace(/\D/g, ''); periodo = periodo.replace(/\D/g, '');
    if (ruc.length !== 11 || !/^\d{6}$/.test(periodo)) throw new Error('falta RUC o periodo');
    var raw = PropertiesService.getUserProperties().getProperty('SDIR_' + ruc);
    if (!raw) throw new Error('esta empresa no tiene guardadas las credenciales del SIRE directo');
    var c = JSON.parse(raw);
    var dir = CPRD_carpetas_(ruc, periodo);
    paso('📁 carpeta lista');
    if (o.facturas !== false) {
      res.facturas = CPRD_facturas_(ruc, periodo, c, dir, o, t0, tope, paso);
      if (res.facturas.pendiente) res.pendiente = true;
    }
    if (o.guias !== false && Date.now() - t0 < tope - 30000) {
      res.guias = CPRD_guias_(ruc, periodo, c, dir, o, t0, tope, paso);
      if (res.guias.pendiente) res.pendiente = true;
    } else if (o.guias !== false) res.pendiente = true;
  } catch (e) {
    res.ok = false; res.error = String(e && e.message || e).replace(/\b\d{8,}\b/g, '#####').slice(0, 400);
  }
  res.segundos = Math.round((Date.now() - t0) / 1000);
  try { REG_anotar_('Comprobantes', 'comprobantes directo (Apps Script) · ' + periodo, String(res.segundos), JSON.stringify({ f: res.facturas, g: res.guias, e: res.error }).slice(0, 400)); } catch (e2) {}
  return res;
}

/* ------------------------------------------------ Drive */

function CPRD_carpetas_(ruc, periodo) {
  var sub = function (padre, nombre) { var it = padre.getFoldersByName(nombre); return it.hasNext() ? it.next() : padre.createFolder(nombre); };
  var it = DriveApp.getFoldersByName(CPRD_RAIZ_), raiz = it.hasNext() ? it.next() : DriveApp.createFolder(CPRD_RAIZ_);
  var nom = ruc;
  try { var n = obtenerNombreEmpresaPorRuc_(ruc); if (n) nom = ruc + ' · ' + n; } catch (e) {}
  var emp = sub(raiz, nom), mes = sub(emp, periodo);
  return { mes: mes, guias: sub(mes, 'Guías de remisión') };
}

function CPRD_nombres_(carpeta) {
  var out = {}, it = carpeta.getFiles();
  while (it.hasNext()) out[it.next().getName()] = 1;
  return out;
}

/* ------------------------------------------------ facturas y notas (vía controlcpe) */

function CPRD_lista_(ruc, periodo, c) {
  var cache = CacheService.getScriptCache(), k = 'CPRD_L|' + ruc + '|' + periodo, ya = cache.get(k);
  if (ya) return JSON.parse(ya);
  var r = SDIR_probar(ruc, periodo, 'compra', '', null, 'lista');
  if (!r.ok) throw new Error('lista del SIRE: ' + (r.error || r.aviso || 'sin respuesta'));
  var lista = [];
  (r.txts || []).forEach(function (txt) {
    var lin = String(txt).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lin.length) return;
    var cab = lin[0].split('|').map(function (h) { return h.replace(/^\uFEFF/, '').trim(); });
    var col = function (re) { for (var i = 0; i < cab.length; i++) if (re.test(cab[i])) return i; return -1; };
    var iT = col(/^tipo cp/i), iS = col(/^serie/i), iN = col(/^nro cp o doc|^nro cp|^n.mero/i), iR = col(/^nro doc identidad/i);
    if (iT < 0 || iS < 0 || iN < 0 || iR < 0) throw new Error('el reporte del SIRE no trae las columnas esperadas');
    for (var j = 1; j < lin.length; j++) {
      var f = lin[j].split('|'), t = ('0' + String(f[iT] || '').trim().replace(/^0+/, '')).slice(-2);
      if (!CPRD_PALABRA_[t]) continue;
      var se = String(f[iS] || '').trim(), nu = String(f[iN] || '').trim(), re = String(f[iR] || '').trim();
      if (se && nu && re) lista.push([re, t, se, String(parseInt(nu, 10) || nu)]);
    }
  });
  try { cache.put(k, JSON.stringify(lista), 21600); } catch (e) {}
  return lista;
}

function CPRD_token_(ruc, c) {
  var url = SDIR_TOKEN_URL_.replace('CLIENT_ID', encodeURIComponent(c.id));
  for (var i = 1; i <= 3; i++) {
    var r = UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true, payload: { grant_type: 'password',
      scope: CPRD_CPE_ + '/consultaxml', client_id: c.id, client_secret: c.s, username: ruc + SDIR_usuario_(ruc, c.u), password: c.c } });
    if (r.getResponseCode() === 200) { try { return JSON.parse(r.getContentText()).access_token; } catch (e) {} }
    Utilities.sleep(i * 2000);
  }
  throw new Error('SUNAT no dio el permiso de API (controlcpe)');
}

function CPRD_facturas_(ruc, periodo, c, dir, o, t0, tope, paso) {
  var lista = CPRD_lista_(ruc, periodo, c);
  paso('📋 lista del SIRE: ' + lista.length);
  var hay = CPRD_nombres_(dir.mes), faltan = lista.filter(function (x) {
    var b = x[0] + '-' + x[1] + '-' + x[2] + '-' + x[3];
    return o.rehacer || !hay[b + '.pdf'] || !hay[b + '.json'];
  });
  var st = { total: lista.length, ya_estaban: lista.length - faltan.length, xml: 0, json: 0, pdf: 0, sin_xml: 0, sin_json: 0, errores: 0 };
  if (!faltan.length) return st;
  var tk = CPRD_token_(ruc, c), lote = Math.max(1, Math.min(o.paralelo || 8, 15)), tPdf = 0;
  paso('🔑 permiso de API');
  for (var i = 0; i < faltan.length; i += lote) {
    if (Date.now() - t0 > tope - 25000) { st.pendiente = faltan.length - i; break; }
    var grupo = faltan.slice(i, i + lote), pedidos = [];
    grupo.forEach(function (x) {
      var h = { Authorization: 'Bearer ' + tk };
      pedidos.push({ url: CPRD_CPE_ + '/consultaxml/' + x[0] + '-' + x[1] + '-' + x[2] + '-' + x[3], headers: h, muteHttpExceptions: true });
      pedidos.push({ url: CPRD_CPE_ + '/comprobantes/' + CPRD_PALABRA_[x[1]] + '/' + x[0] + '-' + x[2] + '-' + x[3], headers: h, muteHttpExceptions: true });
    });
    var resp;
    try { resp = UrlFetchApp.fetchAll(pedidos); } catch (e) { st.errores += grupo.length; continue; }
    grupo.forEach(function (x, k) {
      var base = x[0] + '-' + x[1] + '-' + x[2] + '-' + x[3], rx = resp[2 * k], rj = resp[2 * k + 1];
      try {
        if (rx.getResponseCode() === 200 && !hay[base + '.xml']) {
          var partes = [];
          try { partes = SDIR_unzip_(rx.getBlob()); } catch (e1) { partes = Utilities.unzip(rx.getBlob().setContentType('application/zip')); }
          var propio = partes.filter(function (p) { return /\.xml$/i.test(p.getName()) && !/^R-/i.test(p.getName().split('/').pop()); })[0];
          if (propio) { dir.mes.createFile(Utilities.newBlob(propio.getBytes(), 'application/xml', base + '.xml')); st.xml++; }
        } else if (rx.getResponseCode() !== 200) st.sin_xml++;
        if (rj.getResponseCode() === 200) {
          var txt = rj.getContentText('UTF-8'), d = JSON.parse(txt);
          if (!hay[base + '.json']) { dir.mes.createFile(Utilities.newBlob(txt, 'application/json', base + '.json')); st.json++; }
          var t1 = Date.now();
          var pdf = Utilities.newBlob(CPRD_html_(CPRD_datos_(d)), 'text/html', base + '.html').getAs('application/pdf').setName(base + '.pdf');
          if (o.rehacer && hay[base + '.pdf']) { var v = dir.mes.getFilesByName(base + '.pdf'); while (v.hasNext()) v.next().setTrashed(true); }
          dir.mes.createFile(pdf); st.pdf++; tPdf += Date.now() - t1;
        } else st.sin_json++;
      } catch (e) { st.errores++; }
    });
  }
  if (st.pdf) st.seg_por_pdf = Math.round(tPdf / st.pdf / 100) / 10;
  paso('🧾 facturas: ' + st.json + ' JSON · ' + st.xml + ' XML · ' + st.pdf + ' PDF');
  return st;
}

/* ------------------------------------------------ PDF desde el JSON (igual que scripts/comprobantes_rapido.py) */

function CPRD_num_(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isNaN(n) ? null : n; }

function CPRD_limpiarDesc_(t) {
  t = String(t || '').trim();
  if (t.indexOf('@@') < 0) return t;
  var b = t.split('@@').map(function (x) { return x.trim(); }).filter(function (x) { return x && /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(x) && !/^[\d.,]+\s*[xX]\s*[\d.,]+$/.test(x); });
  return b.join(' ') || t.replace(/@@/g, ' ').trim();
}

function CPRD_datos_(d) {
  var g = function (k) { var v = d[k]; return (v === '-' || v === '' || v == null) ? null : v; };
  var items = (g('detalleComprobanteBean') || []).map(function (i) {
    return { cant: CPRD_num_(i.cantidad), um: i.unidadMedidaDesc || i.codigoUnidadMedida || '', cod: (i.codigoItem == null || i.codigoItem === '-') ? '' : i.codigoItem,
      desc: CPRD_limpiarDesc_(i.descripcion), vunit: CPRD_num_(i.valorVtaUnitario), punit: CPRD_num_(i.precioUnitario),
      valor: i.valorVtaUnitario != null ? (CPRD_num_(i.cantidad) || 0) * (CPRD_num_(i.valorVtaUnitario) || 0) : null };
  });
  var grav = CPRD_num_(g('totalGravOner')), inaf = CPRD_num_(g('totalInafOner')), exon = CPRD_num_(g('totalValorVentaExonerado')), vv = CPRD_num_(g('totalValorVenta'));
  if (!grav && !inaf && !exon) grav = vv;
  var total = CPRD_num_(g('montoTotalGeneral'));
  var otros = ['totalISC', 'totalOtrosCargos', 'totalOtrosTributos'].reduce(function (s, k) { return s + (CPRD_num_(g(k)) || 0); }, 0) - (CPRD_num_(g('totalDescuentos')) || 0);
  var igv = CPRD_num_(g('totalIGV')) || 0;
  if (!igv && total) { var dif = Math.round((total - (grav || 0) - (inaf || 0) - (exon || 0) - otros) * 100) / 100; if (dif > 0.005) igv = dif; }
  var rel = (g('documentoRelacionadoBean') || []).filter(function (x) { return x && x.numeroDocumentoRelacionadoInicial; })
    .map(function (x) { return (x.desTipoDocuRela || 'Doc. ' + (x.tipoDocumentoRelacionado || '')) + ': ' + x.numeroDocumentoRelacionadoInicial; });
  var tipo = String(g('tipoComprobante') || '01'), sub = String(g('subTipoComprobante') || '');
  var r = { tipo: tipo, serie: String(g('serieComprobante') || ''), numero: String(g('numeroComprobante') || ''), emisorRuc: String(g('numeroRuc') || ''),
    emisor: g('razonSocial') || '', emisorDir: [g('nombreCalle'), g('nombreDistrito'), g('nombreProvincia'), g('nombreDepartamento')].filter(Boolean).join(' - '),
    fecha: g('fechaEmision') || '', vence: g('fechaVencimiento') || '', moneda: g('codigoMoneda') || '',
    cliTipo: String(g('tipoDocumentoCliente') || '').replace(/^0+/, '') || '0', cliDoc: String(g('numeroDocumentoCliente') || ''), cliente: g('nombreCliente') || '',
    items: items, total: total, igv: igv, referencia: rel.join('; '),
    motivo: tipo === '07' && sub ? (sub + ' · ' + (CPRD_MOTIVO_NC_[sub] || '')).replace(/ · $/, '') : '',
    nota: [g('observacion'), g('glosa'), g('montoTotalTexto')].filter(Boolean).join(' ').slice(0, 300),
    totales: [['Op. gravadas', grav], ['Op. inafectas', inaf], ['Op. exoneradas', exon], ['Op. gratuitas', CPRD_num_(g('totalValorVentaOperaGratuitas'))],
      ['Descuentos', CPRD_num_(g('totalDescuentos'))], ['Anticipos', CPRD_num_(g('totalAnticipos'))], ['ISC', CPRD_num_(g('totalISC'))], ['IGV', igv],
      ['Otros cargos', CPRD_num_(g('totalOtrosCargos'))], ['Otros tributos', CPRD_num_(g('totalOtrosTributos'))]] };
  // valor de cada línea: cantidad × precio ÷ (1 + tasa) (el valor unitario del JSON viene redondeado); centavos en la línea mayor
  var tasa = igv && grav ? igv / grav : 0;
  tasa = Math.abs(tasa - 0.18) < 0.005 ? 0.18 : Math.abs(tasa - 0.10) < 0.005 ? 0.10 : tasa;
  items.forEach(function (it) {
    if (it.cant == null) return;
    if (it.punit && tasa && (it.vunit == null || Math.abs(it.punit - it.vunit) > 0.005)) it.valor = it.cant * it.punit / (1 + tasa);
    else if (it.punit && it.vunit != null && Math.abs(it.punit - it.vunit) <= 0.005) it.valor = it.cant * it.punit;
    if (it.valor != null) it.valor = Math.round(it.valor * 100) / 100;
  });
  var conV = items.filter(function (it) { return it.valor != null; }), base = (grav || 0) + (inaf || 0) + (exon || 0);
  if (conV.length && base) {
    var d2 = Math.round((base - conV.reduce(function (s, it) { return s + it.valor; }, 0)) * 100) / 100;
    if (d2 && Math.abs(d2) <= Math.max(1, 0.002 * base)) { var m = conV.reduce(function (a, b) { return b.valor > a.valor ? b : a; }); m.valor = Math.round((m.valor + d2) * 100) / 100; }
  }
  var f = String(r.fecha).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  r.qr = r.emisorRuc && r.serie && r.numero ? [r.emisorRuc, r.tipo, r.serie, r.numero, igv.toFixed(2), (total || 0).toFixed(2),
    f ? f[3] + '-' + f[2] + '-' + f[1] : r.fecha, r.cliTipo, r.cliDoc].join('|') + '|' : '';
  return r;
}

function CPRD_html_(d) {
  var e = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var m = function (v) { return v == null ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var tdoc = { '6': 'RUC', '1': 'DNI', '4': 'C.E.', '7': 'Pasaporte' }[d.cliTipo] || 'Doc.';
  var qr = '';
  if (d.qr) { try { var q = qrcode(0, 'M'); q.addData(d.qr); q.make(); qr = q.createImgTag(3, 0); } catch (eq) {} }
  var filas = d.items.map(function (it) {
    return '<tr><td>' + (it.cant == null ? '' : String(Math.round(it.cant * 1000) / 1000)) + '</td><td>' + e(it.um) + '</td><td>' + e(it.cod) + '</td><td>' + e(it.desc) +
      '</td><td class=n>' + m(it.vunit) + '</td><td class=n>' + m(it.punit) + '</td><td class=n>' + m(it.valor) + '</td></tr>';
  }).join('');
  var tot = d.totales.map(function (t) { return '<tr><td>' + t[0] + '</td><td class=n>' + m(t[1] || 0) + '</td></tr>'; }).join('') +
    '<tr class=tt><td>IMPORTE TOTAL ' + e(d.moneda) + '</td><td class=n>' + m(d.total) + '</td></tr>';
  return '<html><head><meta charset="utf-8"><style>' +
    '@page{size:A4;margin:12mm 14mm}body{font-family:Arial,Helvetica,sans-serif;font-size:8pt;color:#000}' +
    'table{border-collapse:collapse;width:100%}td,th{vertical-align:top}.caja{border:1px solid #000;text-align:center;font-weight:bold;padding:4px}' +
    '.cli td{padding:3px 5px}.cli{border:0.5px solid #888}.det th{background:#E8EAF6;font-size:7.5pt;text-align:left;border:0.3px solid #888;padding:2px}' +
    '.det td{font-size:7.5pt;border:0.3px solid #888;padding:2px}.n{text-align:right}.tot td{padding:0.5px 2px}.tt td{font-weight:bold;font-size:9pt;border-top:0.8px solid #000}' +
    '</style></head><body>' +
    '<table><tr><td style="width:65%"><b style="font-size:10pt">' + e(d.emisor) + '</b><br>' + e(d.emisorDir) + '</td>' +
    '<td><div class=caja>R.U.C. ' + e(d.emisorRuc) + '<br><br>' + e(CPRD_NOMBRE_[d.tipo] || 'COMPROBANTE ' + d.tipo) + '<br><br>' + e(d.serie) + ' - ' + e(d.numero) + '</div></td></tr></table><br>' +
    '<table class=cli><tr><td style="width:65%"><b>Cliente:</b> ' + e(d.cliente) + '</td><td><b>Fecha de emisión:</b> ' + e(d.fecha) + '</td></tr>' +
    '<tr><td><b>' + tdoc + ':</b> ' + e(d.cliDoc) + '</td><td><b>Moneda:</b> ' + e(d.moneda) + (d.vence ? ' · <b>Vence:</b> ' + e(d.vence) : '') + '</td></tr>' +
    (d.motivo ? '<tr><td colspan=2><b>Motivo de la nota:</b> ' + e(d.motivo) + '</td></tr>' : '') +
    (d.referencia ? '<tr><td colspan=2><b>Documentos relacionados:</b> ' + e(d.referencia) + '</td></tr>' : '') + '</table><br>' +
    '<table class=det><tr><th style="width:7%">Cant.</th><th style="width:10%">U.M.</th><th style="width:10%">Código</th><th>Descripción</th>' +
    '<th style="width:11%">V. unit.</th><th style="width:11%">P. unit.</th><th style="width:11%">Valor venta</th></tr>' + filas + '</table><br>' +
    '<table><tr><td style="width:60%">' + qr + '<br>' + e(d.nota) + '</td><td><table class=tot>' + tot + '</table></td></tr></table>' +
    '</body></html>';
}

/* ------------------------------------------------ guías de remisión recibidas (SOL sin navegador) */

/** Cookies a mano (UrlFetchApp no las guarda): por dominio. */
function CPRD_sol_() {
  var jar = {};
  var host = function (u) { return String(u).replace(/^https?:\/\//, '').split('/')[0]; };
  var guardar = function (u, r) {
    var h = r.getAllHeaders()['Set-Cookie'] || r.getAllHeaders()['set-cookie'];
    if (!h) return;
    (Array.isArray(h) ? h : [h]).forEach(function (c) {
      var kv = String(c).split(';')[0], i = kv.indexOf('='), dom = (String(c).match(/domain=\.?([^;]+)/i) || [])[1] || host(u);
      if (i > 0) { jar[dom] = jar[dom] || {}; jar[dom][kv.slice(0, i).trim()] = kv.slice(i + 1); }
    });
  };
  var cookies = function (u) {
    var h = host(u), out = [];
    Object.keys(jar).forEach(function (d) { if (h === d || h.slice(-(d.length + 1)) === '.' + d) Object.keys(jar[d]).forEach(function (k) { out.push(k + '=' + jar[d][k]); }); });
    return out.join('; ');
  };
  var pedir = function (u, payload, seguir) {   // → respuesta final (sigue redirecciones a mano, guardando cookies)
    for (var i = 0; i < 8; i++) {
      var op = { method: payload ? 'post' : 'get', followRedirects: false, muteHttpExceptions: true, headers: { Cookie: cookies(u), 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36' } };
      if (payload) op.payload = payload;
      var r = UrlFetchApp.fetch(u, op);
      guardar(u, r);
      var loc = r.getAllHeaders()['Location'] || r.getAllHeaders()['location'];
      if (!(r.getResponseCode() >= 300 && r.getResponseCode() < 400 && loc) || seguir === false) return r;
      u = /^https?:/.test(loc) ? loc : 'https://' + host(u) + loc; payload = null;
    }
    return r;
  };
  return { pedir: pedir };
}

function CPRD_tokenGre_(ruc, c) {
  var s = CPRD_sol_(), S = CPRD_SOL_;
  s.pedir(S.sec + '/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl=' + S.orig + '&state=' + S.state);
  var r = s.pedir(S.sec + '/j_security_check', { tipo: '2', dni: '', custom_ruc: ruc, j_username: SDIR_usuario_(ruc, c.u), j_password: c.c,
    captcha: '', originalUrl: S.orig, state: S.state });
  if (String(r.getContentText()).indexOf('Men') < 0) throw new Error('SOL no aceptó el ingreso (usuario o clave SOL)');
  s.pedir(S.menu, { action: 'prevApp' });
  var r2 = s.pedir(S.menu + '?action=execute&code=' + S.gre, null, false);
  var loc = String(r2.getAllHeaders()['Location'] || r2.getAllHeaders()['location'] || ''), m = loc.match(/token=([^&]+)/);
  if (!m) throw new Error('SOL no entregó el permiso de «Consulta de GRE»');
  return decodeURIComponent(m[1]);
}

function CPRD_guias_(ruc, periodo, c, dir, o, t0, tope, paso) {
  var tk = CPRD_tokenGre_(ruc, c);
  paso('🔑 ingreso a SOL y permiso de guías');
  var a = Number(periodo.slice(0, 4)), mm = periodo.slice(4, 6), fin = new Date(a, Number(mm), 0).getDate();
  var hay = CPRD_nombres_(dir.guias), st = { remitente: 0, transportista: 0, xml: 0, ya_estaban: 0, errores: 0 };
  var h = JSON.parse(JSON.stringify(CPRD_NAVEGADOR_)); h.Authorization = 'Bearer ' + tk;
  var todas = [];
  // SUNAT acepta como máximo 30 días por consulta (error 2026): el mes va en dos tramos, 1-15 y 16-fin
  var tramos = [['01', '15'], ['16', ('0' + fin).slice(-2)]];
  [['09', 'remitente'], ['31', 'transportista']].forEach(function (t) { tramos.forEach(function (tr) {
    for (var pag = 1; pag < 30; pag++) {
      var q = { numRucEmisor: '', numRucReceptor: ruc, codCpe: t[0], numSerie: '', numCpe: '', fecEmisionIni: a + '-' + mm + '-' + tr[0],
        fecEmisionFin: a + '-' + mm + '-' + tr[1], codEstado: '', codSubEstado: '', rangoHoras: '', page: String(pag), per_page: '100', tipBusqueda: '2' };
      var r = UrlFetchApp.fetch(CPRD_GRE_ + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'),
        { headers: h, muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) { st.errores++; st['lista_' + t[1]] = 'HTTP ' + r.getResponseCode(); break; }
      var d = JSON.parse(r.getContentText()), items = d.items || [];
      items.forEach(function (x) { todas.push(x); st[t[1]]++; });
      if (items.length < 100) break;
    }
  }); });
  paso('📋 guías recibidas: ' + st.remitente + ' remitente · ' + st.transportista + ' transportista');
  // por guía: XML (si SUNAT lo tiene) + PDF oficial de SUNAT (sale aunque falte el XML). Se pide solo lo que aún no está.
  var pedidos = [];
  todas.forEach(function (x) {
    var base = x.rucEmisor + '-' + x.codCpe + '-' + x.numSerie + '-' + x.numCpe;
    ['xml', 'pdf'].forEach(function (tip) { if (hay[base + '.' + tip]) st.ya_estaban++; else pedidos.push({ base: base, tip: tip }); });
  });
  st.pdf = 0; st.xml_no_disponible = 0;
  var lote = Math.max(1, Math.min(o.paralelo || 8, 15));
  for (var i = 0; i < pedidos.length; i += lote) {
    if (Date.now() - t0 > tope - 15000) { st.pendiente = pedidos.length - i; break; }
    var grupo = pedidos.slice(i, i + lote);
    var resp = UrlFetchApp.fetchAll(grupo.map(function (p) {
      return { url: CPRD_GRE_ + '/' + p.base + '/descarga/' + p.tip, headers: h, muteHttpExceptions: true };
    }));
    grupo.forEach(function (p, k) {
      var r = resp[k];
      try {
        if (r.getResponseCode() !== 200) {
          if (p.tip === 'xml' && /2101/.test(r.getContentText())) { st.xml_no_disponible++; return; }   // «Documento XML no disponible»
          st.errores++; st['http_' + r.getResponseCode()] = (st['http_' + r.getResponseCode()] || 0) + 1; return;
        }
        var b = Utilities.base64Decode(JSON.parse(r.getContentText())[p.tip] || '');
        if (p.tip === 'pdf' && String.fromCharCode.apply(null, b.slice(0, 4).map(function (c) { return c & 255; })) !== '%PDF') { st.errores++; return; }
        dir.guias.createFile(Utilities.newBlob(b, p.tip === 'xml' ? 'application/xml' : 'application/pdf', p.base + '.' + p.tip));
        st[p.tip]++;
      } catch (e) { st.errores++; }
    });
  }
  paso('🚚 guías: ' + st.xml + ' XML · ' + st.pdf + ' PDF');
  return st;
}
