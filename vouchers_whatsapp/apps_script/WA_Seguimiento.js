/**
 * 📲 Vouchers por WhatsApp — avisos por tanda y resultado (cada minuto).
 *
 *   1. Acuse: cuando un número deja de mandar archivos por 30 s, UN mensaje
 *      con cuántos llegaron (y cuáles fallaron).
 *   2. Resultado: cuando el sistema de Vouchers ya sacó los archivos de la
 *      carpeta de Entrada, se buscan sus filas (columna "Archivo Original")
 *      y se manda UN mensaje con banco, monto y operación de cada uno.
 * Columna "Avisado" de Recibidos: '' → 'acuse' → 'resultado'.
 */

var WA_ESPERA_TANDA_MS_ = 30 * 1000;
var WA_MAX_COLA_MS_ = 45 * 60 * 1000;
var WA_MAX_SEGUIR_MS_ = 24 * 60 * 60 * 1000; // un "⏳ Revisar" se sigue mirando hasta 24 h

function WA_cadaMinuto() {
  try { WA_cadaMinutoCuerpo_(); } catch (e) { WA_anotarFallo_('revisión de cada minuto', e); }
}

function WA_cadaMinutoCuerpo_() {
  var props = WA_props_().getProperties(), ahora = Date.now();
  try { WA_greCadaMinuto_(props); } catch (e) { console.error('Guías: ' + e.message); }   // 🚚 WA_Gre.js
  try { WA_autoprueba_(props); } catch (e) { console.error('Autoprueba: ' + e.message); }   // 🩺 prueba sola «procesar al instante»
  var tandas = Object.keys(props).filter(function (k) { return k.indexOf('WA_TANDA_') === 0 && ahora - Number(props[k]) >= WA_ESPERA_TANDA_MS_; });
  var hayCola = props.WA_HAY_COLA === '1';
  if (props.WA_HAY_IA === '1') {
    try { WA_buscarRespuestasIA_(props); } catch (e) { console.error('Respuestas IA: ' + e.message); }
    if (!Object.keys(WA_props_().getProperties()).some(function (k) { return k.indexOf('WA_IAP_') === 0; })) WA_props_().setProperty('WA_HAY_IA', '0');
  }
  if (props.WA_HAY_PROC === '1') { try { WA_seguirProcesar_(props); } catch (e) { console.error('Procesar documento: ' + e.message); } }
  var hayPreg = Object.keys(props).some(function (k) { return k.indexOf('WA_PREG_') === 0 || k.indexOf('WA_MP_') === 0; });
  var procesar = props.WA_PROCESAR_PEND === '1';
  if (!tandas.length && !hayCola && !hayPreg && !procesar) {
    // 🛟 Respaldo: la marca «hay cola» pudo quedar apagada por un cruce de tiempos (dos revisiones a la vez) y el resultado
    // no salía nunca. Cada 5 min se mira la hoja igual (lectura liviana de una columna).
    if (Date.now() - Number(props.WA_COLA_REVISADA || 0) < 5 * 60 * 1000) return;
    WA_props_().setProperty('WA_COLA_REVISADA', String(Date.now()));
    if (!WA_quedaEnCola_(WA_hoja_())) return;
    WA_props_().setProperty('WA_HAY_COLA', '1');
  }

  if (hayPreg) { try { WA_vencidosNombre_(props); } catch (e) { console.error('Nombres vencidos: ' + e.message); } }
  var hoja = WA_hoja_(), datos = hoja.getDataRange().getValues(), enCola = 0;
  tandas.forEach(function (k) {
    var de = k.slice('WA_TANDA_'.length);
    // Solo se borra si no llegó otro archivo mientras tanto (si no, ese archivo quedaba fuera de la cuenta).
    if (WA_props_().getProperty(k) === props[k]) WA_props_().deleteProperty(k);
    var espera = false;
    try { espera = WA_tandaEnEspera_(hoja, datos, de); } catch (e) { console.error('¿De quién son? ' + e.message); }
    if (espera) datos = hoja.getDataRange().getValues();
    enCola += WA_acuse_(hoja, datos, de);
  });

  // Solo se procesa si de verdad hay algo nuevo en Entrada (una tanda que espera el nombre no cuenta).
  if (procesar) WA_props_().deleteProperty('WA_PROCESAR_PEND');
  if (enCola || procesar) { WA_procesarYa_(); datos = hoja.getDataRange().getValues(); }
  var quedan = 1;
  try { quedan = WA_revisarCola_(hoja, datos, ahora); }
  catch (e) { WA_anotarFallo_('revisar resultados', e); }   // 🩺 antes fallaba en silencio y el aviso no salía nunca
  // Nunca se apaga la marca con datos viejos: se vuelve a mirar la hoja.
  WA_props_().setProperty('WA_HAY_COLA', quedan || WA_quedaEnCola_(hoja) ? '1' : '0');
  try { WA_avisarResultados_(hoja, datos); } catch (e) { WA_anotarFallo_('avisar resultados', e); }
}

