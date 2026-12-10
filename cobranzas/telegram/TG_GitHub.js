/**
 * 🤖 Telegram — descargas de SUNAT en GitHub: estado de las corridas, pedir una
 * descarga (paso a paso con botones o desde el chat con la IA), reintentar lo
 * que falló y avisar cuando termina. Usa el 🔑 Token de GitHub guardado en el script.
 */

var TG_PROYECTOS_ = {
  sire: { nombre: '📑 SIRE (compras, ventas y PDF/XML)', wf: 'sire-cadena-completa.yml', unPeriodo: true,
    inputs: function (x) { return { periodo: x.desde || '', ruc: x.empresa === 'todas' ? '' : x.empresa }; } },
  // ⚡ Solo el registro (sin PDF/XML), varias empresas y rango de meses: ver TG_SireRapido.js.
  sire_rapido: { nombre: '⚡ SIRE solo reporte (rápido)', wf: 'sire-solo-reporte.yml',
    inputs: function (x) {
      var d = x.desde || '', h = x.hasta || TG_mes_(0);
      return { ruc: x.empresa === 'todas' ? '' : x.empresa, periodo: !d ? '' : d === h ? d : d + '-' + h, tipo: x.tipo || 'ambos' };
    } },
  retenciones: { nombre: '🧾 Retenciones (CRE)', wf: 'retenciones-descargar.yml',
    inputs: function (x) { return { empresa: x.empresa, periodo: x.desde || TG_mes_(0), hasta: x.hasta || '' }; } },
  honorarios: { nombre: '🧑‍💼 Recibos por honorarios', wf: 'honorarios-descargar.yml',
    inputs: function (x) { return { empresa: x.empresa, periodo: x.desde || TG_mes_(0), hasta: x.hasta || '' }; } },
  notificaciones: { nombre: '📬 Buzón SUNAT', wf: 'notificaciones-descargar.yml',
    inputs: function (x) { return { empresa: x.empresa, desde: x.desde || '', solo_nuevas: !x.desde && x.nuevas !== false ? 'true' : 'false' }; } },
  detracciones: { nombre: '🏦 Detracciones', wf: 'detracciones-descargar.yml',
    inputs: function (x) { return { empresa: x.empresa, desde: x.desde || '', hasta: x.hasta || '' }; } },
  // 🚚 Guías de remisión (XML + PDF a Drive y reporte por empresa). Sin mes = últimos 15 días; con meses = esos meses.
  guias: { nombre: '🚚 Guías de remisión SUNAT', wf: 'gre-descarga.yml', unPeriodo: true,
    inputs: function (x) {
      var d = String(x.desde || '').replace(/\D/g, '').slice(0, 6), h = String(x.hasta || '').replace(/\D/g, '').slice(0, 6) || d;
      if (!d) return { empresa: x.empresa || 'todas', desde: '', hasta: '', modo: 'dias', paralelo: '20' };
      if (h < d) { var t = d; d = h; h = t; }
      var fin = new Date(Number(h.slice(0, 4)), Number(h.slice(4, 6)), 0), hoy = new Date();
      return { empresa: x.empresa || 'todas', desde: d.slice(0, 4) + '-' + d.slice(4, 6) + '-01',
        hasta: Utilities.formatDate(fin > hoy ? hoy : fin, 'America/Lima', 'yyyy-MM-dd'), modo: 'mes', paralelo: '20' };
    } },
};

/* ⚡ Kontaflux (10/12/2026): «📑 SIRE» y «⚡ SIRE rápido» del bot ahora piden la descarga a ⚡ Kontaflux (rápido: lista del SIRE,
 * XML, datos y PDF; compras y ventas; uno o varios meses; una, varias o todas las empresas) en vez de la descarga SIRE antigua.
 * Kontaflux identifica a las empresas por los 4 últimos dígitos del RUC (los registros de GitHub son públicos).
 * Apagar (volver a la descarga antigua): escriba en el bot «kontaflux: no» · encender: «kontaflux: sí». */
