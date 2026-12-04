/**
 * Honorarios · Grupo — Conciliar.js
 * 🤝 Conciliar los recibos por honorarios RECIBIDOS con los pagos de la hoja "Sistema de Vouchers".
 *
 * Para cada recibo (no revertido) se espera un pago al emisor por la RENTA NETA (bruta − retención de 4ta).
 * Se buscan los vouchers de la misma empresa pagadora, dirigidos a esa persona (por su RUC 10, su DNI o su
 * nombre) y en fechas razonables (desde 15 días antes del recibo hasta 180 días después), en este orden:
 *   1. el voucher menciona el recibo (E001-68 en "Tipo y N° Doc" o en la descripción);
 *   2. un voucher por el neto exacto del recibo;
 *   3. un voucher que paga varios recibos del mismo emisor (suma de netos);
 *   4. varios vouchers que pagan un recibo (pago en partes);
 *   5. un voucher por la renta BRUTA de un recibo con retención: pagado, pero ⚠️ sin descontar la retención.
 * Lo que solo coincide por nombre (sin RUC/DNI en el voucher) queda como 💡 sugerido hasta marcar ✔.
 *
 * Pestañas que arma:
 *   🤝 Conciliación      un renglón por recibo: estado, voucher(s), diferencia, ✔ / ✖
 *   💸 Por pagar         lo pendiente por emisor (neto a pagar y retención a aplicar al pagar)
 *   ❓ Pagos sin recibo  pagos a personas sin un recibo que los sustente (¿falta pedir el RHE?)
 *   🧾 Retención por pago la retención de 4ta por MES DE PAGO (la que va a la PLAME / 0621)
 * Las ✔ / ✖ se guardan en la pestaña oculta _Decisiones honorarios y se respetan en cada conciliación.
 * La hoja de Vouchers solo se lee: no se cambia nada en ella.
 */

var HCO_HOJA = { CONC: '💸 Cuentas por pagar', PAGAR: '👥 Por pagar por emisor', SIN: '❓ Pagos sin recibo', RET: '🧾 Retención por pago',
  DEC: '_Decisiones honorarios', SUSP: '🛡 Suspensiones', MAN: '✍️ Pagos en efectivo u otros' };
var HCO_TOL_ = 0.5;          // diferencia aceptada en soles (redondeos del banco)
var HCO_ANTES_ = 15, HCO_DESPUES_ = 180;   // días de búsqueda alrededor de la emisión
var HCO_ENC_ = ['Empresa', 'Periodo', 'Emisor', 'RUC emisor', 'Recibo', 'Emisión', 'Renta bruta', 'Retención (recibo)', 'Neto a pagar', 'Pagado', 'Saldo',
  'Estado', '💵 Efectivo', '🔗 Sustento', 'Días', 'Suspensión 4ta', 'Retención 8 %', 'Cómo se pagó', 'Pago(s)', 'Ver pago', 'Fecha de pago', '✔ Confirmar', '✖ No es', 'Clave'];

/* ============================================================ menú */

function HCO_menuConciliar() {
  HCP_asegurarDisparador_();
  var r = HCP_conLock_(function () { return HCO_conciliar_(SpreadsheetApp.getActiveSpreadsheet()); });
  SpreadsheetApp.getUi().alert('🤝 Conciliar con Vouchers', r.texto, SpreadsheetApp.getUi().ButtonSet.OK);
}

function HCO_menuGuardar() {
  var n = HCO_guardarDecisiones_(SpreadsheetApp.getActiveSpreadsheet());
  SpreadsheetApp.getUi().alert('💾 Confirmaciones', n ? n + ' decisión(es) guardada(s). Vuelva a 🤝 Conciliar para ver el resultado.' :
    'No hay ✔ ni ✖ marcados en ' + HCO_HOJA.CONC + '.', SpreadsheetApp.getUi().ButtonSet.OK);
}

/* ============================================================ vouchers */

