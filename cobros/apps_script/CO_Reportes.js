/**
 * 💰 Cobros · Grupo — CO_Reportes.js: los reportes, en datos (sin dibujar). Los usan la ventana, el PDF, el Excel y Telegram,
 * así todos dan los mismos números. Se prueba con cobros/pruebas/probar_motor.js.
 *   por factura: la factura, cada cobro debajo y su saldo · por cliente: bloques (facturas, notas, detracciones, depósitos)
 *   por empresa: ventas, cobrado, por cobrar y vencido por cliente
 */
var CO_MOVTIPO_ = { 'N/C': 'Nota de crédito', 'N/D': 'Nota de débito', 'Retención': 'Retención', 'Detracción': 'Detracción', 'Otro descuento': 'Otro descuento', 'Devolución': 'Devolución' };

function CO_rCv_(x, f, mo, tc0) { if (x == null) return null; var tc = f.tc > 1 ? f.tc : tc0; return f.mo === mo ? CO_r2_(x) : CO_r2_(mo === 'PEN' ? x * tc : x / tc); }

/** Todo lo que bajó una factura, en orden de fecha: notas, retención y detracción (de Cobranzas) y los cobros de aquí. */
function CO_rMovs_(R, f) {
  var l = [], su = { nc: 0, ret: 0, det: 0, ot: 0 }, C = { 'N/C': ['nc', 1], 'N/D': ['nc', -1], 'Retención': ['ret', 1], 'Detracción': ['det', 1], 'Otro descuento': ['ot', 1] };
  (f.mv || []).forEach(function (m) { var c = C[m.q]; if (!c) return; su[c[0]] += c[1] * m.m; l.push({ q: CO_MOVTIPO_[m.q], f: m.f, op: m.o || '', m: CO_r2_(c[1] * m.m) }); });
  [['nc', 'Nota de crédito'], ['ret', 'Retención'], ['det', 'Detracción'], ['ot', 'Otro descuento']].forEach(function (x) { var d = CO_r2_((f[x[0]] || 0) - su[x[0]]); if (Math.abs(d) > 0.01) l.push({ q: x[1], f: '', op: '', m: d }); });
  (R.porFac[f.k] || []).forEach(function (a) {
    var d = R.P[a.d] || {}, caja = d.caja;
    l.push({ q: caja ? d.b : 'Depósito', f: d.f || '', op: caja ? d.op : ((d.b || '') + ' ' + CO_op_(d.op)).trim(), m: a.m, d: a.d, nota: d.perdido ? 'Este depósito ya no está en Bancos: revisar' : '' });
  });
  return l.sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; });
}

/** q = {c cliente, e empresa, ver ''|sal|ven|can, desde, hasta (emisión)} */
function CO_rFacturas_(R, q) {
  return R.D.facs.filter(function (f) {
    return (!q.c || f.c === q.c) && (!q.e || f.e === q.e) && (!q.desde || f.f >= q.desde) && (!q.hasta || f.f <= q.hasta) &&
      (!q.ver || (q.ver === 'can' ? f.sal <= 0 : q.ver === 'ven' ? f.dv > 0 : f.sal > 0));
  }).sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : a.doc < b.doc ? -1 : 1; });
}
function CO_rCuenta_(R, q) {   // dinero a cuenta (sin factura)
  if (q.ver && q.ver !== 'sal') return [];
  var l = [];
  R.D.apls.forEach(function (a) { var d = R.P[a.d]; if (!a.k && d && (!q.c || a.c === q.c) && (!q.e || d.e === q.e)) l.push({ a: a, d: d }); });
  return l;
}
function CO_rNombres_(R) { var n = {}; R.D.facs.forEach(function (f) { if (!n[f.c]) n[f.c] = f.cn || f.c; }); (R.D.avisos || []).forEach(function (a) { if (a.c && !n[a.c]) n[a.c] = a.cn || a.c; }); return n; }
function CO_rSuma_(l, ms) { var o = {}; ms.forEach(function (m) { o[m] = [0, 1, 2].map(function (i) { return CO_r2_(l.reduce(function (s, v) { return s + (v[m][i] || 0); }, 0)); }); }); return o; }

