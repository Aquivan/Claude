/**
 * 🤔 «Pregunto si hay duda» (Telegram y WhatsApp) — 02/12/2026.
 *
 * El bot tiene atajos por palabras («procesados hoy», «constancia de retención…», «estado de cuenta…», «volver a leer…»)
 * que contestan antes que la IA. Si un mensaje encaja en DOS o más de esos caminos (ej. «Excel de vouchers procesados de
 * toda la pestaña Originales»: reporte 📊 y procesados 📋), el bot no adivina: pregunta con botones (Telegram) o con
 * opciones 1, 2, 3 (WhatsApp) y hace lo que el usuario elige. Mensajes claros siguen yendo directo.
 *
 * Encender / apagar: «preguntar si hay duda: no» · «preguntar si hay duda: sí» (propiedad TGD_NO). Apagado = como antes.
 * Si algo falla aquí, se sigue como antes (no traba el bot).
 */

var TGD_OPC_ = {
  reporte: { t: '📊 Excel de vouchers con imágenes', es: function (x) { return RVO_esPedido_(x); } },
  procesados: { t: '📋 Lista de procesados por tanda', es: function (x) { return TGQ_RX_.test(x); } },
  constancia: { t: '📄 Constancia de retención', es: function (x) { return TGR_esConstancia_(x); } },
  estado: { t: '📨 Estado de cuenta', es: function (x) { return ECS_RX_.test(x); } },
  releer: { t: '🔁 Volver a leer un voucher con IA', es: function (x) { return !!TGRL_pedido_(x); } },
  ia: { t: '💬 Otra cosa (que lo entienda la IA)' }
};
var TGD_ONOFF_RX_ = /^\s*\/?preguntar\s+si\s+hay\s+dudas?\s*:?\s*(s[ií]|no)\s*[.!]?\s*$/i;

/** ¿Encendido? */
function TGD_activo_() {
  try { return PropertiesService.getScriptProperties().getProperty('TGD_NO') !== '1'; } catch (e) { return true; }
}

/** «preguntar si hay duda: sí/no» → texto de respuesta, o null si no es ese comando. */
function TGD_onOff_(texto) {
  var m = String(texto || '').match(TGD_ONOFF_RX_);
  if (!m) return null;
  var no = /^no$/i.test(m[1]);
  PropertiesService.getScriptProperties().setProperty('TGD_NO', no ? '1' : '0');
  return no ? '⚪ Listo: ya no pregunto cuando un mensaje puede ser dos cosas (hago lo de antes). Para volver: «preguntar si hay duda: sí».'
    : '🟢 Listo: si un mensaje puede ser dos cosas, le pregunto cuál quiere. Para apagarlo: «preguntar si hay duda: no».';
}

/** Caminos en los que encaja el texto (sin contar «ia»). Más de uno = duda. */
function TGD_caminos_(texto) {
  var t = String(texto || '');
  return Object.keys(TGD_OPC_).filter(function (k) {
    if (k === 'ia') return false;
    try { return TGD_OPC_[k].es(t); } catch (e) { return false; }
  });
}

/** Opciones a ofrecer si hay duda (con «otra cosa» al final), o null. */
function TGD_duda_(texto) {
  if (!TGD_activo_()) return null;
  var c = TGD_caminos_(texto);
  return c.length >= 2 ? c.concat(['ia']) : null;
}

var TGD_PREGUNTA_ = '🤔 Su mensaje puede ser más de una cosa. ¿Qué necesita?';

/* ---------------------------------------------------------------- Telegram */