/** 🩺 Anota en el Registro técnico un error de la revisión de cada minuto (a lo más una vez cada 15 min por paso). */
function WA_anotarFallo_(paso, e) {
  console.error(paso + ': ' + (e && e.stack || e));
  try {
    var c = CacheService.getScriptCache(), k = 'wa_fallo_' + paso.replace(/\W/g, '');
    if (c.get(k)) return;
    c.put(k, '1', 900);
    REG_anotar_('WhatsApp', '❌ ' + paso, '', String(e && e.message || e).slice(0, 300));
  } catch (x) {}
}

function WA_acuse_(hoja, datos, de) {
  var filas = [];
  for (var i = 1; i < datos.length; i++) if (String(datos[i][2]) === de && datos[i][10] === '' && datos[i][6] !== 'Espera') filas.push(i);
  if (!filas.length) return 0;
  var ok = filas.filter(function (i) { return datos[i][6] === 'En cola'; });
  var mal = filas.filter(function (i) { return datos[i][6] !== 'En cola'; });
  var fotos = ok.filter(function (i) { return datos[i][3] === 'foto'; }).length;
  var txt = '📥 Recibí ' + ok.length + ' archivo(s)' + (ok.length ? ': ' + fotos + ' foto(s), ' + (ok.length - fotos) + ' PDF/original(es).' : '.');
  if (ok.length) txt += WA_prop_('WA_PROCESAR_URL') ? '\n⚡ Procesando ahora; en un momento le mando el resultado.'
    : '\nLe aviso el resultado cuando estén en la hoja (el sistema revisa cada 10 min).';
  if (mal.length) txt += '\n\n⚠️ No pude guardar:\n' + mal.map(function (i) { return '• ' + datos[i][4] + ' — ' + datos[i][7]; }).join('\n');
  WA_enviarTexto_(de, txt);
  // ↩️ Lo que se mandó a Entrada queda anotado para poder deshacerlo ("deshacer").
  WA_anotarAccion_(de, '📥 ' + ok.length + ' archivo(s) de WhatsApp: ' + ok.slice(0, 3).map(function (i) { return datos[i][4]; }).join(', '),
    ok.filter(function (i) { return datos[i][9]; }).map(function (i) { return { id: datos[i][9], nombre: String(datos[i][4]) }; }));
  filas.forEach(function (i) {
    datos[i][10] = ok.indexOf(i) !== -1 ? 'acuse' : 'resultado';
    hoja.getRange(i + 1, 11).setValue(datos[i][10]);
  });
  if (ok.length) WA_props_().setProperty('WA_HAY_COLA', '1');
  return ok.length;
}

/**
 * ⚡ Procesar YA y avisar el resultado en la MISMA ejecución (no espera la revisión de cada minuto).
 * Si otra ejecución ya está pidiendo procesar, queda la marca para que la siguiente revisión lo haga.
 */
