/**
 * Honorarios · Grupo — CuentasPorPagar.js (funciones HCP_)
 * 💸 Cuentas por pagar de recibos por honorarios: lo que agrega a la conciliación de Conciliar.js.
 *
 *   🛡 Suspensiones                 una fila por emisor y ejercicio: N° de orden del Formulario 1609 (lo escribe o pega
 *                                   el usuario, p. ej. desde su Excel), estado (✅ Autorizada / ❌ Rechazada / ⏳ Por
 *                                   verificar / ⚠️ Falta constancia), vigente desde y enlace a la constancia. La hoja agrega
 *                                   sola a cada emisor con recibos mayores a S/ 1,500. La constancia vale SOLO para su año.
 *   ✍️ Pagos en efectivo u otros    pagos que no están en la hoja de Vouchers (efectivo, cheque…), con enlace al sustento:
 *                                   cuentan igual que un voucher en la conciliación.
 *   En 💸 Cuentas por pagar (Conciliar.js) cada recibo muestra: suspensión vigente o no, si correspondía retener el 8 %
 *   y si se hizo bien, y ⏰ vencido pasados N días (Config «Días para vencido»).
 *
 * Reglas (2026): retención de 4ta = 8 % cuando el recibo pasa de S/ 1,500, salvo que el emisor tenga constancia de
 * suspensión AUTORIZADA para ese ejercicio. Si lo que cobra en el año pasa del tope (Config «Tope anual suspensión
 * 4ta (S/)», 48,125 en 2026), la suspensión deja de valer. La retención se declara en el mes en que se PAGA.
 * Todo es opcional y si algo falla la conciliación sale igual (solo sin estas columnas).
 */

var HCP_ENC_SUSP_ = ['RUC emisor', 'Emisor', 'N° de orden (Form. 1609)', 'Ejercicio', 'Estado', 'Vigente desde', 'Constancia (PDF)',
  'Verificado el', 'Fuente', 'Recibos > S/ 1,500', 'Renta bruta del año (grupo)', 'Nota'];
// lo ÚNICO que escribe el usuario (además del RUC): el resto lo llena la hoja consultando SUNAT
var HCP_EDITABLES_SUSP_ = ['N° de orden (Form. 1609)', 'Nota'];
var HCP_ESTADOS_ = ['✅ Autorizada', '❌ Rechazada', '⏳ Por verificar', '⚠️ Falta constancia'];
var HCP_ENC_MAN_ = ['Empresa (RUC o nombre)', 'RUC emisor', 'Recibo (E001-…)', 'Fecha de pago', 'Monto', 'Medio', 'Enlace del sustento', 'Nota'];

/* ============================================================ parámetros (se agregan solos al final de Config) */

