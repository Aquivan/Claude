/**
 * ⬇ Menú de descargas moderno (Telegram y WhatsApp) — 02/12/2026.
 *
 *  · Menú completo con colores: SIRE, SIRE rápido, Retenciones, Honorarios, Detracciones, Buzón, 🔎 un comprobante;
 *    y abajo ⏳ En curso, 🔁 Reintentar fallidas, 🕘 Últimas 10 (con los números al día).
 *  · 📅 Calendario de meses: ◀ año ▶, un mes o «Varios meses» (desde–hasta); ✅ en los meses ya bajados desde el bot;
 *    los meses futuros salen apagados.
 *  · ⏳ Avance: barra, % por pasos, tiempo que lleva y lo que falta (según cuánto tardaron las últimas), con
 *    🔄 Actualizar y ⏹ Cancelar (pide confirmación).
 *  · WhatsApp: el mismo menú con números.
 *
 * Encender / apagar: «menú de descargas: no» (vuelve el de antes) · «menú de descargas: sí» (propiedad TGDM_NO).
 * Si algo de aquí falla, se usa el menú de antes (no traba el bot).
 */

var TGDM_MESES_ = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
var TGDM_ONOFF_RX_ = /^\s*\/?men[uú]\s+de\s+descargas?\s*:?\s*(s[ií]|no)\s*[.!]?\s*$/i;

function TGDM_activo_() {
  try { return PropertiesService.getScriptProperties().getProperty('TGDM_NO') !== '1'; } catch (e) { return true; }
}

function TGDM_onOff_(texto) {
  var m = String(texto || '').match(TGDM_ONOFF_RX_);
  if (!m) return null;
  var no = /^no$/i.test(m[1]);
  PropertiesService.getScriptProperties().setProperty('TGDM_NO', no ? '1' : '0');
  return no ? '⚪ Listo: vuelve el menú de descargas de antes. Para el nuevo: «menú de descargas: sí».'
    : '🟢 Listo: menú de descargas nuevo (calendario, en curso, reintentar). Para el de antes: «menú de descargas: no».';
}

/** Workflows de descargas (para «en curso», «fallidas», «últimas»). */
function TGDM_wfs_() {
  var o = {};
  Object.keys(TG_PROYECTOS_).forEach(function (k) { o[TG_PROYECTOS_[k].wf] = TG_PROYECTOS_[k].nombre; });
  return o;
}

/** Corridas recientes de las descargas (una sola consulta a GitHub; 1 min en memoria). */
function TGDM_corridas_(cfg) {
  var c = CacheService.getScriptCache(), s = c.get('tgdm_runs');
  if (s) return JSON.parse(s);
  var wfs = TGDM_wfs_();
  var runs = TG_ghRuns_(cfg, 60).filter(function (r) { return wfs[String(r.path || '').split('/').pop()]; }).map(function (r) {
    return { id: r.id, wf: String(r.path).split('/').pop(), t: r.display_title || r.name, st: r.status, co: r.conclusion, url: r.html_url,
      ini: r.run_started_at || r.created_at, fin: r.updated_at, intento: r.run_attempt || 1 };
  });
  try { c.put('tgdm_runs', JSON.stringify(runs), 60); } catch (e) {}
  return runs;
}

function TGDM_fallidas_(runs) {
  // la última corrida de cada (workflow + título) que terminó mal en las últimas 48 h (si después salió bien, ya no cuenta)
  var visto = {}, out = [], lim = Date.now() - 48 * 3600000;
  runs.forEach(function (r) {
    var k = r.wf + '|' + r.t;
    if (visto[k]) return;
    visto[k] = true;
    if (r.st === 'completed' && /failure|timed_out/.test(r.co || '') && new Date(r.fin).getTime() > lim) out.push(r);
  });
  return out;
}

/* ---------------------------------------------------------------- menú principal */

