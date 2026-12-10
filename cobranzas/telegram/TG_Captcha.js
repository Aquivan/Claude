/**
 * 🧩 Captcha de Quesito resuelto por la persona (Telegram y WhatsApp).
 *
 * El robot de GitHub que entra a Quesito (guias/scripts/quesito_explorar.py) no resuelve captchas.
 * Cuando Google le pide "Selecciona todas las imágenes con …":
 *   1. numera las casillas, deja la foto en la rama quesito-captcha (<run>/<ronda>.png) y avisa aquí
 *      (doPost ?canal=gh, accion "captcha");
 *   2. aquí se manda la foto a los administradores de Telegram y a los números de WhatsApp;
 *   3. la persona responde los números ("1 6 9"), "0" si no hay ninguna u "otra" para cambiar la imagen;
 *   4. el robot pregunta cada pocos segundos (accion "respuesta"), marca esas casillas y pulsa Verificar.
 * Sin clave nueva: solo se atiende a una ejecución de GitHub de "guias-quesito" que esté corriendo
 * (se comprueba con el token de GitHub del bot) y la foto se baja del repositorio, no del pedido.
 */

var TGC_RAMA_ = 'quesito-captcha';
var TGC_RESP_RX_ = /^\s*(?:(\d{1,2}(?:\s*(?:[ ,;y\-]|e)\s*\d{1,2})*)|(0|ninguna?|ninguno|listo|verificar)|(otra|otro|cambiar|nueva)|(cancelar|parar))\s*\.?\s*$/i;

