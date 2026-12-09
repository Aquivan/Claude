/**
 * 🔗 Cruce Facturas y Guías — CG_Fuentes.js: de dónde salen los datos. SOLO LEE (nunca cambia esos libros ni archivos):
 *   • ⚡ Kontaflux: «📊 Compras AAAA · Empresa» y «📊 Ventas AAAA · Empresa» (🧾 Comprobantes y 📦 Productos) y
 *     el XML de cada factura (para ver qué guías cita).
 *   • 🚚 Guías de remisión SUNAT (hoja SIRE): «📊 Guías Empresa AAAA» (✔ Control) y el XML de cada guía.
 * Lo leído de los XML se guarda en un índice por empresa («_indice_cruce.json» en su carpeta del cruce), así cada vuelta
 * solo lee los XML nuevos.
 */

var CG_RAIZ_CP_ = '⚡ Kontaflux';
var CG_RAIZ_GRE_ = '🚚 Guías de remisión SUNAT';

/* ================================================================ buscar los libros */

function CG_carpetaRaiz_(nombre, prop) {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty(prop);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(nombre);
  if (!it.hasNext() && nombre === CG_RAIZ_CP_) it = DriveApp.getFoldersByName('📒 Comprobantes SUNAT · Pro');   // nombre anterior de Kontaflux
  if (!it.hasNext()) return null;
  var r = it.next();
  p.setProperty(prop, r.getId());
  return r;
}

/** Empresas que ya tienen datos: carpetas «Nombre (RUC)» de Kontaflux y «RUC · Nombre» de guías. → {ruc: nombre} */
function CG_empresasEnDrive_() {
  var out = {};
  var cp = CG_carpetaRaiz_(CG_RAIZ_CP_, 'CG_RAIZ_CP');
  if (cp) { var it = cp.getFolders(); while (it.hasNext()) { var f = it.next(), m = f.getName().match(/^(.*)\((\d{11})\)\s*$/); if (m) out[m[2]] = m[1].trim(); } }
  var gr = CG_carpetaRaiz_(CG_RAIZ_GRE_, 'CG_RAIZ_GRE');
  if (gr) { var ig = gr.getFolders(); while (ig.hasNext()) { var g = ig.next(), n = g.getName().match(/^(\d{11})(?:\s*·\s*(.*))?$/); if (n && !out[n[1]]) out[n[1]] = (n[2] || '').trim(); } }
  return out;
}

function CG_subCarpeta_(padre, prueba) {
  if (!padre) return null;
  var it = padre.getFolders();
  while (it.hasNext()) { var f = it.next(); if (prueba(f.getName())) return f; }
  return null;
}
function CG_archivoEn_(carpeta, prueba) {
  if (!carpeta) return null;
  var it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && prueba(f.getName())) return f; }
  return null;
}

/** Libros de una empresa y año → {compra, venta, guias: [ids]} (ids de Drive o ''). Un enlace pegado en 🏢 Empresas manda. */
function CG_buscarLibros_(ruc, anio) {
  var out = { compra: '', venta: '', guias: [] };
  var cp = CG_carpetaRaiz_(CG_RAIZ_CP_, 'CG_RAIZ_CP');
  var emp = CG_subCarpeta_(cp, function (n) { return n.indexOf('(' + ruc + ')') >= 0; });
  var an = CG_subCarpeta_(emp, function (n) { return n === String(anio); });
  if (an) {
    ['compra', 'venta'].forEach(function (lib) {
      var pref = (lib === 'venta' ? '📊 Ventas ' : '📊 Compras ') + anio;
      var sub = CG_subCarpeta_(an, function (n) { return n === (lib === 'venta' ? 'Ventas' : 'Compras'); });
      var f = CG_archivoEn_(sub, function (n) { return n.indexOf(pref) === 0; }) || CG_archivoEn_(an, function (n) { return n.indexOf(pref) === 0; });
      if (f) out[lib] = f.getId();
    });
  }
  var gr = CG_carpetaRaiz_(CG_RAIZ_GRE_, 'CG_RAIZ_GRE');
  var eg = CG_subCarpeta_(gr, function (n) { return n.indexOf(ruc) === 0; });
  if (eg) {
    // el del año y los vecinos (las guías de diciembre/enero pueden ir con facturas del otro año)
    [anio, anio - 1, anio + 1].forEach(function (a) {
      var f = CG_archivoEn_(eg, function (n) { return /^📊 Guías /.test(n) && new RegExp(' ' + a + '$').test(n); });
      if (f) out.guias.push({ id: f.getId(), anio: a });
    });
  }
  return out;
}

