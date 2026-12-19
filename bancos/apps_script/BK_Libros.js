/**
 * 🏦 Bancos · Grupo — BK_Libros.js: un libro por empresa y año en Drive, dentro de su carpeta.
 *   🏦 Estados de cuenta / EMPRESA / 2026 / «🏦 Bancos EMPRESA 2026»
 * Pestañas:
 *   📅 Resumen      → primero el consolidado de la empresa (todas sus cuentas juntas, por moneda, y el total en soles con el
 *                     tipo de cambio de cierre) y luego cada cuenta: saldo inicial, abonos, cargos, ITF, comisiones y saldo final.
 *   BCP S/ ••1234…  → una por cuenta: los movimientos del año con el subtotal de cada mes (fucsia = con aviso).
 *   ⚠️ Por revisar  → solo lo que no cuadró, no se pudo leer o tiene avisos.
 * Se rehacen solos cuando llegan movimientos nuevos (⚙️ Config → libros = SI) o con el menú.
 */
function BK_menuLibros() {
  var r = BK_rehacerLibros_(null);
  SpreadsheetApp.getActiveSpreadsheet().toast(r.n + ' libro(s) al día en Drive.' + (r.faltan.length ? ' Faltan ' + r.faltan.length + ': vuelva a usar el menú.' : ''), '🏦 Bancos', 6);
}

/** lp = {'RUC|AAAA': 1} (solo esos) o null (todos); t0 = cuándo empezó la ejecución. → {n hechos, faltan: ['RUC|AAAA']} */
function BK_rehacerLibros_(lp, t0) {
  var A = BK_soloEstados_(BK_arch_()), M = BK_mov_(), pares = {};
  A.forEach(function (a) { if (a.empresa_ruc && /^\d{6}$/.test(String(a.periodo))) pares[a.empresa_ruc + '|' + String(a.periodo).slice(0, 4)] = 1; });
  var n = 0, faltan = [];
  t0 = t0 || Date.now();
  Object.keys(pares).sort().forEach(function (k) {
    if (lp && !lp[k]) return;
    if (Date.now() - t0 > 4.5 * 60 * 1000) { faltan.push(k); return; }   // tope de 6 min de Apps Script
    try { BK_libro_(k.split('|')[0], k.split('|')[1], A, M); n++; } catch (e) { BK_log_('❌ Libro', k.split('|')[1] + ': ' + e.message); }
  });
  if (n) BK_log_('📚 Libros', n + ' libro(s) por empresa y año al día en Drive' + (faltan.length ? ' · faltan ' + faltan.length + ' (siguen en la próxima vuelta)' : ''));
  return { n: n, faltan: faltan };
}

function BK_libro_(ruc, anio, A, M) {
  var emp = BK_empresaPorRuc_(ruc) || { ruc: ruc, nombre: ruc };
  var carpeta = BK_subcarpeta_(BK_subcarpeta_(BK_carpetaRaiz_(), emp.nombre), anio);
  var nombre = '🏦 Bancos ' + emp.nombre + ' ' + anio, clave = 'BK_LIBRO_' + ruc + '_' + anio, ss = null;
  var id = BK_props_().getProperty(clave);
  if (id) { try { ss = SpreadsheetApp.openById(id); if (DriveApp.getFileById(id).isTrashed()) ss = null; } catch (e) { ss = null; } }
  if (!ss) {
    var it = carpeta.getFilesByName(nombre);
    if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
    else { ss = SpreadsheetApp.create(nombre); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
    BK_props_().setProperty(clave, ss.getId());
  }
  var Ae = A.filter(function (a) { return a.empresa_ruc === ruc && String(a.periodo).slice(0, 4) === anio; });
  var Me = M.filter(function (m) { return m.empresa_ruc === ruc && m.dup !== 1 && m.fecha instanceof Date && String(m.fecha.getFullYear()) === anio; });
  var cuentas = BK_cuentasDe_(Ae);
  var usadas = {};
  usadas[BK_libroResumen_(ss, emp, anio, cuentas, Me)] = 1;
  cuentas.forEach(function (c) { usadas[BK_libroCuenta_(ss, c, Me)] = 1; });
  usadas[BK_libroRevisar_(ss, Ae, Me)] = 1;
  ss.getSheets().forEach(function (h) { if (!usadas[h.getName()] && ss.getSheets().length > 1) ss.deleteSheet(h); });
  return ss.getId();
}

function BK_hojaDe_(ss, nombre, pos) {
  var h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  h.clear(); h.clearConditionalFormatRules();
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).breakApart();
  ss.setActiveSheet(h); ss.moveActiveSheet(Math.min(pos, ss.getSheets().length));
  h.setHiddenGridlines(true);
  return h;
}

