/**
 * 💰 Cobros · Grupo — CO_Tg.js: lo que responde el bot de Telegram (cobranzas/telegram/TG_Cobros.js solo pasa el pedido).
 * Entra {a:{x:acción,…}} o {txt:'lo escrito'} y sale {html, b:[[{t:texto, a:acción}]], espera, arch}. Las mismas reglas y los
 * mismos números que la hoja y la ventana. WhatsApp podrá usar esto mismo (etapa 2).
 */
var CO_TGMENU_ = [{ t: 'Menú de Cobros', a: { x: 'menu' } }];
function CO_tgMem_(chat, v) { var c = CacheService.getScriptCache(), k = 'co_tg_' + chat; if (v === undefined) { var s = c.get(k); return s ? JSON.parse(s) : {}; } if (v) c.put(k, JSON.stringify(v), CO_.TTL); else c.remove(k); return v; }
function CO_tgM_(mo, x) { return CO_sim_(mo) + ' ' + CO_fm_(x); }

function CO_tg_(o) {
  if (!CO_si_(CO_cfg_().telegram)) return { ok: true, html: 'Cobros por Telegram está apagado (⚙️ Config → telegram, en la hoja de Cobros).', b: [] };
  var ch = String(o.chat || ''), quien = 'Telegram · ' + String(o.quien || ch).slice(0, 40), r = o.a ? CO_tgHacer_(ch, quien, o.a) : CO_tgTexto_(ch, quien, String(o.txt || '').trim());
  if (r) r.ok = true; return r || { ok: true, paso: true };
}

function CO_tgMenu_() {
  var R = CO_estado_(), T = CO_rTotales_(R, ''), h = '<b>Cobros</b>\n';
  ['PEN', 'USD'].forEach(function (m) { if (T[m].pc || T[m].nl) h += '\nPor cobrar: <b>' + CO_tgM_(m, T[m].pc) + '</b>\nDe eso, vencido: ' + CO_tgM_(m, T[m].ve) + '\nDepósitos por aplicar: ' + T[m].nl + ' (' + CO_tgM_(m, T[m].li) + ')\n'; });
  var no = R.D.avisos.filter(function (a) { return a.st === 'no'; }).length; if (no) h += '\n⚠️ ' + no + (no === 1 ? ' aviso no está' : ' avisos no están') + ' en el banco.\n';
  var u = CO_enlace_('Telegram');
  return { html: h + '\nTambién puede escribir: <b>cuenta</b> y el nombre del cliente, o <b>avisó rosita 640</b>.', b: [[{ t: 'Depósitos por aplicar', a: { x: 'dep' } }], [{ t: 'Quién debe', a: { x: 'deben' } }, { t: 'Avisos', a: { x: 'avisos' } }], [{ t: 'Deshacer lo último', a: { x: 'des' } }].concat(u ? [{ t: 'Abrir la ventana', url: u }] : [])] };
}

/** Un depósito a la vez: el siguiente después de «tras». */
function CO_tgDep_(ch, tras, aviso) {
  var R = CO_estado_(), l = R.D.deps.filter(function (d) { return !R.porDep[d.k] && !d.no; }).sort(function (a, b) { var x = R.sug[a.k] ? 0 : 1, y = R.sug[b.k] ? 0 : 1; return x - y || (a.f < b.f ? -1 : a.f > b.f ? 1 : 0); });
  if (!l.length) { CO_tgMem_(ch, null); return { html: (aviso || '') + 'No queda ningún depósito por aplicar.', b: [CO_TGMENU_] }; }
  var i = 0; l.some(function (d, j) { if (d.k === tras) { i = j + 1; return true; } return false; }); var d = l[i % l.length], s = R.sug[d.k];
  CO_tgMem_(ch, { d: d.k });
  return { espera: true, html: (aviso || '') + '<b>' + CO_tgM_(d.mo, d.m) + '</b> · ' + d.b + ' · ' + CO_ff_(d.f) + '\n' + CO_h_(d.en) + (d.op ? ' · operación ' + CO_h_(d.op) : '') + '\n<i>' + CO_h_(d.g) + '</i>\n\n' +
    (s ? (s.cn ? 'Parece de <b>' + CO_h_(s.cn) + '</b>: ' : '') + CO_h_(s.txt) + '\n' + s.w.map(function (w) { return '• ' + CO_h_(w); }).join('\n') : 'No sé de quién es.') + '\n\nTambién puede escribir la factura (F001-234), «a cuenta» y el cliente, o «no» si no es un cobro.\nQuedan ' + l.length + '.',
    b: (s && (s.l.length || s.caja) ? [[{ t: 'Aceptar', a: { x: 'ok', d: d.k } }]] : []).concat([[{ t: 'Ver otro', a: { x: 'dep', tras: d.k } }, { t: 'No es cobro', a: { x: 'no', d: d.k } }], CO_TGMENU_]) };
}
function CO_tgResp_(ch, r, dk) {
  if (!r.ok) return { espera: !!dk, html: '⚠️ ' + CO_h_(r.error), b: [[{ t: 'Ver otro', a: { x: 'dep', tras: dk || '' } }], CO_TGMENU_] };
  return CO_tgDep_(ch, dk, '✅ ' + CO_h_(r.msg) + (r.det || []).map(function (x) { return '\n' + x.doc + ': ' + CO_tgM_(x.mo, x.m) + (x.sal > 0.1 ? ', falta ' + CO_tgM_(x.mo, x.sal) : ', cobrada'); }).join('') + '\n\n');
}

