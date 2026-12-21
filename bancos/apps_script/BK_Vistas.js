/**
 * 🏦 Bancos · Grupo — BK_Vistas.js: las pestañas que se miran.
 *   🏠 Panel       → tarjetas, saldo actual de cada cuenta y el cuadro del año: ✅ cuadra · ⚠️ diferencia · ❓ sin saldo ·
 *                    ❌ no se pudo leer · ⬜ falta el estado de cuenta (de un vistazo se ve qué falta subir).
 *   🏢 General     → todas las empresas y cuentas, enero a diciembre: saldo final, abonos, cargos o neto (filtro «Ver»),
 *                    con subtotal por empresa y total del grupo, separados por moneda.
 *   🔎 Movimientos → todos los movimientos con filtros (empresa, banco, cuenta, año, mes, tipo y buscar); es una
 *                    fórmula: al cambiar un filtro se actualiza al instante, sin esperar al script.
 *   📂 Archivos    → cada archivo leído, con su estado, saldos, método (texto / OCR / Excel), avisos y enlace.
 * Los filtros son las celdas amarillas; se conservan al rehacer.
 */
var BK_FIL_ = {
  panel: { anio: 'B2', empresa: 'E2' },
  gen: { anio: 'B2', ver: 'E2', empresa: 'H2', detalle: 'M2' },
  mov: { empresa: 'B3', banco: 'D3', cuenta: 'F3', anio: 'H3', mes: 'J3', tipo: 'L3', buscar: 'N3', cruce: 'B4' }
};
var BK_VER_ = ['Saldo final', 'Abonos', 'Cargos', 'Neto (abonos − cargos)'];
var BK_DET_ = ['Cada cuenta', 'Solo empresas'];
var BK_EST_ = { cuadra: ['✅', 'ok'], diferencia: ['⚠️', 'mal'], sin_saldo: ['❓', 'duda'], error: ['❌', 'mal'], otro_doc: ['⏭️', 'gris'] };

function BK_menuRehacer() {
  BK_rehacer_();
  var o = null;
  try { o = BK_ordenarAuto_(); if (o && o.papelera) BK_vistaArchivos_(BK_arch_()); } catch (e) { BK_log_('⚠️ Ordenar automático', String(e.message || e).slice(0, 300)); }   // 📂 lo que ya tiene empresa sale de Entrada
  SpreadsheetApp.getActiveSpreadsheet().toast('Pestañas al día.' + (o && o.movidos ? ' 📂 ' + o.movidos + ' archivo(s) movidos a su carpeta.' : ''), '🏦 Bancos', 5);
}

/** Rehace todas las pestañas (después de cada vuelta del robot y con el menú). */
function BK_rehacer_() {
  BK_hojaCfg_();
  var lock = LockService.getScriptLock();   // que no llegue un resultado del robot mientras se marcan los repetidos
  if (lock.tryLock(60000)) {
    try {
      try { BK_props_().setProperty('BK_EXTRA_HUELLA', BK_extraHuella_()); } catch (e9) { /* sin pestaña */ }
      try { BK_reasignarEmpresas_(); } catch (e0) { console.warn('reasignar: ' + e0.message); }   // 🏢 los «sin empresa» que usted ya puso en su carpeta
      BK_extraSugerir_();   // 🏢 los titulares que nadie reconoce: a la pestaña Empresas extra, para que usted escriba su RUC
      BK_marcarDup_();
    } finally { lock.releaseLock(); }
  }
  BK_props_().deleteProperty('BK_SUCIO');
  BK_asegurarVigilante_();   // 👀 pone o quita el vigilante según ⚙️ Config y el token
  // 🔗 segunda etapa (opcional): si falla, se anota y las pestañas se rehacen igual
  try { if (BK_si_(BK_cfg_().cruces)) BK_cruzar_(); } catch (e) { BK_log_('⚠️ Cruces', String(e.message || e).slice(0, 300)); }
  var todos = BK_arch_(), M = BK_mov_(), A = BK_soloEstados_(todos);
  BK_vistaPanel_(A);
  BK_vistaGeneral_(A, M);
  BK_vistaMov_(M);
  BK_vistaArchivos_(todos);
  BK_hojaAyuda_();
  var ss = BK_ss_();
  try { if (ss.getSheetByName(BK_.H_GRU)) BK_hojaGrupos_(false); } catch (e) { console.warn('grupos: ' + e.message); }   // empresas nuevas
  var pos = 0;
  [BK_.H_PANEL, BK_.H_GEN, BK_.H_MOV, BK_.H_CRU, BK_.H_ARCH, BK_.H_CFG, BK_EXTRA_.HOJA, BK_.H_GRU, BK_.H_REG, BK_.H_AYU].forEach(function (n) {
    var h = ss.getSheetByName(n);
    if (h) { ss.setActiveSheet(h); ss.moveActiveSheet(++pos); }
  });
  var p = ss.getSheetByName(BK_.H_PANEL);
  if (p) ss.setActiveSheet(p);
  var s1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
}

/** Cuando se cambia un filtro amarillo del Panel o del General, se rehace esa pestaña. */
function BK_vistaEditar_(e) {
  if (!e || !e.range) return;
  var h = e.range.getSheet(), n = h.getName(), a1 = e.range.getA1Notation();
  if (n === BK_.H_PANEL && (a1 === BK_FIL_.panel.anio || a1 === BK_FIL_.panel.empresa)) BK_vistaPanel_(BK_soloEstados_(BK_arch_()));
  if (n === BK_.H_GEN && (a1 === BK_FIL_.gen.anio || a1 === BK_FIL_.gen.ver || a1 === BK_FIL_.gen.empresa || a1 === BK_FIL_.gen.detalle)) BK_vistaGeneral_(BK_soloEstados_(BK_arch_()), BK_mov_());
}

/* ------------------------------------------------------------ ayudas comunes */

function BK_hoja_(nombre) {
  var ss = BK_ss_(), h = ss.getSheetByName(nombre);
  return h || ss.insertSheet(nombre);
}

function BK_filtro_(h, a1, def) {
  var v = h.getRange(a1).getValue();
  return v === '' || v === null ? def : v;
}