/** → {ms:[monedas], cl:[{c, cn, tot, facs:[{k, doc, f, v, en, tc, gl, mo, st, et, ini, movs:[{q,f,op,v,nota}], tot, ult, pdf}], cta:[{f, op, v, q}]}], tot} */
function CO_rPorFactura_(R, q) {
  var ms = q.mon ? [q.mon] : ['PEN', 'USD'], tc0 = R.D.tc || 3.4, N = CO_rNombres_(R), P = {};
  var V = function (f, a, b, c) { var o = {}; ms.forEach(function (m) { o[m] = [a, b, c].map(function (x) { return CO_rCv_(x, f, m, tc0); }); }); return o; };
  var de = function (c) { return P[c] = P[c] || { c: c, cn: N[c] || c, facs: [], cta: [] }; };
  CO_rFacturas_(R, q).forEach(function (f) {
    var s = f.t, mv = CO_rMovs_(R, f).map(function (m) { s = CO_r2_(s - m.m); return { q: m.q, f: m.f, op: m.op, d: m.d, nota: m.nota, v: V(f, null, m.m, s) }; });
    de(f.c).facs.push({ k: f.k, doc: f.doc, f: f.f, v: f.v, en: f.en, tc: f.tc > 1 ? f.tc : '', gl: f.gl || '', mo: f.mo, st: f.st, et: f.et, pdf: f.pdf || '', ini: V(f, f.t, null, f.t), movs: mv, tot: V(f, f.t, CO_r2_(f.t - f.sal), f.sal), ult: mv.length && f.sal <= 0 ? mv[mv.length - 1].f : '' });
  });
  CO_rCuenta_(R, q).forEach(function (x) { de(x.a.c).cta.push({ f: x.d.f, en: x.d.en, q: x.d.caja ? x.d.b : 'Depósito', op: x.d.caja ? x.d.op : (x.d.b + ' ' + CO_op_(x.d.op)).trim(), mo: x.d.mo, v: V({ mo: x.d.mo, tc: 0 }, null, x.a.md, -x.a.md) }); });
  var cl = Object.keys(P).map(function (c) { var x = P[c]; x.tot = CO_rSuma_(x.facs.map(function (f) { return f.tot; }).concat(x.cta.map(function (y) { return y.v; })), ms); return x; })
    .sort(function (a, b) { return a.cn < b.cn ? -1 : 1; });
  return { ms: ms, cl: cl, tot: CO_rSuma_(cl.map(function (x) { return x.tot; }), ms) };
}

