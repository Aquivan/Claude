/**
 * 🏦 Bancos · Grupo — BK_Datos.js: lo que manda el robot queda en dos pestañas ocultas.
 *   _Arch → un renglón por archivo leído (banco, cuenta, periodo, saldos, ✅/⚠️/❓, avisos).
 *   _Mov  → un renglón por movimiento (fecha, descripción, N° de operación, cargo, abono, saldo, tipo…).
 * Al volver a leer un archivo, sus renglones se reemplazan (no se duplican). Si dos estados de cuenta de la misma
 * cuenta se cruzan en fechas, los movimientos repetidos se marcan (columna dup) y no se suman dos veces.
 */
var BK_ACOLS_ = ['id', 'nombre', 'ruta', 'huella', 'version', 'leido', 'empresa_ruc', 'empresa', 'asignado', 'banco', 'cuenta', 'moneda',
  'desde', 'hasta', 'periodo', 'metodo', 'paginas', 'n', 'estado', 'si', 'sf', 'tc', 'ta', 'titf', 'dif', 'pag_error', 'avisos', 'error', 'carpeta', 'mismo', 'titular', 'ia'];
var BK_MCOLS_ = ['arch', 'empresa_ruc', 'empresa', 'banco', 'cuenta', 'moneda', 'fecha', 'fvalor', 'descripcion', 'operacion', 'cargo', 'abono',
  'saldo', 'itf', 'tipo', 'ruc', 'pagina', 'avisos', 'periodo', 'dup', 'cruce'];

// columnas que son números o fechas; todas las demás se guardan como TEXTO (así una cuenta 000123… no pierde los ceros
// ni «2026-03-01» se vuelve fecha, ni «202603» número)
var BK_NUM_ = { paginas: 1, n: 1, si: 1, sf: 1, tc: 1, ta: 1, titf: 1, dif: 1, cargo: 1, abono: 1, saldo: 1, itf: 1, pagina: 1, dup: 1 };
var BK_FEC_ = { fecha: 1, fvalor: 1 };

