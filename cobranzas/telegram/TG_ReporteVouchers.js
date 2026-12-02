/**
 * 📊 REPORTE DE VOUCHERS EN EXCEL, CON LAS IMÁGENES (pedido del usuario, 01/12/2026) — Telegram y WhatsApp.
 *
 * Se pide escribiendo normal («mándame los vouchers del 01/11 al 30/11», «vouchers de REQUINA de octubre, columnas A
 * hasta O», «todo el bloque del archivo 27-11-26 Kathy») y el asistente llama la herramienta reporte_vouchers:
 *   1. aquí se filtran las filas de la hoja Sistema de Vouchers (Originales y/o Fotos) — solo se LEE —, se eligen las
 *      columnas y se guarda un «lote»; se lanza reporte-vouchers.yml (solo el lote va a GitHub: el repo es público);
 *   2. el robot pide aquí (doPost ?canal=gh&accion=rvo_datos, solo una corrida de ese workflow en curso) las filas, los
 *      archivos de cada voucher y un permiso temporal de Drive (enmascarado); baja la foto o la página del PDF de cada voucher
 *      y arma un Excel con openpyxl, con la IMAGEN dentro de su celda (Google no exporta las imágenes en celdas a Excel);
 *   3. lo sube a Drive («Reportes de vouchers», junto a esta hoja) y avisa (rvo_fin): el Excel se manda al chat.
 * Los reportes se borran solos (papelera) a los 30 días. Funciones RVO_.
 */

var RVO_WF_ = 'reporte-vouchers.yml';
var RVO_PROP_ = 'RVO_L_';
var RVO_MAX_ = 5000;           // filas por reporte (más: se pide acotar). Más de 45 MB va por la vía de la app (hasta 2 GB)
var RVO_DIAS_GUARDAR_ = 30;

/** Herramienta del asistente: a = {desde, hasta, proveedor, empresa, archivo, pestana, columnas, texto, imagenes} */
function RVO_herramienta_(c, a) {
  var ctx = c.op && c.op.tg && c.op.tg.ctx;
  if (!ctx || !ctx.chatId) throw new Error('solo desde Telegram o WhatsApp');
  a = a || {};
  // 🔁 el mismo pedido del mismo chat en 15 min no se repite (la IA a veces llama dos veces la herramienta)
  var firma = 'rvo_f_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(ctx.chatId) + JSON.stringify(a))).slice(0, 20);
  if (CacheService.getScriptCache().get(firma)) { c.op.tg.rvo = { resumen: RVO_resumen_(a), repetido: true }; return { columnas: ['reporte', 'estado'], filas: [['(mismo pedido)', 'ya se está preparando: llega en unos minutos']],
    nota: 'Este mismo reporte ya se pidió hace un momento: NO lo pidas de nuevo. Solo di que ya está en camino.' }; }
  // ⚡ (02/12/2026) Aquí ya NO se busca en la hoja (con «todos los Originales» la conversación pasaba de los 6 min de Google y se
  // cortaba sin respuesta): solo se anotan los filtros y se lanza el robot. La búsqueda se hace cuando el robot pide los datos
  // (rvo_datos, otra ejecución) y el avance le dice al usuario cuántos encontró.
  var resumen = RVO_resumen_(a);
  var lote = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  PropertiesService.getScriptProperties().setProperty(RVO_PROP_ + lote, JSON.stringify({ chat: String(ctx.chatId), t: Date.now(), a: a, resumen: resumen, n: 0 }));
  var cfg = c.op.tg.cfg || TG_cfg_(c.ss);
  TG_gh_(cfg, '/actions/workflows/' + RVO_WF_ + '/dispatches', 'post', { ref: cfg.rama, inputs: { lote: lote } });
  CacheService.getScriptCache().put(firma, lote, 900);
  c.op.tg.rvo = { lote: lote, resumen: resumen };   // ✅ el bot sabe que de verdad se lanzó (TG_IA.js / TG_WhatsApp.js)
  try { REG_anotar_('Telegram', 'reporte de vouchers · pedido', '', resumen); } catch (e) {}
  return { columnas: ['reporte', 'estado'], filas: [[resumen, 'pedido al robot: busca los vouchers, avisa cuántos encontró y manda el Excel']],
    nota: 'Listo: el pedido ya está en manos del robot. En tu respuesta di en una o dos líneas qué filtros entendiste y que en un momento le llega un mensaje con el avance (cuántos vouchers encontró) y luego el Excel. NO digas un número de vouchers: aún no se contaron.' };
}

