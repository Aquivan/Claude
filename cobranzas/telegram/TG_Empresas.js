/**
 * 🏢🔑 Empresas y claves de IA desde Telegram (lo mismo que las ventanitas 🏢 Empresas y 🔑 Claves de IA de las hojas).
 *
 *   /empresa  → empresa nueva o cambio: RUC, usuario y clave SOL, credencial del SIRE, nombre corto, qué descargar.
 *   /claveia  → agregar o cambiar una clave de IA (Gemini, Groq, OpenAI, Claude… u «Otra»). También basta con pegar
 *               una clave suelta (AIza…, gsk_…, sk-…): el bot la reconoce.
 *
 * Seguridad:
 *   · solo administradores, solo en el chat privado con el bot (en un grupo, el mensaje se borra y no se guarda nada);
 *   · CADA mensaje que usted manda durante el asistente se BORRA al llegar; el bot no repite nada (todo sale tapado ••••);
 *   · lo escrito se guarda mientras dura el asistente (15 minutos) cerrado con la llave de la ventanita, no en claro;
 *   · al final usa las MISMAS funciones de las ventanitas: prueba en SUNAT / en la IA, respaldo en GitHub y todas las hojas.
 * Opcional: «empresas por telegram no» lo apaga (y «… sí» lo vuelve a encender). Si falla, el resto del bot sigue igual.
 */

var TGEM_MIN_ = 15;   // minutos que dura el asistente sin respuesta

function TGEM_apagado_() { return PropertiesService.getScriptProperties().getProperty('TGEM_APAGADO') === '1'; }
function TGEM_listo_() { return typeof EMP_guardar === 'function' && typeof EMP_sellar_ === 'function' && !!EMP_conf_().k; }
function TGEM_tapar_(v) { v = String(v || ''); return v ? '••••' + v.slice(-2) : '—'; }

/* ------------------------------------------------------------ lo escrito, cerrado con la llave, 15 minutos */

function TGEM_leer_(chat) {
  try {
    var s = CacheService.getScriptCache().get('tgem_' + chat);
    return s ? EMP_abrirSobre_(s, null, TGEM_MIN_) : null;
  } catch (e) { return null; }
}
function TGEM_poner_(chat, est) { CacheService.getScriptCache().put('tgem_' + chat, EMP_sellar_(est), TGEM_MIN_ * 60); }
function TGEM_quitar_(chat) { try { CacheService.getScriptCache().remove('tgem_' + chat); } catch (e) {} }

/* ------------------------------------------------------------ claves sueltas que se reconocen solas */

var TGEM_PATRONES_ = [
  [/^AIza[0-9A-Za-z_\-]{30,}$/, 'gemini'], [/^gsk_[0-9A-Za-z]{20,}$/, 'groq'], [/^sk-or-v1-[0-9a-f]{20,}$/i, 'openrouter'],
  [/^sk-ant-[0-9A-Za-z_\-]{20,}$/, 'anthropic'], [/^xai-[0-9A-Za-z]{20,}$/, 'xai'], [/^sk-(proj-)?[0-9A-Za-z_\-]{20,}$/, '?sk']
];
function TGEM_patron_(t) {
  t = String(t || '').trim();
  if (/\s/.test(t)) return '';
  for (var i = 0; i < TGEM_PATRONES_.length; i++) if (TGEM_PATRONES_[i][0].test(t)) return TGEM_PATRONES_[i][1];
  return '';
}

/* ------------------------------------------------------------ entrada de cada mensaje de texto (TG_Bot.js, antes que todo) */