var TG_PROYECTOS_ANT_ = { sire: TG_PROYECTOS_.sire, sire_rapido: TG_PROYECTOS_.sire_rapido };
var TG_KF_ = {
  nombre: '⚡ Kontaflux (compras y ventas)', wf: 'comprobantes-pro.yml', wfPedir: 'deploy-comprobantes-pro.yml', kontaflux: true,
  inputs: function (x) {
    var d = String(x.desde || '').replace(/\D/g, '').slice(0, 6) || TG_mes_(0), h = String(x.hasta || '').replace(/\D/g, '').slice(0, 6) || d;
    if (h < d) { var t = d; d = h; h = t; }
    var idx = x.empresa && x.empresa !== 'todas' ? String(x.empresa).split(',').map(function (r) { return String(r).replace(/\D/g, '').slice(-4); }).filter(String).join(',') : '';
    return { accion: 'ejecutar', tarea: 'descargar_mes', anio: d === h ? d : d + '-' + h, idx: idx };
  }
};
function TG_kfActivo_() {
  try { return PropertiesService.getScriptProperties().getProperty('TG_SIRE_KF') !== 'no'; } catch (e) { return true; }
}
/** Pone «sire» y «sire_rapido» en Kontaflux o en la descarga antigua, según el interruptor. */
function TG_kfAplicar_() {
  var kf = TG_kfActivo_();
  TG_PROYECTOS_.sire = kf ? Object.assign({}, TG_KF_, { nombre: '⚡ Kontaflux · SIRE (compras, ventas, XML y PDF)', unPeriodo: false }) : TG_PROYECTOS_ANT_.sire;
  TG_PROYECTOS_.sire_rapido = kf ? Object.assign({}, TG_KF_, { nombre: '⚡ Kontaflux · SIRE rápido (varios meses o empresas)' }) : TG_PROYECTOS_ANT_.sire_rapido;
  return kf;
}
TG_kfAplicar_();
try { TGX_aplicar_(); } catch (eX) {}   // 📑🔗 Declaraciones y Cruce (TG_Cruce.js; si ese archivo carga después, se suman allí)
/** «kontaflux: sí / no» desde el chat → texto de respuesta, o null si no es ese mensaje. */
function TG_kfOnOff_(texto) {
  var m = String(texto || '').match(/^\s*\/?kontaflux\s*:?\s*(s[ií]|no)\s*[.!]?\s*$/i);
  if (!m) return null;
  var no = /^no$/i.test(m[1]);
  PropertiesService.getScriptProperties().setProperty('TG_SIRE_KF', no ? 'no' : 'si');
  TG_kfAplicar_();
  return no ? '⚪ Listo: las descargas del SIRE vuelven a la descarga antigua. Para volver a ⚡ Kontaflux: «kontaflux: sí».'
    : '🟢 Listo: las descargas del SIRE van por ⚡ Kontaflux. Para volver a la descarga antigua: «kontaflux: no».';
}
/** Pide la corrida de un proyecto a GitHub (Kontaflux se pide con su tarea remota). */
function TG_pedirProyecto_(cfg, p, inputs) {
  return TG_gh_(cfg, '/actions/workflows/' + (p.wfPedir || p.wf) + '/dispatches', 'post', { ref: cfg.rama, inputs: inputs });
}

function TG_proyectoDe_(txt) {
  var n = normHeader_(txt || '');
  if (TG_PROYECTOS_[n]) return n;
  if (TG_PROYECTOS_.cruce && /cruce|cruzar/.test(n)) return 'cruce';   // 📑🔗 TG_Cruce.js
  if (TG_PROYECTOS_.declaraciones && /declarac|pdt|0621|0601|0626|plame/.test(n)) return 'declaraciones';
  if (/guia|remision|gre\b/.test(n)) return 'guias';
  if (/rapid|solo (el )?(reporte|registro)|sin (pdf|xml|factura)/.test(n)) return 'sire_rapido';
  if (/sire|compra|venta|registro/.test(n)) return 'sire';
  if (/reten|cre/.test(n)) return 'retenciones';
  if (/honor|rhe|recibo/.test(n)) return 'honorarios';
  if (/notif|buzon|mensaj/.test(n)) return 'notificaciones';
  if (/detrac|spot|constanc/.test(n)) return 'detracciones';
  return '';
}

/** AAAAMM de hace n meses. */
function TG_mes_(n) {
  var d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  return Utilities.formatDate(d, 'America/Lima', 'yyyyMM');
}

/* ============================================================ API de GitHub */

function TG_gh_(cfg, ruta, metodo, carga) {
  if (!cfg.github) throw new Error('falta el 🔑 Token de GitHub (hoja de Cobranzas → menú 🤖 Telegram → 🔑 Token de GitHub).');
  var p = { method: metodo || 'get', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + cfg.github, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (carga) { p.contentType = 'application/json'; p.payload = JSON.stringify(carga); }
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + cfg.owner + '/' + cfg.nombreRepo + ruta, p);
  var c = r.getResponseCode();
  if (c === 401 || c === 403) throw new Error('GitHub rechazó el token (HTTP ' + c + '): revise que tenga permiso "Actions: Read and write".');
  if (c >= 300) throw new Error('GitHub respondió HTTP ' + c + ': ' + r.getContentText().slice(0, 150));
  return c === 204 || !r.getContentText() ? {} : JSON.parse(r.getContentText());
}

function TG_ghRuns_(cfg, n, wf) {
  var ruta = (wf ? '/actions/workflows/' + wf + '/runs' : '/actions/runs') + '?per_page=' + (n || 10);
  return (TG_gh_(cfg, ruta).workflow_runs || []);
}

function TG_ghJobsFallidos_(cfg, runId) {
  var js = TG_gh_(cfg, '/actions/runs/' + runId + '/jobs?per_page=100').jobs || [];
  var out = [];
  js.filter(function (j) { return j.conclusion === 'failure' || j.conclusion === 'timed_out'; }).forEach(function (j) {
    var m = String(j.name).match(/\((\d{11})\)|(\d{11})/);
    if (m) { out.push(m[1] || m[2]); return; }
    // "descargar (todas)": todas las empresas en una máquina; las que fallaron vienen en su anotación.
    if (/todas/.test(j.name)) {
      try {
        var notas = TG_gh_(cfg, '/check-runs/' + j.id + '/annotations') || [];
        var rucs = [];
        notas.forEach(function (n) { if (/Empresas que fallaron/.test(n.title || '')) rucs = rucs.concat(String(n.message).match(/\d{11}/g) || []); });
        if (rucs.length) { out = out.concat(rucs); return; }
      } catch (e) {}
    }
    out.push(j.name);
  });
  return out;
}