function CO_tgCuenta_(o) {
  var R = CO_estado_(), q = CO_q_({ t: o.t || 'fac', c: o.c, mon: o.mon, ver: o.ver === undefined ? 'sal' : o.ver }), N = CO_rNombres_(R), h = '<b>' + CO_h_(N[o.c] || o.c) + '</b>\n', pad = function (a, b, w) { a = String(a); b = String(b); var n = (w || 32) - a.length - b.length; return a + new Array(Math.max(2, n + 1)).join(' ') + b; };
  if (q.t === 'fac') {
    var ms = q.mon ? [q.mon] : ['PEN', 'USD'], P = CO_rPorFactura_(R, q).cl[0], n = 0, tot = { PEN: 0, USD: 0 };
    if (P) { P.facs.forEach(function (f) {
      var m = q.mon || f.mo; tot[m] = CO_r2_(tot[m] + f.tot[m][2]); if (++n > 12) return;
      h += '\n<b>' + f.doc + '</b> · ' + f.et + '\n<pre>' + [pad(CO_ff_(f.f).slice(0, 5) + ' Factura', CO_fm_(f.tot[m][0]))].concat(f.movs.map(function (x) { return pad((CO_ff_(x.f).slice(0, 5) + ' ' + x.q).slice(0, 21), '-' + CO_fm_(x.v[m][1])); }), [pad('Saldo ' + CO_sim_(m), CO_fm_(f.tot[m][2]))]).join('\n') + '</pre>';
    }); P.cta.forEach(function (x) { var m = q.mon || x.mo; tot[m] = CO_r2_(tot[m] + x.v[m][2]); h += '\nA cuenta, sin factura: ' + CO_tgM_(m, -x.v[m][2]); }); }
    if (n > 12) h += '\n… y ' + (n - 12) + ' facturas más (están en el PDF).';
    ms.forEach(function (m) { if (tot[m]) h += '\n' + (tot[m] < 0 ? 'A su favor' : 'Debe') + ': <b>' + CO_tgM_(m, Math.abs(tot[m])) + '</b>'; });
    if (!P) h += '\n' + (q.ver === 'sal' ? 'No debe nada.' : 'No tiene facturas.');
  } else CO_rPorCliente_(R, q).forEach(function (c) { h += '\n' + CO_h_(c.en) + ', ' + (c.mo === 'USD' ? 'dólares' : 'soles') + '\n<pre>' + c.gs.map(function (g) { return pad(g.g + ' (' + g.n + ')', (g.resta ? '-' : '') + CO_fm_(g.tot)); }).concat([pad(c.sal < 0 ? 'A su favor' : 'Debe', CO_fm_(Math.abs(c.sal)))]).join('\n') + '</pre>'; });
  var a = function (x) { var y = { x: 'cta', c: o.c, t: q.t, mon: q.mon, ver: q.ver }; Object.keys(x).forEach(function (k) { y[k] = x[k]; }); return y; };
  return { html: h.slice(0, 3900), b: [[{ t: q.t === 'fac' ? 'Ver por cliente' : 'Ver por factura', a: a({ t: q.t === 'fac' ? 'cli' : 'fac' }) }, { t: q.ver === 'sal' ? 'También las cobradas' : 'Solo con saldo', a: a({ ver: q.ver === 'sal' ? '' : 'sal' }) }],
    [{ t: q.mon === '' ? 'Solo soles' : q.mon === 'PEN' ? 'Solo dólares' : 'Las dos monedas', a: a({ mon: { '': 'PEN', PEN: 'USD', USD: '' }[q.mon] }) }], [{ t: 'PDF', a: a({ x: 'pdf' }) }, { t: 'Excel', a: a({ x: 'xls' }) }], CO_TGMENU_] };
}
function CO_tgElegir_(l, a, tit) { return { html: tit, b: l.slice(0, 12).map(function (x) { var y = {}; Object.keys(a).forEach(function (k) { y[k] = a[k]; }); y.c = x.c; return [{ t: String(x.cn).slice(0, 48), a: y }]; }).concat([CO_TGMENU_]) }; }