function WA_procesarAhora_(de) {
  WA_ULT_FALLO_ = '';
  if (!WA_procesarYa_()) {
    WA_props_().setProperty('WA_PROCESAR_PEND', '1');
    if (de) WA_enviarTexto_(de, '⏳ La hoja de Vouchers está terminando otra tanda; procesa la suya apenas termine (en 1 a 2 minutos).');
    return;
  }
  if (de && WA_ULT_FALLO_) {   // ⚠️ que la persona sepa por qué demora (antes esperaba en silencio la vuelta de 10 min)
    WA_enviarTexto_(de, '⚠️ No pude procesar al instante: ' + WA_ULT_FALLO_ + '.\nLo reintento solo en 1 minuto; si sigue fallando, entra en la vuelta automática (máx. 10 min).');
  }
  try {
    var hoja = WA_hoja_(), datos = hoja.getDataRange().getValues();
    if (WA_revisarCola_(hoja, datos, Date.now())) WA_props_().setProperty('WA_HAY_COLA', '1');
    WA_avisarResultados_(hoja, datos);
  } catch (e) { console.error('Resultado al instante: ' + e.message); }
}

// ¿Queda algo "En cola"? Se mira la hoja de nuevo (otra ejecución pudo agregar filas mientras tanto).
function WA_quedaEnCola_(hoja) {
  var n = hoja.getLastRow();
  return n > 1 && hoja.getRange(2, 7, n - 1, 1).getValues().some(function (r) { return r[0] === 'En cola'; });
}

// Devuelve cuántos archivos siguen esperando al sistema de Vouchers.
function WA_revisarCola_(hoja, datos, ahora) {
  var pendientes = [];
  for (var i = 1; i < datos.length; i++) {
    var demorado = datos[i][6] === 'Revisar' && String(datos[i][7]).indexOf('⏳') === 0 &&
      ahora - new Date(datos[i][0]).getTime() < WA_MAX_SEGUIR_MS_;
    if (datos[i][6] === 'En cola' || demorado) pendientes.push(i);
  }
  if (!pendientes.length) return 0;

  var indice = null, quedan = 0;
  pendientes.forEach(function (i) {
    var r = datos[i], enEntrada = false, eraDemorado = r[6] === 'Revisar';
    try {
      var padres = DriveApp.getFileById(r[9]).getParents();
      while (padres.hasNext()) if (padres.next().getId() === WA_VOUCHERS_.entrada[r[3]]) enEntrada = true;
    } catch (e) { enEntrada = false; }

    var estado, resultado;
    if (enEntrada) {
      if (eraDemorado || ahora - new Date(r[0]).getTime() < WA_MAX_COLA_MS_) { quedan++; return; }
      quedan++; // se sigue mirando: si después se procesa, llega un segundo aviso con el resultado
      estado = 'Revisar';
      resultado = '⏳ Sigue en la carpeta de Entrada: el sistema de Vouchers aún no lo procesó.';
    } else {
      indice = indice || WA_indiceVouchers_();
      var filas = indice[r[3] + '|' + r[4]] || indice[(r[3] === 'foto' ? 'original' : 'foto') + '|' + r[4]] || [];
      var carpeta = '';
      if (!filas.length) { try { var pp = DriveApp.getFileById(r[9]).getParents(); if (pp.hasNext()) carpeta = pp.next().getName(); } catch (eC) {} }
      if (!filas.length && /procesad/i.test(carpeta)) {   // está en Procesados: se registró, solo no se halló su fila para el detalle
        estado = 'Registrado'; resultado = '✅ Registrado en la hoja de Vouchers (no encontré su fila para mostrar banco y monto).';
      } else if (!filas.length) { estado = 'Descartado'; resultado = '❌ El sistema lo descartó (revise la carpeta Descartados).'; }
      else {
        var lineas = filas.map(WA_lineaVoucher_);
        estado = lineas.some(function (l) { return l.indexOf('✅') === 0; }) ? 'Registrado' : 'Revisar';
        resultado = lineas.slice(0, 5).join('\n') + (lineas.length > 5 ? '\n… y ' + (lineas.length - 5) + ' más' : '');
      }
    }
    datos[i][6] = estado; datos[i][7] = resultado;
    hoja.getRange(i + 1, 7, 1, 2).setValues([[estado, resultado]]);
    // Ya se había avisado "⏳ sigue en Entrada": se vuelve a avisar con el resultado real.
    if (eraDemorado) { datos[i][10] = 'acuse'; hoja.getRange(i + 1, 11).setValue('acuse'); }
  });
  return quedan;
}