function TGEM_tg_(ctx, texto) {
  try {
    var oo = String(texto || '').match(/^(empresas|claves)\s+(por\s+)?telegram\s+(s[ií]|no)$/i);
    if (oo) {
      if (!ctx.usuario || ctx.usuario.rol !== 'admin') return false;
      var on = !/^no$/i.test(oo[3]);
      if (on) PropertiesService.getScriptProperties().deleteProperty('TGEM_APAGADO'); else PropertiesService.getScriptProperties().setProperty('TGEM_APAGADO', '1');
      TG_enviar_(ctx.chatId, on ? '✅ Empresas y claves de IA por Telegram: <b>encendido</b> (/empresa · /claveia).' : '⏸️ Empresas y claves de IA por Telegram: <b>apagado</b>. «empresas por telegram sí» lo vuelve a encender.');
      return true;
    }
    var est = ctx.grupo ? null : TGEM_leer_(ctx.chatId), pat = TGEM_patron_(texto);
    if (!est && !pat) return false;
    if (est && /^\/?(cancelar|salir)$/i.test(String(texto).trim())) { TGEM_borrarMsg_(ctx); return TGEM_cancelar_(ctx, est); }
    if (est && String(texto).charAt(0) === '/' && !pat) { TGEM_quitar_(ctx.chatId); TGEM_tarjeta_(ctx, est, '✖ Asistente cerrado (mandó otro comando).', []); return false; }
    var soloBotones = est && !pat && ((est.t === 'ia' && (est.paso === 'prov' || est.paso === 'cual')) || (est.t === 'emp' && (est.paso === 'tipo' || est.paso === 'confirmar')));
    if (soloBotones) { TGEM_quitar_(ctx.chatId); TGEM_tarjeta_(ctx, est, '✖ Asistente cerrado (escribió otra cosa). Nada se guardó.', []); return false; }   // es una pregunta normal: sigue como siempre
    TGEM_borrarMsg_(ctx);   // ANTES de cualquier otra cosa: el mensaje con datos no queda en el chat
    if (ctx.grupo) { TG_enviar_(ctx.chatId, '🔒 Borré ese mensaje: las claves solo se mandan por chat privado con el bot.'); return true; }
    if (!ctx.usuario || ctx.usuario.rol !== 'admin') { TG_enviar_(ctx.chatId, '🔒 Borré ese mensaje: solo un administrador puede guardar claves.'); return true; }
    if (TGEM_apagado_()) { TG_enviar_(ctx.chatId, '🔒 Borré ese mensaje. Guardar claves por Telegram está apagado («empresas por telegram sí» lo enciende).'); TGEM_quitar_(ctx.chatId); return true; }
    if (!TGEM_listo_()) { TG_enviar_(ctx.chatId, '⚠️ Borré ese mensaje, pero esta hoja aún no tiene la ventanita 🏢 Empresas instalada: no guardé nada.'); return true; }
    if (!est || (est.t === 'ia' && est.paso === 'prov' && pat)) return TGEM_claveSuelta_(ctx, pat, String(texto).trim());
    if (est.t === 'emp') return TGEM_empDato_(ctx, est, String(texto).trim());
    if (est.t === 'ia') return TGEM_iaDato_(ctx, est, String(texto).trim());
    return false;
  } catch (e) {
    try { TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message)); } catch (e2) {}
    return true;
  }
}

function TGEM_borrarMsg_(ctx) { try { TG_llamar_('deleteMessage', { chat_id: ctx.chatId, message_id: ctx.msgId }); } catch (e) {} }

/** La tarjeta del asistente: un solo mensaje que se va editando (el chat queda limpio). */
function TGEM_tarjeta_(ctx, est, html, teclado) {
  var tec = teclado == null ? [[{ text: '✖ Cancelar', callback_data: 'tgem:x' }]] : teclado;
  if (est && est.msg) {
    var r = TG_editar_(ctx.chatId, est.msg, html, tec);
    if (r && (r.ok || /not modified/i.test(r.description || ''))) return est.msg;
  }
  var j = TG_enviar_(ctx.chatId, html, tec.length ? tec : null);
  var id = j && j.result && j.result.message_id;
  if (est && id) est.msg = id;
  return id;
}

function TGEM_permiso_(ctx) {
  if (ctx.grupo) { TG_enviar_(ctx.chatId, '🔒 Esto solo se hace en el chat privado con el bot (no en grupos).'); return false; }
  if (!ctx.usuario || ctx.usuario.rol !== 'admin') { TG_enviar_(ctx.chatId, 'Solo para administradores.'); return false; }
  if (TGEM_apagado_()) { TG_enviar_(ctx.chatId, '⏸️ Está apagado. «empresas por telegram sí» lo enciende.'); return false; }
  if (!TGEM_listo_()) { TG_enviar_(ctx.chatId, '⚠️ Esta hoja aún no tiene la ventanita 🏢 Empresas instalada (se instala sola en su próximo despliegue).'); return false; }
  return true;
}

function TGEM_cancelar_(ctx, est) {
  TGEM_quitar_(ctx.chatId);
  TGEM_tarjeta_(ctx, est, '✖ Cancelado. No se guardó nada.', []);
  return true;
}

/* ============================================================ /empresa */