function HCP_param_(ss, nombre, defecto, ayuda) {
  var conf = ss.getSheetByName(HON_HOJA.CONFIG);
  if (!conf) return defecto;
  var v = conf.getRange(4, 1, Math.max(conf.getLastRow() - 3, 1), 2).getDisplayValues();
  for (var i = 0; i < v.length; i++) if (v[i][0] === nombre) return String(v[i][1]).trim() || defecto;
  var fila = conf.getLastRow() + 1;
  conf.getRange(fila, 1, 1, 3).setValues([[nombre, defecto, ayuda]]);
  conf.getRange(fila, 1).setFontWeight('bold');
  conf.getRange(fila, 2).setBackground('#fff8e1').setNumberFormat('@');
  if (/^(SI|NO)$/.test(defecto)) conf.getRange(fila, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SI', 'NO']).build());
  return defecto;
}

function HCP_num_(v) { if (typeof v === 'number') return v; var n = parseFloat(String(v || '').replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
function HCP_fecha_(v) { return v instanceof Date ? v : (HCO_fechaTxt_(v) || ''); }

/* ============================================================ ✍️ pagos en efectivo u otros */

function HCP_hojaManuales_(ss) {
  var h = ss.getSheetByName(HCO_HOJA.MAN);
  if (h) return h;
  h = ss.insertSheet(HCO_HOJA.MAN);
  h.getRange(1, 1).setValue('✍️ Pagos de honorarios en efectivo u otros (fuera de la hoja de Vouchers)').setFontSize(14).setFontWeight('bold').setFontColor(HON_COLOR.titulo);
  h.getRange(2, 1).setValue('Una fila por pago. Con el N° de recibo se cruza exacto; sin él, por monto y emisor. En «Enlace del sustento» pegue el enlace de Drive de la foto o el documento (cargo firmado, recibo de caja…). Para quitar un pago, borre su fila.').setFontColor('#666666');
  h.getRange(3, 1, 1, HCP_ENC_MAN_.length).setValues([HCP_ENC_MAN_]).setFontWeight('bold').setBackground(HON_COLOR.cabecera).setFontColor(HON_COLOR.texto).setWrap(true);
  h.setFrozenRows(3);
  h.getRange(4, 1, 500, 3).setNumberFormat('@');
  h.getRange(4, 4, 500, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(4, 5, 500, 1).setNumberFormat('#,##0.00');
  h.getRange(4, 6, 500, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Efectivo', 'Cheque', 'Transferencia', 'Otro'], true).setAllowInvalid(true).build());
  h.getRange(4, 1, 500, HCP_ENC_MAN_.length).setBackground('#fffdf3');
  [200, 110, 120, 100, 100, 110, 260, 260].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  return h;
}

/** Pagos de la pestaña ✍️ como si fueran vouchers (Conciliar.js los cruza igual). */
function HCP_leerManuales_(ss, empresas) {
  var h = ss.getSheetByName(HCO_HOJA.MAN);
  if (!h || h.getLastRow() < 4) return [];
  var n = h.getLastRow() - 3, rg = h.getRange(4, 1, n, HCP_ENC_MAN_.length), v = rg.getValues(), rt = rg.getRichTextValues();
  var porNombre = {};
  Object.keys(empresas).forEach(function (ruc) { porNombre[HCO_norm_(empresas[ruc])] = ruc; });
  var out = [];
  v.forEach(function (r, i) {
    var monto = HCP_num_(r[4]), emisor = String(r[1] || '').replace(/\D/g, '');
    if (!monto || !emisor) return;
    var emp = String(r[0] || '').trim(), pagador = HCO_ruc_(emp);
    if (!pagador) { var k = HCO_norm_(emp); pagador = porNombre[k] || Object.keys(porNombre).filter(function (x) { return k && x.indexOf(k) >= 0; }).map(function (x) { return porNombre[x]; })[0] || ''; }
    if (pagador && !empresas[pagador]) pagador = '';
    var link = (rt[i][6] && rt[i][6].getLinkUrl()) || (String(r[6] || '').match(/https?:\/\/\S+/) || [''])[0];
    out.push({ id: HCO_HOJA.MAN + '!' + (i + 4), manual: true, url: link, fecha: HCP_fecha_(r[3]), monto: monto, moneda: 'PEN', op: '',
      banco: String(r[5] || 'Pago manual'), pagador: pagador, idb: emisor, nombre: '', texto: String(r[2] || '') + ' ' + String(r[7] || ''), nota: String(r[7] || ''),
      clave: (String(r[7] || '').match(HCP_MARCA_RX_) || ['', ''])[1] });   // 💵 marcado en 💸 Cuentas por pagar: va solo a ese recibo
  });
  return out;
}

/* ============================================================ 💵 efectivo marcado en 💸 Cuentas por pagar */
// En cada recibo de 💸 Cuentas por pagar: casilla «💵 Efectivo» y «🔗 Sustento» (enlace de Drive a la foto del cargo,
// recibo de caja…). Marcar la casilla o pegar un enlace = pagado en efectivo por el saldo, hoy: la hoja anota sola la fila
// en ✍️ Pagos en efectivo u otros (Nota «💵 Cuentas por pagar · <clave del recibo>») y el recibo queda ✅ Pagado (efectivo).
// Desmarcar (y sin enlace) = deshacer: se borra esa fila. A los 2 min se rehace todo (por emisor, retención por mes…).
// Se apaga en Config «Marcar efectivo en Cuentas por pagar» = NO. Si algo falla, la conciliación sale igual.

var HCP_MARCA_RX_ = /💵 Cuentas por pagar · (\S+\|\S+\|\S+)/;

function HCP_efectivoActivo_(ss) {
  return !/^NO/i.test(HCP_param_(ss, 'Marcar efectivo en Cuentas por pagar', 'SI',
    'SI = en 💸 Cuentas por pagar cada recibo tiene la casilla 💵 Efectivo y la columna 🔗 Sustento (pegar un enlace también lo marca). NO = sin esas columnas.'));
}

function HCP_efectivoEditado_(e) {
  var ss = e.source, h = e.range.getSheet();
  var col = function (n) { return HCO_ENC_.indexOf(n) + 1; };
  var cE = col('💵 Efectivo'), cS = col('🔗 Sustento');
  if (e.range.getLastColumn() < Math.min(cE, cS) || e.range.getColumn() > Math.max(cE, cS)) return;
  if (h.getRange(3, cE).getValue() !== '💵 Efectivo') return;   // la pestaña aún tiene el formato anterior
  if (!HCP_efectivoActivo_(ss)) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { ss.toast('La hoja está ocupada actualizando. Vuelva a marcar en un minuto.', '💵 Efectivo', 8); return; }
  try {
    var man = HCP_hojaManuales_(ss);
    var f1 = Math.max(e.range.getRow(), 4), n = e.range.getLastRow() - f1 + 1;
    if (n < 1) return;
    var rg = h.getRange(f1, 1, n, HCO_ENC_.length), v = rg.getValues(), rt = h.getRange(f1, cS, n, 1).getRichTextValues();
    var hoy = new Date(), hechos = 0, quitados = 0;
    var tocoCasilla = e.range.getColumn() <= cE && e.range.getLastColumn() >= cE;
    v.forEach(function (r, i) {
      var clave = String(r[col('Clave') - 1] || '').split('#')[0];
      if (!/^\d+\|\d+\|.+/.test(clave)) return;
      var link = (rt[i][0] && rt[i][0].getLinkUrl()) || (String(r[cS - 1] || '').match(/https?:\/\/\S+/) || [''])[0];
      // tocó la casilla: manda la casilla (desmarcar = deshacer, aunque haya enlace) · pegó solo el enlace: lo marca
      var marcado = tocoCasilla ? r[cE - 1] === true : (r[cE - 1] === true || !!link);
      var fila = h.getRange(f1 + i, 1, 1, HCO_ENC_.length);
      var ya = HCP_filaEfectivo_(man, clave);
      if (marcado) {
        var neto = HCP_num_(r[col('Neto a pagar') - 1]), saldo = HCP_num_(r[col('Saldo') - 1]);
        var monto = ya ? HCP_num_(man.getRange(ya, 5).getValue()) || neto : (saldo > HCO_TOL_ ? saldo : neto);
        var p = clave.split('|');
        var datos = [[p[0], p[1], p[2], ya ? man.getRange(ya, 4).getValue() || hoy : hoy, monto, 'Efectivo', link || '', '💵 Cuentas por pagar · ' + clave]];
        var fm = ya || Math.max(man.getLastRow() + 1, 4);
        man.getRange(fm, 1, 1, datos[0].length).setValues(datos);
        if (link) man.getRange(fm, 7).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(link).setLinkUrl(link).build());
        // se ve al instante (el recálculo completo llega a los 2 minutos)
        h.getRange(f1 + i, cE).setValue(true);
        if (link) h.getRange(f1 + i, cS).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('📎 Ver sustento').setLinkUrl(link).build());
        h.getRange(f1 + i, col('Pagado')).setValue(neto);
        h.getRange(f1 + i, col('Saldo')).setValue(0);
        h.getRange(f1 + i, col('Estado')).setValue('✅ Pagado (efectivo)');
        h.getRange(f1 + i, col('Días')).setValue('');
        h.getRange(f1 + i, col('Cómo se pagó')).setValue('💵 efectivo (marcado en esta pestaña)');
        h.getRange(f1 + i, col('Fecha de pago')).setValue(datos[0][3]);
        fila.setBackground('#e8f5e9');
        hechos++;
      } else if (ya) {
        man.deleteRow(ya);
        h.getRange(f1 + i, cS).clearContent();
        h.getRange(f1 + i, col('Estado')).setValue('↩️ Efectivo quitado (se recalcula en 2 min)');
        fila.setBackground('#fdecea');
        quitados++;
      }
    });
    if (hechos || quitados) {
      var ya2 = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'HCP_automatico'; });
      if (!ya2) ScriptApp.newTrigger('HCP_automatico').timeBased().after(2 * 60 * 1000).create();
      ss.toast((hechos ? '💵 ' + hechos + ' recibo(s) pagado(s) en efectivo. ' : '') + (quitados ? '↩️ ' + quitados + ' quitado(s). ' : '') +
        'Quedó anotado en «' + HCO_HOJA.MAN + '». En 2 minutos se actualizan los totales.', '💵 Efectivo', 8);
    }
  } finally { lock.releaseLock(); }
}

/** Fila de ✍️ Pagos en efectivo u otros marcada desde 💸 para ese recibo (0 si no hay). */
function HCP_filaEfectivo_(man, clave) {
  if (man.getLastRow() < 4) return 0;
  var notas = man.getRange(4, 8, man.getLastRow() - 3, 1).getValues();
  for (var i = 0; i < notas.length; i++) { var m = String(notas[i][0]).match(HCP_MARCA_RX_); if (m && m[1] === clave) return i + 4; }
  return 0;
}

/* ============================================================ 🛡 suspensiones */

function HCP_leerSuspensiones_(ss) {
  var h = ss.getSheetByName(HCO_HOJA.SUSP), mapa = {}, filas = [];
  if (!h || h.getLastRow() < 4) return { mapa: mapa, filas: filas };
  var enc = h.getRange(3, 1, 1, h.getLastColumn()).getValues()[0].map(function (x) { return String(x).replace(/^✏️\s*/, ''); });
  var n = h.getLastRow() - 3, rg = h.getRange(4, 1, n, enc.length), v = rg.getValues(), rt = rg.getRichTextValues();
  var c = function (t) { return enc.indexOf(t); };
  v.forEach(function (r, i) {
    var ruc = String(r[c('RUC emisor')] || '').replace(/\D/g, '');
    if (ruc.length !== 11) return;
    var anio = Number(String(r[c('Ejercicio')] || '').replace(/\D/g, '')) || new Date().getFullYear();
    var iC = c('Constancia (PDF)');
    var x = { ruc: ruc, anio: anio, orden: String(r[c('N° de orden (Form. 1609)')] || '').trim(), estado: String(r[c('Estado')] || '').trim(),
      desde: HCP_fecha_(r[c('Vigente desde')]), constancia: iC >= 0 ? ((rt[i][iC] && rt[i][iC].getLinkUrl()) || String(r[iC] || '').trim()) : '',
      verificado: c('Verificado el') >= 0 ? r[c('Verificado el')] : '', fuente: c('Fuente') >= 0 ? String(r[c('Fuente')] || '') : '',
      nota: String(r[c('Nota')] || ''), notaUrl: c('Nota') >= 0 && rt[i][c('Nota')] ? (rt[i][c('Nota')].getLinkUrl() || '') : '', nombre: String(r[c('Emisor')] || '') };
    mapa[ruc + '|' + anio] = x;
    filas.push(x);
  });
  return { mapa: mapa, filas: filas };
}

function HCP_vigente_(s, fecha) {
  if (!s || !/autoriz|^✅/i.test(s.estado)) return false;
  return !(s.desde instanceof Date) || !(fecha instanceof Date) || s.desde <= fecha;
}

/** Marca en cada recibo la suspensión y la retención del 8 %, y reescribe la pestaña 🛡 (conserva lo escrito a mano). */
function HCP_aplicarSuspensiones_(ss, recibos, empresas) {
  var leido = HCP_leerSuspensiones_(ss), mapa = leido.mapa;
  var tope = HCP_num_(HCP_param_(ss, 'Tope anual suspensión 4ta (S/)', '48125',
    'Si lo que el emisor cobra en el año pasa de este monto, su constancia de suspensión deja de valer (2026: S/ 48,125; verifíquelo cada año).')) || 48125;
  // lo que cobra cada emisor en el año (en el grupo), en orden de fecha: para saber desde qué recibo pasó el tope
  var acum = {}, porAnio = {};
  recibos.slice().sort(function (a, b) { return (a.fecha || 0) - (b.fecha || 0); }).forEach(function (rc) {
    if (rc.moneda !== 'PEN') return;
    var anio = rc.fecha instanceof Date ? rc.fecha.getFullYear() : new Date().getFullYear();
    var k = rc.emisor + '|' + anio;
    acum[k] = (acum[k] || 0) + rc.bruta;
    rc.pasoTope = acum[k] > tope;
    var p = porAnio[k] = porAnio[k] || { ruc: rc.emisor, anio: anio, nombre: rc.nombre, n: 0, bruta: 0 };
    p.bruta += rc.bruta;
    if (rc.bruta > HON_LIMITE_RET_) p.n++;
  });
  recibos.forEach(function (rc) {
    var ref = rc.fechaPago instanceof Date ? rc.fechaPago : rc.fecha;
    var anio = ref instanceof Date ? ref.getFullYear() : new Date().getFullYear();
    var s = mapa[rc.emisor + '|' + anio], vig = HCP_vigente_(s, ref) && !rc.pasoTope;
    var grande = rc.moneda === 'PEN' && rc.bruta > HON_LIMITE_RET_;
    rc.susp = HCP_vigente_(s, ref) ? (rc.pasoTope ? '⚠️ Pasó el tope anual: ya no vale' : '✅ Vigente ' + anio) :
      s && /autoriz|^✅/i.test(s.estado) && s.desde instanceof Date ? '⚠️ Constancia rige desde ' + Utilities.formatDate(s.desde, 'America/Lima', 'dd/MM/yyyy') + ': este recibo es anterior' :
      s && /rechaz|^❌/i.test(s.estado) ? '❌ Rechazada ' + anio : s && s.orden ? '⏳ Por verificar (' + anio + ')' : grande ? '⚠️ Sin constancia ' + anio : '—';
    if (rc.moneda !== 'PEN') rc.retTxt = '— (moneda extranjera: revisar a mano)';
    else if (!grande) rc.retTxt = rc.ret ? 'ℹ️ Retuvo en un recibo de S/ 1,500 o menos' : '— No corresponde (≤ S/ 1,500)';
    else if (!vig) rc.retTxt = rc.ret ? '✅ Retenida (8 %)' : '⚠️ Debió retener S/ ' + (Math.round(rc.bruta * 8) / 100).toFixed(2);
    else rc.retTxt = rc.ret ? 'ℹ️ Retuvo teniendo suspensión' : '✅ No se retiene (suspensión)';
  });
  // reescribir 🛡: lo que había (con lo escrito a mano) + emisores nuevos con recibos > S/ 1,500
  Object.keys(porAnio).forEach(function (k) {
    var p = porAnio[k];
    if (!mapa[k] && p.n) { mapa[k] = { ruc: p.ruc, anio: p.anio, orden: '', estado: '', desde: '', constancia: '', verificado: '', fuente: '', nota: '', nombre: p.nombre }; leido.filas.push(mapa[k]); }
  });
  var nombres = {};
  recibos.forEach(function (rc) { if (rc.nombre) nombres[rc.emisor] = rc.nombre; });
  leido.filas.forEach(function (x) {
    var p = porAnio[x.ruc + '|' + x.anio] || {};
    x.n = p.n || 0; x.bruta = p.bruta || 0; x.nombre = p.nombre || x.nombre || nombres[x.ruc] || '';
    if (!x.estado || (x.orden && /falta constancia/i.test(x.estado))) x.estado = x.orden ? '⏳ Por verificar' : '⚠️ Falta constancia';
    if (x.bruta > tope && !/tope/i.test(x.nota)) x.notaTope = '⚠️ pasó el tope anual (S/ ' + tope.toLocaleString('en-US') + '): la suspensión deja de valer';
  });
  HCP_escribirSuspensiones_(ss, leido.filas);
  var cuenta = function (rx) { return leido.filas.filter(function (x) { return rx.test(x.estado); }).length; };
  return cuenta(/^✅/) + ' con constancia vigente · ' + cuenta(/^⏳/) + ' por verificar · ' + cuenta(/^⚠️/) + ' sin constancia (ver ' + HCO_HOJA.SUSP + ')';
}

function HCP_escribirSuspensiones_(ss, filas) {
  filas.sort(function (a, b) { return b.anio - a.anio || (b.bruta || 0) - (a.bruta || 0); });
  var h = ss.getSheetByName(HCO_HOJA.SUSP) || ss.insertSheet(HCO_HOJA.SUSP);
  if (h.getFilter()) h.getFilter().remove();
  h.clear();
  h.getRange(1, 1, h.getMaxRows(), h.getMaxColumns()).clearDataValidations();
  h.getRange(1, 1).setValue('🛡 Suspensión de retenciones de 4ta categoría (constancias)').setFontSize(14).setFontWeight('bold').setFontColor(HON_COLOR.titulo);
  h.getRange(2, 1).setValue('Escriba o pegue (desde su Excel) el RUC del emisor y el N° de orden del Formulario 1609. Las columnas amarillas son suyas; las demás se llenan solas. La constancia vale solo para su ejercicio (año). Se respetan en cada actualización.').setFontColor('#666666');
  var n = HCP_ENC_SUSP_.length;
  h.getRange(3, 1, 1, n).setValues([HCP_ENC_SUSP_]).setFontWeight('bold').setBackground(HON_COLOR.cabecera).setFontColor(HON_COLOR.texto).setWrap(true).setVerticalAlignment('middle');
  h.setFrozenRows(3);
  var datos = filas.map(function (x) {
    return [x.ruc, x.nombre, x.orden, x.anio, x.estado, x.desde || '', x.constancia ? '📄 Constancia' : '', x.verificado || '', x.fuente || '', x.n || 0,
      Math.round((x.bruta || 0) * 100) / 100, [x.nota, x.notaTope].filter(Boolean).join(' · ')];
  });
  var filasVacias = 200;
  h.getRange(4, 1, datos.length + filasVacias, 1).setNumberFormat('@');
  h.getRange(4, 3, datos.length + filasVacias, 1).setNumberFormat('@');
  h.getRange(4, 6, datos.length + filasVacias, 1).setNumberFormat('dd/mm/yyyy');
  h.getRange(4, 8, datos.length + filasVacias, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  h.getRange(4, 11, datos.length + filasVacias, 1).setNumberFormat('#,##0.00');
  if (datos.length) {
    h.getRange(4, 1, datos.length, n).setValues(datos);
    h.getRange(4, 7, datos.length, 1).setRichTextValues(filas.map(function (x) {
      var t = SpreadsheetApp.newRichTextValue().setText(x.constancia ? '📄 Constancia' : '');
      if (/^https?:/.test(x.constancia)) t.setLinkUrl(x.constancia);
      return [t.build()];
    }));
    var cNota = HCP_ENC_SUSP_.indexOf('Nota') + 1;   // la nota puede ser un enlace (📷 foto de la constancia subida)
    filas.forEach(function (x, i) { if (x.notaUrl) h.getRange(4 + i, cNota).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(datos[i][cNota - 1] || '📷 constancia subida').setLinkUrl(x.notaUrl).build()); });
    h.getRange(4, 1, datos.length, n).setBackgrounds(filas.map(function (x) {
      var c = /^✅/.test(x.estado) ? '#e8f5e9' : /^❌/.test(x.estado) ? '#fdecea' : /^⏳/.test(x.estado) ? '#e3f2fd' : '#fff3e0';
      return HCP_ENC_SUSP_.map(function () { return c; });
    }));
  }
  // ✏️ columnas que escribe el usuario: encabezado ámbar con ✏️ y celdas amarillas en TODAS las filas (también las vacías
  // de abajo, para pegar); el color del estado queda solo en las columnas que llena la hoja
  HCP_EDITABLES_SUSP_.concat(['RUC emisor']).forEach(function (t) {
    var col = HCP_ENC_SUSP_.indexOf(t) + 1;
    h.getRange(3, col).setBackground('#b45309').setValue('✏️ ' + t);
    h.getRange(4, col, datos.length + filasVacias, 1).setBackground('#fff59d');
  });
  h.getRange(2, 1).setValue('✏️ Usted solo escribe el RUC y el N° de orden (columnas amarillas; las filas vacías de abajo sirven para agregar personas). Lo demás lo llena la hoja sola consultando SUNAT: estado, ejercicio, fecha y la constancia en PDF (menú 🔎 Verificar suspensiones en SUNAT, o sola cada día).');
  h.getRange(4, 5, datos.length + filasVacias, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(HCP_ESTADOS_, true).setAllowInvalid(true).build());
  h.getRange(3, 1, datos.length + 1, n).createFilter();
  [110, 240, 150, 75, 160, 100, 120, 125, 120, 95, 130, 320].forEach(function (w, i) { h.setColumnWidth(i + 1, w); });
  h.setFrozenColumns(2);
}

/* ============================================================ resumen (fila 2 de 💸 Cuentas por pagar) */

function HCP_resumen_(recibos, resumenSusp) {
  var suma = function (rx) { var t = 0, n = 0; recibos.forEach(function (rc) { if (rx.test(rc.estado) && rc.moneda === 'PEN') { t += rc.saldo; n++; } }); return { t: t, n: n }; };
  var f = function (x) { return 'S/ ' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var pend = suma(/^(🔴|⏰|🟡)/), venc = suma(/^⏰/);
  var malRet = recibos.filter(function (rc) { return /^⚠️ Debió/.test(rc.retTxt || ''); }).length;
  return '💰 Por pagar ' + f(pend.t) + ' (' + pend.n + ' recibos) · ⏰ Vencido ' + f(venc.t) + ' (' + venc.n + ') · ⚠️ Retención no aplicada: ' + malRet +
    ' recibo(s)' + (resumenSusp ? ' · 🛡 ' + resumenSusp : '') + ' · actualizado ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm');
}

/* ============================================================ menú y automático */

function HCP_menuManuales() {
  HCP_asegurarDisparador_();
  var h = HCP_hojaManuales_(SpreadsheetApp.getActiveSpreadsheet());
  h.activate();
  SpreadsheetApp.getUi().alert('✍️ Pagos en efectivo u otros', 'Escriba aquí los pagos que no están en la hoja de Vouchers (uno por fila) y luego use 💸 Actualizar cuentas por pagar.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function HCP_menuSuspensiones() {
  HCP_asegurarDisparador_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var r = HCP_conLock_(function () { return HCO_conciliar_(ss); });
  var h = ss.getSheetByName(HCO_HOJA.SUSP);
  if (h) h.activate();
  SpreadsheetApp.getUi().alert('🛡 Suspensiones', 'Lista actualizada.\n\nPegue o escriba en las columnas amarillas el N° de orden del Formulario 1609 de cada emisor (y el estado si ya lo sabe). En la próxima actualización se aplica a todos sus recibos.\n\n' + r.texto, SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Tras la importación diaria (Hojas.js HON_importarAhora_): la conciliación va en su propia ejecución, al minuto. */
function HCP_programarAutomatico_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (/^NO/i.test(HCP_param_(ss, 'Cuentas por pagar automático', 'SI', 'SI = después de cada actualización diaria se rehace 💸 Cuentas por pagar (cruce con Vouchers y suspensiones). NO = solo desde el menú.'))) return;
    var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'HCP_automatico'; });
    if (!ya) ScriptApp.newTrigger('HCP_automatico').timeBased().after(60 * 1000).create();
  } catch (e) { console.warn('Cuentas por pagar automático: ' + e.message); }
}