// Filas de la hoja de Vouchers por "tipo|Archivo Original" (solo las últimas 2000 de cada pestaña).
function WA_indiceVouchers_() {
  try { return WA_indiceVouchersUna_(); }
  catch (e) { Utilities.sleep(5000); return WA_indiceVouchersUna_(); }   // la hoja de Vouchers pudo estar ocupada: un reintento
}

function WA_indiceVouchersUna_() {
  var ss = SpreadsheetApp.openById(WA_VOUCHERS_.hoja), indice = {};
  ['original', 'foto'].forEach(function (tipo) {
    var h = ss.getSheetByName(WA_VOUCHERS_.pestana[tipo]);
    if (!h || h.getLastRow() < 2) return;
    var desde = Math.max(2, h.getLastRow() - 1999);
    var vals = h.getRange(desde, 1, h.getLastRow() - desde + 1, 11).getValues();
    vals.forEach(function (f) {
      var k = tipo + '|' + f[10];
      (indice[k] = indice[k] || []).push(f);
    });
    // 🔁 Repetidos: sin fila propia; la nota de «Canal» (N) del voucher original lista «archivo» de quienes lo reenviaron.
    try {
      h.getRange(desde, 14, h.getLastRow() - desde + 1, 1).getNotes().forEach(function (nt, i) {
        var t = String(nt[0] || '');
        if (t.indexOf('🔁') < 0) return;
        (t.match(/«[^»]+»/g) || []).forEach(function (m) {
          var f = vals[i].slice(); f[1] = '[DUPLICADO]'; f[2] = String(f[2] || '') + ' · ya en ' + WA_VOUCHERS_.pestana[tipo] + '!' + (desde + i);
          var k = tipo + '|' + m.slice(1, -1).trim();
          (indice[k] = indice[k] || []).push(f);
        });
      });
    } catch (e) {}
  });
  return indice;
}

function WA_lineaVoucher_(f) {
  var op = String(f[1] || ''), monto = WA_monto_(f[3], f[4]);
  if (op === '[OMITIDO]') return '❌ No se encontró un voucher legible';
  if (op === '[DUPLICADO]') return '⚠️ Duplicado (ya estaba en la hoja): ' + [f[2], monto].filter(String).join(' · ');
  if (op.charAt(0) === '[') return '❌ ' + (f[5] || op);
  return '✅ ' + [f[2], monto, op ? 'op ' + op : '', f[5]].filter(String).join(' · ');
}

function WA_monto_(moneda, monto) {
  var n = Number(monto);
  if (!monto && monto !== 0) return '';
  var t = isNaN(n) ? String(monto) : n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  var m = String(moneda || '').toUpperCase();
  return (m === 'PEN' || m === 'SOLES' || m === 'S/' ? 'S/ ' : m === 'USD' || m === 'DOLARES' || m === 'US$' ? 'US$ ' : (m ? m + ' ' : '')) + t;
}

function WA_avisarResultados_(hoja, datos) {
  var porNumero = {}, enCola = {};
  for (var i = 1; i < datos.length; i++) {
    var de = String(datos[i][2]);
    if (datos[i][6] === 'En cola' || datos[i][6] === 'Espera') enCola[de] = true;
    else if (datos[i][10] === 'acuse') (porNumero[de] = porNumero[de] || []).push(i);
  }
  Object.keys(porNumero).forEach(function (de) {
    if (enCola[de]) return; // se espera a que termine toda la tanda
    var filas = porNumero[de];
    var txt = '📋 *Resultado de ' + filas.length + ' archivo(s)*\n\n' + filas.map(function (i, n) {
      return (n + 1) + '. ' + String(datos[i][4]).slice(0, 40) + '\n' + datos[i][7];
    }).join('\n\n');
    if (txt.length > 3900) txt = txt.slice(0, 3850) + '\n\n… (vea el resto en la hoja de Vouchers)';
    txt += WA_textoTiempos_(datos, filas);
    WA_enviarTexto_(de, txt);
    filas.forEach(function (i) { hoja.getRange(i + 1, 11).setValue('resultado'); });
  });
}

// Pide a la hoja de Vouchers que procese YA (su acción remota "procesar"), en vez de esperar
// su revisión de cada 10 min. Nunca dos a la vez: la hoja de Vouchers no usa bloqueos.
var WA_ULT_FALLO_ = '';   // por qué falló el último «procesar al instante» (para avisarle a la persona)

