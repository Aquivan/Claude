/**
 * ⚡ Kontaflux — CP_Retencion.js: 🧾 Retención del IGV (3%) — 10/12/2026 (antes vivía en Cobranzas y en la descarga SIRE antigua).
 *
 * Reglas (R.S. 037-2002/SUNAT y modificatorias; tasa 3%):
 *   • Retiene el COMPRADOR si está designado agente de retención (desde la fecha del padrón de SUNAT), en facturas y notas de débito.
 *   • NO se retiene si el proveedor es agente de retención o buen contribuyente, si la operación tiene detracción, si es boleta,
 *     o si el importe es ≤ S/ 700 (salvo que en un mismo pago se cancelen varias facturas que juntas pasen de S/ 700).
 *   • Si el proveedor es agente de percepción y la factura cobró percepción, no se retiene (se avisa «revisar»).
 * Dónde se ve:
 *   • Libros 📊 Compras / 📊 Ventas → 🧾 Comprobantes: columnas «🧾 Retención 3%» (qué hacer y por qué) y «Ret. 3% S/».
 *       Compras: lo que la EMPRESA debe retener a su proveedor. Ventas: lo que el CLIENTE (agente) debe retener a la empresa.
 *   • Pestaña «🧾 Retención 3%» de esta hoja: qué empresas del grupo son agentes de retención (desde cuándo) y, por empresa y
 *     mes, cuánto se debe retener a proveedores y cuánto deben retenerle sus clientes, con los proveedores/clientes de cada una.
 *   • 🧮 Liquidación IGV → «Retenciones del mes»: se llena SOLA con los CRE RECIBIDOS (comprobantes de retención que los clientes
 *     le emitieron a la empresa; proyecto Retenciones). Lo escrito a mano en esa celda se respeta.
 * Padrones: pestaña oculta «_Padrones SUNAT» (agentes de retención, buenos contribuyentes, agentes de percepción), se pone al día
 * sola cada 7 días desde la página de SUNAT.
 * Apagar: script property CP_RETENCION = no (las columnas quedan vacías) · CP_RET_CRE = no (no toca «Retenciones del mes»).
 * Si algo falla, no detiene la descarga ni el libro.
 */

var CP_RTN_ = {
  TASA: 0.03, MINIMO: 700, HOJA_PAD: '_Padrones SUNAT', HOJA: '🧾 Retención 3%', DIAS: 7,
  FUENTES: [   // [clave, URL SUNAT]
    ['ar', 'https://www.sunat.gob.pe/descarga/AgentRet/AgenRet_TXT.zip'],
    ['bc', 'https://www.sunat.gob.pe/descarga/BueCont/BueCont_TXT.zip'],
    ['ap', 'https://www.sunat.gob.pe/descarga/AgentRet/AgenPercVI_TXT.zip']
  ]
};
var CP_RTN_MAPA_ = null;   // {ruc: {ar, bc, ap}} (fechas aaaa-mm-dd) — se lee una vez por ejecución

function CP_rtnActivo_() { return CP_prop_('CP_RETENCION') !== 'no'; }
function CP_rtnCreActivo_() { return CP_prop_('CP_RET_CRE') !== 'no'; }

/* ============================================================ padrones */

function CP_rtnFechaTxt_(s) {
  var m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '2002-06-01';
}

