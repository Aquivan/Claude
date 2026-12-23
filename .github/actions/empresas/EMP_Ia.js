/**
 * 🔑 Claves de IA — LA MISMA ventanita en todas las hojas del grupo (se copia en cada despliegue, junto con la ventanita
 * 🏢 Empresas, desde .github/actions/empresas/: este archivo NO se edita en cada proyecto).
 *
 * Menú 🏢 Empresas → 🔑 Claves de IA: cada clave (Gemini, NVIDIA, Groq, OpenAI, Claude… o CUALQUIER otra compatible)
 * se escribe UNA vez. La guarda la hoja central (🏦 Bancos), que la prueba antes de aceptarla y deja un respaldo en
 * GitHub (secreto IA_CLAVES). Cada hoja la toma sola (como mucho cada 10 minutos, al usar la IA) y la pone donde su
 * código ya la busca (IA_KEY_…, CIA_KEY_…, BK_IA_CLAVE, HON_GEMINI_KEY, GEMINI_API_KEY): no se cambia nada más.
 * Si alguien cambia la clave con el menú 🔑 viejo de una hoja, ese cambio pasa a la central (vale el más reciente).
 * Si la central no responde, cada hoja sigue con la última clave que tenía. Las claves nunca quedan en una celda.
 */

/** Proveedores conocidos (id corto · nombre · tipo de API · dirección base). «Otra» = cualquiera compatible con OpenAI. */
var EMP_IA_CAT_ = [
  { id: 'gemini', nombre: 'Gemini (Google)', tipo: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', imagen: true, gratis: true, sacar: 'aistudio.google.com/apikey' },
  { id: 'nvidia', nombre: 'NVIDIA', tipo: 'openai', base: 'https://integrate.api.nvidia.com/v1', imagen: true, gratis: true, sacar: 'build.nvidia.com' },
  { id: 'groq', nombre: 'Groq', tipo: 'openai', base: 'https://api.groq.com/openai/v1', imagen: true, gratis: true, sacar: 'console.groq.com/keys' },
  { id: 'openrouter', nombre: 'OpenRouter', tipo: 'openai', base: 'https://openrouter.ai/api/v1', imagen: true, gratis: true, sacar: 'openrouter.ai/keys' },
  { id: 'qwen', nombre: 'Qwen (Alibaba)', tipo: 'openai', base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', imagen: true, gratis: false, sacar: 'dashscope.console.aliyun.com' },
  { id: 'mistral', nombre: 'Mistral', tipo: 'openai', base: 'https://api.mistral.ai/v1', imagen: true, gratis: false, sacar: 'console.mistral.ai', modelo: 'mistral-small-latest' },
  { id: 'openai', nombre: 'OpenAI (ChatGPT)', tipo: 'openai', base: 'https://api.openai.com/v1', imagen: true, gratis: false, sacar: 'platform.openai.com/api-keys' },
  { id: 'anthropic', nombre: 'Claude (Anthropic)', tipo: 'anthropic', base: 'https://api.anthropic.com/v1', imagen: true, gratis: false, sacar: 'console.anthropic.com', modelo: 'claude-haiku-5-5' },
  { id: 'deepseek', nombre: 'DeepSeek', tipo: 'openai', base: 'https://api.deepseek.com', imagen: false, gratis: false, sacar: 'platform.deepseek.com' },
  { id: 'xai', nombre: 'Grok (xAI)', tipo: 'openai', base: 'https://api.x.ai/v1', imagen: true, gratis: false, sacar: 'console.x.ai' }
];
var EMP_IA_SYNC_MIN_ = 10;   // cada hoja pregunta a la central como mucho cada 10 minutos

function EMP_iaCat_(id) { for (var i = 0; i < EMP_IA_CAT_.length; i++) if (EMP_IA_CAT_[i].id === id) return EMP_IA_CAT_[i]; return null; }
/** Dirección de cada IA de la lista de la hoja (Gemini no la trae escrita: se arma al llamar). */
function EMP_iaHostProv_(pv) { return pv && pv.tipo === 'gemini' ? 'generativelanguage.googleapis.com' : EMP_iaHost_(pv && pv.url); }
function EMP_iaHost_(u) { var m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i); return m ? m[1].toLowerCase() : ''; }
function EMP_iaHuella_(v) { return EMP_hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'ia|' + String(v || ''))).slice(0, 16); }
function EMP_iaTapar_(k) { k = String(k || ''); return k ? '••••' + k.slice(-4) : ''; }
function EMP_iaAhora_() { return Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HH:mm'); }
function EMP_iaProyecto_() { return String(EMP_conf_().proyecto || ''); }

function EMP_iaAbrir() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(EMP_iaHtml_()).setTitle('🔑 Claves de IA'));
}