/** doPost con canal=gh (lo llama el robot de GitHub). */
function TGC_doPost_(e) {
  var q = {};
  try { q = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  try {
    var ss = TG_ss_(), cfg = TG_cfg_(ss), run = String(q.run || '').replace(/\D/g, '');
    // 🔎 RUC por nombre (RucPorNombre.js): solo una ejecución de ruc-por-nombre.yml que esté corriendo.
    // 🚚 Guía de remisión por SUNAT (TG_GRE.js): valida ella misma que la corrida sea de gre-sunat.yml.
    if (/^gre_/.test(String(q.accion || ''))) return TGW_json_(TGG_gh_(q));
    // 🧾 PDF del comprobante de retención recién emitido (TG_Retener.js): solo una corrida de retenciones-cre.yml que esté corriendo.
    if (/^cre_/.test(String(q.accion || ''))) {
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)retenciones-cre\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      if (q.accion === 'cre_vivo') return TGW_json_(TGEV_cuadroDelRobot_(q));   // 📺 foto de la pantalla (TG_EnVivo.js)
      if (q.accion === 'cre_vivo_info') return TGW_json_(TGEV_infoRobot_(q));   // 🎥 ¿preparar el video?
      if (q.accion === 'cre_vivo_vnc') return TGW_json_(TGEV_vncDelRobot_(q));   // 🎥 el video está listo
      if (q.accion === 'cre_foto') return TGW_json_(TGR_fotoGh_(q));   // 🖼 foto de la vista preliminar / del comprobante
      if (q.accion === 'cre_rango') {   // 📅 SUNAT dijo cuántos días atrás permite la fecha de emisión
        var dias = Number(q.antes);
        if (dias >= 0 && dias <= 30) PropertiesService.getScriptProperties().setProperty('TGR_DIAS_ATRAS', String(dias));
        return TGW_json_({ ok: true });
      }
      return TGW_json_(TGR_pdfGh_(ss, run, q));
    }
    if (/^scp_/.test(String(q.accion || ''))) {   // 🔎 comprobante consultado en SUNAT (SunatComprobante.js)
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)sunat-comprobante\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(SCP_gh_(q));
    }
    if (/^dat_/.test(String(q.accion || ''))) {   // 🔒 Retenciones y Honorarios guardan en Drive, no en GitHub (TG_DatosDrive.js)
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)(retenciones-descargar|honorarios-descargar|datos-a-drive)\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(DAT_gh_(q));
    }
    if (/^cpr_/.test(String(q.accion || ''))) {   // 🧾 comprobantes rápido: XML + JSON + PDF a Drive (TG_Comprobantes.js)
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)comprobantes-rapido\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(CPR_gh_(q));
    }
    if (/^rvo_/.test(String(q.accion || ''))) {   // 📊 reporte de vouchers en Excel con imágenes (TG_ReporteVouchers.js)
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)reporte-vouchers\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(RVO_gh_(q));
    }
    if (/^tgb_/.test(String(q.accion || ''))) {   // 📥 archivo de más de 20 MB bajado por el robot (TG_Grandes.js)
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)telegram-archivo-grande\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(TGB_gh_(q));
    }
    if (/^rpn_/.test(String(q.accion || ''))) {
      if (!run || !TGC_runValido_(cfg, run, /(^|\/)ruc-por-nombre\.ya?ml$/)) return TGW_json_({ ok: false, error: 'Forbidden' });
      return TGW_json_(RPN_gh_(q));
    }
    if (!run || !TGC_runValido_(cfg, run)) return TGW_json_({ ok: false, error: 'Forbidden' });
    if (q.accion === 'captcha') return TGW_json_(TGC_avisar_(ss, cfg, run, q));
    if (q.accion === 'respuesta') {
      var x = CacheService.getScriptCache().get('tgc_resp_' + run + '_' + Number(q.ronda));
      return TGW_json_(x ? { ok: true, respuesta: x } : { ok: true, pendiente: true });
    }
    if (q.accion === 'fin') return TGW_json_(TGC_fin_(ss, run, q));
    return TGW_json_({ ok: false, error: 'accion desconocida' });
  } catch (err) {
    console.error('Captcha: ' + (err && err.stack || err));
    return TGW_json_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Solo ejecuciones de "guias-quesito…" que siguen corriendo (se recuerda 2 min para no preguntar a GitHub en cada consulta). */
function TGC_runValido_(cfg, run, patron) {
  patron = patron || /(^|\/)guias-quesito[\w-]*\.ya?ml$/;
  var c = CacheService.getScriptCache(), k = 'tgc_ok_' + run + '_' + hashTexto_(String(patron)).slice(0, 8);
  if (c.get(k)) return true;
  var r = TG_gh_(cfg, '/actions/runs/' + run);
  var ok = r && r.status !== 'completed' && patron.test(String(r.path || ''));
  if (ok) c.put(k, '1', 120);
  return !!ok;
}

/** Foto del reto desde la rama quesito-captcha del repositorio. */
function TGC_foto_(cfg, run, ronda) {
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + cfg.owner + '/' + cfg.nombreRepo + '/contents/' + run + '/' + ronda + '.png?ref=' + TGC_RAMA_, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + cfg.github, Accept: 'application/vnd.github.raw' } });
  if (r.getResponseCode() !== 200) throw new Error('no encontré la imagen del captcha en GitHub (HTTP ' + r.getResponseCode() + ')');
  return r.getBlob().setContentType('image/png').setName('captcha.png');
}