/* ================================================================ leer hojas por nombre de columna */

function CG_tabla_(ss, nombre) {
  var h = ss.getSheetByName(nombre);
  if (!h || h.getLastRow() < 2) return { cab: {}, filas: [], h: h };
  var nc = h.getLastColumn(), v = h.getRange(1, 1, h.getLastRow(), nc).getValues(), cab = {};
  v[0].forEach(function (t, i) { cab[String(t).trim()] = i; });
  return { cab: cab, filas: v.slice(1), h: h };
}

function CG_iso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Lima', 'yyyy-MM-dd');
  var s = String(v || ''), m = s.match(/^(\d{4})-(\d\d)-(\d\d)/) || null;
  if (m) return m[0];
  m = s.match(/^(\d\d)\/(\d\d)\/(\d{4})/);
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

/** Facturas de un libro de Kontaflux. lib = 'compra' | 'venta'. */
function CG_leerFacturas_(idLibro, lib, ruc) {
  if (!idLibro) return [];
  var ss = SpreadsheetApp.openById(idLibro);
  var t = CG_tabla_(ss, '🧾 Comprobantes'), c = t.cab, quien = c['Proveedor'] != null ? 'Proveedor' : 'Cliente';
  var p = CG_tabla_(ss, '📦 Productos'), pc = p.cab, prods = {};
  p.filas.forEach(function (f) {
    var k = String(f[pc['Clave']] || '');
    if (!k) return;
    (prods[k] = prods[k] || []).push({ desc: String(f[pc['Descripción']] || ''), um: String(f[pc['U.M.']] || ''), cant: f[pc['Cantidad']] });
  });
  var g = function (f, n) { return c[n] == null ? '' : f[c[n]]; };
  return t.filas.filter(function (f) { return g(f, 'Clave'); }).map(function (f) {
    var sn = String(g(f, 'Serie-N°')).split('-'), tipo = String(g(f, 'Tipo')).slice(0, 2), k = String(g(f, 'Clave'));
    var ruc2 = String(g(f, 'RUC')).replace(/\D/g, '');
    return {
      clave: k, lib: lib, fecha: CG_iso_(g(f, 'Fecha')), tipo: tipo, serie: String(sn[0] || '').toUpperCase(), numero: Number(sn.slice(1).join('-')) || 0,
      ruc: ruc2, nombre: String(g(f, quien) || ''), emisor: lib === 'venta' ? ruc : ruc2, total: Number(g(f, 'Total S/')) || 0,
      det: String(g(f, 'Detracción (bien)') || ''), validez: String(g(f, '✔ Validez SUNAT') || ''), mod: String(g(f, 'Doc. modificado') || ''),
      mod_motivo: String(g(f, 'Motivo') || ''), prods: prods[k] || [], idXml: String(g(f, 'ID XML') || ''), idPdf: String(g(f, 'ID PDF') || ''),
      periodo: String(g(f, 'Período') || ''), refs: []
    };
  });
}

