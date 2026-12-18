/**
 * 🏦 Bancos · Grupo — BK_Grupos.js: grupos de empresas a elección (opcional) y tipo de cambio de cierre.
 *   👥 Grupos      → una fila por empresa y una columna por grupo: arriba se escribe el nombre del grupo (celda amarilla)
 *                    y se marcan ☑ las empresas que van en él. Cada grupo aparece como «👥 Nombre» en el filtro Empresa del
 *                    🏠 Panel, del 🏢 General y de 🔎 Movimientos: junta todas las cuentas y bancos de esas empresas.
 *                    Apagar: ⚙️ Config → grupos = NO. Quitar un grupo: borrar su nombre (las marcas se pueden volver a usar).
 *   💱 Tipo de cambio de cierre → para sumar los saldos en dólares con los de soles (total en S/) se usa el tipo de cambio
 *                    SBS del último día hábil de cada mes, que publica el BCRP (compra o venta, ⚙️ Config → tcCierre).
 *                    Se guarda en el proyecto (no cambia una vez cerrado el mes) y se puede corregir a mano (menú 💱).
 * Si algo de esto falla, las pestañas se hacen igual, sin grupos o sin el total en soles.
 */
var BK_GRU_N_ = 6;            // columnas de grupo que se ofrecen
var BK_GRU_F_ = 4;            // fila de los nombres de grupo (debajo van las empresas)

/* ------------------------------------------------------------ 👥 Grupos */

function BK_menuGrupos() {
  var h = BK_hojaGrupos_(true);
  BK_ss_().setActiveSheet(h);
  SpreadsheetApp.getActiveSpreadsheet().toast('Escriba el nombre del grupo en amarillo y marque sus empresas. Luego 🔄 Rehacer pestañas.', '👥 Grupos', 8);
}

/** Crea (o pone al día con las empresas de hoy) la pestaña 👥 Grupos, sin perder las marcas ni los nombres. */
function BK_hojaGrupos_(crear) {
  var ss = BK_ss_(), h = ss.getSheetByName(BK_.H_GRU);
  if (!h && !crear) return null;
  var antes = BK_leerGrupos_(h), emps = BK_empresas_();
  if (h && !crear) {   // al rehacer: solo si cambió la lista de empresas
    var hoy = emps.map(function (e) { return e.ruc; }).sort().join(','), tab = Object.keys(antes.marcas).sort().join(',');
    if (hoy === tab) return h;
  }
  if (!h) h = ss.insertSheet(BK_.H_GRU);
  var NC = 2 + BK_GRU_N_;
  h.getRange(1, 1, Math.max(h.getMaxRows(), 1), Math.max(h.getMaxColumns(), NC)).breakApart().clearDataValidations();
  h.clear();
  BK_banda_(h, 1, NC, '👥 Grupos de empresas — elija qué empresas van juntas (opcional)');
  h.getRange(2, 1, 1, NC).merge().setWrap(true).setFontColor('#4b5563').setFontSize(9).setValue(
    '1) Escriba el nombre del grupo en una celda amarilla.  2) Marque ☑ las empresas de ese grupo.  3) Menú 🏦 Bancos → 🔄 Rehacer pestañas. ' +
    'El grupo sale como «👥 Nombre» en el filtro Empresa del 🏠 Panel, del 🏢 General y de 🔎 Movimientos, con su total. ' +
    'Una empresa puede estar en varios grupos. Quitar un grupo: borre su nombre. Apagar todo: ⚙️ Config → grupos = NO.');
  h.setRowHeight(2, 46);
  var nombres = [];
  for (var g = 0; g < BK_GRU_N_; g++) nombres.push(antes.nombres[g] || '');
  h.getRange(3, 3, 1, BK_GRU_N_).merge().setValue('Nombre de cada grupo ↓').setFontColor('#6b7280').setFontSize(9).setHorizontalAlignment('center');
  h.getRange(BK_GRU_F_, 1, 1, 2).setValues([['Empresa', 'RUC']]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff');
  h.getRange(BK_GRU_F_, 3, 1, BK_GRU_N_).setValues([nombres]).setBackground('#fff7c2').setFontWeight('bold').setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, false, '#e0b400', SpreadsheetApp.BorderStyle.SOLID);
  if (emps.length) {
    var filas = emps.map(function (e) {
      var m = antes.marcas[e.ruc] || [];
      var f = [e.nombre + (e.activo ? '' : ' (inactiva)'), e.ruc];
      for (var g = 0; g < BK_GRU_N_; g++) f.push(m[g] === true);
      return f;
    });
    h.getRange(BK_GRU_F_ + 1, 2, filas.length, 1).setNumberFormat('@');
    h.getRange(BK_GRU_F_ + 1, 3, filas.length, BK_GRU_N_).insertCheckboxes().setHorizontalAlignment('center');   // (las deja en falso)
    h.getRange(BK_GRU_F_ + 1, 1, filas.length, NC).setValues(filas);                                              // y luego las marcas de antes
    h.getRange(BK_GRU_F_ + 1, 1, filas.length, NC).setBorder(true, true, true, true, true, true, BK_.C.borde, SpreadsheetApp.BorderStyle.SOLID);
    h.getRange(BK_GRU_F_ + 1, 1, filas.length, 1).setFontWeight('bold').setFontColor(BK_.C.tinta);
  } else {
    h.getRange(BK_GRU_F_ + 1, 1, 1, NC).merge().setValue('No hay empresas instaladas en la hoja.').setFontStyle('italic').setFontColor('#6b7280');
  }
  h.setColumnWidth(1, 260); h.setColumnWidth(2, 110);
  for (var k = 3; k <= NC; k++) h.setColumnWidth(k, 120);
  h.setFrozenRows(BK_GRU_F_);
  h.setHiddenGridlines(true);
  return h;
}