/** Hoja de vouchers: el ID de Config o, si está vacío, la hoja "Sistema de Vouchers" de Drive (se anota en Config). */
function HCO_idVouchers_(ss) {
  var conf = ss.getSheetByName(HON_HOJA.CONFIG), id = '';
  var v = conf.getRange(4, 1, Math.max(conf.getLastRow() - 3, 1), 2).getDisplayValues();
  var fila = -1;
  v.forEach(function (f, i) { if (f[0] === 'ID hoja de Vouchers') { id = String(f[1]).trim(); fila = i + 4; } });
  if (id) return (id.match(/[-\w]{25,}/) || [id])[0];
  if (fila < 0) {   // hoja de Config de antes: se agrega el parámetro al final (no mueve los de arriba)
    fila = conf.getLastRow() + 1;
    conf.getRange(fila, 1, 1, 3).setValues([['ID hoja de Vouchers', '', 'Enlace o ID de la hoja "Sistema de Vouchers" (si está vacío se busca sola en Drive).']]);
    conf.getRange(fila, 1).setFontWeight('bold');
    conf.getRange(fila, 2).setBackground('#fff8e1').setNumberFormat('@');
  }
  var it = DriveApp.searchFiles("title contains 'Sistema de Vouchers' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
  if (it.hasNext()) {
    id = it.next().getId();
    if (fila > 0) conf.getRange(fila, 2).setValue(id);
  }
  return id;
}

function HCO_norm_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Pagos de las pestañas Originales y Fotos (un mismo voucher en las dos se cuenta una vez). */
function HCO_leerVouchers_(id, empresas) {
  var ss = SpreadsheetApp.openById(id), out = [], vistos = {}, base = ss.getUrl().replace(/\/edit.*$/, '') + '/edit#gid=';
  var porNombre = {};
  Object.keys(empresas).forEach(function (ruc) { porNombre[HCO_norm_(empresas[ruc])] = ruc; });
  // SOLO las pestañas «Originales» y «Fotos»: las de respaldo («🛟 Respaldo O+ Fotos», «🛟 Respaldo duplicados …») tienen
  // copias de los mismos vouchers y, leídas antes, hacían descartar el voucher verdadero como repetido (02/12/2026)
  ss.getSheets().filter(function (h) { return /^(originales?|fotos?)$/i.test(h.getName().trim()); })
    .sort(function (a, b) { return (/original/i.test(b.getName()) ? 1 : 0) - (/original/i.test(a.getName()) ? 1 : 0); })
    .forEach(function (h) {
      if (h.getLastRow() < 2) return;
      var enc = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0].map(HCO_norm_);
      // Columnas por nombre. ⚠️ (02/12/2026) La hoja tiene las columnas principales (A «Fecha depósito», B «N° operación»,
      // F «Beneficiario») y al final unas antiguas («Fecha de deposito», «Numero de operacion», «Proveedor (Beneficiario)»)
      // que en los vouchers nuevos están VACÍAS: se lee primero la principal y, si está vacía, la antigua.
      var cols1 = function () {
        var out = [];
        for (var a = 0; a < arguments.length; a++) for (var i = 0; i < enc.length; i++)
          if (enc[i].indexOf(HCO_norm_(arguments[a])) === 0 && out.indexOf(i) < 0) out.push(i);
        return out;
      };
      var c = { fecha: cols1('Fecha deposito', 'Fecha de depos'), op: cols1('N operacion', 'N° operación', 'Numero de oper'), banco: cols1('Banco'),
        moneda: cols1('Moneda'), monto: cols1('Monto'), nombre: cols1('Beneficiario', 'Proveedor (Beneficiario)'), idb: cols1('RUC beneficiario', 'ID Beneficiario'),
        empresa: cols1('Empresa'), idu: cols1('RUC empresa', 'ID Usuario'), idc: cols1('Doc. depositante', 'idCliente'),
        refs: cols1('Comprobantes', 'Tipo y N Doc', 'Tipo y Nro Doc'), desc: cols1('Descripcion'), archivo: cols1('Archivo', 'Archivo original'), pag: cols1('Pag', 'Pagina') };
      if (!c.monto.length || !c.fecha.length) return;
      var n = h.getLastRow() - 1, cols = {};
      // solo las columnas de datos (las de imágenes hacen lenta la lectura)
      // ⚡ se leen en bloques de columnas seguidas (3-4 lecturas en vez de 20), saltando las de imágenes
      var quiero = [];
      Object.keys(c).forEach(function (k) { c[k].forEach(function (j) { if (quiero.indexOf(j) < 0) quiero.push(j); }); });
      quiero.sort(function (x, y) { return x - y; });
      for (var q = 0; q < quiero.length;) {
        var ini = quiero[q], fin = ini;
        while (q + 1 < quiero.length && quiero[q + 1] === fin + 1) { q++; fin++; }
        q++;
        var bloque = h.getRange(2, ini + 1, n, fin - ini + 1).getValues();
        for (var j = ini; j <= fin; j++) cols[j] = { b: bloque, k: j - ini };
      }
      var val = function (k, i) {
        for (var a = 0; a < c[k].length; a++) { var cc = cols[c[k][a]], x = cc.b[i][cc.k]; if (x !== '' && x != null) return x; }
        return '';
      };
      for (var i = 0; i < n; i++) {
        var monto = Number(String(val('monto', i)).replace(/[^\d.-]/g, ''));
        if (!monto) continue;
        var f = val('fecha', i); f = f instanceof Date ? f : HCO_fechaTxt_(f);
        var op = String(val('op', i) || '').trim(), banco = String(val('banco', i) || '').trim();
        var clave = [banco.toUpperCase(), op, monto.toFixed(2)].join('|');
        if (op && vistos[clave]) continue;
        vistos[clave] = true;
        var pagador = HCO_ruc_(val('idu', i)) || porNombre[HCO_norm_(val('empresa', i))] || HCO_ruc_(val('idc', i));
        if (pagador && !empresas[pagador]) pagador = '';
        out.push({ id: h.getName() + '!' + (i + 2), url: base + h.getSheetId() + '&range=A' + (i + 2), fecha: f, monto: monto, moneda: /USD|DOL|\$/i.test(String(val('moneda', i))) ? 'USD' : 'PEN',
          op: op, banco: banco, pagador: pagador, idb: HCO_idValido_(val('idb', i)), nombre: String(val('nombre', i) || ''),
          texto: String(val('refs', i) || '') + ' ' + String(val('desc', i) || ''),
          archivo: String(val('archivo', i) || '').trim(), pag: String(val('pag', i) || '').trim() });
      }
    });
  return out;
}

/** «ID Beneficiario» solo si parece un DNI (8 dígitos) o un RUC (11 dígitos que empiezan con 10, 15, 17 o 20). Un número de
 * cuenta puesto ahí por error (pasó: 116000000118, 12200000124) se ignora y el voucher se busca por nombre y monto. */
function HCO_idValido_(v) {
  var s = String(v == null ? '' : v).replace(/\D/g, '');
  return s.length === 8 || (s.length === 11 && /^(10|15|17|20)/.test(s)) ? s : '';
}

function HCO_ruc_(v) { var s = String(v == null ? '' : v).replace(/\D/g, ''); return s.length === 11 ? s : ''; }

function HCO_fechaTxt_(s) {
  if (s && Object.prototype.toString.call(s) === '[object Date]' && !isNaN(s)) return s;
  if (typeof s === 'number' && s > 30000 && s < 80000) return new Date(Math.round((s - 25569) * 86400000) + 43200000);   // número de serie
  var t = String(s || ''), m = t.match(/(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);   // 2026-11-05
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12);
  m = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (!m) return null;
  var a = +m[3] < 100 ? 2000 + (+m[3]) : +m[3];
  return new Date(a, +m[2] - 1, +m[1], 12);
}

/* ============================================================ nombres (bancos los cortan o cambian el orden) */

function HCO_palabras_(s) {
  return HCO_norm_(s).toUpperCase().split(' ').filter(function (w) { return w && ['DE', 'DEL', 'LA', 'LOS', 'Y', 'E'].indexOf(w) < 0; });
}