function BK_hojaDatos_(nombre, cols) {
  var ss = BK_ss_(), h = ss.getSheetByName(nombre);
  if (!h) {
    h = ss.insertSheet(nombre);
    h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    cols.forEach(function (c, i) {
      h.getRange(1, i + 1, h.getMaxRows(), 1).setNumberFormat(BK_NUM_[c] ? '#,##0.00' : BK_FEC_[c] ? 'dd/mm/yyyy' : '@');
    });
    h.hideSheet();
  } else if (String(h.getRange(1, cols.length).getValue()) !== cols[cols.length - 1]) {
    // columnas nuevas de una versión posterior (p. ej. «cruce»): se agregan al final con su título y formato
    if (h.getMaxColumns() < cols.length) h.insertColumnsAfter(h.getMaxColumns(), cols.length - h.getMaxColumns());
    h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    cols.forEach(function (c, i) { if (!BK_NUM_[c] && !BK_FEC_[c]) h.getRange(1, i + 1, h.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return h;
}

/** Formatos de cada columna (texto, número o fecha) para el rango que se va a escribir: así un N° de operación «000123»
 *  o un RUC no se vuelven número aunque la hoja haya crecido más allá de las filas formateadas al crearla. */
function BK_formatos_(cols, n) {
  var f = cols.map(function (c) { return BK_NUM_[c] ? '#,##0.00' : BK_FEC_[c] ? 'dd/mm/yyyy' : '@'; });
  var out = [];
  for (var i = 0; i < n; i++) out.push(f);
  return out;
}

function BK_leerTabla_(nombre, cols) {
  var h = BK_hojaDatos_(nombre, cols), n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, cols.length).getValues().map(function (f) {
    var o = {};
    cols.forEach(function (c, i) { o[c] = f[i]; });
    return o;
  });
}

function BK_arch_() { return BK_leerTabla_(BK_.H_DARCH, BK_ACOLS_).filter(function (a) { return a.id; }); }
function BK_mov_() { return BK_leerTabla_(BK_.H_DMOV, BK_MCOLS_).filter(function (m) { return m.arch; }); }
/** Solo los estados de cuenta (sin cronogramas, cartas, estados financieros… que el robot marcó «otro_doc», ni los
 *  📑 repetidos: el mismo estado de cuenta en otro archivo, ver BK_Mismos.js). */
function BK_soloEstados_(A) { return A.filter(function (a) { return a.estado !== 'otro_doc' && !a.mismo; }); }
/** Un renglón por archivo. Si un archivo tiene varios (varios meses, o una carta del banco pegada al estado de cuenta),
 *  manda el estado de cuenta de verdad y, entre ellos, el del último mes; nunca la parte «no es estado de cuenta». */
function BK_archPorId_() {
  var o = {}, nota = function (a) { return [a.estado === 'otro_doc' ? 0 : 1, String(a.periodo || '')]; };
  BK_arch_().forEach(function (a) {
    var y = o[a.id];
    if (!y) { o[a.id] = a; return; }
    var na = nota(a), ny = nota(y);
    if (na[0] > ny[0] || (na[0] === ny[0] && na[1] >= ny[1])) o[a.id] = a;
  });
  return o;
}

function BK_fecha_(iso) {
  var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : '';
}

/** Borra los renglones de un archivo (están juntos: se borran por bloques, de abajo hacia arriba). */
function BK_borrarDe_(h, id) {
  var n = h.getLastRow() - 1;
  if (n < 1) return 0;
  var col = h.getRange(2, 1, n, 1).getValues(), bloques = [], ini = -1;
  for (var i = 0; i <= n; i++) {
    var es = i < n && String(col[i][0]) === String(id);
    if (es && ini < 0) ini = i;
    if (!es && ini >= 0) { bloques.push([ini + 2, i - ini]); ini = -1; }
  }
  for (var k = bloques.length - 1; k >= 0; k--) h.deleteRows(bloques[k][0], bloques[k][1]);
  return bloques.length;
}

/** ¿A qué empresa pertenece? 1) la carpeta Empresa/… 2) una cuenta ya conocida 3) el RUC que trae la cabecera. */
function BK_empresaDe_(info, r) {
  var ruta = BK_deRuta_(info.ruta || []);
  if (ruta.empresa) return { e: ruta.empresa, por: 'carpeta' };
  var c = BK_cuentas_()[BK_normCuenta_(r.cuenta)];
  if (c && c.ruc) { var e1 = BK_empresaPorRuc_(c.ruc); return { e: e1 || { ruc: c.ruc, nombre: c.ruc }, por: 'cuenta' }; }
  var rucs = r.rucs || [];
  for (var i = 0; i < rucs.length; i++) { var e2 = BK_empresaPorRuc_(rucs[i]); if (e2) return { e: e2, por: r.empresa_por === 'ia' ? 'IA' : 'RUC' }; }
  var d = BK_cuentaBN_(r.cuenta);
  if (d) return { e: BK_empresaPorRuc_(d.ruc) || d, por: 'cuenta BN (Detracciones)' };
  var t = r.titular && BK_empresaPorTitular_(r.titular);   // 🏢 el titular es una empresa de la lista o una «extra»
  if (t) return { e: t, por: 'titular' };
  return { e: null, por: '' };
}

/** Guarda lo que mandó el robot de UN archivo. d = {id, md5, version, r | error} */
function BK_guardarResultado_(d) {
  var pend = BK_pendInfo_()[d.id] || {};
  var info = { nombre: pend.nombre || '', ruta: pend.ruta || [], huella: pend.huella || d.md5 || '', carpeta: pend.carpeta || '' };
  if (!info.nombre) { try { var f = DriveApp.getFileById(d.id); info.nombre = f.getName(); info.huella = BK_huella_(f); } catch (e) { /* sin acceso */ } }
  if (d.desbloqueo && d.desbloqueo.huella) info.huella = d.desbloqueo.huella;   // quedó sin contraseña: su huella nueva (así no se vuelve a leer)
  var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), hM = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!BK_borrarDe_(hA, d.id) && typeof BK_renNuevo_ === 'function') BK_renNuevo_(d.id);   // ✏️ primera vez: se renombra solo cuando esté en su carpeta
    BK_borrarDe_(hM, d.id);
    var a = { id: d.id, nombre: info.nombre, ruta: (info.ruta || []).join(' / '), huella: info.huella, version: d.version || '', leido: BK_ahora_(), carpeta: info.carpeta };
    if (d.error || !d.r) {
      a.estado = 'error';
      a.error = String(d.error || 'sin resultado').slice(0, 300);
      var rr = BK_deRuta_(info.ruta);
      if (rr.empresa) { a.empresa_ruc = rr.empresa.ruc; a.empresa = rr.empresa.nombre; a.asignado = 'carpeta'; }
      a.banco = rr.banco || '';
    } else {
      // un archivo puede traer varios estados de cuenta (varios meses): un renglón por cada uno
      var partes = (d.r.partes && d.r.partes.length) ? d.r.partes : [d.r], filasA = [], base = a;
      partes.forEach(function (r, k) {
        a = {};
        Object.keys(base).forEach(function (c) { a[c] = base[c]; });
        if (partes.length > 1) a.nombre = base.nombre + ' · ' + (k + 1) + '/' + partes.length + (r.paginas_del_archivo ? ' (pág. ' + r.paginas_del_archivo + ')' : '');
        var cu = r.cuadre || {}, emp = BK_empresaDe_(info, r);
        var rutaBanco = BK_deRuta_(info.ruta).banco;
        a.empresa_ruc = emp.e ? emp.e.ruc : ''; a.empresa = emp.e ? emp.e.nombre : ''; a.asignado = emp.por;
        a.banco = (r.banco === 'OTRO' && rutaBanco) ? rutaBanco : r.banco;
        var conocida = r.cuenta ? BK_cuentas_()[BK_normCuenta_(r.cuenta)] : null;   // la misma cuenta escrita de otra forma (con o sin guiones) = una sola
        a.cuenta = conocida ? conocida.cuenta : (r.cuenta || ''); a.moneda = r.moneda || ''; a.desde = r.desde || ''; a.hasta = r.hasta || ''; a.periodo = r.periodo || '';
        a.metodo = r.metodo || ''; a.paginas = r.paginas || 0; a.n = cu.n || 0; a.estado = cu.estado || '';
        a.si = cu.saldo_inicial; a.sf = cu.saldo_final; a.tc = cu.total_cargos; a.ta = cu.total_abonos; a.titf = cu.total_itf;
        a.dif = cu.diferencia; a.pag_error = cu.pagina_error || ''; a.avisos = (r.avisos || []).join(' · ').slice(0, 900);
        a.titular = String(r.titular || '').slice(0, 120);
        a.ia = r.ia_revisado || '';   // la IA ya miró de quién es (si / no / falló): no se vuelve a preguntar   // el nombre del titular que se leyó (para ver de quién es si queda sin empresa)
        if (a.empresa_ruc && a.cuenta) BK_guardarCuenta_(a.cuenta, a.empresa_ruc, BK_nombreBanco_(a.banco), a.moneda);
        var filas = (r.movimientos || []).map(function (m) {
          var o = { arch: d.id, empresa_ruc: a.empresa_ruc, empresa: a.empresa, banco: BK_nombreBanco_(a.banco), cuenta: a.cuenta, moneda: a.moneda,
                    fecha: BK_fecha_(m.fecha), fvalor: BK_fecha_(m.fvalor), descripcion: m.descripcion || '', operacion: m.operacion || '',
                    cargo: m.cargo || 0, abono: m.abono || 0, saldo: m.saldo === null || m.saldo === undefined ? '' : m.saldo, itf: m.itf || '',
                    tipo: m.tipo || '', ruc: m.ruc || '', pagina: m.pagina || '', avisos: (m.avisos || []).join(' · '),
                    periodo: m.fecha ? String(m.fecha).slice(0, 7).replace('-', '') : a.periodo, dup: '' };
          return BK_MCOLS_.map(function (c) { return o[c] === undefined || o[c] === null ? '' : o[c]; });
        });
        if (filas.length) hM.getRange(hM.getLastRow() + 1, 1, filas.length, BK_MCOLS_.length).setNumberFormats(BK_formatos_(BK_MCOLS_, filas.length)).setValues(filas);
        if (k < partes.length - 1) filasA.push(BK_ACOLS_.map(function (c) { return a[c] === undefined || a[c] === null ? '' : a[c]; }));
      });
      if (filasA.length) hA.getRange(hA.getLastRow() + 1, 1, filasA.length, BK_ACOLS_.length).setNumberFormats(BK_formatos_(BK_ACOLS_, filasA.length)).setValues(filasA);
    }
    hA.getRange(hA.getLastRow() + 1, 1, 1, BK_ACOLS_.length).setNumberFormats(BK_formatos_(BK_ACOLS_, 1)).setValues([BK_ACOLS_.map(function (c) { return a[c] === undefined || a[c] === null ? '' : a[c]; })]);
  } finally { lock.releaseLock(); }
  BK_props_().setProperty('BK_SUCIO', '1');
  return { ok: true, estado: a.estado, empresa: a.empresa_ruc ? 'sí' : 'no' };
}

