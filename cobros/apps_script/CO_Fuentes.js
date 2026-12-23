/**
 * 💰 Cobros · Grupo — CO_Fuentes.js: trae las facturas (Cobranzas) y los depósitos (Bancos). SOLO LEE esas hojas.
 * De Cobranzas se toman las facturas por cobrar y lo que las baja sin ser un pago: notas, retención, detracción y descuentos.
 * Los pagos NO: aquí se cobra con el dinero del banco. Si una hoja falla, se conserva lo último que se trajo y se avisa.
 */
var CO_FTE_ = {
  cob: { cfg: 'hojaCobranzas', busca: 'Cuentas por Cobrar', rx: /Cuentas por Cobrar y Pagar/i, nombre: 'Cuentas por Cobrar y Pagar · Grupo' },
  ban: { cfg: 'hojaBancos', busca: 'Bancos', rx: /Bancos\s*·\s*Grupo/i, nombre: 'Bancos · Grupo' }
};
var CO_BANCOS_ = { INTERBANK: 'Interbank', SCOTIABANK: 'Scotiabank', NACION: 'Bco. Nación', BANBIF: 'BanBif', PICHINCHA: 'Pichincha', CITI: 'Citibank', MIBANCO: 'Mibanco', COMERCIO: 'Bco. Comercio', ALFIN: 'Alfin', CMAC_AQP: 'Caja Arequipa', CMAC_HYO: 'Caja Huancayo', CMAC_PIURA: 'Caja Piura', CMAC_CUSCO: 'Caja Cusco', CMAC_TRU: 'Caja Trujillo', CMAC_SULLANA: 'Caja Sullana', CMAC_ICA: 'Caja Ica' };
var CO_NO_COBRO_ = /^(ITF|Comisión|Interés|Préstamo|Cambio de moneda|Detracción|Pago SUNAT|Planilla)/i;   // abonos que no son de clientes

function CO_abrir_(cual, cfg) {
  var f = CO_FTE_[cual], v = String(cfg[f.cfg] || '').trim(), p = CO_props_(), id = (v.match(/[-\w]{25,}/) || [])[0] || p.getProperty('CO_ID_' + cual);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { if (v) throw new Error('no se pudo abrir la hoja puesta en ⚙️ Config → ' + f.cfg); } }
  var it = DriveApp.searchFiles('title contains "' + f.busca + '" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false'), m = null;
  while (it.hasNext()) { var x = it.next(); if (f.rx.test(x.getName()) && (!m || x.getLastUpdated() > m.getLastUpdated())) m = x; }
  if (!m) throw new Error('no encuentro la hoja «' + f.nombre + '» en su Drive (ponga su enlace en ⚙️ Config → ' + f.cfg + ')');
  p.setProperty('CO_ID_' + cual, m.getId());
  return SpreadsheetApp.openById(m.getId());
}
function CO_tabla_(sh, faltaMsg) {
  if (!sh) throw new Error(faltaMsg);
  if (sh.getLastRow() < 2) return { filas: [], col: {} };
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), col = {};
  v[0].forEach(function (t, i) { col[String(t).trim()] = i; });
  return { filas: v.slice(1), col: col };
}
function CO_iso_(x) {
  if (x instanceof Date) return isNaN(x) ? '' : Utilities.formatDate(x, CO_.ZONA, 'yyyy-MM-dd');
  var s = String(x || ''), m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}
function CO_num_(x) { var n = typeof x === 'number' ? x : Number(String(x || '').replace(/,/g, '')); return isFinite(n) ? n : 0; }
function CO_monN_(x) { return /USD|US\$|^D$|D[OÓ]LAR/i.test(String(x)) ? 'USD' : 'PEN'; }