/** En el flujo de textos de Telegram: true si ya respondió (comando on/off o pregunta con botones). */
function TGD_tg_(ctx, texto) {
  try {
    var oo = TGD_onOff_(texto);
    if (oo) { TG_enviar_(ctx.chatId, TG_esc_(oo)); return true; }
    var ops = TGD_duda_(texto);
    if (!ops) return false;
    var k = TG_guardarBoton_({ t: 'duda', texto: texto, citado: ctx.citado || '' });
    TG_enviar_(ctx.chatId, TG_esc_(TGD_PREGUNTA_) + '\n<i>«' + TG_esc_(String(texto).slice(0, 200)) + '»</i>',
      { inline_keyboard: ops.map(function (o) { return [{ text: TGD_OPC_[o].t, callback_data: 'k:' + k + ':' + o }]; }) });
    REG_anotar_('Telegram', 'bot · pregunta por duda', '', ops.join(' / '));
    return true;
  } catch (e) { console.warn('TGD_tg_: ' + e.message); return false; }
}

/** Botón elegido (datos = {texto, citado}, o = camino). */
function TGD_alBotonTG_(ctx, datos, o) {
  var texto = datos.texto;
  if (datos.citado) ctx.citado = datos.citado;
  try { TG_editar_(ctx.chatId, ctx.msgId, '✔️ ' + TG_esc_((TGD_OPC_[o] || TGD_OPC_.ia).t)); } catch (e) {}
  ctx.esBoton = false;   // la respuesta va en un mensaje nuevo
  if (o === 'procesados') return TGQ_tg_(ctx, texto);
  if (o === 'constancia' && TGR_constanciaTG_(ctx, texto)) return;
  if (o === 'estado' && ECS_tg_(ctx, texto)) return;
  if (o === 'releer' && TGRL_tg_(ctx, texto)) return;
  if (o === 'reporte') { if (RVO_directoTG_(ctx, texto)) return; ctx.tgdReporte = true; }
  if (o === 'ia') ctx.tgdSin = true;   // sin atajos ni reporte forzado
  return TG_preguntar_(ctx, texto, []);
}

/* ---------------------------------------------------------------- WhatsApp */

/** Pregunta con opciones numeradas; deja anotado qué espera. → respuesta de TGW_responder_ o null. */
function TGD_wa_(texto, clave) {
  try {
    var oo = TGD_onOff_(texto);
    if (oo) return { ok: true, respuesta: oo, tablas: [], sugerencias: [], archivos: [], avisos: [] };
    var ops = TGD_duda_(texto);
    if (!ops) return null;
    var ses = TG_sesion_(clave);
    ses.esperando = { tipo: 'tgd', texto: texto, ops: ops };
    TG_guardarSesion_(clave, ses);
    REG_anotar_('WhatsApp', 'bot · pregunta por duda', '', ops.join(' / '));
    return { ok: true, respuesta: TGD_PREGUNTA_ + '\n' + ops.map(function (o, i) { return (i + 1) + '. ' + TGD_OPC_[o].t; }).join('\n') +
      '\n\nResponda con el número.', tablas: [], sugerencias: [], archivos: [], avisos: [] };
  } catch (e) { console.warn('TGD_wa_: ' + e.message); return null; }
}

/** Respuesta a la pregunta («1», «2», «la 2», o el nombre de la opción) → {texto, _tgd} o null si no eligió (sigue normal). */
function TGD_eleccionWA_(ses, texto, clave) {
  var e = ses.esperando;
  if (!e || e.tipo !== 'tgd') return null;
  ses.esperando = null; TG_guardarSesion_(clave, ses);
  var t = String(texto || '').trim(), m = t.match(/^(?:la\s+|el\s+|opci[oó]n\s+)?([1-9])\s*[.)]?$/i), o = null;
  if (m) o = e.ops[Number(m[1]) - 1];
  if (!o && t.length <= 40) {
    var tn = t.toLowerCase();
    e.ops.forEach(function (k) {
      var pal = TGD_OPC_[k].t.replace(/[^\wáéíóúñ ]/gi, ' ').toLowerCase().split(/\s+/).filter(function (w) { return w.length > 4; });
      if (!o && pal.some(function (w) { return tn.indexOf(w) >= 0; })) o = k;
    });
  }
  return o ? { texto: e.texto, _tgd: o } : null;
}