/** 0–100: palabras del voucher dentro del nombre de SUNAT (APELLIDOS NOMBRES), iniciales y cortes valen como prefijo. */
function HCO_parecido_(voucher, sunat) { return HCO_parecidoPal_(HCO_palabras_(voucher), HCO_palabras_(sunat)); }
function HCO_parecidoPal_(q, c) {
  if (!q.length || !c.length) return 0;
  var usadas = {}, total = 0, peso = 0;
  q.forEach(function (w) {
    var p = w.length === 1 ? 0.6 : 1, mejor = 0, cual = -1;
    peso += p;
    c.forEach(function (x, j) {
      if (usadas[j]) return;
      var s = w === x ? 1 : (w.length === 1 ? (x.charAt(0) === w ? 0.9 : 0) : (w.length >= 3 && x.indexOf(w) === 0 ? 0.92 : 0));
      if (s > mejor) { mejor = s; cual = j; }
    });
    if (cual >= 0) usadas[cual] = true;
    total += mejor * p;
  });
  return Math.round(100 * total / peso);
}

/* ============================================================ conciliación */

var HCO_T0_ = Date.now();
function HCO_conciliar_(ss) {
  HCO_T0_ = Date.now();
  var tt = [], marca = function (q) { tt.push(q + ' ' + Math.round((Date.now() - HCO_T0_) / 1000) + 's'); };
  var cfg = HON_leerConfig_();
  var datos = HON_leerDatos_(cfg);
  var idV = HCO_idVouchers_(ss);
  if (!idV) return { texto: 'No encontré la hoja de Vouchers. Pegue su enlace en Config → "ID hoja de Vouchers".' };
  marca('datos');
  var vouchers = HCO_leerVouchers_(idV, datos.empresas);
  marca('vouchers');
  // 🩺 qué se leyó de cada pestaña (para revisar vouchers que no aparecen): filas por pestaña y la última
  try {
    var porTab = {};
    vouchers.forEach(function (v) { var t = v.id.split('!'), x = porTab[t[0]] = porTab[t[0]] || { n: 0, max: 0 }; x.n++; x.max = Math.max(x.max, +t[1]); });
    REG_anotar_('Honorarios', 'vouchers leídos', '', Object.keys(porTab).map(function (t) { return t + ': ' + porTab[t].n + ' (hasta la fila ' + porTab[t].max + ')'; }).join(' · ') +
      ' · Fotos 420-432: ' + vouchers.filter(function (v) { var t = v.id.split('!'); return t[0] === 'Fotos' && +t[1] >= 420 && +t[1] <= 432; })
        .map(function (v) { return v.id + ' ' + v.monto + ' ' + (v.fecha instanceof Date ? Utilities.formatDate(v.fecha, 'America/Lima', 'dd/MM') : 's/f') + ' pag:' + (v.pagador || '-') + ' id:' + (v.idb || '-'); }).join(' | '));
  } catch (e) {}
  var manuales = [];   // ✍️ pagos en efectivo u otros (CuentasPorPagar.js): cuentan igual que un voucher
  try { manuales = HCP_leerManuales_(ss, datos.empresas); vouchers = vouchers.concat(manuales); } catch (e) { console.warn('Pagos manuales: ' + e.message); }
  var dec = HCO_leerDecisiones_(ss);
  var DIA = 86400000;

  // Recibos a pagar (sin revertidos ni notas de crédito)
  var recibos = datos.rec.filter(function (r) { return !HON_esAnulado_(r.estado) && !/^NC/i.test(r.tipo); }).map(function (r) {
    var bruta = Number(HON_num_(r.renta_bruta)) || 0, ret = Number(HON_num_(r.retencion_renta)) || 0;
    var neto = Number(HON_num_(r.renta_neta)) || HON_r2_(bruta - ret);
    return { r: r, clave: [r.empresa_ruc, r.emisor_ruc, r.comprobante].join('|'), empresa: r.empresa_ruc, emisor: r.emisor_ruc,
      nombre: r.emisor, comp: r.comprobante, fecha: HON_fecha_(r.fecha_emision), bruta: bruta, ret: ret, neto: neto,
      moneda: /DOL|USD/i.test(r.moneda) ? 'USD' : 'PEN', pagos: [], como: '', estado: '', sugerido: false };
  });
  var usados = {};   // voucher id → recibos que paga

  // ¿Este voucher es para este emisor? 'id' (RUC/DNI en el voucher) · 'nombre' (solo por nombre) · ''
  // ⚡ (02/12/2026: con 376 recibos × 3353 vouchers se pasaba de los 6 min) el parecido de nombres se calcula UNA vez por
  // par voucher–emisor (memoria) y las palabras de cada nombre una sola vez
  var memoQ = {}, palabras = function (s) { return memoQ[s] || (memoQ[s] = HCO_palabras_(s)); }, memoP = {};
  var paraQuien = function (v, rc) {
    var dni = rc.emisor.slice(2, 10);
    if (v.idb) return v.idb === rc.emisor || v.idb === dni ? 'id' : '';
    var k = v.nombre + '|' + rc.emisor;
    if (memoP[k] == null) memoP[k] = HCO_parecidoPal_(palabras(v.nombre), palabras(rc.nombre)) >= 85 ? 'nombre' : '';
    return memoP[k];
  };
  var candidatos = function (rc, monto) {   // monto (opcional): solo los de ese monto (lo más barato se mira primero)
    return vouchers.filter(function (v) {
      if (v.clave) return false;   // 💵 efectivo marcado para un recibo: solo cuenta para ese
      if (monto != null && !igual(v.monto, monto)) return false;
      if (usados[v.id] || v.moneda !== rc.moneda) return false;
      if (v.pagador && v.pagador !== rc.empresa) return false;
      if (rc.fecha instanceof Date && v.fecha instanceof Date &&
        (v.fecha < rc.fecha.getTime() - HCO_ANTES_ * DIA || v.fecha > rc.fecha.getTime() + HCO_DESPUES_ * DIA)) return false;
      return !!paraQuien(v, rc);
    });
  };
  // seguro = el voucher menciona el recibo: aunque solo coincida el nombre, no queda como sugerido
  var aplicar = function (rcs, vs, como, seguro) {
    vs.forEach(function (v) { usados[v.id] = rcs.map(function (x) { return x.clave; }); });
    rcs.forEach(function (rc) {
      rc.pagos = vs; rc.como = como;
      rc.sugerido = !seguro && vs.some(function (v) { return paraQuien(v, rc) === 'nombre'; }) && dec[rc.clave] !== vs.map(function (v) { return v.id; }).join(',');
    });
  };
  var igual = function (a, b) { return Math.abs(a - b) <= HCO_TOL_; };

  // 💵 Pagos marcados «Efectivo» en la misma pestaña 💸 (fila de ✍️ con la clave del recibo): van a ese recibo, sin buscar
  recibos.forEach(function (rc) {
    var vs = manuales.filter(function (v) { return v.clave === rc.clave && !usados[v.id]; });
    if (vs.length) { aplicar([rc], vs, '💵 efectivo (marcado en esta pestaña)', true); rc.efectivo = vs[0]; }
  });
  // 0. Decisiones guardadas: ✔ (este voucher paga este recibo) y ✖ (no es)
  recibos.forEach(function (rc) {
    var d = dec[rc.clave];
    if (!d || d === '✖') return;
    var vs = d.split(',').map(function (id) { return vouchers.filter(function (v) { return v.id === id; })[0]; }).filter(Boolean);
    if (vs.length) { aplicar([rc], vs, '✔ confirmado'); rc.sugerido = false; }
  });
  var libres = function () { return recibos.filter(function (rc) { return !rc.pagos.length; }); };
  var rechazado = function (rc, v) { return dec[rc.clave + '|✖'] && dec[rc.clave + '|✖'].indexOf(v.id) >= 0; };

  // 1. El voucher menciona el recibo
  libres().forEach(function (rc) {
    var num = String(rc.comp).split('-'), rx = new RegExp('\\b' + num[0] + '\\s*[-–]?\\s*0*' + (num[1] || 'x') + '\\b', 'i');
    var vs = candidatos(rc).filter(function (v) { return rx.test(v.texto) && !rechazado(rc, v); });
    if (vs.length === 1) aplicar([rc], vs, 'el voucher menciona el recibo', true);
  });
  // 2. Un voucher por el neto exacto. Se arman TODAS las parejas recibo–voucher posibles (misma persona, mismo monto) y se
  // asignan empezando por la de fecha más cercana: así, si una persona tiene varios recibos iguales (p. ej. S/ 3,360 cada
  // mes), cada voucher va al recibo de su mismo mes y ninguno se usa dos veces.
  var parejas = function (monto, etiqueta) {
    var ps = [];
    libres().forEach(function (rc) {
      var m = monto(rc);
      if (!(m > 0)) return;
      candidatos(rc, m).forEach(function (v) {
        if (rechazado(rc, v)) return;
        var d = rc.fecha instanceof Date && v.fecha instanceof Date ? Math.abs(v.fecha - rc.fecha) : 9e15;
        ps.push({ rc: rc, v: v, d: d });
      });
    });
    ps.sort(function (a, b) { return a.d - b.d; }).forEach(function (p) {
      if (p.rc.pagos.length || usados[p.v.id]) return;
      etiqueta(p.rc, p.v);
    });
  };
  parejas(function (rc) { return rc.neto; }, function (rc, v) { aplicar([rc], [v], 'monto exacto (neto)'); });
  // 3. Un voucher que paga varios recibos del mismo emisor
  var porEmisor = {};
  libres().forEach(function (rc) { (porEmisor[rc.empresa + '|' + rc.emisor] = porEmisor[rc.empresa + '|' + rc.emisor] || []).push(rc); });
  Object.keys(porEmisor).forEach(function (k) {
    var lista = porEmisor[k].slice(0, 12);
    if (lista.length < 2) return;
    var vs = candidatos(lista[0]);
    vs.forEach(function (v) {
      if (usados[v.id]) return;
      var combo = HCO_subconjunto_(lista.filter(function (rc) { return !rc.pagos.length; }), function (rc) { return rc.neto; }, v.monto);
      if (combo && combo.length >= 2) aplicar(combo, [v], 'un pago por ' + combo.length + ' recibos');
    });
  });
  // 4. Varios vouchers para un recibo (pago en partes)
  libres().forEach(function (rc) {
    var vs = candidatos(rc).filter(function (v) { return v.monto < rc.neto && !rechazado(rc, v); }).slice(0, 12);
    var combo = HCO_subconjunto_(vs, function (v) { return v.monto; }, rc.neto);
    if (combo && combo.length >= 2) aplicar([rc], combo, 'pagado en ' + combo.length + ' partes');
  });
  // 5. Pagado por la renta BRUTA: falta descontar la retención (también por cercanía de fecha)
  parejas(function (rc) { return rc.ret ? rc.bruta : -1; }, function (rc, v) { aplicar([rc], [v], 'monto = renta BRUTA'); rc.sinRetener = true; });
  // 6. Lo que queda: pagos parciales (un voucher menor al neto) para que se vea el saldo
  libres().forEach(function (rc) {
    var vs = candidatos(rc).filter(function (v) { return v.monto < rc.neto - HCO_TOL_ && !rechazado(rc, v); });
    if (vs.length === 1) { aplicar([rc], vs, 'pago parcial'); rc.parcial = true; }
  });

  // 🔎 Recibos sin pago: ¿hay un voucher de la MISMA persona y el MISMO monto que no se tomó? Se dice cuál y por qué
  // (otra empresa, fuera de fecha, otra moneda, ya usado en otro recibo…), para corregirlo en la hoja de Vouchers.
  var quien = {};
  Object.keys(usados).forEach(function (id) { quien[id] = usados[id]; });
  recibos.forEach(function (rc) {
    if (rc.pagos.length) return;
    var dni = rc.emisor.slice(2, 10);
    var cand = vouchers.filter(function (v) {
      if (!(igual(v.monto, rc.neto) || (rc.ret && igual(v.monto, rc.bruta)))) return false;
      return v.idb ? (v.idb === rc.emisor || v.idb === dni) : paraQuien(v, rc) === 'nombre';
    });
    // ¿hay del mismo monto y casi la misma fecha que NO se reconocen como de esta persona? → qué persona / RUC dicen
    var mismo = vouchers.filter(function (v) {
      return cand.indexOf(v) < 0 && (igual(v.monto, rc.neto) || (rc.ret && igual(v.monto, rc.bruta))) && v.fecha instanceof Date && rc.fecha instanceof Date && Math.abs(v.fecha - rc.fecha) <= 3 * DIA;
    }).slice(0, 3);
    var otros = mismo.length ? ' · 🔎 mismo monto y fecha, pero otra persona según el voucher: ' + mismo.map(function (v) {
      return v.id + ' («' + v.nombre + '»' + (v.idb ? ', RUC/DNI ' + v.idb : '') + (quien[v.id] ? ', ya usado' : '') + ')';
    }).join(' · ') + ' — si es de este recibo, corrija el beneficiario o el RUC en la hoja de Vouchers' : '';
    if (!cand.length) { if (otros) rc.como = otros.slice(3); return; }
    var v = cand.sort(function (a, b) { return Math.abs((a.fecha || 0) - rc.fecha) - Math.abs((b.fecha || 0) - rc.fecha); })[0], por = [];
    if (quien[v.id]) por.push('ya se usó para ' + quien[v.id].map(function (k) { return k.split('|')[2]; }).join(', '));
    if (v.pagador && v.pagador !== rc.empresa) por.push('el voucher dice otra empresa (' + v.pagador + ')');
    if (v.moneda !== rc.moneda) por.push('otra moneda');
    if (!(v.fecha instanceof Date)) por.push('el voucher no tiene fecha legible');
    else if (rc.fecha instanceof Date && (v.fecha < rc.fecha.getTime() - HCO_ANTES_ * DIA || v.fecha > rc.fecha.getTime() + HCO_DESPUES_ * DIA)) por.push('fecha fuera de rango');
    if (rechazado(rc, v)) por.push('lo marcó ✖');
    rc.como = '🔎 posible pago: ' + v.id + ' (' + v.monto.toFixed(2) + ', ' + (v.fecha instanceof Date ? Utilities.formatDate(v.fecha, 'America/Lima', 'dd/MM/yyyy') : 's/f') + ')' +
      (por.length ? ' — no se tomó: ' + por.join('; ') : ' — no se tomó (revisar)') + otros;
  });

  var hoy = new Date(), comparte = {};
  var vence = Number(HCP_param_(ss, 'Días para vencido', '30', 'Un recibo sin pagar pasa a ⏰ Vencido después de estos días desde su emisión.')) || 30;
  recibos.forEach(function (rc) { rc.pagos.forEach(function (v) { comparte[v.id] = (comparte[v.id] || 0) + 1; }); });
  recibos.forEach(function (rc) {
    var pagado = rc.pagos.reduce(function (s, v) { return s + v.monto; }, 0);
    // un pago repartido entre varios recibos (también si se confirmó con ✔): a cada uno su neto
    if (rc.pagos.some(function (v) { return comparte[v.id] > 1; })) pagado = Math.min(pagado, rc.neto);
    if (rc.sinRetener) pagado = rc.neto;                     // pagó la bruta: el recibo queda pagado (la retención va aparte)
    if (rc.efectivo) pagado = rc.neto;                       // 💵 marcado como pagado en efectivo: queda pagado completo
    rc.pagado = HON_r2_(pagado);
    rc.saldo = HON_r2_(Math.max(0, rc.neto - rc.pagado));
    var dias = rc.fecha instanceof Date ? Math.floor((hoy - rc.fecha) / DIA) : '';
    rc.dias = rc.saldo > HCO_TOL_ ? dias : '';
    rc.estado = !rc.pagos.length ? (dias !== '' && dias > vence ? '⏰ Vencido' : '🔴 Por pagar') :
      rc.sinRetener ? '⚠️ Pagado SIN descontar la retención' : rc.parcial || rc.saldo > HCO_TOL_ ? '🟡 Pago parcial' :
      rc.sugerido ? '💡 Sugerido (por nombre): marque ✔ o ✖' : rc.efectivo ? '✅ Pagado (efectivo)' : '✅ Pagado';
    rc.fechaPago = rc.pagos.length ? rc.pagos.reduce(function (m, v) { return v.fecha && (!m || v.fecha > m) ? v.fecha : m; }, null) : '';
  });

  // 🛡 suspensión de 4ta y retención del 8 % (CuentasPorPagar.js): si falla, la conciliación sale igual
  var resumenSusp = '';
  try { resumenSusp = HCP_aplicarSuspensiones_(ss, recibos, datos.empresas); } catch (e) { console.warn('Suspensiones: ' + e.message); resumenSusp = '⚠️ suspensiones: ' + e.message; }
  marca('cruce y suspensiones');
  HCO_escribirConciliacion_(recibos, HCP_resumen_(recibos, resumenSusp));
  marca('cuentas por pagar');
  HCO_escribirPorPagar_(recibos, datos.empresas);
  var sin = HCO_escribirSinRecibo_(vouchers, usados, recibos, datos.empresas);
  HCO_escribirRetencion_(recibos, datos.empresas);
  marca('fin');
  try { REG_anotar_('Honorarios', 'conciliar · tiempos', Math.round((Date.now() - HCO_T0_) / 1000), tt.join(' · ')); } catch (e) {}

  var cuenta = function (rx) { return recibos.filter(function (rc) { return rx.test(rc.estado); }).length; };
  return { texto: recibos.length + ' recibos cruzados con ' + vouchers.length + ' vouchers:\n' +
    '✅ ' + cuenta(/^✅/) + ' pagados · 💡 ' + cuenta(/^💡/) + ' sugeridos · 🟡 ' + cuenta(/^🟡/) + ' parciales · ⚠️ ' + cuenta(/^⚠️/) +
    ' sin descontar retención · 🔴 ' + cuenta(/^🔴/) + ' por pagar · ⏰ ' + cuenta(/^⏰/) + ' vencidos.\n' +
    (manuales.length ? '✍️ ' + manuales.length + ' pago(s) en efectivo u otros incluidos.\n' : '') + (resumenSusp ? '🛡 ' + resumenSusp + '\n' : '') + '❓ ' + sin + ' pago(s) a personas sin recibo.\n\n' +
    'Revise ' + HCO_HOJA.CONC + ' (marque ✔ o ✖ en los sugeridos y luego 💾 Guardar confirmaciones), ' + HCO_HOJA.SUSP + ', ' + HCO_HOJA.PAGAR + ', ' +
    HCO_HOJA.SIN + ' y ' + HCO_HOJA.RET + '.' };
}