/**
 * Archivos «sin empresa»: se vuelve a mirar sin releerlos. 1) ¿Usted lo puso en la carpeta de una empresa? 2) ¿Su número
 * de cuenta ya es conocido (otro estado de cuenta de esa cuenta sí trajo la empresa)? Si sí, se le pone la empresa al archivo
 * y a sus movimientos, y la cuenta queda guardada para los que vengan. Devuelve cuántos archivos se arreglaron.
 */
function BK_reasignarEmpresas_() {
  var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), n = hA.getLastRow() - 1;
  if (n < 1) return 0;
  var I = {}; BK_ACOLS_.forEach(function (c, i) { I[c] = i; });
  var v = hA.getRange(2, 1, n, BK_ACOLS_.length).getValues(), cuentas = BK_cuentas_(), raiz = null, nuevo = {}, cambia = false;
  var mirar = function (r, paso) {
    if (r[I.empresa_ruc] || r[I.estado] === 'otro_doc' || !r[I.id]) return;
    var e = null, por = '';
    if (nuevo[r[I.id]]) { e = nuevo[r[I.id]].e; por = nuevo[r[I.id]].por; }
    if (!e && paso === 1) {
      try {
        raiz = raiz || BK_carpetaRaiz_();
        var ru = BK_deRuta_(BK_rutaDe_(DriveApp.getFileById(r[I.id]), raiz).split(' / '));
        if (ru.empresa) { e = ru.empresa; por = 'carpeta'; }
      } catch (e1) { /* sin acceso */ }
    }
    if (!e && paso === 2 && r[I.cuenta]) {
      var c = cuentas[BK_normCuenta_(r[I.cuenta])];
      if (c && c.ruc) { e = BK_empresaPorRuc_(c.ruc) || { ruc: c.ruc, nombre: c.ruc }; por = 'cuenta'; }
    }
    if (!e && paso === 3 && r[I.cuenta]) {          // cuenta de detracciones: SUNAT dice de quién es (hoja Detracciones · Grupo)
      var d = BK_cuentaBN_(r[I.cuenta]);
      if (d) { e = BK_empresaPorRuc_(d.ruc) || d; por = 'cuenta BN (Detracciones)'; }
    }
    if (!e && paso === 4 && r[I.titular]) {        // el titular que leyó el robot (o la IA) es de la lista o de 🏢 Empresas extra
      var t = BK_empresaPorTitular_(r[I.titular]);
      if (t) { e = t; por = 'titular'; }
    }
    if (!e) return;
    nuevo[r[I.id]] = { e: e, por: por };
    r[I.empresa_ruc] = e.ruc; r[I.empresa] = e.nombre; r[I.asignado] = por; cambia = true;
    if (r[I.cuenta]) {
      BK_guardarCuenta_(r[I.cuenta], e.ruc, BK_nombreBanco_(r[I.banco]), r[I.moneda]);
      cuentas[BK_normCuenta_(r[I.cuenta])] = cuentas[BK_normCuenta_(r[I.cuenta])] || { cuenta: r[I.cuenta], ruc: e.ruc };
    }
  };
  v.forEach(function (r) { mirar(r, 1); });   // 1) la carpeta donde usted lo puso
  v.forEach(function (r) { mirar(r, 2); });   // 2) su número de cuenta (también los que se acaban de reconocer)
  v.forEach(function (r) { mirar(r, 3); });   // 3) la cuenta del Banco de la Nación que SUNAT tiene en Detracciones
  v.forEach(function (r) { mirar(r, 4); });   // 4) el titular (🏢 Empresas extra incluidas)
  v.forEach(function (r) { mirar(r, 2); });   //    y otra vez por cuenta (los demás meses de esa misma cuenta)
  if (!cambia) return 0;
  ['empresa_ruc', 'empresa', 'asignado'].forEach(function (c) { hA.getRange(2, I[c] + 1, n, 1).setNumberFormat('@').setValues(v.map(function (r) { return [r[I[c]]]; })); });
  var hM = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_), nm = hM.getLastRow() - 1;
  if (nm > 0) {
    var J = {}; BK_MCOLS_.forEach(function (c, i) { J[c] = i; });
    var m = hM.getRange(2, 1, nm, BK_MCOLS_.length).getValues();
    var er = m.map(function (r) { var x = nuevo[r[J.arch]]; return [x ? x.e.ruc : r[J.empresa_ruc]]; }), en = m.map(function (r) { var x = nuevo[r[J.arch]]; return [x ? x.e.nombre : r[J.empresa]]; });
    hM.getRange(2, J.empresa_ruc + 1, nm, 1).setNumberFormat('@').setValues(er);
    hM.getRange(2, J.empresa + 1, nm, 1).setNumberFormat('@').setValues(en);
  }
  var k = Object.keys(nuevo).length;
  var porQue = {}; Object.keys(nuevo).forEach(function (id) { porQue[nuevo[id].por] = (porQue[nuevo[id].por] || 0) + 1; });
  BK_log_('🏢 Empresa reconocida', k + ' archivo(s) que estaban sin empresa · ' + Object.keys(porQue).map(function (p) { return p + ': ' + porQue[p]; }).join(' · '));
  return k;
}