/**
 * ⚡ Dirección para «procesar al instante» SIN copiar nada: la hoja de Vouchers guarda en sus metadatos su propia
 * dirección (PV_HOJA, la anota el Portal al publicarse) y una clave (PV_PUENTE). Se leen de ahí (10 min en memoria).
 * Si no están, se usa la dirección pegada a mano en «⚡ Procesar al instante» (como antes).
 */
function WA_urlProcesar_() {
  var c = CacheService.getScriptCache(), u = c.get('wa_url_procesar');
  if (u) return u;
  try {
    var ss = SpreadsheetApp.openById(WA_VOUCHERS_.hoja);
    var meta = function (k) { var m = ss.createDeveloperMetadataFinder().withKey(k).find(); return m.length ? String(m[0].getValue() || '') : ''; };
    var hoja = meta('PV_HOJA'), k = meta('PV_PUENTE');
    if (/^https:\/\/script\.google\.com\//.test(hoja) && k.length >= 40) {
      u = hoja + '?portal=1&op=procesarYa&k=' + encodeURIComponent(k);
      c.put('wa_url_procesar', u, 600);
      return u;
    }
  } catch (e) { console.warn('Dirección automática de la hoja de Vouchers: ' + e.message); }
  return WA_prop_('WA_PROCESAR_URL') || '';
}

/** Texto corto y entendible de una respuesta que no es JSON (sin el código interno de las páginas de error de Google). */
function WA_textoRespuesta_(r, max) {
  var t = String(r.getContentText() || '');
  if (/ppConfig|<script|<!DOCTYPE|<html/i.test(t)) {
    var tit = (t.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
    return 'Google respondió una página de error' + (tit ? ' («' + tit.trim().slice(0, 60) + '»)' : '') + ' (suele ser pasajero)';
  }
  return t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200);
}

