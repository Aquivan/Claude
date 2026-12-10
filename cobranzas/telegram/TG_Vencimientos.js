/**
 * 📅 Vencimientos SUNAT (IGV-Renta y PLAME, SIRE) con avisos por Telegram.
 *
 * - Cronograma oficial de obligaciones mensuales (último dígito del RUC; Buenos Contribuyentes
 *   con su propia columna) en la pestaña "📅 Vencimientos" de esta hoja. Se intenta bajar solo
 *   de sunat.gob.pe; si no se puede, queda la tabla sembrada y se puede corregir a mano.
 * - Todo se personaliza en esa pestaña o desde el chat: qué días antes avisar (por obligación),
 *   a qué hora, qué empresas y qué obligaciones.
 * - Lo ya presentado se anota en "📅 Presentaciones": el SIRE se marca solo cuando llega al
 *   Buzón SUNAT el mensaje "Generación de Registro RVIE Y RCE del período AAAAMM"; el IGV-Renta
 *   (PDT 621) y el PLAME (PDT 601, misma fecha, por separado) se marcan solos cuando están en la hoja
 *   «Declaraciones · Grupo» (constancias bajadas de SUNAT SOL), o con el botón "✅ Ya presenté".
 * - Los días en que toca avisar, ~2 horas antes, se pide a esa hoja bajar de SUNAT solo el periodo que
 *   vence y solo de las empresas pendientes (DEC_Previo.js); a la hora del aviso, lo ya presentado no se avisa.
 * - El PLAME solo se pide a las empresas que lo presentaron en los últimos 12 meses (según esa hoja).
 * - Un aviso se repite (según los días elegidos) y, si vence sin marcarse, cada día hasta 5 días después.
 */

var TGV_HOJA_ = '📅 Vencimientos';
var TGV_HOJA_PRES_ = '📅 Presentaciones';
var TGV_GRUPOS_ = ['0', '1', '2-3', '4-5', '6-7', '8-9', 'BC'];
var TGV_OBLIG_ = {
  igv: { nombre: 'IGV-Renta (PDT 621)', corto: 'IGV-Renta', boton: 'IGV' },
  plame: { nombre: 'PLAME (PDT 601)', corto: 'PLAME', boton: 'PLAME' },
  sire: { nombre: 'SIRE: registros de ventas y compras (RVIE/RCE)', corto: 'SIRE', boton: 'SIRE' },
};
var TGV_SEPARADO_ = '20261113';   // desde aquí el PLAME va aparte: un «✅ Ya presenté» de IGV anterior valía también para el PLAME
var TGV_DEC_NOMBRE_ = 'Declaraciones · Grupo';
var TGV_PARAM_ = [
  ['Avisar IGV-Renta/PLAME (días antes)', '5, 2, 0', 'Días antes del vencimiento en que llega el aviso (0 = el mismo día). Ej.: 7, 3, 1, 0'],
  ['Avisar SIRE (días antes)', '5, 2, 0', 'Igual, para el SIRE (RVIE/RCE).'],
  ['Hora del aviso (0-23)', '8', 'Hora de Lima en que se manda el aviso del día.'],
  ['Avisar después de vencido (días)', '5', 'Si vence sin marcarse como presentado, se avisa cada día durante estos días.'],
  ['Empresas (vacío = todas)', '', 'RUCs o nombres separados por comas, si solo quiere algunas.'],
  ['Forzar Buen Contribuyente (RUC)', '', 'Normalmente se detecta solo con el padrón SUNAT; aquí puede forzar RUCs.'],
];
var TGV_FILA_CRONO_ = TGV_PARAM_.length + 6;   // fila del encabezado del cronograma

// R.S. 281-2022/SUNAT: el IGV-Renta/PLAME vence el 11°…17° día hábil del mes siguiente (Anexo I) y el
// RVIE/RCE (SIRE) el 10°…16° (Anexo II): siempre UN DÍA HÁBIL ANTES, columna por columna. Por eso el SIRE
// no lleva tabla propia: el de la columna k es el IGV de la columna k-1, y el del dígito 0 es el día hábil
// anterior al IGV del dígito 0 (sin sábados, domingos ni feriados).

// Cronograma 2026 (periodo → vencimiento por último dígito; BC = Buenos Contribuyentes/UESP).
// Fuente: cronograma SUNAT de obligaciones mensuales 2026 (verificar en sunat.gob.pe).
var TGV_SEMILLA_ = {
  2026: [
    ['202601', '16/02/2026', '17/02/2026', '18/02/2026', '19/02/2026', '20/02/2026', '23/02/2026', '24/02/2026'],
    ['202602', '16/03/2026', '17/03/2026', '18/03/2026', '19/03/2026', '20/03/2026', '23/03/2026', '24/03/2026'],
    ['202603', '17/04/2026', '20/04/2026', '21/04/2026', '22/04/2026', '23/04/2026', '24/04/2026', '27/04/2026'],
    ['202604', '18/05/2026', '19/05/2026', '20/05/2026', '21/05/2026', '22/05/2026', '25/05/2026', '26/05/2026'],
    ['202605', '15/06/2026', '16/06/2026', '17/06/2026', '18/06/2026', '19/06/2026', '22/06/2026', '23/06/2026'],
    ['202606', '15/07/2026', '16/07/2026', '17/07/2026', '20/07/2026', '21/07/2026', '22/07/2026', '24/07/2026'],
    ['202607', '18/08/2026', '19/08/2026', '20/08/2026', '21/08/2026', '24/08/2026', '25/08/2026', '26/08/2026'],
    ['202608', '15/09/2026', '16/09/2026', '17/09/2026', '18/09/2026', '21/09/2026', '22/09/2026', '23/09/2026'],
    ['202609', '16/10/2026', '19/10/2026', '20/10/2026', '21/10/2026', '22/10/2026', '23/10/2026', '26/10/2026'],
    ['202610', '16/11/2026', '17/11/2026', '18/11/2026', '19/11/2026', '20/11/2026', '23/11/2026', '24/11/2026'],
    ['202611', '17/12/2026', '18/12/2026', '21/12/2026', '22/12/2026', '23/12/2026', '24/12/2026', '28/12/2026'],
    ['202612', '18/01/2027', '19/01/2027', '20/01/2027', '21/01/2027', '22/01/2027', '25/01/2027', '26/01/2027'],
  ],
};

