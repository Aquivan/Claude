/**
 * 💰 Cobros · Grupo — CO_Motor.js: las cuentas (sin leer ni escribir hojas; se prueba con cobros/pruebas/probar_motor.js).
 *
 * Tres cosas separadas: la DEUDA (factura), el AVISO (voucher, mensaje o efectivo) y el DINERO (depósito del banco o caja).
 * Una factura se cobra cuando el dinero entró. Formas de los datos:
 *   factura    {k clave, e empresa, en, c cliente, cn, doc, f, v, mo, t, nc, ret, det, ot, tc, gl, pdf, mv:[{q,f,o,m}]}
 *   depósito   {k, e, en, b banco, cu cuenta, mo, f, m, op, g glosa, r ruc, caja, c}
 *   aplicación {id, d depósito, k factura ('' = a cuenta, '#NO' = no es cobro), c cliente, m en moneda de la factura,
 *               md en moneda del depósito, tc, lote, quien, cuando, medio, s foto del depósito}
 *   aviso      {id, t voucher|aviso|caja, e, c, m, mo, f, b, op, fs:[claves], quien, arch}
 * Fechas siempre 'aaaa-mm-dd'.
 */
var CO_TOL_ = 0.10;
var CO_NO_ = '#NO';
var CO_DETRA_ = [0.04, 0.10, 0.12, 0.15, 0.015, 0.03, 0.01, 0.09, 0.08];
var CO_COMUN_ = /^(SOCIEDAD|ANONIMA|CERRADA|EMPRESA|EMPRESAS|COMERCIAL|COMERCIALIZADORA|CORPORACION|GRUPO|PERU|PERUANA|SERVICIOS|SERVICIO|INVERSIONES|DISTRIBUIDORA|DISTRIBUCIONES|INDUSTRIAL|INDUSTRIAS|NEGOCIOS|NEGOCIACIONES|LIMITADA|RESPONSABILIDAD|INDIVIDUAL|IMPORT|EXPORT|IMPORTACIONES|EXPORTACIONES|GENERALES|TRANSPORTES|TRANSPORTE|MULTISERVICIOS|REPRESENTACIONES|COMPANIA|ALIMENTOS|PRODUCTOS|SRL|SAC|EIRL|SAA|DEL|LOS|LAS|SAN|SANTA|THE|AND)$/;
var CO_BANCARIO_ = /^(TRANSF|TRANSFERENCIA|TRANSFER|TRAN|TRANS|TRF|TRAS|TRASPASO|DEPOSITO|DEPOSITOS|DEP|DEPO|EFECTIVO|EFEC|EFECT|EFE|AGENTE|AGENTES|ABONO|ABONOS|ABO|CTA|CTAS|CUENTA|CTE|CORRIENTE|AHORRO|AHORROS|PAGO|PAGOS|VARIOS|TERCERO|TERCEROS|INTERBANCARIA|INTERBANCARIO|INTERBANC|INMEDIATA|INMEDIATO|CCE|CCI|TIN|TEF|LBTR|BANCA|INTERNET|MOVIL|APP|YAPE|PLIN|VENTANILLA|VENT|OFICINA|OFIC|CAJERO|LIMA|PERU|BCP|BBVA|INTERBANK|SCOTIABANK|BANBIF|BIF|NACION|BANCO|BCO|SOLES|DOLARES|PEN|USD|MISMO|OTRO|OTROS|ENTRE|CUENTAS|HACIA|DESDE|POR|DEL|LOS|LAS|CON|PROPIAS|ORDEN|OPERACION|OPER|PROVEEDORES|PROVEEDOR|PROV|HOST|TLC|TELECREDITO|CASH|NET|CHEQUE|CHQ|FACTURA|FACT|FAC|COBRANZA|CREDITO|DEBITO|ONLINE|VIA|SUC|SUCURSAL|VEN|BIE|BIN|OTRA|OTRAS|ENTR|ENTREGA|TERC|INGRESO|INGRESOS|ING|APERTURA|CONTRATO|RECEP|INTEABONO|PROVEEDO|BCR|INTERAMERI|REALIZAD|REALIZADA|DEVOLUCION|EXTORNO|LOBBY|NRO|REF)$/;

