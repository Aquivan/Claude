/**
 * 💰 Cobros · Grupo — CO_Acciones.js: todo lo que se puede HACER. La hoja, la ventana y Telegram pasan por aquí
 * (mismas reglas en los tres). Cada función guarda con historia: siempre se puede deshacer.
 */
function CO_clientes_(R) {
  var n = {}, l = []; R.D.facs.forEach(function (f) { if (!n[f.c]) { n[f.c] = { c: f.c, cn: f.cn || f.c, p: ' ' + CO_plano_(f.cn) + ' ' }; l.push(n[f.c]); } });
  return l;
}
/** Clientes que calzan con lo escrito (RUC o parte del nombre), el mejor primero. */
function CO_buscarCliente_(R, t) {
  var p = CO_plano_(t), l = CO_clientes_(R); if (!p) return [];
  if (/^\d{8,11}$/.test(p)) return l.filter(function (x) { return x.c === p; });
  var w = p.split(' ').filter(function (x) { return x.length > 2 && !/^(SAC|SRL|EIRL|DEL|LOS|LAS|POR|DEPOSITO|PAGO)$/.test(x); }); if (!w.length) return [];
  var r = l.map(function (x) { return { x: x, n: w.filter(function (y) { return x.p.indexOf(' ' + y) >= 0; }).length }; }).filter(function (o) { return o.n; }).sort(function (a, b) { return b.n - a.n; });
  return r.filter(function (o) { return o.n === r[0].n; }).map(function (o) { return o.x; });
}

/** Lo escrito al costado → {libre}|{no}|{error}|{filas, c, sobra}. Acepta facturas, «no» (no es cobro) y «a cuenta CLIENTE». */
function CO_interpretar_(R, d, texto, c) {
  var t = String(texto == null ? '' : texto).trim(), m;
  if (!t) return { libre: 1 };
  if (/^(no|no es cobro)$/i.test(t)) return { no: 1 };
  if ((m = t.match(/^a cuenta(?:\s+de)?\s*(.*)$/i))) {
    if (m[1]) { var l = CO_buscarCliente_(R, m[1]); if (l.length !== 1) return { error: l.length ? 'Hay ' + l.length + ' clientes parecidos a «' + m[1] + '». Escriba más del nombre o su RUC.' : 'No encuentro al cliente «' + m[1] + '».' }; c = l[0].c; }
    return CO_mAplicar_(R, d, [], { c: c || (R.sug[d.k] || {}).c });
  }
  var x = CO_mLeer_(t);
  if (x.malo.length || !x.refs.length) return { error: 'No entiendo «' + (x.malo[0] || t) + '». Escriba la factura así: F001-234, o varias: F001-234, 235' };
  return CO_mAplicar_(R, d, x.refs, { tc: x.tc, c: c });
}