/** El voucher leído, para confirmar antes de guardar. */
function CO_tgVoucher_(ch, v, aviso) {
  CO_tgMem_(ch, { v: v });
  var T = v.t === 'caja' ? 'Efectivo' : v.t === 'aviso' ? 'Aviso sin voucher' : 'Leí el voucher', falta = !v.c ? 'Escriba el nombre del cliente.' : !(v.m > 0) ? 'Falta el monto. Escríbalo así: monto 640' : !v.f ? 'Falta la fecha. Escríbala así: fecha 25/11/2026' : '';
  return { espera: true, html: (aviso ? CO_h_(aviso) + '\n\n' : '') + '<b>' + T + '</b>\n' + CO_tgM_(v.mo, v.m) + (v.f ? ' · ' + CO_ff_(v.f) : '') + (v.b ? ' · ' + CO_h_(v.b) : '') + (v.op ? ' · operación ' + CO_h_(v.op) : '') + (v.paga ? '\nPaga: ' + CO_h_(v.paga) : '') + '\nCliente: <b>' + CO_h_(v.cn || 'no lo reconozco') + '</b>' + (v.en ? '\nEmpresa: ' + CO_h_(v.en) : '') + '\nFacturas: ' + (v.docs && v.docs.length ? v.docs.join(', ') : 'ninguna, quedaría a cuenta') + (v.avisa ? '\n⚠️ ' + CO_h_(v.avisa) : '') + '\n\n' + (falta || 'Para corregir, escriba el cliente, las facturas (F001-234), «monto 640» o «fecha 25/11/2026».'),
    b: (falta ? [] : [[{ t: v.avisa ? 'Guardar igual' : 'Guardar', a: { x: 'fg' } }]]).concat([[{ t: 'Cancelar', a: { x: 'cancelar' } }], CO_TGMENU_]) };
}

