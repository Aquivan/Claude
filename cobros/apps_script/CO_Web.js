/**
 * 💰 Cobros · Grupo — CO_Web.js: la ventana (en la hoja y por enlace), el bot de Telegram y las tareas de mantenimiento.
 *   doGet  ?k=llave → la ventana. La llave dura 6 horas desde el último uso; sin llave válida no se muestra nada.
 *   doPost accion 'cobros' → pedido del bot de Telegram, cerrado con la llave del grupo (EMP_abrirSobre_).
 *   doPost accion 'tarea'  → mantenimiento desde GitHub (exige clave; aquí solo está su huella). Devuelve SOLO números.
 */
function CO_llaveNueva_(quien) {
  var tk = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('co_tk_' + tk, String(quien || '').slice(0, 60), CO_.TTL); return tk;
}
function CO_ok_(tk) {
  tk = String(tk || '').replace(/[^a-f0-9]/gi, ''); var c = CacheService.getScriptCache(), v = tk.length === 64 ? c.get('co_tk_' + tk) : null;
  if (v === null) throw new Error('La ventana venció (más de 6 horas sin usarla). Ciérrela y ábrala de nuevo.');
  c.put('co_tk_' + tk, v, CO_.TTL); return v || 'Ventana';
}
function CO_url_() { return typeof CO_DEPLOYMENT_ID_ !== 'undefined' && CO_DEPLOYMENT_ID_ ? 'https://script.google.com/macros/s/' + CO_DEPLOYMENT_ID_ + '/exec' : ''; }
function CO_enlace_(quien) { var u = CO_url_(); return u ? u + '?k=' + CO_llaveNueva_(quien) : ''; }

function CO_html_(tk, modo) {
  var t = HtmlService.createTemplateFromFile('CO_Vista'); t.TK = tk; t.MODO = modo; t.MOTOR = CO_motorTexto_();
  return t.evaluate();
}
/** El mismo motor de la hoja, para que la ventana calcule igual sin preguntar al servidor. */
function CO_motorTexto_() {
  var V = { CO_TOL_: CO_TOL_, CO_NO_: CO_NO_, CO_DETRA_: CO_DETRA_, CO_MOVTIPO_: CO_MOVTIPO_ }, s = Object.keys(V).map(function (k) { return 'var ' + k + '=' + JSON.stringify(V[k]) + ';'; }).join('\n');
  s += '\nvar CO_COMUN_=' + CO_COMUN_.toString() + ';\nvar CO_BANCARIO_=' + CO_BANCARIO_.toString() + ';\n';
  return (s + [CO_r2_, CO_dia_, CO_ff_, CO_fm_, CO_sim_, CO_plano_, CO_op_, CO_doc_, CO_mismaOp_, CO_mCalcular_, CO_mEnCaja_, CO_mDepCaja_, CO_mNeto_, CO_mFactura_, CO_mAvisos_, CO_mCobertura_, CO_mDeposito_, CO_mTexto_, CO_glosa_, CO_mQuien_, CO_mPatron_, CO_mPalabras_,
    CO_mPorNombre_, CO_mIndice_, CO_mCombinar_, CO_mSugerir_, CO_rCv_, CO_rMovs_, CO_rFacturas_, CO_rCuenta_, CO_rNombres_, CO_rSuma_, CO_rPorFactura_, CO_rPorCliente_, CO_rPorEmpresa_, CO_rTotales_].map(function (f) { return f.toString(); }).join('\n')).replace(/<\//g, '<\\/');
}

function doGet(e) {
  var tk = e && e.parameter && e.parameter.k;
  try { CO_ok_(tk); } catch (x) { return ContentService.createTextOutput('Cobros · Grupo. ' + (tk ? 'Este enlace venció. ' : '') + 'Pida un enlace nuevo: menú 💰 Cobros de la hoja, o escriba «cobros» al bot de Telegram.'); }
  return CO_html_(String(tk).replace(/[^a-f0-9]/gi, ''), 'web').setTitle('Cobros · Grupo').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  var sal = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }, d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return sal({ ok: false, error: 'pedido ilegible' }); }
  if (d.accion === 'cobros') {
    var o; try { o = EMP_abrirSobre_(d.sobre); } catch (x) { return sal({ ok: false, error: 'pedido no válido' }); }
    try { return sal(CO_tg_(o)); } catch (x) { return sal({ ok: true, html: '⚠️ ' + CO_h_(x.message), b: [] }); }
  }
  if (d.accion !== 'tarea') return sal({ ok: false, error: 'acción desconocida' });
  if (typeof CO_TAREA_SHA_ === 'undefined' || !CO_TAREA_SHA_ || !d.clave || CO_sha_(d.clave) !== CO_TAREA_SHA_) return sal({ ok: false, error: 'clave incorrecta' });
  try { return sal(CO_tarea_(String(d.tarea || ''), String(d.desde || ''))); } catch (x) { CO_log_('Tarea', x.message); return sal({ ok: false, error: 'falló (el motivo está en la pestaña Registro)' }); }
}
function CO_sha_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join(''); }