/** Lo marcado hoy en la pestaña: {nombres: [..], marcas: {ruc: [true, false, ..]}} (vacío si no existe). */
function BK_leerGrupos_(h) {
  var out = { nombres: [], marcas: {} };
  if (!h || h.getLastRow() < BK_GRU_F_) return out;
  var nc = Math.max(Math.min(h.getLastColumn(), 2 + 30), 2 + BK_GRU_N_);
  out.nombres = h.getRange(BK_GRU_F_, 3, 1, nc - 2).getValues()[0].map(function (x) { return String(x || '').trim(); });
  if (h.getLastRow() > BK_GRU_F_) {
    h.getRange(BK_GRU_F_ + 1, 1, h.getLastRow() - BK_GRU_F_, nc).getValues().forEach(function (f) {
      var ruc = String(f[1] || '').replace(/\D/g, '');
      if (ruc) out.marcas[ruc] = f.slice(2).map(function (x) { return x === true; });
    });
  }
  return out;
}

/** [{nombre, etiqueta: '👥 Nombre', rucs: [..]}] — solo grupos con nombre y al menos una empresa. [] si está apagado. */
function BK_grupos_() {
  try {
    if (!BK_si_(BK_cfg_().grupos)) return [];
    var L = BK_leerGrupos_(BK_ss_().getSheetByName(BK_.H_GRU)), out = [], vistos = {};
    L.nombres.forEach(function (n, g) {
      if (!n || vistos[n]) return;
      var rucs = Object.keys(L.marcas).filter(function (r) { return L.marcas[r][g]; });
      if (rucs.length) { vistos[n] = 1; out.push({ nombre: n, etiqueta: '👥 ' + n, rucs: rucs }); }
    });
    return out;
  } catch (e) { console.warn('grupos: ' + e.message); return []; }
}

/** Lista para el filtro Empresa: Todas, los 👥 grupos y cada empresa. */
function BK_opcionesEmpresa_(grupos) {
  return ['Todas'].concat((grupos || []).map(function (g) { return g.etiqueta; })).concat(BK_empresas_().map(function (e) { return e.nombre; }));
}

/** ¿Entra este archivo o movimiento con el filtro Empresa elegido (Todas, una empresa o un 👥 grupo)? */
function BK_filtroEmpresa_(sel, grupos) {
  sel = String(sel || 'Todas');
  if (sel === 'Todas') return function () { return true; };
  var g = (grupos || []).filter(function (x) { return x.etiqueta === sel; })[0];
  if (g) { var s = {}; g.rucs.forEach(function (r) { s[r] = 1; }); return function (a) { return !!s[String(a.empresa_ruc || '')]; }; }
  return function (a) { return a.empresa === sel; };
}

/* ------------------------------------------------------------ 💱 tipo de cambio SBS de cierre de mes (BCRP) */

var BK_TC_MES_ = { ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, SEP: 9, OCT: 10, NOV: 11, DIC: 12 };

/** 'compra' | 'venta' | '' (apagado) según ⚙️ Config → tcCierre. */
function BK_tcTipo_() {
  var t = String(BK_cfg_().tcCierre || '').trim().toLowerCase();
  return t === 'venta' ? 'venta' : t === 'compra' ? 'compra' : '';
}

function BK_tcGuardado_() {
  try { return JSON.parse(BK_props_().getProperty('BK_TC') || '{}'); } catch (e) { return {}; }
}

/**
 * {'AAAAMM': {c: compra, v: venta, dia, de: 'BCRP' | 'a mano'}} para los años pedidos.
 * Pide al BCRP solo lo que falta (o el mes en curso, a lo más cada 6 horas). Si el BCRP no responde, sigue con lo que hay.
 */
