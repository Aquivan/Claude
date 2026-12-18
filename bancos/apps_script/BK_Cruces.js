/**
 * 🏦 Bancos · Grupo — BK_Cruces.js: SEGUNDA ETAPA, cruces sin vouchers (opcional: ⚙️ Config → cruces).
 *
 * Cada movimiento del banco se busca en otras hojas del grupo, que SOLO se leen (nunca se cambian):
 *   1) 🏦 Detracciones · Grupo (constancias de SUNAT): lo que nos depositaron (abono en la cuenta del Banco de la Nación) y lo
 *      que pagamos (cargo), por empresa, monto y fecha (± días de ⚙️ Config). También un pago de varias detracciones juntas.
 *   2) 📄 Declaraciones · Grupo (pagos a SUNAT): por N° de operación; si no, por monto y fecha de presentación.
 *   3) ⚡ Kontaflux (Compras · Grupo y Ventas · Grupo): abonos ↔ ventas y cargos ↔ compras, por el total, el total menos la
 *      detracción o menos la retención del 3 %, con la fecha de la factura antes del movimiento.
 * Resultado en la columna «🔗 Cruce» de 🔎 Movimientos (✅ cruzado · 🟡 posible: usted elige · ⬜ sin pareja) y en la pestaña
 * 🔗 Cruces (resumen por empresa, lo que hay que elegir y lo que está en las otras hojas sin movimiento en el banco).
 * Lo que usted elige en 🔗 Cruces se guarda (pestaña oculta _CruElige) y se respeta en cada vuelta. «🗑️ Quitar cruces» deshace.
 * Si algo falla, se anota en 🩺 Registro y el resto de la hoja sigue igual.
 */

var BK_CRU_ = {
  H: '🔗 Cruces', H_ELIGE: '_CruElige',
  FUENTES: {
    det: { cfg: 'hojaDetracciones', busca: 'Detracciones', rx: /Detracciones\s*·\s*Grupo/i, nombre: 'Detracciones · Grupo' },
    dec: { cfg: 'hojaDeclaraciones', busca: 'Declaraciones', rx: /Declaraciones\s*·\s*Grupo/i, nombre: 'Declaraciones · Grupo' },
    kf: { cfg: 'hojaKontaflux', busca: 'Kontaflux', rx: /Kontaflux/i, nombre: '⚡ Kontaflux' }
  },
  // tipos de movimiento que no son el pago de una factura (no se buscan en compras/ventas ni salen «sin pareja»)
  NO_FACTURA: /^(ITF|Comisión|Interés|Préstamo|Planilla|Cambio de moneda|Retiro|Tarjeta)/,
  SIN_PAREJA: /^(Detracción|Pago SUNAT|Transferencia|Depósito|Pago a proveedores|Cheque|Yape|Otro)/,
  PALABRAS_COMUNES: /^(SOCIEDAD|ANONIMA|CERRADA|EMPRESA|EMPRESAS|COMERCIAL|CORPORACION|GRUPO|PERU|PERUANA|SERVICIOS|SERVICIO|INVERSIONES|DISTRIBUIDORA|INDUSTRIAL|INDUSTRIAS|NEGOCIOS|LIMITADA|RESPONSABILIDAD|INDIVIDUAL|IMPORT|EXPORT|IMPORTACIONES|EXPORTACIONES|TRANSPORTES|GENERALES|GENERAL|COMPANIA|INTERNACIONAL|SOLUCIONES|PRODUCTOS|ASOCIADOS|CONSORCIO|TRANSF|TRANSFERENCIA|ABONO|CARGO|PAGO|DEPOSITO|CUENTA)$/
};

/* ------------------------------------------------------------ menú */

function BK_menuCruzar() {
  var r = BK_cruzar_();
  var ui = SpreadsheetApp.getUi();
  if (!r.ok) { ui.alert('🔗 Cruces', r.error || 'No se pudo cruzar.', ui.ButtonSet.OK); return; }
  ui.alert('🔗 Cruces', '✅ Cruzados: ' + r.ok_n + '\n🟡 Por elegir: ' + r.posibles + '\n⬜ Sin pareja: ' + r.sin + '\n\n' + r.fuentes.join('\n') +
    '\n\nEl detalle está en la pestaña 🔗 Cruces y en la columna «🔗 Cruce» de 🔎 Movimientos.', ui.ButtonSet.OK);
}

function BK_menuQuitarCruces() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('🗑️ Quitar cruces', 'Se borra la columna «🔗 Cruce» de los movimientos y la pestaña 🔗 Cruces. Lo que usted eligió a mano se conserva ' +
    '(se vuelve a usar si cruza otra vez). No cambia nada en las otras hojas. ¿Seguir?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  BK_cruQuitar_();
  ui.alert('Listo: cruces quitados. Para volver: menú 🏦 Bancos → 🔗 Cruzar ahora.');
}

function BK_cruQuitar_() {
  var h = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_), n = h.getLastRow() - 1, ic = BK_MCOLS_.indexOf('cruce');
  if (n > 0) h.getRange(2, ic + 1, n, 1).clearContent();
  var ss = BK_ss_(), t = ss.getSheetByName(BK_CRU_.H);
  if (t) ss.deleteSheet(t);
  BK_props_().deleteProperty('BK_CRU_RES');
}

/* ------------------------------------------------------------ el proceso completo (hoja) */