function BK_nombreCuenta_(c) { return (c.banco + ' ' + BK_mon_(c.moneda) + ' ' + BK_tapaCuenta_(c.cuenta)).slice(0, 90); }

function BK_libroResumen_(ss, emp, anio, cuentas, Me) {
  var nombre = '📅 Resumen ' + anio, h = BK_hojaDe_(ss, nombre, 1), NC = 15;
  BK_combinar_(h, h.getRange(1, 1, 1, NC)).setValue('🏦 ' + emp.nombre + ' — bancos ' + anio).setBackground(BK_.C.titulo).setFontColor('#fff').setFontWeight('bold').setFontSize(14);
  BK_combinar_(h, h.getRange(2, 1, 1, NC)).setValue('Actualizado ' + BK_ahora_() + ' desde la hoja «🏦 Bancos · Grupo». Vacío = falta el estado de cuenta de ese mes.').setFontColor('#6b7280').setFontSize(9);
  var f = 4, filas = [], estilos = [], notas = [];
  var num = function (x) { return x === '' || x === null || x === undefined ? null : Number(x); };
  // lo de cada cuenta, mes a mes
  var datos = cuentas.map(function (c) {
    var porMes = {};
    c.arch.forEach(function (a) { var m = Number(String(a.periodo).slice(4, 6)); if (!porMes[m] || String(a.hasta) > String(porMes[m].hasta)) porMes[m] = a; });
    var mov = {};
    Me.forEach(function (m) {
      if (m.banco !== c.banco || String(m.cuenta || '(sin número)') !== String(c.cuenta) || m.moneda !== c.moneda) return;
      var k = m.fecha.getMonth() + 1, x = mov[k] || (mov[k] = { ab: 0, ca: 0, itf: 0, com: 0 });
      x.ab = BK_r2_(x.ab + (Number(m.abono) || 0)); x.ca = BK_r2_(x.ca + (Number(m.cargo) || 0));
      if (m.tipo === 'ITF') x.itf = BK_r2_(x.itf + (Number(m.cargo) || 0) + (Number(m.itf) || 0));
      else if (m.itf) x.itf = BK_r2_(x.itf + Number(m.itf));
      if (m.tipo === 'Comisión / mantenimiento') x.com = BK_r2_(x.com + (Number(m.cargo) || 0));
    });
    return { c: c, porMes: porMes, mov: mov };
  });
  var linea = function (tit, fn, total, faltas) {
    var fila = ['   ' + tit], nota = [''], suma = 0, ult = '';
    for (var m = 1; m <= 12; m++) {
      var v = fn(m);
      fila.push(v === null || v === undefined ? '' : v);
      nota.push(faltas ? BK_notaFalta_(faltas[m]) : '');
      if (v !== null && v !== undefined && v !== '') { suma = BK_r2_(suma + Number(v)); ult = v; }
    }
    fila.push(total === 'suma' ? suma : total === 'ult' ? ult : total === 'pri' ? (fila.slice(1, 13).filter(function (x) { return x !== ''; })[0] || '') : '');
    fila.push(''); nota.push(''); nota.push('');
    notas.push(nota);
    return fila;
  };
  var vacia = function (estilo) { filas.push(new Array(NC).fill('')); estilos.push(estilo || 'blanco'); notas.push(new Array(NC).fill('')); };

  // 🏢 consolidado: todas las cuentas de la empresa juntas (por moneda) y, si hay dólares, el total en soles
  if (datos.length > 1) {
    filas.push(['🏢 Todas las cuentas de ' + emp.nombre + ' (consolidado)'].concat(BK_.MES).concat(['Año', ''])); estilos.push('tit'); notas.push(new Array(NC).fill(''));
    var mons = {};
    datos.forEach(function (d) { mons[d.c.moneda || 'PEN'] = 1; });
    var sf = {}, tipoTc = BK_tcTipo_(), tc = null;
    Object.keys(mons).sort().forEach(function (mon) {      // PEN y luego USD
      var ds = datos.filter(function (d) { return (d.c.moneda || 'PEN') === mon; }), sm = BK_mon_(mon);
      var serie = function (fn) {
        return BK_sumarCuentas_(ds.map(function (d) { var v = [null]; for (var m = 1; m <= 12; m++) v.push(fn(d, m)); return { nombre: BK_nombreCuenta_(d.c), vals: v }; }));
      };
      var si = serie(function (d, m) { return d.porMes[m] ? num(d.porMes[m].si) : null; });
      var ab = serie(function (d, m) { return d.mov[m] ? d.mov[m].ab : d.porMes[m] ? 0 : null; });
      var ca = serie(function (d, m) { return d.mov[m] ? d.mov[m].ca : d.porMes[m] ? 0 : null; });
      sf[mon] = serie(function (d, m) { return d.porMes[m] ? num(d.porMes[m].sf) : null; });
      filas.push(linea('Saldo inicial ' + sm, function (m) { return si.v[m]; }, 'pri', si.falta)); estilos.push('n');
      filas.push(linea('Abonos ' + sm, function (m) { return ab.v[m]; }, 'suma', ab.falta)); estilos.push('n');
      filas.push(linea('Cargos ' + sm, function (m) { return ca.v[m]; }, 'suma', ca.falta)); estilos.push('n');
      filas.push(linea('Saldo final ' + sm + ' (' + ds.length + (ds.length === 1 ? ' cuenta)' : ' cuentas)'), function (m) { return sf[mon].v[m]; }, 'ult', sf[mon].falta)); estilos.push('sf');
    });
    if (tipoTc && sf.USD) {
      try { tc = BK_tcCierre_([anio]); } catch (e) { tc = null; }
      if (tc) {
        var tcMes = function (m) { return BK_tcDe_(tc, anio + ('0' + m).slice(-2), tipoTc); };
        var cv = BK_enSoles_(sf.PEN ? sf.PEN.v : null, sf.USD.v, tcMes);
        filas.push(linea('≈ Saldo final total en S/ (US$ al tipo de cambio de cierre)', function (m) { return cv.v[m]; }, 'ult')); estilos.push('conv');
        filas.push(linea('💱 Tipo de cambio SBS de cierre (' + tipoTc + ')', tcMes, '')); estilos.push('tc');
      }
    }
    vacia();
  }

  datos.forEach(function (d) {
    var c = d.c, porMes = d.porMes, mov = d.mov;
    filas.push([BK_nombreCuenta_(c) + '   (cuenta ' + c.cuenta + ')'].concat(BK_.MES).concat(['Año', ''])); estilos.push('tit'); notas.push(new Array(NC).fill(''));
    filas.push(linea('Saldo inicial', function (m) { return porMes[m] ? porMes[m].si : null; }, 'pri')); estilos.push('n');
    filas.push(linea('Abonos (entradas)', function (m) { return mov[m] ? mov[m].ab : null; }, 'suma')); estilos.push('n');
    filas.push(linea('Cargos (salidas)', function (m) { return mov[m] ? mov[m].ca : null; }, 'suma')); estilos.push('n');
    filas.push(linea('   de ellos ITF', function (m) { return mov[m] ? mov[m].itf : null; }, 'suma')); estilos.push('d');
    filas.push(linea('   de ellos comisiones', function (m) { return mov[m] ? mov[m].com : null; }, 'suma')); estilos.push('d');
    filas.push(linea('Saldo final', function (m) { return porMes[m] ? porMes[m].sf : null; }, 'ult')); estilos.push('sf');
    filas.push(linea('Estado', function (m) { return porMes[m] ? (BK_EST_[porMes[m].estado] || ['?'])[0] : null; }, '')); estilos.push('est');
    vacia();
  });
  if (!filas.length) { h.getRange(f, 1).setValue('Sin estados de cuenta en ' + anio + '.'); return nombre; }
  var r = h.getRange(f, 1, filas.length, NC);
  r.setValues(filas);
  r.setNumberFormats(estilos.map(function (s) { return new Array(NC).fill(s === 'tc' ? '0.000;-0.000;""' : '#,##0.00;[Red]-#,##0.00;""'); }));
  r.setNotes(notas);
  r.setBackgrounds(notas.map(function (n, i) {
    var base = estilos[i] === 'tit' ? BK_.C.banda : estilos[i] === 'sf' ? BK_.C.claro : estilos[i] === 'conv' ? '#ecfdf5' : '#ffffff';
    return n.map(function (x, j) { return x && j >= 1 && j <= 12 ? BK_.C.duda : base; });
  }));
  estilos.forEach(function (s, i) {
    var fila = h.getRange(f + i, 1, 1, NC);
    if (s === 'tit') fila.setFontColor('#fff').setFontWeight('bold').setHorizontalAlignment('center');
    if (s === 'sf') fila.setFontWeight('bold');
    if (s === 'conv') fila.setFontWeight('bold').setFontStyle('italic').setFontColor('#065f46');
    if (s === 'd' || s === 'tc') fila.setFontColor('#6b7280').setFontSize(9);
    if (s === 'est') h.getRange(f + i, 2, 1, 12).setHorizontalAlignment('center');
  });
  h.getRange(f, 1, filas.length, 1).setHorizontalAlignment('left');
  h.setColumnWidth(1, 300);
  for (var k = 2; k <= 13; k++) h.setColumnWidth(k, 92);
  h.setColumnWidth(14, 110); h.setColumnWidth(15, 20);
  BK_congelarA_(h);
  return nombre;
}