function TGDM_menu_(ctx) {
  var cfg = TG_cfg_(ctx.ss), runs = [];
  try { runs = TGDM_corridas_(cfg); } catch (e) { console.warn('Menú de descargas: ' + e.message); }
  var curso = runs.filter(function (r) { return r.st !== 'completed'; }).length, fall = TGDM_fallidas_(runs).length;
  var b = function (t, d, st) { var x = { text: t, callback_data: d }; if (st) x.style = st; return x; };
  var P = TG_PROYECTOS_;
  var filas = [
    [b(P.sire.nombre.replace(/\s*\(.*\)/, ' completo'), 'dw:p:sire', 'primary'), b(P.sire_rapido.nombre.replace(/\s*\(.*\)/, '').replace('solo reporte', 'rápido'), 'dw:p:sire_rapido', 'primary')],
    [b(P.retenciones.nombre.replace(/\s*\(.*\)/, ''), 'dw:p:retenciones'), b(P.honorarios.nombre.replace('Recibos por honorarios', 'Honorarios'), 'dw:p:honorarios')],
    [b(P.detracciones.nombre, 'dw:p:detracciones'), b(P.notificaciones.nombre.replace(' SUNAT', ''), 'dw:p:notificaciones')],
    [b(P.guias.nombre.replace(' SUNAT', ''), 'dw:p:guias'), b('🔎 Un comprobante en SUNAT', 'dm:comp')]
  ];
  if (P.declaraciones && P.cruce) filas.push([b('📑 Declaraciones', 'dw:p:declaraciones'), b('🔗 Cruce facturas-guías', 'dw:p:cruce')],   // 📑🔗 TG_Cruce.js
    [b('📊 Resultado del cruce', 'dm:cruce')]);
  filas = filas.concat([
    [b('⏳ En curso' + (curso ? ' (' + curso + ')' : ''), 'dm:curso'), b('🔁 Reintentar fallidas' + (fall ? ' (' + fall + ')' : ''), 'dm:fall', fall ? 'danger' : '')],
    [b('🕘 Últimas 10', 'dm:ult'), b('⚙️ Estado por empresa', 'c:estado')]
  ]);
  var txt = '⬇ <b>Descargas de SUNAT</b>\nElija qué bajar. ' + (curso ? '⏳ ' + curso + ' en curso. ' : '') + (fall ? '❌ ' + fall + ' fallida(s) en las últimas 48 h.' : '') +
    '\n<i>También puede escribirlo: «SIRE de EMPRESA B de agosto 2026» o «retenciones de Empresa E de enero a junio».</i>';
  return TG_editarOEnviar_(ctx, txt, filas);
}

/* ---------------------------------------------------------------- calendario */

/** modo: 'c' = un mes · 'r' = varios (elige el primero) · 'r2' = varios (elige el último; desde = primero). */
function TGDM_calendario_(ctx, proy, emp, anio, modo, desde) {
  var cfg = TG_cfg_(ctx.ss), P = TG_PROYECTOS_[proy];
  var hoy = new Date(), mesHoy = Number(Utilities.formatDate(hoy, 'America/Lima', 'yyyyMM'));
  anio = Number(anio) || hoy.getFullYear();
  var hechos = TGDM_hechos_(proy, emp);
  var filas = [], fila = [];
  for (var m = 1; m <= 12; m++) {
    var per = anio * 100 + m, ps = String(per), t = TGDM_MESES_[m - 1], d;
    if (per > mesHoy || (modo === 'r2' && per < Number(desde))) d = { text: '· ' + t + ' ·', callback_data: 'dm:no' };
    else if (modo === 'c') d = { text: (hechos[ps] ? '✅ ' : '') + t, callback_data: 'dw:t:' + proy + ':' + emp + ':' + (P.unPeriodo ? ps : ps + '-' + ps) };
    else if (modo === 'r') d = { text: (hechos[ps] ? '✅ ' : '') + t, callback_data: 'dm:r2:' + proy + ':' + emp + ':' + ps + ':' + anio };
    else d = { text: (ps === String(desde) ? '▶ ' : '') + t, callback_data: 'dw:t:' + proy + ':' + emp + ':' + desde + '-' + ps };
    if (per === mesHoy || ps === String(desde)) d.style = 'primary';
    fila.push(d);
    if (fila.length === 4) { filas.push(fila); fila = []; }
  }
  var nav = 'dm:' + (modo === 'r2' ? 'r2' : modo) + ':' + proy + ':' + emp + ':' + (modo === 'r2' ? desde + ':' : '');
  filas.unshift([{ text: '◀ ' + (anio - 1), callback_data: nav + (anio - 1) }, { text: '📅 ' + anio, callback_data: 'dm:no' },
    { text: (anio + 1) + ' ▶', callback_data: anio + 1 > hoy.getFullYear() ? 'dm:no' : nav + (anio + 1) }]);
  var pie = [];
  if (modo === 'c' && !P.unPeriodo) pie.push({ text: '📅 Varios meses (desde–hasta)', callback_data: 'dm:r:' + proy + ':' + emp + ':' + anio });
  if (modo !== 'c') pie.push({ text: '↩ Un solo mes', callback_data: 'dm:c:' + proy + ':' + emp + ':' + anio });
  pie.push({ text: '⬅ Volver', callback_data: 'dw:p:' + proy });
  filas.push(pie);
  var quien = emp === 'todas' ? 'todas las empresas' : TG_esc_(TG_nombreEmpresa_(cfg, emp));
  var titulo = P.nombre + ' · ' + quien + '\n<b>' + (modo === 'c' ? '¿Qué mes?' : modo === 'r' ? '📅 Varios meses: toque el PRIMER mes' :
    '📅 Desde ' + TGDM_MESES_[Number(String(desde).slice(4)) - 1] + ' ' + String(desde).slice(0, 4) + ': toque el ÚLTIMO mes') + '</b>' +
    (Object.keys(hechos).length ? '\n<i>✅ = ya bajado desde el bot</i>' : '') +
    (P.unPeriodo ? '\n<i>El SIRE completo baja un mes a la vez (para varios: ⚡ SIRE rápido).</i>' : '');
  return TG_editarOEnviar_(ctx, titulo, filas);
}