/* ============================================================ hoja */

function TGV_hoja_(ss) {
  var sh = ss.getSheetByName(TGV_HOJA_);
  if (sh) return sh;
  sh = ss.insertSheet(TGV_HOJA_);
  sh.getRange(1, 1).setValue('📅 Vencimientos SUNAT · avisos por Telegram').setFontWeight('bold').setFontSize(13);
  sh.getRange(2, 1).setValue('Cambie los valores de la columna B. El bot lee esta pestaña cada vez que avisa.').setFontColor('#666');
  sh.getRange(3, 1, 1, 3).setValues([['Parámetro', 'Valor', 'Qué hace']]).setFontWeight('bold').setBackground('#e8eaf6');
  sh.getRange(4, 1, TGV_PARAM_.length, 3).setValues(TGV_PARAM_);
  sh.getRange(4, 2, TGV_PARAM_.length, 1).setNumberFormat('@').setBackground('#fff8e1');
  sh.getRange(TGV_FILA_CRONO_ - 1, 1).setValue('Cronograma SUNAT IGV-Renta/PLAME (último dígito del RUC). El SIRE (RVIE/RCE) vence 1 día hábil antes (R.S. 281-2022, Anexo II).').setFontWeight('bold');
  sh.getRange(TGV_FILA_CRONO_, 1, 1, 9).setValues([['Periodo', 'Dígito 0', 'Dígito 1', 'Dígitos 2-3', 'Dígitos 4-5', 'Dígitos 6-7', 'Dígitos 8-9', 'Buenos Contrib./UESP', 'Fuente']])
    .setFontWeight('bold').setBackground('#1a237e').setFontColor('#ffffff');
  sh.setFrozenRows(3);
  sh.setColumnWidth(1, 270); sh.setColumnWidth(2, 120); sh.setColumnWidth(3, 420);
  TGV_ponerCronograma_(sh, TGV_SEMILLA_[2026], 'Semilla 2026 (verifique en sunat.gob.pe)');
  return sh;
}

function TGV_hojaPres_(ss) {
  var sh = ss.getSheetByName(TGV_HOJA_PRES_);
  if (sh) return sh;
  sh = ss.insertSheet(TGV_HOJA_PRES_);
  sh.getRange(1, 1, 1, 7).setValues([['Periodo', 'RUC', 'Empresa', 'Obligación', 'Estado', 'Cómo', 'Fecha']]).setFontWeight('bold').setBackground('#e8eaf6');
  sh.getRange('A:B').setNumberFormat('@');
  sh.setFrozenRows(1);
  return sh;
}

/** Agrega o reemplaza filas del cronograma (por periodo). filas: [[periodo, d0, d1, d23, d45, d67, d89, bc], …] */
function TGV_ponerCronograma_(sh, filas, fuente) {
  var actual = TGV_leerCronograma_(sh);
  filas.forEach(function (f) { actual[String(f[0])] = { fechas: f.slice(1, 8), fuente: fuente }; });
  var pers = Object.keys(actual).sort();
  var desde = TGV_FILA_CRONO_ + 1;
  if (sh.getLastRow() >= desde) sh.getRange(desde, 1, sh.getLastRow() - desde + 1, 9).clearContent();
  if (!pers.length) return;
  sh.getRange(desde, 1, pers.length, 9).setNumberFormat('@');   // texto: que la hoja no lea 05/03 como 3 de mayo
  sh.getRange(desde, 1, pers.length, 9).setValues(pers.map(function (p) {
    return [p].concat(actual[p].fechas.map(function (d) { return d instanceof Date ? Utilities.formatDate(d, 'America/Lima', 'dd/MM/yyyy') : String(d); })).concat([actual[p].fuente || '']);
  }));
}

function TGV_leerCronograma_(sh) {
  var mapa = {}, desde = TGV_FILA_CRONO_ + 1;
  if (sh.getLastRow() < desde) return mapa;
  sh.getRange(desde, 1, sh.getLastRow() - desde + 1, 9).getValues().forEach(function (r) {
    var p = String(r[0]).replace(/\D/g, '');
    if (/^\d{6}$/.test(p)) mapa[p] = { fechas: r.slice(1, 8), fuente: r[8] };
  });
  return mapa;
}

function TGV_param_(ss) {
  var sh = TGV_hoja_(ss);
  var v = sh.getRange(4, 1, TGV_PARAM_.length, 2).getDisplayValues();
  var m = {};
  v.forEach(function (r) { m[r[0]] = String(r[1] || '').trim(); });
  var dias = function (s, def) {
    var l = String(s == null || s === '' ? def : s).split(/[,;\s]+/).map(Number).filter(function (n) { return !isNaN(n) && n >= 0 && n <= 60; });
    return l.length ? l : [5, 2, 0];
  };
  var p = TGV_PARAM_;
  return {
    dias: { igv: dias(m[p[0][0]], p[0][1]), plame: dias(m[p[0][0]], p[0][1]), sire: dias(m[p[1][0]], p[1][1]) },
    hora: Math.max(0, Math.min(23, parseInt(m[p[2][0]] || '8', 10) || 0)),
    despues: Math.max(0, parseInt(m[p[3][0]] || '5', 10) || 0),
    empresas: (m[p[4][0]] || '').split(/[,;]+/).map(function (s) { return s.trim(); }).filter(String),
    forzarBC: (m[p[5][0]] || '').split(/[,;\s]+/).map(function (s) { return s.replace(/\D/g, ''); }).filter(String),
  };
}