/* ============================================================ hoja central (🏦 Bancos): guarda, prueba y reparte */

function EMP_iaLeer_() {
  var d = JSON.parse(PropertiesService.getScriptProperties().getProperty('EMP_IA') || '{}');
  d.claves = d.claves || {}; d.orden = d.orden || []; d.pref = d.pref || {}; d.ver = d.ver || 0;
  return d;
}
function EMP_iaEscribirCentral_(d, porQue) {
  d.ver = (d.ver || 0) + 1;
  d.orden = (d.orden || []).filter(function (id) { return d.claves[id]; });
  Object.keys(d.claves).forEach(function (id) { if (d.orden.indexOf(id) < 0) d.orden.push(id); });
  PropertiesService.getScriptProperties().setProperty('EMP_IA', JSON.stringify(d));
  try { PropertiesService.getScriptProperties().setProperty('EMP_IA_SYNC', '0'); EMP_iaSync_(true); } catch (e) {}   // la central se pone al día al momento
  if (porQue !== 'github') {   // respaldo en GitHub: uno cada 5 minutos como mucho (lo que quede, lo hace la revisión de cada hora)
    try {
      var pp = PropertiesService.getScriptProperties();
      if (typeof BK_empLlamarRobot_ === 'function' && pp.getProperty('EMP_TOKEN_OK') === '1' && Date.now() - Number(pp.getProperty('EMP_IA_ROBOT') || 0) > 5 * 60000) {
        pp.setProperty('EMP_IA_ROBOT', String(Date.now()));
        BK_empLlamarRobot_('ia', '');
      }
    } catch (e2) {}
  }
}

/** Prueba una clave con la consulta más barata posible. true = aceptada · false = rechazada · null = no se pudo saber. */
function EMP_iaProbar_(e) {
  var base = String(e.base || '').replace(/\/+$/, ''), k = String(e.clave || ''), r;
  var o = { muteHttpExceptions: true, method: 'get', headers: {} };
  try {
    if (e.tipo === 'gemini') r = UrlFetchApp.fetch(base + '/models?pageSize=1&key=' + encodeURIComponent(k), o);
    else if (e.tipo === 'anthropic') { o.headers = { 'x-api-key': k, 'anthropic-version': '2023-06-01' }; r = UrlFetchApp.fetch(base + '/models?limit=1', o); }
    else if (EMP_iaHost_(base) === 'openrouter.ai') { o.headers = { Authorization: 'Bearer ' + k }; r = UrlFetchApp.fetch(base + '/key', o); }
    else if (EMP_iaHost_(base) === 'integrate.api.nvidia.com') {   // su lista de modelos es pública: se prueba con una consulta de 1 palabra
      o.method = 'post'; o.contentType = 'application/json'; o.headers = { Authorization: 'Bearer ' + k };
      o.payload = JSON.stringify({ model: e.modelo || 'meta/llama-3.1-8b-instruct', messages: [{ role: 'user', content: 'ok' }], max_tokens: 1 });
      r = UrlFetchApp.fetch(base + '/chat/completions', o);
    } else { o.headers = { Authorization: 'Bearer ' + k }; r = UrlFetchApp.fetch(base + '/models', o); }
  } catch (x) { return null; }
  var c = r.getResponseCode();
  if (c >= 200 && c < 300) return true;
  if (c === 401 || c === 403 || (c === 400 && e.tipo === 'gemini' && /API_KEY_INVALID|API key not valid/i.test(r.getContentText()))) return false;
  return null;
}

