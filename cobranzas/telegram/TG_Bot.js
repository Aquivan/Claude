/**
 * 🤖 Telegram — entrada del bot (aplicación web) y manejo de cada mensaje.
 *
 * Telegram llama a doPost con cada mensaje o botón. Se valida el secreto del
 * webhook (?token=…, Apps Script no deja leer cabeceras) y que la persona esté
 * autorizada en la pestaña 🤖 Telegram. Cada mensaje se procesa una sola vez
 * (Telegram reintenta si tardamos: los repetidos se descartan).
 */

function doPost__reg(e) {
  try {
    var p = (e && e.parameter) || {};
    if (p.canal === 'vch') return VCH_doPost_(e);
    if (p.canal === 'mesa') return MESA_doPost_(e);   // 🧩 la Mesa servida fuera de Google (GitHub Pages: cobranzas/mesa_web/)
    if (p.canal === 'gr') return TGGH_doPost_(e);   // 🚚 guías pedidas desde la hoja «Guías de Remisión · Grupo» (TG_GuiasHoja.js)   // 🧠 Asistente IA abierto desde la hoja de Vouchers (AsistenteVouchers.js)
    if (p.canal === 'wa') return TGW_doPost_(e);   // 📲 preguntas que llegan por WhatsApp (TG_WhatsApp.js)
    if (p.canal === 'gh') return TGC_doPost_(e);   // 🧩 captcha de Quesito que pide el robot de GitHub (TG_Captcha.js)
    if (p.canal === 'tarea') return TG_tareaWeb_(e);   // 🔧 puerta de tareas remotas (TG_Tarea.js); no toca el flujo del bot
    var secreto = PropertiesService.getScriptProperties().getProperty(TG_PROP_.SECRETO);
    if (!secreto || p.token !== secreto) return ContentService.createTextOutput('Forbidden');
    var u = JSON.parse(e.postData.contents);
    if (TG_yaVisto_('u' + u.update_id)) return TG_ok_();
    TG_manejar_(u);
    try { TG_comandosAlDia_(); VIG_asegurar_(); } catch (err2) {}   // + 🔭 el aviso semanal de modelos nuevos (TG_Vigia.js)   // 📋 comandos nuevos al botón «Menú» de Telegram (TG_Config.js)
  } catch (err) {
    console.error('Telegram doPost: ' + (err && err.stack || err));
  }
  return TG_ok_();
}

/** Respuesta 200 directa (la de ContentService redirige y Telegram lo toma como error y reintenta). */
function TG_ok_() {
  return HtmlService.createHtmlOutput('OK');
}

function doGet(e) {
  if (e && e.parameter && e.parameter.mesa) return MESA_pagina_(e.parameter.mesa);   // 🧩 Mesa de conciliación (Mesa.js)
  if (e && e.parameter && e.parameter.vivo) return TGEV_pagina_(e.parameter.vivo);   // 📺 el robot en vivo (TG_EnVivo.js)
  if (e && e.parameter && e.parameter.libreta) return TGL_pagina_(e.parameter.libreta);   // 📝 libreta dentro de Telegram (TG_Libreta.js)
  return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">🤖 Asistente de Cuentas por Cobrar y Pagar: activo.</p>');
}

/** true si la clave ya se vio (y la marca). */
function TG_yaVisto_(clave, segundos) {
  var c = CacheService.getScriptCache();
  if (c.get('tg_v_' + clave)) return true;
  c.put('tg_v_' + clave, '1', segundos || 21600);
  return false;
}

/** Deja de recordar una acción (cuando falló: el mismo botón vuelve a servir). */
function TG_olvidar_(clave) {
  try { CacheService.getScriptCache().remove('tg_v_' + clave); } catch (e) {}
}