function HCP_automatico__reg() {
  HCP_asegurarDisparador_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'HCP_automatico') ScriptApp.deleteTrigger(t); });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  HON_conCandado_(function () {
    // 🔎 primero las suspensiones nuevas en SUNAT (si está en SI), luego el cruce con ese resultado
    if (!/^NO/i.test(HCP_param_(ss, 'Verificar suspensiones en SUNAT', 'SI', 'SI = las filas de 🛡 con N° de orden se consultan solas en SUNAT (sin Clave SOL) y se guarda una copia en PDF. NO = solo desde el menú.'))) {
      try { HCP_verificarSuspensiones_(ss, false, 120000); } catch (e) { console.warn('Verificar suspensiones: ' + e.message); }
    }
    HCO_conciliar_(ss);
  });
}

/* ============================================================ 🔎 verificar en SUNAT (sin Clave SOL) */
// Consulta pública de SUNAT «Consulta de Solicitud de suspensiones de 4ta. Categoría - Formulario 1609»
// (ww3.sunat.gob.pe/cl-ti-itconsrenta/srS01Alias): RUC + N° de orden, sin captcha. Responde con una página de detalle;
// se guarda el estado, la fecha y una copia en PDF de esa respuesta (en Drive, carpeta «Constancias suspensión 4ta»).