/** Baja los padrones de SUNAT y los guarda en «_Padrones SUNAT». → texto con el resultado. */
function CP_rtnPadronActualizar_() {
  var por = {}, info = [];
  CP_RTN_.FUENTES.forEach(function (f) {
    try {
      var r = UrlFetchApp.fetch(f[1], { muteHttpExceptions: true, followRedirects: true,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36' } });
      if (r.getResponseCode() !== 200) throw new Error('SUNAT respondió ' + r.getResponseCode());
      var arch = Utilities.unzip(r.getBlob().setContentType('application/zip'));
      if (!arch.length) throw new Error('zip vacío');
      var n = 0;
      arch[0].getDataAsString('ISO-8859-1').split(/\r\n|\r|\n/).forEach(function (l) {
        var p = l.split('|'), ruc = String(p[0] || '').replace(/\D/g, '');
        if (ruc.length !== 11) return;
        (por[ruc] = por[ruc] || { ar: '', bc: '', ap: '' })[f[0]] = CP_rtnFechaTxt_(p[2]);
        n++;
      });
      info.push(f[0] + ' ' + n);
    } catch (e) { info.push(f[0] + ' ❌ ' + e.message); }
  });
  var filas = Object.keys(por).map(function (k) { return [k, por[k].ar, por[k].bc, por[k].ap]; });
  CP_props_().setProperty('CP_RTN_PAD_INTENTO', String(Date.now()));
  if (filas.length < 100) return '❌ Padrones SUNAT: ' + info.join(' · ');
  var ss = CP_ss_(), h = ss.getSheetByName(CP_RTN_.HOJA_PAD);
  if (!h) { h = ss.insertSheet(CP_RTN_.HOJA_PAD); h.hideSheet(); }
  h.clearContents();
  if (h.getMaxRows() < filas.length + 1) h.insertRowsAfter(h.getMaxRows(), filas.length + 1 - h.getMaxRows());
  h.getRange(1, 1, 1, 4).setValues([['RUC', 'Agente de retención desde', 'Buen contribuyente desde', 'Agente de percepción desde']]).setFontWeight('bold');
  h.getRange(2, 1, filas.length, 4).setNumberFormat('@').setValues(filas);
  CP_props_().setProperty('CP_RTN_PAD_FECHA', String(Date.now()));
  CP_RTN_MAPA_ = null;
  var txt = 'Padrones SUNAT al ' + CP_ahora_() + ' · ' + info.join(' · ');
  try { CP_log_('🧾 Retención', 'padrones', txt); } catch (e) {}
  return txt;
}

/** Mapa de padrones. Si no hay o tiene más de 7 días, intenta ponerlo al día (como mucho una vez cada 6 horas). */
function CP_rtnMapa_() {
  if (CP_RTN_MAPA_) return CP_RTN_MAPA_;
  var fecha = Number(CP_prop_('CP_RTN_PAD_FECHA') || 0), intento = Number(CP_prop_('CP_RTN_PAD_INTENTO') || 0);
  if (Date.now() - fecha > CP_RTN_.DIAS * 864e5 && Date.now() - intento > 6 * 3600e3) {
    try { CP_rtnPadronActualizar_(); } catch (e) { console.warn('Padrones: ' + e.message); }
  }
  var h = CP_ss_().getSheetByName(CP_RTN_.HOJA_PAD), m = {};
  if (h && h.getLastRow() > 1) h.getRange(2, 1, h.getLastRow() - 1, 4).getValues().forEach(function (f) { m[String(f[0])] = { ar: String(f[1] || ''), bc: String(f[2] || ''), ap: String(f[3] || '') }; });
  return CP_RTN_MAPA_ = m;
}

/* ============================================================ columna de los libros */

function CP_rtnIso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CP_.ZONA, 'yyyy-MM-dd');
  var s = String(v || ''), m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (m) return m[0];
  m = s.match(/^(\d\d)\/(\d\d)\/(\d{4})/);
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}
function CP_rtnFmt_(n) { return 'S/ ' + Number(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

/** Llena «🧾 Retención 3%» y «Ret. 3% S/» de las filas de 🧾 Comprobantes (ya con Neto S/). ruc = la empresa. */
function CP_retencion_(filas, ruc, lib) {
  var C = CP_C_, ct = C['🧾 Retención 3%'], cm = C['Ret. 3% S/'];
  if (ct == null || cm == null) return;
  var limpiar = function () { filas.forEach(function (f) { f[ct] = ''; f[cm] = ''; }); };
  if (!CP_rtnActivo_()) return limpiar();
  var pad;
  try { pad = CP_rtnMapa_(); } catch (e) { console.warn('Retención: ' + e.message); return; }
  if (!Object.keys(pad).length) return;
  var venta = CP_lib_(lib) === 'venta', yo = pad[ruc] || {};
  filas.forEach(function (f) {
    f[ct] = ''; f[cm] = '';
    var tipo = String(f[C['Tipo']] || '').slice(0, 2), fecha = CP_rtnIso_(f[C['Fecha']]), otro = String(f[C['RUC']] || '').replace(/\D/g, '');
    if (!fecha || (tipo !== '01' && tipo !== '08' && tipo !== '03')) return;
    if (/anulad|no existe|baja/i.test(String(f[C['✔ Validez SUNAT']] || ''))) return;
    if (/^🟡/.test(String(f[C['📋 Registro SIRE']] || ''))) return;   // no anotado: no es compra de la empresa
    var comp = venta ? (pad[otro] || {}) : yo, prov = venta ? yo : (pad[otro] || {});
    if (!comp.ar || comp.ar > fecha) return;   // el comprador no era agente de retención
    var neto = Number(f[C['Neto S/']]), tot = isFinite(neto) && f[C['Neto S/']] !== '' ? neto : Number(f[C['Total S/']]) || 0;
    var no = function (t) { f[ct] = 'No · ' + t; };
    if (tipo === '03') return no('boleta');
    if (prov.ar && prov.ar <= fecha) return no(venta ? 'la empresa es agente de retención' : 'el proveedor es agente de retención');
    if (prov.bc && prov.bc <= fecha) return no(venta ? 'la empresa es buen contribuyente' : 'el proveedor es buen contribuyente');
    if (String(f[C['Detracción (bien)']] || '') || Number(f[C['Det. S/']]) > 0) return no('tiene detracción');
    if (tot <= CP_RTN_.MINIMO) return no('≤ S/ 700 (sí, si se paga junto con otras facturas del mismo ' + (venta ? 'cliente' : 'proveedor') + ' que sumen más)');
    var m = Math.round(tot * CP_RTN_.TASA * 100) / 100;
    f[cm] = m;
    f[ct] = (venta ? '🔵 El cliente retiene ' : '🟠 Retener ') + CP_rtnFmt_(m) + (prov.ap && prov.ap <= fecha ? ' · revisar: ' + (venta ? 'la empresa' : 'el proveedor') + ' es agente de percepción (si cobró percepción, no se retiene)' : '');
  });
}

/* ============================================================ pestaña 🧾 Retención 3% (resumen del grupo) */

function CP_rtnResumen_(anio) {
  anio = String(anio || new Date().getFullYear());
  var pad = CP_rtnMapa_(), ss = CP_ss_(), h = ss.getSheetByName(CP_RTN_.HOJA) || ss.insertSheet(CP_RTN_.HOJA);
  var emp = CP_empresas_(false), hoy = Utilities.formatDate(new Date(), CP_.ZONA, 'yyyy-MM-dd');
  var MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  var cab = [], det = [], quien = [];
  emp.forEach(function (e) {
    var p = pad[e.ruc] || {};
    var est = p.ar ? '✅ Agente de retención desde ' + p.ar.split('-').reverse().join('/') : '— No es agente de retención';
    if (p.bc) est += ' · buen contribuyente';
    var tot = { compra: [0, 0], venta: [0, 0] };
    ['compra', 'venta'].forEach(function (lib) {
      var meses = new Array(12).fill(0), libro = null, por = {};
      CP_VENTA_ = lib === 'venta';
      try { libro = CP_libro_(e.ruc, anio, false, lib); } catch (x) {}
      if (libro) {
        var C = CP_C_;
        CP_leer_(libro.getSheetByName('🧾 Comprobantes'), CP_COLS_.length).forEach(function (f) {
          var m = Number(f[C['Ret. 3% S/']]) || 0;
          if (!m) return;
          var mes = (+String(f[C['Período']]).slice(5, 7) || 1) - 1;
          meses[mes] += m; tot[lib][0]++; tot[lib][1] += m;
          var k = String(f[C['RUC']]) + ' · ' + String(f[C['Proveedor']] || '');
          por[k] = por[k] || [0, 0]; por[k][0]++; por[k][1] += m;
        });
      }
      det.push([e.nombre, lib === 'venta' ? '🔵 Le retienen sus clientes' : '🟠 Retiene a sus proveedores'].concat(meses.map(function (x) { return Math.round(x * 100) / 100 || ''; }))
        .concat([Math.round(meses.reduce(function (a, b) { return a + b; }, 0) * 100) / 100 || '']));
      Object.keys(por).sort(function (a, b) { return por[b][1] - por[a][1]; }).forEach(function (k) {
        quien.push([e.nombre, lib === 'venta' ? 'Cliente que retiene' : 'Proveedor a retener', k, por[k][0], Math.round(por[k][1] * 100) / 100]);
      });
    });
    cab.push([e.nombre, e.ruc, est, tot.compra[0], Math.round(tot.compra[1] * 100) / 100, tot.venta[0], Math.round(tot.venta[1] * 100) / 100]);
  });
  CP_VENTA_ = false;
  h.clear();
  h.getRange('A1').setValue('🧾 Retención del IGV (3%) · ' + anio).setFontSize(15).setFontWeight('bold').setFontColor(CP_.ACENTO);
  h.getRange('A2').setValue('Padrón SUNAT al ' + (CP_prop_('CP_RTN_PAD_FECHA') ? Utilities.formatDate(new Date(Number(CP_prop_('CP_RTN_PAD_FECHA'))), CP_.ZONA, 'dd/MM/yyyy') : '—') +
    ' · 🟠 lo que la empresa debe retener a sus proveedores (es agente) · 🔵 lo que sus clientes agentes deben retenerle · detalle por comprobante: columna «🧾 Retención 3%» de cada libro.').setFontColor(CP_.GRIS);
  var f = 4, put = function (vals, color) {
    h.getRange(f, 1, vals.length, vals[0].length).setValues(vals);
    h.getRange(f, 1, 1, vals[0].length).setFontWeight('bold').setBackground(color || CP_.ACENTO).setFontColor('#FFFFFF');
    f += vals.length + 2;
  };
  put([['Empresa', 'RUC', '¿Agente de retención?', '🟠 Comprob. a retener', '🟠 Retener S/', '🔵 Comprob. que le retienen', '🔵 Le retienen S/']].concat(cab));
  put([['Empresa', 'Lado'].concat(MES).concat(['Total S/'])].concat(det), '#475569');
  if (quien.length) put([['Empresa', 'Quién', 'RUC · Nombre', 'Comprob.', 'S/']].concat(quien.slice(0, 3000)), '#64748B');
  h.setColumnWidth(1, 240); h.setColumnWidth(2, 170); h.setColumnWidth(3, 300);
  h.getRange(4, 4, Math.max(1, f), 13).setNumberFormat('#,##0.00;[Red]-#,##0.00;"–"');
  h.setFrozenRows(0);
  return { empresas: cab.length, agentes: cab.filter(function (x) { return /^✅/.test(x[2]); }).length, filasQuien: quien.length, hoy: hoy };
}

/* ============================================================ CRE recibidos → «Retenciones del mes» de la liquidación */

/** 🔒 El robot de Retenciones guarda en Drive («🔒 Datos robot · Retenciones», con un índice por empresa), ya no en GitHub.
 *  Devuelve el texto de un archivo de ahí, o null si no está (entonces se busca en GitHub, lo antiguo). */
var CP_RTN_DD_ = {};
function CP_rtnDrive_(ruc, ruta) {
  try {
    if (!(ruc in CP_RTN_DD_)) {
      CP_RTN_DD_[ruc] = null;
      var p = PropertiesService.getScriptProperties(), id = p.getProperty('CP_RTN_DD_ID'), raiz = null;
      if (id) { try { raiz = DriveApp.getFolderById(id); } catch (e) { raiz = null; } }
      if (!raiz) { var it = DriveApp.getFoldersByName('🔒 Datos robot · Retenciones'); if (it.hasNext()) { raiz = it.next(); p.setProperty('CP_RTN_DD_ID', raiz.getId()); } }
      if (raiz) {
        var c = raiz.getFoldersByName(ruc), fi = c.hasNext() ? c.next().getFilesByName('_indice.json') : null;
        if (fi && fi.hasNext()) CP_RTN_DD_[ruc] = JSON.parse(fi.next().getBlob().getDataAsString('UTF-8') || '{}');
      }
    }
    var x = CP_RTN_DD_[ruc] && CP_RTN_DD_[ruc][ruta];
    return x ? DriveApp.getFileById(x.id).getBlob().getDataAsString('UTF-8') : null;
  } catch (e) { return null; }
}

/** CRE recibidos de la empresa en el año (proyecto Retenciones: retenciones/datos/<RUC>/<año>/<mes>/cre.csv). Se guarda 6 h. */
function CP_rtnCre_(ruc, anio) {
  var key = 'CP_CRE_' + ruc + '_' + anio, c = CacheService.getScriptCache(), hit = c.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var out = [];
  for (var m = 1; m <= 12; m++) {
    var mm = ('0' + m).slice(-2), j = null, txt = CP_rtnDrive_(ruc, ruc + '/' + anio + '/' + mm + '/cre.csv');   // 🔒 Drive primero
    if (txt == null) {
      try { j = CP_gh_('/contents/retenciones/datos/' + ruc + '/' + anio + '/' + mm + '/cre.csv?ref=' + encodeURIComponent(CP_.RAMA)); }
      catch (e) { if (!/HTTP 404/.test(e.message)) throw e; }
      if (!j || !j.content) continue;
      txt = Utilities.newBlob(Utilities.base64Decode(String(j.content).replace(/\n/g, ''))).getDataAsString('UTF-8');
    }
    var v = Utilities.parseCsv(String(txt).replace(/^﻿/, ''));
    if (v.length < 2) continue;
    var hd = v[0].map(function (x) { return String(x).trim().toLowerCase(); }), col = function (n) { return hd.indexOf(n); };
    v.slice(1).forEach(function (f) {
      if (String(f[col('tipo')] || '').trim().toLowerCase() !== 'recibido') return;
      if (col('empresa_ruc') >= 0 && String(f[col('empresa_ruc')] || ruc).trim() !== ruc) return;
      var est = String(f[col('estado')] || '').trim().toUpperCase();
      out.push([String(f[col('periodo')] || anio + mm).replace(/\D/g, '').slice(0, 6), String(f[col('fecha_emision')] || ''), String(f[col('comprobante')] || ''),
        String(f[col('ruc_agente')] || ''), String(f[col('agente')] || ''), Number(String(f[col('importe_retenido')] || '0').replace(/,/g, '')) || 0,
        est, /REVERT|ANUL|BAJA/.test(est) ? 'NO' : 'SI', String(f[col('facturas')] || '')]);
    });
  }
  try { c.put(key, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}

/** Pestaña «🧾 CRE recibidos» del libro de liquidación y fórmula en «Retenciones del mes» (sin pisar lo escrito a mano). */
function CP_liqRetenciones_(libro, ruc, anio) {
  if (!CP_rtnCreActivo_()) return;
  var filas = CP_rtnCre_(ruc, String(anio)), NOM = '🧾 CRE recibidos';
  var h = libro.getSheetByName(NOM) || libro.insertSheet(NOM);
  h.clearContents();
  h.getRange(1, 1, 1, 9).setValues([['Periodo', 'Fecha emisión', 'Comprobante', 'RUC agente', 'Agente de retención', 'Retenido S/', 'Estado', 'Cuenta', 'Facturas']]).setFontWeight('bold');
  if (filas.length) { h.getRange(2, 1, filas.length, 1).setNumberFormat('@'); h.getRange(2, 1, filas.length, 9).setValues(filas); h.getRange(2, 6, filas.length, 1).setNumberFormat('#,##0.00'); }
  else h.getRange(2, 1).setValue('Sin CRE recibidos en ' + anio + ' (proyecto Retenciones). «Retenciones del mes» queda en 0 salvo lo que escriba a mano.');
  h.setFrozenRows(1);
  var hl = libro.getSheetByName(CP_LIQ_H_.LIQ), I = CP_liqIdx_();
  if (!hl || !I.ret) return;
  var rg = hl.getRange(CP_LIQ_F0_, I.ret, 12, 1), vals = rg.getValues(), forms = rg.getFormulas(), out = [], toco = false;
  for (var i = 0; i < 12; i++) {
    var per = anio + ('0' + (i + 1)).slice(-2);
    var f = "=SUMIFS('" + NOM + "'!$F:$F,'" + NOM + "'!$A:$A,\"" + per + "\",'" + NOM + "'!$H:$H,\"SI\")";
    var escrito = !forms[i][0] && vals[i][0] !== '' && vals[i][0] !== 0;   // número puesto a mano: se respeta
    out.push([escrito ? vals[i][0] : f]);
    if (!escrito && forms[i][0] !== f) toco = true;
  }
  if (toco) rg.setValues(out);
}

/* ============================================================ menú */

function CP_menuRetencion() {
  var ui = SpreadsheetApp.getUi(), anio = CP_anioPanel_();
  var r = CP_tareaRetencion_({ anio: anio });
  var hoja = CP_ss_().getSheetByName(CP_RTN_.HOJA);
  if (hoja && !r.faltan) CP_ss_().setActiveSheet(hoja);
  ui.alert('🧾 Retención 3% · ' + anio, (r.faltan ? '⏳ Libros puestos al día: ' + r.libros + '. Faltan ' + r.faltan + ': vuelva a usar el menú en un momento.' :
    '✅ Listo. Vea la pestaña «🧾 Retención 3%» y la columna «🧾 Retención 3%» de cada libro.') + '\n\n' + r.padrones +
    (r.errores && r.errores.length ? '\n\n⚠️ ' + r.errores.join('\n') : ''), ui.ButtonSet.OK);
}

function CP_menuRetencionOnOff() {
  var ui = SpreadsheetApp.getUi(), on = CP_rtnActivo_();
  if (ui.alert('🧾 Retención 3%', 'Ahora está ' + (on ? '🟢 ENCENDIDA' : '⚪ APAGADA') + '.\n¿' + (on ? 'Apagarla (las columnas quedan vacías al rehacer los libros)' : 'Encenderla') + '?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  CP_props_().setProperty('CP_RETENCION', on ? 'no' : 'si');
  ui.alert('Listo: ' + (on ? '⚪ apagada.' : '🟢 encendida. Use «🧾 Actualizar» para llenar los libros.'));
}
