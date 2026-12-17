/**
 * 🤖 Telegram — 🔔 avisos automáticos (disparador TG_vigia, cada hora).
 *
 * Revisa lo NUEVO desde la vuelta anterior y avisa a cada persona según lo que
 * eligió en /avisos: notificaciones y mensajes del Buzón SUNAT, detracciones,
 * retenciones, recibos por honorarios, vouchers registrados, proveedores que SUNAT
 * publicó como Sujetos Sin Capacidad Operativa y descargas
 * automáticas que fallaron. A la hora del resumen manda el ☀️ resumen y las
 * facturas por vencer. Lo ya avisado se anota en la pestaña oculta _TG_Vistos
 * (la primera vez solo anota, para no mandar todo lo antiguo).
 * De 23:00 a 6:00 solo avisa errores.
 */

/* ⏱ Tiempo de cada paso del vigía (el 01/12/2026 tardaba 2-4 min y una vez falló a los 4 min sin dejar rastro).
 * TGV_t_(nombre) marca el fin de un paso; al terminar, el 🩺 Registro técnico recibe una línea con los pasos de más de 5 s.
 * TGV_hay_() = ¿queda tiempo? Si ya pasaron 4½ min, los pasos que faltan se saltan (siguen en la próxima hora). */
var TGV_T0_ = 0, TGV_PASOS_ = [], TGV_ULT_ = 0;
function TGV_t_(nombre) {
  var a = Date.now(); if (a - TGV_ULT_ >= 5000) TGV_PASOS_.push(nombre + ' ' + Math.round((a - TGV_ULT_) / 1000) + 's'); TGV_ULT_ = a;
  // 📍 último paso terminado: si Google corta el vigía, la próxima vuelta anota dónde se quedó (el 01/12/2026 21:29 se trabó 8 min sin rastro)
  try { PropertiesService.getScriptProperties().setProperty('TGV_EN_CURSO', JSON.stringify({ t0: TGV_T0_, paso: nombre, t: a })); } catch (e) {}
}
function TGV_hay_(nombre) { if (Date.now() - TGV_T0_ < 270000) return true; TGV_PASOS_.push('⏭ ' + nombre + ' (sin tiempo)'); return false; }
function TGV_fin_() {
  try { if (TGV_PASOS_.length) REG_anotar_('Cobranzas', 'vigía · pasos lentos', Math.round((Date.now() - TGV_T0_) / 1000), TGV_PASOS_.join(' · ')); } catch (e) {}
}

function TG_vigia__reg() {
  TGV_T0_ = TGV_ULT_ = Date.now(); TGV_PASOS_ = [];
  var props = PropertiesService.getScriptProperties();
  try {   // ¿la vuelta anterior no terminó? → se anota en el 🩺 Registro técnico después de qué paso se trabó
    var prev = JSON.parse(props.getProperty('TGV_EN_CURSO') || 'null');
    // 🔁 Otra vuelta del vigía sigue trabajando (empezó hace menos de 6½ min): esta no hace nada, así no se repiten avisos
    if (prev && prev.t0 && Date.now() - prev.t0 < 390000) { console.log('Vigía: otra vuelta en curso, se salta esta.'); return; }
    if (prev && Date.now() - prev.t > 7 * 60000) REG_anotar_('Cobranzas', '⚠️ vigía cortado por Google', Math.round((prev.t - prev.t0) / 1000),
      'se trabó DESPUÉS de: ' + prev.paso + ' (el paso siguiente no terminó)');
  } catch (e) {}
  try { props.setProperty('TGV_EN_CURSO', JSON.stringify({ t0: TGV_T0_, paso: 'inicio', t: TGV_T0_ })); } catch (e) {}
  try { TG_vigiaPasos_(); } finally { TGV_fin_(); try { props.deleteProperty('TGV_EN_CURSO'); } catch (e) {} }
}