/** Lee las otras hojas, cruza y escribe. → {ok, ok_n, posibles, sin, fuentes[], error} (solo números y nombres de hojas). */
function BK_cruzar_(opc) {
  opc = opc || {};
  var cfg = BK_cfg_();
  if (!BK_si_(cfg.cruces)) return { ok: false, error: 'Los cruces están apagados (⚙️ Config → cruces = NO).' };
  var F = BK_cruFuentes_(cfg);
  var elige = BK_cruElecciones_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return { ok: false, error: 'La hoja está ocupada (llegan resultados del robot): intente en un minuto.' };
  var res;
  try {
    var h = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_), n = h.getLastRow() - 1;
    var v = n > 0 ? h.getRange(2, 1, n, BK_MCOLS_.length).getValues() : [];
    var M = v.map(function (f, i) { var o = { i: i }; BK_MCOLS_.forEach(function (c, j) { o[c] = f[j]; }); return o; });
    res = BK_cruMotor_(M, F, { dias: +cfg.cruceDias || 3, diasFactura: +cfg.cruceDiasFactura || 120, cobertura: BK_cruCobertura_(BK_soloEstados_(BK_arch_())) }, elige);
    if (n > 0) h.getRange(2, BK_MCOLS_.indexOf('cruce') + 1, n, 1).setNumberFormat('@').setValues(res.mov.map(function (r) { return [r ? r.t : '']; }));
  } finally { lock.releaseLock(); }
  try { BK_cruHoja_(M, res, F); } catch (e) { BK_log_('⚠️ Cruces', 'pestaña 🔗 Cruces: ' + e.message); }
  var c = res.cuenta;
  var fuentes = F.avisos.slice();
  BK_props_().setProperty('BK_CRU_RES', JSON.stringify({ ok: c.ok, posibles: c.posibles, sin: c.sin, cuando: BK_ahora_() }));
  BK_log_('🔗 Cruces', '✅ ' + c.ok + ' · 🟡 ' + c.posibles + ' · ⬜ ' + c.sin + ' · ' + fuentes.join(' · '));
  return { ok: true, ok_n: c.ok, posibles: c.posibles, sin: c.sin, fuentes: fuentes, por: c.por };
}

/* ------------------------------------------------------------ leer las otras hojas (solo lectura) */

/** La hoja de una fuente: el enlace o ID de ⚙️ Config; si está vacío, se busca en Drive por su nombre (y se recuerda). */
function BK_cruAbrir_(clave, cfg) {
  var f = BK_CRU_.FUENTES[clave], v = String(cfg[f.cfg] || '').trim(), p = BK_props_();
  var id = (v.match(/[-\w]{25,}/) || [])[0];
  if (/^NO$/i.test(v)) return null;
  if (!id) id = p.getProperty('BK_CRU_ID_' + clave);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { if (v) throw new Error('no se pudo abrir la hoja de ⚙️ Config → ' + f.cfg); } }
  var it = DriveApp.searchFiles('title contains "' + f.busca + '" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false'), mejor = null;
  while (it.hasNext()) {
    var x = it.next();
    if (f.rx.test(x.getName()) && (!mejor || x.getLastUpdated() > mejor.getLastUpdated())) mejor = x;
  }
  if (!mejor) return null;
  p.setProperty('BK_CRU_ID_' + clave, mejor.getId());
  return SpreadsheetApp.openById(mejor.getId());
}

/** Tabla de una pestaña como objetos, por los títulos de la fila «filaTit». */
function BK_cruTabla_(sh, filaTit) {
  if (!sh || sh.getLastRow() <= filaTit) return { filas: [], col: {} };
  var nc = sh.getLastColumn(), v = sh.getRange(filaTit, 1, sh.getLastRow() - filaTit + 1, nc).getValues();
  var col = {};
  v[0].forEach(function (t, i) { col[String(t).trim()] = i; });
  return { filas: v.slice(1), col: col, links: null, sh: sh };
}