function TG_iconoRun_(r) {
  if (r.status !== 'completed') return '⏳';
  return { success: '✅', failure: '❌', cancelled: '⚪', skipped: '⚪', timed_out: '⌛' }[r.conclusion] || '⚠️';
}

function TG_cuando_(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd');
  var dia = Utilities.formatDate(d, 'America/Lima', 'yyyyMMdd');
  var hora = Utilities.formatDate(d, 'America/Lima', 'HH:mm');
  if (dia === hoy) return 'hoy ' + hora;
  var ayer = Utilities.formatDate(new Date(Date.now() - 86400000), 'America/Lima', 'yyyyMMdd');
  return (dia === ayer ? 'ayer ' : Utilities.formatDate(d, 'America/Lima', 'dd/MM ')) + hora;
}

function TG_duracion_(r) {
  var a = new Date(r.run_started_at || r.created_at).getTime(), b = new Date(r.updated_at).getTime();
  var min = Math.max(0, Math.round((b - a) / 60000));
  return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
}

/* ============================================================ estado */

/** Para la IA: últimas corridas de cada descarga. */
function TG_estadoTabla_(cfg, proyecto) {
  var ps = proyecto ? [TG_proyectoDe_(proyecto)].filter(Boolean) : Object.keys(TG_PROYECTOS_);
  var filas = [];
  ps.forEach(function (k) {
    TG_ghRuns_(cfg, 3, TG_PROYECTOS_[k].wf).forEach(function (r) {
      var fallidas = r.conclusion === 'failure' ? TG_ghJobsFallidos_(cfg, r.id).join(', ') : '';
      filas.push([k, TG_iconoRun_(r) + ' ' + (r.status === 'completed' ? r.conclusion : r.status), TG_cuando_(r.created_at), TG_duracion_(r), r.display_title || r.name, fallidas, r.html_url]);
    });
  });
  return { columnas: ['proyecto', 'estado', 'cuando', 'duracion', 'titulo', 'empresas_que_fallaron', 'enlace'], filas: filas };
}

// Otras automatizaciones que también se ven en ⚙️ Estado (solo a pedido).
var TG_ESTADO_EXTRA_ = [
  { nombre: '🧀 Guías en Quesito', wf: 'gre-quesito.yml' },
  { nombre: '🚚 Guías en SUNAT', wf: 'gre-sunat.yml' },
  { nombre: '🧾 Emisión de CRE', wf: 'retenciones-cre.yml' }
];
// Reloj de respaldo de GitHub (hora Lima) de cada descarga diaria; ver los cron de cada workflow.
var TG_ESTADO_RESPALDO_ = { sire: '4:17', notificaciones: '5:07 y 16:07', retenciones: '4:37', honorarios: '4:52', detracciones: '5:07' };

/** Quién la lanzó: 🌙 la diaria (bot u hoja), ⏰ el reloj de GitHub o 👤 a pedido. */
function TG_origenRun_(r) {
  if (r.event === 'schedule') return '⏰ reloj GitHub';
  if (/diario/i.test(r.display_title || '')) return '🌙 automática';
  return '👤 a pedido';
}

/** Cuándo está programada (pestaña 🤖 Telegram «Descargas de madrugada» + respaldo de GitHub). */
function TG_programadaTexto_(k, horario) {
  var h = horario[k], partes = [];
  if (h != null) partes.push('🌙 ' + (h === 0 ? '12' : h > 12 ? h - 12 : h) + (h < 12 ? ' a.m.' : ' p.m.'));
  if (k === 'notificaciones') partes.push('hoja 8:00 y 17:30');
  if (TG_ESTADO_RESPALDO_[k]) partes.push('respaldo ' + TG_ESTADO_RESPALDO_[k]);
  return partes.join(' · ') || 'a pedido';
}