function BK_limpiar_(h, desdeFila) {
  var n = h.getMaxRows() - desdeFila + 1;
  if (n > 0) {
    var r = h.getRange(desdeFila, 1, n, h.getMaxColumns());
    r.breakApart(); r.clear(); r.clearDataValidations(); r.clearNote();
  }
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).setFontFamily('Arial');
}

/** Combina celdas; si Sheets no deja (columna A inmovilizada), quita lo inmovilizado de columnas y vuelve a probar. */
function BK_combinar_(h, r) {
  try { return r.merge(); } catch (e) { try { h.setFrozenColumns(0); return r.merge(); } catch (e2) { return r; } }
}

/** Inmoviliza la columna A si Sheets deja (con un título combinado de lado a lado puede no dejar: se sigue sin eso). */
function BK_congelarA_(h) {
  try { h.setFrozenColumns(1); } catch (e) { try { h.setFrozenColumns(0); } catch (e2) {} }
}

function BK_banda_(h, fila, nCol, texto, color) {
  BK_combinar_(h, h.getRange(fila, 1, 1, nCol)).setValue(texto).setBackground(color || BK_.C.titulo).setFontColor('#fff')
    .setFontWeight('bold').setFontSize(fila === 1 ? 15 : 11).setVerticalAlignment('middle');
  h.setRowHeight(fila, fila === 1 ? 38 : 26);
}

/* Bloques de columnas: lo que dice el banco, lo que agrega la hoja y el cruce. Cada bloque con su color y su título
   arriba; «Otros datos» se pliega con ➖/➕ (grupo de columnas) y la columna del cruce se muestra u oculta (⚙️ Config →
   verCruces, menú 🔗). Si algo falla, la pestaña queda igual (solo es presentación). */
var BK_BLOQ_ = {
  eecc: { t: '📄 Lo que dice el estado de cuenta', fuerte: '#1d4e89', suave: '#dbeafe' },
  otros: { t: '🏷️ Otros datos (los agrega la hoja) · ➖/➕ para plegar', fuerte: '#4b5563', suave: '#f3f4f6' },
  cruce: { t: '🔗 Cruce', fuerte: '#047857', suave: '#d1fae5' }
};

/** partes = [[bloque, primera columna, cuántas], …]; filaBanda = fila del título del bloque; filaTit = fila de títulos. */
function BK_bloques_(h, filaBanda, filaTit, partes) {
  partes.forEach(function (p) {
    var b = BK_BLOQ_[p[0]], r = h.getRange(filaBanda, p[1], 1, p[2]);
    try {
      (p[2] > 1 ? BK_combinar_(h, r) : r).setValue(b.t).setBackground(b.suave).setFontColor(b.fuerte).setFontWeight('bold')
        .setFontSize(9).setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(false);
      h.getRange(filaTit, p[1], 1, p[2]).setBackground(b.fuerte).setFontColor('#ffffff');
      h.getRange(filaBanda, p[1], 2, p[2]).setBorder(null, true, null, true, null, null, '#ffffff', SpreadsheetApp.BorderStyle.SOLID_THICK);
      // ➖/➕: el grupo se crea una sola vez (así se respeta si usted lo dejó plegado)
      if (p[0] === 'otros' && !h.getColumnGroupDepth(p[1])) h.getRange(1, p[1], 1, p[2]).shiftColumnGroupDepth(1);
    } catch (e) { console.warn('bloques: ' + e.message); }
  });
  var c = partes.filter(function (p) { return p[0] === 'cruce'; })[0];
  if (c) BK_verCrucesEn_(h, c[1]);
}

/** ¿Se ve la columna del cruce? (⚙️ Config → verCruces; con los cruces apagados, nunca) */
function BK_verCruces_() { var c = BK_cfg_(); return BK_si_(c.verCruces) && BK_si_(c.cruces); }

function BK_verCrucesEn_(h, col) {
  try { if (BK_verCruces_()) h.showColumns(col); else h.hideColumns(col); } catch (e) { console.warn('ver cruces: ' + e.message); }
}

/** Menú 🔗 Mostrar / ocultar cruces: cambia ⚙️ Config → verCruces y lo aplica al momento en 🔎 Movimientos. */
function BK_menuVerCruces() {
  var ui = SpreadsheetApp.getUi(), ver = !BK_si_(BK_cfg_().verCruces);
  BK_cfgPoner_('verCruces', ver ? 'SI' : 'NO');
  var h = BK_ss_().getSheetByName(BK_.H_MOV);
  if (h) BK_verCrucesEn_(h, BK_MOVCOL_.cruce);
  ui.alert((ver ? '👁️ Columna 🔗 Cruce visible.' : '🙈 Columna 🔗 Cruce oculta.') +
    (ver && !BK_si_(BK_cfg_().cruces) ? '\n\nOjo: los cruces están apagados (⚙️ Config → cruces = NO).' : '') +
    '\nEn los libros de Drive se aplica en la próxima puesta al día.');
}

function BK_celdaFiltro_(h, a1Etiqueta, etiqueta, a1Valor, lista, def) {
  h.getRange(a1Etiqueta).setValue(etiqueta).setFontWeight('bold').setHorizontalAlignment('right').setFontColor(BK_.C.tinta);
  var c = h.getRange(a1Valor), v = c.getValue();
  if (lista) c.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(lista.map(String), true).setAllowInvalid(false).build());
  if (v === '' || (lista && lista.map(String).indexOf(String(v)) < 0)) c.setValue(def);
  c.setBackground('#fff7c2').setFontWeight('bold').setBorder(true, true, true, true, false, false, '#e0b400', SpreadsheetApp.BorderStyle.SOLID);
}

function BK_tarjeta_(h, fila, col, ancho, etiqueta, valor, color, colorT) {
  h.getRange(fila, col, 1, ancho).merge().setValue(etiqueta).setFontSize(9).setFontColor(colorT || BK_.C.tinta).setBackground(color || BK_.C.claro)
    .setHorizontalAlignment('center');
  h.getRange(fila + 1, col, 1, ancho).merge().setValue(valor).setFontSize(20).setFontWeight('bold').setFontColor(colorT || BK_.C.tinta)
    .setBackground(color || BK_.C.claro).setHorizontalAlignment('center').setVerticalAlignment('middle');
}

function BK_anios_(A) {
  var s = {};
  A.forEach(function (a) { var y = String(a.periodo || '').slice(0, 4); if (/^\d{4}$/.test(y)) s[y] = 1; });
  s[String(new Date().getFullYear())] = 1;
  return Object.keys(s).sort().reverse();
}