function TG_vigiaPasos_() {
  var ss = TG_ss_();
  var cfg = TG_cfg_(ss);
  TGV_t_('abrir hoja y configuración');
  // 🏷 Vouchers que quedaron esperando "¿de quién son?": pasados 20 min se registran sin nombre.
  try { if (TG_token_()) TGE_vencidosTG_(ss); } catch (e) { console.warn('Vouchers sin nombre: ' + e.message); }
  TGV_t_('vouchers sin nombre');
  // 🌙 Descargas de madrugada puntuales y ☀️ reloj del resumen a la hora exacta (TG_Noche.js).
  try { TGN_revisar_(cfg); } catch (e) { console.warn('Descargas de madrugada: ' + e.message); }
  try { TGN_relojResumen_(cfg); } catch (e) { console.warn('Reloj del resumen: ' + e.message); }
  TGV_t_('descargas de madrugada y reloj');
  if (!cfg.avisosActivos || !TG_token_()) return;
  var us = TG_usuarios_(ss).filter(function (u) { return u.activo; });
  if (!us.length) return;
  try { TGF_prenderAdmins_(ss, us); } catch (e) { console.warn('Avisos de fallas: ' + e.message); }   // 🩺 TG_Fallas.js
  var para = function (codigo) { return us.filter(function (u) { return u.avisos.indexOf(codigo) >= 0; }); };
  var hora = Number(Utilities.formatDate(new Date(), 'America/Lima', 'H'));
  var noche = hora >= 23 || hora < 6;
  TGV_t_('usuarios y fallas');
  var c = TG_ctxDatos_(ss);
  var V = TG_vistos_(ss);
  TGV_t_('leer datos y vistos');
  var tareas = [
    ['err', TG_avisoErrores_], ['fallas', TGF_aviso_], ['fallas', TG_avisoFrescura_],   // ⏰ hojas que dejaron de actualizarse (TG_Frescura.js)
    ['notif', TG_avisoNotificaciones_, 'buzon'], ['notif', TG_avisoMensajes_, 'buzon'], ['det', TG_avisoDetracciones_],
    ['ret', TG_avisoRetenciones_], ['hon', TG_avisoHonorarios_], ['vou', TG_avisoVouchers_], ['notif', TG_avisoSsco_],
  ];
  tareas.forEach(function (t) {
    if (noche && t[0] !== 'err') return;
    if (!TGV_hay_(t[1].name || t[0])) return;
    var destinos = para(t[0]);
    // 📬 Buzón SUNAT: solo si el canal incluye Telegram; si nadie marcó «notif» en /avisos, les llega a los administradores
    if (t[2] === 'buzon') destinos = !cfg.notifTG ? [] : destinos.length ? destinos : us.filter(function (u) { return u.rol === 'admin'; });
    try {
      var msgs = t[1](c, V, cfg) || [];
      TG_guardarVistos_(ss, V);   // 🔁 se anota como avisado ANTES de mandar: si Google corta el vigía, la próxima vuelta no lo repite
      if (!destinos.length) return;   // igual se anotó como visto
      msgs.forEach(function (m) { destinos.forEach(function (u) { TG_enviar_(u.chatId, m.html, m.teclado || null); }); });
    } catch (e) { console.warn('Aviso ' + t[0] + ': ' + e.message); TGV_PASOS_.push('❌ ' + (t[1].name || t[0]) + ': ' + String(e.message).slice(0, 120)); }
    TGV_t_(t[1].name || t[0]);
  });
  TG_guardarVistos_(ss, V);

  // 📅 Vencimientos SUNAT (IGV-Renta, PLAME, SIRE): a la hora elegida en la pestaña 📅 Vencimientos.
  // (tiene su propia hora, por eso no se salta de noche)
  if (TGV_hay_('vencimientos SUNAT')) { try { TGV_activarParaTodos_(ss, us); TGV_avisar_(ss, para('oblig')); } catch (e) { console.warn('Vencimientos SUNAT: ' + e.message); } TGV_t_('vencimientos SUNAT'); }
  if (TGV_hay_('tableros')) { try { TGT_actualizar_(ss); } catch (e) { console.warn('Tablero: ' + e.message); } TGV_t_('tableros'); }   // 📊 tableros fijos (TG_Tablero.js)

  // ⏱ Minutos de GitHub del mes: mide cada 6 h y avisa al 50/75/90/100% (TG_Minutos.js)
  if (TGV_hay_('minutos GitHub')) { try { TGM_revisar_(ss, cfg); } catch (e) { console.warn('Minutos de GitHub: ' + e.message); } TGV_t_('minutos GitHub'); }

  // ☀️ Resumen de la mañana y ⏰ vencimientos (respaldo del reloj TG_resumenManana: si a esa hora no salió, sale con el vigía dentro de las 3 horas siguientes)
  if (cfg.horaResumen >= 0 && hora >= cfg.horaResumen && hora < cfg.horaResumen + 3) TG_mandarResumenDia_(ss, us);
}

/** ☀️ Resumen de la mañana y ⏰ vencimientos: una sola vez al día (lo llama el reloj de la hora o el vigía). */
function TG_mandarResumenDia_(ss, us) {
  var props = PropertiesService.getScriptProperties();
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd');
  if (props.getProperty('TG_RESUMEN_DIA') === hoy) return;
  var para = function (codigo) { return us.filter(function (u) { return u.avisos.indexOf(codigo) >= 0; }); };
  props.setProperty('TG_RESUMEN_DIA', hoy);
  try {
    var r = para('resumen');
    if (r.length) {
      // ✨ Con tablas, igual que 📊 Resumen; si Telegram no acepta el formato nuevo, el texto de siempre.
      var rico = '<p>☀️ <b>Buenos días.</b></p>' + TG_textoResumen_(ss, true), html;
      var texto = function () { return html || (html = '☀️ <b>Buenos días.</b>\n\n' + TG_textoResumen_(ss)); };
      r.forEach(function (u) {
        TG_mostrarRico_({ chatId: u.chatId }, rico, texto, [[{ text: '⏰ Vencidas', callback_data: 'c:vencidas' }, { text: '📬 Buzón SUNAT', callback_data: 'c:notificaciones' }],
          [{ text: '⚙️ Últimas descargas', callback_data: 'c:estado' }, { text: '📋 Menú', callback_data: 'c:menu' }]], true);
      });
    }
  } catch (e) { console.warn('Resumen diario: ' + e.message); }
  try {
    para('venc').forEach(function (u) {
      if (u.avisos.indexOf('resumen') >= 0) return;   // ya va dentro del resumen
      TG_enviarVencidas_({ ss: ss, chatId: u.chatId, usuario: u }, '');
    });
  } catch (e) { console.warn('Vencimientos: ' + e.message); }
}