/** Aplica (o cambia, o libera) UN depósito. que = {texto} o {refs:[{k,monto}], c, tc} o {sug:1}. */
function CO_aplicar_(dk, que, quien) {
  return CO_conLock_(function () {
    var R = CO_estado_(), d = R.P[dk]; if (!d) return { ok: false, error: 'Ese depósito ya no está en la lista. Actualice.' };
    if (d.caja) return { ok: false, error: 'Es un cobro en efectivo: se cambia desde Registrar cobro.' };
    var ant = R.porDep[dk] || [], sg = R.sug[dk], x, monto = CO_sim_(d.mo) + ' ' + CO_fm_(d.m) + ' del ' + CO_ff_(d.f);
    if (que.sug) {
      if (!sg) return { ok: false, error: 'Este depósito ya no tiene una sugerencia.' };
      if (sg.caja) x = { no: 1, cj: sg.caja }; else x = CO_mAplicar_(R, d, sg.l.map(function (o) { return { k: o.k, monto: o.monto }; }), { c: sg.c });
    } else if (que.refs) x = CO_mAplicar_(R, d, que.refs, { tc: que.tc, c: que.c });
    else x = CO_interpretar_(R, d, que.texto, que.c);
    if (x.error) return { ok: false, error: x.error };
    if (x.libre) {
      if (!ant.length) return { ok: true, msg: 'El depósito sigue libre.' };
      CO_guardar_({ _Apl: { menos: ant } }, 'Quedó libre: ' + monto, quien); return { ok: true, msg: 'El depósito quedó libre otra vez.' };
    }
    if (x.no) {
      CO_guardar_({ _Apl: { menos: ant, mas: [{ d: dk, k: CO_NO_, c: '', m: 0, md: d.m, tc: '', cj: x.cj || '', s: { e: d.e, en: d.en, b: d.b, f: d.f, o: d.op, m: d.m, mo: d.mo } }] } }, (x.cj ? 'Depósito de caja: ' : 'No es cobro: ') + monto, quien);
      return { ok: true, msg: x.cj ? 'Unido al recibo de caja: no se cuenta dos veces.' : 'Marcado: no es un cobro de cliente.' };
    }
    var ch = { _Apl: { menos: ant, mas: x.filas } }, rg = que.auto ? null : CO_regla_(R, d, x.c, quien); if (rg) ch._Rgl = rg;
    var txt = x.filas.filter(function (a) { return a.k; }).map(function (a) { return R.F[a.k].doc + ' ' + CO_sim_(R.F[a.k].mo) + ' ' + CO_fm_(a.m); }).join(', '), cn = (R.D.facs.filter(function (f) { return f.c === x.c; })[0] || {}).cn || x.c;
    CO_guardar_(ch, 'Aplicado: ' + monto + ' a ' + (txt || 'cuenta') + ' de ' + cn, quien);
    var falta = x.filas.filter(function (a) { return a.k; }).map(function (a) { var f = R.F[a.k], p = 0; ant.forEach(function (o) { if (o.k === a.k) p += o.m; }); return { doc: f.doc, mo: f.mo, m: a.m, sal: Math.max(0, CO_r2_(f.sal + p - a.m)) }; });
    return { ok: true, msg: (txt ? 'Aplicado a ' + x.filas.filter(function (a) { return a.k; }).map(function (a) { return R.F[a.k].doc; }).join(', ') : 'Quedó a cuenta de ' + cn) + (x.sobra && txt ? '. Sobran ' + CO_sim_(d.mo) + ' ' + CO_fm_(x.sobra) + ', quedan a cuenta' : '') + '.', cn: cn, det: falta, sobra: x.sobra, mo: d.mo };
  });
}

/** Aprende quién deposita: solo si la glosa trae un nombre que no es el del propio cliente. */
function CO_regla_(R, d, c, quien) {
  if (!CO_si_(CO_cfg_().recordarPagador)) return null;
  var p = CO_mPatron_(d.g); if (!p) return null;
  var ya = R.D.reglas.filter(function (r) { return r.p === p; })[0];
  if (ya && ya.c === c) return null;
  var n = CO_mPorNombre_(d.g, CO_mIndice_(R.D.facs)); if (n && n.c === c && !ya) return null;   // ya se reconoce por su nombre
  return { mas: [{ p: p, c: c, quien: quien, cuando: CO_ahora_() }], menos: ya ? [ya] : [] };
}

function CO_listaSeguras_(R, e) { return R.D.deps.filter(function (d) { var s = R.sug[d.k]; return s && s.seguro && (!e || d.e === e); }); }
function CO_aplicarSeguras_(e, quien) {
  return CO_conLock_(function () {
    var R = CO_estado_(), l = CO_listaSeguras_(R, e), mas = [], n = 0;
    l.forEach(function (d) {
      var x = CO_mAplicar_(R, d, R.sug[d.k].l.map(function (o) { return { k: o.k, monto: o.monto }; }), { c: R.sug[d.k].c });
      if (x.error || x.sobra) return;
      x.filas.forEach(function (a) { R.F[a.k].sal = CO_r2_(R.F[a.k].sal - a.m); mas.push(a); }); n++;
    });
    if (!n) return { ok: true, n: 0, msg: 'No hay depósitos seguros por aplicar.' };
    CO_guardar_({ _Apl: { mas: mas } }, 'Aplicados los seguros: ' + n + ' depósitos', quien);
    return { ok: true, n: n, msg: n + (n === 1 ? ' depósito aplicado.' : ' depósitos aplicados.') + ' Si algo no está bien, use Deshacer.' };
  });
}

/**
 * Registra un voucher, un aviso sin voucher o efectivo. o = {t, e, c, m, mo, f, b, op, fs:[claves], arch:{b64,mime,nombre}|archId}.
 * El efectivo cuenta como cobrado (recibo numerado); lo demás queda «por confirmar» hasta que aparezca en el banco.
 */