/** Cuentas del Banco de la Nación (detracciones) de cada empresa, según SUNAT: en la hoja Detracciones · Grupo, cuando la
 *  empresa es la que VENDE, «Cuenta BN» es SU cuenta. {dígitos sin ceros a la izquierda: {ruc, nombre}}. Si falla, {}. */
var BK_CTA_BN_ = null;
function BK_cuentaBN_(cuenta) {
  var k = String(cuenta || '').replace(/\D/g, '').replace(/^0+/, '');
  if (k.length < 6) return null;
  if (!BK_CTA_BN_) {
    BK_CTA_BN_ = {};
    try {
      var ss = BK_cruAbrir_('det', BK_cfg_());
      var T = ss && BK_cruTabla_(ss.getSheetByName('Detracciones'), 3), c = T && T.col;
      if (c && c['Cuenta BN'] !== undefined) T.filas.forEach(function (f) {
        if (/pagu|adquir|COMPRA/i.test(String(f[c['Rol']] || ''))) return;          // compra: la cuenta es del proveedor
        var x = String(f[c['Cuenta BN']] || '').replace(/\D/g, '').replace(/^0+/, ''), ruc = BK_cruRuc_(f[c['RUC empresa']]);
        if (!x || ruc.length !== 11) return;
        var y = BK_CTA_BN_[x];
        BK_CTA_BN_[x] = y && y.ruc !== ruc ? { ruc: '', nombre: '' } : { ruc: ruc, nombre: String(f[c['Empresa']] || ruc) };   // dos RUC: no se adivina
      });
    } catch (e) { console.warn('cuentas BN: ' + e.message); }
  }
  var d = BK_CTA_BN_[k];
  return d && d.ruc ? d : null;
}