function BK_libroCuenta_(ss, c, Me) {
  var nombre = BK_nombreCuenta_(c), h = BK_hojaDe_(ss, nombre, 99), NC = 10, F0 = 4;   // fila 2: bloques · 3: títulos · 4: datos
  var movs = Me.filter(function (m) { return m.banco === c.banco && String(m.cuenta || '(sin número)') === String(c.cuenta) && m.moneda === c.moneda; })
    .sort(function (a, b) { return a.fecha - b.fecha; });
  BK_combinar_(h, h.getRange(1, 1, 1, NC)).setValue('🏦 ' + c.empresa + ' · ' + c.banco + ' · ' + BK_mon_(c.moneda) + ' · cuenta ' + c.cuenta)
    .setBackground(BK_.C.titulo).setFontColor('#fff').setFontWeight('bold').setFontSize(12);
  // A–F lo que dice el banco · G–I lo que agrega la hoja · J el cruce
  var tit = ['Fecha', 'Descripción', 'N° operación', 'Cargo', 'Abono', 'Saldo', 'Tipo', 'RUC', 'Avisos', '🔗 Cruce'];
  h.getRange(3, 1, 1, NC).setValues([tit]).setFontWeight('bold').setHorizontalAlignment('center');
  BK_bloques_(h, 2, 3, [['eecc', 1, 6], ['otros', 7, 3], ['cruce', 10, 1]]);
  var filas = [], est = [], mes = -1, ca = 0, ab = 0;
  var cerrar = function () {
    if (mes < 0) return;
    filas.push(['', 'Subtotal ' + BK_.MES[mes], '', ca, ab, '', '', '', '', '']); est.push('sub');
    ca = 0; ab = 0;
  };
  movs.forEach(function (m) {
    if (m.fecha.getMonth() !== mes) { cerrar(); mes = m.fecha.getMonth(); }
    filas.push([m.fecha, m.descripcion, String(m.operacion || ''), Number(m.cargo) || '', Number(m.abono) || '', m.saldo, m.tipo, String(m.ruc || ''), m.avisos, String(m.cruce || '')]);
    est.push(m.avisos ? 'aviso' : 'n');
    ca = BK_r2_(ca + (Number(m.cargo) || 0)); ab = BK_r2_(ab + (Number(m.abono) || 0));
  });
  cerrar();
  [84, 360, 110, 100, 100, 110, 150, 100, 220, 300].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  h.setFrozenRows(3);
  if (!filas.length) { h.getRange(F0, 1).setValue('Sin movimientos.'); return nombre; }
  h.getRange(F0, 3, filas.length, 1).setNumberFormat('@'); h.getRange(F0, 8, filas.length, 1).setNumberFormat('@');
  h.getRange(F0, 1, filas.length, NC).setValues(filas);
  h.getRange(F0, 1, filas.length, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(F0, 4, filas.length, 3).setNumberFormat('#,##0.00;[Red]-#,##0.00;""');
  var fondos = est.map(function (s) { return new Array(NC).fill(s === 'sub' ? BK_.C.claro : s === 'aviso' ? BK_.C.fucsia : '#ffffff'); });
  var pesos = est.map(function (s) { return new Array(NC).fill(s === 'sub' ? 'bold' : 'normal'); });
  h.getRange(F0, 1, filas.length, NC).setBackgrounds(fondos).setFontWeights(pesos);
  h.getRange(F0, 9, filas.length, 1).setFontSize(8).setFontColor('#9b1c1c');
  h.getRange(F0, 10, filas.length, 1).setFontSize(8);
  return nombre;
}

function BK_libroRevisar_(ss, Ae, Me) {
  var nombre = '⚠️ Por revisar', h = BK_hojaDe_(ss, nombre, 2), NC = 6;
  BK_combinar_(h, h.getRange(1, 1, 1, NC)).setValue('⚠️ Por revisar — estados de cuenta que no cuadran y movimientos con aviso').setBackground('#9b1c1c').setFontColor('#fff').setFontWeight('bold');
  var filas = [];
  Ae.filter(function (a) { return a.estado !== 'cuadra'; }).forEach(function (a) {
    filas.push([(BK_EST_[a.estado] || ['?'])[0] + ' ' + a.periodo, BK_nombreBanco_(a.banco) + ' ' + BK_tapaCuenta_(a.cuenta), a.nombre,
      a.estado === 'error' ? a.error : 'Diferencia: ' + BK_num_(a.dif) + (a.pag_error ? ' (pág. ' + a.pag_error + ')' : ''), a.avisos, '']);
  });
  Me.filter(function (m) { return m.avisos; }).forEach(function (m) {
    filas.push([Utilities.formatDate(m.fecha, BK_.ZONA, 'dd/MM/yyyy'), m.banco + ' ' + BK_tapaCuenta_(m.cuenta), m.descripcion, 'Cargo ' + BK_num_(m.cargo) + ' · Abono ' + BK_num_(m.abono), m.avisos, '']);
  });
  if (!filas.length) { BK_combinar_(h, h.getRange(3, 1, 1, NC)).setValue('✅ Nada por revisar: todo cuadra.').setFontColor(BK_.C.okT).setFontWeight('bold'); }
  else {
    h.getRange(2, 1, 1, NC).setValues([['Cuándo', 'Cuenta', 'Archivo / descripción', 'Detalle', 'Avisos', '']]).setFontWeight('bold').setBackground(BK_.C.mal);
    h.getRange(3, 1, filas.length, NC).setValues(filas);
  }
  [110, 150, 320, 230, 380, 20].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  return nombre;
}