/* ============================================================ lo ya avisado */

function TG_vistos_(ss) {
  var sh = ss.getSheetByName(TG_HOJA_VISTOS_);
  if (!sh) { sh = ss.insertSheet(TG_HOJA_VISTOS_); sh.getRange(1, 1, 1, 3).setValues([['Fuente', 'Clave', 'Visto']]); sh.getRange('A:B').setNumberFormat('@'); sh.hideSheet(); }
  var mapa = {};
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) { (mapa[r[0]] = mapa[r[0]] || {})[String(r[1])] = true; });
  return { sh: sh, mapa: mapa, nuevos: [] };
}

function TG_guardarVistos_(ss, V) {
  if (!V || !V.nuevos || !V.nuevos.length) return;
  V.sh.getRange(V.sh.getLastRow() + 1, 1, V.nuevos.length, 3).setValues(V.nuevos);
  V.nuevos = [];   // ya guardados: no se escriben dos veces
}

/** Devuelve los items nuevos de una fuente (y los anota). La primera vez solo anota. */
function TG_nuevos_(V, fuente, items, clave) {
  var primera = !V.mapa[fuente];
  var m = V.mapa[fuente] = V.mapa[fuente] || {};
  var ahora = new Date();
  var res = [];
  if (primera) V.nuevos.push([fuente, '__inicio', ahora]);   // aunque hoy no haya nada: lo que llegue después ya es nuevo
  items.forEach(function (it) {
    var k = String(clave(it));
    if (!k || m[k]) return;
    m[k] = true;
    V.nuevos.push([fuente, k, ahora]);
    if (!primera) res.push(it);
  });
  return res;
}

/* ============================================================ cada fuente */

/** ¿Ya se leyó en SUNAT? (columna «Leída» / «Leído»: SI / NO). Sin la columna, se toma como no leída. */
function TG_noLeida_(f, j) { return j < 0 || !/^S/i.test(String(f[j] || '').trim()); }

/* 📬 Qué avisar del Buzón (pestaña 🤖 Telegram → «Buzón SUNAT: qué notificaciones avisar», o /avisos). */
var TG_NOTIF_IMPORTANTES_ = ['Resolución de Ejecución Coactiva', 'Embargo', 'Orden de Pago', 'Resolución de Determinación', 'Resolución de Multa',
  'Requerimiento', 'Esquela', 'Carta', 'Fraccionamiento', 'Otra resolución'];
var TG_NOTIF_CLAVES_ = /coactiv|embargo|retenci[oó]n bancaria|orden(es)? de pago|determinaci[oó]n|multa|requerimiento|esquela|carta|fiscalizaci|verificaci[oó]n|cierre de local|comiso|p[eé]rdida (de|del) fraccionamiento|inducci|cobranza|valores|urgente/i;

function TG_notifSinTilde_(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

/** ¿Se avisa esta notificación? nivel: «Importantes» (por defecto), «Todas» o palabras propias separadas por comas. */
function TG_notifImporta_(nivel, tipo, texto) {
  var n = String(nivel || 'Importantes').trim();
  if (/^tod/i.test(n)) return true;
  if (/^importan|^principal/i.test(n) || !n) {
    if (tipo && TG_NOTIF_IMPORTANTES_.indexOf(String(tipo).trim()) >= 0) return true;
    if (tipo && String(tipo).trim() !== 'Otro') return false;   // devoluciones, compensaciones, conclusiones, error material
    return TG_NOTIF_CLAVES_.test(String(texto || ''));
  }
  var todo = TG_notifSinTilde_(tipo + ' ' + texto);
  return n.split(/[,;\n]+/).map(TG_notifSinTilde_).map(function (w) { return w.trim(); }).filter(Boolean).some(function (w) { return todo.indexOf(w) >= 0; });
}
function TG_notifNivelTxt_(nivel, n) { return /^importan|^principal/i.test(String(nivel || 'Importantes')) ? (n === 1 ? ' importante' : ' importantes') : ''; }

/** Deja fuera (por ahora) las notificaciones cuyo PDF todavía se está subiendo a Drive: así el aviso llega con 👁 y 📥.
 *  Pasadas 6 horas se avisan igual (sin PDF). No toca nada si falla. */
function TG_notifConPdf_(filas, clave, pdfDe, tieneArchivos) {
  try {
    var props = PropertiesService.getScriptProperties(), esp = JSON.parse(props.getProperty('TGV_NOTIF_ESPERA') || '{}'), ahora = Date.now(), nuevo = {}, res = [];
    filas.forEach(function (f) {
      var k = String(clave(f));
      if (pdfDe(f) || !tieneArchivos(f)) { res.push(f); return; }
      var desde = esp[k] || ahora;
      if (ahora - desde > 6 * 3600000) { res.push(f); return; }
      nuevo[k] = desde;
    });
    props.setProperty('TGV_NOTIF_ESPERA', JSON.stringify(nuevo));
    return res;
  } catch (e) { console.warn('Espera del PDF del buzón: ' + e.message); return filas; }
}

/** 👁 Ver en Drive sin descargar (vista previa). */
function TG_urlVer_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }

/**
 * 📬 Notificaciones nuevas del Buzón SUNAT. Con «Buzón SUNAT: avisar solo no leídas» = SI (⚙️ Telegram) solo
 * las que aún NO se leyeron en SUNAT. Cada una con 👁 (ver en Drive sin descargar) y 📥 (recibir el PDF).
 * Con «Buzón SUNAT: avisar también por WhatsApp» = SI, lo mismo llega a los números autorizados de WhatsApp.
 */
function TG_avisoNotificaciones_(c, V, cfg) {
  cfg = cfg || {};
  var t = TG_tablaLibro_(c, 'notificaciones', 'Notificaciones');
  var I = function (n) { return TG_col_(t.columnas, n); };
  var jE = I('Empresa'), jR = I('RUC empresa'), jF = I('Fecha publicación'), jS = I('Surte efecto'), jT = I('Tipo de documento'), jN = I('N° documento'), jA = I('Asunto'), jC = I('Código'), jP = I('PDF'), jL = I('Leída'),
    jG = I('Etiqueta'), jRu = I('Rutas');
  var claveN = function (f) { return String(jC >= 0 && f[jC] ? f[jC] : [f[jR], f[jN], f[jF]].join('|')); };
  // 🆕 del /notificaciones: lo que trajo cada descarga, aunque nadie abra el buzón entre una y otra
  try { TG_notFoto_(t.filas.slice().sort(function (a, b) { return (aFecha_(b[jF]) || 0) - (aFecha_(a[jF]) || 0); }).map(claveN)); } catch (e) { console.warn('Foto del buzón: ' + e.message); }
  // ⏳ Si el PDF todavía se está subiendo a Drive, se espera (hasta 6 h) para que el aviso traiga 👁 y 📥
  var listas = TG_notifConPdf_(t.filas, claveN, function (f) { return jP >= 0 ? TG_idDrive_(String(f[jP]).split(' ')[0]) : ''; },
    function (f) { return jRu >= 0 && /\d{11}\//.test(String(f[jRu] || '')); });
  var nuevas = TG_nuevos_(V, 'notif', listas, claveN);   // todas quedan anotadas como vistas
  if (cfg.notifNoLeidas !== false) nuevas = nuevas.filter(function (f) { return TG_noLeida_(f, jL); });
  nuevas = nuevas.filter(function (f) { return TG_notifImporta_(cfg.notifNivel, f[jT], [jG >= 0 ? f[jG] : '', f[jA]].join(' ')); });   // 📬 Importantes / Todas / palabras propias
  if (!nuevas.length) return [];
  var botones = [], fila = [], items = [];
  var lineas = nuevas.slice(0, 10).map(function (f, i) {
    var pdf = jP >= 0 ? TG_idDrive_(String(f[jP]).split(' ')[0]) : '';
    var txt = TG_asunto_(f[jA], f[jT], f[jN]);
    var tipo = jT >= 0 ? String(f[jT] || '').trim() : '';   // 🏷️ Orden de Pago, Resolución Coactiva, Embargo…
    if (tipo === 'Otro') tipo = '';
    // ⚠️ Importante que SÍ trae adjunto pero cuyo PDF no se pudo bajar: el descargador deja el motivo en «Rutas» con un ⚠️.
    var pdfFallo = !pdf && jRu >= 0 && /^\s*⚠️/.test(String(f[jRu] || ''));
    items.push({ n: i + 1, empresa: String(f[jE] || ''), tipo: tipo, asunto: String(txt || ''), doc: f[jN] && String(f[jA]).indexOf(String(f[jN])) === -1 ? String(f[jN]) : '',
      pub: TG_fecha_(aFecha_(f[jF]) || f[jF]), efecto: jS >= 0 && f[jS] ? TG_fecha_(aFecha_(f[jS]) || f[jS]) : '', pdf: pdf, pdfFallo: pdfFallo });
    if (pdf) {
      fila.push({ text: '👁 ' + (i + 1), url: TG_urlVer_(pdf) }, { text: '📥 ' + (i + 1), callback_data: 'f:' + pdf });
      if (fila.length === 4) { botones.push(fila); fila = []; }
    }
    return (i + 1) + '. <b>' + TG_esc_(f[jE]) + '</b> · ' + (tipo ? '🏷️ <b>' + TG_esc_(tipo) + '</b> · ' : '') + TG_esc_(txt) + (items[i].doc ? ' <i>(N° ' + TG_esc_(f[jN]) + ')</i>' : '') +
      '\n   publicada ' + items[i].pub + (items[i].efecto ? ' · surte efecto ' + items[i].efecto : '') + (pdfFallo ? '\n   ⚠️ <i>no pude bajar el PDF; ábrala en SUNAT</i>' : '');
  });
  if (fila.length) botones.push(fila);
  botones.push([{ text: '💬 ¿Qué debo hacer con esto?', callback_data: 'k:' + TG_guardarBoton_({ t: 'sug', texto: 'Explícame las notificaciones SUNAT nuevas de hoy: qué son, qué plazo tienen y qué debo hacer con cada una.' }, 86400) }]);
  var titulo = (nuevas.length === 1 ? 'Nueva notificación' : nuevas.length + ' notificaciones nuevas') + TG_notifNivelTxt_(cfg.notifNivel, nuevas.length) + (cfg.notifNoLeidas !== false ? ' sin leer' : '') + ' en el Buzón SUNAT';
  TG_guardarVistos_(null, V);   // 🔁 anotado antes de mandar por WhatsApp
  if (cfg.notifWA) { try { TG_notifWhatsApp_(titulo, items, nuevas.length); } catch (e) { console.warn('Aviso del buzón por WhatsApp: ' + e.message); } }
  return [{ html: '📬 <b>' + titulo + '</b>\n\n' + lineas.join('\n') +
    (nuevas.length > 10 ? '\n<i>… y ' + (nuevas.length - 10) + ' más (/notificaciones)</i>' : '') +
    (items.some(function (x) { return x.pdf; }) ? '\n\n<i>👁 = ver sin descargar · 📥 = recibir el PDF aquí</i>' : ''), teclado: botones }];
}

/**
 * 📲 El mismo aviso del Buzón por WhatsApp: la lista con el enlace 👁 para ver cada PDF sin descargarlo y un botón
 * 📥 para recibir los PDF. WhatsApp solo deja escribir a quien habló con el bot en las últimas 24 horas
 * (regla de Meta): a los demás no les llega y lo ven en Telegram.
 */
function TG_notifWhatsApp_(titulo, items, total) {
  var conPdf = items.filter(function (x) { return x.pdf; });
  var texto = '📬 *' + titulo + '*\n\n' + items.map(function (x) {
    return x.n + '. *' + x.empresa + '* · ' + (x.tipo ? '🏷️ *' + x.tipo + '* · ' : '') + x.asunto + (x.doc ? ' _(N° ' + x.doc + ')_' : '') + '\n   publicada ' + x.pub + (x.efecto ? ' · surte efecto ' + x.efecto : '') +
      (x.pdf ? '\n   👁 Ver: ' + TG_urlVer_(x.pdf) : (x.pdfFallo ? '\n   ⚠️ no pude bajar el PDF; ábrala en SUNAT' : ''));
  }).join('\n') + (total > items.length ? '\n_… y ' + (total - items.length) + ' más (pregúnteme «notificaciones»)_' : '');
  if (!conPdf.length) { TGC_wa_({ tipo: 'texto', texto: texto }); return; }
  // Se guarda 7 días en las propiedades (la caché de los botones dura solo 6 horas y el aviso puede tocarse al día siguiente).
  var props = PropertiesService.getScriptProperties(), k = 'np' + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  try {
    Object.keys(props.getProperties()).forEach(function (p) {
      if (p.indexOf('TGNP_') !== 0) return;
      try { if (Date.now() - JSON.parse(props.getProperty(p)).t > 7 * 86400000) props.deleteProperty(p); } catch (e) { props.deleteProperty(p); }
    });
  } catch (e) {}
  props.setProperty('TGNP_' + k, JSON.stringify({ t: Date.now(), pdfs: conPdf.map(function (x) { return { n: x.n, id: x.pdf, empresa: x.empresa.slice(0, 40) }; }) }));
  var opciones = conPdf.length <= 3 ? conPdf.map(function (x) { return { op: String(x.n), titulo: '📥 Descargar ' + x.n }; })
    : [{ op: 'todo', titulo: '📥 Descargar todos' }];
  TGC_wa_({ tipo: 'texto', texto: texto, botones: { k: k, texto: '¿Le mando ' + (conPdf.length === 1 ? 'el PDF' : 'los PDF') + ' aquí? (👁 en la lista = solo ver, sin descargar)', opciones: opciones } });
}

/** 📥 Botón «Descargar» del aviso del Buzón en WhatsApp: devuelve los PDF (máx. 5 por toque y 15 MB cada uno). */
function TG_notifPdfWA_(acc, op) {
  var lista = (acc.pdfs || []).filter(function (x) { return op === 'todo' || String(x.n) === String(op); });
  var arch = [], saltados = [];
  lista.slice(0, 5).forEach(function (x) {
    try {
      var f = DriveApp.getFileById(x.id), b = f.getBlob();
      if (b.getBytes().length > 15 * 1024 * 1024) { saltados.push(x.n + ' (muy pesado: ' + TG_urlVer_(x.id) + ')'); return; }
      arch.push(TGW_archivo_(b.setName(f.getName()), '📄 ' + x.n + '. ' + x.empresa));
    } catch (e) { saltados.push(x.n + ' (' + e.message + ')'); }
  });
  var extra = lista.length > 5 ? '\nMandé los 5 primeros; los demás véalos con 👁 o pídamelos en Telegram.' : '';
  return { ok: true, respuesta: (arch.length ? '📥 Aquí ' + (arch.length === 1 ? 'está el PDF' : 'están los ' + arch.length + ' PDF') + '.' : '⚠️ No pude mandar los PDF.') +
    (saltados.length ? '\nNo mandé: ' + saltados.join(', ') : '') + extra, tablas: [], sugerencias: [], archivos: arch, avisos: [] };
}

function TG_avisoMensajes_(c, V, cfg) {
  cfg = cfg || {};
  var t = TG_tablaLibro_(c, 'notificaciones', 'Mensajes');
  var jE = TG_col_(t.columnas, 'Empresa'), jR = TG_col_(t.columnas, 'RUC empresa'), jF = TG_col_(t.columnas, 'Fecha publicación'), jA = TG_col_(t.columnas, 'Asunto'), jC = TG_col_(t.columnas, 'Código'), jL = TG_col_(t.columnas, 'Leído');
  var nuevas = TG_nuevos_(V, 'msj', t.filas, function (f) { return jC >= 0 && f[jC] ? f[jC] : [f[jR], f[jF], f[jA]].join('|'); });
  if (cfg.notifMensajes === false) return [];   // ✉️ «Buzón SUNAT: avisar mensajes» = NO: quedan anotados como vistos, sin avisar
  if (cfg.notifNoLeidas !== false) nuevas = nuevas.filter(function (f) { return TG_noLeida_(f, jL); });
  nuevas = nuevas.filter(function (f) { return TG_notifImporta_(cfg.notifNivel, '', f[jA]); });
  if (!nuevas.length) return [];
  var titulo = nuevas.length + ' mensaje(s) nuevo(s)' + (cfg.notifNoLeidas !== false ? ' sin leer' : '') + ' en el Buzón SUNAT';
  var lista = nuevas.slice(0, 10).map(function (f) { return { empresa: String(f[jE] || ''), fecha: TG_fecha_(aFecha_(f[jF]) || f[jF]), asunto: String(f[jA]).slice(0, 140) }; });
  TG_guardarVistos_(null, V);
  if (cfg.notifWA) {
    try { TGC_wa_({ tipo: 'texto', texto: '✉️ *' + titulo + '*\n' + lista.map(function (x) { return '• *' + x.empresa + '* · ' + x.fecha + ' — ' + x.asunto; }).join('\n') }); }
    catch (e) { console.warn('Mensajes del buzón por WhatsApp: ' + e.message); }
  }
  return [{ html: '✉️ <b>' + titulo + '</b>\n' + lista.map(function (x) {
    return '• <b>' + TG_esc_(x.empresa) + '</b> · ' + x.fecha + ' — ' + TG_esc_(x.asunto);
  }).join('\n') }];
}

function TG_avisoDetracciones_(c, V) {
  // ⚡ (02/12/2026: tardaba 225 s) si la hoja de Detracciones no cambió desde la vuelta anterior, no hay nada nuevo que avisar;
  // si cambió, se lee sin los enlaces de los PDF (lo más lento)
  var props = PropertiesService.getScriptProperties(), mod = '';
  try { mod = String(DriveApp.getFileById(c.cfg.idDetracciones).getLastUpdated().getTime()); } catch (e) {}
  if (mod && V.mapa.det && props.getProperty('TGV_DET_MOD') === mod) return [];
  var filas = leerDetraccionesSunat_(c.cfg, [], { sinEnlaces: true }).filas;
  if (mod) props.setProperty('TGV_DET_MOD', mod);
  var nuevas = TG_nuevos_(V, 'det', filas, function (d) { return d.constancia; });
  if (!nuevas.length) return [];
  var total = nuevas.reduce(function (s, d) { return s + d.monto; }, 0);
  return [{ html: '🏦 <b>' + nuevas.length + ' detracción(es) nueva(s) · S/ ' + TG_num_(total) + '</b>\n' + nuevas.slice(0, 10).map(function (d) {
    return '• ' + TG_fecha_(d.fecha) + ' · ' + TG_esc_(ANA_nombreEmp_(c, d.adquirienteRuc) || d.adquiriente) + ' → ' + TG_esc_(String(d.proveedor).slice(0, 28)) + ' · ' + TG_esc_(d.documento) + ': <b>S/ ' + TG_num_(d.monto) + '</b>';
  }).join('\n') + (nuevas.length > 10 ? '\n<i>… y ' + (nuevas.length - 10) + ' más (/detracciones)</i>' : '') + '\n<i>Ya se descuentan solas de su factura en Cobranzas.</i>' }];
}

function TG_avisoRetenciones_(c, V) {
  var res = [];
  ['Emitidas', 'Recibidas'].forEach(function (h) {
    var t = TG_tablaLibro_(c, 'retenciones', h);
    var jE = TG_col_(t.columnas, 'Empresa'), jR = TG_col_(t.columnas, 'RUC empresa'), jC = TG_col_(t.columnas, 'Comprobante'), jI = TG_col_(t.columnas, 'Importe retenido S/'),
      jN = TG_col_(t.columnas, h === 'Emitidas' ? /^Proveedor/ : 'Agente de retención'), jF = TG_col_(t.columnas, 'Fecha emisión');
    var nuevas = TG_nuevos_(V, 'ret' + h, t.filas, function (f) { return [f[jR], f[jC]].join('|'); });
    if (!nuevas.length) return;
    res.push({ html: '🧾 <b>' + nuevas.length + ' retención(es) ' + (h === 'Emitidas' ? 'emitida(s) (retuvimos)' : 'recibida(s) (nos retuvieron)') + '</b> · S/ ' +
      TG_num_(nuevas.reduce(function (s, f) { return s + aNumero_(f[jI]); }, 0)) + '\n' + nuevas.slice(0, 10).map(function (f) {
        return '• ' + TG_esc_(f[jE]) + ' · ' + TG_esc_(f[jC]) + ' · ' + TG_esc_(String(f[jN] || '').slice(0, 28)) + ': S/ ' + TG_num_(aNumero_(f[jI])) + ' <i>(' + TG_fecha_(aFecha_(f[jF]) || f[jF]) + ')</i>';
      }).join('\n') });
  });
  return res;
}

/** ⚠️ Proveedores / clientes / empresas del grupo que aparecen en la lista SSCO (pestaña ⚠️ SSCO). La primera vez avisa lo que ya hay. */
function TG_avisoSsco_(c, V) {
  var sh = c.ss.getSheetByName(SSCO_PESTANA_);
  if (!sh || sh.getLastRow() < 7) return [];
  var filas = sh.getRange(7, 1, sh.getLastRow() - 6, 15).getValues().filter(function (f) { return /^\d{11}$/.test(String(f[2])); });
  var primera = !V.mapa.ssco;
  var nuevas = TG_nuevos_(V, 'ssco', filas, function (f) { return [f[0], f[2], TG_fecha_(aFecha_(f[7]))].join('|'); });
  if (primera) nuevas = filas;   // revisión inicial: lo que ya está en la lista también importa
  if (!nuevas.length) return [];
  return [{ html: '🚨 <b>' + nuevas.length + ' proveedor(es)/cliente(s) en la lista de Sujetos Sin Capacidad Operativa de SUNAT</b>\n' +
    'Sus facturas no dan crédito fiscal ni sustentan gasto.\n\n' + nuevas.slice(0, 12).map(function (f) {
      return '• ' + TG_esc_(f[0]) + ' · <b>' + TG_esc_(String(f[3]).slice(0, 40)) + '</b> (' + f[2] + ') · ' + TG_esc_(f[1]) +
        (f[9] ? ': ' + f[9] + ' factura(s)' + (f[10] ? ', S/ ' + TG_num_(aNumero_(f[10])) + ' (IGV aprox. S/ ' + TG_num_(aNumero_(f[11])) + ')' : '') : '') +
        '\n   ' + TG_esc_(f[4]);
    }).join('\n') + (nuevas.length > 12 ? '\n…' : '') + '\n\nDetalle en la pestaña <b>⚠️ SSCO</b> de Cuentas por Cobrar y Pagar.' }];
}

function TG_avisoHonorarios_(c, V) {
  var t = TG_tablaLibro_(c, 'honorarios', 'Recibos');
  var jE = TG_col_(t.columnas, 'Empresa'), jR = TG_col_(t.columnas, 'RUC empresa'), jC = TG_col_(t.columnas, 'Comprobante'), jRE = TG_col_(t.columnas, 'RUC emisor'),
    jN = TG_col_(t.columnas, /^Emisor/), jB = TG_col_(t.columnas, 'Renta bruta');
  var nuevas = TG_nuevos_(V, 'hon', t.filas, function (f) { return [f[jR], f[jC], f[jRE]].join('|'); });
  if (!nuevas.length) return [];
  return [{ html: '🧑‍💼 <b>' + nuevas.length + ' recibo(s) por honorarios nuevo(s)</b>\n' + nuevas.slice(0, 10).map(function (f) {
    return '• ' + TG_esc_(f[jE]) + ' · ' + TG_esc_(String(f[jN]).slice(0, 30)) + ' · ' + TG_esc_(f[jC]) + ': S/ ' + TG_num_(aNumero_(f[jB]));
  }).join('\n') }];
}

function TG_avisoVouchers_(c, V) {
  if (!c.cfg.idVouchers) return [];
  var libro = SpreadsheetApp.openById(c.cfg.idVouchers);
  var res = [];
  c.cfg.pestanasVouchers.forEach(function (p) {
    var t;
    try { t = TG_tabla_(libro, p); } catch (e) { return; }
    var jF = TG_col_(t.columnas, 'Fecha'), jO = TG_col_(t.columnas, 'Numero'), jB = TG_col_(t.columnas, 'Banco'), jMo = TG_col_(t.columnas, 'Moneda'),
      jM = TG_col_(t.columnas, 'Monto'), jP = TG_col_(t.columnas, 'Proveedor'), jEm = TG_col_(t.columnas, 'Empresa');
    var g = function (f, j) { return j >= 0 ? f[j] : ''; };
    var nuevas = TG_nuevos_(V, 'vou' + p, t.filas, function (f) { return [p, TG_fecha_(aFecha_(g(f, jF)) || g(f, jF)), g(f, jO), g(f, jM)].join('|'); });
    // ⏳ Los que la persona ya vio en su 📋 Resultado (Telegram / WhatsApp, TG_Avance.js) no se repiten aquí
    var jA = TG_col_(t.columnas, 'Archivo'); if (jA < 0) jA = TG_col_(t.columnas, 'Archivo Original');
    if (jA >= 0 && nuevas.length) {
      var cc = CacheService.getScriptCache(), ks = nuevas.map(function (f) { return 'avt_rep_' + AVT_clave_(f[jA]); }), vistos = cc.getAll(ks);
      nuevas = nuevas.filter(function (f, i) { return !vistos[ks[i]]; });
    }
    if (!nuevas.length) return;
    res.push({ html: '💳 <b>' + nuevas.length + ' voucher(s) nuevo(s)</b> en ' + TG_esc_(p) + '\n' + nuevas.slice(0, 10).map(function (f) {
      return '• ' + TG_fecha_(aFecha_(g(f, jF)) || g(f, jF)) + ' · ' + TG_esc_(g(f, jB)) + ' ' + (/USD|\$/.test(g(f, jMo)) ? 'US$ ' : 'S/ ') + TG_num_(aNumero_(g(f, jM))) +
        ' → ' + TG_esc_(String(g(f, jP)).slice(0, 30)) + (g(f, jEm) ? ' <i>(' + TG_esc_(g(f, jEm)) + ')</i>' : '');
    }).join('\n') + (nuevas.length > 10 ? '\n<i>… y ' + (nuevas.length - 10) + ' más</i>' : ''),
      teclado: [[{ text: '💬 ¿A qué facturas corresponden?', callback_data: 'k:' + TG_guardarBoton_({ t: 'sug', texto: 'Los vouchers registrados hoy: ¿a qué facturas corresponden y cuáles todavía no se usan en ninguna?' }, 86400) }],
        // 🔎 RUC de cada proveedor (📋 Procesados: alias, SIRE, otros vouchers, padrón SUNAT, IA): solo ESTOS vouchers
        [{ text: '🔎 Identificar RUC de los proveedores', callback_data: 'k:' + TG_guardarBoton_({ t: 'tgqruc', filas: nuevas.map(function (f) {
          return [p, String(g(f, jO) || '').replace(/\D/g, ''), aNumero_(g(f, jM))].join('|'); }) }, 86400) }]] });
  });
  return res;
}

function TG_avisoErrores_(c, V, cfg) {
  if (!cfg.github) return [];
  var res = [];
  Object.keys(TG_PROYECTOS_).forEach(function (k) {
    var p = TG_PROYECTOS_[k];
    var runs = TG_ghRuns_(cfg, 5, p.wf).filter(function (r) { return r.status === 'completed'; });
    var malas = TG_nuevos_(V, 'err' + k, runs, function (r) { return r.id + '#' + (r.run_attempt || 1); })
      .filter(function (r) { return r.conclusion === 'failure' || r.conclusion === 'timed_out'; });
    malas.slice(0, 2).forEach(function (r) {
      // Actualización del PROGRAMA de la hoja (al publicar cambios), no una descarga: si una vez posterior ya salió
      // bien, no hay nada que avisar; si no, se avisa con su nombre correcto.
      var esPrograma = r.event === 'push';
      if (esPrograma && runs.some(function (o) { return o.conclusion === 'success' && new Date(o.created_at) > new Date(r.created_at); })) return;
      var f = TG_ghJobsFallidos_(cfg, r.id).filter(function (x) { return /^\d{11}$/.test(String(x)); });   // solo empresas (no «deploy», «empresas»…)
      res.push({ html: '❌ <b>' + (esPrograma ? 'No se pudo actualizar el programa de la hoja de ' : 'Falló la descarga de ') + p.nombre + '</b> · ' + TG_cuando_(r.created_at) +
        (f.length ? '\nEmpresas: ' + TG_esc_(f.map(function (x) { return TG_nombreEmpresa_(cfg, x); }).join(', ')) : '') +
        (esPrograma ? '\n<i>La hoja sigue funcionando con la versión anterior; se vuelve a intentar en la próxima actualización.</i>' : '') +
        '\n<a href="' + r.html_url + '">ver en GitHub</a>',
        teclado: [[{ text: '🔁 Reintentar lo que falló', callback_data: 'rr:' + r.id }]] });
    });
  });
  return res;
}