/** Facturas por cobrar de Cobranzas → [factura] (forma en CO_Motor.js). */
function CO_traerFacturas_(cfg) {
  var ss = CO_abrir_('cob', cfg), T = CO_tabla_(ss.getSheetByName('📋 Documentos'), 'Cobranzas no tiene la pestaña 📋 Documentos'), c = T.col, fil = CO_filtroEmp_(cfg), out = [], por = {}, emp = {};
  CO_empresas_().forEach(function (e) { emp[e.ruc] = e.nombre; });
  ['Tipo', 'RUC contraparte', 'Documento', 'Emisión', 'Moneda', 'Total', 'Clave'].forEach(function (t) { if (T.filas.length && !(t in c)) throw new Error('a 📋 Documentos le falta la columna «' + t + '»'); });
  T.filas.forEach(function (r) {
    if (String(r[c['Tipo']]) !== 'Por cobrar') return;
    var k = String(r[c['Clave']] || ''), p = k.split('|'), f = CO_iso_(r[c['Emisión']]);
    if (p.length < 4 || !f || f < cfg.facturasDesde || (fil && !fil[p[0]]) || por[k]) return;
    var o = { k: k, e: p[0], en: emp[p[0]] || String(r[c['Empresa']]), c: String(r[c['RUC contraparte']]).trim(), cn: String(r[c['Contraparte']] || '').trim(), doc: CO_doc_(p[2], p[3]), f: f, v: CO_iso_(r[c['Vence']]), mo: CO_monN_(r[c['Moneda']]),
      t: CO_r2_(CO_num_(r[c['Total']])), nc: CO_r2_(CO_num_(r[c['N/C']])), ret: CO_r2_(CO_num_(r[c['Retención']])), det: CO_r2_(CO_num_(r[c['Detracción']])), ot: CO_r2_(CO_num_(r[c['Otros desc.']])),
      tc: CO_num_(r[c['T.C.']]), gl: String(r[c['Producto']] || '').slice(0, 90), mv: [] };
    if (!o.c) o.c = 'S/RUC ' + CO_plano_(o.cn).slice(0, 40);
    por[k] = o; out.push(o);
  });
  try {
    var M = CO_tabla_(ss.getSheetByName('💳 Movimientos'), 'sin 💳 Movimientos'), m = M.col;
    M.filas.forEach(function (r) {
      var o = por[String(r[m['Clave']] || '')], q = String(r[m['Modalidad']] || '');
      if (o && q !== 'Pago' && CO_MOVTIPO_[q] && q !== 'Devolución') o.mv.push({ q: q, f: CO_iso_(r[m['Fecha']]), o: String(r[m['N° operación']] || '').slice(0, 30), m: CO_r2_(CO_num_(r[m['Monto aplicado']])) });
    });
  } catch (e) { CO_log_('Actualizar', 'Sin el detalle de notas y detracciones: ' + e.message); }
  return out;
}

/** Abonos del banco → {deps:[…], cob:{empresa|banco: hasta}}. La clave de cada depósito no cambia aunque se vuelva a leer el PDF. */
function CO_traerDepositos_(cfg) {
  var ss = CO_abrir_('ban', cfg), T = CO_tabla_(ss.getSheetByName('_Mov'), 'Bancos no tiene movimientos leídos'), c = T.col, fil = CO_filtroEmp_(cfg), emp = {}, out = [], n = {}, cob = {}, cargos = {};
  CO_empresas_().forEach(function (e) { emp[e.ruc] = e.nombre; });
  T.filas.forEach(function (r) {
    var e = String(r[c.empresa_ruc] || '').trim(), f = CO_iso_(r[c.fecha]); if (!e || !f || String(r[c.dup]) === '1') return;
    var b = CO_BANCOS_[String(r[c.banco])] || String(r[c.banco]), kb = e + '|' + b; if (!cob[kb] || cob[kb] < f) cob[kb] = f;
    var ca = CO_num_(r[c.cargo]); if (ca) { var q = e + '|' + CO_monN_(r[c.moneda]) + '|' + CO_r2_(Math.abs(ca)); (cargos[q] = cargos[q] || []).push([f, String(r[c.cuenta])]); }
  });
  T.filas.forEach(function (r) {
    var e = String(r[c.empresa_ruc] || '').trim(), f = CO_iso_(r[c.fecha]), a = CO_r2_(CO_num_(r[c.abono]));
    if (!e || !f || f < cfg.depositosDesde || a <= 0 || String(r[c.dup]) === '1' || (fil && !fil[e]) || String(r[c.banco]) === 'NACION') return;
    var tipo = String(r[c.tipo] || ''); if (CO_NO_COBRO_.test(tipo)) return;
    var cu = String(r[c.cuenta] || ''), mo = CO_monN_(r[c.moneda]), op = String(r[c.operacion] || '').trim(), b = CO_BANCOS_[String(r[c.banco])] || String(r[c.banco]);
    var k = [e, b, cu.replace(/\D/g, '').slice(-6), f, a.toFixed(2), CO_op_(op)].join('|'); n[k] = (n[k] || 0) + 1; if (n[k] > 1) k += '#' + n[k];
    var d = { k: k, e: e, en: emp[e] || String(r[c.empresa] || e), b: b, cu: cu.replace(/\D/g, '').slice(-4), mo: mo, f: f, m: a, op: op, g: String(r[c.descripcion] || '').slice(0, 120), r: String(r[c.ruc] || '').replace(/\D/g, '') };
    if (d.r === e) d.r = '';
    if ((cargos[e + '|' + mo + '|' + a] || []).some(function (x) { return x[1] !== cu && Math.abs(CO_dia_(x[0]) - CO_dia_(f)) <= 1; })) d.no = 'Entre cuentas propias';   // salió de otra cuenta de la misma empresa
    if (/NO REALIZAD|EXTORNO|DEVOLUCION DE TRANSF/.test(CO_plano_(d.g))) d.no = 'Transferencia devuelta';
    out.push(d);
  });
  return { deps: out, cob: cob };
}