/** Cambia un parámetro desde el chat (nombre del parámetro → valor). */
function TGV_cambiarParam_(ss, nombre, valor) {
  var sh = TGV_hoja_(ss);
  var i = TGV_PARAM_.map(function (p) { return p[0]; }).indexOf(nombre);
  if (i < 0) throw new Error('parámetro desconocido');
  sh.getRange(4 + i, 2).setValue(valor);
}

/* ============================================================ cronograma oficial (sunat.gob.pe) */

var TGV_MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** Intenta bajar el cronograma del año de sunat.gob.pe. Devuelve cuántos periodos leyó (0 si no pudo). */
function TGV_bajarCronograma_(ss, anio) {
  var url = 'https://www.sunat.gob.pe/orientacion/cronogramas/' + anio + '/cObligacionMensual' + anio + '.html';
  var r;
  try { r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }); } catch (e) { return 0; }
  if (r.getResponseCode() !== 200) return 0;
  var filas = TGV_leerHtmlCronograma_(r.getContentText('ISO-8859-1'), anio);
  if (filas.length < 10) return 0;
  TGV_ponerCronograma_(TGV_hoja_(ss), filas, 'sunat.gob.pe ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy'));
  return filas.length;
}

/** Lee la tabla del cronograma: una fila por mes ("Enero"…) con 7 días (0, 1, 2-3, 4-5, 6-7, 8-9, BC). */
function TGV_leerHtmlCronograma_(html, anio) {
  var out = [];
  String(html).split(/<tr[\s>]/i).forEach(function (tr) {
    var celdas = (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || []).map(function (c) {
      return c.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    });
    if (celdas.length < 8) return;
    var mes = TGV_MESES_.indexOf(celdas[0].replace(/septiembre/, 'setiembre').replace(/[^a-zñ]/g, ''));
    if (mes < 0) return;
    var dias = celdas.slice(1).map(function (c) { var m = c.match(/\b([0-3]?\d)\b/); return m ? Number(m[1]) : null; })
      .filter(function (d) { return d && d <= 31; });
    if (dias.length < 7) return;
    var vMes = mes + 1, vAnio = anio;          // vence el mes siguiente al periodo
    if (vMes === 12) { vMes = 0; vAnio = anio + 1; }
    var periodo = anio + ('0' + (mes + 1)).slice(-2);
    out.push([periodo].concat(dias.slice(0, 7).map(function (d) { return ('0' + d).slice(-2) + '/' + ('0' + (vMes + 1)).slice(-2) + '/' + vAnio; })));
  });
  return out;
}

/* ============================================================ cálculo */

function TGV_aFecha_(v) {
  if (v instanceof Date && !isNaN(v)) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}

function TGV_hoyLima_() {
  var s = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd').split('-');
  return new Date(Number(s[0]), Number(s[1]) - 1, Number(s[2]));
}

function TGV_dias_(desde, hasta) {
  return Math.round((Date.UTC(hasta.getFullYear(), hasta.getMonth(), hasta.getDate()) - Date.UTC(desde.getFullYear(), desde.getMonth(), desde.getDate())) / 86400000);
}

function TGV_periodoMenos_(hoy, n) {
  var d = new Date(hoy.getFullYear(), hoy.getMonth() - n, 1);
  return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2);
}

/** Feriados nacionales de Perú (fijos + Jueves y Viernes Santo) como 'yyyy-mm-dd'. */
function TGV_feriados_(anio) {
  var f = ['01-01', '05-01', '06-07', '06-29', '07-23', '07-28', '07-29', '08-06', '08-30', '10-08', '11-01', '12-08', '12-09', '12-25']
    .map(function (d) { return anio + '-' + d; });
  var a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
  var mes = Math.floor((h + l - 7 * m + 90) / 25), dia = (h + l - 7 * m + 33 * mes + 19) % 32;   // domingo de Pascua
  [-3, -2].forEach(function (n) { var x = new Date(anio, mes - 1, dia + n); f.push(Utilities.formatDate(x, 'America/Lima', 'yyyy-MM-dd')); });
  return f;
}

function TGV_diaHabilAntes_(fecha) {
  var x = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() - 1);
  while (x.getDay() === 0 || x.getDay() === 6 || TGV_feriados_(x.getFullYear()).indexOf(Utilities.formatDate(x, 'America/Lima', 'yyyy-MM-dd')) >= 0) x.setDate(x.getDate() - 1);
  return x;
}

/** Vencimiento de una obligación según la fila del cronograma (IGV) y la columna del RUC. */
function TGV_vence_(fechas, col, ob) {
  if (ob !== 'sire') return TGV_aFecha_(fechas[col]);
  if (col > 0) return TGV_aFecha_(fechas[col - 1]);
  var d0 = TGV_aFecha_(fechas[0]);
  return d0 ? TGV_diaHabilAntes_(d0) : null;
}

function TGV_columna_(ruc, esBC) {
  if (esBC) return 6;
  var d = Number(String(ruc).slice(-1));
  return d === 0 ? 0 : d === 1 ? 1 : d <= 3 ? 2 : d <= 5 ? 3 : d <= 7 ? 4 : 5;
}

function TGV_empresas_(ss, prm) {
  var cob = leerConfig_(ss);
  var lista = cob.grupo.map(function (ruc) { return { ruc: ruc, nombre: cob.nombreEmpresa[ruc] || ruc }; });
  if (prm.empresas.length) {
    var quiero = prm.empresas.map(normHeader_);
    lista = lista.filter(function (e) { return quiero.indexOf(normHeader_(e.ruc)) >= 0 || quiero.indexOf(normHeader_(e.nombre)) >= 0; });
  }
  var q = {};
  lista.forEach(function (e) { q[e.ruc] = true; });
  var pad = {};
  try { pad = PAD_leer_(ss, q).mapa; } catch (e) {}
  lista.forEach(function (e) { e.bc = prm.forzarBC.indexOf(e.ruc) >= 0 || !!(pad[e.ruc] && pad[e.ruc].bc); });
  return lista;
}