function CO_tgHacer_(ch, quien, a) {
  var r;
  if (a.x === 'dep') return CO_tgDep_(ch, a.tras);
  if (a.x === 'ok') return CO_tgResp_(ch, CO_aplicar_(a.d, { sug: 1 }, quien), a.d);
  if (a.x === 'no') return CO_tgResp_(ch, CO_aplicar_(a.d, { texto: 'no' }, quien), a.d);
  if (a.x === 'cta') { CO_tgMem_(ch, null); return CO_tgCuenta_(a); }
  if (a.x === 'pdf' || a.x === 'xls') { var R = CO_mCalcular_(CO_datos_()), q = CO_q_(a), b = a.x === 'pdf' ? CO_pdf_(R, q) : CO_excel_(R, q); return { html: '', b: [], arch: { b64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType(), nombre: b.getName() } }; }
  if (a.x === 'deben') {
    var R2 = CO_estado_(), s = {}; R2.D.facs.forEach(function (f) { if (f.sal > 0) { var x = s[f.c] = s[f.c] || { c: f.c, cn: f.cn, PEN: 0, USD: 0, v: 0 }; x[f.mo] += f.sal; if (f.dv > x.v) x.v = f.dv; } });
    var l = Object.keys(s).map(function (k) { return s[k]; }).sort(function (x, y) { return (y.PEN + y.USD * R2.D.tc) - (x.PEN + x.USD * R2.D.tc); }); if (!l.length) return { html: 'Nadie debe nada.', b: [CO_TGMENU_] };
    var e = CO_tgElegir_(l.slice(0, 10), { x: 'cta', t: 'fac' }, '<b>Quién debe más</b>\n' + l.slice(0, 10).map(function (x, i) { return '\n' + (i + 1) + '. ' + CO_h_(x.cn) + '\n    <b>' + [x.PEN ? CO_tgM_('PEN', x.PEN) : '', x.USD ? CO_tgM_('USD', x.USD) : ''].filter(String).join(' y ') + '</b>' + (x.v ? ' · vencido hace ' + x.v + ' días' : ''); }).join('') + (l.length > 10 ? '\n\nSon ' + l.length + ' clientes en total.' : '')); e.b.splice(-1, 0, [{ t: 'PDF de todos', a: { x: 'pdf', t: 'fac', res: 1, ver: 'sal' } }, { t: 'Excel de todos', a: { x: 'xls', t: 'fac', res: 1, ver: 'sal' } }]); return e;
  }
  if (a.x === 'avisos') {
    var R3 = CO_estado_(), av = R3.D.avisos.filter(function (x) { return x.st !== 'ok'; }).sort(function (x, y) { return x.f < y.f ? 1 : -1; });
    return { html: av.length ? '<b>Avisos por confirmar</b>\n' + av.slice(0, 15).map(function (x) { return '\n' + (x.st === 'no' ? '⚠️ ' : '• ') + CO_ff_(x.f) + ' ' + CO_h_(x.cn) + ', <b>' + CO_tgM_(x.mo, x.m) + '</b>\n   ' + x.et; }).join('') + (av.length > 15 ? '\n… y ' + (av.length - 15) + ' más.' : '') : 'No hay avisos pendientes.', b: [CO_TGMENU_] };
  }
  if (a.x === 'des') { var u = CO_ultimoLote_(); return u ? { html: 'Lo último fue:\n<b>' + CO_h_(u.que) + '</b>\n' + u.cuando + ' · ' + CO_h_(u.quien) + '\n\n¿Lo deshago?', b: [[{ t: 'Sí, deshacer', a: { x: 'des2', id: u.id } }], CO_TGMENU_] } : { html: 'No hay nada que deshacer.', b: [CO_TGMENU_] }; }
  if (a.x === 'des2') { var u2 = CO_ultimoLote_(); if (!u2 || u2.id !== a.id) return { html: 'Alguien guardó otra cosa después. Vuelva a tocar «Deshacer lo último».', b: [[{ t: 'Deshacer lo último', a: { x: 'des' } }], CO_TGMENU_] }; r = CO_deshacer_(quien); return { html: r.ok ? '✅ ' + CO_h_(r.msg) : '⚠️ ' + CO_h_(r.error), b: [CO_TGMENU_] }; }
  if (a.x === 'foto') {
    var bl = DriveApp.getFileById(a.arch).getBlob(), v = CO_leerVoucher_(Utilities.base64Encode(bl.getBytes()), bl.getContentType()); v.t = 'voucher'; v.archId = a.arch; return CO_tgVoucher_(ch, v);
  }
  if (a.x === 'cli') { var m = CO_tgMem_(ch); if (!m.v) return CO_tgMenu_(); m.v.c = a.c; m.v.fs = []; return CO_tgVoucher_(ch, CO_facturasDe_(CO_estado_(), m.v)); }
  if (a.x === 'fg') {
    var g = CO_tgMem_(ch).v; if (!g) return { html: 'Ese registro ya venció. Mándelo otra vez.', b: [CO_TGMENU_] };
    r = CO_registrar_({ t: g.t, e: g.e, c: g.c, m: g.m, mo: g.mo, f: g.f, b: g.b, op: g.op, fs: g.fs, archId: g.archId, igual: !!g.avisa }, quien); if (r.repetido) { g.avisa = r.error; return CO_tgVoucher_(ch, g); }
    if (r.ok) CO_tgMem_(ch, null); return { html: r.ok ? '✅ ' + CO_h_(r.msg) + (g.docs && g.docs.length && g.t !== 'caja' ? '\n' + g.docs.join(', ') + (g.docs.length === 1 ? ' queda avisada.' : ' quedan avisadas.') : '') : '⚠️ ' + CO_h_(r.error), b: [[{ t: 'Ver su cuenta', a: { x: 'cta', c: g.c, t: 'fac' } }], CO_TGMENU_], espera: !r.ok };
  }
  if (a.x === 'cancelar') CO_tgMem_(ch, null);
  return CO_tgMenu_();
}