/** Meses ya bajados con éxito desde el bot (se anotan al terminar, TG_seguirDescargas). */
function TGDM_hechos_(proy, emp) {
  var o = {};
  try {
    var h = JSON.parse(PropertiesService.getScriptProperties().getProperty('TGDM_HECHOS') || '{}');
    Object.keys(h).forEach(function (k) {
      var p = k.split('|');
      if (p[0] === proy && (p[1] === emp || p[1] === 'todas')) o[p[2]] = h[k];
    });
  } catch (e) {}
  return o;
}

/** Al terminar bien una descarga: anota sus meses (para la ✅ del calendario). dm = {p, e, d, h} */
function TGDM_anotarHecho_(dm) {
  if (!dm || !dm.p || !dm.d) return;
  try {
    var props = PropertiesService.getScriptProperties(), h = JSON.parse(props.getProperty('TGDM_HECHOS') || '{}');
    var d = Number(dm.d), fin = Number(dm.h || dm.d), hoy = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM');
    for (var p = d, n = 0; p <= fin && n < 36; n++) {
      h[dm.p + '|' + (dm.e || 'todas') + '|' + p] = hoy;
      p = p % 100 === 12 ? p + 89 : p + 1;
    }
    var ks = Object.keys(h);
    if (ks.length > 600) ks.slice(0, ks.length - 600).forEach(function (k) { delete h[k]; });
    props.setProperty('TGDM_HECHOS', JSON.stringify(h));
  } catch (e) { console.warn('Meses bajados: ' + e.message); }
}

/* ---------------------------------------------------------------- en curso · fallidas · últimas */

function TGDM_lista_(ctx, cual) {
  var cfg = TG_cfg_(ctx.ss), runs;
  try { CacheService.getScriptCache().remove('tgdm_runs'); runs = TGDM_corridas_(cfg); } catch (e) { return TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message)); }
  var wfs = TGDM_wfs_(), sel, titulo, filas = [];
  var linea = function (r) {
    return TG_iconoRun_({ status: r.st, conclusion: r.co }) + ' ' + TG_esc_(wfs[r.wf] || r.wf) + ' · ' + TG_esc_(String(r.t).slice(0, 60)) + ' · ' + TG_cuando_(r.ini) +
      (r.st === 'completed' ? ' · ' + TG_duracion_({ run_started_at: r.ini, updated_at: r.fin }) : '') + ' · <a href="' + r.url + '">ver</a>';
  };
  if (cual === 'curso') {
    sel = runs.filter(function (r) { return r.st !== 'completed'; });
    titulo = sel.length ? '⏳ <b>En curso (' + sel.length + ')</b>' : '⏳ No hay descargas en curso ahora.';
    sel.slice(0, 8).forEach(function (r) {
      filas.push([{ text: '👁 Seguir: ' + String(wfs[r.wf] || r.t).replace(/\s*\(.*\)/, '').slice(0, 30), callback_data: 'dm:v:' + r.id },
        { text: '⏹ Cancelar', callback_data: 'dm:x:' + r.id, style: 'danger' }]);
    });
  } else if (cual === 'fall') {
    sel = TGDM_fallidas_(runs);
    titulo = sel.length ? '🔁 <b>Fallidas en las últimas 48 h (' + sel.length + ')</b>\nToque para volver a correr SOLO lo que falló:' : '✅ No hay descargas fallidas en las últimas 48 h.';
    sel.slice(0, 8).forEach(function (r) {
      filas.push([{ text: '🔁 ' + String(wfs[r.wf] || '').replace(/\s*\(.*\)/, '').slice(0, 22) + ' · ' + String(r.t).slice(0, 25), callback_data: 'rr:' + r.id, style: 'primary' }]);
    });
  } else {
    sel = runs.slice(0, 10);
    titulo = '🕘 <b>Últimas ' + sel.length + ' descargas</b>';
  }
  filas.push([{ text: '⬅ Menú de descargas', callback_data: 'dm:menu' }]);
  return TG_editarOEnviar_(ctx, titulo + (sel.length ? '\n' + sel.slice(0, 10).map(linea).join('\n') : ''), filas);
}