/** Subconjunto (hasta 12 elementos) cuya suma da 'meta' (±tolerancia). null si no hay. */
function HCO_subconjunto_(items, valor, meta) {
  var n = Math.min(items.length, 12), mejor = null;
  for (var m = 1; m < (1 << n); m++) {
    var s = 0, sel = [];
    for (var i = 0; i < n; i++) if (m & (1 << i)) { s += valor(items[i]); sel.push(items[i]); }
    if (Math.abs(s - meta) <= HCO_TOL_ && (!mejor || sel.length < mejor.length)) mejor = sel;
  }
  return mejor;
}

/* ============================================================ pestañas */

function HCO_txtVoucher_(v) {
  if (v.manual) return ['✍️ ' + (v.banco || 'Pago manual'), v.moneda + ' ' + v.monto.toFixed(2), v.fecha instanceof Date ? Utilities.formatDate(v.fecha, 'America/Lima', 'dd/MM/yyyy') : '',
    v.clave ? 'marcado en esta pestaña' : v.nota].filter(Boolean).join(' · ');   // 💵 sin la clave interna
  return [v.banco, v.op ? 'op ' + v.op : '', v.moneda + ' ' + v.monto.toFixed(2), v.id].filter(Boolean).join(' · ');
}

/** 🖼 Enlace al archivo ORIGINAL del voucher (foto o PDF en Drive, por su nombre en la columna «Archivo» de la hoja de
 * Vouchers), en vez de la fila de la hoja. Se buscan por tandas de 25 nombres; si no se encuentra, queda la fila. */