/** Cuentas (empresa + banco + cuenta + moneda) con sus estados de cuenta. */
function BK_cuentasDe_(A) {
  var c = {};
  A.forEach(function (a) {
    if (a.estado === 'error' && !a.cuenta) return;   // lo que no se pudo leer va en 📂 Archivos y en la tarjeta ❌, no como cuenta
    var k = [a.empresa_ruc || '—', BK_nombreBanco_(a.banco), a.cuenta || '(sin número)', a.moneda || ''].join('|');
    var x = c[k] || (c[k] = { k: k, ruc: a.empresa_ruc, empresa: a.empresa || '⚠️ Sin empresa', banco: BK_nombreBanco_(a.banco), cuenta: a.cuenta || '(sin número)',
                                moneda: a.moneda || '', arch: [] });
    x.arch.push(a);
  });
  return Object.keys(c).map(function (k) { return c[k]; }).sort(function (a, b) {
    return (a.empresa + a.banco + a.moneda + a.cuenta).localeCompare(b.empresa + b.banco + b.moneda + b.cuenta);
  });
}

function BK_tapaCuenta_(c) { var d = String(c || '').replace(/\D/g, ''); return d.length > 4 ? '••' + d.slice(-4) : String(c || ''); }
function BK_mon_(m) { return m === 'USD' ? 'US$' : 'S/'; }

/* ------------------------------------------------------------ 🏠 Panel */

function BK_vistaPanel_(A) {
  var h = BK_hoja_(BK_.H_PANEL), NC = 17;
  var grupos = BK_grupos_(), anios = BK_anios_(A), emps = BK_opcionesEmpresa_(grupos);
  BK_limpiar_(h, 3);
  BK_banda_(h, 1, NC, '🏦 Bancos · Grupo — estados de cuenta de todas las empresas');
  BK_celdaFiltro_(h, 'A2', 'Año', BK_FIL_.panel.anio, anios, anios[0]);
  BK_celdaFiltro_(h, 'D2', 'Empresa', BK_FIL_.panel.empresa, emps, 'Todas');
  h.getRange('E2:G2').merge();
  h.getRange('H2:Q2').merge().setValue('Actualizado ' + BK_ahora_() + ' · cambie las celdas amarillas para filtrar').setFontColor('#6b7280').setFontSize(9);
  var anio = String(BK_filtro_(h, BK_FIL_.panel.anio, anios[0])), emp = String(BK_filtro_(h, BK_FIL_.panel.empresa, 'Todas'));
  var As = A.filter(BK_filtroEmpresa_(emp, grupos));
  var Ay = As.filter(function (a) { return String(a.periodo).slice(0, 4) === anio; });
  var cuentas = BK_cuentasDe_(As);
  var cnt = function (est) { return Ay.filter(function (a) { return a.estado === est; }).length; };
  // meses faltantes: por cada cuenta, meses del año (hasta el mes pasado) sin estado de cuenta
  var hoy = new Date(), tope = Number(anio) < hoy.getFullYear() ? 12 : (Number(anio) === hoy.getFullYear() ? hoy.getMonth() : 0), faltan = 0;
  cuentas.forEach(function (c) {
    var meses = {};
    c.arch.forEach(function (a) { if (String(a.periodo).slice(0, 4) === anio) meses[Number(String(a.periodo).slice(4, 6))] = 1; });
    var antes = c.arch.some(function (a) { return String(a.periodo).slice(0, 4) < anio; });
    var primero = antes ? 1 : Math.min.apply(null, Object.keys(meses).map(Number).concat([13]));
    for (var m = primero; m <= tope; m++) if (!meses[m]) faltan++;
  });
  h.setRowHeight(3, 8);
  BK_tarjeta_(h, 4, 1, 3, '📄 Estados leídos ' + anio, Ay.length);
  BK_tarjeta_(h, 4, 4, 3, '✅ Cuadran', cnt('cuadra'), BK_.C.ok, BK_.C.okT);
  BK_tarjeta_(h, 4, 7, 3, '⚠️ Con diferencia', cnt('diferencia'), cnt('diferencia') ? BK_.C.mal : BK_.C.gris, cnt('diferencia') ? BK_.C.malT : null);
  BK_tarjeta_(h, 4, 10, 2, '❓ Sin saldo', cnt('sin_saldo'), cnt('sin_saldo') ? BK_.C.duda : BK_.C.gris, cnt('sin_saldo') ? BK_.C.dudaT : null);
  BK_tarjeta_(h, 4, 12, 2, '❌ No leídos', cnt('error'), cnt('error') ? BK_.C.mal : BK_.C.gris, cnt('error') ? BK_.C.malT : null);
  BK_tarjeta_(h, 4, 14, 2, '⬜ Meses que faltan', faltan, faltan ? BK_.C.duda : BK_.C.gris, faltan ? BK_.C.dudaT : null);
  var sinE = A.filter(function (a) { return !a.empresa_ruc; }).length;
  BK_tarjeta_(h, 4, 16, 2, '🏢 Sin empresa', sinE, sinE ? BK_.C.mal : BK_.C.gris, sinE ? BK_.C.malT : null);
  h.setRowHeight(5, 40);

  // cuadro del año
  var f = 7;
  BK_banda_(h, f, NC, '📅 ' + anio + ' mes por mes  ·  ✅ cuadra   ⚠️ diferencia   ❓ sin saldo para comprobar   ❌ no se pudo leer   ⬜ falta el estado de cuenta', BK_.C.banda);
  f++;
  var tit = ['Empresa', 'Banco', 'Cuenta', 'Mon.'].concat(BK_.MES).concat(['Saldo al último mes']);
  h.getRange(f, 1, 1, NC).setValues([tit]).setFontWeight('bold').setBackground(BK_.C.claro).setFontColor(BK_.C.tinta).setHorizontalAlignment('center');
  f++;
  var filas = [], fondos = [], notas = [], previa = '';
  cuentas.forEach(function (c) {
    var porMes = {};
    c.arch.forEach(function (a) {
      if (String(a.periodo).slice(0, 4) !== anio) return;
      var m = Number(String(a.periodo).slice(4, 6)), ant = porMes[m];
      var peso = { error: 4, diferencia: 3, sin_saldo: 2, cuadra: 1 }[a.estado] || 0;
      if (!ant || peso > ant.peso || (peso === ant.peso && String(a.hasta) > String(ant.a.hasta))) porMes[m] = { a: a, peso: peso };
    });
    var antes = c.arch.some(function (a) { return String(a.periodo).slice(0, 4) < anio; });
    var hay = Object.keys(porMes).length, primero = antes ? 1 : Math.min.apply(null, Object.keys(porMes).map(Number).concat([13]));
    if (!hay && !antes) return;
    var fila = [c.empresa === previa ? '' : c.empresa, c.banco, BK_tapaCuenta_(c.cuenta), BK_mon_(c.moneda)], fo = ['#fff', '#fff', '#fff', '#fff'], no = ['', '', c.cuenta, ''];
    previa = c.empresa;
    var ultimo = null;
    for (var m = 1; m <= 12; m++) {
      var x = porMes[m];
      if (x) {
        var e = BK_EST_[x.a.estado] || ['·', 'gris'];
        fila.push(e[0]);
        fo.push(e[1] === 'ok' ? BK_.C.ok : e[1] === 'mal' ? BK_.C.mal : e[1] === 'duda' ? BK_.C.duda : BK_.C.gris);
        no.push(x.a.nombre + '\n' + (x.a.estado === 'error' ? x.a.error : 'Saldo final: ' + BK_num_(x.a.sf) + (x.a.estado === 'diferencia' ? '\nDiferencia: ' + BK_num_(x.a.dif) : '')));
        if (x.a.sf !== '' && x.a.sf !== null) ultimo = x.a.sf;
      } else if (m <= tope && m >= primero) {
        fila.push('⬜'); fo.push(BK_.C.falta); no.push('Falta el estado de cuenta de ' + BK_.MES[m - 1]);
      } else { fila.push(''); fo.push('#fff'); no.push(''); }
    }
    fila.push(ultimo === null ? '' : ultimo); fo.push('#fff'); no.push('');
    filas.push(fila); fondos.push(fo); notas.push(no);
  });
  if (!filas.length) {
    BK_combinar_(h, h.getRange(f, 1, 1, NC)).setValue('Aún no hay estados de cuenta de ' + anio + '. Suéltelos en la carpeta (menú 🏦 Bancos → 📁 Abrir la carpeta) y use 📥 Leer ahora.')
      .setFontColor('#6b7280').setFontStyle('italic');
  } else {
    var r = h.getRange(f, 1, filas.length, NC);
    r.setValues(filas).setBackgrounds(fondos).setNotes(notas).setVerticalAlignment('middle');
    h.getRange(f, 5, filas.length, 12).setHorizontalAlignment('center').setFontSize(12);
    h.getRange(f, 17, filas.length, 1).setNumberFormat('#,##0.00').setFontWeight('bold');
    h.getRange(f, 1, filas.length, 1).setFontWeight('bold').setFontColor(BK_.C.tinta);
    r.setBorder(true, true, true, true, true, true, BK_.C.borde, SpreadsheetApp.BorderStyle.SOLID);
    f += filas.length;
  }
  h.setColumnWidth(1, 200); h.setColumnWidth(2, 120); h.setColumnWidth(3, 78); h.setColumnWidth(4, 44);
  for (var k = 5; k <= 16; k++) h.setColumnWidth(k, 46);
  h.setColumnWidth(17, 130);
  h.setFrozenRows(2);
  h.setHiddenGridlines(true);
}