function TGC_avisar_(ss, cfg, run, q) {
  var ronda = Number(q.ronda) || 1, foto = TGC_foto_(cfg, run, ronda);
  var titulo = '🧩 Quesito pide un captcha' + (q.empresa ? ' (' + q.empresa + ')' : '') + (ronda > 1 ? ' · ronda ' + ronda : '');
  var pregunta = String(q.pregunta || '').replace(/\s+/g, ' ').trim();
  var ayuda = 'Responda con los números de las casillas, por ejemplo 1 6 9. Si ya no queda ninguna: 0. Para otra imagen: otra. Tiene unos 2 minutos.' +
    (Number(q.casillas) === 16 ? '\nEs una sola foto partida en 16: marque TODAS las casillas donde se vea aunque sea un pedacito (bordes incluidos).' : '');
  if (q.aviso) ayuda = '⚠️ Google dijo: ' + String(q.aviso).slice(0, 150) + '\n' + ayuda;
  CacheService.getScriptCache().put('tgc_act', JSON.stringify({ run: run, ronda: ronda }), 600);
  var enviados = 0;
  TG_admins_(ss).forEach(function (a) {
    var r = TG_llamar_('sendPhoto', { chat_id: a.chatId, photo: foto, parse_mode: 'HTML',
      caption: '<b>' + TG_esc_(titulo) + '</b>\n' + (pregunta ? '<i>' + TG_esc_(pregunta) + '</i>\n' : '') + TG_esc_(ayuda).replace('1 6 9', '<code>1 6 9</code>') });
    if (r && r.ok) enviados++;
  });
  try { if (TGC_wa_({ tipo: 'foto', base64: Utilities.base64Encode(foto.getBytes()), texto: '*' + titulo + '*\n' + (pregunta ? '_' + pregunta + '_\n' : '') + ayuda })) enviados++; }
  catch (e) { console.error('Captcha por WhatsApp: ' + e.message); }
  return { ok: true, enviados: enviados };
}

function TGC_fin_(ss, run, q) {
  var c = CacheService.getScriptCache(), act = c.get('tgc_act');
  if (act && JSON.parse(act).run === run) c.remove('tgc_act');
  var txt = q.ok ? '✅ Captcha superado: el robot ya entró a Quesito.' : '⚠️ ' + (q.texto || 'El captcha no se pudo pasar.');
  TG_admins_(ss).forEach(function (a) { TG_enviar_(a.chatId, TG_esc_(txt)); });
  try { TGC_wa_({ tipo: 'texto', texto: txt }); } catch (e) {}
  return { ok: true };
}

/**
 * ¿Es la respuesta a un captcha que espera? (Telegram y WhatsApp). Devuelve el texto de acuse o null.
 * "1 6 9" / "1,6,9" / "1 y 6" → casillas · "0" / "ninguna" / "listo" → solo Verificar · "otra" → otra imagen · "cancelar".
 */
function TGC_respuesta_(texto) {
  var c = CacheService.getScriptCache(), act = c.get('tgc_act');
  if (!act) return null;
  var m = String(texto || '').match(TGC_RESP_RX_);
  if (!m) return null;
  act = JSON.parse(act);
  var k = 'tgc_resp_' + act.run + '_' + act.ronda, valor, acuse;
  if (m[1] && /^0+$/.test(m[1])) m = [m[0], '', '0'];   // "0" = ninguna (no es la casilla 0)
  if (m[1]) {
    var nums = m[1].split(/\D+/).filter(Boolean).map(Number).filter(function (n) { return n >= 1 && n <= 16; });
    nums = nums.filter(function (n, i) { return nums.indexOf(n) === i; });
    if (!nums.length) return null;
    valor = nums.join(','); acuse = '👍 Marcando ' + nums.join(', ') + '…';
  } else if (m[2]) { valor = '0'; acuse = '👍 Pulsando Verificar…'; }
  else if (m[3]) { valor = 'otra'; acuse = '🔄 Pidiendo otra imagen…'; }
  else { valor = 'cancelar'; acuse = '🛑 Cancelo el ingreso a Quesito.'; }
  c.put(k, valor, 600);
  c.remove('tgc_act');   // la siguiente ronda (si la hay) vuelve a avisar
  return acuse;
}

/** Envía a la app de WhatsApp (que lo manda a sus números autorizados). false si la app aún no se conectó. */
function TGC_wa_(cuerpo) {
  var p = PropertiesService.getScriptProperties(), url = p.getProperty('TGW_WA_URL'), clave = p.getProperty(TGW_PROP_);
  if (!url || !clave) return false;
  var r = UrlFetchApp.fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 'canal=cob&token=' + encodeURIComponent(clave), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo), muteHttpExceptions: true, followRedirects: true });
  return r.getResponseCode() < 300;
}