/** ⚙️ Estado: última corrida de cada proyecto (fecha, hora, quién la lanzó, resultado), qué está programado y el historial. */
function TG_enviarEstado_(ctx, arg) {
  var cfg = TG_cfg_(ctx.ss);
  TG_accion_(ctx.chatId, 'typing');
  var lineas = [], botones = [], filas = [], historial = [];
  var horario = {};
  try { horario = TGN_horario_(cfg.noche); } catch (e) {}
  var lista = Object.keys(TG_PROYECTOS_).map(function (k) { return { k: k, nombre: TG_PROYECTOS_[k].nombre, wf: TG_PROYECTOS_[k].wf }; }).concat(TG_ESTADO_EXTRA_);
  try {
    lista.forEach(function (p) {
      var rs = TG_ghRuns_(cfg, 5, p.wf);
      var corto = p.nombre.replace(/\s*\(.*\)$/, '');
      var prog = p.k ? TG_programadaTexto_(p.k, horario) : 'a pedido';
      if (!rs.length) {
        lineas.push('⚪ <b>' + p.nombre + '</b> · sin corridas');
        filas.push('<tr><td>' + corto + '<br><i>' + prog + '</i></td><td>—</td><td>⚪ sin corridas</td></tr>');
        return;
      }
      var r = rs[0];
      var res = r.status === 'completed' ? TG_iconoRun_(r) + ' ' + ({ success: 'bien', failure: 'falló', cancelled: 'cancelada', timed_out: 'tiempo agotado' }[r.conclusion] || r.conclusion) + ' · ' + TG_duracion_(r) : '⏳ en curso';
      var lin = TG_iconoRun_(r) + ' <b>' + p.nombre + '</b> · ' + TG_cuando_(r.created_at) + ' · ' + TG_origenRun_(r) + (r.status === 'completed' ? ' (' + TG_duracion_(r) + ')' : ' · en curso');
      if (r.conclusion === 'failure') {
        var f = [];
        try { f = TG_ghJobsFallidos_(cfg, r.id); } catch (e) {}
        var fs = f.map(function (x) { return TG_nombreEmpresa_(cfg, x); }).join(', ');
        if (fs) { lin += '\n   falló: ' + TG_esc_(fs); res += '<br>' + TG_esc_(fs); }
        botones.push([{ text: '🔁 Reintentar ' + corto.replace(/^\S+\s/, ''), callback_data: 'rr:' + r.id }]);
      }
      var ok = rs.filter(function (x) { return x.conclusion === 'success'; })[0];
      if (r.conclusion !== 'success' && ok) { lin += '\n   último bueno: ' + TG_cuando_(ok.created_at); res += '<br>último bueno ' + TG_cuando_(ok.created_at); }
      lin += ' · <a href="' + r.html_url + '">ver</a>';
      lineas.push(lin);
      filas.push('<tr><td><b>' + corto + '</b><br><i>' + prog + '</i></td><td><a href="' + r.html_url + '">' + TG_cuando_(r.created_at) + '</a><br>' + TG_origenRun_(r) + '</td><td>' + res + '</td></tr>');
      historial.push('<details><summary>' + corto + ' · últimas ' + rs.length + '</summary><ul>' + rs.map(function (x) {
        return '<li>' + TG_iconoRun_(x) + ' ' + TG_cuando_(x.created_at) + ' · ' + TG_origenRun_(x) + (x.status === 'completed' ? ' · ' + TG_duracion_(x) : ' · en curso') + '</li>';
      }).join('') + '</ul></details>');
    });
  } catch (e) {
    return TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message));
  }
  botones.push([{ text: '⬇ Pedir una descarga', callback_data: 'c:descargar' }, { text: '🔄 Actualizar', callback_data: 'c:estado act' }]);
  var rico = '<h2>⚙️ Descargas y robots</h2><p>Última corrida de cada uno (hora de Lima) y cuándo está programado.</p>' +
    '<table bordered striped compact><tr><th>Proyecto · programado</th><th>Última</th><th>Resultado</th></tr>' + filas.join('') + '</table>' +
    '<h3>Historial</h3>' + historial.join('') +
    '<footer>🌙 automática (la pide el bot o la hoja a su hora) · ⏰ reloj de GitHub (respaldo, suele atrasarse) · 👤 a pedido. Las horas 🌙 se cambian en la pestaña 🤖 Telegram, fila «Descargas de madrugada».</footer>';
  TG_mostrarRico_(ctx, rico, '⚙️ <b>Descargas y robots</b> (última corrida de cada uno)\n\n' + lineas.join('\n\n'), botones, !(ctx.esBoton && arg === 'act'));   // 🔄 Actualizar cambia el mismo mensaje
}

function TG_nombreEmpresa_(cfg, ruc) {
  return (cfg.cob && cfg.cob.nombreEmpresa[ruc]) || ruc;
}

function TG_reintentarRun_(ctx, datos) {
  var cfg = TG_cfg_(ctx.ss);
  try {
    TG_gh_(cfg, '/actions/runs/' + datos.id + '/rerun-failed-jobs', 'post');
    var msgR = TG_enviar_(ctx.chatId, '🔁 Reintentando lo que falló de ' + TG_esc_(datos.nombre) + '. ⏳ Este mensaje muestra el avance.');
    TG_seguir_(ctx.chatId, null, datos.id, 'Reintento de ' + datos.nombre, null, msgR);
  } catch (e) {
    TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message));
  }
}

/* ============================================================ pedir una descarga */