function BK_r2_(v) { return Math.round(v * 100) / 100; }
function BK_num_(v) { return v === '' || v === null || v === undefined ? '—' : Utilities.formatString('%,.2f', Number(v)); }

/* ------------------------------------------------------------ 🏢 General */

/**
 * Suma mes a mes varias cuentas (vals[1..12]; null = esa cuenta no tiene ese mes).
 * → {v: [13] (null si ninguna tiene el mes), falta: [13] ([nombres] de las cuentas que ya venían y faltan ese mes)}.
 * Así un subtotal al que le falta una cuenta no pasa por completo: se marca y dice cuál falta.
 */
function BK_sumarCuentas_(items) {
  var v = new Array(13).fill(null), falta = [];
  for (var i = 0; i < 13; i++) falta.push([]);
  var hay = function (x) { return x !== null && x !== undefined && x !== ''; };
  items.forEach(function (it) {
    var primero = 13;
    for (var m = 1; m <= 12; m++) if (hay(it.vals[m])) { primero = m; break; }
    for (var k = 1; k <= 12; k++) {
      if (hay(it.vals[k])) {
        v[k] = BK_r2_((v[k] || 0) + Number(it.vals[k]));
        if (it.falta && it.falta[k] && it.falta[k].length) falta[k] = falta[k].concat(it.falta[k]);   // un subtotal que ya venía incompleto
      } else if (k > primero) falta[k].push(it.nombre);
    }
  });
  for (var j = 1; j <= 12; j++) if (v[j] === null) falta[j] = [];
  return { v: v, falta: falta };
}

/** Soles + dólares × tipo de cambio de cierre de cada mes. → {v: [13], sinTc: [13] (true = falta el tipo de cambio)} */
function BK_enSoles_(pen, usd, tcMes) {
  var v = new Array(13).fill(null), sinTc = new Array(13).fill(false);
  for (var m = 1; m <= 12; m++) {
    var p = pen ? pen[m] : null, u = usd ? usd[m] : null;
    if (p === null && u === null) continue;
    if (u !== null) { var t = tcMes(m); if (t === null) { sinTc[m] = true; continue; } v[m] = BK_r2_((p || 0) + u * t); }
    else v[m] = p;
  }
  return { v: v, sinTc: sinTc };
}

function BK_notaFalta_(lista) {
  if (!lista || !lista.length) return '';
  var u = lista.filter(function (x, i) { return lista.indexOf(x) === i; });
  return '⚠️ Suma incompleta: falta el estado de cuenta de ' + u.slice(0, 6).join(', ') + (u.length > 6 ? ' y ' + (u.length - 6) + ' más' : '') + '.';
}

