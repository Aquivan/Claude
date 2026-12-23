/**
 * 💰 Cobros · Grupo — CO_Datos.js: dónde se guarda (pestañas ocultas) y la historia para deshacer.
 *   _Fac facturas y _Dep depósitos (copia de Cobranzas y Bancos, se rehace al actualizar) · _Apl qué depósito pagó qué factura ·
 *   _Avi vouchers, avisos y efectivo · _Rgl quién deposita por cada cliente · _His lo que se hizo, para deshacer.
 * Cada fila: identificador | datos. Nada se escribe en Cobranzas ni en Bancos.
 */
function CO_hojaT_(n) {
  var ss = CO_ss_(), h = ss.getSheetByName(n);
  if (!h) { h = ss.insertSheet(n); h.getRange(1, 1, h.getMaxRows(), 2).setNumberFormat('@'); h.getRange(1, 1, 1, 2).setValues([['id', 'datos']]).setFontWeight('bold'); h.hideSheet(); }
  return h;
}
function CO_leerT_(n) {
  var h = CO_ss_().getSheetByName(n); if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().filter(function (f) { return f[1]; }).map(function (f) { return JSON.parse(f[1]); });
}
/** Escribe toda la tabla (primero lo nuevo encima y después borra lo que sobra: si se corta, no se pierde nada). */
function CO_escribirT_(n, l, clave) {
  var h = CO_hojaT_(n), antes = h.getLastRow() - 1, v = l.map(function (o) { return [String(o[clave || 'id']), JSON.stringify(o)]; });
  if (v.length > h.getMaxRows() - 1) h.insertRowsAfter(h.getMaxRows(), v.length - h.getMaxRows() + 1);
  if (v.length) h.getRange(2, 1, v.length, 2).setNumberFormat('@').setValues(v);
  if (antes > v.length) h.getRange(2 + v.length, 1, antes - v.length, 2).clearContent();
}
function CO_agregarT_(n, l) {
  if (!l.length) return; var h = CO_hojaT_(n), i = h.getLastRow() + 1;
  if (i + l.length - 1 > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), i + l.length - 1 - h.getMaxRows());
  h.getRange(i, 1, l.length, 2).setNumberFormat('@').setValues(l.map(function (o) { return [String(o.id), JSON.stringify(o)]; }));
}
function CO_id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

/** Todo lo guardado, listo para el motor. */
function CO_datos_() {
  var deps = CO_leerT_(CO_.T_DEP), extra = {};
  deps = deps.filter(function (d) { if (d.k !== '#INFO') return true; extra = d; return false; });
  return { hoy: CO_hoy_(), facs: CO_leerT_(CO_.T_FAC), deps: deps, apls: CO_leerT_(CO_.T_APL), avisos: CO_leerT_(CO_.T_AVI), reglas: CO_leerT_(CO_.T_RGL), cobertura: extra.cob || {}, tc: extra.tc || 3.4, cuando: extra.cuando || '' };
}
function CO_estado_() { var R = CO_mCalcular_(CO_datos_()); CO_mSugerir_(R); return R; }

function CO_conLock_(f) {
  var k = LockService.getScriptLock();
  if (!k.tryLock(25000)) throw new Error('Otra persona está guardando en este momento. Intente otra vez en unos segundos.');
  try { var r = f(); SpreadsheetApp.flush(); return r; } finally { k.releaseLock(); }
}

/** cambios = {_Apl:{mas:[…], menos:[…objetos]}, …}. Guarda y deja la historia para deshacer. */
function CO_guardar_(cambios, que, quien) {
  var lote = CO_id_(), his = [], cuando = CO_ahora_();
  Object.keys(cambios).forEach(function (t) {
    var c = cambios[t], mas = c.mas || [], menos = c.menos || [];
    mas.forEach(function (o) { o.id = o.id || CO_id_(); if (t === CO_.T_APL) { o.lote = lote; o.quien = quien; o.cuando = cuando; } his.push({ id: lote, op: '+', t: t, o: o }); });
    menos.forEach(function (o) { his.push({ id: lote, op: '-', t: t, o: o }); });
    if (menos.length) { var fuera = {}; menos.forEach(function (o) { fuera[o.id] = 1; }); CO_escribirT_(t, CO_leerT_(t).filter(function (o) { return !fuera[o.id]; }).concat(mas)); }
    else CO_agregarT_(t, mas);
  });
  if (his.length) { his[0].que = que; his[0].quien = quien; his[0].cuando = cuando; CO_agregarT_(CO_.T_HIS, his); }
  var h = CO_ss_().getSheetByName(CO_.T_HIS); if (h && h.getLastRow() > 6000) CO_escribirT_(CO_.T_HIS, CO_leerT_(CO_.T_HIS).slice(-4000));
  CO_log_(que.split(':')[0], que, quien);
  return lote;
}
function CO_ultimoLote_() {
  var l = CO_leerT_(CO_.T_HIS); if (!l.length) return null;
  var id = l[l.length - 1].id, x = l.filter(function (o) { return o.id === id; }), c = x[0];
  return { id: id, que: c.que || '', quien: c.quien || '', cuando: c.cuando || '', l: x, todo: l };
}
function CO_deshacer_(quien) {
  return CO_conLock_(function () {
    var u = CO_ultimoLote_(); if (!u) return { ok: false, error: 'No hay nada que deshacer.' };
    var porT = {};
    u.l.forEach(function (x) { (porT[x.t] = porT[x.t] || { mas: [], fuera: {} }); if (x.op === '+') porT[x.t].fuera[x.o.id] = 1; else porT[x.t].mas.push(x.o); });
    Object.keys(porT).forEach(function (t) { CO_escribirT_(t, CO_leerT_(t).filter(function (o) { return !porT[t].fuera[o.id]; }).concat(porT[t].mas)); });
    CO_escribirT_(CO_.T_HIS, u.todo.filter(function (o) { return o.id !== u.id; }));
    CO_log_('Deshacer', u.que, quien);
    return { ok: true, msg: 'Se deshizo: ' + u.que };
  });
}