/** Solo cantidades: los registros de GitHub son públicos. */
function CO_tarea_(t, desde) {
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'cobros', empresas: CO_empresas_().length };
  if (t === 'preparar') { CO_preparar_(); CO_ayuda_(); CO_dejarUrl_(); return { ok: true, res: 'lista' }; }
  if (desde && (t !== 'actualizar' || !/^20\d\d-\d\d-\d\d$/.test(desde))) return { ok: false, error: 'fecha no válida' };
  if (t === 'actualizar') { CO_preparar_(); if (desde) CO_ponerCfg_('depositosDesde', desde); CO_ayuda_(); CO_dejarUrl_(); var r = CO_actualizar_('Despliegue'); return { ok: true, facturas: r.facs, depositos: r.deps, avisos: r.avisos.length }; }
  if (t === 'estado') {
    var R = CO_estado_(), n = { ok: 0, cuenta: 0, no: 0, sug: 0, libre: 0 }, pr = 0, ms = 0; R.D.deps.forEach(function (d) { var s = CO_mDeposito_(R, d).st; if (d.no && (s === 'libre' || s === 'sug')) pr++; else n[s]++; });
    R.D.facs.forEach(function (f) { if (f.sal > 0) ms++; });
    return { ok: true, facturas: R.D.facs.length, con_saldo: ms, depositos: R.D.deps.length, aplicados: n.ok, a_cuenta: n.cuenta, no_cobro: n.no, con_sugerencia: n.sug, seguros: CO_listaSeguras_(R, '').length, sin_identificar: n.libre, entre_cuentas: pr, avisos: R.D.avisos.length };
  }
  if (t === 'diagnostico') return CO_diagnostico_(CO_estado_());
  return { ok: false, error: 'tarea desconocida' };
}

/** Por qué quedan depósitos sin identificar. Solo cantidades por motivo; ni nombres ni montos. */
function CO_diagnostico_(R) {
  var ini = {}, fin = {}, ix = CO_mIndice_(R.D.facs), gru = CO_empresas_().map(function (e) { return { r: e.ruc, w: CO_mPalabras_(e.nombre).slice(0, 2) }; }), n = {}, mas = function (k) { n[k] = (n[k] || 0) + 1; }, pats = {};
  R.D.facs.forEach(function (f) { if (!ini[f.e] || f.f < ini[f.e]) ini[f.e] = f.f; if (!fin[f.e] || f.f > fin[f.e]) fin[f.e] = f.f; });
  R.D.deps.forEach(function (d) {
    if (R.porDep[d.k] || d.no) return;
    var s = R.sug[d.k];
    if (s) { mas(s.seguro ? 'sug_segura' : !s.c ? 'sug_caja' : !s.l.length ? 'sug_cliente_sin_factura' : /confirme usted/.test(s.w.join()) ? 'sug_solo_monto' : 'sug_con_cliente'); return; }
    mas('libre'); var pat = CO_mPatron_(d.g), g = CO_glosa_(d.g), w = g.split(' ').filter(function (x) { return x.length >= 4 && !CO_BANCARIO_.test(x); });
    if (!ini[d.e]) mas('libre_empresa_sin_facturas'); else if (d.f < ini[d.e]) mas('libre_antes_de_la_primera_factura');
    if (d.r) mas('libre_ruc_que_no_es_cliente');
    if (gru.some(function (e) { return e.r !== d.e && (d.r ? d.r === e.r : e.w.length && e.w.every(function (x) { return (' ' + g + ' ').indexOf(' ' + x + ' ') >= 0; })); })) mas('libre_de_otra_empresa_del_grupo');
    if (!pat) mas('libre_sin_nombre_en_banco'); else { pats[pat] = (pats[pat] || 0) + 1; mas(w.some(function (x) { return ix.pal[x]; }) ? 'libre_nombre_parecido_a_cliente' : 'libre_nombre_desconocido'); }
    mas(/EFECTIVO|CASH/.test(g) ? 'glosa_efectivo' : /YAPE|PLIN/.test(g) ? 'glosa_yape_plin' : /CHEQ/.test(g) ? 'glosa_cheque' : /INTERB|CCE|OTRO BANCO|BCO/.test(g) ? 'glosa_interbancario' : /TRAN|TRF|ABON|DEP/.test(g) ? 'glosa_transferencia' : 'glosa_otra');
    mas('libre_mes_' + d.f.slice(0, 7)); mas('libre_moneda_' + d.mo);
  });
  var rep = Object.keys(pats).map(function (k) { return pats[k]; }).sort(function (a, b) { return b - a; });
  n.nombres_distintos = rep.length; n.los_10_mas_repetidos = rep.slice(0, 10).reduce(function (s, x) { return s + x; }, 0);
  n.empresas_con_facturas = Object.keys(ini).length; n.clientes = Object.keys(ix.ruc).length;
  n.primera_factura = Object.keys(ini).map(function (e) { return ini[e].slice(0, 7); }).sort().join(' '); n.bot_listo = CO_ss_().createDeveloperMetadataFinder().withKey('CO_WEB').find().length;
  n.ok = true; return n;
}