function BK_cruRuc_(x) { return String(x === null || x === undefined ? '' : x).replace(/\.0+$/, '').replace(/\D/g, ''); }
function BK_cruFecha_(x) {
  if (x instanceof Date) return new Date(x.getFullYear(), x.getMonth(), x.getDate());
  var m = String(x || '').match(/^(\d{4})-(\d{2})-(\d{2})/) || String(x || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  return m[1].length === 4 ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(+m[3], +m[2] - 1, +m[1]);
}
function BK_cruNum_(x) { var n = typeof x === 'number' ? x : Number(String(x || '').replace(/,/g, '')); return isFinite(n) ? n : 0; }

/** {det:[], dec:[], fac:[], avisos:[]} — cada fuente por separado: si una falla, las demás siguen. */
function BK_cruFuentes_(cfg) {
  var F = { det: [], dec: [], fac: [], avisos: [] };
  // 1) detracciones
  try {
    var ss = BK_cruAbrir_('det', cfg);
    if (!ss) F.avisos.push('Detracciones · Grupo: no encontrada (ponga su enlace en ⚙️ Config → hojaDetracciones)');
    else {
      var T = BK_cruTabla_(ss.getSheetByName('Detracciones'), 3), c = T.col;
      var pdf = c['Constancia PDF'] !== undefined && T.filas.length ? T.sh.getRange(4, c['Constancia PDF'] + 1, T.filas.length, 1).getRichTextValues() : [];
      T.filas.forEach(function (r, i) {
        var rol = String(r[c['Rol']] || ''), compra = /pagu|adquir|COMPRA/i.test(rol);
        var monto = BK_cruNum_(r[c['Monto S/']]), fe = BK_cruFecha_(r[c['Fecha de pago']]);
        if (!monto || !fe) return;
        var u = pdf[i] && pdf[i][0] && pdf[i][0].getLinkUrl ? pdf[i][0].getLinkUrl() : '';
        F.det.push({ clave: 'D|' + BK_cruRuc_(r[c['RUC empresa']]) + '|' + String(r[c['Constancia']]), empresa_ruc: BK_cruRuc_(r[c['RUC empresa']]), rol: compra ? 'C' : 'V',
          fecha: fe, monto: monto, constancia: String(r[c['Constancia']] || ''), comprobante: String(r[c['Comprobante']] || ''),
          nombre: String(compra ? r[c['Proveedor']] : r[c['Adquiriente']]) || '', url: u || '' });
      });
      F.avisos.push('Detracciones · Grupo: ' + F.det.length + ' constancias');
    }
  } catch (e) { F.avisos.push('Detracciones · Grupo: ' + e.message); }
  // 2) declaraciones y pagos a SUNAT
  try {
    var sd = BK_cruAbrir_('dec', cfg);
    if (!sd) F.avisos.push('Declaraciones · Grupo: no encontrada (ponga su enlace en ⚙️ Config → hojaDeclaraciones)');
    else {
      var D = BK_cruTabla_(sd.getSheetByName('📄 Declaraciones'), 1), d = D.col, vistos = {};
      D.filas.forEach(function (r) {
        var monto = BK_cruNum_(r[d['Importe pagado (banco)']]), fe = BK_cruFecha_(r[d['Fecha presentación']]), orden = String(r[d['N° orden']] || '');
        var soloTotal = !(monto > 0);
        if (soloTotal) monto = BK_cruNum_(r[d['Total pagado']]);   // sin «importe pagado (banco)»: se prueba con el total pagado (solo ✅ si el banco dice SUNAT)
        if (!(monto > 0) || !fe || vistos[orden]) return;
        if (orden) vistos[orden] = 1;
        F.dec.push({ clave: 'S|' + BK_cruRuc_(r[d['RUC']]) + '|' + orden, empresa_ruc: BK_cruRuc_(r[d['RUC']]), fecha: fe, monto: monto,
          banco: String(r[d['Banco']] || ''), operacion: String(r[d['N° operación']] || ''), form: String(r[d['Formulario']] || ''),
          periodo: String(r[d['Periodo']] || ''), orden: orden, soloTotal: soloTotal });
      });
      F.avisos.push('Declaraciones · Grupo: ' + F.dec.length + ' pagos');
    }
  } catch (e) { F.avisos.push('Declaraciones · Grupo: ' + e.message); }
  // 3) facturas de Kontaflux (pestañas ocultas _GVentas / _GCompras)
  try {
    var sk = BK_cruAbrir_('kf', cfg);
    if (!sk) F.avisos.push('Kontaflux: no encontrada (ponga su enlace en ⚙️ Config → hojaKontaflux)');
    else {
      [['V', '_GVentas'], ['C', '_GCompras']].forEach(function (x) {
        var K = BK_cruTabla_(sk.getSheetByName(x[1]), 1), k = K.col, n0 = F.fac.length;
        K.filas.forEach(function (r) {
          var tipo = String(r[k['Tipo']] || ''), sire = String(r[k['📋 Registro SIRE']] || '');
          if (/^0?[78]\b|cr[eé]dito|d[eé]bito/i.test(tipo) || /^🟡/.test(sire)) return;   // notas y «No anotadas»: no
          var fe = BK_cruFecha_(r[k['Fecha']]);
          if (!fe) return;
          var mon = /US|\$|DOL/i.test(String(r[k['Mon.']] || '')) ? 'USD' : 'PEN';
          var total = BK_cruNum_(mon === 'USD' ? r[k['Total']] : r[k['Total S/']]);
          var neto = mon === 'PEN' && r[k['Neto S/']] !== '' && r[k['Neto S/']] !== undefined ? BK_cruNum_(r[k['Neto S/']]) : total;
          var det = mon === 'PEN' ? BK_cruNum_(r[k['Det. S/']]) : 0;
          var montos = [{ v: neto, como: '' }];
          if (Math.abs(total - neto) > 0.005) montos.push({ v: total, como: ' · sin la nota de crédito' });
          if (det > 0) montos.push({ v: neto - det, como: ' · menos la detracción' });
          if (mon === 'PEN' && !det && neto > 700) montos.push({ v: Math.round(neto * 97) / 100, como: ' · menos la retención 3 %' });
          F.fac.push({ clave: x[0] + '|' + BK_cruRuc_(r[k['RUC empresa']]) + '|' + BK_cruRuc_(r[k['RUC']]) + '|' + String(r[k['Serie-N°']]),
            lado: x[0], empresa_ruc: BK_cruRuc_(r[k['RUC empresa']]), fecha: fe, serie: String(r[k['Serie-N°']] || ''), ruc: BK_cruRuc_(r[k['RUC']]),
            nombre: String(r[k['Nombre']] || ''), moneda: mon, montos: montos.filter(function (m) { return m.v > 0; }) });
        });
        F.avisos.push('Kontaflux ' + (x[0] === 'V' ? 'ventas' : 'compras') + ': ' + (F.fac.length - n0) + ' comprobantes');
      });
    }
  } catch (e) { F.avisos.push('Kontaflux: ' + e.message); }
  return F;
}

/** Qué meses tienen estado de cuenta, por empresa: {ruc|AAAAMM: {todos:1, nacion:1}} (para decir «falta en el banco» solo si hay banco). */
function BK_cruCobertura_(A) {
  var o = {};
  A.forEach(function (a) {
    if (!a.empresa_ruc || !a.periodo || a.estado === 'error') return;
    var k = String(a.empresa_ruc) + '|' + String(a.periodo).slice(0, 6), x = o[k] || (o[k] = {});
    x.todos = 1;
    if (/naci[oó]n/i.test(String(BK_nombreBanco_(a.banco)))) x.nacion = 1;
  });
  return o;
}

/* ------------------------------------------------------------ el motor (sin hojas: se puede probar solo) */

/**
 * M: movimientos (como en _Mov, con «i» = posición); F: {det, dec, fac}; o: {dias, diasFactura, cobertura}; elige: {claveMov: claveFuente | '✖'}.
 * → {mov: [{e:'ok'|'posible'|'sin', t:texto, cands:[{clave, txt}], clave}|null por movimiento], falta: [fuentes sin movimiento], cuenta}
 */
function BK_cruMotor_(M, F, o, elige) {
  var DIA = 86400000, dias = o.dias || 3, diasF = o.diasFactura || 120, cob = o.cobertura || {};
  elige = elige || {};
  var cent = function (x) { return Math.round(Math.abs(Number(x) || 0) * 100); };
  var fecha = function (x) { return x instanceof Date ? new Date(x.getFullYear(), x.getMonth(), x.getDate()) : BK_cruFecha_(x); };
  var dd = function (a, b) { return Math.round((a - b) / DIA); };
  var fmtF = function (d) { return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); };
  var plano = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); };
  var res = M.map(function () { return null; }), usado = {}, reservado = {};
  var mv = [];
  M.forEach(function (m, i) {
    var f = fecha(m.fecha), cargo = Number(m.cargo) || 0, abono = Number(m.abono) || 0;
    if (!m.arch || String(m.dup) === '1' || !f || (!cargo && !abono) || !String(m.empresa_ruc || '')) return;   // sin empresa no se puede cruzar
    var x = { i: i, f: f, lado: cargo > 0 ? 'C' : 'A', c: cent(cargo > 0 ? cargo : abono), emp: String(m.empresa_ruc || ''), banco: String(m.banco || ''),
      mon: /US|\$|DOL/i.test(String(m.moneda || '')) ? 'USD' : 'PEN', tipo: String(m.tipo || ''), d: plano(m.descripcion), op: String(m.operacion || '').replace(/\D/g, '').replace(/^0+/, ''),
      ruc: BK_cruRuc_(m.ruc) };
    x.clave = [x.emp, BK_normCuenta_(m.cuenta), fmtF(f), cargo, abono, String(m.operacion || '')].join('|');
    mv.push(x);
  });
  var porClave = {};
  mv.forEach(function (x) { porClave[x.clave] = x; });
  // lo elegido a mano: la fuente queda reservada para ese movimiento; «✖» = sin pareja
  Object.keys(elige).forEach(function (k) { if (porClave[k] && elige[k] && elige[k] !== '✖') reservado[elige[k]] = k; });
  var libre = function (x) { return !res[x.i] && elige[x.clave] !== '✖'; };
  var puede = function (fuente, x) { return !usado[fuente] && (!reservado[fuente] || reservado[fuente] === x.clave); };
  var marcar = function (x, fuente, txt, extra) {
    res[x.i] = { e: 'ok', t: '✅ ' + txt + (extra || '') + (elige[x.clave] === fuente ? ' (elegido)' : ''), clave: x.clave, fuente: fuente };
    usado[fuente] = x.i;
  };
  var posible = function (x, fuente, txt) {
    var p = x.pos || (x.pos = []);
    if (!p.some(function (q) { return q.clave === fuente; })) p.push({ clave: fuente, txt: txt });
  };
  var idx = {};
  mv.forEach(function (x) { var k = x.emp + '|' + x.lado + '|' + x.c; (idx[k] || (idx[k] = [])).push(x); });
  var buscar = function (emp, lado, c, f, desde, hasta, filtro) {
    return (idx[emp + '|' + lado + '|' + c] || []).filter(function (x) { var k = dd(x.f, f); return libre(x) && !NO_IMPUESTO.test(x.tipo) && k >= desde && k <= hasta && (!filtro || filtro(x)); })
      .sort(function (a, b) { return Math.abs(dd(a.f, f)) - Math.abs(dd(b.f, f)) || a.i - b.i; });
  };
  var elegido = function (cands, fuente) { for (var i = 0; i < cands.length; i++) if (elige[cands[i].clave] === fuente) return cands[i]; return null; };
  var esBN = function (x) { return /naci[oó]n/i.test(x.banco); };
  var NO_IMPUESTO = /^(ITF|Comisión|Interés|Préstamo|Planilla|Cambio de moneda)/;   // nunca son una detracción ni un pago a SUNAT

  // 1) detracciones
  var detTxt = function (d) { return 'Detracción ' + (d.rol === 'V' ? 'recibida' : 'pagada') + ' · const. ' + d.constancia + (d.comprobante ? ' · ' + d.comprobante : '') + (d.nombre ? ' · ' + d.nombre : ''); };
  (F.det || []).slice().sort(function (a, b) { return a.fecha - b.fecha; }).forEach(function (d) {
    if (usado[d.clave] !== undefined) return;
    var cands = buscar(d.empresa_ruc, d.rol === 'V' ? 'A' : 'C', cent(d.monto), d.fecha, -dias, dias, d.rol === 'V' ? esBN : null)
      .filter(function (x) { return puede(d.clave, x); });
    if (!cands.length) return;
    var x = elegido(cands, d.clave) || cands.filter(function (y) { return y.tipo === 'Detracción' || /DETRAC|SPOT/.test(y.d); })[0];
    if (!x && d.rol === 'V') x = cands[0];                       // abono en la cuenta del Banco de la Nación: es la detracción
    if (x) marcar(x, d.clave, detTxt(d)); else cands.forEach(function (y) { posible(y, d.clave, detTxt(d)); });
  });
  // varias detracciones pagadas juntas el mismo día (un solo cargo)
  var lotes = {};
  (F.det || []).forEach(function (d) { if (d.rol === 'C' && usado[d.clave] === undefined) { var k = d.empresa_ruc + '|' + fmtF(d.fecha); (lotes[k] || (lotes[k] = [])).push(d); } });
  Object.keys(lotes).forEach(function (k) {
    var l = lotes[k];
    if (l.length < 2) return;
    var c = l.reduce(function (s, d) { return s + cent(d.monto); }, 0), fl = 'DL|' + k;
    var cands = buscar(l[0].empresa_ruc, 'C', c, l[0].fecha, -dias, dias).filter(function (x) { return puede(fl, x); });
    if (!cands.length) return;
    var txt = l.length + ' detracciones pagadas juntas · const. ' + l.map(function (d) { return d.constancia; }).join(', ');
    var x = elegido(cands, fl) || cands.filter(function (y) { return y.tipo === 'Detracción' || /DETRAC|SPOT/.test(y.d); })[0];
    if (x) { marcar(x, fl, txt); l.forEach(function (d) { usado[d.clave] = x.i; }); } else cands.forEach(function (y) { posible(y, fl, txt); });
  });

  // 2) pagos a SUNAT
  var decTxt = function (s) { return 'Pago SUNAT · ' + (s.form ? 'formulario ' + s.form + ' ' : '') + s.periodo + ' · orden ' + s.orden; };
  var esSunat = function (y) { return y.tipo === 'Pago SUNAT' || /SUNAT|TRIBUT|IMPUEST|\bNPS\b|DETRAC|RENTA|\bIGV\b/.test(y.d) || esBN(y); };   // de la cuenta de detracciones solo se pagan tributos
  (F.dec || []).slice().sort(function (a, b) { return a.fecha - b.fecha; }).forEach(function (s) {
    var op = String(s.operacion || '').replace(/\D/g, '').replace(/^0+/, '');
    if (op.length >= 4) {
      var porOp = mv.filter(function (x) { return libre(x) && !NO_IMPUESTO.test(x.tipo) && x.emp === s.empresa_ruc && x.lado === 'C' && puede(s.clave, x) && Math.abs(x.c - cent(s.monto)) <= 100 &&
        (x.op === op || x.d.indexOf(op) >= 0) && Math.abs(dd(x.f, s.fecha)) <= 10; });
      if (porOp.length) { marcar(porOp[0], s.clave, decTxt(s), ' · por N° de operación'); return; }
    }
    var cands = buscar(s.empresa_ruc, 'C', cent(s.monto), s.fecha, -2, dias).filter(function (x) { return puede(s.clave, x); });
    if (!cands.length) return;
    var x = elegido(cands, s.clave) || cands.filter(esSunat)[0];
    if (x) marcar(x, s.clave, decTxt(s)); else cands.forEach(function (y) { posible(y, s.clave, decTxt(s)); });
  });
  var lotesS = {};
  (F.dec || []).forEach(function (s) { if (usado[s.clave] === undefined) { var k = s.empresa_ruc + '|' + fmtF(s.fecha); (lotesS[k] || (lotesS[k] = [])).push(s); } });
  Object.keys(lotesS).forEach(function (k) {
    var l = lotesS[k];
    if (l.length < 2) return;
    var c = l.reduce(function (t, s) { return t + cent(s.monto); }, 0), fl = 'SL|' + k;
    var cands = buscar(l[0].empresa_ruc, 'C', c, l[0].fecha, -2, dias).filter(function (x) { return puede(fl, x); });
    var x = elegido(cands, fl) || cands.filter(esSunat)[0];
    var txt = l.length + ' pagos SUNAT juntos · orden ' + l.map(function (s) { return s.orden; }).join(', ');
    if (x) { marcar(x, fl, txt); l.forEach(function (s) { usado[s.clave] = x.i; }); } else cands.forEach(function (y) { posible(y, fl, txt); });
  });

  // 3) facturas: abonos ↔ ventas, cargos ↔ compras
  var fidx = {};
  (F.fac || []).forEach(function (fa) {
    fa.montos.forEach(function (m) { var k = fa.empresa_ruc + '|' + (fa.lado === 'V' ? 'A' : 'C') + '|' + fa.moneda + '|' + cent(m.v); (fidx[k] || (fidx[k] = [])).push({ fa: fa, como: m.como }); });
  });
  var facTxt = function (fa, como) { return (fa.lado === 'V' ? 'Venta ' : 'Compra ') + fa.serie + (fa.nombre ? ' · ' + fa.nombre : '') + ' · ' + fmtF(fa.fecha) + (como || ''); };
  var palabras = function (nombre) {
    return plano(nombre).split(' ').filter(function (w) { return w.length >= 4 && !BK_CRU_.PALABRAS_COMUNES.test(w) && !/^\d+$/.test(w); });
  };
  var fuerte = function (x, fa) {
    if (x.ruc && x.ruc === fa.ruc) return true;
    if (fa.ruc && fa.ruc.length === 11 && x.d.indexOf(fa.ruc) >= 0) return true;
    var sn = plano(fa.serie).replace(/ /g, '-'), num = (sn.match(/(\d+)$/) || [])[1];
    if (num && num.length >= 3 && new RegExp('\\b' + plano(fa.serie).split(' ')[0] + '\\W?0*' + num + '\\b').test(x.d)) return true;
    var ws = palabras(fa.nombre), dw = x.d.split(' ');
    return ws.some(function (w) { return dw.some(function (t) { return t === w || (t.length >= 5 && (w.indexOf(t) === 0 || t.indexOf(w) === 0)); }); });
  };
  var candFac = function (x) {
    if (!libre(x) || BK_CRU_.NO_FACTURA.test(x.tipo) || x.tipo === 'Detracción' || x.tipo === 'Pago SUNAT') return [];
    return (fidx[x.emp + '|' + x.lado + '|' + x.mon + '|' + x.c] || []).filter(function (c) {
      var k = dd(x.f, c.fa.fecha);
      return k >= -5 && k <= diasF && puede(c.fa.clave, x);
    }).sort(function (a, b) { return Math.abs(dd(x.f, a.fa.fecha)) - Math.abs(dd(x.f, b.fa.fecha)); });
  };
  var orden = mv.slice().sort(function (a, b) { return a.f - b.f || a.i - b.i; });
  // primero lo elegido y lo seguro (RUC, nombre o número de factura en la descripción), luego lo único con céntimos, y lo demás queda 🟡
  orden.forEach(function (x) {
    var cs = candFac(x);
    if (!cs.length) return;
    var e = cs.filter(function (c) { return elige[x.clave] === c.fa.clave; })[0] || cs.filter(function (c) { return fuerte(x, c.fa); })[0];
    if (e) marcar(x, e.fa.clave, facTxt(e.fa, e.como));
  });
  // «por monto y fecha» solo si es de a uno por ambos lados: el movimiento tiene una sola factura posible Y esa factura
  // no le sirve a ningún otro movimiento (pagos que se repiten con el mismo monto quedan 🟡 para elegir)
  var candDe = {}, usos = {};
  orden.forEach(function (x) {
    var u = {}; candFac(x).forEach(function (c) { u[c.fa.clave] = c; });
    candDe[x.i] = u;
    Object.keys(u).forEach(function (k) { usos[k] = (usos[k] || 0) + 1; });
  });
  orden.forEach(function (x) {
    var u = candDe[x.i], ks = Object.keys(u);
    if (ks.length === 1 && usos[ks[0]] === 1 && (x.c % 100 !== 0 || x.c >= 10000) && libre(x) && puede(ks[0], x)) {   // redondo: desde S/ 100
      var c = u[ks[0]]; marcar(x, c.fa.clave, facTxt(c.fa, c.como), ' · por monto y fecha');
    }
  });
  // pareja más cercana por ambos lados: el movimiento y su factura anterior más próxima se eligen uno al otro, sin empates
  // (cobros que se repiten cada mes con el mismo monto: cada uno con la factura de su mes)
  var mejor = {};
  var cercanas = function (x) { return candFac(x).filter(function (c) { return dd(x.f, c.fa.fecha) >= 0; }); };
  orden.forEach(function (x) {
    if (!libre(x) || x.c % 100 === 0) return;
    cercanas(x).forEach(function (c) {
      var k = dd(x.f, c.fa.fecha), b = mejor[c.fa.clave];
      if (!b || k < b.k) mejor[c.fa.clave] = { x: x, k: k, empate: false }; else if (k === b.k && b.x !== x) b.empate = true;
    });
  });
  orden.forEach(function (x) {
    if (!libre(x) || x.c % 100 === 0) return;
    var cs = cercanas(x);
    if (!cs.length) return;
    var c = cs[0], b = mejor[c.fa.clave];
    if (cs[1] && cs[1].fa.clave !== c.fa.clave && dd(x.f, cs[1].fa.fecha) === dd(x.f, c.fa.fecha)) return;   // dos facturas igual de cerca
    if (b && b.x === x && !b.empate && puede(c.fa.clave, x)) marcar(x, c.fa.clave, facTxt(c.fa, c.como), ' · por monto y fecha');
  });
  orden.forEach(function (x) { candFac(x).slice(0, 6).forEach(function (c) { posible(x, c.fa.clave, facTxt(c.fa, c.como)); }); });

  // resultado por movimiento
  var cuenta = { ok: 0, posibles: 0, sin: 0, por: {} };
  var porEmp = function (x) { var k = x.emp + '|' + x.f.getFullYear(); return cuenta.por[k] || (cuenta.por[k] = { det: 0, sunat: 0, venta: 0, compra: 0, posibles: 0, sin: 0, faltaDet: 0, faltaSunat: 0 }); };
  mv.forEach(function (x) {
    var r = res[x.i], p = porEmp(x);
    if (r && r.e === 'ok') {
      cuenta.ok++;
      var f0 = r.fuente.charAt(0);
      if (f0 === 'D') p.det++; else if (f0 === 'S') p.sunat++; else if (f0 === 'V') p.venta++; else p.compra++;
      return;
    }
    var pos = (x.pos || []).filter(function (q) { return usado[q.clave] === undefined; });
    if (elige[x.clave] === '✖') { res[x.i] = { e: 'sin', t: '⬜ Sin pareja (marcado a mano)', clave: x.clave }; cuenta.sin++; p.sin++; return; }
    if (pos.length) {
      res[x.i] = { e: 'posible', t: '🟡 ' + (pos.length === 1 ? 'Posible: ' + pos[0].txt : pos.length + ' posibles: ' + pos.map(function (q) { return q.txt.split(' · ').slice(0, 2).join(' '); }).join(' | ')),
        cands: pos, clave: x.clave };
      cuenta.posibles++; p.posibles++;
      return;
    }
    if (BK_CRU_.SIN_PAREJA.test(x.tipo)) { res[x.i] = { e: 'sin', t: '⬜ Sin pareja', clave: x.clave }; cuenta.sin++; p.sin++; }
  });
  // lo que está en las otras hojas y no apareció en el banco (solo meses con estado de cuenta de esa empresa)
  var falta = [], enDuda = {};
  mv.forEach(function (x) { var r = res[x.i]; if (r && r.e === 'posible') r.cands.forEach(function (q) { enDuda[q.clave] = 1; }); });
  var mes = function (d) { return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2); };
  (F.det || []).forEach(function (d) {
    if (usado[d.clave] !== undefined || enDuda[d.clave]) return;
    var c = cob[d.empresa_ruc + '|' + mes(d.fecha)];
    if (!c || (d.rol === 'V' && !c.nacion)) return;
    falta.push({ tipo: 'det', empresa_ruc: d.empresa_ruc, fecha: d.fecha, monto: d.monto, txt: detTxt(d), url: d.url });
    var k = d.empresa_ruc + '|' + d.fecha.getFullYear(); (cuenta.por[k] || (cuenta.por[k] = { det: 0, sunat: 0, venta: 0, compra: 0, posibles: 0, sin: 0, faltaDet: 0, faltaSunat: 0 })).faltaDet++;
  });
  (F.dec || []).forEach(function (s) {
    if (usado[s.clave] !== undefined || enDuda[s.clave] || !cob[s.empresa_ruc + '|' + mes(s.fecha)]) return;
    falta.push({ tipo: 'sunat', empresa_ruc: s.empresa_ruc, fecha: s.fecha, monto: s.monto, txt: decTxt(s) + (s.banco ? ' · ' + s.banco : '') + (s.operacion ? ' · op. ' + s.operacion : ''), url: '' });
    var k = s.empresa_ruc + '|' + s.fecha.getFullYear(); (cuenta.por[k] || (cuenta.por[k] = { det: 0, sunat: 0, venta: 0, compra: 0, posibles: 0, sin: 0, faltaDet: 0, faltaSunat: 0 })).faltaSunat++;
  });
  return { mov: res, falta: falta, cuenta: cuenta };
}