/** Lo que atiende la central (lo llama BK_empAtender_ con accion ia_…). */
function EMP_iaAtender_(o) {
  var d = EMP_iaLeer_(), a = String(o.accion || '');
  if (a === 'ia_ver') {
    var lista = d.orden.map(function (id) {
      var e = d.claves[id]; if (!e) return null;
      return { id: id, nombre: e.nombre, tapada: EMP_iaTapar_(e.clave), cuando: e.cuando || '', donde: e.donde || '', probada: e.probada, usar: e.usar !== false,
               imagen: !!e.imagen, otra: !EMP_iaCat_(id), base: EMP_iaCat_(id) ? '' : e.base, modelo: e.modelo || '', deshacer: !!(e.prev && e.prev.clave) };
    }).filter(Boolean);
    return { ok: true, claves: lista, pref: d.pref, gh: d.gh_ts || '', cat: EMP_IA_CAT_.map(function (c) { return { id: c.id, nombre: c.nombre, gratis: c.gratis, sacar: c.sacar }; }) };
  }
  if (a === 'ia_dar') return { ok: true, sobre: EMP_sellar_({ claves: d.claves, orden: d.orden, pref: d.pref, ver: d.ver }) };
  if (a === 'ia_aportar') {   // claves que una hoja ya tenía (menú 🔑 viejo): entran si faltan, o si se cambiaron ahí después
    var n = 0;
    (o.claves || []).forEach(function (x) {
      var cat = EMP_iaCat_(x.id), e = d.claves[x.id];
      if (!cat || !x.clave || (e && e.clave === x.clave)) return;
      if (e && !x.cambio) return;
      if (EMP_iaProbar_({ tipo: cat.tipo, base: cat.base, clave: x.clave, modelo: e ? e.modelo : '' }) === false) return;   // vencida o mal copiada: no entra
      d.claves[x.id] = { id: x.id, nombre: cat.nombre, tipo: cat.tipo, base: cat.base, imagen: cat.imagen, clave: String(x.clave), modelo: e ? e.modelo : '',
                         usar: e ? e.usar !== false : cat.gratis !== false, cuando: EMP_iaAhora_(), donde: (x.cambio ? 'menú 🔑 de ' : 'ya estaba en ') + (o.desde || 'una hoja'),
                         probada: null, prev: e ? { clave: e.clave, cuando: e.cuando } : null };
      n++;
    });
    if (n) EMP_iaEscribirCentral_(d);
    return { ok: true, n: n };
  }
  if (a === 'ia_guardar') return EMP_iaGuardarCentral_(d, o.f || {}, o.desde || '');
  throw new Error('pedido desconocido');
}