function TG_manejar_(u) {
  var ss = TG_ss_();
  if (u.callback_query) return TG_alBoton_(ss, u.callback_query);
  var m = u.message;
  if (!m || !m.chat) return;
  var chatId = String(m.chat.id);
  var grupo = m.chat.type !== 'private';
  var texto = String(m.text || m.caption || '').trim();
  var bot = PropertiesService.getScriptProperties().getProperty(TG_PROP_.BOT) || '';
  // En grupos solo contesta comandos, menciones o respuestas a sus mensajes.
  if (grupo) {
    var mencion = bot && texto.toLowerCase().indexOf('@' + bot.toLowerCase()) !== -1;
    var respuesta = m.reply_to_message && m.reply_to_message.from && m.reply_to_message.from.username === bot;
    if (!mencion && !respuesta && texto.charAt(0) !== '/') return;
    if (bot) texto = texto.replace(new RegExp('@' + bot, 'ig'), '').trim();
  }
  var nombre = [m.from && m.from.first_name, m.from && m.from.last_name].filter(Boolean).join(' ') || (m.chat.title || '');
  var usuario = TG_usuario_(ss, chatId);

  // ¿No autorizado? Puede estar mandando el código de vinculación.
  if (!usuario || !usuario.activo) {
    if (TG_usarCodigo_(texto)) {
      var rol = TG_admins_(ss).length ? 'usuario' : 'admin';
      usuario = TG_agregarUsuario_(ss, chatId, nombre, rol);
      TG_enviar_(chatId, '✅ <b>¡Listo, ' + TG_esc_(nombre || 'bienvenido') + '!</b> Su Telegram quedó vinculado' + (rol === 'admin' ? ' como <b>administrador</b>' : '') + '.\n\n' + TG_textoBienvenida_(), TG_tecladoFijo_());
      TG_enviar_(chatId, TG_textoMenu_(), TG_tecladoMenu_(chatId));
      TG_admins_(ss).forEach(function (a) { if (a.chatId !== chatId) TG_enviar_(a.chatId, '👤 ' + TG_esc_(nombre) + ' (ID ' + chatId + ') se vinculó al bot con un código.'); });
      return;
    }
    if (usuario && !usuario.activo) { TG_enviar_(chatId, '🔒 Su acceso está desactivado. Pida al administrador que lo active.'); return; }
    TG_enviar_(chatId, '🔒 <b>Asistente privado del grupo.</b>\nSu ID de Telegram es <code>' + chatId + '</code>.\n' +
      'Para usarlo envíe el código de 6 dígitos que da la hoja de Cobranzas (menú 🤖 Telegram → Vincular), o espere a que un administrador lo autorice.');
    if (!TG_yaVisto_('pide' + chatId)) {
      var k = TG_guardarBoton_({ t: 'alta', chat: chatId, nombre: nombre }, 86400);
      TG_admins_(ss).forEach(function (a) {
        TG_enviar_(a.chatId, '👤 <b>' + TG_esc_(nombre || 'Alguien') + '</b> (ID ' + chatId + (m.from && m.from.username ? ', @' + TG_esc_(m.from.username) : '') + ') quiere usar el bot.',
          [[{ text: '✅ Autorizar', callback_data: 'k:' + k }, { text: '🚫 Ignorar', callback_data: 'x' }]]);
      });
    }
    return;
  }
  TG_marcarUso_(ss, usuario);
  var ctx = { ss: ss, chatId: chatId, usuario: usuario, nombre: nombre, msgId: m.message_id,
    grupo: grupo, deId: m.from && m.from.id, efimeroId: m.ephemeral_message_id };   // 👻 comando efímero en un grupo
  try { if (m.text && TGEM_tg_(ctx, texto)) return; } catch (eEm) {}   // 🏢🔑 empresas y claves de IA: el mensaje con datos se borra al llegar (TG_Empresas.js) — antes que todo
  if (m.text && TGNV_tg_(ctx, texto)) return;   // 🟩 clave de NVIDIA: se borra el mensaje y se guarda oculta (TG_Nvidia.js) — antes que todo lo demás
  // ↩️ Respondió (citó) un mensaje: la IA recibe ese texto (o solo la parte que citó) para saber de qué habla.
  if (m.reply_to_message) ctx.citado = (m.quote && m.quote.text) || m.reply_to_message.text || m.reply_to_message.caption || '';
  // 🧩 "1 6 9" mientras el robot de Quesito espera la respuesta de un captcha.
  var capt = m.text && TGC_respuesta_(texto);
  if (capt) return TG_enviar_(chatId, capt);
  // 🔎 "ruc CORPORACION EMPRESA E": RUC por nombre (tus facturas y el padrón de SUNAT, RucPorNombre.js).
  if (m.text && /^ruc\s+(de\s+|del\s+)?[a-záéíóúñ&]/i.test(texto)) return TG_enviar_(chatId, RPN_consulta_(ss, texto, { origen: 'tg', chat: chatId }));

  // Archivos: fotos, documentos, notas de voz y audios.
  if (m.photo || m.document || m.voice || m.audio || m.video_note) return TG_alArchivo_(ctx, m, texto);
  if (m.sticker) { TG_enviar_(chatId, '😊'); return; }
  if (m.location || m.contact || m.video) { TG_enviar_(chatId, 'Por ahora entiendo textos, fotos, PDF, Excel y notas de voz.'); return; }
  if (!texto) return;

  // 🔎 Citó «¿Cuál es el RUC de X?» con el nombre completo o el RUC (TG_Procesados.js).
  var citaRuc = ctx.citado && texto.charAt(0) !== '/' && TGQ_citaEleccion_(chatId, ctx.citado);
  if (citaRuc) return TGQ_nombreTG_(ctx, citaRuc, texto);
  // Un asistente paso a paso que espera un dato (ej. el texto de un recordatorio).
  var ses = TG_sesion_(chatId);
  if (ses.esperando && texto.charAt(0) !== '/') return TG_alEsperado_(ctx, ses, texto);

  if (ses.procPend && texto.charAt(0) !== '/' && TGP_nombreDirectoTG_(ctx, ses, texto, m)) return;   // 🧾 "21-10-26 Edit"
  if (/^\/?(deshacer|desh[aá]z(lo)?|deshaga)\b/i.test(texto)) return TGU_preguntarTG_(ctx);   // ↩️ la última acción, todo
  if (/^\/comprobante\b/i.test(texto) && SCP_tg_(ctx, texto)) return;   // 🔎 /comprobante RUC F001-10892 EMPRESA E (SunatComprobante.js)
  if (texto.charAt(0) === '/') return TG_comando_(ctx, texto);
  var atajo = TG_ATAJOS_[texto];
  if (atajo) return TG_comando_(ctx, atajo);
  var dmOO = TGDM_onOff_(texto) || TGSD_onOff_(texto) || TG_kfOnOff_(texto) || TGX_onOff_(texto); if (dmOO) return TG_enviar_(chatId, TG_esc_(dmOO));   // ⚡ sire directo sí/no   // ⬇ menú de descargas sí/no (TG_Descargas.js)
  if (TGCO_tg_(ctx, texto)) return;   // 💰 «cobros» · «depósitos» · «cuenta X» · «avisó rosita 640»: hoja Cobros (TG_Cobros.js)
  if (TGD_tg_(ctx, texto)) return;   // 🤔 (abajo: 📊 pedido de Excel directo al robot, TG_ReporteVouchers.js)
  if (RVO_esPedido_(texto) && !TGQ_RX_.test(texto) && RVO_directoTG_(ctx, texto)) return;
  // el mensaje puede ser dos cosas: pregunta con botones (TG_Duda.js)
  if (TGM_RX_.test(texto)) {   // ⏱ «minutos»: consumo de GitHub del mes (TG_Minutos.js)
    try { return TG_enviar_(chatId, TG_esc_(TGM_respuesta_(TG_cfg_(ss)))); } catch (err) { return TG_enviar_(chatId, '⚠️ ' + TG_esc_(err.message)); }
  }
  if (MESA_RX_.test(texto)) {   // 🧩 «mesa»: enlace a la Mesa de conciliación (Mesa.js)
    try { var me = MESA_textoEnlace_('Telegram · ' + (nombre || chatId)); return TG_enviar_(chatId, '🧩 <b>Mesa de conciliación</b> (facturas ↔ vouchers): <a href="' + me.url + '">abrir</a>. Vale 6 horas desde el último uso; no la reenvíe.'); }
    catch (err) { return TG_enviar_(chatId, '⚠️ ' + TG_esc_(err.message)); }
  }
  if (IAT_tg_(ctx, texto)) return;   // 🤖 «ia»: la IA de cada tarea (TG_IATareas.js)
  if (VIG_tg_(ctx, texto) || VIG_tgCorregir_(ctx, texto)) return;   // 🔭 «modelos»: vigía de modelos de IA · «prueba 1 nOperacion=…» (TG_Vigia.js)
  if (LECT_tg_(ctx, texto)) return;   // 🧾 «lectores»: qué IA lee los vouchers y en qué orden (TG_Lectores.js)
  if (TGX_tg_(ctx, texto)) return;
  if (SCP_tg_(ctx, texto)) return;   // 🔎 «consulta en SUNAT la factura F001-10892 de …» (SunatComprobante.js)
  if (ECS_tg_(ctx, texto)) return;   // 📨 «estado de cuenta empresa e» (TG_EstadoCuenta.js)   // ⏱ «última ejecución» · «deshacer tanda» (TG_Tandas.js)
  if (TGRL_tg_(ctx, texto)) return;   // 🔁 "volver a leer Originales 2666" (TG_Releer.js)
  if (CTV_tg_(ctx, texto)) return;   // 🔁 "cambia el último a foto" (TG_CambiarTipo.js)
  if (TGQ_RX_.test(texto) && !RVO_esPedido_(texto)) return TGQ_tg_(ctx, texto);   // 📋 (un «Excel de vouchers procesados…» es reporte 📊) "procesados hoy sonia" (TG_Procesados.js)
  var vivo = TGEV_comando_(texto) || TGPC_comando_(texto);   // 📺 «en vivo sí/no» · 🖥 «en pc sí/no» (TG_EnVivo.js)
  if (vivo) return TG_enviar_(chatId, TG_esc_(vivo));
  if (TGG_datoTG_(ctx, texto)) return;   // 🚚 dato suelto para la guía abierta ("es privado", "peso 30000")
  if (TGG_atajoTG_(ctx, texto)) return;   // 🚚 "emite la guía de remisión" (antes o después de las fotos) · "listo"
  if (TGR_constanciaTG_(ctx, texto)) return;   // 📄 «envíame la constancia de retención de la F003-37515 / del voucher Fotos!362 / del E001-90»
  if (TGR_atajoTG_(ctx, texto)) return;
  if (TGR_completarTG_(ctx, texto)) return;   // ✏️ «completa el voucher Fotos!362 (con F003-37515)»   // 🧾 "emite la retención de F001-215" (o citando el mensaje)
  TG_preguntar_(ctx, texto, []);
}

/* ============================================================ sesión (memoria de la conversación) */

function TG_sesion_(chatId) {
  var s = CacheService.getScriptCache().get('tg_s_' + chatId);
  var ses = s ? JSON.parse(s) : null;
  return ses || { hist: [], adj: [], esperando: null };
}

function TG_guardarSesion_(chatId, ses) {
  ses.hist = (ses.hist || []).slice(-6).map(function (h) { return { p: String(h.p).slice(0, 600), r: String(h.r).slice(0, 1500) }; });
  ses.adj = (ses.adj || []).slice(-8);
  var s = JSON.stringify(ses);
  if (s.length > 90000) { ses.hist = ses.hist.slice(-2); s = JSON.stringify(ses); }
  CacheService.getScriptCache().put('tg_s_' + chatId, s, 21600);   // la conversación se recuerda 6 horas
}

/* ============================================================ comandos */