/* ------------------------------------------------------------ lo que usted elige (🟡) */

function BK_cruHojaElige_() {
  var ss = BK_ss_(), h = ss.getSheetByName(BK_CRU_.H_ELIGE);
  if (!h) { h = ss.insertSheet(BK_CRU_.H_ELIGE); h.getRange(1, 1, 1, 4).setValues([['movimiento', 'elegido', 'cuándo', 'texto']]).setFontWeight('bold'); h.hideSheet(); }
  return h;
}

function BK_cruElecciones_() {
  var ss = BK_ss_(), h = ss.getSheetByName(BK_CRU_.H_ELIGE), o = {};
  if (!h || h.getLastRow() < 2) return o;
  h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(function (f) { if (f[0]) o[String(f[0])] = String(f[1]); });
  return o;
}

function BK_cruGuardarEleccion_(mov, fuente, texto) {
  var h = BK_cruHojaElige_(), n = h.getLastRow() - 1;
  var v = n > 0 ? h.getRange(2, 1, n, 1).getValues() : [];
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === mov) {
    if (!fuente) { h.deleteRow(i + 2); return; }
    h.getRange(i + 2, 2, 1, 3).setValues([[fuente, BK_ahora_(), texto || '']]); return;
  }
  if (fuente) h.getRange(h.getLastRow() + 1, 1, 1, 4).setNumberFormat('@').setValues([[mov, fuente, BK_ahora_(), texto || '']]);
}