/** Lo escrito. Devuelve null si no es de Cobros (el bot sigue como siempre). */
function CO_tgTexto_(ch, quien, t) {
  var mem = CO_tgMem_(ch), R, m, l;
  if (/^\/?cobros?$/i.test(t)) { CO_tgMem_(ch, null); return CO_tgMenu_(); }
  if (/^\/?dep[oó]sitos?(\s+por\s+aplicar)?$/i.test(t)) return CO_tgDep_(ch, '');
  if ((m = t.match(/^cuenta\s+(?:de\s+)?(.{3,60})$/i))) {
    R = CO_estado_(); l = CO_buscarCliente_(R, m[1]); if (!l.length) return null; CO_tgMem_(ch, null);
    return l.length === 1 ? CO_tgCuenta_({ c: l[0].c, t: 'fac' }) : CO_tgElegir_(l, { x: 'cta', t: 'fac' }, 'Hay ' + l.length + ' clientes parecidos. ¿Cuál?');
  }
  if ((m = t.match(/^(avis[oó]|efectivo(?:\s+de)?|caja)\s+(.+)$/i))) {
    var caja = !/^avis/i.test(m[1]), s = m[2], us = /us\$|\$|d[oó]lar/i.test(s), n = s.replace(/s\/\.?|us\$|\$/gi, ' ').match(/(?:^|\s)(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?=\s|$)/); R = CO_estado_();
    l = CO_buscarCliente_(R, s.replace(/s\/\.?|us\$|\$|\d[\d.,]*|soles|d[oó]lares/gi, ' '));
    if (!n || !l.length) return { html: 'Me falta ' + (!n ? 'el monto' : 'reconocer al cliente') + '. Escriba, por ejemplo: <b>' + (caja ? 'efectivo' : 'avisó') + ' rosita 640</b>', b: [CO_TGMENU_] };
    var v = { t: caja ? 'caja' : 'aviso', m: CO_r2_(CO_num_(n[1])), mo: us ? 'USD' : 'PEN', f: CO_hoy_(), b: '', op: '', paga: '', e: '', en: '', c: l.length === 1 ? l[0].c : '', cn: '', fs: [], docs: [], avisa: '' };
    if (l.length > 1) { CO_tgMem_(ch, { v: v }); return CO_tgElegir_(l, { x: 'cli' }, 'Hay ' + l.length + ' clientes parecidos. ¿Cuál?'); }
    return CO_tgVoucher_(ch, CO_facturasDe_(R, v));
  }
  if (t.length > 90) return null;
  if (mem.v) {   // corrigiendo un voucher o aviso antes de guardarlo
    var w = mem.v; R = CO_estado_();
    if ((m = t.match(/^monto\s+(?:s\/\.?|us\$|\$)?\s*([\d.,]+)$/i))) { w.m = CO_r2_(CO_num_(m[1])); w.fs = []; return CO_tgVoucher_(ch, CO_facturasDe_(R, w)); }
    if ((m = t.match(/^fecha\s+(\d{1,2}\/\d{1,2}\/\d{4})$/i))) { w.f = CO_iso_(m[1]); return CO_tgVoucher_(ch, w); }
    var lee = CO_mLeer_(t);
    if (lee.refs.length && !lee.malo.length) {
      var fa = lee.refs.map(function (x) { return R.D.facs.filter(function (f) { return f.doc === x.doc && (!w.c || f.c === w.c) && (!w.e || f.e === w.e); })[0]; });
      if (fa.some(function (f) { return !f; }) || fa.some(function (f) { return f.c !== fa[0].c || f.e !== fa[0].e; })) return CO_tgVoucher_(ch, w, 'No encuentro esas facturas' + (w.cn ? ' de ' + w.cn : '') + '.');
      w.c = fa[0].c; w.cn = fa[0].cn; w.e = fa[0].e; w.en = fa[0].en; w.fs = fa.map(function (f) { return f.k; }); w.docs = fa.map(function (f) { return f.doc; }); return CO_tgVoucher_(ch, w);
    }
    l = CO_buscarCliente_(R, t.replace(/^cliente\s+/i, '')); if (!l.length) return null;
    if (l.length > 1) return CO_tgElegir_(l, { x: 'cli' }, 'Hay ' + l.length + ' clientes parecidos. ¿Cuál?');
    w.c = l[0].c; w.fs = []; return CO_tgVoucher_(ch, CO_facturasDe_(R, w));
  }
  if (mem.d && (/^(no|a cuenta.*)$/i.test(t) || /^\d{0,2}_?[A-Z][A-Z0-9]{3}\s*-?\s*\d+/i.test(t))) return CO_tgResp_(ch, CO_aplicar_(mem.d, { texto: t }, quien), mem.d);
  return null;
}