/** Presentaciones anotadas: {"ruc|periodo|ob": {estado, como, fecha}} */
function TGV_presentaciones_(ss) {
  var sh = TGV_hojaPres_(ss), m = {};
  if (sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(function (r) {
    var k = String(r[1]).replace(/\D/g, '') + '|' + String(r[0]).replace(/\D/g, '') + '|' + String(r[3]).toLowerCase();
    if (/presentad|✅|si/i.test(String(r[4]))) m[k] = { estado: r[4], como: r[5], fecha: r[6] };
  });
  return m;
}

function TGV_marcar_(ss, ruc, periodo, ob, como) {
  var pres = TGV_presentaciones_(ss);
  if (pres[ruc + '|' + periodo + '|' + ob]) return false;
  var nombre = leerConfig_(ss).nombreEmpresa[ruc] || ruc;
  TGV_hojaPres_(ss).appendRow([periodo, ruc, nombre, ob, '✅ Presentado', como, new Date()]);
  return true;
}

/** SIRE presentado: el Buzón SUNAT trae "Generación de Registro RVIE Y RCE del período AAAAMM". */
function TGV_detectarSire_(ss, c) {
  var t;
  try { t = TG_tablaLibro_(c, 'notificaciones', 'Mensajes'); } catch (e) { return 0; }
  if (!t || !t.columnas) return 0;
  var jA = TG_col_(t.columnas, 'Asunto'), jR = TG_col_(t.columnas, 'RUC empresa');
  if (jA < 0 || jR < 0) return 0;
  var n = 0, pres = TGV_presentaciones_(ss);
  t.filas.forEach(function (f) {
    var m = String(f[jA]).match(/Generaci.n de Registro RVIE Y RCE del per.odo (\d{6})/i);
    if (!m) return;
    var ruc = String(f[jR]).replace(/\D/g, '');
    if (pres[ruc + '|' + m[1] + '|sire']) return;
    if (TGV_marcar_(ss, ruc, m[1], 'sire', 'Buzón SUNAT (automático)')) { n++; pres[ruc + '|' + m[1] + '|sire'] = true; }
  });
  return n;
}

/**
 * SIRE presentado, segunda verificación: ⚡ Kontaflux guarda en «🧮 Liquidación IGV AAAA · Empresa», pestaña
 * 🗂️ SIRE, el estado de cada mes y libro (✅ aceptado · 🔁 aceptado con cambios · 🟡/🔵 solo propuesta).
 * Presentado = algún libro del mes está aceptado y ninguno quedó solo en propuesta.
 * Ya no lee nada de la descarga SIRE antigua (GitHub). Se consulta como mucho una vez por hora.
 */
var TGV_SIRE_DIAG_ = { libros: 0, presentados: 0, propuesta: 0 };
function TGV_detectarSireRepo_(ss) {
  var c = CacheService.getScriptCache();
  if (c.get('tgv_sire_kf')) return 0;
  c.put('tgv_sire_kf', '1', 3600);
  var cfg; try { cfg = TG_cfg_(ss); } catch (e) { return 0; }
  var raiz = (typeof KFX_raiz_ === 'function') ? KFX_raiz_() : null;
  if (!raiz) return 0;
  var n = 0, pres = TGV_presentaciones_(ss), desde = TGV_periodoMenos_(TGV_hoyLima_(), 3), grupo = (cfg.cob && cfg.cob.grupo) || [];
  var anios = {}; anios[desde.slice(0, 4)] = 1; anios[Utilities.formatDate(new Date(), 'America/Lima', 'yyyy')] = 1;
  var ie = raiz.getFolders();
  while (ie.hasNext()) {
    var fe = ie.next(), m = fe.getName().match(/\((\d{11})\)\s*$/);
    if (!m || grupo.indexOf(m[1]) < 0) continue;
    var ruc = m[1], est = {};
    Object.keys(anios).forEach(function (anio) {
      var ia = fe.getFoldersByName(anio);
      if (!ia.hasNext()) return;
      var it = ia.next().getFiles(), libro = null;
      while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf('🧮 Liquidación IGV ' + anio) === 0) { libro = f; break; } }
      if (!libro) return;
      var h = SpreadsheetApp.openById(libro.getId()).getSheetByName('🗂️ SIRE');
      if (!h || h.getLastRow() < 2) return;
      TGV_SIRE_DIAG_.libros++;
      h.getRange(2, 1, h.getLastRow() - 1, 4).getValues().forEach(function (r) {
        var k = String(r[0]).match(/^(\d{6})\|([VC])$/), e = String(r[3] || '');
        if (!k || k[1] < desde) return;
        var x = est[k[1]] = est[k[1]] || {};
        x[k[2]] = /^(✅|🔁|⚠)/.test(e) ? 'Aceptada' : /^(🟡|🔵)/.test(e) ? 'Propuesta' : '';
      });
    });
    Object.keys(est).forEach(function (per) {
      var x = est[per], libros = Object.keys(x).filter(function (l) { return x[l]; });
      if (!libros.some(function (l) { return x[l] === 'Aceptada'; }) || libros.some(function (l) { return x[l] === 'Propuesta'; })) { TGV_SIRE_DIAG_.propuesta++; return; }
      TGV_SIRE_DIAG_.presentados++;
      if (pres[ruc + '|' + per + '|sire']) return;
      if (TGV_marcar_(ss, ruc, per, 'sire', '⚡ Kontaflux: registro SIRE ' + libros.map(function (l) { return l === 'V' ? 'RVIE' : 'RCE'; }).join(' y ') + ' aceptado (automático)')) {
        n++; pres[ruc + '|' + per + '|sire'] = true;
      }
    });
  }
  return n;
}

function TGV_estaPresentado_(pres, ruc, per, ob) {
  if (pres[ruc + '|' + per + '|' + ob]) return true;
  if (ob !== 'plame') return false;
  var igv = pres[ruc + '|' + per + '|igv'];   // antes IGV y PLAME iban juntos: lo marcado antes del cambio vale para los dos
  return !!(igv && !/Declaraciones/.test(String(igv.como)) && igv.fecha instanceof Date && Utilities.formatDate(igv.fecha, 'America/Lima', 'yyyyMMdd') < TGV_SEPARADO_);
}