function TGEM_empresas_() {
  return (typeof EMPRESAS_PRIVADAS_ === 'undefined' ? [] : (EMPRESAS_PRIVADAS_.empresas || [])).filter(function (e) { return /^\d{11}$/.test(String(e.ruc)); });
}

function TGEM_empComando_(ctx) {
  if (!TGEM_permiso_(ctx)) return;
  var est = { t: 'emp', paso: 'ruc', f: {} };
  TGEM_tarjeta_(ctx, est, '🏢 <b>Empresa nueva o cambio</b>\n\n<b>Paso 1:</b> escriba el <b>RUC</b> (11 números).\n\n🔒 Cada mensaje que me mande se borra al llegar y no lo repito.');
  TGEM_poner_(ctx.chatId, est);
}

var TGEM_PASOS_ = {
  usuario: '<b>Usuario SOL</b> de la empresa (el de SUNAT Operaciones en Línea).',
  clave: '<b>Clave SOL</b>.',
  cid: '<b>SIRE · client id</b> (en SUNAT: Credenciales de API). Si no tiene, toque «⏭ Saltar».',
  csec: '<b>SIRE · client secret</b>.',
  corto: '<b>Nombre corto</b> para las hojas (ej. «EMPRESA A»). «⏭ Saltar» = el de SUNAT.',
  tipo: '¿Qué <b>descargar de SUNAT</b>?'
};

function TGEM_empPreguntar_(ctx, est, aviso) {
  var f = est.f, b = [], cab = '🏢 <b>' + (est.existe ? 'Cambiar ' + TG_esc_(est.nombre || 'empresa') : 'Empresa nueva') + '</b> · RUC ' + f.ruc + '\n';
  cab += (f.usuario ? '✔ Usuario SOL ' + TGEM_tapar_(f.usuario) + '\n' : '') + (f.clave ? '✔ Clave SOL ••••\n' : '') + (f.cid ? '✔ SIRE ••••\n' : '');
  var saltar = { text: '⏭ ' + (est.existe ? 'No cambiar' : 'Saltar'), callback_data: 'tgem:s' };
  if (est.paso === 'usuario' && est.existe) b.push([saltar]);
  if (est.paso === 'cid' || est.paso === 'corto') b.push([saltar]);
  if (est.paso === 'tipo') b.push([{ text: '🛒 Compras', callback_data: 'tgem:t:compra' }, { text: '💰 Ventas', callback_data: 'tgem:t:venta' }, { text: '🛒💰 Las dos', callback_data: 'tgem:t:ambos' }]);
  b.push([{ text: '✖ Cancelar', callback_data: 'tgem:x' }]);
  var ahora = est.paso === 'tipo' && est.existe ? ' (ahora: ' + ({ compra: '🛒 Compras', venta: '💰 Ventas', ambos: '🛒💰 las dos' }[f.tipo] || 'las dos') + ')' : '';
  TGEM_tarjeta_(ctx, est, cab + (aviso ? '\n' + aviso + '\n' : '') + '\n' + TGEM_PASOS_[est.paso] + ahora + (est.paso === 'tipo' ? '' : '\n\n🔒 Su mensaje se borra al llegar.'), b);
  TGEM_poner_(ctx.chatId, est);
  return true;
}

function TGEM_empSiguiente_(ctx, est) {
  var orden = ['ruc', 'usuario', 'clave', 'cid', 'csec', 'corto', 'tipo'], i = orden.indexOf(est.paso) + 1;
  est.paso = orden[i] || 'fin';
  if (est.paso === 'fin') return TGEM_empResumen_(ctx, est);
  return TGEM_empPreguntar_(ctx, est);
}

function TGEM_empDato_(ctx, est, t) {
  var f = est.f;
  if (est.paso === 'ruc') {
    var ruc = t.replace(/\D/g, '');
    if (ruc.length !== 11) { TGEM_tarjeta_(ctx, est, '🏢 <b>Empresa nueva o cambio</b>\n\n⚠️ El RUC lleva 11 números. Escríbalo otra vez.'); TGEM_poner_(ctx.chatId, est); return true; }
    var e = TGEM_empresas_().filter(function (x) { return String(x.ruc) === ruc; })[0];
    f.ruc = ruc; est.existe = !!e; est.nombre = e ? String(e.corto || e.nombre || '') : '';
    if (e) f.tipo = String(e.tipo || 'ambos');
    return TGEM_empSiguiente_(ctx, est);
  }
  if (est.paso === 'usuario') { f.usuario = t.toUpperCase(); return TGEM_empSiguiente_(ctx, est); }
  if (est.paso === 'clave') { f.clave = t; return TGEM_empSiguiente_(ctx, est); }
  if (est.paso === 'cid') { f.cid = t; return TGEM_empSiguiente_(ctx, est); }
  if (est.paso === 'csec') { f.csec = t; return TGEM_empSiguiente_(ctx, est); }
  if (est.paso === 'corto') { f.corto = t.slice(0, 60); return TGEM_empSiguiente_(ctx, est); }
  return TGEM_empPreguntar_(ctx, est, '👆 Toque uno de los botones.');
}