var HCP_SUNAT_URL_ = 'https://ww3.sunat.gob.pe/cl-ti-itconsrenta/';
var HCP_UA_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function HCP_cookies_(resp, previas) {
  var h = resp.getAllHeaders()['Set-Cookie'], m = previas || {};
  (Array.isArray(h) ? h : h ? [h] : []).forEach(function (c) { var kv = String(c).split(';')[0], i = kv.indexOf('='); if (i > 0) m[kv.slice(0, i).trim()] = kv.slice(i + 1); });
  return m;
}
function HCP_cookieTxt_(m) { return Object.keys(m).map(function (k) { return k + '=' + m[k]; }).join('; '); }

/** → { estado, desde (Date|''), ejercicio, texto, html } */
function HCP_consultarSunat_(ruc, orden) {
  var base = { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': HCP_UA_, 'Accept-Language': 'es-PE,es;q=0.9' } };
  var r1 = UrlFetchApp.fetch(HCP_SUNAT_URL_ + 'srS01Alias', base), ck = HCP_cookies_(r1);
  var r2 = UrlFetchApp.fetch(HCP_SUNAT_URL_ + 'srS01Alias', { method: 'post', muteHttpExceptions: true, followRedirects: true,
    payload: { ruc: ruc, norden: String(orden).replace(/\D/g, ''), accion: 'consultar' },
    headers: { 'User-Agent': HCP_UA_, 'Referer': HCP_SUNAT_URL_ + 'srS01Alias', 'Cookie': HCP_cookieTxt_(ck) } });
  ck = HCP_cookies_(r2, ck);
  var t2 = r2.getContentText('ISO-8859-1');
  if (/Request Rejected/i.test(t2)) throw new Error('SUNAT rechazó la consulta (protección de su web); intente más tarde');
  var x = (t2.match(/detalle\.jsp\?x=\d+/) || [])[0];
  var html = t2;
  if (x) html = UrlFetchApp.fetch(HCP_SUNAT_URL_ + x, { muteHttpExceptions: true, headers: { 'User-Agent': HCP_UA_, 'Referer': HCP_SUNAT_URL_ + 'srS01Alias', 'Cookie': HCP_cookieTxt_(ck) } }).getContentText('ISO-8859-1');
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  var texto = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  var T = texto.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Respuesta real (01/12/2026): «AÑO 2026 · RUC · Apellidos y Nombres · Fecha de presentación: dd/mm/aaaa · Número de
  // operación · RENTA - 4ta CATEGORIA: AUTORIZADO · Medio de Presentación: Internet». La constancia por internet rige desde
  // el día SIGUIENTE a la presentación.
  var fp = (texto.match(/presentaci\S*\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || (texto.match(/\d{2}\/\d{2}\/\d{4}/) || [])[0];
  var desde = fp ? HCO_fechaTxt_(fp) : '';
  if (desde instanceof Date) desde = new Date(desde.getTime() + 86400000);
  var ej = (T.match(/(?:ANO|EJERCICIO)\W{0,30}(20\d\d)/) || [])[1] || (desde ? String(desde.getFullYear()) : '');
  var rucResp = (texto.match(/RUC\s*:?\s*(\d{11})/) || [])[1] || '';
  if (rucResp && rucResp !== ruc) return { estado: '⚠️ Ese N° de orden es de otro RUC (' + rucResp + ')', desde: '', ejercicio: '', texto: texto.slice(0, 400), html: html };
  var estado = /NO EXISTE INFORMACION/.test(T) ? '⚠️ N° de orden no encontrado en SUNAT' :
    /RECHAZ|IMPROCED|DENEG|NO PROCEDE|ANULAD/.test(T) ? '❌ Rechazada' :
    /APROBAD|AUTORIZAD|PROCEDENTE|ACEPTAD|OTORGAD|VIGENTE/.test(T) ? '✅ Autorizada' : '⏳ Por verificar (ver respuesta de SUNAT)';
  return { estado: estado, desde: desde, ejercicio: ej, texto: texto.replace(/^.*?Formulario 1609\s*/i, '').slice(0, 400), html: html };
}

function HCP_carpetaConstancias_(ss) {
  var padre = DriveApp.getFileById(ss.getId()).getParents();
  padre = padre.hasNext() ? padre.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName('Constancias suspensión 4ta');
  return it.hasNext() ? it.next() : padre.createFolder('Constancias suspensión 4ta');
}

/** Verifica en SUNAT las filas de 🛡 con N° de orden que aún no están confirmadas (o todas con todo=true). Escribe en su fila. */
function HCP_verificarSuspensiones_(ss, todo, limiteMs) {
  var h = ss.getSheetByName(HCO_HOJA.SUSP);
  if (!h || h.getLastRow() < 4) return { hechas: 0, pendientes: 0, texto: 'No hay filas en ' + HCO_HOJA.SUSP + '.' };
  var t0 = Date.now(), enc = h.getRange(3, 1, 1, h.getLastColumn()).getValues()[0].map(function (x) { return String(x).replace(/^✏️\s*/, ''); }), c = function (t) { return enc.indexOf(t) + 1; };
  var n = h.getLastRow() - 3, v = h.getRange(4, 1, n, enc.length).getValues();
  var carpeta = null, hechas = 0, pend = 0, res = { ok: 0, rech: 0, no: 0, otro: 0 };
  for (var i = 0; i < n; i++) {
    var ruc = String(v[i][c('RUC emisor') - 1] || '').replace(/\D/g, ''), orden = String(v[i][c('N° de orden (Form. 1609)') - 1] || '').replace(/\D/g, '');
    var est = String(v[i][c('Estado') - 1] || '');
    if (ruc.length !== 11 || !orden) continue;
    var hayOtra = /📝 otra solicitud: orden \d{4,11}(?! \()/.test(String(v[i][c('Nota') - 1] || ''));
    if (!todo && !hayOtra && /^(✅|❌)/.test(est) && v[i][c('Verificado el') - 1]) continue;   // ya confirmada (y sin otra solicitud por revisar)
    if (Date.now() - t0 > (limiteMs || 240000)) { pend++; continue; }
    try {
      var r = HCP_consultarSunat_(ruc, orden), fila = i + 4;
      // ✅ principal autorizada y hay «📝 otra solicitud» sin revisar: se consulta; si también está autorizada y es del MISMO
      // año, queda como principal la MÁS ANTIGUA (rige desde antes) y la otra en la Nota con su fecha y número
      if (/^✅/.test(r.estado)) {
        var notaA = String(v[i][c('Nota') - 1] || ''), pend2 = (notaA.match(/📝 otra solicitud: orden (\d{4,11})(?! \()/g) || []).map(function (x) { return x.replace(/\D/g, ''); });
        pend2.forEach(function (o2) {
          if (o2 === orden) return;
          var rb = HCP_consultarSunat_(ruc, o2), f = function (d) { return d instanceof Date ? Utilities.formatDate(d, 'America/Lima', 'dd/MM/yyyy') : '?'; };
          var etiqueta = /^✅/.test(rb.estado) ? 'autorizada, vigente desde ' + f(rb.desde) + (rb.ejercicio ? ', año ' + rb.ejercicio : '') : rb.estado.replace(/^\S+\s*/, '');
          if (/^✅/.test(rb.estado) && rb.ejercicio === r.ejercicio && rb.desde instanceof Date && r.desde instanceof Date && rb.desde < r.desde) {
            notaA = notaA.replace('📝 otra solicitud: orden ' + o2, '📝 otra solicitud: orden ' + orden + ' (autorizada, vigente desde ' + f(r.desde) + ')');
            h.getRange(fila, c('N° de orden (Form. 1609)')).setNumberFormat('@').setValue(o2);
            orden = o2; r = rb;
          } else notaA = notaA.replace('📝 otra solicitud: orden ' + o2, '📝 otra solicitud: orden ' + o2 + ' (' + etiqueta + ')');
        });
        if (pend2.length) h.getRange(fila, c('Nota')).setValue(notaA);
      }
      // ¿presentó el 1609 más de una vez? (Nota «📝 otra solicitud: orden N»): si la principal no está autorizada se
      // prueban las otras; si una está autorizada pasa a ser la principal y la anterior queda en la Nota
      if (!/^✅/.test(r.estado)) {
        var notaTxt = String(v[i][c('Nota') - 1] || ''), otras = (notaTxt.match(/otra solicitud: orden (\d{4,11})/g) || []).map(function (x) { return x.replace(/\D/g, ''); });
        for (var k = 0; k < otras.length; k++) {
          if (otras[k] === orden) continue;
          var r2 = HCP_consultarSunat_(ruc, otras[k]);
          if (/^✅/.test(r2.estado)) {
            h.getRange(fila, c('N° de orden (Form. 1609)')).setNumberFormat('@').setValue(otras[k]);
            h.getRange(fila, c('Nota')).setValue(notaTxt.replace('orden ' + otras[k], 'orden ' + orden + ' (' + r.estado.replace(/^\S+\s*/, '') + ')'));
            orden = otras[k]; r = r2; break;
          }
        }
      }
      h.getRange(fila, c('Estado')).setValue(r.estado);
      if (r.desde instanceof Date) h.getRange(fila, c('Vigente desde')).setValue(r.desde);
      if (r.ejercicio) h.getRange(fila, c('Ejercicio')).setValue(Number(r.ejercicio));
      h.getRange(fila, c('Verificado el')).setValue(new Date());
      h.getRange(fila, c('Fuente')).setValue('🤖 Consulta SUNAT').setNote(r.texto);
      if (!/no encontrado/.test(r.estado)) {
        carpeta = carpeta || HCP_carpetaConstancias_(ss);
        var nombre = ruc + ' · ' + (r.ejercicio || '') + ' · orden ' + orden + '.pdf';
        var viejos = carpeta.getFilesByName(nombre); while (viejos.hasNext()) viejos.next().setTrashed(true);
        var pdf = carpeta.createFile(Utilities.newBlob('<html><head><meta charset="utf-8"></head><body><p style="font:11px Arial;color:#555">Consulta SUNAT (Formulario 1609) · RUC ' + ruc +
          ' · N° de orden ' + orden + ' · consultado el ' + Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy HH:mm') + '</p>' +
          r.html.replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '') + '</body></html>', 'text/html', 'c.html').getAs('application/pdf').setName(nombre));
        h.getRange(fila, c('Constancia (PDF)')).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('📄 Constancia').setLinkUrl(pdf.getUrl()).build());
      }
      hechas++;
      if (/^✅/.test(r.estado)) res.ok++; else if (/^❌/.test(r.estado)) res.rech++; else if (/no encontrado/.test(r.estado)) res.no++; else res.otro++;
      Utilities.sleep(800);   // sin apurar a SUNAT
    } catch (e) { res.otro++; h.getRange(i + 4, c('Fuente')).setValue('⚠️ ' + String(e.message).slice(0, 80)); }
  }
  // 🔀 N° de orden cruzados (p. ej. una captura leída con las filas corridas): cada «no encontrado» se prueba con los
  // números de las OTRAS filas «no encontrado»; si SUNAT autoriza alguno, se corrige la fila (y queda en la Nota).
  try {
    var malas = [];
    var v2 = h.getRange(4, 1, n, enc.length).getValues();
    v2.forEach(function (r, i) {
      var o = String(r[c('N° de orden (Form. 1609)') - 1] || '').replace(/\D/g, ''), rr = String(r[c('RUC emisor') - 1] || '').replace(/\D/g, '');
      if (o && rr.length === 11 && /no encontrado/i.test(String(r[c('Estado') - 1]))) malas.push({ fila: i + 4, ruc: rr, orden: o, nota: String(r[c('Nota') - 1] || '') });
    });
    if (malas.length > 1 && malas.length <= 15) {
      malas.forEach(function (m) {
        if (Date.now() - t0 > (limiteMs || 240000)) return;
        for (var j = 0; j < malas.length; j++) {
          var o2 = malas[j].orden;
          if (o2 === m.orden || m.corregido) continue;
          var r3 = HCP_consultarSunat_(m.ruc, o2);
          if (/^✅/.test(r3.estado)) {
            h.getRange(m.fila, c('N° de orden (Form. 1609)')).setNumberFormat('@').setValue(o2);
            h.getRange(m.fila, c('Estado')).setValue(r3.estado);
            if (r3.desde instanceof Date) h.getRange(m.fila, c('Vigente desde')).setValue(r3.desde);
            h.getRange(m.fila, c('Verificado el')).setValue('');   // vacío: la próxima pasada la consulta otra vez y guarda su PDF
            h.getRange(m.fila, c('Nota')).setValue((m.nota ? m.nota + ' · ' : '') + '🔀 corregido: tenía el N° ' + m.orden + ' (era de otra fila)');
            h.getRange(m.fila, c('Fuente')).setValue('🤖 Consulta SUNAT').setNote(r3.texto);
            m.corregido = true; res.ok++; res.no--; res.corregidos = (res.corregidos || 0) + 1;
            break;
          }
          Utilities.sleep(500);
        }
      });
    }
    // los corregidos quedan sin «Verificado el»: otra pasada al minuto los consulta de nuevo, guarda su PDF y el año real
    if (res.corregidos) pend++;
  } catch (e) { console.warn('Cruce de N° de orden: ' + e.message); }
  try { var lim = HCP_limpiarCapturas_(ss, h); if (lim) res.limpias = lim; } catch (e) { console.warn('Limpiar capturas: ' + e.message); }
  try { REG_anotar_('Honorarios', 'suspensiones verificadas', Math.round((Date.now() - t0) / 1000), hechas + ' consultadas · ' + res.ok + ' autorizadas · ' + res.rech + ' rechazadas · ' + res.no + ' no encontradas'); } catch (e) {}
  return { hechas: hechas, pendientes: pend, texto: hechas + ' consultada(s) en SUNAT: ✅ ' + res.ok + ' autorizada(s) · ❌ ' + res.rech + ' rechazada(s) · ⚠️ ' + res.no +
    ' N° de orden no encontrado(s)' + (res.otro ? ' · ⏳ ' + res.otro + ' para revisar' : '') + (pend ? '\n⏭ Faltan ' + pend + ': vuelva a usar el menú.' : '') };
}

function HCP_menuVerificar() {
  HCP_asegurarDisparador_();
  var ss = SpreadsheetApp.getActiveSpreadsheet(), ui = SpreadsheetApp.getUi();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) { ui.alert('🔎 Suspensiones en SUNAT', 'Ya se está verificando o actualizando la lista. Intente en un minuto.', ui.ButtonSet.OK); return; }
  var r;
  try { r = HCP_verificarSuspensiones_(ss, false, 200000); } finally { lock.releaseLock(); }
  var extra = '';
  if (r.hechas && !r.pendientes) { try { HCO_conciliar_(ss); extra = '\n\n💸 Cuentas por pagar actualizada con estos resultados.'; } catch (e) { extra = '\n\nUse 💸 Actualizar cuentas por pagar para aplicar los resultados.'; } }
  ui.alert('🔎 Suspensiones en SUNAT', r.texto + extra, ui.ButtonSet.OK);
}

/* ============================================================ ⚡ automático al escribir un N° de orden */
// Disparador «al editar» (instalable, lo crea la hoja sola la primera vez que se usa un menú de 💸/🛡): si se escribe o pega
// un RUC o N° de orden en 🛡 Suspensiones, al minuto se consulta SUNAT y se rehace 💸 Cuentas por pagar. Se apaga con
// Config «Verificar suspensiones en SUNAT» = NO.

function HCP_asegurarDisparador_() {
  try {
    var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'HCP_alEditar'; });
    if (!ya) ScriptApp.newTrigger('HCP_alEditar').forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet()).onEdit().create();
  } catch (e) { console.warn('Disparador al editar: ' + e.message); }
}