/** Texto corto de los filtros pedidos (sin leer la hoja). */
function RVO_resumen_(a) {
  var partes = [];
  if (a.desde || a.hasta) partes.push((a.desde || '…') + ' al ' + (a.hasta || '…'));
  if (a.proveedor) partes.push('proveedor «' + a.proveedor + '»');
  if (a.empresa) partes.push('empresa «' + a.empresa + '»');
  if (a.archivo) partes.push('archivo «' + a.archivo + '»');
  if (a.texto) partes.push('«' + a.texto + '»');
  partes.push(/foto/i.test(a.pestana || '') && !/original/i.test(a.pestana || '') ? 'Fotos' : /original/i.test(a.pestana || '') && !/foto/i.test(a.pestana || '') ? 'Originales' : 'Originales + Fotos');
  if (a.columnas && !/todas/i.test(a.columnas)) partes.push('columnas ' + a.columnas);
  return partes.join(' · ');
}

/** ¿El texto pide un reporte / Excel de vouchers? (para avisar «⏳ Buscando…» al instante) */
function RVO_esPedido_(t) {
  t = String(t || '');
  return /excel|reporte|descarg|export|xlsx/i.test(t) && /voucher|bloque|archivo|pagos|dep[oó]sito|originales|fotos|pesta[nñ]a|anotaci[oó]n/i.test(t);
}

/* ------------------------------------------------------------ filtrar la hoja de Vouchers (solo lectura) */

/** Fecha dicha («27 de noviembre de 2026», «27/11/2026») → como en los nombres de archivo («27-11-26»). */
function RVO_fechaArchivo_(s) {
  var M = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  var t = RVO_norm_(s), dd = function (n) { return ('0' + n).slice(-2); };
  t = t.replace(/\b(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: (?:de |del )?(\d{2,4}))?/,
    function (m, d, mes, a) { return dd(d) + ' ' + dd(M[mes]) + ' ' + (a ? String(a).slice(-2) : String(new Date().getFullYear()).slice(-2)); });
  t = t.replace(/\b(\d{1,2}) (\d{1,2}) (\d{2,4})\b/, function (m, d, me, a) { return dd(d) + ' ' + dd(me) + ' ' + String(a).slice(-2); });
  return t;
}
/** Cómo «suena» un texto (para nombres mal escuchados o escritos: Cati = Kathy = Katy, Ivan = Iván). */
function RVO_sonido_(s) {
  return RVO_norm_(s).replace(/qu/g, 'k').replace(/c([aou])/g, 'k$1').replace(/th/g, 't').replace(/ph/g, 'f').replace(/[yi]/g, 'i')
    .replace(/h/g, '').replace(/v/g, 'b').replace(/z/g, 's').replace(/(.)\1+/g, '$1');
}
/** ¿El archivo corresponde al pedido? Exacto, o con la fecha hablada y los nombres por sonido. */
function RVO_archivoCoincide_(nombreArchivo, pedido) {
  var a = RVO_norm_(nombreArchivo), p = RVO_norm_(pedido);
  if (!p || a.indexOf(p) >= 0) return true;
  var pf = RVO_fechaArchivo_(pedido), as = RVO_sonido_(a);
  return pf.split(' ').filter(function (w) { return w && !/^(de|del|el|la|archivo|bloque|todo)$/.test(w); })
    .every(function (w) { return /^\d+$/.test(w) ? a.indexOf(w) >= 0 : as.indexOf(RVO_sonido_(w)) >= 0; });
}

function RVO_norm_(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }

function RVO_fecha_(s, fin) {
  if (!s) return null;
  if (s instanceof Date) return s;
  var m = String(s).match(/(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
  if (m) { var a = m[3] ? (+m[3] < 100 ? 2000 + (+m[3]) : +m[3]) : new Date().getFullYear(); return new Date(a, +m[2] - 1, +m[1], fin ? 23 : 0, fin ? 59 : 0); }
  m = String(s).match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], fin ? 23 : 0, fin ? 59 : 0) : null;
}

/** Letra(s) de columna → índice (A=0). */
function RVO_colLetra_(l) { var n = 0; String(l).toUpperCase().replace(/[^A-Z]/g, '').split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n - 1; }