/** Paso a paso con botones: proyecto → empresa → periodo → confirmar. paso = "p:<proy>", "e:<proy>:<emp>", "t:<proy>:<emp>:<periodo>" */
function TG_asistenteDescarga_(ctx, paso) {
  var cfg = TG_cfg_(ctx.ss);
  var p = String(paso || '').split(':');
  if (!paso && TGDM_activo_()) { try { return TGDM_menu_(ctx); } catch (eM) { console.warn('Menú nuevo de descargas: ' + eM.message); } }   // ⬇ TG_Descargas.js
  if (!paso) {
    return TG_enviar_(ctx.chatId, '⬇ <b>¿Qué descargo de SUNAT?</b>', Object.keys(TG_PROYECTOS_).map(function (k) {
      return [{ text: TG_PROYECTOS_[k].nombre, callback_data: 'dw:p:' + k }];
    }).concat([[{ text: '⚙️ Ver estado de las descargas', callback_data: 'c:estado' }]]));
  }
  if (p[0] === 'p' && TG_PROYECTOS_[p[1]] && TG_PROYECTOS_[p[1]].soloTodas) {   // 📑🔗 siempre todas las empresas (TG_Cruce.js)
    if (p[1] === 'cruce') { TG_llamar_('editMessageReplyMarkup', { chat_id: ctx.chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } });
      return TG_proponerDescarga_(ctx, { t: 'descarga', proyecto: 'cruce', empresa: 'todas', desde: String(new Date().getFullYear()), hasta: '' }); }
    paso = 'e:' + p[1] + ':todas'; p = paso.split(':');
  }
  if (p[0] === 'p') {
    var filas = [[{ text: '🏢 Todas las empresas', callback_data: 'dw:e:' + p[1] + ':todas' }]];
    var fila = [];
    cfg.cob.grupo.forEach(function (ruc) {
      fila.push({ text: cfg.cob.nombreEmpresa[ruc] || ruc, callback_data: 'dw:e:' + p[1] + ':' + ruc });
      if (fila.length === 3) { filas.push(fila); fila = []; }
    });
    if (fila.length) filas.push(fila);
    if (TGDM_activo_()) filas.push([{ text: '⬅ Menú de descargas', callback_data: 'dm:menu' }]);
    return TG_editarOEnviar_(ctx, TG_PROYECTOS_[p[1]].nombre + '\n<b>¿De qué empresa?</b>', filas);
  }
  if (p[0] === 'e' && p[1] !== 'notificaciones' && TGDM_activo_()) {   // 📅 calendario de meses (TG_Descargas.js)
    try { return TGDM_calendario_(ctx, p[1], p[2], new Date().getFullYear(), 'c'); } catch (eC) { console.warn('Calendario: ' + eC.message); }
  }
  if (p[0] === 'e') {
    var proy = TG_PROYECTOS_[p[1]];
    var base = 'dw:t:' + p[1] + ':' + p[2] + ':';
    var opciones = p[1] === 'notificaciones'
      ? [[{ text: '🆕 Solo lo nuevo (rápido)', callback_data: base + 'n' }],
        [{ text: 'Este mes', callback_data: base + 'm0' }, { text: 'Últimos 3 meses', callback_data: base + 'm3' }],
        [{ text: 'Todo el año', callback_data: base + 'y' }, { text: 'Todo el buzón (lento)', callback_data: base + 'todo' }]]
      : proy.unPeriodo
      ? [[{ text: 'Este mes (' + TG_mes_(0) + ')', callback_data: base + TG_mes_(0) }, { text: 'Mes anterior (' + TG_mes_(1) + ')', callback_data: base + TG_mes_(1) }]]
      : [[{ text: 'Este mes', callback_data: base + 'm0' }, { text: 'Mes anterior', callback_data: base + 'm1' }],
        [{ text: 'Últimos 3 meses', callback_data: base + 'm3' }, { text: 'Todo el año', callback_data: base + 'y' }]];
    return TG_editarOEnviar_(ctx, proy.nombre + ' · ' + (p[2] === 'todas' ? 'todas las empresas' : TG_esc_(TG_nombreEmpresa_(cfg, p[2]))) + '\n<b>¿Qué periodo?</b>' +
      (p[1] === 'sire_rapido' ? '\n<i>Otro rango o varias empresas: escriba, por ejemplo, /sire empresa e, empresa f 202601-202609</i>' : ''), opciones);
  }
  if (p[0] === 't') {
    var per = p[3], desde = '', hasta = '';
    if (/^\d{6}$/.test(per)) desde = per;
    else if (/^\d{6}-\d{6}$/.test(per)) { desde = per.slice(0, 6); hasta = per.slice(7); }   // 📅 calendario: un mes (X-X) o desde–hasta
    else if (per === 'm0') desde = TG_mes_(0);
    else if (per === 'm1') { desde = TG_mes_(1); hasta = TG_mes_(1); }
    else if (per === 'm3') desde = TG_mes_(2);
    else if (per === 'y') desde = new Date().getFullYear() + '01';
    if (p[1] === 'notificaciones' && per === 'm0') desde = TG_mes_(0);
    var acc = { t: 'descarga', proyecto: p[1], empresa: p[2], desde: desde, hasta: hasta };
    if (p[1] === 'notificaciones' && !desde) acc.nuevas = per !== 'todo';
    if (TG_PROYECTOS_[p[1]] && TG_PROYECTOS_[p[1]].unPeriodo) acc.hasta = '';
    TG_llamar_('editMessageReplyMarkup', { chat_id: ctx.chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } });
    return TG_proponerDescarga_(ctx, acc);
  }
}

function TG_editarOEnviar_(ctx, html, teclado) {
  if (ctx.msgId && TG_editar_(ctx.chatId, ctx.msgId, html, teclado)) return;
  TG_enviar_(ctx.chatId, html, teclado);
}

function TG_textoDescarga_(acc, cob) {
  var p = TG_PROYECTOS_[acc.proyecto];
  var emp = acc.empresa === 'todas' ? 'todas las empresas' : String(acc.empresa).split(',').map(function (r) { return (cob && cob.nombreEmpresa[r]) || r; }).join(', ');
  if (acc.proyecto === 'cruce') return p.nombre + ' · todas las empresas · año ' + (String(acc.desde || '').slice(0, 4) || new Date().getFullYear());
  if (acc.proyecto === 'declaraciones' && !acc.desde) return p.nombre + ' · todas las empresas · los meses de siempre (⚙️ Configuración de su hoja)';
  if (acc.proyecto === 'sire_rapido' || p.kontaflux) {
    var h = acc.hasta || TG_mes_(0), d = acc.desde || h;
    return p.nombre + ' · ' + emp + ' · ' + (d === h ? d : d + ' a ' + h) + ' · ' + ({ compra: 'solo compras', venta: 'solo ventas' }[acc.tipo] || 'compras y ventas');
  }
  var per = acc.desde ? (acc.hasta && acc.hasta !== acc.desde ? acc.desde + ' a ' + acc.hasta : (p.unPeriodo || acc.hasta ? acc.desde : 'desde ' + acc.desde)) :
    (acc.proyecto === 'detracciones' ? 'últimos 3 meses' : acc.proyecto === 'guias' ? 'últimos 15 días' : acc.proyecto === 'notificaciones' ? (acc.nuevas === false ? 'todo el buzón' : 'solo lo nuevo') : 'este mes');
  return p.nombre + ' · ' + emp + ' · ' + per;
}