function HCP_alEditar(e) {
  try {
    var h = e && e.range && e.range.getSheet();
    if (h && h.getName() === HCO_HOJA.CONC && e.range.getLastRow() >= 4) { HCP_efectivoEditado_(e); return; }   // 💵 Efectivo / 🔗 Sustento
    if (!h || h.getName() !== HCO_HOJA.SUSP || e.range.getLastRow() < 4) return;
    var c1 = e.range.getColumn(), c2 = e.range.getLastColumn();
    if (c2 < 1 || c1 > 3) return;   // solo RUC (A) o N° de orden (C)
    if (/^NO/i.test(HCP_param_(e.source, 'Verificar suspensiones en SUNAT', 'SI', ''))) return;
    var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'HCP_verificarSolo'; });
    if (!ya) ScriptApp.newTrigger('HCP_verificarSolo').timeBased().after(60 * 1000).create();
    e.source.toast('Se consultará en SUNAT en 1 minuto y se actualizará 💸 Cuentas por pagar.', '🔎 Suspensión', 6);
  } catch (x) { console.warn('Al editar: ' + x.message); }
}

function HCP_verificarSolo__reg() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'HCP_verificarSolo') ScriptApp.deleteTrigger(t); });
  var ss = SpreadsheetApp.getActiveSpreadsheet(), lock = LockService.getScriptLock();
  // hoja ocupada (otra pasada o una actualización): se reintenta en 2 minutos en vez de fallar (pasó el 01/12/2026)
  if (!lock.tryLock(5000)) { ScriptApp.newTrigger('HCP_verificarSolo').timeBased().after(2 * 60 * 1000).create(); return; }
  try {
    var r = HCP_verificarSuspensiones_(ss, false, 200000);
    // ¿faltan? otra pasada al minuto (las cuentas por pagar se rehacen UNA vez, al terminar todas)
    if (r.pendientes) { ScriptApp.newTrigger('HCP_verificarSolo').timeBased().after(60 * 1000).create(); return; }
    if (r.hechas || PropertiesService.getScriptProperties().getProperty('HCP_CONCILIAR_PENDIENTE')) {
      try { HCO_conciliar_(ss); PropertiesService.getScriptProperties().deleteProperty('HCP_CONCILIAR_PENDIENTE'); }
      catch (e) { PropertiesService.getScriptProperties().setProperty('HCP_CONCILIAR_PENDIENTE', '1'); throw e; }
    }
  } finally { lock.releaseLock(); }
}