function CO_r2_(x) { return Math.round((Number(x) || 0) * 100 + (x < 0 ? -1e-7 : 1e-7)) / 100; }
function CO_dia_(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : 0; }
function CO_ff_(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
function CO_fm_(x) { var n = CO_r2_(x), p = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + p[1]; }
function CO_sim_(mo) { return mo === 'USD' ? 'US$' : 'S/'; }
function CO_plano_(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
function CO_op_(o) { return String(o || '').replace(/\D/g, '').replace(/^0+/, ''); }

/** «F001-000234» → «F001-234» (serie en mayúsculas, número sin ceros). */
function CO_doc_(serie, numero) {
  var s = String(serie == null ? '' : serie).toUpperCase().trim();
  if (/^\d+$/.test(s)) s = String(parseInt(s, 10));
  return s + '-' + parseInt(numero, 10);
}

/** ¿Es el mismo número de operación? (el banco a veces agrega o quita ceros o dígitos adelante) */
function CO_mismaOp_(a, b) {
  a = CO_op_(a); b = CO_op_(b);
  if (a.length < 4 || b.length < 4) return false;
  return a === b || (a.length > b.length ? a : b).slice(-Math.min(a.length, b.length)) === (a.length > b.length ? b : a);
}

/* ============================================================ estado de facturas, depósitos y avisos */

/** D = {facs, deps, apls, avisos, reglas, cobertura, hoy} → D con índices y cálculos (no cambia lo guardado). */
function CO_mCalcular_(D) {
  var R = { D: D, F: {}, P: {}, porFac: {}, porDep: {}, av: {}, hoy: CO_dia_(D.hoy) };
  D.facs.forEach(function (f) { R.F[f.k] = f; });
  D.deps.forEach(function (d) { R.P[d.k] = d; });
  (D.avisos || []).forEach(function (a) { if (CO_mEnCaja_(a)) R.P['CJ|' + a.id] = CO_mDepCaja_(a); });
  D.apls.forEach(function (a) {
    (R.porDep[a.d] = R.porDep[a.d] || []).push(a);
    if (a.k && a.k !== CO_NO_) (R.porFac[a.k] = R.porFac[a.k] || []).push(a);
    if (!R.P[a.d] && a.s) { var s = a.s; R.P[a.d] = { k: a.d, e: s.e, en: s.en, b: s.b, cu: s.cu || '', mo: s.mo, f: s.f, m: s.m, op: s.o, g: s.g || '', perdido: 1 }; }   // ya no está en Bancos: se avisa
  });
  CO_mAvisos_(R);
  D.facs.forEach(function (f) { CO_mFactura_(R, f); });
  return R;
}

/** Efectivo («caja») y «ya estaba cobrada antes»: dinero que no pasa por el banco. */
function CO_mEnCaja_(a) { return a.t === 'caja' || a.t === 'antes'; }
function CO_mDepCaja_(a) {
  return { k: 'CJ|' + a.id, caja: 1, e: a.e, en: a.en || '', b: a.t === 'caja' ? 'Efectivo' : 'Cobrada antes', cu: '', mo: a.mo, f: a.f, m: a.m, op: a.t === 'caja' ? 'Recibo ' + (a.n || '') : '', g: a.nota || '', r: '' };
}

function CO_mNeto_(f) { return CO_r2_(f.t - (f.nc || 0) - (f.ret || 0) - (f.det || 0) - (f.ot || 0)); }

function CO_mFactura_(R, f) {
  f.pag = CO_r2_((R.porFac[f.k] || []).reduce(function (s, a) { return s + a.m; }, 0));
  f.sal = CO_r2_(CO_mNeto_(f) - f.pag);
  if (Math.abs(f.sal) <= CO_TOL_) f.sal = 0;
  var dias = f.v ? R.hoy - CO_dia_(f.v) : 0, tot = f.t - (f.nc || 0);
  f.dv = f.sal > 0 && dias > 0 ? dias : 0;
  if (f.sal < 0) { f.st = 'favor'; f.et = 'Cobrada de más'; }
  else if (!f.sal) { f.st = 'ok'; f.et = 'Cobrada'; }
  else {
    var falta = '';
    if (f.mo === 'PEN' && f.pag > 0 && !f.det) CO_DETRA_.forEach(function (t) { if (!falta && Math.abs(f.sal - Math.round(tot * t)) <= 1) falta = 'Falta la detracción'; });
    if (!falta && f.pag > 0 && !f.ret && Math.abs(f.sal - tot * 0.03) <= 1) falta = 'Falta la retención';
    if (falta) { f.st = 'falta'; f.et = falta; }
    else if ((R.avFac || {})[f.k] && !f.pag) { f.st = 'avisada'; f.et = 'Avisada, por confirmar'; }
    else if (dias > 0) { f.st = 'vencida'; f.et = (f.pag ? 'Pago parcial, vencida ' : 'Vencida ') + dias + (dias === 1 ? ' día' : ' días'); }
    else { f.st = 'abierta'; f.et = f.pag ? 'Pago parcial' : 'Por vencer'; }
  }
  return f;
}

/** Une cada aviso con un depósito: primero por N° de operación, luego por monto y fecha cercana. Uno a uno. */
function CO_mAvisos_(R) {
  var D = R.D, usado = {}, l = (D.avisos || []).filter(function (a) { return !CO_mEnCaja_(a); });
  R.avDep = {}; R.avFac = {};
  var sirve = function (a, d) { return !usado[d.k] && !d.caja && (!a.e || a.e === d.e) && a.mo === d.mo && Math.abs(a.m - d.m) < 0.011; };
  var unir = function (a, d) { usado[d.k] = 1; R.av[a.id] = d.k; R.avDep[d.k] = a; };
  l.forEach(function (a) { if (!a.op) return; D.deps.some(function (d) { if (sirve(a, d) && CO_mismaOp_(a.op, d.op) && Math.abs(CO_dia_(a.f) - CO_dia_(d.f)) <= 15) { unir(a, d); return true; } return false; }); });
  l.forEach(function (a) {
    if (R.av[a.id]) return;
    var mejor = null, dm = 99;
    D.deps.forEach(function (d) {
      if (!sirve(a, d) || (a.b && d.b && CO_plano_(a.b) !== CO_plano_(d.b))) return;
      var y = R.porDep[d.k]; if (y && y[0].c && y[0].c !== a.c) return;   // ya es de otro cliente
      var x = CO_dia_(d.f) - CO_dia_(a.f);
      if (x >= -4 && x <= 5 && Math.abs(x) < dm) { mejor = d; dm = Math.abs(x); }
    });
    if (mejor) unir(a, mejor);
  });
  (D.avisos || []).forEach(function (a) {
    var dk = R.av[a.id], d = dk && R.P[dk], ap = dk && R.porDep[dk];
    if (CO_mEnCaja_(a)) { a.st = 'ok'; a.et = a.t === 'caja' ? 'Cobrado en caja' : 'Cobrada antes'; return; }
    if (ap && ap[0].k !== CO_NO_) { a.st = 'ok'; a.et = 'Confirmado'; return; }
    if (d) { a.st = 'banco'; a.et = 'Está en el banco, falta aplicar'; }
    else {
      var c = CO_mCobertura_(D.cobertura || {}, a.e, a.b);
      if (c && CO_dia_(c) >= CO_dia_(a.f) + 3) { a.st = 'no'; a.et = 'No está en el banco: revisar'; }
      else { a.st = 'espera'; a.et = 'Por confirmar'; }
    }
    (a.fs || []).forEach(function (k) { R.avFac[k] = 1; });
  });
}

/** Hasta qué fecha hay estado de cuenta (de ese banco; sin banco, la menor de los bancos de la empresa). */
function CO_mCobertura_(C, e, b) {
  var pb = CO_plano_(b), r = '';
  Object.keys(C).forEach(function (k) {
    var p = k.split('|'); if (p[0] !== e) return;
    if (pb) { if (CO_plano_(p[1]) === pb) r = C[k]; } else if (!r || C[k] < r) r = C[k];
  });
  return r;
}

/** Cómo está un depósito: {st: ok|cuenta|no|sug|libre, txt facturas, cn, sobra} */
function CO_mDeposito_(R, d) {
  var l = R.porDep[d.k];
  if (l && l.length) {
    if (l[0].k === CO_NO_) return { st: 'no', txt: '', c: '', sobra: 0 };
    var sob = CO_r2_(l.filter(function (a) { return !a.k; }).reduce(function (s, a) { return s + a.md; }, 0));
    var fs = l.filter(function (a) { return a.k; });
    return { st: fs.length ? 'ok' : 'cuenta', txt: CO_mTexto_(R, fs), c: l[0].c, sobra: sob };
  }
  return { st: R.sug && R.sug[d.k] ? 'sug' : 'libre', txt: '', c: '', sobra: 0 };
}

/** Las facturas como se escriben al costado: «F001-234, F001-235=500.00» (el monto solo si no la pagó completa). */
function CO_mTexto_(R, l) {
  var tc = '';
  var t = l.map(function (a) {
    var f = R.F[a.k], doc = f ? f.doc : a.k.split('|').slice(2).join('-');
    if (a.tc && f && a.s && f.mo !== a.s.mo) tc = ' tc ' + a.tc;
    return doc + (f && Math.abs(CO_mNeto_(f) - a.m) <= CO_TOL_ ? '' : '=' + CO_r2_(a.m).toFixed(2));
  }).join(', ');
  return t + tc;
}

/* ============================================================ lo que se escribe al costado */

/** «F001-234, 235=500 tc 3.75» → {refs:[{doc, tipo, monto}], tc, malo:[]} */
function CO_mLeer_(texto) {
  var o = { refs: [], tc: 0, malo: [] }, s = String(texto == null ? '' : texto).toUpperCase();
  s = s.replace(/\bT\.?\s?C\.?\s*[:=]?\s*(\d{1,2}(?:\.\d{1,4})?)/g, function (x, n) { o.tc = parseFloat(n); return ' '; });
  s = s.replace(/=\s*(?:S\/\.?|US\$|\$)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?)(?!\d)/g, function (x, n) { return '=' + n.replace(/,/g, ''); });   // «=1,500.00»: coma pegada = miles
  s = s.replace(/\s*=\s*(?:S\/\.?|US\$|\$)?\s*/g, '=').replace(/\s+Y\s+/g, ',').replace(/[;|]/g, ',');
  s = s.replace(/\b(\d{1,2})\s*[_\s]\s*([A-Z][A-Z0-9]{3})\s*[-\s]\s*(\d+)/g, '$1_$2-$3').replace(/\b([A-Z][A-Z0-9]{3})\s*-\s*(\d+)/g, '$1-$2').replace(/\b([A-Z][A-Z0-9]{2}\d)\s+(\d+)\b/g, '$1-$2');
  var serie = '', tipo = '';
  s.split(/[,\s]+/).filter(String).forEach(function (p) {
    var m = p.match(/^(?:(\d{1,2})_)?(?:([A-Z0-9]{1,4})-)?0*(\d+)(?:=(\d+(?:\.\d{1,2})?))?$/);
    if (!m || (!m[2] && !serie)) { o.malo.push(p); return; }
    if (m[2]) { serie = m[2]; tipo = m[1] || ''; }
    o.refs.push({ doc: CO_doc_(serie, m[3]), tipo: tipo ? ('0' + tipo).slice(-2) : '', monto: m[4] ? parseFloat(m[4]) : null });
  });
  return o;
}

/**
 * Aplica un depósito a facturas. refs = [{doc|k, monto}]; opc = {tc, c cliente (si no hay facturas o sobra)}.
 * → {error} o {filas:[{d,k,c,m,md,tc,s}], c, sobra}. Lo que el depósito ya tenía aplicado se reemplaza.
 */
function CO_mAplicar_(R, d, refs, opc) {
  opc = opc || {};
  var propias = {}, ya = {}, filas = [], q = d.m, cli = '', n;
  (R.porDep[d.k] || []).forEach(function (a) { if (a.k) propias[a.k] = CO_r2_((propias[a.k] || 0) + a.m); });
  var s = { e: d.e, en: d.en, b: d.b, cu: d.cu, f: d.f, o: d.op, m: d.m, mo: d.mo, g: String(d.g || '').slice(0, 80) };
  for (n = 0; n < refs.length; n++) {
    var x = refs[n], f = x.k ? R.F[x.k] : null, otra = null;
    if (!x.k) R.D.facs.forEach(function (y) { if (y.doc === x.doc && (!x.tipo || y.k.split('|')[1] === x.tipo)) { if (y.e === d.e) { if (!f || y.sal > 0) f = y; } else otra = y; } });
    if (!f) return { error: otra ? otra.doc + ' es de ' + otra.en + ', y este dinero entró a ' + d.en + '.' : 'No encuentro la factura ' + (x.doc || x.k) + ' en ' + d.en + '.' };
    if (f.e !== d.e) return { error: f.doc + ' es de ' + f.en + ', y este dinero entró a ' + d.en + '.' };
    if (ya[f.k]) return { error: f.doc + ' está escrita dos veces.' };
    ya[f.k] = 1;
    if (cli && cli !== f.c) return { error: 'Esas facturas son de clientes distintos (' + R.F[filas[0].k].cn + ' y ' + f.cn + '). Revise el número.' };
    cli = f.c;
    var tc = 0;
    if (f.mo !== d.mo) {
      tc = Number(opc.tc) || 0;
      if (!(tc > 1)) return { error: f.doc + ' está en ' + (f.mo === 'USD' ? 'dólares' : 'soles') + ' y el depósito en ' + (d.mo === 'USD' ? 'dólares' : 'soles') + '. Agregue el tipo de cambio, por ejemplo: ' + f.doc + ' tc ' + (f.tc > 1 ? f.tc : 3.4) };
    }
    var aFac = function (v) { return !tc ? v : f.mo === 'USD' ? v / tc : v * tc; }, aDep = function (v) { return !tc ? v : f.mo === 'USD' ? v * tc : v / tc; };
    var sal = CO_r2_(f.sal + (propias[f.k] || 0));
    if (sal <= 0) return { error: f.doc + ' ya está cobrada.' };
    if (x.monto != null && x.monto > sal + CO_TOL_) return { error: f.doc + ' solo debe ' + CO_sim_(f.mo) + ' ' + CO_fm_(sal) + '.' };
    if (x.monto != null && aDep(x.monto) > q + CO_TOL_) return { error: 'No alcanza: al depósito le quedan ' + CO_sim_(d.mo) + ' ' + CO_fm_(q) + ' para ' + f.doc + '.' };
    if (q <= 0.005) return { error: 'El depósito ya se terminó con las facturas anteriores: no queda nada para ' + f.doc + '.' };
    var m = CO_r2_(Math.min(x.monto != null ? x.monto : sal, sal, aFac(q))), md = CO_r2_(aDep(m));
    if (Math.abs(md - q) <= 0.02) md = q;
    if (tc && Math.abs(m - sal) <= 0.02) m = sal;
    q = CO_r2_(q - md);
    filas.push({ d: d.k, k: f.k, c: f.c, m: m, md: md, tc: tc || '', s: s });
  }
  if (!cli) cli = opc.c || '';
  if (!cli) return { error: 'Falta decir de qué cliente es.' };
  if (q > 0.005) filas.push({ d: d.k, k: '', c: cli, m: q, md: q, tc: '', s: s });
  return { filas: filas, c: cli, sobra: q > 0.005 ? q : 0 };
}

/* ============================================================ sugerencias */

/** La glosa lista para buscar nombres: separa los números pegados y quita la oficina («EFECTIVO001 VEN SUC CIUDAD»: la ciudad no es quien paga). */
function CO_glosa_(g) { return CO_plano_(g).replace(/([0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([0-9])/g, '$1 $2').replace(/ (SUC|SUCURSAL|AG|AGENCIA|OFICINA|OFIC)( .*)?$/, ''); }

/** Con qué se recuerda a quien deposita: su RUC si el banco lo trae; si no, su nombre; nada si la glosa es solo del banco. */
function CO_mQuien_(d) { return d.r ? 'RUC ' + d.r : CO_mPatron_(d.g); }

/** Lo que identifica a quien paga en la glosa del banco, sin palabras de banco ni números («TRAN J PEREZ 123» → «PEREZ»). */
function CO_mPatron_(g) {
  var p = CO_glosa_(g).split(' ').filter(function (w) { return /^[A-Z]{3,}$/.test(w) && !CO_BANCARIO_.test(w); });
  return p.some(function (w) { return w.length >= 4 && !CO_COMUN_.test(w); }) ? p.slice(0, 6).join(' ') : '';
}

function CO_mPalabras_(n) { return CO_plano_(n).split(' ').filter(function (w) { return /^[A-Z]{4,}$/.test(w) && !CO_COMUN_.test(w); }); }

/** El cliente cuyo nombre sale en la glosa: {c, n palabras} o null (si dos empatan, no se adivina). */
function CO_mPorNombre_(g, idx) {
  var w = CO_glosa_(g).split(' ').filter(function (x) { return x.length >= 4 && !CO_BANCARIO_.test(x); }), pts = {};
  w.forEach(function (x) {
    var hay = {};
    Object.keys(idx.pal[x] || {}).forEach(function (c) { hay[c] = 1; });
    if (x.length >= 5) (idx.pre[x.slice(0, 5)] || []).forEach(function (y) { if (y.indexOf(x) === 0 || x.indexOf(y) === 0) Object.keys(idx.pal[y]).forEach(function (c) { hay[c] = 1; }); });   // el banco corta los nombres
    var cs = Object.keys(hay);
    cs.forEach(function (c) { pts[c] = pts[c] || { n: 0, solo: 0 }; pts[c].n++; if (cs.length === 1) pts[c].solo++; });
  });
  var l = Object.keys(pts).map(function (c) { return { c: c, n: pts[c].n, solo: pts[c].solo }; }).filter(function (x) { return x.n >= 2 || x.solo; })
    .sort(function (a, b) { return b.n - a.n || b.solo - a.solo; });
  return l.length && (l.length === 1 || l[0].n > l[1].n) ? l[0] : null;
}

function CO_mIndice_(facs) {
  var ix = { pal: {}, pre: {}, ruc: {} };
  facs.forEach(function (f) {
    if (ix.ruc[f.c]) return; ix.ruc[f.c] = f.cn || 1;
    CO_mPalabras_(f.cn).forEach(function (w) {
      if (!ix.pal[w]) { ix.pal[w] = {}; if (w.length >= 5) (ix.pre[w.slice(0, 5)] = ix.pre[w.slice(0, 5)] || []).push(w); }
      ix.pal[w][f.c] = 1;
    });
  });
  return ix;
}

/** Qué facturas pagan ese monto: {l:[{k,monto}], exacto, unico, como} o null. l0 = pendientes de la más antigua a la más nueva. */
function CO_mCombinar_(l0, monto) {
  var c = Math.round(monto * 100), igual = [], menos = [];
  l0.forEach(function (f) {
    var s = f.vs != null ? f.vs : f.sal, tot = f.t - (f.nc || 0);
    if (Math.abs(Math.round(s * 100) - c) <= 1) igual.push(f);
    else if (f.mo === 'PEN' && tot > 400) {
      if (!f.det) CO_DETRA_.some(function (t) { if (Math.abs(s - Math.round(tot * t) - monto) < 0.011 || Math.abs(s - CO_r2_(tot * t) - monto) < 0.011) { menos.push([f, 'es ' + f.doc + ' menos su detracción']); return true; } return false; });
      if (!f.ret && tot > 700 && Math.abs(CO_r2_(s - tot * 0.03) - monto) < 0.021) menos.push([f, 'es ' + f.doc + ' menos la retención del 3 %']);
    }
  });
  if (igual.length) return { l: [{ k: igual[0].k }], exacto: true, unico: igual.length === 1, como: 'el monto es igual a ' + igual[0].doc };
  var L = l0.slice(0, 18), sol = [], pasos = 0;
  var buscar = function (i, falta, el) {
    if (sol.length > 1 || ++pasos > 30000) return;
    if (Math.abs(falta) <= 1 && el.length > 1) { sol.push(el.slice()); return; }
    if (falta <= 0 || el.length >= 7) return;
    for (var j = i; j < L.length; j++) { var v = Math.round((L[j].vs != null ? L[j].vs : L[j].sal) * 100); if (v <= falta + 1) { el.push(L[j]); buscar(j + 1, falta - v, el); el.pop(); } }
  };
  buscar(0, c, []);
  if (sol.length && (!menos.length || sol.length === 1)) return { l: sol[0].map(function (f) { return { k: f.k }; }), exacto: true, unico: sol.length === 1 && pasos <= 30000 && !menos.length, como: sol[0].map(function (f) { return f.doc; }).join(' + ') + ' suman exacto' };
  if (menos.length) return { l: [{ k: menos[0][0].k, monto: monto }], exacto: true, unico: menos.length === 1, como: menos[0][1] };
  return null;
}

/** Sugerencia para cada depósito libre: R.sug[k] = {c, cn, l:[{k,monto}], txt, w motivos, seguro}. */
function CO_mSugerir_(R) {
  var D = R.D, ix = CO_mIndice_(D.facs), reglas = {}, pend = {}, porMonto = {}, yaCaja = {};
  D.apls.forEach(function (a) { if (a.cj) yaCaja[a.cj] = 1; });
  R.sug = {};
  (D.reglas || []).forEach(function (r) { reglas[r.p] = r; });
  var deQuien = {};   // si el mismo nombre ya pagó por dos clientes, no sirve para adivinar
  D.apls.forEach(function (a) { var d = a.c && R.P[a.d]; if (!d || !d.g) return; var p = CO_mQuien_(d); if (p) (deQuien[p] = deQuien[p] || {})[a.c] = 1; });
  Object.keys(deQuien).forEach(function (p) { if (Object.keys(deQuien[p]).length > 1) delete reglas[p]; });
  D.facs.forEach(function (f) { f.vs = f.sal; if (f.sal > 0) (pend[f.e + '|' + f.mo + '|' + f.c] = pend[f.e + '|' + f.mo + '|' + f.c] || []).push(f); });
  Object.keys(pend).forEach(function (k) { pend[k].sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; }); });
  D.facs.forEach(function (f) { if (f.sal > 0) { var q = f.e + '|' + f.mo + '|' + Math.round(f.sal * 100); (porMonto[q] = porMonto[q] || []).push(f); } });
  D.deps.filter(function (d) { return !R.porDep[d.k] && !d.no && !d.caja; }).sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; }).forEach(function (d) {
    var w = [], c = '', fuerte = false, medio = false, av = R.avDep[d.k], fijas = null, r;
    var pat = CO_mQuien_(d);
    if (av && av.op && CO_mismaOp_(av.op, d.op)) { c = av.c; fuerte = true; fijas = av.fs; w.push('Hay un voucher con el mismo N° de operación'); }
    if (!c && d.r && ix.ruc[d.r]) { c = d.r; fuerte = true; w.push('El RUC del cliente sale en el banco'); }
    if (!c && pat && (r = reglas[pat]) && ix.ruc[r.c]) { c = r.c; fuerte = !!d.r || pat.indexOf(' ') > 0; medio = true; w.push('Quien deposita ya pagó antes por este cliente'); }
    if (!c) { var n = CO_mPorNombre_(d.g, ix); if (n) { c = n.c; fuerte = n.n >= 2; medio = true; w.push('El nombre del cliente sale en el banco'); } }
    if (!c && av) { c = av.c; fijas = av.fs; w.push('Avisaron este monto en esos días'); }
    if (av && c === av.c && !fijas) { fijas = av.fs; w.push('Además avisaron este pago'); }
    var nac = CO_dia_(d.f) + 5, sirve = function (f) { return f.vs > CO_TOL_ && CO_dia_(f.f) <= nac; }, x = null;
    if (!c) {   // ¿es el efectivo de un recibo de caja que llevaron al banco?
      var cj = (D.avisos || []).filter(function (a) { var z = CO_dia_(d.f) - CO_dia_(a.f); return a.t === 'caja' && a.e === d.e && a.mo === d.mo && Math.abs(a.m - d.m) < 0.011 && z >= 0 && z <= 10 && !yaCaja[a.id]; });
      if (cj.length) { yaCaja[cj[0].id] = 1; R.sug[d.k] = { c: '', cn: '', l: [], w: ['Es igual al recibo de caja ' + (cj[0].n || '') + ' del ' + CO_ff_(cj[0].f) + ': ese efectivo ya está contado'], caja: cj[0].id, txt: 'Depósito de caja', seguro: false }; return; }
      var l = (porMonto[d.e + '|' + d.mo + '|' + Math.round(d.m * 100)] || []).filter(sirve);
      if (l.length !== 1) return;
      c = l[0].c; x = { l: [{ k: l[0].k }], exacto: true, unico: true, como: 'el monto es igual a una sola factura pendiente' };
      w.push('No hay nombre ni voucher: confirme usted');
    } else {
      var pc = (pend[d.e + '|' + d.mo + '|' + c] || []).filter(sirve);
      var ff = (fijas || []).map(function (k) { return R.F[k]; }).filter(function (f) { return f && f.e === d.e && f.mo === d.mo && sirve(f); });
      if (ff.length) {
        var su = CO_r2_(ff.reduce(function (s, f) { return s + f.vs; }, 0));
        x = { l: ff.map(function (f) { return { k: f.k }; }), exacto: Math.abs(su - d.m) <= 0.011, unico: true, como: Math.abs(su - d.m) <= 0.011 ? 'las facturas del aviso suman exacto' : 'son las facturas que dijo el aviso' };
      }
      if (!x || !x.exacto) { var y = CO_mCombinar_(pc, d.m); if (y && (!x || y.unico)) x = y; }
      if (!x && pc.length) {   // no calza exacto: de la más antigua en adelante
        var q = d.m, li = [];
        pc.some(function (f) { if (q <= 0.005) return true; li.push({ k: f.k }); q = CO_r2_(q - f.vs); return false; });
        x = { l: li, exacto: false, unico: false, como: 'no hay una factura con ese monto: va a la más antigua' };
      }
    }
    if (x) w.push(x.como.charAt(0).toUpperCase() + x.como.slice(1));
    var sg = { c: c, cn: ix.ruc[c] === 1 ? c : ix.ruc[c], l: x ? x.l : [], w: w, seguro: !!(x && x.exacto && x.unico && (fuerte || (medio && x.l.length <= 2))) };
    var resto = d.m;
    sg.l.forEach(function (o) { var f = R.F[o.k], m = Math.min(o.monto || f.vs, f.vs, resto); resto = CO_r2_(resto - m); o.m = CO_r2_(m); f.vs = CO_r2_(f.vs - m); });   // lo ya sugerido no se sugiere dos veces
    sg.txt = sg.l.map(function (o) { var f = R.F[o.k]; return f.doc + (Math.abs(o.m - f.sal) <= CO_TOL_ ? '' : '=' + o.m.toFixed(2)); }).join(', ');
    R.sug[d.k] = sg;
  });
  D.facs.forEach(function (f) { delete f.vs; });
  return R.sug;
}

if (typeof module !== 'undefined') module.exports = { CO_mCalcular_: CO_mCalcular_, CO_mSugerir_: CO_mSugerir_, CO_mAplicar_: CO_mAplicar_, CO_mLeer_: CO_mLeer_, CO_mDeposito_: CO_mDeposito_, CO_mTexto_: CO_mTexto_, CO_mPatron_: CO_mPatron_, CO_mQuien_: CO_mQuien_, CO_mismaOp_: CO_mismaOp_, CO_fm_: CO_fm_, CO_doc_: CO_doc_, CO_r2_: CO_r2_, CO_dia_: CO_dia_, CO_ff_: CO_ff_, CO_sim_: CO_sim_, CO_mNeto_: CO_mNeto_, CO_NO_: CO_NO_, CO_op_: CO_op_, CO_plano_: CO_plano_ };