function BK_vistaGeneral_(A, M) {
  var h = BK_hoja_(BK_.H_GEN), NC = 17;
  var grupos = BK_grupos_(), anios = BK_anios_(A), emps = BK_opcionesEmpresa_(grupos);
  BK_limpiar_(h, 3);
  BK_banda_(h, 1, NC, '🏢 General — todas las empresas y bancos, mes por mes');
  BK_celdaFiltro_(h, 'A2', 'Año', BK_FIL_.gen.anio, anios, anios[0]);
  BK_celdaFiltro_(h, 'D2', 'Ver', BK_FIL_.gen.ver, BK_VER_, BK_VER_[0]);
  BK_celdaFiltro_(h, 'G2', 'Empresa', BK_FIL_.gen.empresa, emps, 'Todas');
  h.getRange('H2:J2').merge();
  BK_celdaFiltro_(h, 'L2', 'Detalle', BK_FIL_.gen.detalle, BK_DET_, BK_DET_[0]);
  h.getRange('M2:O2').merge();
  var anio = String(BK_filtro_(h, BK_FIL_.gen.anio, anios[0])), ver = String(BK_filtro_(h, BK_FIL_.gen.ver, BK_VER_[0])), emp = String(BK_filtro_(h, BK_FIL_.gen.empresa, 'Todas'));
  var soloEmp = String(BK_filtro_(h, BK_FIL_.gen.detalle, BK_DET_[0])) === BK_DET_[1];
  var saldo = ver === BK_VER_[0];
  var cuentas = BK_cuentasDe_(A.filter(BK_filtroEmpresa_(emp, grupos)));
  // flujos del año por cuenta y mes (sin repetidos)
  var flujo = {};
  M.forEach(function (m) {
    if (m.dup === 1 || !(m.fecha instanceof Date) || String(m.fecha.getFullYear()) !== anio) return;
    var k = [m.empresa_ruc || '—', m.banco, m.cuenta || '(sin número)', m.moneda || ''].join('|'), mes = m.fecha.getMonth() + 1;
    var x = flujo[k] || (flujo[k] = {});
    var y = x[mes] || (x[mes] = [0, 0]);
    y[0] = BK_r2_(y[0] + (Number(m.abono) || 0)); y[1] = BK_r2_(y[1] + (Number(m.cargo) || 0));
  });
  var valor = function (c, mes) {
    var per = anio + ('0' + mes).slice(-2), mejor = null, hay = false;
    c.arch.forEach(function (a) {
      if (String(a.periodo) !== per) return;
      hay = true;
      if (saldo && (a.sf === '' || a.sf === null)) return;
      if (!mejor || String(a.hasta) > String(mejor.hasta)) mejor = a;
    });
    if (saldo) return mejor ? Number(mejor.sf) : null;
    var y = (flujo[c.k] || {})[mes];
    if (!y) return hay ? 0 : null;              // hay estado de cuenta pero sin movimientos ese mes: 0, no «falta»
    return ver === 'Abonos' ? y[0] : ver === 'Cargos' ? y[1] : BK_r2_(y[0] - y[1]);
  };
  // tipo de cambio de cierre: solo para sumar saldos (soles + dólares)
  var tipoTc = saldo ? BK_tcTipo_() : '', tc = null;
  if (tipoTc && cuentas.some(function (c) { return c.moneda === 'USD'; })) { try { tc = BK_tcCierre_([anio]); } catch (e) { tc = null; } }
  var tcMes = function (m) { return tc ? BK_tcDe_(tc, anio + ('0' + m).slice(-2), tipoTc) : null; };

  var f = 4;
  var tit = ['Empresa / Banco', soloEmp ? 'Cuentas' : 'Cuenta', 'Mon.'].concat(BK_.MES).concat([saldo ? 'Último' : 'Total año', '']);
  h.getRange(f, 1, 1, NC).setValues([tit.slice(0, NC)]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  f++;
  var filas = [], estilos = [], notas = [];
  var poner = function (cab, vals, estilo, faltas, sinTc) {
    var fila = cab.slice(), nota = ['', '', ''], ult = null, tot = 0, alguno = false;
    for (var m = 1; m <= 12; m++) {
      var v = vals[m];
      fila.push(v === null || v === undefined ? '' : v);
      nota.push(sinTc && sinTc[m] ? '💱 Falta el tipo de cambio de ' + BK_.MES[m - 1] + ' (menú 🏦 Bancos → 💱).' : BK_notaFalta_(faltas && faltas[m]));
      if (v !== null && v !== undefined) { alguno = true; ult = v; tot = BK_r2_(tot + v); }
    }
    fila.push(saldo ? (ult === null ? '' : ult) : (alguno ? tot : '')); fila.push('');
    nota.push(''); nota.push('');
    filas.push(fila); estilos.push(estilo); notas.push(nota);
  };
  var porEmp = {};
  cuentas.forEach(function (c) { (porEmp[c.empresa] = porEmp[c.empresa] || []).push(c); });
  var totMon = {};   // moneda → [{nombre, vals, falta}] subtotales de cada empresa
  Object.keys(porEmp).sort().forEach(function (e) {
    if (!soloEmp) { filas.push([e].concat(new Array(NC - 1).fill(''))); estilos.push('emp'); notas.push(new Array(NC).fill('')); }
    var porMon = {};
    porEmp[e].forEach(function (c) {
      var vals = [null];
      for (var m = 1; m <= 12; m++) vals.push(valor(c, m));
      var nombre = c.banco + ' ' + BK_mon_(c.moneda) + ' ' + BK_tapaCuenta_(c.cuenta);
      (porMon[c.moneda] = porMon[c.moneda] || []).push({ nombre: nombre, vals: vals });
      if (!soloEmp) poner(['   ' + c.banco, BK_tapaCuenta_(c.cuenta), BK_mon_(c.moneda)], vals, 'cta');
    });
    var subs = {};
    Object.keys(porMon).sort().forEach(function (mon) {
      var s = BK_sumarCuentas_(porMon[mon]);
      subs[mon] = s;
      (totMon[mon] = totMon[mon] || []).push({ nombre: e, vals: s.v, falta: s.falta.map(function (l) { return l.map(function (x) { return x + ' (' + e + ')'; }); }) });
      var n = porMon[mon].length;
      poner(soloEmp ? [e, n + (n === 1 ? ' cuenta' : ' cuentas'), BK_mon_(mon)] : ['   Subtotal ' + e, '', BK_mon_(mon)], s.v, soloEmp ? 'empsub' : 'sub', s.falta);
    });
    if (tipoTc && subs.USD) {
      var cv = BK_enSoles_(subs.PEN ? subs.PEN.v : null, subs.USD.v, tcMes);
      poner([soloEmp ? '   ≈ ' + e + ' en S/' : '   ≈ Total ' + e + ' en S/', '', 'S/'], cv.v, 'conv', null, cv.sinTc);
    }
  });
  // total: todas las empresas o el 👥 grupo elegido (con una sola empresa el subtotal ya es el total)
  var rotulo = emp === 'Todas' ? 'TOTAL GRUPO' : emp.indexOf('👥 ') === 0 ? 'TOTAL ' + emp : '';
  if (rotulo && Object.keys(porEmp).length) {
    var tots = {};
    Object.keys(totMon).sort().forEach(function (mon) {
      tots[mon] = BK_sumarCuentas_(totMon[mon]);
      poner([rotulo, '', BK_mon_(mon)], tots[mon].v, 'tot', tots[mon].falta);
    });
    if (tipoTc && tots.USD) {
      var ct = BK_enSoles_(tots.PEN ? tots.PEN.v : null, tots.USD.v, tcMes);
      poner(['≈ ' + rotulo + ' en S/', '', 'S/'], ct.v, 'totconv', null, ct.sinTc);
    }
  }
  if (tc) {
    var tcs = [null];
    for (var m = 1; m <= 12; m++) tcs.push(tcMes(m));
    poner(['   💱 Tipo de cambio SBS de cierre (' + tipoTc + ')', '', 'S/'], tcs, 'tc');
    filas[filas.length - 1][15] = '';
  }
  if (!filas.length) {
    BK_combinar_(h, h.getRange(f, 1, 1, NC)).setValue('Sin datos para ' + anio + '.').setFontColor('#6b7280').setFontStyle('italic');
  } else {
    var r = h.getRange(f, 1, filas.length, NC);
    r.setValues(filas);
    var fmt = estilos.map(function (s) { return new Array(NC).fill(s === 'tc' ? '0.000;-0.000;""' : '#,##0.00;[Red]-#,##0.00;""'); });
    r.setNumberFormats(fmt);
    var fondoDe = { emp: BK_.C.claro, sub: '#eef2f7', empsub: '#eef2f7', conv: '#ecfdf5', tot: BK_.C.titulo, totconv: '#065f46', tc: '#ffffff', cta: '#ffffff' };
    var fondos = estilos.map(function (s, i) {
      return notas[i].map(function (n, j) { return n && j >= 3 && j <= 14 && s !== 'tot' && s !== 'totconv' ? BK_.C.duda : (fondoDe[s] || '#fff'); });
    });
    var colores = estilos.map(function (s) { return new Array(NC).fill(s === 'tot' || s === 'totconv' ? '#ffffff' : s === 'tc' ? '#6b7280' : s === 'conv' ? '#065f46' : BK_.C.tinta); });
    var pesos = estilos.map(function (s) { return new Array(NC).fill(s === 'cta' || s === 'tc' ? 'normal' : 'bold'); });
    r.setBackgrounds(fondos).setFontColors(colores).setFontWeights(pesos).setNotes(notas);
    estilos.forEach(function (s, i) {
      if (s === 'emp') h.getRange(f + i, 1, 1, 3).merge();
      if (s === 'tc' || s === 'conv' || s === 'totconv') h.getRange(f + i, 1, 1, NC).setFontStyle('italic');
      if (s === 'tc') h.getRange(f + i, 1, 1, NC).setFontSize(9);
    });
    h.getRange(f, 16, filas.length, 1).setFontWeight('bold');
    r.setBorder(true, true, true, true, false, true, BK_.C.borde, SpreadsheetApp.BorderStyle.SOLID);
  }
  BK_combinar_(h, h.getRange(3, 1, 1, NC)).setValue((saldo ? 'Saldo con que cerró cada mes según el estado de cuenta (vacío = falta ese mes).'
    : ver + ' de cada mes, sumando los movimientos (sin contar dos veces los que se repiten entre estados de cuenta).') +
    (tc ? ' ≈ en S/: los dólares convertidos con el tipo de cambio SBS de cierre de cada mes (' + tipoTc + ').' : '') +
    ' Amarillo = suma incompleta (pase el mouse para ver qué cuenta falta).').setFontColor('#6b7280').setFontSize(9);
  h.setColumnWidth(1, 250); h.setColumnWidth(2, 76); h.setColumnWidth(3, 44);
  for (var k = 4; k <= 15; k++) h.setColumnWidth(k, 92);
  h.setColumnWidth(16, 110); h.setColumnWidth(17, 20);
  h.setFrozenRows(4); BK_congelarA_(h);
  h.setHiddenGridlines(true);
}

/* ------------------------------------------------------------ 🔎 Movimientos (fórmula con filtros) */

var BK_MOVCOL_ = { cruce: 15 };   // 🔎 Movimientos: columna del cruce (O)

function BK_vistaMov_(M) {
  var h = BK_hoja_(BK_.H_MOV), NC = 15;
  var uniq = function (k) { var s = {}; M.forEach(function (m) { if (m[k] !== '' && m[k] !== null) s[m[k]] = 1; }); return Object.keys(s).sort(); };
  var anios = {}; M.forEach(function (m) { if (m.fecha instanceof Date) anios[m.fecha.getFullYear()] = 1; });
  anios[new Date().getFullYear()] = 1;
  h.getRange(1, 1, 7, h.getMaxColumns()).breakApart();
  BK_banda_(h, 1, NC, '🔎 Movimientos — filtre con las celdas amarillas (se actualiza al instante)');
  h.getRange(2, 1, 1, NC).clear();
  BK_combinar_(h, h.getRange(2, 1, 1, NC)).setValue('Los montos se suman por separado aunque haya soles y dólares: filtre por cuenta o moneda para totales exactos. Repetidos entre estados de cuenta: no se muestran.')
    .setFontColor('#6b7280').setFontSize(8);
  var grupos = BK_grupos_();
  BK_celdaFiltro_(h, 'A3', 'Empresa', BK_FIL_.mov.empresa, ['Todas'].concat(grupos.map(function (g) { return g.etiqueta; })).concat(uniq('empresa')), 'Todas');
  BK_celdaFiltro_(h, 'C3', 'Banco', BK_FIL_.mov.banco, ['Todos'].concat(uniq('banco')), 'Todos');
  BK_celdaFiltro_(h, 'E3', 'Cuenta', BK_FIL_.mov.cuenta, ['Todas'].concat(uniq('cuenta')), 'Todas');
  BK_celdaFiltro_(h, 'G3', 'Año', BK_FIL_.mov.anio, ['Todos'].concat(Object.keys(anios).sort().reverse()), String(new Date().getFullYear()));
  BK_celdaFiltro_(h, 'I3', 'Mes', BK_FIL_.mov.mes, ['Todos'].concat(BK_.MES), 'Todos');
  BK_celdaFiltro_(h, 'K3', 'Tipo', BK_FIL_.mov.tipo, ['Todos'].concat(uniq('tipo')), 'Todos');
  BK_celdaFiltro_(h, 'M3', '🔎 Buscar', BK_FIL_.mov.buscar, null, '');
  h.getRange(BK_FIL_.mov.buscar).setNote('Escriba parte de la descripción, del N° de operación o del RUC. Vacío = todo.');
  var OPC_CRU = ['Todos', '✅ Cruzados', '🟡 Por elegir', '⬜ Sin pareja', '— Sin cruce (ITF, comisiones…)'];
  BK_celdaFiltro_(h, 'A4', '🔗 Cruce', BK_FIL_.mov.cruce, OPC_CRU, 'Todos');
  // totales de lo filtrado
  h.getRange(5, 1, 1, NC).setValues([['Movimientos', '=COUNT(A8:A)', '', 'Abonos', '=SUM(E8:E)', '', 'Cargos', '=SUM(D8:D)', '', 'Neto', '=E5-H5', '', '', '', '']])
    .setFontWeight('bold').setBackground(BK_.C.claro).setFontColor(BK_.C.tinta);
  h.getRange('B5').setNumberFormat('0'); h.getRange('E5').setNumberFormat('#,##0.00'); h.getRange('H5').setNumberFormat('#,##0.00'); h.getRange('K5').setNumberFormat('#,##0.00;[Red]-#,##0.00');
  h.getRange(6, 1, 1, NC).clear();
  // A–G lo que dice el banco · H–N lo que agrega la hoja · O el cruce
  var tit = ['Fecha', 'Descripción', 'N° operación', 'Cargo', 'Abono', 'Saldo', 'Pág.', 'Empresa', 'Banco', 'Cuenta', 'Mon.', 'Tipo', 'RUC', 'Avisos', '🔗 Cruce'];
  h.getRange(7, 1, 1, NC).setValues([tit]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  BK_bloques_(h, 6, 7, [['eecc', 1, 7], ['otros', 8, 7], ['cruce', BK_MOVCOL_.cruce, 1]]);
  var n = Math.max(h.getMaxRows() - 7, 1);
  h.getRange(8, 1, n, NC).clearContent().setNumberFormat('General').setFontSize(10).setFontColor('#000000');   // las columnas cambiaron de lugar
  var D = "'" + BK_.H_DMOV + "'!";
  var col = function (c) { return D + c + '2:' + c; };
  // 👥 grupos: la empresa del movimiento (por su RUC) está en la lista del grupo elegido
  var txt = function (t) { return '"' + String(t).replace(/"/g, '""') + '"'; };
  var enGrupo = grupos.map(function (g) { return '+($B$3=' + txt(g.etiqueta) + ')*ISNUMBER(MATCH(' + col('B') + ',{' + g.rucs.map(txt).join(',') + '},0))'; }).join('');
  var f = '=IFERROR(SORT(FILTER({' + [col('G'), col('I'), col('J'), col('K'), col('L'), col('M'), col('Q'), col('C'), col('D'), col('E'), col('F'), col('O'), col('P'), col('R'), col('U')].join(',') + '},' +
    col('A') + '<>"",' + col('T') + '<>1,' +
    '(($B$3="Todas")+(' + col('C') + '=$B$3)' + enGrupo + ')>0,' +
    '(($D$3="Todos")+(' + col('D') + '=$D$3))>0,' +
    '(($F$3="Todas")+(' + col('E') + '=$F$3))>0,' +
    '(($H$3="Todos")+(YEAR(' + col('G') + ')=VALUE($H$3&"")))>0,' +
    '(($J$3="Todos")+(MONTH(' + col('G') + ')=MATCH($J$3,{"' + BK_.MES.join('","') + '"},0)))>0,' +
    '(($L$3="Todos")+(' + col('O') + '=$L$3))>0,' +
    '(($N$3="")+ISNUMBER(SEARCH($N$3,' + col('I') + '&" "&' + col('J') + '&" "&' + col('P') + ')))>0,' +
    '(($B$4="Todos")+(($B$4="' + OPC_CRU[4] + '")*(' + col('U') + '=""))+(' + col('U') + '<>"")*(LEFT(' + col('U') + ',1)=LEFT($B$4,1)))>0' +
    '),1,TRUE),"Sin movimientos con estos filtros")';
  h.getRange('A8').setFormula(f);
  h.getRange(8, 1, n, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(8, 4, n, 3).setNumberFormat('#,##0.00;[Red]-#,##0.00;""');
  h.getRange(8, 3, n, 1).setNumberFormat('@');
  h.getRange(8, 14, n, 1).setFontColor('#9b1c1c').setFontSize(8);
  h.getRange(8, 15, n, 1).setFontSize(8).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  // banda alterna y fucsia en las filas con aviso
  var rango = h.getRange(8, 1, n, NC);
  h.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($A8<>"",$N8<>"")').setBackground(BK_.C.fucsia).setRanges([rango]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✅').setBackground(BK_.C.ok).setFontColor(BK_.C.okT).setRanges([h.getRange(8, 15, n, 1)]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('🟡').setBackground(BK_.C.duda).setFontColor(BK_.C.dudaT).setRanges([h.getRange(8, 15, n, 1)]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($A8<>"",ISEVEN(ROW()))').setBackground('#f7f9fc').setRanges([rango]).build()
  ]);
  [86, 330, 110, 100, 100, 110, 40, 170, 110, 120, 44, 150, 100, 200, 260].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  h.setFrozenRows(7);
  h.setHiddenGridlines(true);
}

/* ------------------------------------------------------------ 📂 Archivos */

function BK_vistaArchivos_(A) {
  var h = BK_hoja_(BK_.H_ARCH), NC = 18;
  BK_limpiar_(h, 2);
  BK_banda_(h, 1, NC, '📂 Archivos leídos — ' + A.length + ' · el detalle de cada lectura está en 🩺 Registro');
  var tit = ['Estado', 'Empresa', 'Banco', 'Cuenta', 'Mon.', 'Periodo', 'Desde', 'Hasta', 'Mov.', 'Saldo inicial', 'Abonos', 'Cargos', 'Saldo final', 'Diferencia',
    'Cómo se leyó', 'Págs.', 'Avisos', 'Archivo'];
  h.getRange(2, 1, 1, NC).setValues([tit]).setFontWeight('bold').setBackground(BK_.C.titulo).setFontColor('#fff').setHorizontalAlignment('center');
  var met = { texto: '📝 texto', ocr: '🔍 OCR (escaneado)', 'texto+ocr': '📝+🔍 texto y OCR', excel: '📊 Excel/CSV', docling: '🧩 Docling', ia: '🤖 IA' };
  var est = { cuadra: '✅ Cuadra', diferencia: '⚠️ Diferencia', sin_saldo: '❓ Sin saldo', error: '❌ No se leyó', otro_doc: '⏭️ No es estado de cuenta' };
  // los que no son estados de cuenta van al final
  var orden = A.slice().sort(function (a, b) {
    var oa = a.estado === 'otro_doc' ? 2 : a.mismo ? 1 : 0, ob = b.estado === 'otro_doc' ? 2 : b.mismo ? 1 : 0;   // al final: repetidos y lo que no es estado de cuenta
    return oa - ob || (String(a.empresa) + a.banco + a.cuenta + a.periodo).localeCompare(String(b.empresa) + b.banco + b.cuenta + b.periodo);
  });
  if (!orden.length) { BK_combinar_(h, h.getRange(3, 1, 1, NC)).setValue('Aún no se leyó ningún archivo.').setFontStyle('italic').setFontColor('#6b7280'); return; }
  var nomPorId = {};
  A.forEach(function (a) { nomPorId[a.id] = a.nombre; });
  var mismo = function (a) { var m = String(a.mismo || '').match(/^(copia|formato):(.+)$/); return m ? { tipo: m[1], de: nomPorId[m[2]] || '' } : null; };
  var filas = orden.map(function (a) {
    var mi = mismo(a);
    if (mi) return ['📑 Repetido', a.empresa || '', BK_nombreBanco_(a.banco), a.cuenta, BK_mon_(a.moneda), '', a.desde, a.hasta, a.n, '', '', '', '', '', met[a.metodo] || a.metodo, a.paginas,
      'Es el mismo estado de cuenta que «' + String(mi.de).slice(0, 80) + '»' + (mi.tipo === 'copia' ? ' (otra copia)' : ' (en otro formato)') +
      ': no se suma. 📂 Ordenar ' + (mi.tipo === 'copia' ? 'lo manda a la papelera.' : 'lo guarda en «' + BK_MIS_.CARPETA + '».'),
      '=HYPERLINK("https://drive.google.com/file/d/' + a.id + '/view","' + String(a.nombre).replace(/"/g, "'").slice(0, 80) + '")'];
    var per = String(a.periodo || ''), perT = /^\d{6}$/.test(per) ? BK_.MES[Number(per.slice(4)) - 1] + ' ' + per.slice(0, 4) : '';
    if (a.estado === 'otro_doc') return [est.otro_doc, a.empresa || '', BK_nombreBanco_(a.banco), '', '', '', '', '', '', '', '', '', '', '', met[a.metodo] || a.metodo, a.paginas, a.avisos,
      '=HYPERLINK("https://drive.google.com/file/d/' + a.id + '/view","' + String(a.nombre).replace(/"/g, "'").slice(0, 80) + '")'];
    return [est[a.estado] || a.estado, a.empresa ? a.empresa + (a.asignado === 'IA' ? ' 🤖' : '') : '⚠️ Sin empresa' + (a.titular ? ' · titular: ' + a.titular + ' → escriba su RUC en 🏢 Empresas extra' : ''), BK_nombreBanco_(a.banco), a.cuenta, BK_mon_(a.moneda), perT, a.desde, a.hasta, a.n,
      a.si, a.ta, a.tc, a.sf, a.estado === 'diferencia' ? a.dif : '', met[a.metodo] || a.metodo, a.paginas,
      a.estado === 'error' ? a.error : a.avisos, '=HYPERLINK("https://drive.google.com/file/d/' + a.id + '/view","' + String(a.nombre).replace(/"/g, "'").slice(0, 80) + '")'];
  });
  var r = h.getRange(3, 1, filas.length, NC);
  h.getRange(3, 4, filas.length, 1).setNumberFormat('@');
  h.getRange(3, 7, filas.length, 2).setNumberFormat('@');
  r.setValues(filas);
  h.getRange(3, 10, filas.length, 5).setNumberFormat('#,##0.00;[Red]-#,##0.00;""');
  var fondos = orden.map(function (a) { var c = a.mismo ? BK_.C.gris : a.estado === 'cuadra' ? BK_.C.ok : a.estado === 'sin_saldo' ? BK_.C.duda : a.estado === 'otro_doc' ? BK_.C.gris : BK_.C.mal; return [c]; });
  h.getRange(3, 1, filas.length, 1).setBackgrounds(fondos).setFontWeight('bold');
  h.getRange(3, 17, filas.length, 1).setWrap(false).setFontSize(8).setFontColor('#4b5563');
  r.setBorder(true, true, true, true, false, true, BK_.C.borde, SpreadsheetApp.BorderStyle.SOLID);
  try {   // ✏️ si se renombró: el nombre original como nota en «Archivo»
    var orig = BK_renOriginales_();
    if (Object.keys(orig).length) h.getRange(3, NC, filas.length, 1).setNotes(orden.map(function (a) { return [orig[a.id] ? 'Nombre original: ' + orig[a.id] : '']; }));
  } catch (e) { console.warn('notas nombre: ' + e.message); }
  [110, 170, 110, 140, 44, 80, 82, 82, 50, 105, 105, 105, 105, 90, 130, 46, 320, 260].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  h.setFrozenRows(2); BK_congelarA_(h);
  h.setHiddenGridlines(true);
}