/* ---------------------------------------------------------------- avance: tiempo estimado, actualizar, cancelar */

/** Minutos que suele tardar ese workflow (mediana de las últimas que salieron bien; 6 h en memoria). */
function TGDM_tipico_(cfg, wf) {
  if (!wf) return 0;
  var c = CacheService.getScriptCache(), k = 'tgdm_tip_' + wf, s = c.get(k);
  if (s) return Number(s);
  var mins = [];
  try {
    TG_gh_(cfg, '/actions/workflows/' + wf + '/runs?status=success&per_page=8').workflow_runs.forEach(function (r) {
      mins.push((new Date(r.updated_at) - new Date(r.run_started_at || r.created_at)) / 60000);
    });
  } catch (e) {}
  mins.sort(function (a, b) { return a - b; });
  var med = mins.length ? Math.round(mins[Math.floor(mins.length / 2)]) : 0;
  try { c.put(k, String(med), 21600); } catch (e) {}
  return med;
}

/** Línea extra del mensaje de avance: «faltan ~N min (suele tardar M)». */
function TGDM_eta_(cfg, s, r, pct) {
  if (r.status === 'completed') return '';
  var tip = TGDM_tipico_(cfg, s.wf || String(r.path || '').split('/').pop());
  var min = (Date.now() - new Date(r.run_started_at || r.created_at).getTime()) / 60000;
  if (!tip) return '';
  var falta = Math.max(1, Math.round(tip - min));
  return min > tip * 1.5 ? '\n🐢 Va más lento que lo normal (suele tardar ~' + tip + ' min).' : '\n⏱ Faltan ~' + falta + ' min (suele tardar ~' + tip + ' min).';
}

function TGDM_botonesAvance_(r) {
  if (r.status === 'completed') return [[{ text: '⬇ Menú de descargas', callback_data: 'dm:menu' }, { text: '⚙️ Ver estado', callback_data: 'c:estado' }]];
  return [[{ text: '🔄 Actualizar', callback_data: 'dm:u:' + r.id, style: 'primary' }, { text: '⏹ Cancelar', callback_data: 'dm:x:' + r.id, style: 'danger' }]];
}

/* ---------------------------------------------------------------- botones dm:… */