// Botones del teclado fijo (abajo del chat) → comando.
var TG_ATAJOS_ = {
  '📊 Resumen': '/resumen', '📋 Menú': '/menu', '💰 Por cobrar': '/cobrar', '💸 Por pagar': '/pagar',
  '📬 SUNAT': '/notificaciones', '⬇ Descargar': '/descargar', '❓ Ayuda': '/ayuda',
  'nvidia': '/nvidia', 'Nvidia': '/nvidia', 'NVIDIA': '/nvidia',   // 🟩 probar modelos de NVIDIA (TG_Nvidia.js)
  'cancelar': '/cancelar', 'Cancelar': '/cancelar', 'CANCELAR': '/cancelar', 'detener': '/cancelar', 'Detener': '/cancelar', 'parar': '/cancelar', 'Parar': '/cancelar',   // ✖ TG_Cancelar.js
};

function TG_tecladoFijo_() {
  return { keyboard: [[{ text: '📊 Resumen' }, { text: '💰 Por cobrar' }, { text: '💸 Por pagar' }],
    [{ text: '📬 SUNAT' }, { text: '⬇ Descargar' }, { text: '📋 Menú' }]],
    resize_keyboard: true, is_persistent: true, input_field_placeholder: 'Pregunte lo que quiera o mande una foto…' };
}

/**
 * 🧾 Portal de Vouchers (vouchers_portal/): su dirección la deja el portal en los metadatos de la hoja de Vouchers ('PV_WEB').
 * En el chat privado se abre como Mini App (dentro de Telegram, botón web_app); en un grupo, como enlace normal.
 */
function TG_urlPortal_() {
  var c = CacheService.getScriptCache(), u = c.get('TG_URL_PORTAL2');
  if (u) return u === '-' ? '' : u;
  u = '';
  try {
    var id = leerConfig_(ssPrincipal_()).idVouchers;
    var libro = id ? SpreadsheetApp.openById(id) : null;
    var m = libro ? libro.createDeveloperMetadataFinder().withKey('PV_WEB').find() : [];
    if (m.length) u = 'https://script.google.com/macros/s/' + m[0].getValue() + '/exec';
    // 🧾 la Mini App propia (GitHub Pages: sin el aviso de Google, entra sin PIN, lector de QR), si ya está publicada
    var mi = libro ? libro.createDeveloperMetadataFinder().withKey('PV_MINIAPP').find() : [];
    if (mi.length) {
      var rm = UrlFetchApp.fetch(mi[0].getValue(), { muteHttpExceptions: true, followRedirects: true });
      if (rm.getResponseCode() === 200 && /PV_MINI/.test(rm.getContentText())) u = mi[0].getValue();
    }
  } catch (e) { console.warn('Portal de Vouchers: ' + e.message); }
  c.put('TG_URL_PORTAL2', u || '-', u && /github\.io/.test(u) ? 21600 : 900);
  return u;
}
function TG_botonPortal_(chatId) {
  var u = TG_urlPortal_();
  if (!u) return null;
  var privado = /^\d+$/.test(String(chatId || ''));   // chat privado: id positivo (los grupos son negativos)
  return privado ? { text: '🧾 Portal de Vouchers', web_app: { url: u } } : { text: '🧾 Portal de Vouchers', url: u };
}

function TG_tecladoMenu_(chatId) {
  var bp = TG_botonPortal_(chatId);
  return (bp ? [[bp]] : []).concat([
    [{ text: '📊 Resumen de hoy', callback_data: 'c:resumen' }, { text: '📌 Tablero fijo', callback_data: 'c:tablero' }],
    [{ text: '💰 Por cobrar', callback_data: 'c:cobrar' }, { text: '💸 Por pagar', callback_data: 'c:pagar' }, { text: '⏰ Vencidas', callback_data: 'c:vencidas' }],
    [{ text: '💰 Cobros: depósitos y clientes', callback_data: 'c:cobros' }],
    [{ text: '📬 Buzón SUNAT', callback_data: 'c:notificaciones' }, { text: '🏦 Detracciones', callback_data: 'c:detracciones' }],
    [{ text: '🧾 Retenciones', callback_data: 'c:retenciones' }, { text: '🧑‍💼 Honorarios', callback_data: 'c:honorarios' }],
    [{ text: '⚙️ Estado descargas', callback_data: 'c:estado' }, { text: '⬇ Descargar de SUNAT', callback_data: 'c:descargar' }],
    [{ text: '🔄 Recalcular cobranzas', callback_data: 'c:actualizar' }, { text: '💱 Tipo de cambio', callback_data: 'c:tc' }],
    [{ text: '🧾 Lectores de vouchers (qué IA lee)', callback_data: 'c:lectores' }],
    [{ text: '⏰ Recordatorios', callback_data: 'c:recordatorios' }, { text: '🔔 Mis avisos', callback_data: 'c:avisos' }, { text: '❓ Ayuda', callback_data: 'c:ayuda' }],
  ]);
}

function TG_textoMenu_() {
  return '📋 <b>Menú</b> · elija una opción o simplemente <b>escríbame</b> su pregunta, mande una <b>foto/PDF</b> o una <b>nota de voz</b>.';
}

function TG_textoBienvenida_() {
  return 'Soy el asistente de <b>Cuentas por Cobrar y Pagar</b> del grupo. Puede:\n' +
    '💬 <b>Preguntarme lo que quiera</b>: <i>"¿cuánto nos debe Empresa E?"</i>, <i>"facturas vencidas de EMPRESA A"</i>, <i>"¿se pagó la detracción de la F002-6757?"</i>\n' +
    '📷 <b>Mandar fotos o PDF</b> de vouchers, facturas o notificaciones (con o sin pregunta): los leo, los cruzo y le digo qué falta.\n' +
    '🎤 <b>Hablarme</b> con una nota de voz.\n' +
    '⬇ <b>Pedir descargas a SUNAT</b> y ver si las automáticas corrieron.\n' +
    '🔔 <b>Recibir avisos</b>: notificaciones SUNAT nuevas, detracciones, retenciones, vencimientos, errores.\n' +
    '⏰ <b>Recordatorios</b>: <i>"recuérdame el lunes 9am pagar AFP"</i>.';
}