function WA_procesarYa_() {
  var url = WA_urlProcesar_();
  if (!url) return false;
  var p = WA_props_(), desde = Number(p.getProperty('WA_PROCESANDO') || 0);
  if (Date.now() - desde < 6 * 60 * 1000) return false;
  p.setProperty('WA_PROCESANDO', String(Date.now()));
  try {
    var t0 = Date.now(), r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    console.log('Procesar al instante: HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
    var j = null;
    try { j = JSON.parse(r.getContentText()); } catch (e2) {}
    REG_anotar_('WhatsApp', 'procesar al instante', Math.round((Date.now() - t0) / 1000),   // 🩺 WA_Registro.js
      'HTTP ' + r.getResponseCode() + (j ? ' · ' + JSON.stringify(j).slice(0, 400) : ' · ' + WA_textoRespuesta_(r, 300)));
    if (!j || r.getResponseCode() !== 200) {
      // ⚡ La hoja de Vouchers no respondió bien: se reintenta en la revisión del minuto siguiente (no se espera su vuelta de 10 min).
      console.error('Procesar al instante: la hoja de Vouchers no respondió JSON (HTTP ' + r.getResponseCode() + '): ' + r.getContentText().replace(/<[^>]+>/g, ' ').slice(0, 300));
      p.setProperty('WA_PROCESAR_PEND', '1');
      try { CacheService.getScriptCache().remove('wa_url_procesar'); } catch (e3) {}
      var cuerpo = WA_textoRespuesta_(r, 300);
      WA_ULT_FALLO_ = 'la hoja de Vouchers respondió HTTP ' + r.getResponseCode() + (/inicia|sign in|acceso|access|permiso|authoriz/i.test(cuerpo) ? ' (pide permiso o inicio de sesión)' : '') +
        (cuerpo ? ' · ' + cuerpo.slice(0, 120) : '');
      p.setProperty('WA_PROCESAR_ERROR', Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM HH:mm') + ' ' + WA_ULT_FALLO_);
    } else if (j.tiempos && j.tiempos.total) p.setProperty('WA_ULT_TIEMPOS', JSON.stringify({ en: Date.now(), t: j.tiempos }));
  } catch (e) {
    console.error('Procesar al instante falló: ' + e.message);
    REG_anotar_('WhatsApp', 'procesar al instante (falló)', '', String(e.message).slice(0, 300));
    WA_ULT_FALLO_ = /timed? ?out|tiempo/i.test(e.message) ? 'la hoja de Vouchers tardó demasiado en responder (sigue procesando; le mando el resultado al terminar)' : String(e.message).slice(0, 150);
    p.setProperty('WA_PROCESAR_PEND', '1');   // ⚡ se reintenta en la revisión del minuto siguiente
    p.setProperty('WA_PROCESAR_ERROR', Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM HH:mm') + ' ' + String(e.message).slice(0, 120));
  } finally {
    p.deleteProperty('WA_PROCESANDO');
  }
  return true;
}

/** «⏱ 25 s desde que llegó · en la hoja 12 s: leer con IA 6 s · guardar 1 s · resto 5 s» (si la última medición es de esta tanda). */
function WA_textoTiempos_(datos, filas) {
  try {
    var x = JSON.parse(WA_prop_('WA_ULT_TIEMPOS') || 'null');
    if (!x || Date.now() - x.en > 10 * 60 * 1000) return '';
    var t = x.t, resto = Math.max(0, Math.round((t.total - t.ia - t.escribir) * 10) / 10);
    var llego = Math.min.apply(null, filas.map(function (i) { return new Date(datos[i][0]).getTime(); }).filter(function (n) { return n > 0; }));
    return '\n\n_⏱ ' + (isFinite(llego) ? Math.round((Date.now() - llego) / 1000) + ' s desde que llegó · ' : '') + 'en la hoja ' + t.total + ' s: leer con IA ' + t.ia +
      ' s · guardar ' + t.escribir + ' s · resto ' + resto + ' s_';
  } catch (e) { return ''; }
}

/**
 * 🩺 Autoprueba: tras cada publicación (y luego una vez por hora) prueba la conexión «procesar al instante» con la hoja de
 * Vouchers SIN procesar nada (op «ping») y anota el resultado en el Registro técnico. Así el asistente lo verifica solo.
 */
var WA_AUTOPRUEBA_VER_ = '2026-11-24b';
function WA_autoprueba_(props) {
  var ult = Number(props.WA_AUTOPRUEBA_T || 0);
  if (props.WA_AUTOPRUEBA_VER === WA_AUTOPRUEBA_VER_ && Date.now() - ult < 3600 * 1000) return;
  var p = WA_props_();
  p.setProperty('WA_AUTOPRUEBA_VER', WA_AUTOPRUEBA_VER_);
  p.setProperty('WA_AUTOPRUEBA_T', String(Date.now()));
  try { CacheService.getScriptCache().remove('wa_url_procesar'); } catch (e) {}
  var url = WA_urlProcesar_(), auto = /[?&]portal=1/.test(url), t0 = Date.now(), res;
  if (!url) res = '❌ sin dirección (ni automática ni pegada a mano)';
  else {
    var prueba = auto ? url.replace('op=procesarYa', 'op=ping') : url.replace(/([?&]accion=)[^&]*/, '$1diagnostico');
    // Si Google falla una vez (HTTP 500 pasajero), se prueba de nuevo a los 20 s antes de anotar ❌.
    for (var intento = 1; intento <= 2; intento++) {
      try {
        var r = UrlFetchApp.fetch(prueba, { muteHttpExceptions: true, followRedirects: true }), j = null;
        try { j = JSON.parse(r.getContentText()); } catch (e) {}
        var bien = !!(j && (j.ok || j.version || j.hoja));
        res = (bien ? '✅ ' : '❌ ') + (auto ? 'automática' : 'pegada a mano') + ' · HTTP ' + r.getResponseCode() + ' · ' +
          (j ? JSON.stringify(j).slice(0, 200) : WA_textoRespuesta_(r, 200)) + (intento > 1 ? ' (2º intento)' : '');
        if (bien) break;
      } catch (e) { res = '❌ ' + String(e.message).slice(0, 200); }
      if (intento === 1) Utilities.sleep(20000);
    }
  }
  REG_anotar_('WhatsApp', 'autoprueba procesar al instante', Math.round((Date.now() - t0) / 1000), res);
}