function TG_proponerDescarga_(ctx, acc) {
  var cfg = TG_cfg_(ctx.ss);
  var k = TG_guardarBoton_(acc);
  TG_enviar_(ctx.chatId, '🚀 <b>¿Pido esta descarga a SUNAT?</b>\n' + TG_esc_(TG_textoDescarga_(acc, cfg.cob)) +
    '\n<i>Corre en GitHub (unos minutos por empresa). Solo LEE en SUNAT. Le aviso cuando termine y la hoja respectiva se actualiza sola.</i>',
    [[{ text: '🚀 Sí, descargar', callback_data: 'k:' + k + ':si' }, { text: '✖ Cancelar', callback_data: 'k:' + k + ':no' }]]);
}

function TG_confirmarDescarga_(ctx, acc, op) {
  TG_llamar_('editMessageReplyMarkup', { chat_id: ctx.chatId, message_id: ctx.msgId, reply_markup: { inline_keyboard: [] } });
  if (op === 'no') return TG_enviar_(ctx.chatId, 'Cancelado, no pedí nada.');
  if (TG_yaVisto_('desc' + ctx.chatId + '_' + ctx.msgId)) return;   // doble toque
  var cfg = TG_cfg_(ctx.ss);
  var p = TG_PROYECTOS_[acc.proyecto];
  var inputs = p.inputs(acc);
  try { if (TGSD_tg_(ctx, acc)) return; } catch (eSD) { console.warn('SIRE directo: ' + eSD.message); }   // ⚡ sin GitHub (TG_SireDirecto.js)
  try {
    if (acc.proyecto === 'detracciones') TG_detPedir_(inputs);   // va por la hoja de Detracciones (pone la llave)
    else if (acc.proyecto === 'notificaciones') TG_notPedir_(cfg, inputs);   // va por la hoja de Notificaciones (pone la llave)
    else TG_pedirProyecto_(cfg, p, inputs);
  } catch (e) {
    return TG_enviar_(ctx.chatId, '⚠️ No se pudo pedir la descarga: ' + TG_esc_(e.message));
  }
  if (p.sinSeguir) return TG_enviar_(ctx.chatId, TGX_textoPedido_(acc, TG_esc_(TG_textoDescarga_(acc, cfg.cob))), [[{ text: '📊 Resultado del cruce', callback_data: 'dm:cruce' }]]);   // 🔗 TG_Cruce.js
  var msgD = TG_enviar_(ctx.chatId, '✅ <b>Descarga pedida</b>: ' + TG_esc_(TG_textoDescarga_(acc, cfg.cob)) + '\n⏳ Este mensaje muestra el avance (se actualiza cada minuto). Mientras tanto puede seguir preguntándome.',
    [[{ text: '⚙️ Ver estado', callback_data: 'c:estado' }]]);
  var extra = acc.proyecto === 'sire_rapido' && !p.kontaflux ? { tipo: 'sire_rapido', titulo: TGS_titulo_(inputs) } : {};
  extra.dm = { p: acc.proyecto, e: acc.empresa, d: acc.desde || '', h: acc.hasta || '' };   // ✅ meses bajados (calendario, TG_Descargas.js)
  TG_seguir_(ctx.chatId, p.wf, null, TG_textoDescarga_(acc, cfg.cob), extra, msgD);
}

/* ============================================================ seguimiento (avisar al terminar) */

function TG_seguir_(chatId, wf, runId, texto, extra, msg) {
  var props = PropertiesService.getScriptProperties();
  var lista = JSON.parse(props.getProperty('TG_SEGUIR') || '[]');
  lista.push({ chat: chatId, wf: wf, run: runId, texto: texto, desde: Date.now(), extra: extra || null, msg: msg || 0 });
  props.setProperty('TG_SEGUIR', JSON.stringify(lista.slice(-20)));
  TG_programarSeguimiento_(msg ? 1 : 4);   // ⏳ con mensaje de avance: se mira cada minuto
}

/**
 * ⏳ Avance en vivo de una corrida de GitHub: edita el mensaje de Telegram con cada máquina (empresa) y el paso en que va.
 * Con muchas máquinas, la cuenta (✅ 5 · ⏳ 2 · 🕐 3) y solo las que están trabajando.
 */