function EMP_iaGuardarCentral_(d, f, desde) {
  var acc = String(f.accion || 'guardar'), id = String(f.id || '').trim(), e = d.claves[id];
  if (acc === 'borrar') {
    if (!e) throw new Error('Esa clave ya no está.');
    d.borradas = d.borradas || {}; d.borradas[id] = e;
    delete d.claves[id];
    EMP_iaEscribirCentral_(d);
    return { ok: true, texto: '🗑️ Clave quitada de todas las hojas. «↩️ Deshacer» la devuelve.' };
  }
  if (acc === 'deshacer') {
    if (!e && d.borradas && d.borradas[id]) { d.claves[id] = d.borradas[id]; delete d.borradas[id]; EMP_iaEscribirCentral_(d); return { ok: true, texto: '↩️ Clave devuelta.' }; }
    if (!e || !e.prev || !e.prev.clave) throw new Error('No hay una clave anterior para volver.');
    var ahora = { clave: e.clave, cuando: e.cuando };
    e.clave = e.prev.clave; e.cuando = EMP_iaAhora_(); e.donde = 'deshacer (' + (desde || 'ventanita') + ')'; e.prev = ahora; e.probada = null;
    EMP_iaEscribirCentral_(d);
    return { ok: true, texto: '↩️ Volvió la clave anterior (' + EMP_iaTapar_(e.clave) + ').' };
  }
  if (acc === 'ajustes') {   // encender/apagar, orden, preferida de una hoja (sin tocar claves)
    if (f.usar) Object.keys(f.usar).forEach(function (k) { if (d.claves[k]) d.claves[k].usar = !!f.usar[k]; });
    if (f.orden && f.orden.length) d.orden = f.orden.filter(function (k) { return d.claves[k]; });
    if (f.proyecto) { if (f.pref && d.claves[f.pref]) d.pref[f.proyecto] = f.pref; else delete d.pref[f.proyecto]; }
    EMP_iaEscribirCentral_(d);
    return { ok: true, texto: '✅ Guardado.' };
  }
  // guardar / cambiar
  var cat = EMP_iaCat_(id), clave = String(f.clave || '').trim();
  if (!cat) {   // otra IA: nombre + dirección (compatible con OpenAI) + modelo
    var nom = String(f.nombre || '').trim().slice(0, 40);
    if (!e && !nom) throw new Error('Escriba el nombre de la IA.');
    id = e ? id : 'x-' + nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
    e = d.claves[id];
    var base = String(f.base || (e && e.base) || '').trim().replace(/\/(chat\/completions)?\/*$/, '');
    if (!/^https:\/\/[^\s\/]+\.[^\s\/]+/.test(base)) throw new Error('Escriba la dirección de la API (empieza con https://, por ejemplo https://api.ejemplo.com/v1).');
    cat = { id: id, nombre: nom || (e && e.nombre), tipo: 'openai', base: base, imagen: !!f.imagen, gratis: true };
    if (!f.modelo && !(e && e.modelo)) throw new Error('Escriba el modelo que quiere usar (lo dice la página de esa IA).');
  }
  if (!clave && !e) throw new Error('Pegue la clave.');
  if (/\s/.test(clave)) throw new Error('La clave no lleva espacios: cópiela de nuevo.');
  var nuevo = { id: id, nombre: cat.nombre, tipo: cat.tipo, base: cat.base, imagen: f.imagen != null && !EMP_iaCat_(id) ? !!f.imagen : cat.imagen,
                modelo: String(f.modelo || (e && e.modelo) || '').trim(), usar: e ? e.usar !== false : cat.gratis !== false,
                clave: clave || e.clave, cuando: e ? e.cuando : '', donde: e ? e.donde : '', probada: e ? e.probada : null, prev: e ? e.prev : null };
  if (clave && (!e || clave !== e.clave)) {
    var ok = EMP_iaProbar_(nuevo);
    if (ok === false) throw new Error(cat.nombre + ' NO aceptó esa clave: no se guardó nada. Revise que la copió completa.');
    nuevo.probada = ok; nuevo.cuando = EMP_iaAhora_(); nuevo.donde = 'ventanita (' + (desde || 'esta hoja') + ')';
    nuevo.prev = e ? { clave: e.clave, cuando: e.cuando } : null;
  }
  d.claves[id] = nuevo;
  EMP_iaEscribirCentral_(d);
  return { ok: true, texto: (nuevo.probada === true ? '✅ ' + cat.nombre + ' aceptó la clave. ' : nuevo.probada === null && clave ? '⚠️ No se pudo probar ahora (la IA no respondió): se guardó igual. ' : '✅ ') +
                            'Todas las hojas la toman solas en unos minutos.' };
}

/* ============================================================ cada hoja: toma las claves y las pone donde ya las busca */

/** Al usar la IA (lo llaman los lectores de clave de cada hoja). Como mucho cada 10 min; si falla, sigue lo de antes. */
var EMP_IA_EN_SYNC_ = false;
function EMP_iaSync_(forzar) {
  if (EMP_IA_EN_SYNC_) return false;
  EMP_IA_EN_SYNC_ = true;
  try {
    var p = PropertiesService.getScriptProperties(), t = Date.now();
    if (!forzar && t - Number(p.getProperty('EMP_IA_SYNC') || 0) < EMP_IA_SYNC_MIN_ * 60000) return false;
    p.setProperty('EMP_IA_SYNC', String(t));
    var c = EMP_conf_();
    if (!c.k || (!EMP_soyCentral_() && !c.hub)) return false;
    var d = EMP_soyCentral_() ? EMP_iaLeer_() : EMP_abrirSobre_(EMP_llamar_({ accion: 'ia_dar' }).sobre, null, 0);
    EMP_iaPoner_(d);
    return true;
  } catch (e) { return false; } finally { EMP_IA_EN_SYNC_ = false; }
}

/** Dónde busca cada hoja la clave de cada IA (por la dirección de la API, así sirve para modelos nuevos de la misma IA). */
function EMP_iaDestinos_(d) {
  var porHost = {}, out = {}, pr = EMP_iaProyecto_();
  Object.keys(d.claves || {}).forEach(function (id) { var e = d.claves[id]; if (e && e.clave) porHost[EMP_iaHost_(e.base)] = e; });
  if (typeof IA_PROVEEDORES_ !== 'undefined') {
    Object.keys(IA_PROVEEDORES_).forEach(function (n) {
      var e = porHost[EMP_iaHostProv_(IA_PROVEEDORES_[n])]; if (!e) return;
      if (typeof IA_propClave_ === 'function') out[IA_propClave_(n)] = { v: e.clave, id: e.id };
      if (typeof CIA_propClave_ === 'function') out[CIA_propClave_(n)] = { v: e.clave, id: e.id };
    });
  }
  var g = d.claves && d.claves.gemini;
  if (g && g.clave) {
    if (pr === 'bancos') out.BK_IA_CLAVE = { v: g.clave, id: 'gemini' };
    if (pr === 'cobros') out.CO_IA_CLAVE = { v: g.clave, id: 'gemini' };
    if (pr === 'honorarios') out.HON_GEMINI_KEY = { v: g.clave, id: 'gemini' };
    if (pr === 'cobranzas' || pr === 'vouchers') out.GEMINI_API_KEY = { v: g.clave, id: 'gemini' };
  }
  // IA que la lista de esta hoja no trae (las «Otra» que usted agregó, y Claude, Mistral, Grok…): su ficha (sin la
  // clave) para que los menús de IA las ofrezcan (por su puerta compatible con OpenAI), y su clave
  var extra = [], hosts = {};
  if (typeof IA_PROVEEDORES_ !== 'undefined') Object.keys(IA_PROVEEDORES_).forEach(function (n) { if (!IA_PROVEEDORES_[n].extraEmp) hosts[EMP_iaHostProv_(IA_PROVEEDORES_[n])] = 1; });
  Object.keys(d.claves || {}).forEach(function (id) {
    var e = d.claves[id], cat = EMP_iaCat_(id); if (!e || !e.clave || hosts[EMP_iaHost_(e.base)]) return;
    var modelo = e.modelo || (cat && cat.modelo) || '';
    if (!modelo || (cat && cat.tipo === 'gemini')) return;
    extra.push({ nombre: e.nombre, url: e.base + '/chat/completions', modelo: modelo, imagen: !!e.imagen });
    if (typeof IA_propClave_ === 'function') out[IA_propClave_(e.nombre)] = { v: e.clave, id: id };
  });
  return { props: out, extra: extra };
}

function EMP_iaPoner_(d) {
  var p = PropertiesService.getScriptProperties(), dst = EMP_iaDestinos_(d), escritas = JSON.parse(p.getProperty('EMP_IA_ESCRITAS') || '{}'), nuevas = {}, aporte = [];
  var marcas = JSON.parse(p.getProperty('EMP_IA_LOCAL') || '{}');
  p.deleteProperty('EMP_IA_LOCAL');
  Object.keys(dst.props).forEach(function (k) {
    var v = dst.props[k].v, ahora = p.getProperty(k) || '';
    if (ahora && ahora !== v && ((escritas[k] && escritas[k] !== EMP_iaHuella_(ahora)) || marcas[k])) {   // la cambiaron en esta hoja (menú 🔑 viejo): manda esa
      aporte.push({ id: dst.props[k].id, clave: ahora, cambio: true });
      nuevas[k] = EMP_iaHuella_(ahora);
      return;
    }
    if (ahora !== v) p.setProperty(k, v);
    nuevas[k] = EMP_iaHuella_(v);
  });
  Object.keys(escritas).forEach(function (k) {   // clave quitada en la central: se quita aquí solo si sigue siendo la que se puso
    if (nuevas[k]) return;
    var ahora = p.getProperty(k);
    if (ahora && EMP_iaHuella_(ahora) === escritas[k]) p.deleteProperty(k);
  });
  p.setProperty('EMP_IA_ESCRITAS', JSON.stringify(nuevas));
  p.setProperty('EMP_IA_EXTRA', JSON.stringify(dst.extra));
  var pref = (d.pref || {})[EMP_iaProyecto_()] || '', ord = (d.orden || []).filter(function (id) { return d.claves[id] && d.claves[id].usar !== false; });
  p.setProperty('EMP_IA_PREF', pref || ord[0] || '');
  // claves que esta hoja ya tenía y la central no conoce: se le mandan (así no hay que volver a escribirlas)
  if (typeof IA_PROVEEDORES_ !== 'undefined') {
    Object.keys(IA_PROVEEDORES_).forEach(function (n) {
      var host = EMP_iaHostProv_(IA_PROVEEDORES_[n]), cat = null;
      EMP_IA_CAT_.forEach(function (c) { if (EMP_iaHost_(c.base) === host) cat = c; });
      if (!cat || (d.claves || {})[cat.id]) return;
      [typeof IA_propClave_ === 'function' ? IA_propClave_(n) : '', typeof CIA_propClave_ === 'function' ? CIA_propClave_(n) : ''].forEach(function (k) {
        var v = k && p.getProperty(k); if (v && !aporte.some(function (a) { return a.id === cat.id; })) aporte.push({ id: cat.id, clave: v });
      });
    });
  }
  if (!(d.claves || {}).gemini) ['BK_IA_CLAVE', 'CO_IA_CLAVE', 'HON_GEMINI_KEY', 'GEMINI_API_KEY'].forEach(function (k) {
    var v = p.getProperty(k); if (v && !aporte.some(function (a) { return a.id === 'gemini'; })) aporte.push({ id: 'gemini', clave: v });
  });
  if (aporte.length) { try { EMP_llamar_({ accion: 'ia_aportar', claves: aporte, desde: EMP_iaNombreHoja_() }); } catch (e) {} }
}

/** Lo llaman los menús 🔑 viejos de cada hoja después de guardar una clave: esa clave pasa a la central y a todas. */
function EMP_iaCambioLocal_(prop) {
  try {
    var p = PropertiesService.getScriptProperties(), m = JSON.parse(p.getProperty('EMP_IA_LOCAL') || '{}');
    m[prop] = 1; p.setProperty('EMP_IA_LOCAL', JSON.stringify(m));
    EMP_iaSync_(true);
  } catch (e) {}
}

function EMP_iaNombreHoja_() { try { return SpreadsheetApp.getActiveSpreadsheet().getName(); } catch (e) { return EMP_iaProyecto_() || 'una hoja'; } }

/** La IA preferida de esta hoja (id: gemini, nvidia…) y su nombre en la lista de IA de la hoja, si la tiene. */
function EMP_iaPreferida_() {
  try { EMP_iaSync_(); } catch (e) {}
  var id = PropertiesService.getScriptProperties().getProperty('EMP_IA_PREF') || '', cat = EMP_iaCat_(id), nombre = '';
  if (cat && typeof IA_PROVEEDORES_ !== 'undefined') Object.keys(IA_PROVEEDORES_).some(function (n) {
    if (EMP_iaHostProv_(IA_PROVEEDORES_[n]) === EMP_iaHost_(cat.base) && !IA_PROVEEDORES_[n].modeloProp) { nombre = n; return true; } return false;
  });
  return { id: id, nombre: nombre };
}

/** Las IA que usted agregó («Otra»): sus fichas para la lista de IA de la hoja (sin claves: esas van aparte). */
function EMP_iaExtra_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('EMP_IA_EXTRA') || '[]'); } catch (e) { return []; } }