function TGEM_empResumen_(ctx, est) {
  var f = est.f, tipo = { compra: '🛒 Compras', venta: '💰 Ventas', ambos: '🛒💰 Compras y ventas' }[f.tipo || 'ambos'];
  est.paso = 'confirmar';
  TGEM_tarjeta_(ctx, est, '🏢 <b>Revise y guarde</b>\n\n' +
    'RUC: ' + f.ruc + (est.existe ? ' (' + TG_esc_(est.nombre) + ', ya está en la lista)' : ' (nueva)') + '\n' +
    'Usuario y clave SOL: ' + (f.usuario ? TGEM_tapar_(f.usuario) + ' · ••••' : 'sin cambio') + '\n' +
    'SIRE: ' + (f.cid ? 'sí ••••' : est.existe ? 'sin cambio' : 'no') + '\n' +
    'Nombre corto: ' + (f.corto ? TG_esc_(f.corto) : est.existe ? 'sin cambio' : 'el de SUNAT') + '\n' +
    'Descargar: ' + tipo + '\n\nAl guardar: se prueba la clave en SUNAT, se guarda con respaldo en GitHub y llega a todas las hojas (unos minutos). Le aviso aquí cómo va.',
    [[{ text: '✅ Guardar', callback_data: 'tgem:ok' }, { text: '✖ Cancelar', callback_data: 'tgem:x' }]]);
  TGEM_poner_(ctx.chatId, est);
  return true;
}

function TGEM_empGuardar_(ctx, est) {
  var f = est.f;
  if (!est.existe && (!f.usuario || !f.clave)) { est.paso = 'usuario'; return TGEM_empPreguntar_(ctx, est, '⚠️ Para una empresa nueva hacen falta el usuario y la clave SOL.'); }
  if ((f.cid && !f.csec)) { est.paso = 'csec'; return TGEM_empPreguntar_(ctx, est); }
  var r = EMP_guardar({ ruc: f.ruc, usuario: f.usuario || '', clave: f.clave || '', cid: f.cid || '', csec: f.csec || '', corto: f.corto || '', tipo: f.tipo || 'ambos', periodo: '' });
  TGEM_quitar_(ctx.chatId);   // lo escrito ya está en la hoja central (cerrado); aquí no queda nada
  var msg = TGEM_tarjeta_(ctx, est, '⏳ <b>Pedido enviado</b> (RUC ' + f.ruc + '). El robot lo está atendiendo; le aviso aquí cómo va.', []);
  if (r && r.id) {
    PropertiesService.getScriptProperties().setProperty('TGEM_SEG', JSON.stringify({ id: String(r.id), chat: String(ctx.chatId), msg: msg, ruc: f.ruc, t0: Date.now(), n: 0 }));
    TGEM_programar_(60000);
  }
  return true;
}

function TGEM_programar_(ms) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'TGEM_seguir') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('TGEM_seguir').timeBased().after(ms).create();
}

/** Disparador: cómo va el pedido (lo mismo que muestra la ventanita), hasta que termine o pasen 25 minutos. */
function TGEM_seguir__reg() {
  var p = PropertiesService.getScriptProperties(), s;
  try { s = JSON.parse(p.getProperty('TGEM_SEG') || 'null'); } catch (e) { s = null; }
  if (!s) return;
  var r;
  try { r = EMP_estado(s.id); } catch (e2) { r = { pasos: [{ t: '⚠️ No pude preguntar a la hoja central: ' + e2.message }], fin: false }; }
  var pasos = (r.pasos || []).slice(-12).map(function (q) { return (q.bien === false ? '❌ ' : '') + TG_esc_(String(q.t || '')); }).join('\n');
  var fin = !!r.fin, vencido = Date.now() - s.t0 > 25 * 60000;
  var html = (fin ? (r.bien ? '✅ <b>Listo</b>' : '⚠️ <b>Terminó con avisos</b>') : '⏳ <b>Trabajando…</b>') + ' · RUC ' + s.ruc + '\n\n' + pasos +
    (fin ? (r.bien ? '\n\nLas hojas se ponen al día solas en unos minutos.' : '') : vencido ? '\n\n⏱ Dejo de mirar aquí; el resultado queda en la ventanita 🏢 Empresas.' : '');
  try { TG_editar_(s.chat, s.msg, html, null); } catch (e3) {}
  if (fin || vencido) { p.deleteProperty('TGEM_SEG'); return; }
  TGEM_programar_(60000);
}