function TGDM_boton_(ctx, d) {
  var p = String(d || '').split(':'), cfg;
  if (p[0] === 'no') return;
  if (p[0] === 'menu') return TGDM_menu_(ctx);
  if (p[0] === 'cruce') return TGX_cruceTg_(ctx);   // 📊 resultado del cruce facturas-guías (TG_Cruce.js)
  if (p[0] === 'curso' || p[0] === 'fall' || p[0] === 'ult') return TGDM_lista_(ctx, p[0]);
  if (p[0] === 'c' || p[0] === 'r') return TGDM_calendario_(ctx, p[1], p[2], p[3], p[0]);
  if (p[0] === 'r2') return TGDM_calendario_(ctx, p[1], p[2], p[4], 'r2', p[3]);
  if (p[0] === 'comp') {
    var ses = TG_sesion_(ctx.chatId); ses.esperando = { tipo: 'dm_comp' }; TG_guardarSesion_(ctx.chatId, ses);
    return TG_enviar_(ctx.chatId, '🔎 <b>¿Qué comprobante consulto en SUNAT?</b>\nEscriba el RUC del emisor y la serie-número, por ejemplo:\n<i>20999000205 F001-10892</i>');
  }
  cfg = TG_cfg_(ctx.ss);
  if (p[0] === 'v' || p[0] === 'u') {   // 👁 seguir / 🔄 actualizar el avance de una corrida
    var r = TG_gh_(cfg, '/actions/runs/' + p[1]);
    var props = PropertiesService.getScriptProperties(), lista = JSON.parse(props.getProperty('TG_SEGUIR') || '[]');
    var s = lista.filter(function (x) { return String(x.run) === String(p[1]); })[0];
    if (!s || p[0] === 'v') {
      s = { chat: ctx.chatId, wf: String(r.path || '').split('/').pop(), run: r.id, texto: r.display_title || r.name, desde: Date.now(), msg: 0 };
      s.msg = TG_enviar_(ctx.chatId, '⏳ Siguiendo: ' + TG_esc_(s.texto) + '…');
      if (r.status !== 'completed') { lista.push(s); props.setProperty('TG_SEGUIR', JSON.stringify(lista.slice(-20))); TG_programarSeguimiento_(1); }
    } else if (ctx.msgId) s.msg = ctx.msgId;
    return TG_avanceRun_(cfg, s, r);
  }
  if (p[0] === 'x') {   // ⏹ cancelar: primero se pregunta
    return TG_enviar_(ctx.chatId, '⏹ <b>¿Cancelo esta descarga?</b> Lo que ya bajó queda; lo que falta no se baja.',
      [[{ text: '⏹ Sí, cancelar', callback_data: 'dm:xx:' + p[1], style: 'danger' }, { text: 'No, que siga', callback_data: 'x' }]]);
  }
  if (p[0] === 'xx') {
    try { TG_gh_(cfg, '/actions/runs/' + p[1] + '/cancel', 'post'); } catch (e) { return TG_enviar_(ctx.chatId, '⚠️ No pude cancelar: ' + TG_esc_(e.message)); }
    try { CacheService.getScriptCache().remove('tgdm_runs'); } catch (e) {}
    try { REG_anotar_('Telegram', 'descarga cancelada', '', String(p[1])); } catch (e) {}
    return TG_editarOEnviar_(ctx, '⏹ Listo: pedí cancelar la descarga. En unos segundos se detiene.', [[{ text: '⬇ Menú de descargas', callback_data: 'dm:menu' }]]);
  }
}

/* ---------------------------------------------------------------- WhatsApp (números) */

var TGDM_WA_OPC_ = [
  ['sire', '⚡ SIRE por Kontaflux (compras, ventas, XML y PDF)'], ['sire_rapido', '⚡ SIRE por Kontaflux · varios meses o empresas'],
  ['retenciones', '🧾 Retenciones (CRE)'], ['honorarios', '🧑‍💼 Recibos por honorarios'], ['detracciones', '🏦 Detracciones'],
  ['notificaciones', '📬 Buzón SUNAT'], ['guias', '🚚 Guías de remisión'], ['declaraciones', '📑 Declaraciones (PDT 621, 601, 626) · todas las empresas'],
  ['cruce', '🔗 Cruzar facturas con guías · todas las empresas'], ['cruce_ver', '📊 Resultado del cruce facturas-guías'],
  ['curso', '⏳ En curso'], ['fall', '🔁 Reintentar fallidas'], ['ult', '🕘 Últimas 10']
];
/** Opciones del menú de WhatsApp que están encendidas (📑🔗 se pueden apagar: TG_Cruce.js). */
function TGDM_waOpc_() {
  return TGDM_WA_OPC_.filter(function (o) { return !/^(declaraciones|cruce|cruce_ver)$/.test(o[0]) || TGX_activo_(); });
}