function HCO_urlsArchivos_(recibos) {
  var nombres = {};
  recibos.forEach(function (rc) { var v = rc.pagos[0]; if (v && !v.manual && v.archivo) nombres[v.archivo] = ''; });
  // ⚡ se recuerdan 6 h (la búsqueda en Drive era lo más lento) y se deja de buscar si el tiempo se acaba (queda la fila)
  var cache = CacheService.getScriptCache(), llave = function (n) { return 'hcoU_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, n)); };
  var todas = Object.keys(nombres), guardadas = {};
  for (var g = 0; g < todas.length; g += 100) {
    var ks = todas.slice(g, g + 100).map(llave), got = cache.getAll(ks);
    todas.slice(g, g + 100).forEach(function (n, j) { if (got[ks[j]]) nombres[n] = got[ks[j]]; });
  }
  var lista = todas.filter(function (n) { return !nombres[n]; });
  for (var i = 0; i < lista.length; i += 25) {
    if (Date.now() - HCO_T0_ > 250000) { console.warn('Enlaces a vouchers: sin tiempo, quedan ' + (lista.length - i)); break; }
    (function buscar(grupo) {   // si la tanda falla (consulta larga o nombre raro) se parte en mitades: no se pierden las 25
      var q = grupo.map(function (n) { return "title = '" + n.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }).join(' or ');
      try {
        var it = DriveApp.searchFiles('(' + q + ') and trashed = false');
        while (it.hasNext()) { var f = it.next(); if (!nombres[f.getName()]) { nombres[f.getName()] = f.getUrl(); guardadas[llave(f.getName())] = f.getUrl(); } }
      } catch (e) {
        if (grupo.length > 1 && Date.now() - HCO_T0_ < 250000) { var m = Math.ceil(grupo.length / 2); buscar(grupo.slice(0, m)); buscar(grupo.slice(m)); }
        else console.warn('Archivos de vouchers: ' + e.message);
      }
    })(lista.slice(i, i + 25));
  }
  try { if (Object.keys(guardadas).length) cache.putAll(guardadas, 21600); } catch (e) {}
  recibos.forEach(function (rc) { var v = rc.pagos[0]; if (v && !v.manual && nombres[v.archivo]) { v.urlFila = v.urlFila || v.url; v.url = nombres[v.archivo]; v.esArchivo = true; } });
}

/** Formatos por NOMBRE de columna → por posición (para HON_escribirTabla_). */
function HCO_formatos_(porNombre) {
  var f = {};
  Object.keys(porNombre).forEach(function (n) { var i = HCO_ENC_.indexOf(n); if (i >= 0) f[i] = porNombre[n]; });
  return f;
}

function HCO_escribirConciliacion_(recibos, nota) {
  try { HCO_urlsArchivos_(recibos); } catch (e) { console.warn('Enlaces a vouchers: ' + e.message); }
  var orden = { '⏰': 0, '🔴': 1, '⚠': 2, '🟡': 3, '💡': 4, '✅': 5 };
  recibos = recibos.slice().sort(function (a, b) {
    return (orden[a.estado.slice(0, 1)] != null ? orden[a.estado.slice(0, 1)] : 9) - (orden[b.estado.slice(0, 1)] != null ? orden[b.estado.slice(0, 1)] : 9) ||
      String(a.r.empresa).localeCompare(String(b.r.empresa)) || ((a.fecha || 0) - (b.fecha || 0));
  });
  var filas = recibos.map(function (rc) {
    var v0 = rc.pagos[0];
    var ver = v0 && v0.url ? (v0.manual ? '📎 Sustento' : v0.esArchivo ? (/\.pdf$/i.test(v0.archivo) ? '📄 Voucher PDF' + (v0.pag ? ' pág. ' + v0.pag : '') : '🖼 Voucher') : '📋 Fila del voucher') +
      (rc.pagos.length > 1 ? ' (+' + (rc.pagos.length - 1) + ')' : '') : '';
    var per = rc.r.periodo ? HON_periodoTexto_(rc.r.periodo) : (rc.fecha instanceof Date ? Utilities.formatDate(rc.fecha, 'America/Lima', 'yyyy-MM') : '');
    return [rc.r.empresa, per, rc.nombre, rc.emisor, rc.comp, rc.fecha, rc.bruta, rc.ret, rc.neto, rc.pagado, rc.saldo, rc.estado,
      !!rc.efectivo, rc.efectivo && rc.efectivo.url ? '📎 Ver sustento' : '', rc.dias === '' ? '' : rc.dias,
      rc.susp || '', rc.retTxt || '', rc.como, rc.pagos.map(HCO_txtVoucher_).join('\n'), ver, rc.fechaPago || '', false, false,
      rc.clave + '#' + rc.pagos.map(function (v) { return v.id; }).join(',')];
  });
  var h = HON_escribirTabla_(HCO_HOJA.CONC, '💸 Cuentas por pagar · recibos por honorarios', nota ||
    'Neto a pagar = renta bruta − retención. ✔ = el pago sugerido sí es · ✖ = no es. Luego menú → 💾 Guardar confirmaciones.',
    HCO_ENC_, filas, HCO_formatos_({ 'Periodo': '@', 'RUC emisor': '@', 'Recibo': '@', 'Emisión': 'dd/mm/yyyy', 'Renta bruta': '#,##0.00', 'Retención (recibo)': '#,##0.00',
      'Neto a pagar': '#,##0.00', 'Pagado': '#,##0.00', 'Saldo': '#,##0.00', 'Días': '0', 'Fecha de pago': 'dd/mm/yyyy' }),
    [180, 70, 220, 100, 80, 85, 90, 90, 95, 90, 85, 190, 70, 150, 50, 190, 210, 160, 280, 95, 90, 75, 65, 60]);
  h.getRange(2, 1).setWrap(false).setFontColor('#1f3b5c').setFontWeight('bold');
  if (filas.length) {
    var col = function (n) { return HCO_ENC_.indexOf(n) + 1; };
    h.getRange(4, col('✔ Confirmar'), filas.length, 2).insertCheckboxes();
    // 💵 Efectivo: casilla · 🔗 Sustento: enlace (pegar un enlace también lo marca). Ver HCP_alEditar (CuentasPorPagar.js).
    try {
      if (HCP_efectivoActivo_(SpreadsheetApp.getActiveSpreadsheet())) {
        h.getRange(4, col('💵 Efectivo'), filas.length, 1).insertCheckboxes();
        h.getRange(4, col('🔗 Sustento'), filas.length, 1).setRichTextValues(recibos.map(function (rc, i) {
          var t = SpreadsheetApp.newRichTextValue().setText(filas[i][col('🔗 Sustento') - 1] || '');
          if (rc.efectivo && rc.efectivo.url) t.setLinkUrl(rc.efectivo.url);
          return [t.build()];
        }));
        h.getRange(3, col('💵 Efectivo')).setNote('Marque si este recibo se pagó en EFECTIVO: queda ✅ Pagado por el saldo con fecha de hoy y se anota solo en «✍️ Pagos en efectivo u otros». Desmarcar = deshacer. Se apaga en Config «Marcar efectivo en Cuentas por pagar».');
        h.getRange(3, col('🔗 Sustento')).setNote('Opcional: pegue el enlace de Drive de la foto del cargo firmado o del recibo de caja. Pegar solo el enlace también lo marca como efectivo.');
        HCP_asegurarDisparador_();
      }
    } catch (e) { console.warn('Columna Efectivo: ' + e.message); }
    h.getRange(4, col('Pago(s)'), filas.length, 1).setWrap(true);
    // «Ver pago» con enlace (texto enriquecido: no depende del separador de fórmulas del idioma de la hoja)
    h.getRange(4, col('Ver pago'), filas.length, 1).setRichTextValues(recibos.map(function (rc, i) {
      var t = SpreadsheetApp.newRichTextValue().setText(filas[i][col('Ver pago') - 1] || '');
      if (rc.pagos[0] && rc.pagos[0].url && filas[i][col('Ver pago') - 1]) t.setLinkUrl(rc.pagos[0].url);
      return [t.build()];
    }));
    h.getRange(4, 1, filas.length, HCO_ENC_.length).setBackgrounds(recibos.map(function (rc) {
      var c = /^✅/.test(rc.estado) ? '#e8f5e9' : /^💡/.test(rc.estado) ? '#e3f2fd' : /^🟡/.test(rc.estado) ? '#fff8e1' : /^⚠️/.test(rc.estado) ? '#fff3e0' :
        /^⏰/.test(rc.estado) ? '#f8d7da' : '#fdecea';
      return HCO_ENC_.map(function () { return c; });
    }));
    // las alertas de retención en negrita naranja
    h.getRange(4, col('Retención 8 %'), filas.length, 1).setFontColors(recibos.map(function (rc) { return [/^⚠️/.test(rc.retTxt || '') ? '#c2410c' : '#334155']; }));
  }
  h.hideColumns(HCO_ENC_.length);
  h.setFrozenColumns(3);
}

function HCO_escribirPorPagar_(recibos, empresas) {
  var g = {};
  recibos.filter(function (rc) { return rc.saldo > HCO_TOL_ && !/^⚠️/.test(rc.estado); }).forEach(function (rc) {
    var k = rc.empresa + '|' + rc.emisor;
    var x = g[k] = g[k] || { empresa: empresas[rc.empresa] || rc.empresa, emisor: rc.nombre, ruc: rc.emisor, n: 0, neto: 0, ret: 0, mas: null, lista: [] };
    x.n++; x.neto += rc.saldo; x.ret += rc.pagado ? 0 : rc.ret;
    if (rc.fecha instanceof Date && (!x.mas || rc.fecha < x.mas)) x.mas = rc.fecha;
    x.lista.push(rc.comp);
  });
  var hoy = new Date();
  var filas = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.neto - a.neto; }).map(function (x) {
    return [x.empresa, x.emisor, x.ruc, x.n, HON_r2_(x.neto), HON_r2_(x.ret), x.mas || '', x.mas ? Math.floor((hoy - x.mas) / 86400000) : '', x.lista.join(', ')];
  });
  HON_escribirTabla_(HCO_HOJA.PAGAR, '💸 Honorarios por pagar (cuentas por pagar)',
    'Neto pendiente de pagar a cada emisor. "Retención a aplicar" = lo que se descuenta del recibo y se paga a SUNAT en el mes en que se paga.',
    ['Empresa', 'Emisor', 'RUC emisor', 'Recibos', 'Neto pendiente', 'Retención a aplicar', 'Recibo más antiguo', 'Días', 'Recibos pendientes'],
    filas, { 2: '@', 4: '#,##0.00', 5: '#,##0.00', 6: 'dd/mm/yyyy' }, [190, 250, 100, 70, 110, 120, 100, 55, 300]);
}