/* ============================================================ /claveia */

function TGEM_iaComando_(ctx) {
  if (!TGEM_permiso_(ctx)) return;
  if (typeof EMP_iaGuardar !== 'function') return TG_enviar_(ctx.chatId, '⚠️ La ventanita 🔑 Claves de IA aún no está instalada en esta hoja.');
  var d = {}; try { d = EMP_iaDatos(); } catch (e) {}
  var lista = (d.claves || []).map(function (k) { return (k.usar ? '• ' : '⏸️ ') + TG_esc_(k.nombre) + ' ' + TG_esc_(k.tapada) + (k.probada === true ? ' ✅' : k.probada === false ? ' ❌' : ''); }).join('\n');
  var b = [], fila = [];
  EMP_IA_CAT_.forEach(function (c) { fila.push({ text: c.nombre, callback_data: 'tgem:p:' + c.id }); if (fila.length === 2) { b.push(fila); fila = []; } });
  fila.push({ text: '➕ Otra IA', callback_data: 'tgem:p:otra' }); b.push(fila);
  b.push([{ text: '✖ Cancelar', callback_data: 'tgem:x' }]);
  var est = { t: 'ia', paso: 'prov', f: {} };
  TGEM_tarjeta_(ctx, est, '🔑 <b>Claves de IA</b> (las mismas en todas las hojas)\n\n' + (lista || 'Todavía no hay claves.') + (d.aviso ? '\n' + TG_esc_(d.aviso) : '') +
    '\n\n¿De qué IA es la clave que va a mandar?\n🔒 Su mensaje con la clave se borra al llegar. (También puede pegar la clave sola, sin este paso: la reconozco.)', b);
  TGEM_poner_(ctx.chatId, est);
}

function TGEM_iaPedir_(ctx, est, aviso) {
  var f = est.f, cat = EMP_iaCat_(f.id), t;
  if (est.paso === 'nombre') t = '➕ <b>Otra IA</b>\n\nEscriba el <b>nombre</b> de la IA (ej. «Together AI»).';
  else if (est.paso === 'base') t = '➕ <b>' + TG_esc_(f.nombre) + '</b>\n\nEscriba la <b>dirección de la API</b> (compatible con OpenAI; empieza con https://, la da la página de esa IA).';
  else if (est.paso === 'modelo') t = '➕ <b>' + TG_esc_(f.nombre) + '</b>\n\nEscriba el <b>modelo</b> que quiere usar (lo dice la página de esa IA).';
  else t = '🔑 <b>' + TG_esc_(cat ? cat.nombre : f.nombre) + '</b>\n\nPegue la <b>clave</b>' + (cat ? ' (se saca en ' + TG_esc_(cat.sacar) + ')' : '') + '.\n🔒 La borro al llegar, la pruebo y la guardo para todas las hojas.';
  TGEM_tarjeta_(ctx, est, (aviso ? aviso + '\n\n' : '') + t);
  TGEM_poner_(ctx.chatId, est);
  return true;
}

function TGEM_iaDato_(ctx, est, t) {
  var f = est.f;
  if (est.paso === 'prov') { TG_enviar_(ctx.chatId, '👆 Primero toque en la tarjeta de qué IA es (borré su mensaje).'); return true; }
  if (est.paso === 'nombre') { f.nombre = t.slice(0, 40); est.paso = 'base'; return TGEM_iaPedir_(ctx, est); }
  if (est.paso === 'base') {
    if (!/^https:\/\/\S+\.\S+/.test(t)) return TGEM_iaPedir_(ctx, est, '⚠️ La dirección empieza con https://');
    f.base = t; est.paso = 'modelo'; return TGEM_iaPedir_(ctx, est);
  }
  if (est.paso === 'modelo') { f.modelo = t; est.paso = 'clave'; return TGEM_iaPedir_(ctx, est); }
  if (est.paso === 'clave') return TGEM_iaGuardar_(ctx, est, t);
  return true;
}