/** «descargar» / «descargas» por WhatsApp → menú con números; «3» → pide empresa y periodo; luego lo arma la IA (lanzar_descarga). */
function TGDM_wa_(ss, texto, clave) {
  var t = String(texto || '').trim(), ses = TG_sesion_(clave), r = function (x) { return { ok: true, respuesta: x, tablas: [], sugerencias: [], archivos: [], avisos: [] }; };
  var oo = TGDM_onOff_(t) || TGSD_onOff_(t) || TG_kfOnOff_(t) || TGX_onOff_(t);   // ⚡ «sire directo: sí/no» también por WhatsApp
  if (oo) return r(oo);
  if (!TGDM_activo_()) return null;
  if (/^\/?(descargar|descargas|men[uú] de descargas)$/i.test(t)) {
    ses.esperando = { tipo: 'dm_wa' }; TG_guardarSesion_(clave, ses);
    return r('⬇ *Descargas de SUNAT* — responda con el número:\n' + TGDM_waOpc_().map(function (o, i) { return (i + 1) + '. ' + o[1]; }).join('\n') +
      '\n\nTambién puede escribirlo directo: «SIRE de EMPRESA B de agosto 2026».');
  }
  if (!ses.esperando || ses.esperando.tipo !== 'dm_wa') return null;
  var m = t.match(/^(\d{1,2})$/);   // hay más de 9 opciones
  ses.esperando = null; TG_guardarSesion_(clave, ses);
  if (!m) return null;   // escribió otra cosa: sigue normal
  var o = TGDM_waOpc_()[Number(m[1]) - 1];
  if (!o) return null;
  var cfg = TG_cfg_(ss);
  if (o[0] === 'cruce_ver') { try { return r(TGX_cruceWa_()); } catch (eX) { return r('⚠️ ' + eX.message); } }
  if (o[0] === 'cruce') return { reescribir: 'Lanza el cruce de facturas y guías de todas las empresas de este año' };
  if (o[0] === 'declaraciones') {
    ses.esperando = { tipo: 'dm_wa_per', proy: o[0] }; TG_guardarSesion_(clave, ses);
    return r(o[1] + '\n¿Qué periodo? Por ejemplo: «noviembre 2026» o «de enero a junio 2026» (todas las empresas). Escriba «normal» para los meses de siempre.');
  }
  if (o[0] === 'curso' || o[0] === 'fall' || o[0] === 'ult') {
    var runs = []; try { CacheService.getScriptCache().remove('tgdm_runs'); runs = TGDM_corridas_(cfg); } catch (e) { return r('⚠️ ' + e.message); }
    var wfs = TGDM_wfs_(), sel = o[0] === 'curso' ? runs.filter(function (x) { return x.st !== 'completed'; }) : o[0] === 'fall' ? TGDM_fallidas_(runs) : runs.slice(0, 10);
    if (!sel.length) return r(o[0] === 'curso' ? '⏳ No hay descargas en curso.' : o[0] === 'fall' ? '✅ No hay fallidas en las últimas 48 h.' : 'No hay descargas recientes.');
    if (o[0] === 'fall') { ses.esperando = { tipo: 'dm_wa_rr', ids: sel.slice(0, 8).map(function (x) { return x.id; }) }; TG_guardarSesion_(clave, ses); }
    return r(o[1] + ':\n' + sel.slice(0, 10).map(function (x, i) {
      return (o[0] === 'fall' ? (i + 1) + '. ' : '') + TG_iconoRun_({ status: x.st, conclusion: x.co }) + ' ' + String(wfs[x.wf] || x.wf).replace(/\s*\(.*\)/, '') + ' · ' + String(x.t).slice(0, 50) + ' · ' + TG_cuando_(x.ini);
    }).join('\n') + (o[0] === 'fall' ? '\n\nResponda con el número para volver a correr lo que falló.' : ''));
  }
  ses.esperando = { tipo: 'dm_wa_per', proy: o[0] }; TG_guardarSesion_(clave, ses);
  return r(o[1] + '\n¿De qué empresa y qué periodo? Por ejemplo: «EMPRESA B noviembre 2026»' + (TG_PROYECTOS_[o[0]].unPeriodo ? '' : ' o «todas de enero a junio 2026»') + '.');
}

/** Respuestas a los pasos de WhatsApp: número de fallida → reintenta; empresa+periodo → se lo pasa a la IA como pedido completo. */
function TGDM_waPaso_(ss, texto, clave) {
  var ses = TG_sesion_(clave), e = ses.esperando, r = function (x) { return { ok: true, respuesta: x, tablas: [], sugerencias: [], archivos: [], avisos: [] }; };
  if (!e || !/^dm_wa_(rr|per)$/.test(e.tipo)) return null;
  ses.esperando = null; TG_guardarSesion_(clave, ses);
  if (e.tipo === 'dm_wa_rr') {
    var m = String(texto).trim().match(/^([1-9])$/), id = m && e.ids[Number(m[1]) - 1];
    if (!id) return null;
    try { TG_gh_(TG_cfg_(ss), '/actions/runs/' + id + '/rerun-failed-jobs', 'post'); } catch (err) { return r('⚠️ No pude reintentar: ' + err.message); }
    return r('🔁 Listo: volví a correr lo que falló. Le aviso cuando termine.');
  }
  return { reescribir: 'Descarga ' + TG_PROYECTOS_[e.proy].nombre + ' de ' + texto };
}