function RVO_filtrar_(ss, a) {
  var libro = SpreadsheetApp.openById(leerConfig_(ss).idVouchers);
  var pest = /foto/i.test(a.pestana || '') && !/original/i.test(a.pestana || '') ? ['Fotos'] : /original/i.test(a.pestana || '') && !/foto/i.test(a.pestana || '') ? ['Originales'] : ['Originales', 'Fotos'];
  var desde = RVO_fecha_(a.desde), hasta = RVO_fecha_(a.hasta, true);
  var prov = RVO_norm_(a.proveedor), emp = RVO_norm_(a.empresa), arch = RVO_norm_(a.archivo), txt = RVO_norm_(a.texto);
  var cabRef = null, filas = [], meta = [], cols = null, iImg = -1;
  pest.forEach(function (nom) {
    var h = libro.getSheetByName(nom);
    if (!h || h.getLastRow() < 2) return;
    var nc = h.getLastColumn(), enc = h.getRange(1, 1, 1, nc).getDisplayValues()[0];
    var E = enc.map(RVO_norm_), c = function (rx) { for (var i = 0; i < E.length; i++) if (rx.test(E[i])) return i; return -1; };
    var iF = c(/^fecha (de )?dep/), iB = c(/beneficiario|proveedor/), iIdb = c(/^(id|ruc) beneficiario/), iE = c(/^empresa/), iRe = c(/^(ruc empresa|id usuario)/),
      iA = c(/^archivo/), iP = c(/^pag/), iI = c(/^imagen|^voucher$/);
    // columnas pedidas: «A:O», «A hasta O», «hasta Anotación», «todas»
    if (!cols) {
      var pedido = String(a.columnas || 'todas'), m = pedido.match(/\b([A-Z]{1,2})\s*(?::|-|a|hasta)\s*([A-Z]{1,2})\b/i), hastaNom = pedido.match(/hasta\s+(?:la\s+)?(?:columna\s+)?(.+)/i);
      var ini = 0, fin = nc - 1;
      if (m) { ini = RVO_colLetra_(m[1]); fin = RVO_colLetra_(m[2]); }
      else if (hastaNom && !/^[a-z]{1,2}$/i.test(hastaNom[1].trim())) { var k = E.findIndex(function (x) { return x.indexOf(RVO_norm_(hastaNom[1])) === 0; }); if (k >= 0) fin = k; }
      else if (hastaNom) fin = RVO_colLetra_(hastaNom[1]);
      fin = Math.min(fin, nc - 1); ini = Math.max(0, Math.min(ini, fin));
      cols = []; for (var x = ini; x <= fin; x++) cols.push(x);
      if (a.imagenes !== false && iI >= 0 && cols.indexOf(iI) < 0) cols.push(iI);   // con imágenes aunque no esté en el rango
      cabRef = cols.map(function (x) { return enc[x]; });
      iImg = cols.indexOf(iI);
    }
    var n = h.getLastRow() - 1;
    // ⚡ dos lecturas por pestaña (las columnas antes y después de la de imágenes, que hace lenta la lectura) en vez de una
    // por columna: con 32 columnas eran 64 lecturas
    var bloqueA = iI > 0 ? h.getRange(2, 1, n, iI).getDisplayValues() : iI < 0 ? h.getRange(2, 1, n, nc).getDisplayValues() : null;
    var bloqueB = iI >= 0 && iI < nc - 1 ? h.getRange(2, iI + 2, n, nc - iI - 1).getDisplayValues() : null;
    var leer = { };
    var celda = function (x, i) { if (x < 0 || x === iI) return ''; return iI < 0 || x < iI ? bloqueA[i][x] : bloqueB[i][x - iI - 1]; };
    var fechasRaw = iF >= 0 ? h.getRange(2, iF + 1, n, 1).getValues() : null;
    for (var i = 0; i < n; i++) {
      var f = fechasRaw ? (fechasRaw[i][0] instanceof Date ? fechasRaw[i][0] : RVO_fecha_(fechasRaw[i][0])) : null;
      if (desde && (!f || f < desde)) continue;
      if (hasta && (!f || f > hasta)) continue;
      var v = function (x) { return String(celda(x, i) || ''); };
      if (prov && RVO_norm_(v(iB) + ' ' + v(iIdb)).indexOf(prov) < 0 && !(prov.replace(/\D/g, '').length >= 8 && v(iIdb).indexOf(prov.replace(/\D/g, '')) >= 0)) continue;
      if (emp && RVO_norm_(v(iE) + ' ' + v(iRe)).indexOf(emp) < 0) continue;
      if (arch && !RVO_archivoCoincide_(v(iA), a.archivo)) continue;
      if (!v(iF) && !v(iA) && !v(iB)) continue;   // fila vacía
      if (txt) { var todo = ''; for (var y = 0; y < nc; y++) if (y !== iI) todo += ' ' + v(y); if (RVO_norm_(todo).indexOf(txt) < 0) continue; }
      filas.push(cols.map(function (x) { return x === iI ? '' : v(x); }));
      meta.push({ hoja: nom, fila: i + 2, archivo: v(iA), pag: v(iP) });
    }
  });
  var partes = [];
  if (desde || hasta) partes.push((desde ? Utilities.formatDate(desde, 'America/Lima', 'dd/MM/yyyy') : '…') + ' al ' + (hasta ? Utilities.formatDate(hasta, 'America/Lima', 'dd/MM/yyyy') : '…'));
  if (a.proveedor) partes.push('proveedor «' + a.proveedor + '»');
  if (a.empresa) partes.push('empresa «' + a.empresa + '»');
  if (a.archivo) partes.push('archivo «' + a.archivo + '»');
  if (a.texto) partes.push('«' + a.texto + '»');
  partes.push(pest.join(' + '));
  var titulo = 'Vouchers ' + Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd HHmm') + (a.proveedor ? ' ' + a.proveedor : '') + (a.archivo ? ' ' + a.archivo : '');
  return { cols: cabRef || [], filas: filas, meta: meta, iImg: iImg, resumen: partes.join(' · '), titulo: titulo.replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 90) };
}