function TGEM_iaGuardar_(ctx, est, clave) {
  var f = est.f, g = { accion: 'guardar', id: f.id === 'otra' ? '' : f.id, clave: clave, modelo: f.modelo || '' };
  if (f.id === 'otra') { g.nombre = f.nombre; g.base = f.base; g.imagen = false; }
  TGEM_tarjeta_(ctx, est, '⏳ Probando la clave…', []);
  var r;
  try { r = EMP_iaGuardar(g); }
  catch (e) {
    est.paso = 'clave'; TGEM_poner_(ctx.chatId, est);
    TGEM_tarjeta_(ctx, est, '❌ ' + TG_esc_(e.message) + '\n\nPegue la clave otra vez, o cancele.');
    return true;
  }
  TGEM_quitar_(ctx.chatId);
  TGEM_tarjeta_(ctx, est, '🔑 ' + TG_esc_(r.texto || '✅ Guardada.') + '\n(Borré su mensaje: la clave no queda en el chat.) /claveia muestra la lista.', []);
  return true;
}

/** Una clave pegada sola (sin /claveia): se reconoce por cómo empieza. «sk-…» puede ser de varias: se pregunta. */
function TGEM_claveSuelta_(ctx, pat, clave) {
  if (typeof EMP_iaGuardar !== 'function') { TG_enviar_(ctx.chatId, '⚠️ Borré ese mensaje, pero la ventanita 🔑 Claves de IA aún no está instalada: no guardé nada.'); return true; }
  var est = { t: 'ia', paso: 'clave', f: { id: pat } };
  if (pat === '?sk') {
    est.paso = 'cual'; est.f.clave = clave;
    TGEM_tarjeta_(ctx, est, '🔑 Recibí una clave «sk-…» (borré su mensaje). ¿De qué IA es?',
      [[{ text: 'OpenAI (ChatGPT)', callback_data: 'tgem:k:openai' }, { text: 'DeepSeek', callback_data: 'tgem:k:deepseek' }], [{ text: '✖ Cancelar', callback_data: 'tgem:x' }]]);
    TGEM_poner_(ctx.chatId, est);
    return true;
  }
  return TGEM_iaGuardar_(ctx, est, clave);
}

/* ============================================================ botones «tgem:…» (TG_Bot.js → TG_alBoton_) */

function TGEM_boton_(ctx, d) {
  try {
    if (ctx.grupo || !ctx.usuario || ctx.usuario.rol !== 'admin') return TG_enviar_(ctx.chatId, 'Solo para administradores, en el chat privado.');
    var est = TGEM_leer_(ctx.chatId);
    if (!est) return TG_editar_(ctx.chatId, ctx.msgId, '⏱ Este asistente ya se cerró (pasaron ' + TGEM_MIN_ + ' minutos o se canceló). Empiece otra vez con /empresa o /claveia.', null);
    est.msg = ctx.msgId;
    if (d === 'x') return TGEM_cancelar_(ctx, est);
    if (est.t === 'emp') {
      if (d === 's') {
        if (est.paso === 'usuario') { est.paso = 'clave'; }   // «No cambiar» la clave SOL: se salta también la clave
        if (est.paso === 'cid') { est.paso = 'csec'; }        // sin SIRE: se salta también el secret
        return TGEM_empSiguiente_(ctx, est);
      }
      if (d.indexOf('t:') === 0) { est.f.tipo = d.slice(2); est.paso = 'tipo'; return TGEM_empSiguiente_(ctx, est); }
      if (d === 'ok' && est.paso === 'confirmar') return TGEM_empGuardar_(ctx, est);
      return;
    }
    if (est.t === 'ia') {
      if (d.indexOf('p:') === 0) { est.f.id = d.slice(2); est.paso = est.f.id === 'otra' ? 'nombre' : 'clave'; return TGEM_iaPedir_(ctx, est); }
      if (d.indexOf('k:') === 0 && est.paso === 'cual') { var k = est.f.clave; est.f = { id: d.slice(2) }; return TGEM_iaGuardar_(ctx, est, k); }
    }
  } catch (e) {
    TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message));
  }
}