function HCO_escribirSinRecibo_(vouchers, usados, recibos, empresas) {
  // Pagos a personas (RUC 10 / DNI en el voucher, o nombre igual al de un emisor) que no quedaron en ningún recibo.
  var emisores = {};
  recibos.forEach(function (rc) { emisores[rc.emisor] = rc.nombre; emisores[rc.emisor.slice(2, 10)] = rc.nombre; });
  var nombres = Object.keys(emisores).filter(function (k) { return k.length === 11; }).map(function (k) { return { ruc: k, nombre: emisores[k] }; });
  var filas = [];
  vouchers.forEach(function (v) {
    if (usados[v.id] || !v.pagador) return;
    var quien = '';
    if (v.idb && (v.idb.length === 8 || /^10/.test(v.idb))) quien = emisores[v.idb] || '(persona con ' + (v.idb.length === 8 ? 'DNI ' : 'RUC ') + v.idb + ')';
    else if (!v.idb) {
      var m = nombres.filter(function (e) { return HCO_parecido_(v.nombre, e.nombre) >= 85; })[0];
      if (m) quien = m.nombre + ' (por nombre)';
    }
    if (!quien) return;
    filas.push([empresas[v.pagador] || v.pagador, v.fecha || '', v.banco, v.op, v.moneda, v.monto, v.nombre, quien, v.id]);
  });
  HON_escribirTabla_(HCO_HOJA.SIN, '❓ Pagos a personas sin recibo por honorarios',
    'Vouchers a personas naturales que no cuadran con ningún recibo: ¿falta pedir el RHE?, ¿es un adelanto?, ¿es otro tipo de pago (planilla, reembolso)?',
    ['Empresa (paga)', 'Fecha', 'Banco', 'N° operación', 'Moneda', 'Monto', 'Beneficiario (voucher)', 'Parece ser', 'Voucher'],
    filas, { 1: 'dd/mm/yyyy', 3: '@', 5: '#,##0.00' }, [190, 90, 90, 110, 60, 95, 250, 260, 120]);
  return filas.length;
}