function TG_avanceRun_(cfg, s, r) {
  if (!s.msg || String(s.chat).indexOf('wa') === 0) return;
  var jobs = [];
  try { jobs = TG_gh_(cfg, '/actions/runs/' + r.id + '/jobs?per_page=60').jobs || []; } catch (e) { return; }
  var icono = function (j) { return j.status !== 'completed' ? (j.status === 'in_progress' ? '⏳' : '🕐') : ({ success: '✅', failure: '❌', cancelled: '⚪', skipped: '⚪' }[j.conclusion] || '⚠️'); };
  var paso = function (j) { var st = (j.steps || []).filter(function (x) { return x.status === 'in_progress'; })[0]; return st ? ': ' + st.name : ''; };
  var min = Math.max(0, Math.round((Date.now() - new Date(r.run_started_at || r.created_at).getTime()) / 60000));
  var lineas;
  if (jobs.length <= 8) lineas = jobs.map(function (j) { return icono(j) + ' ' + TG_esc_(j.name + (j.status === 'in_progress' ? paso(j) : '')); });
  else {
    var cuenta = {}; jobs.forEach(function (j) { var i = icono(j); cuenta[i] = (cuenta[i] || 0) + 1; });
    lineas = [Object.keys(cuenta).map(function (i) { return i + ' ' + cuenta[i]; }).join(' · ')]
      .concat(jobs.filter(function (j) { return j.status === 'in_progress'; }).slice(0, 6).map(function (j) { return '⏳ ' + TG_esc_(j.name + paso(j)); }));
  }
  var hechos = jobs.filter(function (j) { return j.status === 'completed'; }).length, de = jobs.length, que = '';
  if (jobs.length === 1 && (jobs[0].steps || []).length) {   // una sola máquina: el avance va por sus pasos
    var st = jobs[0].steps; hechos = st.filter(function (x) { return x.status === 'completed'; }).length; de = st.length; que = ' pasos';
  }
  var pct = de ? Math.round(100 * hechos / de) : 0;
  if (r.status === 'completed') pct = 100;
  TG_editar_(s.chat, s.msg, (r.status === 'completed' ? TG_iconoRun_(r) + ' <b>Terminó</b>: ' : '⏳ <b>En curso</b> · ' + min + ' min: ') + TG_esc_(s.texto) + '\n' +
    (de > 1 ? '▓'.repeat(Math.round(pct / 10)) + '░'.repeat(10 - Math.round(pct / 10)) + ' ' + pct + ' % · ' + hechos + ' de ' + de + que + '\n' : '') + lineas.join('\n') +
    (TGDM_activo_() ? TGDM_eta_(cfg, s, r, pct) : '') +   // ⏱ cuánto falta (TG_Descargas.js)
    '\n<a href="' + r.html_url + '">ver en GitHub</a>', TGDM_activo_() ? TGDM_botonesAvance_(r) : [[{ text: '⚙️ Ver estado', callback_data: 'c:estado' }]]);
}

function TG_programarSeguimiento_(min) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'TG_seguirDescargas') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('TG_seguirDescargas').timeBased().after(min * 60000).create();
}

/** Disparador: revisa las descargas pedidas desde Telegram y avisa las que terminaron. */
function TG_seguirDescargas__reg() {
  var props = PropertiesService.getScriptProperties();
  var lista = JSON.parse(props.getProperty('TG_SEGUIR') || '[]');
  if (!lista.length) return;
  var ss = TG_ss_();
  var cfg = TG_cfg_(ss);
  var quedan = [];
  lista.forEach(function (s) {
    try {
      var r = null;
      if (s.run) r = TG_gh_(cfg, '/actions/runs/' + s.run);
      else {
        // Si se sabe el nombre de la corrida (⚡ SIRE solo reporte), solo vale la que se llama así.
        r = TG_ghRuns_(cfg, 10, s.wf).filter(function (x) { return x.event === 'workflow_dispatch' && new Date(x.created_at).getTime() >= s.desde - 90000 &&
            (!s.extra || !s.extra.titulo || x.display_title === s.extra.titulo); })
          .sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); })[0] || null;
        if (r) s.run = r.id;
      }
      var edad = Date.now() - s.desde;
      if (!r) { if (edad < 30 * 60000) quedan.push(s); return; }
      if (r.status !== 'completed' || (s.run && r.run_attempt && r.updated_at && new Date(r.updated_at).getTime() < s.desde)) {
        try { TG_avanceRun_(cfg, s, r); } catch (eA) { console.warn('Avance de la corrida: ' + eA.message); }   // ⏳
        if (edad < 4 * 3600000) quedan.push(s);
        else if (String(s.chat).indexOf('wa') !== 0) TG_enviar_(s.chat, '⏳ ' + TG_esc_(s.texto) + ' sigue corriendo después de 4 horas: <a href="' + r.html_url + '">ver en GitHub</a>');
        return;
      }
      try { TG_avanceRun_(cfg, s, r); } catch (eA) {}   // ⏳ el mensaje de avance queda con el estado final
      if (r.conclusion === 'success' && s.extra && s.extra.dm) TGDM_anotarHecho_(s.extra.dm);   // ✅ para el calendario
      if (s.extra && s.extra.tipo === 'cre') return TGR_avisarFin_(cfg, s, r);
      if (s.extra && s.extra.tipo === 'constancia') return TGR_constanciaFin_(cfg, s, r);   // 📄 constancia bajada de SUNAT (TG_Retener.js)   // 🧾 comprobante de retención (TG_Retener.js)
      if (s.extra && s.extra.tipo === 'sire_rapido') return TGS_avisarFin_(cfg, s, r);   // ⚡ SIRE solo reporte (TG_SireRapido.js)
      var fallidas = r.conclusion === 'failure' ? TG_ghJobsFallidos_(cfg, r.id) : [];
      var botones = fallidas.length ? [[{ text: '🔁 Reintentar lo que falló', callback_data: 'rr:' + r.id }]] : null;
      TG_enviar_(s.chat, TG_iconoRun_(r) + ' <b>' + (r.conclusion === 'success' ? 'Descarga terminada' : 'La descarga terminó con problemas') + '</b>: ' + TG_esc_(s.texto) +
        ' (' + TG_duracion_(r) + ')' + (fallidas.length ? '\nFalló: ' + TG_esc_(fallidas.map(function (x) { return TG_nombreEmpresa_(cfg, x); }).join(', ')) : '') +
        '\n<a href="' + r.html_url + '">ver en GitHub</a>' + (r.conclusion === 'success' ? '\n<i>La hoja respectiva toma los datos en su próxima actualización.</i>' : ''), botones);
    } catch (e) {
      console.warn('Seguimiento: ' + e.message);
      if (Date.now() - s.desde < 4 * 3600000) quedan.push(s);
    }
  });
  props.setProperty('TG_SEGUIR', JSON.stringify(quedan));
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'TG_seguirDescargas') ScriptApp.deleteTrigger(t); });
  if (quedan.length) TG_programarSeguimiento_(quedan.some(function (x) { return x.msg; }) ? 1 : 5);   // ⏳ con avance en vivo: cada minuto
}