/** ID de Drive de cada archivo de voucher (por su nombre), por tandas de 25 nombres. */
function RVO_ids_(nombres) {
  // ⚠️ (02/12/2026: faltaban 185 imágenes de 2955) si una tanda de 40 nombres falla (consulta muy larga o un nombre raro),
  // antes se perdían los 40: ahora se parte en mitades hasta el nombre suelto, y lo que no aparece por nombre exacto se busca
  // por «contiene» (sin la extensión).
  var mapa = {}, lista = Object.keys(nombres), t0 = Date.now();
  var poner = function (f) { if (!mapa[f.getName()]) mapa[f.getName()] = { id: f.getId(), mime: f.getMimeType() }; };
  var buscar = function (grupo) {
    if (!grupo.length || Date.now() - t0 > 120000) return;
    var q = grupo.map(function (n) { return "title = '" + n.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }).join(' or ');
    try { var it = DriveApp.searchFiles('(' + q + ') and trashed = false'); while (it.hasNext()) poner(it.next()); }
    catch (e) {
      if (grupo.length === 1) { console.warn('Archivo de voucher «' + grupo[0] + '»: ' + e.message); return; }
      var m = Math.ceil(grupo.length / 2); buscar(grupo.slice(0, m)); buscar(grupo.slice(m));
    }
  };
  for (var i = 0; i < lista.length; i += 40) buscar(lista.slice(i, i + 40));
  lista.filter(function (n) { return !mapa[n]; }).forEach(function (n) {
    if (Date.now() - t0 > 150000) return;
    var base = n.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
    if (base.length < 6) return;
    try {
      var it = DriveApp.searchFiles("title contains '" + base.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "' and trashed = false");
      while (it.hasNext()) { var f = it.next(); if (/^(image|application\/pdf)/.test(f.getMimeType())) { mapa[n] = { id: f.getId(), mime: f.getMimeType() }; break; } }
    } catch (e) {}
  });
  var faltan = lista.filter(function (n) { return !mapa[n]; });
  if (faltan.length) try { REG_anotar_('Telegram', 'reporte de vouchers · archivos no encontrados', '', faltan.length + ' de ' + lista.length); } catch (e) {}
  return mapa;
}

function RVO_carpeta_(ss) {
  var padre = DriveApp.getFileById(ss.getId()).getParents();
  padre = padre.hasNext() ? padre.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName('Reportes de vouchers');
  return it.hasNext() ? it.next() : padre.createFolder('Reportes de vouchers');
}