function TG_comando_(ctx, texto) {
  var m = texto.replace(/^\//, '').split(/\s+/);
  var cmd = m[0].toLowerCase().replace(/@.*$/, '');
  var arg = m.slice(1).join(' ').trim();
  var chatId = ctx.chatId;
  switch (cmd) {
    case 'start':
      TG_enviar_(chatId, '👋 <b>Hola' + (ctx.nombre ? ', ' + TG_esc_(ctx.nombre.split(' ')[0]) : '') + '.</b> ' + TG_textoBienvenida_(), TG_tecladoFijo_());
      return TG_menuTarjeta_(ctx, '');
    case 'menu': return TG_menuTarjeta_(ctx, arg);   // 🪪 menú por secciones en un solo mensaje (TG_Tarjeta.js)
    case 'tablero': return TGT_enviar_(ctx);   // 📊 tablero fijo que se actualiza solo (TG_Tablero.js)
    case 'portal': {   // 🧾 el Portal de Vouchers dentro de Telegram (Mini App)
      var bp = TG_botonPortal_(chatId);
      if (!bp) return TG_enviar_(chatId, '⚠️ Todavía no encuentro la dirección del Portal de Vouchers (se registra al publicarlo).');
      return TG_enviar_(chatId, '🧾 <b>Portal de Vouchers</b>: buscar, subir con la cámara, corregir, 🔎 Identificar RUC y 🧠 IA, sin salir de Telegram. La primera vez entre con su usuario y PIN del portal; después entra solo.\n📷 Para fotos de vouchers también puede mandarlas aquí mismo, con la cámara de Telegram (📎 → Cámara).', bp.web_app ? [[bp], [{ text: '🌐 Abrir en el navegador (para el escáner de Drive)', url: bp.web_app.url }]] : [[bp]]);
    }
    case 'ayuda': case 'help': case 'instrucciones': return AYU_telegram_(ctx, arg);   // ❓ Centro de ayuda por temas (Ayuda.js)
    case 'resumen': case 'hoy': return TG_enviarResumen_(ctx);
    case 'cobros': case 'depositos': if (TGCO_tg_(ctx, cmd === 'depositos' ? 'depositos' : 'cobros')) return; break;   // 💰 hoja de Cobros
    case 'cobrar': return TG_enviarCartera_(ctx, 'Por cobrar', arg);
    case 'pagar': return TG_enviarCartera_(ctx, 'Por pagar', arg);
    case 'vencidas': return TG_enviarVencidas_(ctx, arg);
    case 'vencimientos': case 'obligaciones': case 'cronograma': return TGV_comando_(ctx, arg);
    case 'notificaciones': case 'buzon': case 'sunat': return TG_enviarNotificaciones_(ctx, arg);
    case 'detracciones': return TG_enviarDetracciones_(ctx, arg);
    case 'retenciones': return TG_enviarRetenciones_(ctx, arg);
    case 'emitir': case 'retener': case 'cre': return TGR_comandoTG_(ctx);   // 🧾 comprobantes de retención por emitir
    case 'emitirwa': return TGR_emitirWA_(ctx, arg);
    case 'guia': case 'gre': return TGG_atajoTG_(ctx, '/guia ' + arg);   // 🚚 guía de remisión por SUNAT
    case 'pdf': if (TGG_atajoTG_(ctx, '/pdf guía ' + arg)) return; break;   // 📄 PDF de una guía emitida
    case 'procesados': case 'procesado': return TGQ_tg_(ctx, 'procesados ' + (arg || ''));   // sin nada = hoy y, si hoy no hay, lo último   // 📋 vouchers procesados por tanda
    case 'honorarios': return TG_enviarHonorarios_(ctx, arg);
    case 'estado': return TG_enviarEstado_(ctx, arg);
    case 'descargar': return TG_asistenteDescarga_(ctx, null);
    case 'ia': return IAT_tg_(ctx, 'ia') || TG_enviar_(chatId, 'Solo para administradores.');   // 🤖 IA de cada tarea (TG_IATareas.js)
    case 'modelos': case 'modelo': return VIG_tg_(ctx, 'modelos ' + (arg || '')) || TG_enviar_(chatId, 'Solo para administradores.');   // 🔭 vigía de modelos (TG_Vigia.js)
    case 'cuenta': case 'estadodecuenta': case 'edc': return ECS_buscarTG_(ctx, arg);   // 📨 estado de cuenta de un proveedor o cliente
    case 'ultima': case 'ultimaejecucion': return TGX_ultimaTG_(ctx);   // ⏱ última vuelta de la hoja de Vouchers (TG_Tandas.js)
    case 'tandas': return TGX_listaTG_(ctx);   // 🗑 deshacer una tanda de vouchers
    case 'lectores': case 'lector': return LECT_tg_(ctx, 'lectores ' + (arg || '')) || TG_enviar_(chatId, 'Solo para administradores.');   // 🧾 lectores de vouchers (TG_Lectores.js)
    case 'empresa': case 'empresas': return TGEM_empComando_(ctx);   // 🏢 empresa nueva o cambio (TG_Empresas.js)
    case 'claveia': case 'clave_ia': case 'claves': return TGEM_iaComando_(ctx);   // 🔑 claves de IA para todas las hojas (TG_Empresas.js)
    case 'nvidia': return TGNV_comando_(ctx);   // 🟩 probar modelos gratis de NVIDIA y elegir uno (TG_Nvidia.js)
    case 'sire': return TGS_comandoTG_(ctx, arg);   // ⚡ SIRE solo reporte (rápido): /sire empresa e 202601-202609
    case 'ruc': return TG_enviar_(chatId, RPN_consulta_(ctx.ss, arg, { origen: 'tg', chat: chatId }));   // 🔎 RUC por nombre
    case 'actualizar': return TG_actualizarCobranzas_(ctx);
    case 'tc': case 'cambio': return TG_enviarTipoCambio_(ctx);
    case 'recordatorios': return TG_enviarRecordatorios_(ctx);
    case 'recordar': case 'recuerdame':
      if (arg) return TG_preguntar_(ctx, 'Crea un recordatorio: ' + arg, []);
      var ses = TG_sesion_(chatId); ses.esperando = { tipo: 'recordar' }; TG_guardarSesion_(chatId, ses);
      return TG_enviar_(chatId, '⏰ ¿Qué le recuerdo y cuándo? Ej.: <i>"el 20 a las 9am declarar IGV de EMPRESA E"</i>');
    case 'avisos': return TG_enviarAvisos_(ctx, null);
    case 'libreta': case 'tabla': case 'hoja': return TGL_tg_(ctx);   // 📝 tabla de celdas dentro de Telegram (TG_Libreta.js)
    case 'cancelar': case 'detener': case 'parar': case 'stop':   // ✖ cancela todo lo pendiente (TG_Cancelar.js)
      return TG_enviar_(chatId, TGK_texto_(TGK_cancelar_(ctx.ss, chatId)));
    case 'olvidar': case 'nuevo': case 'reset':
      var canc = [];
      try { canc = TGK_cancelar_(ctx.ss, chatId); } catch (e) { console.warn('Cancelar al olvidar: ' + e.message); }   // ✖ que nada pendiente se registre solo después
      TG_guardarSesion_(chatId, { hist: [], adj: [], esperando: null });
      return TG_enviar_(chatId, '🧹 Listo, empezamos una conversación nueva (olvidé lo anterior y los archivos que me mandó).' + (canc.length ? '\n\n' + TGK_texto_(canc) : ''));
    case 'id': return TG_enviar_(chatId, 'Su ID de Telegram: <code>' + chatId + '</code>');
    case 'usuarios':
      if (ctx.usuario.rol !== 'admin') return TG_enviar_(chatId, 'Solo para administradores.');
      return TG_enviarUsuarios_(ctx);
    case 'buscar': if (arg) return TG_preguntar_(ctx, 'Busca en todas las fuentes: ' + arg, []); break;
    case 'voucher': case 'vouchers': {
      // /voucher Originales!2326 [Fotos!12 …] [original] [diag] → manda la foto directo (sin IA); diag = paso a paso
      var fil = TG_filasVoucherEn_(ctx.ss, arg);
      if (!fil.length) return TG_enviar_(chatId, 'Escriba la fila del voucher, por ejemplo: <code>/voucher Originales!2326</code>  (agregue <code>original</code> para el PDF completo o <code>diag</code> para ver el detalle).');
      var resto = arg.replace(/[^\s!]+\s*!\s*\d+/g, ' ');
      return TG_mandarVouchers_(ctx, fil, /\b(original|pdf|completo)\b/i.test(resto) ? 'original' : 'imagen', /\bdiag/i.test(resto));
    }
  }
  if (arg || cmd.length > 2) return TG_preguntar_(ctx, texto.replace(/^\//, ''), []);
  return TG_enviar_(chatId, 'No conozco ese comando. ' + TG_textoMenu_(), TG_tecladoMenu_(chatId));
}

function TG_textoAyuda_() {
  return '❓ <b>Qué puedo hacer</b>\n\n' +
    '💬 <b>Pregúnteme en sus palabras</b> (texto o 🎤 voz). Busco en Cuentas por Cobrar y Pagar, vouchers, SIRE, retenciones, detracciones, honorarios, el Buzón SUNAT y las descargas. Ejemplos:\n' +
    '• <i>¿Cuánto nos debe EMPRESA E y desde cuándo?</i>\n• <i>Facturas de ALIF por pagar con su detracción</i>\n• <i>¿Qué notificaciones llegaron esta semana a EMPRESA A?</i>\n' +
    '• <i>¿Cuánto IGV por pagar tiene EMPRESA B en setiembre?</i>\n• <i>Mándame la constancia de la detracción de la F002-6757</i>\n• <i>Concilia los vouchers sin usar de EMPRESA D</i>\n\n' +
    '📷 <b>Fotos y PDF</b>: mande un voucher, factura, estado de cuenta o notificación. Si escribe algo junto a la foto, respondo eso; si no, le pregunto qué hacer ' +
    '(analizar y cruzar, o registrarlo en el Sistema de Vouchers). Si falta un dato en la hoja de vouchers, se lo propongo y usted toca ✅ para escribirlo.\n\n' +
    '📊 Las listas largas se las mando también en <b>Excel</b>.\n' +
    '⬇ <b>/descargar</b> pide a SUNAT (SIRE, retenciones, honorarios, buzón, detracciones) · <b>/estado</b> dice si las automáticas corrieron.\n' +
    '⚡ <b>/sire</b> baja solo el reporte del SIRE, rápido (ej. <code>/sire empresa e 202601-202609</code>, <code>/sire todas mes anterior</code>).\n' +
    '🔔 <b>/avisos</b> elige qué le aviso solo · ⏰ <b>/recordatorios</b> · 📝 <b>/libreta</b> tabla de celdas aquí mismo · 🧹 <b>/olvidar</b> empieza de cero · ✖ <b>/cancelar</b> detiene todo lo pendiente.\n\n' +
    '🔒 Solo consulto y propongo: nunca pago ni presento nada en SUNAT, y lo que se escribe en las hojas siempre se lo pregunto antes.';
}

/** Respuesta a algo que el bot estaba esperando (paso a paso). */
function TG_alEsperado_(ctx, ses, texto) {
  var e = ses.esperando;
  ses.esperando = null;
  TG_guardarSesion_(ctx.chatId, ses);
  if (e.tipo === 'recordar') return TG_preguntar_(ctx, 'Crea un recordatorio: ' + texto, []);
  if (e.tipo === 'lect_agregar') return LECT_altaTG_(ctx, texto);
  if (e.tipo === 'dm_comp') return SCP_tg_(ctx, '/comprobante ' + texto) || TG_preguntar_(ctx, 'Consulta en SUNAT el comprobante ' + texto, []);   // 🔎 TG_Descargas.js
  if (e.tipo === 'ecs_q') return ECS_buscarTG_(ctx, texto);   // 📨 nombre o RUC para el estado de cuenta   // ➕ IA nueva para leer vouchers (TG_LectoresExtra.js)
  if (e.tipo === 'pregunta_adj') return TG_preguntar_(ctx, texto, e.adj || []);
  if (e.tipo === 'entrega') return TGE_alTextoTG_(ctx, e, texto);
  if (e.tipo === 'procnombre') return TGP_alNombreTG_(ctx, e, texto);
  if (e.tipo === 'tgqnombre') {   // 🔎 RUC con otro nombre (TG_Procesados.js); "procesados …" sigue siendo una consulta nueva
    if (TGQ_RX_.test(texto)) return TGQ_tg_(ctx, texto);
    return TGQ_nombreTG_(ctx, e.acc, texto);
  }
  if (e.tipo === 'gre') { if (TGG_editarTG_(ctx, e.id, texto, e.pregunta)) return; return TG_preguntar_(ctx, texto, []); }   // 🚚 ✏️ corregir la guía
  return TG_preguntar_(ctx, texto, []);
}

/* ============================================================ archivos (fotos, PDF, voz) */

function TG_alArchivo_(ctx, m, texto) {
  var chatId = ctx.chatId;
  var fileId, nombre, voz = false;
  if (m.photo) { var g = m.photo[m.photo.length - 1]; fileId = g.file_id; nombre = 'foto ' + m.message_id + '.jpg'; }
  else if (m.document) { fileId = m.document.file_id; nombre = m.document.file_name || ('archivo ' + m.message_id); }
  else if (m.voice || m.audio || m.video_note) { var a = m.voice || m.audio || m.video_note; fileId = a.file_id; nombre = (m.audio && m.audio.file_name) || ('voz ' + m.message_id + '.ogg'); voz = true; }
  if (!voz && TGB_intentar_(ctx, m, nombre)) return;   // 📥 más de 20 MB: lo baja un robot (TG_Grandes.js)
  var blob;
  try { blob = TG_bajarArchivo_(fileId, nombre); } catch (e) { return TG_enviar_(chatId, '⚠️ No pude bajar el archivo: ' + TG_esc_(e.message)); }

  if (voz) {
    TG_accion_(chatId, 'typing');
    var dicho;
    try { dicho = TG_transcribir_(ctx.ss, blob); } catch (e) { return TG_enviar_(chatId, '⚠️ No pude entender el audio: ' + TG_esc_(e.message) + '\nPuede escribirme la pregunta.'); }
    if (!dicho) return TG_enviar_(chatId, '🎤 No escuché nada claro. ¿Me lo repite o lo escribe?');
    TG_enviar_(chatId, '🎤 <i>' + TG_esc_(dicho) + '</i>', null, { silencioso: true, responderA: ctx.msgId });
    var ses0 = TG_sesion_(chatId);
    if (ses0.esperando) return TG_alEsperado_(ctx, ses0, dicho);
    if (TG_ATAJOS_[dicho]) return TG_comando_(ctx, TG_ATAJOS_[dicho]);
    if (TGG_datoTG_(ctx, dicho)) return;   // 🚚 lo dicho es para la guía abierta
    if (TGCO_tg_(ctx, dicho)) return;   // 💰 Cobros dictado
    if (SCP_tg_(ctx, dicho)) return;   // 🔎 consulta de un comprobante en SUNAT dictada
    return TG_preguntar_(ctx, dicho, []);
  }

  var mime = blob.getContentType() || TG_mimePorNombre_(nombre) || 'application/octet-stream';
  if (!/^image\/|pdf|spreadsheet|csv|excel|text\//i.test(mime) && !/\.(xlsx|csv|txt|pdf|jpe?g|png)$/i.test(nombre)) {
    return TG_enviar_(chatId, '⚠️ Ese tipo de archivo (' + TG_esc_(mime) + ') no lo puedo leer. Mande foto, PDF, Excel (.xlsx), CSV o texto.');
  }
  if (/^\s*(nvidia|comparar)\b/i.test(texto || '') && /^image\/|pdf/i.test(mime)) return TGNV_voucher_(ctx, blob, mime, m);   // 🧪 «nvidia»: comparar lectura Gemini vs NVIDIA (TG_Nvidia.js)
  // Se guarda en la carpeta temporal de importaciones (se borra sola a los 7 días), como el 💬 Chat de la hoja.
  var grupo = m.media_group_id ? 'g' + m.media_group_id : 'm' + m.message_id;
  var marca = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HHmm');
  var f = IMP_carpeta_(ctx.ss).createFile(blob.setName('telegram ' + grupo + ' ' + marca + ' - ' + nombre));
  var adj = { id: f.getId(), nombre: nombre, mime: mime, grupo: grupo, foto: !!m.photo, t: Date.now() };
  var ses = TG_sesion_(chatId);
  ses.adj = (ses.adj || []).concat([adj]);
  TG_guardarSesion_(chatId, ses);
  // 🚚 Antes escribió "emite guía": los archivos se juntan para la guía (sin preguntar qué hacer) hasta "listo".
  if (ses.greEsp && Date.now() - ses.greEsp < 10 * 60000 && !texto) {
    if (!m.media_group_id || !TG_yaVisto_('albumgre' + m.media_group_id))
      TG_enviar_(chatId, '📎 Recibido para la guía. Cuando termine de mandar todo escriba <b>listo</b>.', null, { silencioso: true });
    return;
  }

  if (texto && TGG_PIDE_RX_.test(texto)) return TGG_desdeAdjTG_(ctx, TG_adjDelGrupo_(ctx.ss, grupo, adj), texto);   // 🚚 fotos + "guía"
  if (texto) return TG_preguntar_(ctx, texto, TG_adjDelGrupo_(ctx.ss, grupo, adj));
  // Sin pregunta: se pregunta qué hacer (una sola vez por álbum de fotos).
  if (m.media_group_id && TG_yaVisto_('album' + m.media_group_id)) return;
  var k = TG_guardarBoton_({ t: 'adj', grupo: grupo, adj: adj, desc: m.media_group_id ? 'sus archivos' : (m.photo ? 'la foto' : 'el archivo') });
  TG_cartaArchivo_({ ss: ctx.ss, chatId: chatId, usuario: ctx.usuario }, k, TG_leerBoton_(k), true);
}

/**
 * 🪪 «Recibí el archivo. ¿Qué hago?» como TARJETA (botones dentro del mensaje, TG_Tarjeta.js): cada paso
 * (¿qué es? → ¿de quién son?) se transforma en el MISMO mensaje, con «← Atrás».
 */
function TG_cartaArchivo_(ctx, k, datos, nuevo) {
  var ch = ctx.chatId, b = function (t, op, st) { var o = { text: t, callback_data: 'k:' + k + ':' + op }; if (st) o.style = st; return o; };
  return TG_tarjeta_(ctx, '📎 <b>Recibí ' + (datos.desc || 'el archivo') + '.</b> ¿Qué hago?', [
    [b('📥 Registrar como voucher', 'vou', 'primary')],
    [b('💰 Es un cobro de un cliente', 'cob')],
    [b('🧾 Procesar documento (registrar y completar factura)', 'proc')],
    [b('🔎 Analizar y cruzar con las hojas', 'ana')],
    TGG_abierta_(ch) ? [b('🚚 Agregar a la guía ' + TGG_abierta_(ch), 'grea'), b('🚚 Guía nueva', 'gre')] : [b('🚚 Guía de remisión (SUNAT)', 'gre')],
    [b('✍️ Le escribo mi pregunta', 'preg', 'link')]
  ], { nuevo: !!nuevo });
}

/** Todos los archivos de un álbum (llegan en mensajes separados). */
function TG_adjDelGrupo_(ss, grupo, uno) {
  if (grupo.charAt(0) !== 'g') return uno ? [uno] : [];
  var res = [];
  var it = IMP_carpeta_(ss).searchFiles('title contains "telegram ' + grupo + ' "');
  while (it.hasNext()) {
    var f = it.next();
    var n = f.getName().replace(/^telegram \S+ \S+ \S+ - /, '');
    res.push({ id: f.getId(), nombre: n, mime: f.getMimeType(), foto: /^image\//.test(f.getMimeType()) });
  }
  if (uno && !res.some(function (a) { return a.id === uno.id; })) res.push(uno);
  return res.slice(0, 10);
}

/** Nota de voz → texto: Gemini y, si falla, Groq Whisper (orden y modelos en /ia, TG_IATareas.js). */
function TG_transcribir_(ss, blob) {
  if (typeof IAT_transcribir_ === 'function') return IAT_transcribir_(blob);
  var props = PropertiesService.getScriptProperties();
  var clave = props.getProperty('CIA_KEY_GEMINIGOOGLE') || IA_clave_('Gemini (Google)');
  if (!clave) throw new Error('para entender audios hace falta la clave de Gemini (pestaña 🧠 Asistente IA → 🔑).');
  var mime = blob.getContentType();
  if (!/^audio\//.test(mime)) mime = 'audio/ogg';
  var t = IA_llamar_({ proveedor: 'Gemini (Google)', clave: clave, json: false, maxTokens: 1500,
    sistema: 'Transcribe exactamente lo que dice el audio, en español de Perú, sin agregar nada. Si no se entiende nada responde vacío.',
    texto: 'Transcribe este audio.', adjunto: { mime: mime, base64: Utilities.base64Encode(blob.getBytes()) } });
  return String(t || '').replace(/^["“]|["”]$/g, '').trim();
}

/** ⚡ Pide a la hoja de Vouchers procesar YA y arma una línea por archivo (Telegram y WhatsApp). */
function TG_procesarYResultado_(ss, hechos) {
  var t0 = Date.now(), rp = TGP_procesarYa_();   // ⏱ la hoja dice en qué se fue el tiempo
  var r = TG_lineasResultado_(ss, hechos);
  r.tt = TGP_textoTiempos_(rp, t0);
  return r;
}

/**
 * 📋 Una línea por voucher de esos archivos (lo que hay HOY en la hoja). Con muchos (un escaneo de 100 páginas) se resume:
 * la cuenta y los primeros. filasRuc = «pestaña|N° op|monto» de los nuevos (para 🔎 Identificar RUC).
 */
function TG_lineasResultado_(ss, hechos) {
  var idx = {};
  try { idx = TGU_indiceArchivos_(ss); } catch (e) {}
  var lineas = [], filasRuc = [], total = { nuevos: 0, rep: 0, mal: 0 };
  hechos.forEach(function (h) {
    var f = idx[h.nombre] || [];
    if (!f.length) {   // ¿se partió al reducir el peso? «nombre (parte 1 de 2).pdf»
      var base = String(h.nombre).replace(/\.pdf$/i, '');
      Object.keys(idx).forEach(function (n) { if (n.indexOf(base + ' (parte ') === 0) f = f.concat(idx[n]); });
    }
    if (!f.length) { lineas.push('⏳ ' + TG_esc_(h.nombre) + ': aún en cola (máx. 10 min' + (h.comprimir || h.mb > 45 ? '; 🗜 primero el robot le reduce el peso' : '') + ')'); return; }
    f.forEach(function (x) {
      if (/^\[DUPLICADO\]/.test(x.op)) { total.rep++; lineas.push('🔁 ' + TG_esc_(h.nombre) + ': <b>ya estaba registrado</b> en ' + x.hoja + '!' + x.fila + ' (no se volvió a registrar; quedó anotado en esa fila y el archivo en «🔁 Repetidos»)'); }
      else if (/^\[/.test(x.op)) { total.mal++; lineas.push('❌ ' + TG_esc_(h.nombre) + ': no se encontró un voucher legible'); }
      else {
        total.nuevos++;
        lineas.push('✅ <b>' + x.hoja + '!' + x.fila + '</b> · op ' + TG_esc_(x.op) + ' · ' + Number(x.monto || 0).toFixed(2));
        filasRuc.push([x.hoja, String(x.op || '').replace(/\D/g, ''), aNumero_(x.monto)].join('|'));
      }
    });
  });
  if (lineas.length > 12) {   // escaneo grande: la cuenta y los primeros 10
    lineas = ['<b>' + total.nuevos + '</b> voucher(s) nuevo(s)' + (total.rep ? ' · ' + total.rep + ' ya estaban' : '') + (total.mal ? ' · ' + total.mal + ' sin voucher legible' : '')]
      .concat(lineas.slice(0, 10), ['<i>… y ' + (lineas.length - 10) + ' más (en la hoja de Vouchers)</i>']);
  }
  return { lineas: lineas, filasRuc: filasRuc };
}

/** Botones del 📋 Resultado: ↩️ Deshacer y, si hay nuevos, 💬 ¿A qué facturas? y 🔎 Identificar RUC (los mismos del aviso de cada hora). */
function TG_botonesResultado_(filasRuc) {
  var f = [[{ text: '↩️ Deshacer', callback_data: 'k:' + TG_guardarBoton_({ t: 'deshacer' }) }]];
  if ((filasRuc || []).length) {
    f.push([{ text: '💬 ¿A qué facturas corresponden?', callback_data: 'k:' + TG_guardarBoton_({ t: 'sug', texto: 'Los vouchers registrados hoy: ¿a qué facturas corresponden y cuáles todavía no se usan en ninguna?' }, 86400) }]);
    f.push([{ text: '🔎 Identificar RUC de los proveedores', callback_data: 'k:' + TG_guardarBoton_({ t: 'tgqruc', filas: filasRuc.slice(0, 200) }, 86400) }]);
  }
  return f;
}

/** 📥 Copia los archivos a la carpeta de entrada del Sistema de Vouchers (su proceso automático los registra). */
function TG_registrarVouchers_(ctx, adjs) {
  var cfg = TG_cfg_(ctx.ss);
  var n = 0, errores = [], hechos = [];
  adjs.forEach(function (a) {
    try {
      var esFoto = a.pestana ? a.pestana === 'foto' : (a.foto || /^image\//.test(a.mime));   // 📂 elegida en "¿De quién son?"
      var destino = DriveApp.getFolderById(esFoto ? cfg.carpetaFotos : cfg.carpetaOriginales);
      var copia = DriveApp.getFileById(a.id).makeCopy(a.nombre, destino);
      if (a.comprimir) copia.setDescription('📦 comprimir (pedido)' + (a.comprimir === 'blanco' ? ' ✂️' : '') + ' · Telegram');   // ✂️ = también recortar blancos   // 🗜 Reducir peso: lo toma el robot de la hoja de Vouchers
      hechos.push({ id: copia.getId(), nombre: a.nombre, mb: a.mb || 0, comprimir: !!a.comprimir });
      n++;
    } catch (e) { errores.push(a.nombre + ': ' + e.message); }
  });
  if (hechos.length) TGU_anotar_(ctx.chatId, { desc: '📥 ' + hechos.length + ' voucher(s) a la hoja de Vouchers: ' + hechos.map(function (h) { return h.nombre; }).slice(0, 3).join(', '), archivos: hechos });
  // ⚡ Que la hoja de Vouchers los procese YA y se responda con el resultado (sin esperar su vuelta de 10 min).
  if (hechos.length && PropertiesService.getScriptProperties().getProperty('TGP_PROCESAR_URL')) {
    // ⏳ Un solo mensaje que se va actualizando (TG_Avance.js) y al final pasa a ser el 📋 Resultado
    var msg = TG_enviar_(ctx.chatId, '⏳ <b>Procesando</b>\n' + hechos.map(function (h) { return AVT_linea_(null, h.nombre); }).join('\n') + '\n<i>Este mensaje se actualiza solo.</i>');
    if (msg) AVT_seguir_(hechos, { canal: 'tg', chat: String(ctx.chatId), msg: msg });
    TG_accion_(ctx.chatId, 'typing');
    var t0 = Date.now(), rp = TGP_procesarYa_(), tt = TGP_textoTiempos_(rp, t0);
    if (msg && AVT_mostrarTG_('avtm_' + ctx.chatId + '_' + msg, { tt: tt })) return;
    var res = TG_lineasResultado_(ctx.ss, hechos);   // sin mensaje de avance: el resultado de siempre
    TG_enviar_(ctx.chatId, '📋 <b>Resultado</b>\n' + res.lineas.join('\n') + (tt ? '\n<i>' + TG_esc_(tt) + '</i>' : ''), TG_botonesResultado_(res.filasRuc));
    return;
  }
  TG_enviar_(ctx.chatId, (n ? '📥 <b>' + n + ' archivo(s) enviados al Sistema de Vouchers</b> (carpeta de entrada de ' +
    (adjs.some(function (a) { return a.foto; }) ? 'fotos' : 'originales') + '). Se registran en la próxima vuelta automática de esa hoja; ' +
    'después aparecen aquí y en Cobranzas.' : '') + (errores.length ? '\n⚠️ ' + TG_esc_(errores.join('; ')) : ''),
    [[{ text: '🔎 Analizarlos también', callback_data: 'k:' + TG_guardarBoton_({ t: 'adjs', adjs: adjs }) + ':ana' }]]);
}

/* ============================================================ botones */

function TG_alBoton_(ss, q) {
  var chatId = String(q.message && q.message.chat ? q.message.chat.id : q.from.id);
  var d = String(q.data || '');
  var usuario = TG_usuario_(ss, String(q.from.id)) || TG_usuario_(ss, chatId);
  if (!usuario || !usuario.activo) { TG_responderBoton_(q.id, '🔒 No autorizado', true); return; }
  if (TG_yaVisto_('b' + q.id)) return;
  TG_CB_ = { msgId: q.message && q.message.message_id, data: d, rm: q.message && q.message.reply_markup };   // ☑️ para dejar los botones grises (TG_Api.js)
  var ctx = { ss: ss, chatId: chatId, usuario: usuario, nombre: q.from.first_name || '', msgId: q.message && q.message.message_id, esBoton: true,
    grupo: !!(q.message && q.message.chat && q.message.chat.type !== 'private'), deId: q.from.id, botonId: q.id,
    efimeroMsg: q.message && q.message.ephemeral_message_id };   // 👻 botón tocado dentro de un mensaje efímero
  if (d === 'x') { TG_responderBoton_(q.id, 'Listo'); TG_llamar_('editMessageReplyMarkup', { chat_id: chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } }); return; }
  if (d.indexOf('c:') === 0) { TG_responderBoton_(q.id); return TG_comando_(ctx, '/' + d.slice(2)); }
  if (d.indexOf('tgem:') === 0) { TG_responderBoton_(q.id); return TGEM_boton_(ctx, d.slice(5)); }   // 🏢🔑 TG_Empresas.js
  if (d.indexOf('mc:') === 0) {   // 🪪 opción del 📋 Menú en tarjeta: la respuesta va aparte y el menú queda (TG_Tarjeta.js)
    TG_responderBoton_(q.id);
    var cm = { }; Object.keys(ctx).forEach(function (k) { cm[k] = ctx[k]; }); cm.esBoton = false; cm.msgId = null; cm.botonId = null;
    return TG_comando_(cm, '/' + d.slice(3));
  }
  if (d.indexOf('m:') === 0) { TG_responderBoton_(q.id); return TG_menuBoton_(ctx, d.slice(2)); }   // 🪪 navegación del menú

  if (d.indexOf('av:') === 0) { TG_responderBoton_(q.id); return TG_enviarAvisos_(ctx, d.slice(3)); }
  if (d.indexOf('dm:') === 0) { TG_responderBoton_(q.id, d === 'dm:no' ? 'Ese mes todavía no se puede' : undefined); return TGDM_boton_(ctx, d.slice(3)); }   // ⬇ TG_Descargas.js
  if (d.indexOf('dw:') === 0) { TG_responderBoton_(q.id); return TG_asistenteDescarga_(ctx, d.slice(3)); }
  if (d.indexOf('f:') === 0) { TG_responderBoton_(q.id, '📎 Enviando…'); return TG_mandarArchivo_(ctx, d.slice(2), ''); }
  if (d.indexOf('v:') === 0) { TG_responderBoton_(q.id, '🖼 Enviando el voucher…'); return TG_mandarVoucher_(ctx, d.slice(2), 'imagen'); }
  if (d.indexOf('rr:') === 0) { TG_responderBoton_(q.id); return TG_reintentarRun_(ctx, { id: d.slice(3), nombre: 'la descarga' }); }
  if (d.indexOf('emp:') === 0) {   // cartera de una empresa: emp:<lado>:<ruc>
    TG_responderBoton_(q.id);
    var p = d.split(':');
    return TG_enviarCartera_(ctx, p[1] === 'c' ? 'Por cobrar' : 'Por pagar', p[2]);
  }
  if (d.indexOf('k:') !== 0) { TG_responderBoton_(q.id); return; }
  var partes = d.split(':');
  var datos = TG_leerBoton_(partes[1]);
  var op = partes[2] || '';
  if (!datos) { TG_responderBoton_(q.id, '⌛ Este botón ya venció (duran 6 horas). Vuelva a pedirlo.', true); return; }
  TG_responderBoton_(q.id);
  switch (datos.t) {
    case 'alta':
      if (usuario.rol !== 'admin') return TG_enviar_(chatId, 'Solo un administrador puede autorizar.');
      TG_agregarUsuario_(ss, datos.chat, datos.nombre, 'usuario');
      TG_editar_(chatId, ctx.msgId, '✅ ' + TG_esc_(datos.nombre) + ' (ID ' + datos.chat + ') quedó autorizado.');
      TG_enviar_(datos.chat, '✅ <b>Un administrador le dio acceso.</b>\n\n' + TG_textoBienvenida_(), TG_tecladoFijo_());
      return TG_enviar_(datos.chat, TG_textoMenu_(), TG_tecladoMenu_(datos.chat));
    case 'baja':
      if (usuario.rol !== 'admin') return;
      TG_desactivarUsuario_(ss, datos.chat);
      return TG_editar_(chatId, ctx.msgId, '🚫 ' + TG_esc_(datos.nombre) + ' ya no puede usar el bot (puede reactivarlo en la pestaña ' + TG_HOJA_ + ').');
    case 'adj': case 'adjs':
      var adjs = datos.adjs || TG_adjDelGrupo_(ss, datos.grupo, datos.adj);
      var kA = partes[1], bA = function (t, o, st) { var x = { text: t, callback_data: 'k:' + kA + ':' + o }; if (st) x.style = st; return x; };
      if (op === 'atras') return TG_cartaArchivo_(ctx, kA, datos);   // ← Atrás: vuelve a «¿Qué hago?» en el mismo mensaje
      if (op === 'vou' && TGP_hayVariasPaginas_(adjs)) {   // PDF de varias páginas: ¿lote de vouchers o voucher + factura? (mismo mensaje)
        return TG_tarjeta_(ctx, '📄 <b>El PDF tiene varias páginas. ¿Qué es?</b>\n\n' +
          '📚 <b>Varios vouchers</b>: escaneo de varios vouchers (frente y, si tiene algo escrito, su reverso justo después).\n' +
          '📄 <b>Un voucher con su factura</b>: registra solo la página del voucher y completa la factura.', [
          [bA('📚 Varios vouchers (con sus reversos ✍️)', 'voul', 'primary')],
          [bA('📄 Un voucher con su factura', 'vou1')],
          [bA('← Atrás', 'atras', 'link')]]);
      }
      if (op === 'voul') return TGE_preguntarTG_(ctx, adjs, kA, '📚 <i>Varios vouchers: los reversos con algo escrito a mano pasan a «✍️ Anotación».</i>');
      if (op === 'vou') return TGE_preguntarTG_(ctx, adjs, kA);   // 🏷 ¿de quién son? (en el mismo mensaje)
      // la tarjeta queda con lo elegido y sin botones (para no tocar dos veces)
      var ELEG = { cob: '💰 Cobro de un cliente', vou1: '📄 Un voucher con su factura', proc: '🧾 Procesar documento', ana: '🔎 Analizar y cruzar', gre: '🚚 Guía de remisión', grea: '🚚 Agregar a la guía', preg: '✍️ Su pregunta' };
      TG_tarjeta_(ctx, '📎 <b>Recibí ' + (datos.desc || (adjs.length > 1 ? 'sus archivos' : 'el archivo')) + '.</b> → ✔ ' + (ELEG[op] || op), []);
      if (op === 'vou1') {
        TG_enviar_(ctx.chatId, '📄 Lo reviso con IA para registrar <b>solo el voucher</b> y completar la factura.');
        return TGP_iniciarTG_(ctx, adjs);
      }
      if (op === 'cob') return TGCO_fotos_(ctx, adjs);   // 💰 va a la hoja de Cobros, no a los vouchers de pagos
      if (op === 'proc') return TGP_iniciarTG_(ctx, adjs);
      if (op === 'gre') return TGG_desdeAdjTG_(ctx, adjs, '');
      if (op === 'grea') return TGG_agregarTG_(ctx, adjs);
      if (op === 'preg') {
        var ses = TG_sesion_(chatId); ses.esperando = { tipo: 'pregunta_adj', adj: adjs }; TG_guardarSesion_(chatId, ses);
        return TG_enviar_(chatId, '✍️ Escriba (o diga 🎤) su pregunta sobre ' + (adjs.length > 1 ? 'esos ' + adjs.length + ' archivos' : 'ese archivo') + '.');
      }
      return TG_preguntar_(ctx, '', adjs);
    case 'sug': return TG_preguntar_(ctx, datos.texto, []);
    case 'duda': return TGD_alBotonTG_(ctx, datos, op);   // 🤔 eligió qué quería decir (TG_Duda.js)
    case 'rlee': return TGRL_botonTG_(ctx, datos, op);   // 🔁 volver a leer una página (TG_Releer.js)
    case 'tgqruc': return TGQ_tg_(ctx, 'procesados', datos.filas || []);
    case 'tgx': return TGX_alBoton_(ctx, datos);
    case 'scp': return SCP_alBoton_(ctx, datos);   // 🔎 comprobante consultado en SUNAT (SunatComprobante.js)
    case 'cob': if (datos.aparte) { ctx.esBoton = false; } return TGCO_boton_(ctx, datos);   // 💰 hoja de Cobros (TG_Cobros.js)
    case 'ecs': return ECS_alBoton_(ctx, datos);   // 📨 estado de cuenta con filtros (TG_EstadoCuenta.js)   // ⏱ última ejecución y 🗑 deshacer una tanda (TG_Tandas.js)   // 🔎 RUC de los vouchers del aviso (TG_Procesados.js)
    case 'cambios': return TG_aplicarCambios_(ctx, datos, op);
    case 'rucelige': return TGQ_eligeTG_(ctx, datos, op);
    case 'tgrcomp': return TGR_compBotonTG_(ctx, datos, op);   // ✏️ completar vouchers: todo / solo RUC / otra factura (TG_Retener.js)
    case 'consunat':   // 🚀 bajar la constancia de retención de SUNAT (TG_Retener.js)
      TG_llamar_('editMessageReplyMarkup', { chat_id: chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } });
      try { return TG_enviar_(chatId, TG_esc_(TGR_pedirSunat_(datos, chatId))); } catch (e) { return TG_enviar_(chatId, '⚠️ ' + TG_esc_(e.message)); }   // 🤔 elegir el RUC entre opciones (TG_Procesados.js)
    case 'deshacer': return TG_deshacerCambios_(ctx);
    case 'archivo': return TG_mandarArchivo_(ctx, datos.id, datos.titulo);
    case 'descarga': return TG_confirmarDescarga_(ctx, datos, op);
    case 'venc': return TGV_alBoton_(ctx, datos);
    case 'iat': return IAT_alBoton_(ctx, datos);   // 🤖 IA de cada tarea: orden, prender/apagar, modelo (TG_IATareas.js)
    case 'vig': return VIG_alBoton_(ctx, datos);   // 🔭 vigía de modelos: buscar, probar, usar, pruebas (TG_Vigia.js)
    case 'lect': return LECT_alBoton_(ctx, datos);   // 🧾 lectores de vouchers: subir, apagar, modelo (TG_Lectores.js)
    case 'nvusar': return TGNV_alBoton_(ctx, datos);   // 🟩 usar este modelo de NVIDIA (TG_Nvidia.js)
    case 'entrega': return TGE_alBotonTG_(ctx, datos, op, partes[1]);
    case 'procesar': return TGP_alBotonTG_(ctx, op, partes[1]);
    case 'ctv': return CTV_alBoton_(ctx, datos, op);   // 🔁 Original ↔ Foto (TG_CambiarTipo.js)
    case 'deshacer2': return TGU_alBotonTG_(ctx, datos, op);
    case 'cre': return TGR_alBotonTG_(ctx, datos, op, partes[1]);   // 🧾 emitir comprobante de retención
    case 'gre': return TGG_alBotonTG_(ctx, datos, op);   // 🚚 guía de remisión por SUNAT
    case 'rerun': return TG_reintentarRun_(ctx, datos);
    case 'recq': return TG_quitarRecordatorio_(ctx, datos.id);
    case 'excel': return TG_mandarExcel_(ctx, datos);
    case 'cartxls': return TG_excelCartera_(ctx, datos);
  }
}

function TG_enviarUsuarios_(ctx) {
  var us = TG_usuarios_(ctx.ss);
  var filas = us.map(function (u) {
    var k = TG_guardarBoton_({ t: 'baja', chat: u.chatId, nombre: u.nombre });
    return [{ text: (u.activo ? '🟢 ' : '⚪ ') + u.nombre + ' · ' + u.rol + (u.activo && u.chatId !== ctx.chatId ? '  (🚫 quitar)' : ''), callback_data: u.activo && u.chatId !== ctx.chatId ? 'k:' + k : 'x' }];
  });
  TG_enviar_(ctx.chatId, '👥 <b>Personas con acceso</b> (' + us.filter(function (u) { return u.activo; }).length + ' activas). Toque una para quitarle el acceso. ' +
    'Para dar acceso: menú 🤖 Telegram → Vincular en la hoja, o autorice cuando le llegue la solicitud.', filas);
}