/** onEdit en 🔗 Cruces: al elegir en la lista de un 🟡 se guarda en el momento (se aplica en el próximo cruce). */
function BK_cruEditar_(e) {
  var h = e.range.getSheet();
  if (h.getName() !== BK_CRU_.H || e.range.getColumn() !== 7 || e.range.getNumRows() !== 1) return false;
  var fila = e.range.getRow(), datos = h.getRange(fila, 9, 1, 2).getValues()[0];
  if (!datos[0]) return false;
  var mapa = {};
  try { mapa = JSON.parse(datos[1] || '{}'); } catch (x) {}
  var val = String(e.range.getValue() || '');
  var fuente = val === '' ? '' : /^✖/.test(val) ? '✖' : (mapa[val] || '');
  BK_cruGuardarEleccion_(String(datos[0]), fuente, val);
  e.range.setBackground(fuente ? BK_.C.ok : '#fff7c2');
  return true;
}

/* ------------------------------------------------------------ pestaña 🔗 Cruces */

function BK_cruHoja_(M, res, F) {
  var h = BK_hoja_(BK_CRU_.H), NC = 8;
  BK_limpiar_(h, 1);
  h.setConditionalFormatRules([]);
  BK_banda_(h, 1, NC, '🔗 Cruces — cada movimiento del banco con detracciones, pagos a SUNAT y facturas (segunda etapa)');
  BK_combinar_(h, h.getRange(2, 1, 1, NC)).setValue('Al día: ' + BK_ahora_() + ' · ' + F.avisos.join(' · ') + '. Solo se leen esas hojas: no se cambia nada en ellas.')
    .setFontColor('#6b7280').setFontSize(8).setWrap(true);
  var nom = {};
  BK_empresas_().forEach(function (e) { nom[e.ruc] = e.nombre; });
  M.forEach(function (m) { if (m.empresa_ruc && m.empresa) nom[String(m.empresa_ruc)] = m.empresa; });
  // A) resumen por empresa y año
  var f = 4;
  BK_banda_(h, f, NC, '📊 Resumen por empresa y año', BK_.C.banda);
  f++;
  h.getRange(f, 1, 1, NC).setValues([['Empresa', 'Año', '✅ Detracciones', '✅ Pagos SUNAT', '✅ Ventas cobradas', '✅ Compras pagadas', '🟡 Por elegir', '⬜ Sin pareja']])
    .setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  var por = res.cuenta.por, filas = Object.keys(por).sort().map(function (k) {
    var p = por[k], e = k.split('|');
    return [nom[e[0]] || e[0] || '⚠️ Sin empresa', +e[1], p.det + (p.faltaDet ? ' (falta ' + p.faltaDet + ')' : ''), p.sunat + (p.faltaSunat ? ' (falta ' + p.faltaSunat + ')' : ''),
      p.venta, p.compra, p.posibles, p.sin];
  });
  if (filas.length) { h.getRange(f + 1, 1, filas.length, NC).setValues(filas).setHorizontalAlignment('center'); h.getRange(f + 1, 1, filas.length, 1).setHorizontalAlignment('left'); }
  f += filas.length + 1;
  BK_combinar_(h, h.getRange(f, 1, 1, NC)).setValue('«(falta n)» = está en la hoja de Detracciones o de Declaraciones y no apareció en el banco ese mes (abajo, la lista).')
    .setFontColor('#6b7280').setFontSize(8);
  f += 2;
  // B) 🟡 por elegir
  var pos = [];
  res.mov.forEach(function (r, i) { if (r && r.e === 'posible') pos.push([r, M[i]]); });
  BK_banda_(h, f, NC, '🟡 Por elegir (' + pos.length + ') — en «Elija» escoja la pareja correcta o «✖ Ninguna»; se guarda al instante y vale desde el próximo cruce', '#b45309');
  f++;
  h.getRange(f, 1, 1, NC).setValues([['Fecha', 'Empresa', 'Banco', 'Descripción', 'Cargo', 'Abono', 'Elija ▾', 'Opciones']])
    .setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  var elige = BK_cruElecciones_(), MAXP = 500, lista = pos.slice(0, MAXP);
  if (lista.length) {
    var vals = [], ocultos = [], reglas = [];
    lista.forEach(function (x) {
      var r = x[0], m = x[1], mapa = {}, ops = [];
      r.cands.forEach(function (c, k) { var t = (k + 1) + ') ' + c.txt.replace(/,/g, ';').slice(0, 220); mapa[t] = c.clave; ops.push(t); });
      ops.push('✖ Ninguna');
      var ya = '';
      Object.keys(mapa).forEach(function (t) { if (elige[r.clave] === mapa[t]) ya = t; });
      vals.push([m.fecha, m.empresa, m.banco, m.descripcion, Number(m.cargo) || '', Number(m.abono) || '', ya, r.cands.length + ' opción(es)']);
      ocultos.push([r.clave, JSON.stringify(mapa)]);
      reglas.push([SpreadsheetApp.newDataValidation().requireValueInList(ops, true).setAllowInvalid(true).build()]);
    });
    h.getRange(f + 1, 1, vals.length, NC).setValues(vals);
    h.getRange(f + 1, 9, ocultos.length, 2).setNumberFormat('@').setValues(ocultos);
    h.getRange(f + 1, 7, reglas.length, 1).setDataValidations(reglas).setBackground('#fff7c2').setWrap(true);
    h.getRange(f + 1, 1, vals.length, 1).setNumberFormat('dd/mm/yyyy');
    h.getRange(f + 1, 5, vals.length, 2).setNumberFormat('#,##0.00;[Red]-#,##0.00;""');
  } else h.getRange(f + 1, 1).setValue('Nada por elegir.').setFontColor('#6b7280');
  if (pos.length > MAXP) h.getRange(f + 1 + lista.length, 1).setValue('… y ' + (pos.length - MAXP) + ' más: aparecen al elegir estos y cruzar de nuevo.').setFontColor('#6b7280');
  f += Math.max(lista.length, 1) + 3;
  // C) en las otras hojas y sin movimiento en el banco
  var fal = res.falta.slice().sort(function (a, b) { return String(a.empresa_ruc).localeCompare(String(b.empresa_ruc)) || a.fecha - b.fecha; }).slice(0, 1000);
  BK_banda_(h, f, NC, '📄 En Detracciones o Declaraciones y SIN movimiento en el banco (' + res.falta.length + ') — solo meses con estado de cuenta de esa empresa', BK_.C.banda);
  f++;
  h.getRange(f, 1, 1, NC).setValues([['Fecha', 'Empresa', 'Qué', 'Detalle', 'Monto S/', '', '', 'Constancia']])
    .setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  if (fal.length) {
    h.getRange(f + 1, 1, fal.length, NC).setValues(fal.map(function (x) {
      return [x.fecha, nom[x.empresa_ruc] || x.empresa_ruc, x.tipo === 'det' ? 'Detracción' : 'Pago SUNAT', x.txt, x.monto, '', '',
        x.url ? '=HYPERLINK("' + String(x.url).replace(/"/g, '') + '","📄 Ver")' : ''];
    }));
    h.getRange(f + 1, 1, fal.length, 1).setNumberFormat('dd/mm/yyyy');
    h.getRange(f + 1, 5, fal.length, 1).setNumberFormat('#,##0.00');
  } else h.getRange(f + 1, 1).setValue('Nada pendiente.').setFontColor('#6b7280');
  [90, 200, 120, 420, 100, 100, 360, 100].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  try { h.hideColumns(9, 2); } catch (e) {}
  h.setFrozenRows(1);
  h.setHiddenGridlines(true);
}