/** 🧹 Reportes de más de 30 días a la papelera (se puede recuperar 30 días más). */
function RVO_limpiar_(carpeta) {
  var lim = Date.now() - RVO_DIAS_GUARDAR_ * 86400000, it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); if (f.getDateCreated().getTime() < lim) f.setTrashed(true); }
}

/* ------------------------------------------------------------ robot (doPost ?canal=gh&accion=rvo_*, ya validado en TG_Captcha.js) */

function RVO_gh_(q) {
  var p = PropertiesService.getScriptProperties(), lote = String(q.lote || '').replace(/\W/g, ''), k = RVO_PROP_ + lote;
  var L = JSON.parse(p.getProperty(k) || 'null');
  if (!L) return { ok: false, error: 'lote desconocido o ya terminado' };
  var ss = TG_ss_();
  if (q.accion === 'rvo_datos') {
    var a = L.a || {}, sel = RVO_filtrar_(ss, a);
    // la fecha del NOMBRE del archivo («27-11-26 Kathy») no es la fecha del depósito: si con fechas no sale nada, sin ellas
    if (!sel.filas.length && a.archivo && (a.desde || a.hasta)) {
      var sinF = JSON.parse(JSON.stringify(a)); delete sinF.desde; delete sinF.hasta;
      var otra = RVO_filtrar_(ss, sinF); if (otra.filas.length) sel = otra;
    }
    var esWA0 = !/^\d+$/.test(L.chat), decir = function (t) { if (esWA0) TGC_wa_({ tipo: 'texto', texto: t.replace(/<[^>]+>/g, ''), numero: L.chat.replace(/^wa/, '') }); else TG_enviar_(L.chat, t); };
    if (!sel.filas.length || sel.filas.length > RVO_MAX_) {
      p.deleteProperty(k);
      decir(!sel.filas.length ? '🔎 No encontré vouchers con esos filtros (' + TG_esc_(sel.resumen) + '). Dígame cómo se llama el archivo, el mes o el proveedor.'
        : '⚠️ Son ' + sel.filas.length + ' vouchers (' + TG_esc_(sel.resumen) + '): el máximo por reporte es ' + RVO_MAX_ + '. Pídalo por mes o por proveedor.');
      return { ok: true, vacio: true };
    }
    L.n = sel.filas.length; L.resumen = sel.resumen; L.titulo = sel.titulo; p.setProperty(k, JSON.stringify(L));
    var nombres = {};
    sel.meta.forEach(function (m) { if (m.archivo) nombres[m.archivo] = 1; });
    var ids = sel.iImg >= 0 ? RVO_ids_(nombres) : {};
    var carpeta = RVO_carpeta_(ss);
    // 🔑 Telegram: el robot manda él mismo el Excel si pasa de 45 MB (vía de la app, MTProto, hasta 2 GB); token enmascarado
    var tg = /^\d+$/.test(L.chat) ? { bot: TG_token_(), chat: L.chat } : {};
    return { ok: true, drive: ScriptApp.getOAuthToken(), carpeta: carpeta.getId(), titulo: L.titulo, cols: sel.cols, filas: sel.filas, iImg: sel.iImg,
      bot: tg.bot || '', chat: tg.chat || '', resumen: L.resumen, n: L.n,
      imgs: sel.meta.map(function (m) { var x = ids[m.archivo]; return x ? { id: x.id, mime: x.mime, pag: Number(m.pag) || 1 } : (sel.iImg >= 0 ? { falta: m.archivo ? 'no encontré «' + m.archivo + '» en Drive' : 'la fila no dice de qué archivo es' } : null); }),
      origen: sel.meta.map(function (m) { return m.hoja + '!' + m.fila; }) };
  }
  if (q.accion === 'rvo_avance') {   // ⏳ el robot va avanzando: se edita un mismo mensaje del chat (Telegram)
    var txt = '⏳ <b>Reporte de vouchers</b> · ' + TG_esc_(L.resumen) + '\n' + TG_esc_(String(q.texto || '').slice(0, 300));
    if (/^\d+$/.test(L.chat)) {
      if (L.aviso) TG_editar_(L.chat, L.aviso, txt);
      else { L.aviso = TG_enviar_(L.chat, txt, null, { silencioso: true }); p.setProperty(k, JSON.stringify(L)); }
    } else if (!L.avisoWA) { L.avisoWA = 1; p.setProperty(k, JSON.stringify(L)); TGC_wa_({ tipo: 'texto', texto: '⏳ Armando el reporte de vouchers (' + L.n + ')…', numero: L.chat.replace(/^wa/, '') }); }
    return { ok: true };
  }
  if (q.accion !== 'rvo_fin') return { ok: false, error: 'accion desconocida' };
  if (L.aviso) { try { TG_editar_(L.chat, L.aviso, (q.ok ? '✅' : '⚠️') + ' <b>Reporte de vouchers</b> · ' + TG_esc_(L.resumen) + '\n' + (q.ok ? 'Listo' + (q.seg ? ' en ' + Math.round(q.seg / 60 * 10) / 10 + ' min' : '') + '.' : 'No se pudo terminar.')); } catch (e) {} }
  p.deleteProperty(k);
  var esWA = /^wa\d+/.test(L.chat), numero = L.chat.replace(/^wa/, '');
  if (!q.ok || !q.id) {
    var err = '⚠️ No pude armar el reporte de vouchers (' + L.resumen + '): ' + String(q.error || 'error del robot').slice(0, 200);
    if (esWA) TGC_wa_({ tipo: 'texto', texto: err.replace(/<[^>]+>/g, ''), numero: numero }); else TG_enviar_(L.chat, TG_esc_(err));
    try { REG_anotar_('Telegram', 'reporte de vouchers · ERROR', '', String(q.error || '').slice(0, 300)); } catch (e) {}
    return { ok: true };
  }
  var f = DriveApp.getFileById(String(q.id)), mb = Math.round(f.getSize() / 104857.6) / 10;
  var texto = '📊 Reporte de vouchers: ' + L.n + ' voucher(s) · ' + L.resumen + (q.imgs != null ? ' · ' + q.imgs + ' imagen(es)' : '') + ' · ' + mb + ' MB';
  if (q.enviado) {   // el robot ya lo mandó al chat por la vía de la app (archivo grande): aquí solo queda el registro
    try { RVO_limpiar_(f.getParents().next()); } catch (e) {}
    try { REG_anotar_('Telegram', 'reporte de vouchers · enviado (robot)', String(q.seg || ''), L.n + ' fila(s) · ' + mb + ' MB'); } catch (e) {}
    return { ok: true };
  }
  try {
    if (mb > (esWA ? 30 : 48)) throw new Error('muy grande para el chat');
    if (esWA) TGC_wa_({ tipo: 'documento', base64: Utilities.base64Encode(f.getBlob().getBytes()), mime: f.getMimeType(), nombre: f.getName(), texto: texto, numero: numero });
    else TG_enviarArchivo_(L.chat, f.getBlob(), TG_esc_(texto));
  } catch (e) {
    var enl = texto + '\nNo pude adjuntarlo (' + e.message + '). Ábralo aquí: ' + f.getUrl();
    if (esWA) TGC_wa_({ tipo: 'texto', texto: enl, numero: numero }); else TG_enviar_(L.chat, TG_esc_(enl));
  }
  try { RVO_limpiar_(f.getParents().next()); } catch (e) {}
  try { REG_anotar_('Telegram', 'reporte de vouchers · enviado', String(q.seg || ''), L.n + ' fila(s) · ' + mb + ' MB'); } catch (e) {}
  return { ok: true };
}