function CO_registrar_(o, quien) {
  o = o || {}; var m = CO_r2_(CO_num_(o.m)), f = CO_iso_(o.f), t = /^(voucher|aviso|caja)$/.test(o.t) ? o.t : 'aviso';
  if (!(m > 0)) return { ok: false, error: 'Falta el monto.' };
  if (!f) return { ok: false, error: 'Falta la fecha.' };
  if (f > CO_hoy_()) return { ok: false, error: 'La fecha es de un día que todavía no llega. Revísela.' };
  if (!o.c) return { ok: false, error: 'Falta el cliente.' };
  var arch = '';
  var r = CO_conLock_(function () {
    var R = CO_estado_(), fs = (o.fs || []).map(function (k) { return R.F[k]; }).filter(Boolean), e = o.e || (fs[0] || {}).e;
    var suyas = R.D.facs.filter(function (x) { return x.c === o.c; }); if (!suyas.length) return { ok: false, error: 'No encuentro a ese cliente entre las facturas.' };
    if (!e) { var es = {}; suyas.forEach(function (x) { es[x.e] = 1; }); if (Object.keys(es).length === 1) e = suyas[0].e; }
    if (t === 'caja' && !e) return { ok: false, error: 'Falta la empresa que recibió el efectivo.' };
    if (fs.some(function (x) { return x.e !== e; })) return { ok: false, error: 'Las facturas marcadas son de otra empresa.' };
    var mo = o.mo === 'USD' ? 'USD' : 'PEN', op = String(o.op || '').trim().slice(0, 30);
    var rep = R.D.avisos.filter(function (a) { return a.t === t && a.c === o.c && a.mo === mo && Math.abs(a.m - m) < 0.011 && (op && a.op ? CO_mismaOp_(op, a.op) : a.f === f); })[0];
    if (rep && !o.igual) return { ok: false, repetido: true, error: 'Ya está registrado: ' + CO_sim_(mo) + ' ' + CO_fm_(m) + ' del ' + CO_ff_(rep.f) + ' (' + rep.quien + ').' };
    var a = { id: CO_id_(), t: t, e: e || '', en: (suyas.filter(function (x) { return x.e === e; })[0] || {}).en || '', c: o.c, cn: suyas[0].cn, m: m, mo: mo, f: f, b: t === 'caja' ? '' : String(o.b || '').slice(0, 30), op: t === 'caja' ? '' : op, fs: fs.map(function (x) { return x.k; }), nota: String(o.nota || '').slice(0, 120), quien: quien, cuando: CO_ahora_() }, ch = { _Avi: { mas: [a] } };
    if (t === 'caja') {
      a.n = R.D.avisos.reduce(function (s, x) { return Math.max(s, x.t === 'caja' ? Number(x.n) || 0 : 0); }, 0) + 1;
      var x = CO_mAplicar_(R, CO_mDepCaja_(a), fs.map(function (y) { return { k: y.k }; }), { c: o.c, tc: o.tc }); if (x.error) return { ok: false, error: x.error };
      ch._Apl = { mas: x.filas };
    }
    CO_guardar_(ch, { voucher: 'Voucher: ', aviso: 'Aviso: ', caja: 'Efectivo, recibo ' + a.n + ': ' }[t] + CO_sim_(mo) + ' ' + CO_fm_(m) + ' de ' + a.cn, quien);
    arch = a;
    return { ok: true, id: a.id, n: a.n, msg: t === 'caja' ? 'Recibo ' + a.n + ' guardado: ya cuenta como cobrado.' : 'Guardado: queda por confirmar hasta que el dinero aparezca en el banco.' };
  });
  if (r.ok && (o.arch || o.archId)) {   // el archivo va después: si Drive falla, el registro ya está hecho
    try { var u = CO_guardarArchivo_(o, arch); CO_conLock_(function () { var l = CO_leerT_(CO_.T_AVI); l.forEach(function (a) { if (a.id === arch.id) a.arch = u; }); CO_escribirT_(CO_.T_AVI, l); }); }
    catch (e) { r.msg += ' (No se pudo guardar la imagen: ' + e.message + ')'; }
  }
  return r;
}