function HCO_escribirRetencion_(recibos, empresas) {
  // La retención de 4ta se declara y paga en el mes en que se PAGA el recibo (no en el de emisión).
  var g = {};
  recibos.filter(function (rc) { return rc.ret && rc.pagos.length && rc.fechaPago; }).forEach(function (rc) {
    var mes = Utilities.formatDate(rc.fechaPago, 'America/Lima', 'yyyy-MM');
    var k = rc.empresa + '|' + mes;
    var x = g[k] = g[k] || { empresa: empresas[rc.empresa] || rc.empresa, mes: mes, n: 0, bruta: 0, ret: 0, sin: 0 };
    x.n++; x.bruta += rc.bruta;
    if (rc.sinRetener) x.sin += rc.ret; else x.ret += rc.ret;
  });
  var filas = Object.keys(g).sort().map(function (k) { var x = g[k]; return [x.empresa, x.mes, x.n, HON_r2_(x.bruta), HON_r2_(x.ret), HON_r2_(x.sin)]; });
  HON_escribirTabla_(HCO_HOJA.RET, '🧾 Retención de 4ta por MES DE PAGO (PLAME / 0621)',
    'La retención se declara en el periodo en que se paga el honorario. "Sin descontar" = se pagó la renta bruta: la retención igual se debe a SUNAT.',
    ['Empresa', 'Mes de pago', 'Recibos pagados', 'Renta bruta', 'Retención retenida', 'Retención NO descontada'],
    filas, { 1: '@', 3: '#,##0.00', 4: '#,##0.00', 5: '#,##0.00' }, [200, 90, 110, 110, 130, 150]);
}