/** Deja en los metadatos de la hoja la dirección de su aplicación web: así la encuentra el bot de Telegram. */
function CO_dejarUrl_() {
  var id = typeof CO_DEPLOYMENT_ID_ !== 'undefined' ? CO_DEPLOYMENT_ID_ : ''; if (!id) return;
  var ss = CO_ss_(), m = ss.createDeveloperMetadataFinder().withKey('CO_WEB').find();
  if (m.length) { if (m[0].getValue() !== id) m[0].setValue(id); } else ss.addDeveloperMetadata('CO_WEB', id);
}

/* ------------------------------------------------------------ lo que llama la ventana (siempre con su llave) */

function CO_vivo_(D) { D = D || { apls: CO_leerT_(CO_.T_APL), avisos: CO_leerT_(CO_.T_AVI), reglas: CO_leerT_(CO_.T_RGL) }; return { apls: D.apls, avisos: D.avisos.map(function (a) { return a; }), reglas: D.reglas }; }

function CO_wDatos(tk) {
  CO_ok_(tk); try { CO_dejarUrl_(); } catch (e) {}
  var D = CO_datos_(), u = CO_ultimoLote_(); D.ult = u ? u.que : ''; D.ia = CO_si_(CO_cfg_().iaLeer);
  D.empresas = CO_empresas_().map(function (e) { return { ruc: e.ruc, nombre: e.nombre }; });
  return JSON.stringify(D);
}

function CO_wHacer(tk, op, o) {
  var quien = CO_ok_(tk), r; o = o || {};
  var archivo = function (b) { return { ok: true, b64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType(), nombre: b.getName() }; };
  try {
    if (op === 'pintar') { CO_pintar_(); return JSON.stringify({ ok: true }); }
    if (op === 'leer') return JSON.stringify({ ok: true, v: CO_leerVoucher_(o.b64, o.mime) });
    if (op === 'pdf' || op === 'xls') { var R = CO_mCalcular_(CO_datos_()), q = CO_q_(o); return JSON.stringify(archivo(op === 'pdf' ? CO_pdf_(R, q) : CO_excel_(R, q))); }
    if (op === 'actualizar') { r = CO_actualizar_(quien); return JSON.stringify({ ok: true, msg: r.facs + ' facturas y ' + r.deps + ' depósitos.' + (r.avisos.length ? ' ' + r.avisos.join(' ') : ''), todo: true }); }
    r = op === 'aplicar' ? CO_aplicar_(o.d, o, quien) : op === 'seguras' ? CO_aplicarSeguras_(o.e || '', quien) : op === 'registrar' ? CO_registrar_(o, quien) : op === 'borrar' ? CO_borrarAviso_(o.id, quien) :
      op === 'antes' ? CO_darPorCobradas_(o.ks || [], '', quien) : op === 'deshacer' ? CO_deshacer_(quien) : { ok: false, error: 'No conozco esa acción.' };
    if (r.ok) { r.vivo = CO_vivo_(); var u = CO_ultimoLote_(); r.ult = u ? u.que : ''; }
  } catch (e) { r = { ok: false, error: e.message }; }
  return JSON.stringify(r);
}
function CO_q_(o) { return { t: /^(fac|cli|emp)$/.test(o.t) ? o.t : 'fac', c: String(o.c || ''), e: String(o.e || ''), ver: /^(sal|ven|can)$/.test(o.ver) ? o.ver : '', mon: /^(PEN|USD)$/.test(o.mon) ? o.mon : '', res: !!o.res, desde: CO_iso_(o.desde), hasta: CO_iso_(o.hasta) }; }