/* ============================================================ la ventanita */

function EMP_iaDatos() {
  var c = EMP_conf_(), r = { listo: !!(c.k && (EMP_soyCentral_() || c.hub)), proyecto: EMP_iaProyecto_(), hoja: EMP_iaNombreHoja_(), aviso: '' };
  if (!r.listo) { r.aviso = 'La ventanita aún no está activa en esta hoja: ábrala en la hoja 🏦 Bancos.'; return r; }
  try { EMP_iaSync_(true); } catch (e0) {}   // al abrir: junta al momento las claves que esta hoja ya tenía
  try { var x = EMP_llamar_({ accion: 'ia_ver' }); r.claves = x.claves; r.pref = (x.pref || {})[r.proyecto] || ''; r.cat = x.cat; r.gh = x.gh; }
  catch (e) { r.aviso = '⚠️ ' + e.message; }
  return r;
}

function EMP_iaGuardar(f) {
  var r = EMP_llamar_({ accion: 'ia_guardar', f: f || {}, desde: EMP_iaNombreHoja_() });
  try { EMP_iaSync_(true); } catch (e) {}
  return r;
}

function EMP_iaHtml_() {
  return '<!DOCTYPE html><html><head><base target="_top"><style>' +
    'body{font:13px Arial,sans-serif;color:#0F172A;margin:0;padding:10px}h3{margin:0 0 6px;font-size:15px;color:#12355b}h4{margin:14px 0 4px;font-size:13px;color:#12355b}' +
    'label{display:block;margin:8px 0 3px;color:#475569;font-size:12px}input,select{width:100%;padding:7px;box-sizing:border-box;border:1px solid #CBD5E1;border-radius:6px;font-size:13px}' +
    '.k{border:1px solid #E2E8F0;border-radius:8px;padding:7px;margin:6px 0;font-size:12px;line-height:1.5}.k b{font-size:13px}.nota{color:#64748B;font-size:11px;margin-top:3px}' +
    'button{margin-top:8px;padding:7px 11px;border:0;border-radius:6px;background:#1F3A5F;color:#fff;cursor:pointer;font-size:12px}button.gris{background:#94A3B8}button.chico{padding:4px 8px;margin:4px 4px 0 0}' +
    '#msg{margin:8px 0;padding:7px;border-radius:6px;display:none}.ok{background:#DCFCE7;color:#14532D}.mal{background:#FEE2E2;color:#7F1D1D}#aviso{color:#B45309}' +
    '.fila{display:flex;gap:6px;align-items:center}.fila input[type=checkbox]{width:auto}' +
    '</style></head><body>' +
    '<h3>🔑 Claves de IA</h3><div class="nota">Cada clave se escribe UNA vez y llega sola a todas las hojas. Se prueba antes de guardarla.</div><div id="aviso"></div>' +
    '<div id="msg"></div><div id="lista">⏳ Cargando…</div>' +
    '<h4>➕ Agregar o cambiar una clave</h4>' +
    '<label>IA</label><select id="prov" onchange="cambiaProv()"></select><div class="nota" id="sacar"></div>' +
    '<div id="otra" style="display:none"><label>Nombre de la IA</label><input id="nombre" maxlength="40" placeholder="Ej.: Together AI">' +
    '<label>Dirección de la API (compatible con OpenAI)</label><input id="base" placeholder="https://api.ejemplo.com/v1">' +
    '<div class="fila"><input type="checkbox" id="imagen"><span>Lee imágenes</span></div></div>' +
    '<label>Modelo (opcional; para «Otra» es obligatorio)</label><input id="modelo" autocomplete="off">' +
    '<label>Clave</label><input id="clave" type="password" autocomplete="new-password" placeholder="pegue aquí la clave">' +
    '<button id="bG" onclick="guardar()">💾 Probar y guardar</button>' +
    '<div id="prefCaja" style="display:none"><h4>⭐ IA de esta hoja</h4><div class="nota">Se usa cuando una función no tiene elegida otra IA. «Por defecto» = la primera encendida de la lista.</div>' +
    '<select id="pref" onchange="pref()"></select></div>' +
    '<div class="nota" style="margin-top:12px" id="pie"></div>' +
    '<script>' +
    'var D=null;function $(i){return document.getElementById(i)}' +
    'function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}' +
    'function msg(t,ok){var m=$("msg");m.style.display="block";m.className=ok?"ok":"mal";m.textContent=t}' +
    'function pintar(d){D=d;$("aviso").textContent=d.aviso||"";var l=d.claves||[];' +
    '$("lista").innerHTML=l.length?l.map(function(k,i){return "<div class=k><b>"+(k.usar?"":"⏸️ ")+esc(k.nombre)+"</b> · "+esc(k.tapada)+(k.probada===true?" ✅":k.probada===false?" ❌":" ⚠️ sin probar")+' +
    '"<br><span class=nota>"+esc(k.cuando||"")+(k.donde?" · "+esc(k.donde):"")+(k.modelo?" · modelo "+esc(k.modelo):"")+"</span><br>"+' +
    '"<button class=\\"chico gris\\" onclick=\\"subir("+i+")\\">⬆️</button><button class=\\"chico gris\\" onclick=\\"usar(\'"+k.id+"\',"+(!k.usar)+")\\">"+(k.usar?"⏸️ Apagar":"▶️ Encender")+"</button>"+' +
    '"<button class=\\"chico gris\\" onclick=\\"cambiar(\'"+k.id+"\')\\">✏️ Cambiar</button>"+(k.deshacer?"<button class=\\"chico gris\\" onclick=\\"acc(\'deshacer\',\'"+k.id+"\')\\">↩️ Deshacer</button>":"")+' +
    '"<button class=\\"chico gris\\" onclick=\\"borrar(\'"+k.id+"\',\'"+esc(k.nombre)+"\')\\">🗑️</button></div>"}).join(""):"<div class=nota>Todavía no hay claves. Agregue la primera abajo (las que ya tenía en alguna hoja aparecen solas en unos minutos).</div>";' +
    'var s=$("prov"),v=s.value;s.innerHTML="";(d.cat||[]).forEach(function(c){var o=document.createElement("option");o.value=c.id;o.textContent=c.nombre+(c.gratis?" · tiene plan gratis":" · de pago");s.appendChild(o)});' +
    'var o=document.createElement("option");o.value="otra";o.textContent="➕ Otra IA (cualquiera compatible con OpenAI)";s.appendChild(o);if(v)s.value=v;cambiaProv();' +
    'var p=$("pref");p.innerHTML="<option value=\\"\\">Por defecto</option>"+l.map(function(k){return "<option value=\\""+k.id+"\\">"+esc(k.nombre)+"</option>"}).join("");p.value=d.pref||"";' +
    '$("prefCaja").style.display=(d.proyecto==="cobranzas"||d.proyecto==="vouchers")&&l.length?"block":"none";' +
    '$("pie").textContent="Esta hoja: "+(d.hoja||"")+". Respaldo en GitHub (IA_CLAVES): "+(d.gh||"se hace solo al guardar")+". Las de pago empiezan apagadas: enciéndalas si las quiere usar.";' +
    'if(!d.listo)$("bG").disabled=true}' +
    'function cargar(){google.script.run.withSuccessHandler(pintar).withFailureHandler(function(e){$("lista").textContent="";$("aviso").textContent="⚠️ "+e.message}).EMP_iaDatos()}' +
    'function cambiaProv(){var id=$("prov").value,c=null;(D&&D.cat||[]).forEach(function(x){if(x.id===id)c=x});$("otra").style.display=id==="otra"?"block":"none";$("sacar").textContent=c?"Se saca en: "+c.sacar:"La dirección y el modelo los da la página de esa IA."}' +
    'function cambiar(id){var k=null;(D.claves||[]).forEach(function(x){if(x.id===id)k=x});if(!k)return;if(k.otra){$("prov").value="otra";cambiaProv();$("nombre").value=k.nombre;$("base").value=k.base;$("imagen").checked=k.imagen;$("prov").dataset.id=id}else{$("prov").value=id;cambiaProv()}$("modelo").value=k.modelo||"";$("clave").focus()}' +
    'function mandar(f,ok){$("bG").disabled=true;google.script.run.withSuccessHandler(function(r){msg(r.texto||"✅ Listo",true);$("bG").disabled=false;$("clave").value="";if(ok)ok();cargar()}).withFailureHandler(function(e){msg("❌ "+e.message,false);$("bG").disabled=false}).EMP_iaGuardar(f)}' +
    'function guardar(){var id=$("prov").value,f={accion:"guardar",id:id==="otra"?($("prov").dataset.id||""):id,clave:$("clave").value,modelo:$("modelo").value};' +
    'if(id==="otra"){f.nombre=$("nombre").value;f.base=$("base").value;f.imagen=$("imagen").checked}msg("⏳ Probando la clave…",true);mandar(f,function(){$("prov").dataset.id=""})}' +
    'function acc(a,id){mandar({accion:a,id:id})}' +
    'function borrar(id,n){if(confirm("¿Quitar la clave de "+n+" de TODAS las hojas? (se puede deshacer)"))acc("borrar",id)}' +
    'function usar(id,v){var u={};u[id]=v;mandar({accion:"ajustes",usar:u})}' +
    'function subir(i){if(!i)return;var o=(D.claves||[]).map(function(k){return k.id});var t=o[i-1];o[i-1]=o[i];o[i]=t;mandar({accion:"ajustes",orden:o})}' +
    'function pref(){mandar({accion:"ajustes",proyecto:D.proyecto,pref:$("pref").value})}' +
    'cargar();' +
    '</script></body></html>';
}