/** Filtros del pedido sacados del texto con una consulta corta a la IA (cuando la IA de la conversación no lanzó el robot).
 * → {desde, hasta, proveedor, empresa, archivo, pestana, columnas, texto} o null si el texto no dice qué vouchers. */
function RVO_extraer_(texto) {
  var hoy = Utilities.formatDate(new Date(), 'America/Lima', 'dd/MM/yyyy');
  var sistema = 'Extrae los filtros de un pedido de reporte (Excel) de vouchers. Hoy es ' + hoy + '. Responde SOLO JSON: ' +
    '{"hay_filtro":true|false, "desde":"dd/mm/yyyy"|"", "hasta":"dd/mm/yyyy"|"", "proveedor":"", "empresa":"", "archivo":"", "pestana":"Originales"|"Fotos"|"ambas", "columnas":"A:O"|"hasta Anotación"|"todas", "texto":""}. ' +
    'Un mes = del 1 al último día. «Todo el bloque del archivo 27-11-26 Kathy» → archivo:"27-11-26 Kathy" (esa fecha es del NOMBRE del archivo, no va en desde/hasta). ' +
    '«toda la pestaña Originales» → pestana:"Originales" y hay_filtro:true. «desde la columna A hasta Anotación» → columnas:"hasta Anotación". hay_filtro:false solo si no dice qué vouchers. «vouchers procesados» = vouchers ya registrados en la hoja: NO es un filtro.';
  var clave = PropertiesService.getScriptProperties().getProperty('CIA_KEY_GEMINIGOOGLE') || IA_clave_('Gemini (Google)'), ult = null;
  ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'].some(function (m) {
    try { ult = IA_llamar_({ proveedor: 'Gemini (Google)', clave: clave, modelo: m, sistema: sistema, texto: String(texto || ''), maxTokens: 1500 }); return true; }
    catch (e) { console.warn('Extraer filtros (' + m + '): ' + e.message); return false; }
  });
  if (!ult || ult.hay_filtro === false) return null;
  var a = {};
  ['desde', 'hasta', 'proveedor', 'empresa', 'archivo', 'pestana', 'columnas', 'texto'].forEach(function (k) { if (ult[k]) a[k] = String(ult[k]); });
  if (a.pestana === 'ambas') delete a.pestana;
  return a;
}

