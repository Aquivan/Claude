/**
 * 🏦 Bancos · Grupo — 🏢 Empresas extra: personas o empresas que NO están en la lista del grupo (p. ej. la cuenta de
 * detracciones de una persona) pero cuyos estados de cuenta se suben aquí.
 *
 * La hoja anota sola, con el RUC vacío, cada TITULAR que leyó y no pudo asignar (ni por RUC, nombre, cuenta, cuenta BN
 * de Detracciones ni la IA). Usted solo escribe el RUC en la celda amarilla (o borra la fila si no es del grupo).
 * Desde la siguiente puesta al día (🔄 Rehacer pestañas, el vigilante cada 15 min o la vuelta del robot) esa persona
 * cuenta como una empresa más: sus estados de cuenta se asignan solos (por el titular, sin releer) y se ordenan a
 * su carpeta. Quitarla: borrar su fila. Nada sale de la hoja (el repositorio público no la ve).
 */
var BK_EXTRA_ = { HOJA: '🏢 Empresas extra', F0: 3 };   // fila 1: título · 2: encabezados · 3…: datos

function BK_extraHoja_(crear) {
  var ss = BK_ss_(), h = ss.getSheetByName(BK_EXTRA_.HOJA);
  if (h || !crear) return h;
  h = ss.insertSheet(BK_EXTRA_.HOJA);
  BK_combinar_(h, h.getRange(1, 1, 1, 3)).setValue('🏢 Empresas extra — personas o empresas que no están en la lista del grupo. Escriba el RUC en amarillo; para quitar una, borre su fila.')
    .setBackground(BK_.C.titulo).setFontColor('#fff').setFontWeight('bold').setWrap(true);
  h.setRowHeight(1, 40);
  h.getRange(2, 1, 1, 3).setValues([['RUC (11 dígitos)', 'Nombre (como sale en el estado de cuenta)', 'Nota']]).setFontWeight('bold').setBackground(BK_.C.claro);
  h.getRange('A3:A500').setNumberFormat('@');
  h.setColumnWidth(1, 140); h.setColumnWidth(2, 380); h.setColumnWidth(3, 520);
  h.setFrozenRows(2);
  return h;
}

/** [{ruc, nombre, fila}] de las filas escritas (con o sin RUC). */
function BK_extraFilas_() {
  var h = BK_extraHoja_(false);
  if (!h || h.getLastRow() < BK_EXTRA_.F0) return [];
  return h.getRange(BK_EXTRA_.F0, 1, h.getLastRow() - BK_EXTRA_.F0 + 1, 2).getValues().map(function (f, i) {
    return { ruc: String(f[0]).replace(/\D/g, ''), nombre: String(f[1] || '').trim(), fila: BK_EXTRA_.F0 + i };
  }).filter(function (x) { return x.ruc || x.nombre; });
}

/** Las que ya tienen RUC válido: se suman a la lista de empresas (BK_empresas_). */
function BK_extra_() {
  try {
    return BK_extraFilas_().filter(function (x) { return x.ruc.length === 11 && x.nombre; }).map(function (x) { return { ruc: x.ruc, nombre: x.nombre, activo: true, extra: true }; });
  } catch (e) { return []; }
}

/** Palabras del nombre, sin «S.A.C.», «D.LEG. 940»… (para comparar titulares en cualquier orden). */
function BK_palabras_(s) {
  return BK_plano_(String(s || '').replace(/\bD\.?\s?LEG\.?.*$/i, '')).split(' ').filter(function (w) { return w.length > 1; });
}

/** Empresa (de la lista o extra) cuyo nombre son las mismas palabras que el titular, en cualquier orden. */
function BK_empresaPorTitular_(titular) {
  var t = BK_palabras_(titular);
  if (t.length < 2) return null;
  var hallados = BK_empresas_().filter(function (e) {
    var n = BK_palabras_(e.nombre);
    if (n.length < 2) return false;
    var dentro = function (a, b) { return a.every(function (w) { return b.indexOf(w) >= 0; }); };
    return dentro(n, t) || dentro(t, n);
  });
  return hallados.length === 1 ? hallados[0] : null;   // dos posibles: no se adivina
}

/** Anota, con el RUC vacío, los titulares que quedaron sin empresa (una vez cada uno). Devuelve cuántos agregó. */
function BK_extraSugerir_() {
  try {
    var tit = {};
    BK_arch_().forEach(function (a) { if (!a.empresa_ruc && a.estado !== 'otro_doc' && a.estado !== 'error' && a.titular) tit[BK_palabras_(a.titular).sort().join(' ')] = a; });
    var claves = Object.keys(tit).filter(function (k) { return k; });
    if (!claves.length) return 0;
    var hay = {};
    BK_extraFilas_().forEach(function (x) { hay[BK_palabras_(x.nombre).sort().join(' ')] = 1; });
    var nuevos = claves.filter(function (k) { return !hay[k]; }).map(function (k) {
      var a = tit[k];
      return ['', a.titular, '⬅ Escriba el RUC (o borre esta fila si no es del grupo). Visto en: ' + BK_nombreBanco_(a.banco) + (a.cuenta ? ' · cuenta ' + a.cuenta : '') + ' · ' + BK_ahora_()];
    });
    if (!nuevos.length) return 0;
    var h = BK_extraHoja_(true), f = Math.max(h.getLastRow() + 1, BK_EXTRA_.F0);
    h.getRange(f, 1, nuevos.length, 3).setValues(nuevos);
    h.getRange(f, 1, nuevos.length, 1).setBackground('#fffbe6');
    BK_log_('🏢 Titular sin empresa', nuevos.length + ' titular(es) anotado(s) en «' + BK_EXTRA_.HOJA + '»: escriba su RUC para que cuenten como empresa');
    return nuevos.length;
  } catch (e) { console.warn('extra sugerir: ' + e.message); return 0; }
}

/** ¿Cambió la pestaña desde la última puesta al día? (el vigilante rehace las pestañas si cambió). */
function BK_extraHuella_() {
  var s = JSON.stringify(BK_extra_().map(function (x) { return x.ruc + '|' + x.nombre; }).sort());
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s));
}