/** → [{c, cn, e, en, mo, gs:[{g, n, tot, l:[{f, d, k, m}]}], sal}] */
function CO_rPorCliente_(R, q) {
  var G = [['Factura', 'Facturas'], ['Nota de débito', 'Notas de débito'], ['Nota de crédito', 'Notas de crédito'], ['Retención', 'Retenciones'], ['Detracción', 'Detracciones'], ['Depósito', 'Depósitos'], ['Efectivo', 'Efectivo'], ['Cobrada antes', 'Cobradas antes'], ['Otro descuento', 'Otros descuentos']];
  var tc0 = R.D.tc || 3.4, N = CO_rNombres_(R), P = {};
  var pone = function (c, e, en, mo, x) { var k = c + '|' + e + '|' + mo; (P[k] = P[k] || { c: c, cn: N[c] || c, e: e, en: en, mo: mo, l: [] }).l.push(x); };
  var nt = function (x, f, mo) { return f.mo === mo ? '' : ' (' + CO_sim_(f.mo) + ' ' + CO_fm_(x) + ' a ' + (f.tc > 1 ? f.tc : tc0) + ')'; };
  CO_rFacturas_(R, q).forEach(function (f) {
    var mo = q.mon || f.mo;
    pone(f.c, f.e, f.en, mo, { g: 'Factura', f: f.f, d: f.doc, k: (f.v ? 'Vence ' + CO_ff_(f.v) : '') + nt(f.t, f, mo), m: CO_rCv_(f.t, f, mo, tc0) });
    CO_rMovs_(R, f).forEach(function (m) { pone(f.c, f.e, f.en, mo, { g: m.q, f: m.f, d: m.op || m.q, k: 'Para ' + f.doc + nt(m.m, f, mo), m: CO_rCv_(m.m, f, mo, tc0) }); });
  });
  CO_rCuenta_(R, q).forEach(function (x) { var f = { mo: x.d.mo, tc: 0 }, mo = q.mon || f.mo; pone(x.a.c, x.d.e, x.d.en, mo, { g: x.d.caja ? x.d.b : 'Depósito', f: x.d.f, d: x.d.caja ? x.d.op : (x.d.b + ' ' + CO_op_(x.d.op)).trim(), k: 'A cuenta, sin factura' + nt(x.a.md, f, mo), m: CO_rCv_(x.a.md, f, mo, tc0) }); });
  return Object.keys(P).map(function (k) {
    var b = P[k], sal = 0;
    b.gs = G.map(function (g) {
      var l = b.l.filter(function (x) { return x.g === g[0]; }).sort(function (a, c) { return a.f < c.f ? -1 : a.f > c.f ? 1 : 0; });
      var t = CO_r2_(l.reduce(function (s, x) { return s + x.m; }, 0)); sal += g[0] === 'Factura' ? t : -t;
      return { g: g[1], n: l.length, tot: g[0] === 'Nota de débito' ? -t : t, resta: g[0] !== 'Factura' && g[0] !== 'Nota de débito', l: g[0] === 'Nota de débito' ? l.map(function (x) { return { f: x.f, d: x.d, k: x.k, m: -x.m }; }) : l };
    }).filter(function (g) { return g.n; });
    b.sal = CO_r2_(sal); if (Math.abs(b.sal) <= CO_TOL_) b.sal = 0; delete b.l; return b;
  }).sort(function (a, b) { return a.cn < b.cn ? -1 : a.cn > b.cn ? 1 : a.en + a.mo < b.en + b.mo ? -1 : 1; });
}

/** → [{e, en, mo, t:[ventas, cobrado, por cobrar, vencido], cl:[{cn, t}]}] */
function CO_rPorEmpresa_(R, q) {
  var P = {};
  CO_rFacturas_(R, { e: q.e, desde: q.desde, hasta: q.hasta }).forEach(function (f) {
    var k = f.en + '|' + f.e + '|' + f.mo, x = P[k] = P[k] || { e: f.e, en: f.en, mo: f.mo, t: [0, 0, 0, 0], c: {} }, y = x.c[f.c] = x.c[f.c] || { c: f.c, cn: f.cn || f.c, t: [0, 0, 0, 0] };
    [f.t, CO_r2_(f.t - f.sal), f.sal, f.dv ? f.sal : 0].forEach(function (v, i) { x.t[i] = CO_r2_(x.t[i] + v); y.t[i] = CO_r2_(y.t[i] + v); });
  });
  return Object.keys(P).sort().map(function (k) { var x = P[k]; x.cl = Object.keys(x.c).map(function (c) { return x.c[c]; }).sort(function (a, b) { return b.t[2] - a.t[2] || b.t[0] - a.t[0]; }); delete x.c; return x; });
}

/** Totales de arriba, por moneda: {PEN:{pc, ve, co, li, nl}, USD:…} (co = cobrado confirmado; li = depósitos por aplicar). */
function CO_rTotales_(R, e) {
  var o = { PEN: { pc: 0, ve: 0, co: 0, li: 0, nl: 0 }, USD: { pc: 0, ve: 0, co: 0, li: 0, nl: 0 } };
  R.D.facs.forEach(function (f) { if (e && f.e !== e) return; var x = o[f.mo]; if (!x) return; if (f.sal > 0) x.pc += f.sal; if (f.dv) x.ve += f.sal; x.co += f.pag; });
  R.D.deps.forEach(function (d) { if (e && d.e !== e) return; var x = o[d.mo]; if (!x || d.no || R.porDep[d.k]) return; x.li += d.m; x.nl++; });
  ['PEN', 'USD'].forEach(function (m) { ['pc', 've', 'co', 'li'].forEach(function (c) { o[m][c] = CO_r2_(o[m][c]); }); });
  return o;
}