/* ============================================================ 📑 hoja «Declaraciones · Grupo» */

/** La hoja de Declaraciones (se busca por nombre en Drive la primera vez y se recuerda su ID). */
function TGV_decLibro_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('TGV_DEC_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { p.deleteProperty('TGV_DEC_ID'); } }
  var it = DriveApp.getFilesByName(TGV_DEC_NOMBRE_);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed() && f.getMimeType() === MimeType.GOOGLE_SHEETS) { p.setProperty('TGV_DEC_ID', f.getId()); return SpreadsheetApp.openById(f.getId()); }
  }
  return null;
}

var TGV_DEC_ = null;   // lo leído en esta ejecución (false = no hay hoja)
/** {libro, pres: {"ruc|periodo|igv|plame": fecha}, plame: {ruc: true si presentó PLAME en los últimos 12 meses}} o null si no hay hoja. */
function TGV_decLeer_(ss) {
  if (TGV_DEC_ !== null) return TGV_DEC_ || null;
  TGV_DEC_ = false;
  var libro;
  try { libro = TGV_decLibro_(); } catch (e) { return null; }
  var sh = libro && libro.getSheetByName('📄 Declaraciones');
  if (!sh) return null;
  var out = { libro: libro, pres: {}, plame: {} }, n = sh.getLastRow() - 1;
  var desde = TGV_periodoMenos_(TGV_hoyLima_(), 13);
  if (n > 0) sh.getRange(2, 1, n, 9).getValues().forEach(function (r) {
    var ruc = String(r[1]).replace(/\D/g, ''), per = String(r[2]).replace(/\D/g, ''), form = String(r[3]).replace(/\D/g, '').replace(/^0+/, '');
    var ob = form === '621' ? 'igv' : form === '601' ? 'plame' : '';
    if (!ob || !/^\d{11}$/.test(ruc) || !/^\d{6}$/.test(per)) return;
    out.pres[ruc + '|' + per + '|' + ob] = true;
    if (ob === 'plame' && per >= desde) out.plame[ruc] = true;
  });
  return TGV_DEC_ = out;
}

/** Marca como presentado lo que ya está en la hoja de Declaraciones (de los periodos que se avisan). */
function TGV_detectarDecl_(ss, dec) {
  if (!dec) return 0;
  var hoy = TGV_hoyLima_(), per = [TGV_periodoMenos_(hoy, 2), TGV_periodoMenos_(hoy, 1), TGV_periodoMenos_(hoy, 0)];
  var pres = TGV_presentaciones_(ss), n = 0;
  Object.keys(dec.pres).forEach(function (k) {
    var x = k.split('|');
    if (per.indexOf(x[1]) < 0 || pres[k]) return;
    if (TGV_marcar_(ss, x[0], x[1], x[2], 'SUNAT · hoja Declaraciones (automático)')) n++;
  });
  return n;
}