/** Después de la respuesta de la IA: si era un pedido de reporte y NO se lanzó, se lanza aquí; y el texto dice lo que de verdad pasó. */
function RVO_asegurar_(ss, op, texto, respuesta) {
  var cx = op.tg.ctx || {};
  if (cx.tgdSin || (!cx.tgdReporte && !RVO_esPedido_(texto))) return respuesta;   // 🤔 eligió «otra cosa» / «Excel» (TG_Duda.js)
  if (!op.tg.rvo) {
    try { var f = RVO_extraer_(texto); if (f) RVO_herramienta_({ ss: ss, op: op }, f); }
    catch (e) { op.tg.rvoError = e.message; }
  }
  if (op.tg.rvo) return '📊 ' + (op.tg.rvo.repetido ? 'Ese reporte ya está en camino' : 'Pedido enviado al robot') + ': ' + op.tg.rvo.resumen +
    '.\nEn un momento le llega un mensaje con el avance (cuántos vouchers encontró) y luego el Excel.';
  if (op.tg.rvoError) return '⚠️ No pude lanzar el reporte de vouchers: ' + op.tg.rvoError;
  return respuesta;   // no dijo qué vouchers: queda la respuesta de la IA (que pregunta)
}

/** ⚡ Pedido de reporte SIN pasar por la conversación con la IA (02/12/2026: a las 11:39 la conversación se quedó pensando y
 * nunca lanzó el robot). Una consulta corta saca los filtros y se lanza el robot al instante.
 * → texto de respuesta, o null si el mensaje no dice qué vouchers (entonces sigue la IA normal, que pregunta). */
function RVO_directo_(ss, ctx, texto) {
  var op = { tg: { ctx: ctx, cfg: null } };
  try { op.tg.cfg = TG_cfg_(ss); } catch (e) {}
  var f;
  try { f = RVO_extraer_(texto); } catch (e) { return null; }
  if (!f) return null;
  try { RVO_herramienta_({ ss: ss, op: op }, f); } catch (e) { return '⚠️ No pude lanzar el reporte de vouchers: ' + e.message; }
  if (!op.tg.rvo) return null;
  var txt = '📊 ' + (op.tg.rvo.repetido ? 'Ese reporte ya está en camino' : 'Pedido enviado al robot') + ': ' + op.tg.rvo.resumen +
    '.\nEn un momento le llega un mensaje con el avance (cuántos vouchers encontró) y luego el Excel.';
  try {   // queda en la memoria de la conversación (para «y ahora de Fotos», etc.)
    var ses = TG_sesion_(ctx.chatId);
    ses.hist = (ses.hist || []).concat([{ p: String(texto), r: txt }]);
    TG_guardarSesion_(ctx.chatId, ses);
  } catch (e) {}
  return txt;
}

/** Telegram: true si ya respondió. */
function RVO_directoTG_(ctx, texto) {
  var txt = RVO_directo_(ctx.ss, ctx, texto);
  if (!txt) return false;
  TG_enviar_(ctx.chatId, TG_esc_(txt));
  return true;
}