/** Lista de guías de un libro «📊 Guías …» (✔ Control): clave, estado y enlaces a su XML y PDF. */
function CG_leerControlGuias_(idLibro) {
  var ss = SpreadsheetApp.openById(idLibro), t = CG_tabla_(ss, '✔ Control'), c = t.cab;
  if (!t.h || !t.filas.length) return [];
  var form = {};
  ['Enlace XML', 'Enlace PDF'].forEach(function (n) { if (c[n] != null) form[n] = t.h.getRange(2, c[n] + 1, t.filas.length, 1).getFormulas(); });
  var link = function (n, i, v) {
    var s = String(v || '');
    if (form[n]) { var m = String(form[n][i][0] || '').match(/HYPERLINK\("([^"]+)"/i); if (m) s = m[1]; }
    var id = s.match(/\/d\/([-\w]{20,})/) || s.match(/[?&]id=([-\w]{20,})/);
    return { url: /^https?:/.test(s) ? s : '', id: id ? id[1] : '' };
  };
  return t.filas.map(function (f, i) {
    var est = String(f[c['Estado SUNAT']] || '') + ' ' + String(f[c['Detalle del estado']] || '');
    return { clave: String(f[c['Clave']] || ''), tipo: /Transp/i.test(f[c['Tipo GRE']]) ? '31' : '09', sentido: String(f[c['Sentido']] || ''),
      receptor: String(c['RUC receptor'] != null ? f[c['RUC receptor']] : '').replace(/\D/g, ''), estado: est.trim(), baja: /baja|anulad|revert|rechaz/i.test(est), fechaCtl: CG_iso_(f[c['Fecha emisión']]),
      xml: link('Enlace XML', i, f[c['Enlace XML']]), pdf: link('Enlace PDF', i, f[c['Enlace PDF']]) };
  }).filter(function (x) { return x.clave; });
}

/* ================================================================ índice (lo leído de los XML) */

function CG_indice_(carpeta) {
  var f = CG_archivoEn_(carpeta, function (n) { return n === '_indice_cruce.json'; });
  if (!f) return { v: 1, g: {}, f: {}, _archivo: null };
  try { var o = JSON.parse(f.getBlob().getDataAsString('UTF-8')); o._archivo = f; o.g = o.g || {}; o.f = o.f || {}; return o; }
  catch (e) { return { v: 1, g: {}, f: {}, _archivo: f }; }
}
function CG_guardarIndice_(carpeta, ind) {
  var a = ind._archivo; delete ind._archivo;
  var txt = JSON.stringify(ind);
  if (a) a.setContent(txt); else a = carpeta.createFile('_indice_cruce.json', txt, 'application/json');
  ind._archivo = a;
}

/** XML leídos hoy por el cruce (cuenta para el tope diario). */
function CG_leidosHoy_(sumar) {
  var p = PropertiesService.getScriptProperties(), k = 'CG_LEIDOS_' + Utilities.formatDate(new Date(), CG_.ZONA, 'yyyyMMdd');
  var n = parseInt(p.getProperty(k) || '0', 10);
  if (sumar) { n += sumar; p.setProperty(k, String(n)); }
  return n;
}

/**
 * Baja varios archivos de Drive a la vez → {id: texto} (los que fallan quedan en null). Usa conexiones a internet
 * (UrlFetchApp, rápido): Google da ~20 000 al día a TODAS las hojas de la cuenta, por eso cada una se cuenta para
 * el tope diario del cruce (⚙️ Configuración → topeXml).
 */
function CG_bajarVarios_(ids) {
  var tk = ScriptApp.getOAuthToken(), out = {};
  for (var i = 0; i < ids.length; i += 25) {
    var parte = ids.slice(i, i + 25);
    var rs = UrlFetchApp.fetchAll(parte.map(function (id) {
      return { url: 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media&supportsAllDrives=true', headers: { Authorization: 'Bearer ' + tk }, muteHttpExceptions: true };
    }));
    CG_leidosHoy_(parte.length);
    rs.forEach(function (r, j) {
      if (r.getResponseCode() !== 200) { out[parte[j]] = null; return; }
      var u = r.getContentText('UTF-8');
      out[parte[j]] = u.indexOf('\uFFFD') < 0 ? u : r.getContentText('ISO-8859-1');
    });
  }
  return out;
}

/** Lee del XML de una factura las guías que cita (DespatchDocumentReference y documentos 09/31). */
function CG_refsFactura_(xml) {
  var refs = [], vistos = {};
  var bloques = String(xml).match(/<(?:\w+:)?(?:DespatchDocumentReference|AdditionalDocumentReference)\b[\s\S]*?<\/(?:\w+:)?(?:DespatchDocumentReference|AdditionalDocumentReference)>/g) || [];
  bloques.forEach(function (b) {
    var desp = /DespatchDocumentReference/.test(b.slice(0, 60));
    var id = (b.match(/<(?:\w+:)?ID\b[^>]*>([^<]+)</) || [])[1], tc = (b.match(/<(?:\w+:)?DocumentTypeCode\b[^>]*>([^<]+)</) || [])[1] || '';
    tc = String(tc).trim();
    if (!desp && tc !== '09' && tc !== '31') return;
    var sn = CG_sn_(id);
    if (!sn) return;
    var k = tc + sn.serie + sn.numero;
    if (vistos[k]) return;
    vistos[k] = 1;
    refs.push({ tipo: tc === '09' || tc === '31' ? tc : '', serie: sn.serie, numero: sn.numero });
  });
  return refs;
}

/* ---- XML de la guía (UBL DespatchAdvice) */
function CG_x_(el, ruta) {
  var cur = el ? [el] : [];
  ruta.split('/').forEach(function (p) {
    var sig = [];
    cur.forEach(function (c) { c.getChildren().forEach(function (h) { if (h.getName() === p) sig.push(h); }); });
    cur = sig;
  });
  return cur;
}
function CG_t_(el, ruta) { var e = CG_x_(el, ruta)[0]; return e ? String(e.getText() || '').trim() : ''; }
function CG_a_(el, ruta, attr) { var e = CG_x_(el, ruta)[0], a = e ? e.getAttribute(attr) : null; return a ? a.getValue() : ''; }
function CG_dir_(el) { return el ? (CG_t_(el, 'AddressLine/Line') || CG_t_(el, 'StreetName')) : ''; }

/** Guía → objeto del cruce (sin estado ni enlaces: los pone el ✔ Control). */
function CG_leerGuia_(xml) {
  var raiz = XmlService.parse(String(xml).replace(/^﻿?\s*<\?xml[^>]*\?>/, '')).getRootElement();
  var parte = function (ruta) { var p = CG_x_(raiz, ruta)[0]; return p ? [CG_t_(p, 'PartyIdentification/ID'), CG_t_(p, 'PartyLegalEntity/RegistrationName')] : ['', '']; };
  var em = parte('DespatchSupplierParty/Party'), de = parte('DeliveryCustomerParty/Party'), orig = parte('OriginatorCustomerParty/Party');
  var sh = CG_x_(raiz, 'Shipment')[0], st = sh ? CG_x_(sh, 'ShipmentStage') : [], del = sh ? CG_x_(sh, 'Delivery')[0] : null;
  var car = st.length ? CG_x_(st[0], 'CarrierParty')[0] : null;
  var placas = [], cond = [];
  st.forEach(function (s0) {
    CG_x_(s0, 'DriverPerson').forEach(function (d) { cond.push((CG_t_(d, 'FirstName') + ' ' + CG_t_(d, 'FamilyName')).trim() + ' · DNI ' + CG_t_(d, 'ID')); });
    CG_x_(s0, 'TransportMeans/RoadTransport/LicensePlateID').forEach(function (p) { placas.push(String(p.getText()).trim()); });
  });
  if (sh) CG_x_(sh, 'TransportHandlingUnit/TransportEquipment').forEach(function (te) { placas.push(CG_t_(te, 'ID')); });
  var ind = sh ? CG_x_(sh, 'SpecialInstructions').map(function (e) { return String(e.getText()); }).join(' ') : '';
  var sn = CG_sn_(CG_t_(raiz, 'ID')) || { serie: '', numero: 0 };
  var docs = CG_x_(raiz, 'AdditionalDocumentReference').map(function (d) {
    var s = CG_sn_(CG_t_(d, 'ID'));
    return s ? { tipo: CG_t_(d, 'DocumentTypeCode'), serie: s.serie, numero: s.numero, ruc: CG_t_(d, 'IssuerParty/PartyIdentification/ID') } : null;
  }).filter(Boolean);
  var lineas = CG_x_(raiz, 'DespatchLine').map(function (l) {
    return { cant: Number(CG_t_(l, 'DeliveredQuantity')), um: CG_a_(l, 'DeliveredQuantity', 'unitCode'), desc: CG_t_(l, 'Item/Description').slice(0, 160) };
  });
  var mot = sh ? CG_t_(sh, 'HandlingCode') : '';
  return {
    tipo: CG_t_(raiz, 'DespatchAdviceTypeCode') || '09', serie: sn.serie, numero: sn.numero, fecha: CG_t_(raiz, 'IssueDate'),
    inicio: st.length ? CG_t_(st[0], 'TransitPeriod/StartDate') : '', emisor: em[0], emisorNom: em[1], dest: de[0], destNom: de[1],
    motivo: mot, motivoTxt: mot ? mot + ' · ' + (CG_MOTIVO_[mot] || '') : '', modal: st.length ? CG_t_(st[0], 'TransportModeCode') : '',
    m1l: /M1L/i.test(ind), peso: sh ? Number(CG_t_(sh, 'GrossWeightMeasure')) || '' : '', pesoUm: sh ? CG_a_(sh, 'GrossWeightMeasure', 'unitCode') : '',
    partidaUb: del ? CG_t_(del, 'Despatch/DespatchAddress/ID') : '', partida: del ? CG_dir_(CG_x_(del, 'Despatch/DespatchAddress')[0]) : '',
    llegadaUb: del ? CG_t_(del, 'DeliveryAddress/ID') : '', llegada: del ? CG_dir_(CG_x_(del, 'DeliveryAddress')[0]) : '',
    transp: car ? CG_t_(car, 'PartyIdentification/ID') : '', transpNom: car ? CG_t_(car, 'PartyLegalEntity/RegistrationName') : '',
    mtc: car ? CG_t_(car, 'PartyLegalEntity/CompanyID') : '', placas: placas.filter(Boolean), conductores: cond,
    pagador: /PagadorFlete/i.test(ind) && orig[0] ? orig[0] : '', docs: docs, lineas: lineas
  };
}

/**
 * Completa el índice con los XML que falten, hasta «hasta» (ms). → {nuevas, pendientes}.
 * Las guías sin XML (SUNAT no lo tiene) quedan con lo que dice el ✔ Control.
 */
/** XML que todavía no están en el índice: guías {t:'g', id, k: clave} y comprobantes {t:'f', id}. */
function CG_faltan_(ind, facturas, control) {
  var faltan = [], ya = {};
  control.forEach(function (c) { if (!ind.g[c.clave] && c.xml.id && !ya['g' + c.clave]) { ya['g' + c.clave] = 1; faltan.push({ t: 'g', id: c.xml.id, k: c.clave }); } });
  facturas.forEach(function (f) { if (f.idXml && !ind.f[f.idXml] && !ya['f' + f.idXml] && ['01', '03', '04', '07', '08'].indexOf(f.tipo) >= 0) { ya['f' + f.idXml] = 1; faltan.push({ t: 'f', id: f.idXml }); } });
  return faltan;
}

function CG_completarIndice_(ind, facturas, control, hasta, tope) {
  var faltan = CG_faltan_(ind, facturas, control);
  var hechas = 0, alTope = false;
  for (var i = 0; i < faltan.length; i += 50) {
    if (Date.now() > hasta) break;
    var libres = (tope || 8000) - CG_leidosHoy_();
    if (libres <= 0) { alTope = true; break; }
    var lote = faltan.slice(i, i + Math.min(50, libres)), txt = CG_bajarVarios_(lote.map(function (x) { return x.id; }));
    if (lote.length < 50) i -= 50 - lote.length;   // lo que no entró en el tope queda para mañana
    lote.forEach(function (x) {
      if (!(x.id in txt)) return;   // se acabó el tiempo del turno: sigue en el próximo
      var s = txt[x.id];
      hechas++;
      if (s == null) {   // no se pudo bajar: queda anotado (🧹 Borrar lo leído lo vuelve a intentar)
        if (x.t === 'g') ind.g[x.k] = { error: 'no se pudo leer el XML' }; else ind.f[x.id] = { r: [], error: 1 };
        return;
      }
      try {
        if (x.t === 'g') ind.g[x.k] = CG_leerGuia_(s);
        else ind.f[x.id] = { r: CG_refsFactura_(s) };
      } catch (e) { if (x.t === 'g') ind.g[x.k] = { error: String(e.message).slice(0, 80) }; else ind.f[x.id] = { r: [], error: 1 }; }
    });
  }
  return { nuevas: hechas, pendientes: Math.max(0, faltan.length - hechas), tope: alTope };
}

/** Guías listas para el cruce: lo del XML (índice) + estado y enlaces del ✔ Control. Sin XML: solo lo del control. */
function CG_armarGuias_(ind, control) {
  return control.map(function (c) {
    var x = ind.g[c.clave], p = c.clave.split('-');
    var g = x && !x.error ? Object.assign({}, x) : {   // copia simple (la profunda tardaba con miles de guías)
      tipo: c.tipo, serie: String(p[2] || '').toUpperCase(), numero: Number(p[3]) || 0, fecha: c.fechaCtl, emisor: p[0], dest: c.receptor, docs: [], lineas: [], placas: [], conductores: [], sinXml: true };
    g.clave = c.clave; g.estado = c.estado; g.baja = c.baja; g.sentido = c.sentido;
    g.pdf = c.pdf.url || (c.pdf.id ? 'https://drive.google.com/file/d/' + c.pdf.id + '/view' : '');
    g.xml = c.xml.url || (c.xml.id ? 'https://drive.google.com/file/d/' + c.xml.id + '/view' : '');
    return g;
  });
}