/* ============================================================ ➕ ventana «Agregar a Suspensiones» */
// Dos formas de agregar filas a 🛡 sin escribir a mano:
//   🔍 buscar un emisor de la base de recibos (por RUC o nombre), aunque no esté en la lista (recibos ≤ S/ 1,500, otro año…)
//   📷 subir fotos / PDF de constancias: se leen con el lector de texto de Google Drive (OCR) → RUC y N° de orden.
// Al agregar, se programa la consulta a SUNAT al minuto (igual que al escribir a mano).

function HCP_menuAgregar() {
  HCP_asegurarDisparador_();
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('AgregarSuspension').setTitle('🛡 Agregar a Suspensiones'));
}

/** Emisores de la pestaña Recibos que coinciden con q (RUC o parte del nombre). */
function HCP_buscarEmisores(q) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), h = ss.getSheetByName(HON_HOJA.RECIBOS);
  if (!h || h.getLastRow() < 4) return [];
  var enc = h.getRange(3, 1, 1, h.getLastColumn()).getValues()[0].map(String);
  var iR = enc.indexOf('RUC emisor'), iN = enc.findIndex(function (t) { return /^Emisor/.test(t); }), iB = enc.indexOf('Renta bruta'), iF = enc.indexOf('Fecha emisión');
  var v = h.getRange(4, 1, h.getLastRow() - 3, enc.length).getValues(), g = {};
  v.forEach(function (r) {
    var ruc = String(r[iR] || '').replace(/\D/g, ''); if (ruc.length !== 11) return;
    var x = g[ruc] = g[ruc] || { ruc: ruc, nombre: String(r[iN] || ''), n: 0, bruta: 0, ult: '' };
    x.n++; x.bruta += HCP_num_(r[iB]);
    if (r[iF] instanceof Date && (!x.ult || r[iF] > x.ult)) x.ult = r[iF];
  });
  var ya = HCP_leerSuspensiones_(ss).mapa, anio = new Date().getFullYear();
  var t = HCO_norm_(q), digitos = String(q || '').replace(/\D/g, '');
  return Object.keys(g).map(function (k) { return g[k]; }).filter(function (x) {
    if (!t) return true;
    return (digitos.length >= 3 && x.ruc.indexOf(digitos) >= 0) || HCO_norm_(x.nombre).indexOf(t) >= 0;
  }).sort(function (a, b) { return b.bruta - a.bruta; }).slice(0, 40).map(function (x) {
    var s = ya[x.ruc + '|' + anio];
    return { ruc: x.ruc, nombre: x.nombre, n: x.n, bruta: Math.round(x.bruta * 100) / 100, ult: x.ult ? Utilities.formatDate(x.ult, 'America/Lima', 'dd/MM/yyyy') : '',
      enLista: !!s, orden: s ? s.orden : '', estado: s ? s.estado : '' };
  });
}

/** 📷 Lee una foto o PDF de constancia con el OCR de Google Drive. → { ruc, nombre, orden, anio, foto (url), texto } */
function HCP_leerConstancia(nombre, mime, base64) {
  var r = HCP_leerConstancia_(nombre, mime, base64);
  // lo que ya está en 🛡: se avisa «✅ ya está» con su N° (no «falta un dato»)
  try {
    var ya = HCP_leerSuspensiones_(SpreadsheetApp.getActiveSpreadsheet()).filas, porRuc = {};
    ya.forEach(function (x) { if (!porRuc[x.ruc] || x.anio > porRuc[x.ruc].anio) porRuc[x.ruc] = x; });
    (r.items || []).forEach(function (it) {
      var x = porRuc[it.ruc];
      if (!x) return;
      it.enLista = x.estado + (x.orden ? ' · orden ' + x.orden : '');
      if (!it.orden && x.orden && /^✅/.test(x.estado)) it.orden = x.orden;   // un N° «no encontrado» no se vuelve a proponer
      if (!it.nombre) it.nombre = x.nombre;
    });
  } catch (e) {}
  return r;
}

function HCP_leerConstancia_(nombre, mime, base64) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, nombre || 'constancia');
  if (/\.(xlsx|xls|csv|ods)$/i.test(nombre || '') || /sheet|excel|csv|opendocument\.spreadsheet/i.test(mime || '')) return HCP_leerExcel_(blob, nombre, mime);
  // 🤖 con clave de Gemini: la IA lee la imagen / PDF entendiendo cada FILA (como una persona). Sin clave o si falla: OCR.
  if (HCP_geminiKey_()) {
    try {
      var ia = HCP_leerConGemini_(blob, mime);
      if (ia && ia.length) {
        var f0 = HCP_carpetaConstancias_(ss).createFile(blob.copyBlob().setName('📷 ' + (nombre || 'constancia')));
        ia.forEach(function (x) { x.foto = f0.getUrl(); });
        return { items: ia, texto: ia.length + ' fila(s) leídas con IA (Gemini)' };
      }
    } catch (e) { console.warn('Gemini: ' + e.message); }
  }
  var carpeta = HCP_carpetaConstancias_(ss);
  var foto = carpeta.createFile(blob.copyBlob().setName('📷 ' + (nombre || 'constancia')));
  // subir como Documento de Google con OCR (texto de la imagen / PDF), leerlo como texto y borrarlo
  var limite = '----hcp' + Date.now(), meta = JSON.stringify({ name: 'ocr-temporal', mimeType: 'application/vnd.google-apps.document' });
  var cuerpo = Utilities.newBlob('--' + limite + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + limite + '\r\nContent-Type: ' + mime + '\r\n\r\n').getBytes()
    .concat(blob.getBytes()).concat(Utilities.newBlob('\r\n--' + limite + '--').getBytes());
  var tok = ScriptApp.getOAuthToken();
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=es', { method: 'post',
    contentType: 'multipart/related; boundary=' + limite, payload: cuerpo, headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('No se pudo leer el archivo (Drive OCR HTTP ' + r.getResponseCode() + ')');
  var id = JSON.parse(r.getContentText()).id, texto = '';
  try {
    texto = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + tok } }).getContentText();
  } finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
  var plano = texto.replace(/\s+/g, ' ');
  var ruc = (plano.match(/\b(1[05]\d{9})\b/) || [])[1] || (plano.match(/\b(\d{11})\b/) || [])[1] || '';
  var orden = (plano.match(/(?:operaci|orden)\S*\s*(?:N[°ºo.]*\s*)?:?\s*(\d{6,11})/i) || [])[1] || '';
  if (!orden) { var nums = (plano.match(/\b\d{7,10}\b/g) || []).filter(function (x) { return x !== ruc && !/^20\d\d$/.test(x); }); orden = nums[0] || ''; }
  var nom = ((plano.match(/[Aa]pellidos y [Nn]ombres\s*:?\s*([A-ZÁÉÍÓÚÑ ]{5,80})/) || [])[1] || '').replace(/\s+[A-ZÁÉÍÓÚÑ]$/, '');
  var anio = (plano.match(/(?:A[ÑN]O|EJERCICIO)\D{0,10}(20\d\d)/i) || [])[1] || '';
  // 📋 Captura de una TABLA (varias personas, p. ej. su Excel en pantalla): una fila por RUC. Primero renglón por renglón
  // (RUC + el/los N° de 7 a 10 dígitos de ese renglón; un 2.º número = otra solicitud); si el lector de texto separó las
  // columnas, se emparejan en orden la lista de RUC con la de números (solo si salen la misma cantidad).
  var rucsTodos = plano.match(/\b1[05]\d{9}\b/g) || [];
  if (rucsTodos.length > 1) {
    var items = [], vistos = {};
    texto.split(/\r?\n/).forEach(function (lin) {
      var rr = (lin.match(/\b1[05]\d{9}\b/) || [])[0];
      if (!rr) return;
      var nums = (lin.replace(rr, ' ').match(/\b\d{7,10}\b/g) || []);
      (nums.length ? nums : ['']).forEach(function (o) {
        if (vistos[rr + '|' + o]) return; vistos[rr + '|' + o] = 1;
        items.push({ ruc: rr, orden: o, nombre: ((lin.replace(rr, '').match(/[A-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ]{2,})+/) || [])[0] || ''), anio: '', foto: foto.getUrl() });
      });
    });
    // ⚠️ Si el lector de texto separó las columnas (RUC en un bloque y números en otro), NO se emparejan en orden: el
    // 01/12/2026 eso corrió los números una fila. Quedan los RUC sin N° para completar a mano (o subir el Excel).
    var conOrden = items.filter(function (x) { return x.orden; }).length;
    if (conOrden < rucsTodos.length / 2) {
      items = rucsTodos.filter(function (rr, k, a) { return a.indexOf(rr) === k; }).map(function (rr) { return { ruc: rr, orden: '', nombre: '', anio: '', foto: foto.getUrl() }; });
      return { items: items, texto: items.length + ' RUC leídos, pero no pude unir cada RUC con su número: complételos o suba el Excel (es más exacto)' };
    }
    if (items.length > 1) return { items: items, texto: items.length + ' fila(s) leídas de la captura' };
  }
  return { items: [{ ruc: ruc, nombre: nom.trim(), orden: orden, anio: anio, foto: foto.getUrl() }], texto: plano.slice(0, 300) };
}