function BK_tcCierre_(anios) {
  var tc = BK_tcGuardado_(), hoy = Utilities.formatDate(new Date(), BK_.ZONA, 'yyyyMM'), cambio = false, cache = CacheService.getScriptCache();
  (anios || []).forEach(function (y) {
    y = String(y);
    if (!/^\d{4}$/.test(y) || y > hoy.slice(0, 4)) return;
    var falta = false;
    for (var m = 1; m <= 12; m++) {
      var k = y + ('0' + m).slice(-2);
      if (k > hoy) break;
      if (!tc[k] || (!tc[k].final && tc[k].de !== 'a mano')) falta = true;   // el mes en curso (o pedido en curso) se pide otra vez
    }
    if (!falta || BK_EN_ONEDIT_ || cache.get('BK_TC_' + y)) return;
    try {
      var nuevos = BK_tcBcrp_(y);
      Object.keys(nuevos).forEach(function (k) { if (!tc[k] || tc[k].de !== 'a mano') { tc[k] = nuevos[k]; cambio = true; } });
      cache.put('BK_TC_' + y, '1', 6 * 3600);
    } catch (e) {
      BK_log_('💱 Tipo de cambio', 'El BCRP no respondió (' + String(e.message).slice(0, 120) + '). Se vuelve a intentar en una hora.');
      cache.put('BK_TC_' + y, '1', 3600);
    }
  });
  if (cambio) BK_props_().setProperty('BK_TC', JSON.stringify(tc));
  return tc;
}

/** Tipo de cambio SBS (compra y venta) del último día hábil de cada mes del año, desde la API pública del BCRP. */
function BK_tcBcrp_(anio) {
  var url = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04639PD-PD04640PD/json/' + anio + '-01-01/' + anio + '-12-31';
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode());
  var d = JSON.parse(r.getContentText()), out = {};
  (d.periods || []).forEach(function (p) {
    var m = String(p.name || '').match(/^(\d{1,2})\.([A-Za-z]{3})\.(\d{2})$/), v = p.values || [];
    var mes = m && BK_TC_MES_[m[2].toUpperCase()], c = Number(v[0]), ve = Number(v[1]);
    if (!mes || !(c > 0) || !(ve > 0)) return;            // «n.d.» = feriado o día que aún no llega
    var k = '20' + m[3] + ('0' + mes).slice(-2), dia = Number(m[1]);
    if (!out[k] || dia >= out[k].dia) out[k] = { c: c, v: ve, dia: dia, de: 'BCRP' };
  });
  var hoy = Utilities.formatDate(new Date(), BK_.ZONA, 'yyyyMM');
  Object.keys(out).forEach(function (k) { out[k].final = k < hoy; });   // un mes ya pasado no cambia más
  if (!Object.keys(out).length) throw new Error('sin datos');
  return out;
}

/** Tipo de cambio a usar en un mes ('AAAAMM'), o null si no hay. */
function BK_tcDe_(tc, k, tipo) {
  var x = tc && tc[k];
  if (!x) return null;
  var v = tipo === 'venta' ? x.v : x.c;
  return v > 0 ? Number(v) : null;
}

/** Menú 💱: ver los tipos de cambio usados y corregir uno a mano (o volver al del BCRP). */
function BK_menuTC() {
  var ui = SpreadsheetApp.getUi(), tipo = BK_tcTipo_();
  if (!tipo) { ui.alert('💱 Tipo de cambio', 'Está apagado (⚙️ Config → tcCierre = NO): los saldos en dólares no se convierten a soles.', ui.ButtonSet.OK); return; }
  var anio = String(new Date().getFullYear()), tc = BK_tcCierre_([Number(anio) - 1, anio]);
  var lista = Object.keys(tc).sort().reverse().slice(0, 14).map(function (k) {
    var x = tc[k];
    return BK_.MES[Number(k.slice(4)) - 1] + ' ' + k.slice(0, 4) + ': compra ' + x.c + ' · venta ' + x.v + (x.de === 'a mano' ? ' (a mano)' : x.dia ? ' (día ' + x.dia + ')' : '');
  }).join('\n');
  var r = ui.prompt('💱 Tipo de cambio SBS de cierre (se usa el de ' + tipo + ')',
    (lista || 'Aún no hay tipos de cambio guardados.') + '\n\nPara corregir uno escriba: AAAA-MM compra venta (ej. 2026-03 3.701 3.712).\n' +
    'Para volver al del BCRP: AAAA-MM borrar.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = String(r.getResponseText() || '').trim(), m = t.match(/^(\d{4})-(\d{1,2})\s+(borrar|[\d.]+\s+[\d.]+)$/i);
  if (!m) { if (t) ui.alert('No entendí «' + t + '». Use: 2026-03 3.701 3.712'); return; }
  var k = m[1] + ('0' + m[2]).slice(-2), todo = BK_tcGuardado_();
  if (/borrar/i.test(m[3])) { delete todo[k]; CacheService.getScriptCache().remove('BK_TC_' + m[1]); }
  else {
    var n = m[3].split(/\s+/).map(Number);
    if (!(n[0] > 0 && n[0] < 100 && n[1] > 0 && n[1] < 100)) { ui.alert('Tipo de cambio raro: ' + m[3]); return; }
    todo[k] = { c: n[0], v: n[1], de: 'a mano' };
  }
  BK_props_().setProperty('BK_TC', JSON.stringify(todo));
  BK_log_('💱 Tipo de cambio', k + (todo[k] ? ' corregido a mano' : ' vuelve al del BCRP'));
  BK_rehacer_();
  ui.alert('✅ Listo. Las pestañas se rehicieron con ese tipo de cambio.');
}