/** Marca los movimientos repetidos entre estados de cuenta de la misma cuenta que se cruzan en fechas. */
function BK_marcarDup_() {
  var h = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_), n = h.getLastRow() - 1;
  if (n < 1) return 0;
  var v = h.getRange(2, 1, n, BK_MCOLS_.length).getValues(), I = {};
  BK_MCOLS_.forEach(function (c, i) { I[c] = i; });
  var arch = BK_archPorId_(), orden = {};
  // 📑 el mismo estado de cuenta en otro archivo (PDF y Excel, o dos copias): ese archivo entero no se suma (BK_Mismos.js)
  var sec = {};
  if (BK_mismosSi_()) {
    try {
      var Ml = v.map(function (f) { return { arch: f[I.arch], fecha: f[I.fecha], cargo: f[I.cargo], abono: f[I.abono] }; });
      sec = BK_mismosMotor_(BK_arch_(), Ml);
    } catch (e) { console.warn('mismos: ' + e.message); sec = {}; }   // si falla, sigue como antes (solo repetidos por movimiento)
  }
  try { BK_mismosGuardar_(sec); } catch (e) { console.warn('mismos guardar: ' + e.message); }
  Object.keys(arch).forEach(function (id) { orden[id] = String(arch[id].desde || '') + '|' + String(arch[id].leido || ''); });
  var idx = v.map(function (f, i) { return i; }).sort(function (a, b) {
    var x = orden[v[a][I.arch]] || '', y = orden[v[b][I.arch]] || '';
    return x < y ? -1 : x > y ? 1 : a - b;
  });
  var global = {}, local = {}, actual = null, cambios = 0, dup = v.map(function () { return ['']; });
  idx.forEach(function (i) {
    var f = v[i];
    if (sec[f[I.arch]]) { dup[i] = [1]; cambios++; return; }
    if (f[I.arch] !== actual) {
      Object.keys(local).forEach(function (k) { global[k] = Math.max(global[k] || 0, local[k]); });
      local = {}; actual = f[I.arch];
    }
    var fe = f[I.fecha] instanceof Date ? f[I.fecha].getTime() : String(f[I.fecha]);
    var k = [f[I.empresa_ruc], f[I.banco], BK_normCuenta_(f[I.cuenta]) || f[I.moneda], fe, f[I.cargo], f[I.abono], f[I.saldo], String(f[I.operacion])].join('|');
    local[k] = (local[k] || 0) + 1;
    if (local[k] <= (global[k] || 0)) { dup[i] = [1]; cambios++; }
  });
  h.getRange(2, I.dup + 1, n, 1).setValues(dup);
  return cambios;
}

/* ------------------------------------------------------------ lo pendiente que se le entregó al robot */

function BK_pendInfo_() {
  try { return JSON.parse(CacheService.getScriptCache().get('BK_PEND') || '{}'); } catch (e) { return {}; }
}
function BK_guardarPendInfo_(o) {
  var s = JSON.stringify(o);
  if (s.length < 95000) CacheService.getScriptCache().put('BK_PEND', s, 6 * 3600);
}