/** 📊 Excel / CSV con la base de suspensiones: cada fila con un RUC (11 dígitos) y un N° de orden. Se convierte a hoja de
 * Google solo para leerla (y se borra). Busca las columnas por su título (RUC / orden / operación / nombre); si no hay
 * títulos claros, toma en cada fila el RUC y el primer otro número de 6 a 11 dígitos. */
function HCP_leerExcel_(blob, nombre, mime) {
  var tok = ScriptApp.getOAuthToken(), limite = '----hcx' + Date.now();
  var meta = JSON.stringify({ name: 'excel-temporal', mimeType: 'application/vnd.google-apps.spreadsheet' });
  var tipo = /\.csv$/i.test(nombre || '') ? 'text/csv' : (mime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  var cuerpo = Utilities.newBlob('--' + limite + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + limite + '\r\nContent-Type: ' + tipo + '\r\n\r\n').getBytes()
    .concat(blob.getBytes()).concat(Utilities.newBlob('\r\n--' + limite + '--').getBytes());
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'post',
    contentType: 'multipart/related; boundary=' + limite, payload: cuerpo, headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('No se pudo abrir el Excel (HTTP ' + r.getResponseCode() + ')');
  var id = JSON.parse(r.getContentText()).id, items = [], vistos = {};
  try {
    SpreadsheetApp.openById(id).getSheets().forEach(function (h) {
      if (h.getLastRow() < 1) return;
      var v = h.getDataRange().getDisplayValues(), iR = -1, iO = -1, iN = -1, desde = 0;
      for (var f = 0; f < Math.min(v.length, 10) && iR < 0; f++) {
        v[f].forEach(function (t, k) {
          var n = HCO_norm_(t);
          if (iR < 0 && /\bruc\b/.test(n)) iR = k;
          else if (iO < 0 && /orden|operaci|suspens|constancia|n de form|1609/.test(n)) iO = k;
          else if (iN < 0 && /nombre|razon|emisor|apellido|proveedor/.test(n)) iN = k;
        });
        if (iR >= 0) desde = f + 1;
      }
      for (var i = desde; i < v.length; i++) {
        var fila = v[i], ruc = '', orden = '';
        // el emisor es persona natural (RUC 10…): si la columna RUC trae el de la empresa (20…), se busca el 10… de la fila
        var onces = fila.map(function (x) { return String(x).replace(/\D/g, ''); }).filter(function (x) { return x.length === 11; });
        if (iR >= 0) ruc = String(fila[iR] || '').replace(/\D/g, '');
        if (ruc.length !== 11 || !/^1/.test(ruc)) ruc = onces.filter(function (x) { return /^1/.test(x); })[0] || (ruc.length === 11 ? ruc : onces[0] || '');
        if (ruc.length !== 11) continue;
        if (iO >= 0) orden = String(fila[iO] || '').replace(/\D/g, '');
        if (!orden) orden = fila.map(function (x) { return String(x).replace(/[\s.,]/g, ''); }).filter(function (x) { return /^\d{6,10}$/.test(x); })[0] || '';
        var k = ruc + '|' + orden;
        if (vistos[k]) continue;
        vistos[k] = true;
        items.push({ ruc: ruc, orden: orden, nombre: iN >= 0 ? String(fila[iN] || '').trim() : '', anio: '' });
      }
    });
  } finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
  if (!items.length) throw new Error('No encontré filas con RUC (11 dígitos) en ' + nombre + '.');
  return { items: items, texto: items.length + ' fila(s) leídas del Excel' };
}

/** Agrega (o completa) filas en 🛡: [{ruc, orden, foto}] y programa la consulta a SUNAT al minuto. */
function HCP_agregarSuspensiones(lista) {
  // 🔒 espera a que termine cualquier verificación o reordenamiento de la lista (el 01/12/2026 dos procesos escribiendo a la
  // vez dejaron un N° de orden en la fila de otra persona)
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) throw new Error('La lista se está actualizando; intente de nuevo en un minuto.');
  try { return HCP_agregarSuspensionesSeguro_(lista); } finally { lock.releaseLock(); }
}

function HCP_agregarSuspensionesSeguro_(lista) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), h = ss.getSheetByName(HCO_HOJA.SUSP);
  if (!h) { HCO_conciliar_(ss); h = ss.getSheetByName(HCO_HOJA.SUSP); }
  var enc = h.getRange(3, 1, 1, h.getLastColumn()).getValues()[0].map(function (x) { return String(x).replace(/^✏️\s*/, ''); });
  var cR = enc.indexOf('RUC emisor') + 1, cO = enc.indexOf('N° de orden (Form. 1609)') + 1, cN = enc.indexOf('Nota') + 1, cE = enc.indexOf('Emisor') + 1;
  var n = Math.max(h.getLastRow() - 3, 0), v = n ? h.getRange(4, 1, n, enc.length).getValues() : [];
  var hechos = 0, nuevos = 0;
  (lista || []).forEach(function (x) {
    var ruc = String(x.ruc || '').replace(/\D/g, ''), orden = String(x.orden || '').replace(/\D/g, '');
    if (ruc.length !== 11) return;
    var fila = -1;
    for (var i = 0; i < v.length; i++) if (String(v[i][cR - 1]).replace(/\D/g, '') === ruc) { fila = i + 4; break; }
    if (fila < 0) {   // primera fila sin RUC (las amarillas de abajo)
      for (var j = 0; j < v.length; j++) if (!String(v[j][cR - 1]).trim()) { fila = j + 4; break; }
      if (fila < 0) fila = 4 + v.length;
      if (fila - 4 < v.length) v[fila - 4][cR - 1] = ruc; else v.push(enc.map(function (_, k) { return k === cR - 1 ? ruc : ''; }));
      h.getRange(fila, cR).setNumberFormat('@').setValue(ruc);
      if (x.nombre) h.getRange(fila, cE).setValue(x.nombre);
      nuevos++;
    }
    // mismo RUC: no se duplica la fila. Si ya tenía OTRO N° de orden (presentó el 1609 más de una vez), se conserva el que
    // estaba y el nuevo queda en la Nota («📝 otra solicitud: orden N»): al verificar, si el principal no está autorizado,
    // se prueba también ese y se queda el que SUNAT autorice.
    var previo = String(h.getRange(fila, cO).getValue() || '').replace(/\D/g, '');
    var cEst = enc.indexOf('Estado') + 1, estPrev = String(h.getRange(fila, cEst).getValue() || '');
    if (orden && !previo) h.getRange(fila, cO).setNumberFormat('@').setValue(orden);
    else if (orden && previo !== orden && !/^✅/.test(estPrev)) {
      // el anterior NO está autorizado (no encontrado, rechazado, sin verificar): se reemplaza y queda anotado
      var notaR = String(h.getRange(fila, cN).getDisplayValue() || '');
      h.getRange(fila, cO).setNumberFormat('@').setValue(orden);
      h.getRange(fila, cEst).setValue('⏳ Por verificar');
      h.getRange(fila, enc.indexOf('Verificado el') + 1).setValue('');
      h.getRange(fila, cN).setValue((notaR ? notaR + ' · ' : '') + '↩️ reemplazado: orden ' + previo + ' (' + (estPrev.replace(/^\S+\s*/, '') || 'sin verificar') + ')');
    } else if (orden && previo !== orden) {
      var nota = String(h.getRange(fila, cN).getDisplayValue() || '');
      if (nota.indexOf('orden ' + orden) < 0) h.getRange(fila, cN).setValue((nota ? nota + ' · ' : '') + '📝 otra solicitud: orden ' + orden);
    }
    if (x.foto) h.getRange(fila, cN).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('📷 constancia subida').setLinkUrl(x.foto).build());
    hechos++;
  });
  if (hechos && !/^NO/i.test(HCP_param_(ss, 'Verificar suspensiones en SUNAT', 'SI', ''))) {
    var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'HCP_verificarSolo'; });
    if (!ya) ScriptApp.newTrigger('HCP_verificarSolo').timeBased().after(60 * 1000).create();
  }
  return hechos + ' fila(s) en ' + HCO_HOJA.SUSP + ' (' + nuevos + ' nueva(s)). En 1 minuto se consultan en SUNAT y se actualiza 💸 Cuentas por pagar.';
}