/**
 * 🏦 Detracciones: el robot ya no guarda en el repositorio (es público); manda lo bajado directo a la hoja de
 * Detracciones con una llave que pone esa hoja. Por eso la descarga se le pide a ELLA (?pedir=1, con la clave del
 * puente que esta hoja deja en los metadatos de la de Detracciones; detracciones/apps_script/Web.js).
 */
function TG_detPedir_(inputs) {
  var id = leerConfig_(ssPrincipal_()).idDetracciones;
  if (!id) throw new Error('falta el ID de la hoja de Detracciones en ⚙️ Config');
  var libro = SpreadsheetApp.openById(id);
  var w = libro.createDeveloperMetadataFinder().withKey('DET_WEB').find();
  if (!w.length) throw new Error('la hoja de Detracciones aún no registró su aplicación web (se registra al publicarla)');
  var m = libro.createDeveloperMetadataFinder().withKey('DET_PUENTE').find(), k = m.length ? String(m[0].getValue() || '') : '';
  if (k.length < 40) {
    k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    m.forEach(function (x) { try { x.remove(); } catch (e) {} });
    libro.addDeveloperMetadata('DET_PUENTE', k, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
  }
  var q = { pedir: '1', k: k, empresa: inputs.empresa || 'todas', desde: inputs.desde || '', hasta: inputs.hasta || '', diario: inputs.diario || '' };
  var url = 'https://script.google.com/macros/s/' + w[0].getValue() + '/exec?' + Object.keys(q).map(function (x) { return x + '=' + encodeURIComponent(q[x]); }).join('&');
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }), j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('la hoja de Detracciones respondió raro (HTTP ' + r.getResponseCode() + ')'); }
  if (!j.ok) throw new Error('hoja de Detracciones: ' + (j.error || '?'));
  return j;
}

/**
 * El Buzón SUNAT ya no se guarda en GitHub (el repositorio es público): el robot manda lo bajado a la hoja
 * «Notificaciones · Grupo» con una llave que pone esa hoja. Por eso la descarga se le pide a la hoja (su aplicación
 * web, ?pedir=1) con la clave del metadato 'NOT_PUENTE'; la dirección la deja la hoja al publicarse ('NOT_WEB').
 */
function TG_notPedir_(cfg, inputs) {
  if (!cfg.idNotificaciones) throw new Error('falta el ID de la hoja de Notificaciones en la configuración del bot');
  var libro = SpreadsheetApp.openById(cfg.idNotificaciones);
  var w = libro.createDeveloperMetadataFinder().withKey('NOT_WEB').find();
  if (!w.length) throw new Error('la hoja de Notificaciones aún no registró su aplicación web (se registra al publicarla)');
  var m = libro.createDeveloperMetadataFinder().withKey('NOT_PUENTE').find(), k = m.length ? String(m[0].getValue() || '') : '';
  if (k.length < 40) {
    k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    m.forEach(function (x) { try { x.remove(); } catch (e) {} });
    libro.addDeveloperMetadata('NOT_PUENTE', k, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
  }
  var q = { pedir: '1', k: k, empresa: inputs.empresa || 'todas', desde: inputs.desde || '', diario: inputs.diario || '',
    solo_nuevas: inputs.solo_nuevas === undefined ? '' : String(inputs.solo_nuevas), pdf: inputs.pdf === undefined ? '' : String(inputs.pdf) };
  var url = 'https://script.google.com/macros/s/' + w[0].getValue() + '/exec?' + Object.keys(q).map(function (x) { return x + '=' + encodeURIComponent(q[x]); }).join('&');
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }), j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('la hoja de Notificaciones respondió raro (HTTP ' + r.getResponseCode() + ')'); }
  if (!j.ok) throw new Error('hoja de Notificaciones: ' + (j.error || '?'));
  return j;
}