function CO_borrarAviso_(id, quien) {
  return CO_conLock_(function () {
    var R = CO_mCalcular_(CO_datos_()), a = R.D.avisos.filter(function (x) { return x.id === id; })[0]; if (!a) return { ok: false, error: 'Ya no está.' };
    var ch = { _Avi: { menos: [a] } }, ap = (R.porDep['CJ|' + id] || []).concat(R.D.apls.filter(function (x) { return x.cj === id; })); if (ap.length) ch._Apl = { menos: ap };
    CO_guardar_(ch, 'Quitado: ' + (a.t === 'caja' ? 'recibo ' + a.n : a.t === 'antes' ? 'cobrada antes' : a.t) + ' de ' + a.cn + ', ' + CO_sim_(a.mo) + ' ' + CO_fm_(a.m), quien);
    return { ok: true, msg: 'Quitado. Puede volver atrás con Deshacer.' };
  });
}

function CO_facturasAntes_(R, iso, e) { return R.D.facs.filter(function (f) { return f.sal > 0 && f.f < iso && (!e || f.e === e); }); }
/** Facturas que ya estaban cobradas antes de empezar a usar esta hoja (saldo inicial). */
function CO_darPorCobradas_(ks, iso, quien) {
  return CO_conLock_(function () {
    var R = CO_estado_(), avi = [], apl = [], cuando = CO_ahora_();
    ks.forEach(function (k) {
      var f = R.F[k]; if (!f || f.sal <= 0) return;
      var a = { id: CO_id_(), t: 'antes', e: f.e, en: f.en, c: f.c, cn: f.cn, m: f.sal, mo: f.mo, f: iso || CO_hoy_(), b: '', op: '', fs: [k], nota: '', quien: quien, cuando: cuando };
      var x = CO_mAplicar_(R, CO_mDepCaja_(a), [{ k: k }], {}); if (x.error) return; avi.push(a); x.filas.forEach(function (y) { apl.push(y); });
    });
    if (!avi.length) return { ok: false, error: 'Esas facturas ya no tienen saldo.' };
    CO_guardar_({ _Avi: { mas: avi }, _Apl: { mas: apl } }, 'Cobradas antes: ' + avi.length + (avi.length === 1 ? ' factura' : ' facturas'), quien);
    return { ok: true, msg: avi.length + (avi.length === 1 ? ' factura quedó' : ' facturas quedaron') + ' como cobradas antes.' };
  });
}

/* ------------------------------------------------------------ Drive: Cobros / Empresa / Año / Mes */

function CO_raiz_() {
  var id = (String(CO_cfg_().carpeta).match(/[-\w]{20,}/) || [])[0] || CO_props_().getProperty('CO_CARPETA');
  if (id) { try { var c = DriveApp.getFolderById(id); if (!c.isTrashed()) return c; } catch (e) {} }
  var n = DriveApp.createFolder(CO_.RAIZ); CO_props_().setProperty('CO_CARPETA', n.getId()); return n;
}
function CO_sub_(c, n) { n = String(n).replace(/[\/\\]/g, ' ').trim() || 'Sin empresa'; var it = c.getFoldersByName(n); return it.hasNext() ? it.next() : c.createFolder(n); }
function CO_guardarArchivo_(o, a) {
  var MES = ['01 Enero', '02 Febrero', '03 Marzo', '04 Abril', '05 Mayo', '06 Junio', '07 Julio', '08 Agosto', '09 Setiembre', '10 Octubre', '11 Noviembre', '12 Diciembre'];
  var bl = o.archId ? DriveApp.getFileById(o.archId).getBlob() : Utilities.newBlob(Utilities.base64Decode(o.arch.b64), o.arch.mime, o.arch.nombre || 'voucher');
  if (!/^image\/|pdf/i.test(bl.getContentType() || '')) throw new Error('solo fotos o PDF');
  var ext = (String(bl.getName()).match(/\.(\w{3,4})$/) || [])[1] || (/pdf/.test(bl.getContentType()) ? 'pdf' : 'jpg');
  var dir = CO_sub_(CO_sub_(CO_sub_(CO_raiz_(), a.en || 'Sin empresa'), a.f.slice(0, 4)), MES[+a.f.slice(5, 7) - 1]);
  return dir.createFile(bl.setName((a.f + ' · ' + a.cn + ' · ' + (a.mo === 'USD' ? 'US$ ' : 'S ') + a.m.toFixed(2) + (a.op ? ' · ' + a.op : '')).replace(/[\/\\:*?"<>|]/g, ' ').slice(0, 140) + '.' + ext)).getUrl();
}