/** Ejecuta fn con el candado del proyecto, esperando hasta 2 min a que termine otro proceso (no dos escrituras a la vez). */
function HCP_conLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) throw new Error('Otro proceso está actualizando la hoja; intente de nuevo en un minuto.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** 🔁 Vuelve a consultar en SUNAT TODAS las filas con N° de orden (también las ✅), p. ej. para revisar que cada N° sea de su RUC. */
function HCP_menuReverificar() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), ui = SpreadsheetApp.getUi();
  var r = HCP_conLock_(function () { return HCP_verificarSuspensiones_(ss, true, 280000); });
  ui.alert('🔁 Volver a verificar todas', r.texto + (r.pendientes ? '' : '\n\nUse 💸 Actualizar cuentas por pagar para aplicar los resultados.'), ui.ButtonSet.OK);
}

/* ============================================================ 🤖 lectura con IA (Gemini) */
// Clave en Propiedades del script (HON_GEMINI_KEY, menú 🔑), nunca en celdas ni en el código. Puede ser la misma clave de
// Gemini que usan Vouchers o Cobranzas.

var HCP_MODELOS_GEMINI_ = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

function HCP_geminiKey_() {
  try { if (typeof EMP_iaSync_ === 'function') EMP_iaSync_(); } catch (e) {}   // 🔑 la de la ventanita «🔑 Claves de IA» (todas las hojas)
  return PropertiesService.getScriptProperties().getProperty('HON_GEMINI_KEY') || '';
}

function HCP_guardarGemini() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('🔑 Clave de Gemini (lectura de capturas con IA)', 'Pegue su clave de Gemini (la misma que usa en Vouchers o Cobranzas sirve). Se guarda oculta en el proyecto, no en la hoja. Vacío = borrarla.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var k = r.getResponseText().trim(), props = PropertiesService.getScriptProperties();
  if (!k) { props.deleteProperty('HON_GEMINI_KEY'); ui.alert('Clave borrada: las capturas se leerán con el lector de texto de Drive.'); return; }
  props.setProperty('HON_GEMINI_KEY', k);
  try { if (typeof EMP_iaCambioLocal_ === 'function') EMP_iaCambioLocal_('HON_GEMINI_KEY'); } catch (e) {}   // 🔑 pasa a la ventanita central
  // prueba corta
  var ok = false, det = '';
  for (var i = 0; i < HCP_MODELOS_GEMINI_.length && !ok; i++) {
    var resp = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + HCP_MODELOS_GEMINI_[i] + ':generateContent?key=' + encodeURIComponent(k),
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ contents: [{ parts: [{ text: 'Responde solo: ok' }] }] }) });
    ok = resp.getResponseCode() === 200; det = 'HTTP ' + resp.getResponseCode();
  }
  ui.alert(ok ? '✅ Clave guardada y probada: las capturas, fotos y PDF se leerán con IA.' : '⚠️ Clave guardada, pero Gemini respondió ' + det + '. Revise la clave.');
}

/** → [{ruc, nombre, orden, anio, fecha}] (una fila por número; si una persona tiene 2 números, dos filas) */
function HCP_leerConGemini_(blob, mime) {
  var prompt = 'Eres un asistente contable en Perú. La imagen o PDF es una constancia o una TABLA de constancias de suspensión de ' +
    'retenciones de 4ta categoría (Formulario 1609) de SUNAT. Extrae CADA persona con: ruc (11 dígitos, de persona natural, empieza con 10, 15 o 17), ' +
    'nombre (apellidos y nombres), orden (el número de suspensión / número de orden / número de operación del Formulario 1609, de 6 a 10 dígitos), ' +
    'orden2 (si en la MISMA fila hay un segundo número de suspensión, si no vacío) y fecha (dd/mm/aaaa si aparece). ' +
    'Lee fila por fila: cada número va con el RUC de SU MISMA fila. Ignora columnas de numeración correlativa (1, 2, 3…), fechas y textos como «OJO». ' +
    'No inventes nada: si un dato no se ve con claridad, déjalo vacío. ' +
    'Responde SOLO JSON: {"filas":[{"ruc":"","nombre":"","orden":"","orden2":"","fecha":""}]}';
  var payload = JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime || 'image/png', data: Utilities.base64Encode(blob.getBytes()) } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 16384 } });
  var key = HCP_geminiKey_(), ultimo = '';
  for (var i = 0; i < HCP_MODELOS_GEMINI_.length; i++) {
    var resp = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + HCP_MODELOS_GEMINI_[i] + ':generateContent?key=' + encodeURIComponent(key),
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: payload });
    var code = resp.getResponseCode();
    if (code !== 200) { ultimo = 'HTTP ' + code; continue; }   // saturado / sin cupo / modelo no disponible: el siguiente
    var j = JSON.parse(resp.getContentText()), txt = '';
    try { txt = j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join(''); } catch (e) {}
    txt = String(txt).replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    var datos = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    var out = [];
    (datos.filas || []).forEach(function (f) {
      var ruc = String(f.ruc || '').replace(/\D/g, '');
      if (ruc.length !== 11) return;
      var anio = (String(f.fecha || '').match(/(20\d\d|\d\d)$/) || [])[1] || '';
      if (anio.length === 2) anio = '20' + anio;
      [f.orden, f.orden2].forEach(function (o, k) {
        o = String(o || '').replace(/\D/g, '');
        if (k && !o) return;
        out.push({ ruc: ruc, nombre: String(f.nombre || '').trim(), orden: o, anio: anio, fecha: String(f.fecha || '') });
      });
    });
    return out;
  }
  throw new Error('Gemini no respondió (' + ultimo + ')');
}

/** 🧹 Las capturas / fotos subidas solo sirven para leer los números: en cada fila ✅ con su 📄 Constancia de SUNAT se quita
 * «📷 constancia subida» de la Nota, y el archivo que ya no está enlazado en ninguna fila va a la papelera de Drive
 * (se puede recuperar 30 días). Solo toca archivos «📷 …» de la carpeta «Constancias suspensión 4ta» que hizo la hoja. */
function HCP_limpiarCapturas_(ss, h) {
  h = h || ss.getSheetByName(HCO_HOJA.SUSP);
  if (!h || h.getLastRow() < 4) return 0;
  var enc = h.getRange(3, 1, 1, h.getLastColumn()).getValues()[0].map(function (x) { return String(x).replace(/^✏️\s*/, ''); });
  var cN = enc.indexOf('Nota') + 1, cE = enc.indexOf('Estado') + 1, cC = enc.indexOf('Constancia (PDF)') + 1, n = h.getLastRow() - 3;
  var rt = h.getRange(4, cN, n, 1).getRichTextValues(), est = h.getRange(4, cE, n, 1).getValues(), con = h.getRange(4, cC, n, 1).getRichTextValues();
  var usados = {}, quitados = 0;
  rt.forEach(function (c, i) {
    var url = c[0].getLinkUrl() || '', txt = c[0].getText();
    if (!url || !/constancia subida/.test(txt)) return;
    var listo = /^✅/.test(String(est[i][0])) && con[i][0].getLinkUrl();
    if (!listo) { usados[url] = 1; return; }
    var resto = txt.replace(/📷\s*constancia subida\s*(·\s*)?/, '').trim();
    h.getRange(4 + i, cN).setValue(resto);
    quitados++;
  });
  if (!quitados) return 0;
  var it = HCP_carpetaConstancias_(ss).getFiles(), borrados = 0;
  while (it.hasNext()) {
    var f = it.next();
    if (!/^📷 /.test(f.getName()) || usados[f.getUrl()]) continue;
    if (Object.keys(usados).some(function (u) { return u.indexOf(f.getId()) >= 0; })) continue;
    f.setTrashed(true); borrados++;
  }
  return quitados + ' nota(s) limpias · ' + borrados + ' captura(s) a la papelera';
}