/* ============================================================ decisiones ✔ / ✖ */

function HCO_leerDecisiones_(ss) {
  var h = ss.getSheetByName(HCO_HOJA.DEC), d = {};
  if (!h || h.getLastRow() < 2) return d;
  h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(function (r) {
    if (!r[0]) return;
    if (String(r[1]).indexOf('✖') === 0) d[r[0] + '|✖'] = (d[r[0] + '|✖'] || '') + String(r[1]).slice(1) + ',';
    else d[r[0]] = String(r[1]);
  });
  return d;
}

function HCO_guardarDecisiones_(ss) {
  var h = ss.getSheetByName(HCO_HOJA.CONC);
  if (!h || h.getLastRow() < 4) return 0;
  var v = h.getRange(4, 1, h.getLastRow() - 3, HCO_ENC_.length).getValues();
  var iOk = HCO_ENC_.indexOf('✔ Confirmar'), iNo = HCO_ENC_.indexOf('✖ No es'), iClave = HCO_ENC_.indexOf('Clave');
  var dec = ss.getSheetByName(HCO_HOJA.DEC);
  if (!dec) { dec = ss.insertSheet(HCO_HOJA.DEC); dec.getRange(1, 1, 1, 3).setValues([['Recibo', 'Voucher(s) o ✖voucher', 'Fecha']]); dec.hideSheet(); }
  var nuevas = [];
  v.forEach(function (r) {
    var p = String(r[iClave]).split('#'), clave = p[0], ids = p[1] || '';
    if (r[iOk] === true && ids) nuevas.push([clave, ids, new Date()]);
    else if (r[iNo] === true && ids) nuevas.push([clave, '✖' + ids, new Date()]);
  });
  if (nuevas.length) dec.getRange(dec.getLastRow() + 1, 1, nuevas.length, 3).setValues(nuevas);
  return nuevas.length;
}