/** Un depósito aplicado que volvió a leerse con otra clave (cambió la operación o la cuenta) se vuelve a unir solo. */
function CO_reenganchar_(apls, deps) {
  var hay = {}, us = {}, cam = {}, n = 0;
  deps.forEach(function (d) { hay[d.k] = 1; }); apls.forEach(function (a) { us[a.d] = 1; });
  apls.forEach(function (a) {
    if (hay[a.d] || !a.s || a.d.indexOf('CJ|') === 0) return;
    if (!(a.d in cam)) { var x = deps.filter(function (d) { return !us[d.k] && d.e === a.s.e && d.b === a.s.b && d.f === a.s.f && d.mo === a.s.mo && Math.abs(d.m - a.s.m) < 0.011; }); cam[a.d] = x.length ? x[0].k : ''; if (x.length) us[x[0].k] = 1; }
    if (cam[a.d]) { a.d = cam[a.d]; n++; }
  });
  return n;
}

function CO_actualizar_(quien) {
  var cfg = CO_cfg_(), av = [], facs = null, dep = null, r = { seguras: 0 };
  try { facs = CO_traerFacturas_(cfg); } catch (e) { av.push('Facturas: ' + e.message + '. Se conserva lo último.'); }
  try { dep = CO_traerDepositos_(cfg); } catch (e) { av.push('Depósitos: ' + e.message + '. Se conserva lo último.'); }
  CO_conLock_(function () {
    if (facs) CO_escribirT_(CO_.T_FAC, facs, 'k');
    if (dep) {
      var tc = 0, f0 = ''; (facs || []).forEach(function (f) { if (f.tc > 1 && f.f > f0) { tc = f.tc; f0 = f.f; } });
      CO_escribirT_(CO_.T_DEP, [{ k: '#INFO', cob: dep.cob, tc: tc || 3.4, cuando: CO_ahora_() }].concat(dep.deps), 'k');
      var ap = CO_leerT_(CO_.T_APL); if (CO_reenganchar_(ap, dep.deps)) CO_escribirT_(CO_.T_APL, ap);
    }
  });
  if (dep && facs && CO_si_(cfg.autoSeguras)) { try { r.seguras = CO_aplicarSeguras_('', 'Automático').n || 0; } catch (e) { av.push('No se aplicaron las seguras: ' + e.message); } }
  try { CO_pintar_(); } catch (e) { av.push('Pestañas: ' + e.message); }
  r.facs = facs ? facs.length : CO_leerT_(CO_.T_FAC).length; r.deps = dep ? dep.deps.length : Math.max(0, CO_leerT_(CO_.T_DEP).length - 1); r.avisos = av;
  if (quien !== 'Automático' || av.length || r.seguras) CO_log_('Actualizar', r.facs + ' facturas, ' + r.deps + ' depósitos' + (r.seguras ? ', ' + r.seguras + ' aplicados solos' : '') + (av.length ? '. ' + av.join(' ') : ''), quien);
  return r;
}