/** Pide a la hoja de Declaraciones bajar de SUNAT ese periodo de esas empresas (DEC_Previo.js). → texto */
function TGV_decPedir_(rucs, periodo) {
  var libro = TGV_decLibro_();
  if (!libro) return 'no encontré la hoja «' + TGV_DEC_NOMBRE_ + '»';
  var w = libro.createDeveloperMetadataFinder().withKey('DEC_WEB').find();
  if (!w.length) return 'la hoja de Declaraciones aún no registró su dirección (se registra al publicarla)';
  var m = libro.createDeveloperMetadataFinder().withKey('DEC_PUENTE').find(), k = m.length ? String(m[0].getValue() || '') : '';
  if (k.length < 40) {
    k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    m.forEach(function (x) { try { x.remove(); } catch (e) {} });
    libro.addDeveloperMetadata('DEC_PUENTE', k, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
  }
  var url = 'https://script.google.com/macros/s/' + w[0].getValue() + '/exec?previo=1&k=' + encodeURIComponent(k) +
    '&periodo=' + periodo + '&rucs=' + encodeURIComponent(rucs.join(','));
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  try { var j = JSON.parse(r.getContentText()); return j.ok ? (j.mensaje || 'pedido') : 'error: ' + (j.error || '?'); }
  catch (e) { return 'respuesta rara de la hoja de Declaraciones (HTTP ' + r.getResponseCode() + ')'; }
}

/** Lo que toca avisar hoy (según los días elegidos). */
function TGV_deHoy_(lista, prm) {
  return lista.filter(function (x) {
    if (x.sinCronograma || x.presentado) return false;
    return x.faltan >= 0 ? prm.dias[x.ob].indexOf(x.faltan) >= 0 : -x.faltan <= prm.despues;
  });
}

/**
 * 📅 ~2 horas antes del aviso, SOLO los días en que toca avisar IGV-Renta o PLAME: pide a la hoja de Declaraciones
 * bajar de SUNAT el periodo que vence, solo de las empresas pendientes. Una vez por día.
 */
function TGV_previo_(ss) {
  var prm = TGV_param_(ss);
  var hora = Number(Utilities.formatDate(new Date(), 'America/Lima', 'H'));
  var hoyTxt = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd'), props = PropertiesService.getScriptProperties();
  // Dos verificaciones al día: ~2 h antes del aviso (para que el aviso ya no traiga lo presentado) y a las 15 h
  // (lo presentado durante el día se marca el mismo día).
  var turno = hora >= prm.hora - 2 && hora < prm.hora && prm.hora >= 2 ? 'manana' : hora >= 15 && hora < 18 ? 'tarde' : '';
  if (!turno || props.getProperty('TGV_PREVIO_' + turno) === hoyTxt) return;
  props.setProperty('TGV_PREVIO_' + turno, hoyTxt);
  props.setProperty('TGV_PREVIO_T', String(Date.now()));
  var porPer = {}, sire = {};
  // TODO lo pendiente que vence pronto o venció hace poco (no solo lo que «toca» avisar hoy): así ninguna empresa ya
  // presentada se queda sin verificar hasta el día de su aviso.
  var maxDias = Math.max.apply(null, prm.dias.igv.concat(prm.dias.sire, [0]));
  TGV_lista_(ss, null).filter(function (x) {
    return !x.sinCronograma && !x.presentado && x.faltan <= maxDias && -x.faltan <= prm.despues;
  }).forEach(function (x) {
    if (x.ob === 'sire') { (sire[x.periodo] = sire[x.periodo] || {})[x.ruc] = true; return; }
    if (x.ob !== 'igv' && x.ob !== 'plame') return;
    (porPer[x.periodo] = porPer[x.periodo] || {})[x.ruc] = true;
  });
  // 📑 SIRE: igual que el 621, antes del aviso se pregunta a SUNAT (solo el registro, rápido): si ya se presentó,
  // ⚡ Kontaflux anota el registro aceptado y TGV_detectarSireRepo_ lo marca solo (así no avisa «por presentar»).
  Object.keys(sire).forEach(function (per) {
    try {
      var cfg = TG_cfg_(ss), p = TG_PROYECTOS_.sire_rapido;
      if (p.kontaflux) p = TG_PROYECTOS_ANT_.sire_rapido;   // la detección de «ya presentado» todavía lee la descarga antigua
      var inputs = p.inputs({ empresa: Object.keys(sire[per]).join(','), desde: per, hasta: per, tipo: 'ambos' });
      TG_gh_(cfg, '/actions/workflows/' + p.wf + '/dispatches', 'post', { ref: cfg.rama, inputs: inputs });
      CacheService.getScriptCache().remove('tgv_sire_repo');
      console.log('Vencimientos, SIRE previo pedido: ' + per + ' · ' + Object.keys(sire[per]).length + ' empresa(s)');
    } catch (e) { console.warn('Vencimientos, SIRE previo: ' + e.message); }
  });
  var res = Object.keys(porPer).map(function (per) {
    var rucs = Object.keys(porPer[per]);
    var t; try { t = TGV_decPedir_(rucs, per); } catch (e) { t = 'error: ' + e.message; }
    return per + ' (' + rucs.length + ' empresa(s)): ' + t;
  });
  if (res.length) {
    props.setProperty('TGV_PREVIO_RES', Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM HH:mm') + ' · ' + res.join(' · '));
    console.log('Vencimientos, descarga previa: ' + res.join(' · '));
  }
}

/**
 * Lista de obligaciones de los periodos recientes con su vencimiento y estado.
 * [{ruc, nombre, periodo, ob, vence: Date, faltan, presentado, sinCronograma}]
 */
function TGV_lista_(ss, c) {
  var prm = TGV_param_(ss);
  var crono = TGV_leerCronograma_(TGV_hoja_(ss));
  var hoy = TGV_hoyLima_();
  if (c) TGV_detectarSire_(ss, c);
  try { TGV_detectarSireRepo_(ss); } catch (e) { console.warn('SIRE (registro aceptado): ' + e.message); }
  var dec = TGV_decLeer_(ss);
  try { TGV_detectarDecl_(ss, dec); } catch (e) { console.warn('Declaraciones: ' + e.message); }
  var pres = TGV_presentaciones_(ss);
  var out = [];
  var periodos = [TGV_periodoMenos_(hoy, 2), TGV_periodoMenos_(hoy, 1), TGV_periodoMenos_(hoy, 0)];
  TGV_empresas_(ss, prm).forEach(function (e) {
    periodos.forEach(function (per) {
      Object.keys(TGV_OBLIG_).forEach(function (ob) {
        if (ob === 'plame' && dec && !dec.plame[e.ruc]) return;   // esa empresa no presenta PLAME (ninguno en 12 meses)
        var fila = crono[per];
        var vence = fila ? TGV_vence_(fila.fechas, TGV_columna_(e.ruc, e.bc), ob) : null;
        if (!vence) { if (per === TGV_periodoMenos_(hoy, 1)) out.push({ ruc: e.ruc, nombre: e.nombre, periodo: per, ob: ob, sinCronograma: true }); return; }
        var faltan = TGV_dias_(hoy, vence);
        if (faltan > 40 || faltan < -Math.max(prm.despues, 10)) return;
        out.push({ ruc: e.ruc, nombre: e.nombre, bc: e.bc, periodo: per, ob: ob, vence: vence, faltan: faltan, presentado: TGV_estaPresentado_(pres, e.ruc, per, ob) });
      });
    });
  });
  return out.sort(function (a, b) { return (a.vence || 0) - (b.vence || 0) || a.nombre.localeCompare(b.nombre); });
}

function TGV_cuando_(x) {
  if (x.faltan === 0) return '<b>vence HOY</b>';
  if (x.faltan === 1) return 'vence <b>mañana</b>';
  if (x.faltan < 0) return '⚠️ <b>venció hace ' + (-x.faltan) + ' día(s)</b>';
  return 'vence en <b>' + x.faltan + ' días</b>';
}

/** ✨ Tabla para el mensaje enriquecido (Bot API 10.1+): Empresa · Obligación · Periodo · Vence · Estado. */
function TGV_tablaRica_(lista) {
  if (!lista.length) return '';
  return '<table><tr><th>Empresa</th><th>Obligación</th><th>Periodo</th><th>Vence</th><th>Estado</th></tr>' + lista.map(function (x) {
    var est = x.presentado ? '✅ presentado' : x.faltan < 0 ? '🔴 venció hace ' + (-x.faltan) + ' d' : x.faltan === 0 ? '🟠 HOY' : x.faltan === 1 ? '🟠 mañana' : (x.faltan <= 2 ? '🟠 ' : '🟡 ') + 'en ' + x.faltan + ' días';
    return '<tr><td>' + TG_esc_(x.nombre) + (x.bc ? ' <i>(BC)</i>' : '') + '</td><td>' + TGV_OBLIG_[x.ob].corto + '</td><td>' + x.periodo.slice(4) + '/' + x.periodo.slice(0, 4) +
      '</td><td>' + Utilities.formatDate(x.vence, 'America/Lima', 'dd/MM') + '</td><td>' + est + '</td></tr>';
  }).join('') + '</table>';
}

function TGV_linea_(x) {
  var per = x.periodo.slice(4) + '/' + x.periodo.slice(0, 4);
  return (x.presentado ? '✅ ' : x.faltan < 0 ? '🔴 ' : x.faltan <= 2 ? '🟠 ' : '🟡 ') + '<b>' + TG_esc_(x.nombre) + '</b> · ' + TGV_OBLIG_[x.ob].corto + ' ' + per +
    ' · ' + Utilities.formatDate(x.vence, 'America/Lima', 'dd/MM') + (x.presentado ? ' · presentado' : ' · ' + TGV_cuando_(x)) + (x.bc ? ' <i>(Buen Contrib.)</i>' : '');
}

/* ============================================================ avisos (desde TG_vigia) */

/** Una vez al día, a la hora elegida: avisa lo que corresponde según los días configurados. */
function TGV_avisar_(ss, destinos) {
  try { TGV_previo_(ss); } catch (e) { console.warn('Vencimientos (descarga previa): ' + e.message); }
  var prm = TGV_param_(ss);
  var props = PropertiesService.getScriptProperties();
  var hoyTxt = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd');
  var hora = Number(Utilities.formatDate(new Date(), 'America/Lima', 'H'));
  if (props.getProperty('TGV_DIA') === hoyTxt || hora < prm.hora || hora > prm.hora + 3) return;
  // Si la verificación en SUNAT se pidió hace menos de 40 min, el robot puede no haber terminado: se espera
  // (el vigía vuelve a pasar) para no avisar «por presentar» algo que ya estaba presentado. Máximo hasta 2 h después.
  var tPrev = Number(props.getProperty('TGV_PREVIO_T') || 0);
  if (tPrev && Date.now() - tPrev < 40 * 60000 && hora < prm.hora + 2) return;
  props.setProperty('TGV_DIA', hoyTxt);
  TGV_cronogramaAlDia_(ss);
  var lista = TGV_lista_(ss, TG_ctxDatos_(ss));
  var hoy = TGV_deHoy_(lista, prm);
  var faltaCrono = lista.filter(function (x) { return x.sinCronograma; });
  if (!hoy.length && !faltaCrono.length) return;
  var html = '📅 <b>Vencimientos SUNAT</b>\n' + hoy.map(TGV_linea_).join('\n') +
    (faltaCrono.length ? '\n\n⚠️ Falta el cronograma del periodo ' + faltaCrono[0].periodo + ' en la pestaña ' + TGV_HOJA_ + ' (no se pudo bajar de SUNAT).' : '');
  var teclado = TGV_botones_(hoy);
  var rico = '<h3>📅 Vencimientos SUNAT</h3>' + TGV_tablaRica_(hoy) +
    (faltaCrono.length ? '<p>⚠️ Falta el cronograma del periodo ' + faltaCrono[0].periodo + ' en la pestaña ' + TGV_HOJA_ + '.</p>' : '');
  destinos.forEach(function (u) { TG_mostrarRico_({ chatId: u.chatId }, rico, html, teclado, true); });
}

function TGV_botones_(items) {
  var t = items.filter(function (x) { return !x.presentado && !x.sinCronograma && (x.ob === 'igv' || x.ob === 'plame'); }).slice(0, 10).map(function (x) {
    return [{ text: '✅ Ya presenté ' + TGV_OBLIG_[x.ob].boton + ' ' + x.nombre.slice(0, 16) + ' ' + x.periodo.slice(4) + '/' + x.periodo.slice(2, 4),
      callback_data: 'k:' + TG_guardarBoton_({ t: 'venc', ruc: x.ruc, periodo: x.periodo, ob: x.ob }) }];
  });
  t.push([{ text: '📅 Ver todos', callback_data: 'c:vencimientos' }, { text: '⚙️ Cambiar avisos', callback_data: 'c:vencimientos ajustes' }]);
  return t;
}

/** Si falta el cronograma del periodo actual o el siguiente, lo intenta bajar de SUNAT (una vez por semana). */
function TGV_cronogramaAlDia_(ss) {
  var crono = TGV_leerCronograma_(TGV_hoja_(ss));
  var hoy = TGV_hoyLima_();
  var necesito = [TGV_periodoMenos_(hoy, 1), TGV_periodoMenos_(hoy, 0)];
  if (necesito.every(function (p) { return crono[p]; })) return;
  var props = PropertiesService.getScriptProperties();
  var semana = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyww');
  if (props.getProperty('TGV_BAJADO') === semana) return;
  props.setProperty('TGV_BAJADO', semana);
  necesito.filter(function (p) { return !crono[p]; }).map(function (p) { return Number(p.slice(0, 4)); })
    .filter(function (a, i, l) { return l.indexOf(a) === i; })
    .forEach(function (anio) { if (TGV_SEMILLA_[anio]) TGV_ponerCronograma_(TGV_hoja_(ss), TGV_SEMILLA_[anio], 'Semilla ' + anio); TGV_bajarCronograma_(ss, anio); });
}

/* ============================================================ comando /vencimientos y botones */

function TGV_comando_(ctx, arg) {
  var ss = ctx.ss, a = String(arg || '').trim().toLowerCase();
  if (/^ajustes?|^config/.test(a)) return TGV_enviarAjustes_(ctx);
  var m = a.match(/^(dias|días|aviso|avisos)\s+(igv|sire|todo|todos)?\s*([\d,\s]+)$/);
  if (m) {
    var dias = m[3].split(/[,\s]+/).filter(String).join(', ');
    if (m[2] !== 'sire') TGV_cambiarParam_(ss, TGV_PARAM_[0][0], dias);
    if (m[2] !== 'igv') TGV_cambiarParam_(ss, TGV_PARAM_[1][0], dias);
    return TG_enviar_(ctx.chatId, '✅ Avisos ' + (m[2] === 'igv' ? 'de IGV-Renta/PLAME' : m[2] === 'sire' ? 'del SIRE' : 'de IGV y SIRE') + ': <b>' + dias + '</b> días antes.');
  }
  m = a.match(/^hora\s+(\d{1,2})$/);
  if (m) { TGV_cambiarParam_(ss, TGV_PARAM_[2][0], m[1]); return TG_enviar_(ctx.chatId, '✅ El aviso de vencimientos llegará a las <b>' + m[1] + ':00</b>.'); }
  m = a.match(/^(?:despues|después|vencido)\s+(\d{1,2})$/);
  if (m) { TGV_cambiarParam_(ss, TGV_PARAM_[3][0], m[1]); return TG_enviar_(ctx.chatId, '✅ Si vence sin presentar, aviso cada día durante <b>' + m[1] + '</b> días.'); }
  TG_accion_(ctx.chatId, 'typing');
  var lista = TGV_lista_(ss, TG_ctxDatos_(ss)).filter(function (x) { return !x.sinCronograma; });
  var pend = lista.filter(function (x) { return !x.presentado && x.faltan >= -15; });
  var hechos = lista.filter(function (x) { return x.presentado && x.faltan >= -15; });
  var html = '📅 <b>Vencimientos SUNAT</b> (IGV-Renta, PLAME y SIRE)\n\n' +
    (pend.length ? '<b>Pendientes</b>\n' + pend.map(TGV_linea_).join('\n') : '✅ No hay nada pendiente.') +
    (hechos.length ? '\n\n<b>Ya presentado</b>\n' + hechos.slice(-10).map(TGV_linea_).join('\n') : '') +
    '\n\n<i>El SIRE (RVIE/RCE) vence 1 día hábil antes que el IGV (R.S. 281-2022, Anexo II). El SIRE se marca solo cuando SUNAT ya entrega el registro generado (antes de cada aviso se le pregunta) o con el mensaje del Buzón SUNAT; el IGV-Renta (621) y el PLAME (601) se marcan solos cuando su constancia está en la hoja Declaraciones (se baja de SUNAT antes de cada aviso), o con el botón ✅. Ajustes: /vencimientos ajustes</i>';
  var rico = '<h2>📅 Vencimientos SUNAT</h2>' + (pend.length ? '<h4>Pendientes</h4>' + TGV_tablaRica_(pend) : '<p>✅ No hay nada pendiente.</p>') +
    (hechos.length ? '<details><summary>Ya presentado (' + Math.min(10, hechos.length) + ')</summary>' + TGV_tablaRica_(hechos.slice(-10)) + '</details>' : '') +
    '<p><i>El SIRE vence 1 día hábil antes que el IGV. IGV-Renta (621) y PLAME (601) se marcan solos con la hoja Declaraciones; el SIRE cuando SUNAT entrega el registro generado (o con el Buzón). Ajustes: /vencimientos ajustes</i></p>';
  TG_mostrarRico_(ctx, rico, html, TGV_botones_(pend), true);
}

function TGV_enviarAjustes_(ctx) {
  var p = TGV_param_(ctx.ss);
  TG_enviar_(ctx.chatId, '⚙️ <b>Avisos de vencimientos</b>\n' +
    '• IGV-Renta y PLAME: <b>' + p.dias.igv.join(', ') + '</b> días antes\n' +
    '• SIRE: <b>' + p.dias.sire.join(', ') + '</b> días antes\n' +
    '• Hora: <b>' + p.hora + ':00</b> · después de vencido: <b>' + p.despues + '</b> días\n' +
    '• Empresas: <b>' + (p.empresas.length ? TG_esc_(p.empresas.join(', ')) : 'todas') + '</b>\n\n' +
    'Para cambiar, escriba por ejemplo:\n<code>/vencimientos dias 7,3,1,0</code> (los dos)\n<code>/vencimientos dias igv 5,2,0</code>\n<code>/vencimientos dias sire 3,0</code>\n' +
    '<code>/vencimientos hora 9</code>\n<code>/vencimientos vencido 3</code>\n\nO edite la pestaña <b>' + TGV_HOJA_ + '</b> de la hoja (también el cronograma).');
}

/** Botón "✅ Ya presenté". */
function TGV_alBoton_(ctx, datos) {
  TG_llamar_('editMessageReplyMarkup', { chat_id: ctx.chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } });
  var nuevo = TGV_marcar_(ctx.ss, datos.ruc, datos.periodo, datos.ob, 'Telegram · ' + (ctx.nombre || ctx.chatId));
  var nombre = leerConfig_(ctx.ss).nombreEmpresa[datos.ruc] || datos.ruc;
  TG_enviar_(ctx.chatId, (nuevo ? '✅ Anotado: ' : 'Ya estaba anotado: ') + '<b>' + TG_esc_(nombre) + '</b> · ' + TGV_OBLIG_[datos.ob].corto + ' ' +
    datos.periodo.slice(4) + '/' + datos.periodo.slice(0, 4) + ' presentado. No vuelvo a avisarlo.', [[{ text: '📅 Ver vencimientos', callback_data: 'c:vencimientos' }]]);
}

/** Línea para el ☀️ resumen de la mañana. */
function TGV_textoResumen_(ss) {
  var lista = TGV_lista_(ss, null).filter(function (x) { return !x.sinCronograma && !x.presentado && x.faltan <= 7 && x.faltan >= -15; });
  if (!lista.length) return '';
  return '📅 <b>Vencimientos SUNAT próximos</b>\n' + lista.slice(0, 8).map(TGV_linea_).join('\n') + (lista.length > 8 ? '\n… y ' + (lista.length - 8) + ' más (/vencimientos)' : '');
}

/** La primera vez, el aviso 📅 queda activado para todos (luego cada uno lo apaga en /avisos). */
function TGV_activarParaTodos_(ss, usuarios) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('TGV_ACTIVADO')) return;
  usuarios.forEach(function (u) { if (u.avisos.indexOf('oblig') < 0) { u.avisos.push('oblig'); TG_guardarAvisos_(ss, u, u.avisos); } });
  props.setProperty('TGV_ACTIVADO', '1');
}
