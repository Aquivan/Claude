/**
 * 🏦 Bancos · Grupo — BK_Drive.js: la carpeta «🏦 Estados de cuenta» y su orden Empresa / Año / Banco.
 *
 *   🏦 Estados de cuenta/
 *     📥 Entrada/                 ← se suelta cualquier PDF / Excel / CSV, sin ordenar
 *     EMPRESA A/2026/BCP/…        ← o directamente en su lugar (la carpeta de una empresa se crea sola con su primer
 *                                   estado de cuenta; las de empresa vacías, 📂 Ordenar las ofrece mandar a la papelera)
 * El robot lee también lo que está en 📥 Entrada. «📂 Ordenar Entrada» propone a dónde va cada archivo ya leído
 * (empresa, año y banco que reconoció), muestra la lista y SOLO mueve si usted acepta; «↩️ Deshacer» los regresa.
 * 📑 El mismo estado de cuenta en dos archivos (BK_Mismos.js): en la misma lista, la otra copia del mismo formato va a la
 * papelera de Drive y la de otro formato a «📑 Otros formatos» junto al principal. Deshacer también los saca de la papelera.
 */
var BK_TIPOS_ = /\.(pdf|xlsx|xlsm|xls|csv|txt|zip|htm|html)$/i;

function BK_carpetaRaiz_() {
  var cfg = BK_cfg_(), id = String(cfg.carpeta || '').match(/[-\w]{25,}/);
  if (id) { try { return DriveApp.getFolderById(id[0]); } catch (e) { throw new Error('No puedo abrir la carpeta de ⚙️ Config (revise el enlace y el permiso).'); } }
  var guardada = BK_props_().getProperty('BK_CARPETA');
  if (guardada) { try { var g = DriveApp.getFolderById(guardada); if (!g.isTrashed()) return g; } catch (e) { /* se crea otra */ } }
  var padre;
  try { var ps = DriveApp.getFileById(BK_ss_().getId()).getParents(); padre = ps.hasNext() ? ps.next() : DriveApp.getRootFolder(); } catch (e) { padre = DriveApp.getRootFolder(); }
  var it = padre.getFoldersByName(BK_.RAIZ), raiz = it.hasNext() ? it.next() : padre.createFolder(BK_.RAIZ);
  BK_props_().setProperty('BK_CARPETA', raiz.getId());
  BK_subcarpeta_(raiz, BK_.ENTRADA);   // la carpeta de cada empresa se crea sola cuando llega su primer estado de cuenta (📂 Ordenar o libro)
  BK_log_('📁 Carpeta creada', BK_.RAIZ + ' con 📥 Entrada (la carpeta de cada empresa aparece cuando llega su primer estado de cuenta)');
  return raiz;
}

function BK_subcarpeta_(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) return f; }   // una carpeta en la papelera no cuenta
  return padre.createFolder(nombre);
}

/** ¿La carpeta no tiene ningún archivo (en ella ni en sus subcarpetas)? */
function BK_carpetaVacia_(f, nivel) {
  if ((nivel || 0) > 6) return false;
  var fs = f.getFiles();
  while (fs.hasNext()) if (!fs.next().isTrashed()) return false;
  var ds = f.getFolders();
  while (ds.hasNext()) { var d = ds.next(); if (!d.isTrashed() && !BK_carpetaVacia_(d, (nivel || 0) + 1)) return false; }
  return true;
}

/** Carpetas de EMPRESA (nombre de una empresa del grupo) vacías, directamente en «🏦 Estados de cuenta». Otras carpetas no se tocan. */
function BK_carpetasVacias_(salvo) {
  var raiz = BK_carpetaRaiz_(), nombres = {}, out = [];
  BK_empresas_().forEach(function (e) { nombres[BK_plano_(e.nombre)] = 1; });
  var ds = raiz.getFolders();
  while (ds.hasNext()) {
    var d = ds.next();
    if (d.isTrashed() || d.getName() === BK_.ENTRADA || !nombres[BK_plano_(d.getName())] || (salvo && salvo[d.getName()])) continue;
    if (BK_carpetaVacia_(d, 0)) out.push({ id: d.getId(), nombre: d.getName() });
  }
  return out;
}

/** Tarea remota (con su aprobación): las carpetas de empresa vacías a la papelera. Devuelve solo cuántas. */
function BK_vaciasPapelera_() {
  var l = BK_carpetasVacias_(null);
  var r = BK_ordenarHacer_({ p: { mover: [], quedan: [] }, otros: [], papel: [], vacias: l }, false);
  return { ok: true, vacias: l.length, a_papelera: r.nv };
}

/** Todos los archivos de la carpeta (recorre subcarpetas): [{id, nombre, ruta:[...], md5, modificado, carpetaId}] */
function BK_listar_() {
  var raiz = BK_carpetaRaiz_(), out = [];
  (function recorrer(f, ruta, nivel) {
    if (nivel > 5) return;
    var fs = f.getFiles();
    while (fs.hasNext()) {
      var a = fs.next();
      if (!BK_TIPOS_.test(a.getName()) || a.isTrashed()) continue;
      out.push({ id: a.getId(), nombre: a.getName(), ruta: ruta.slice(), md5: BK_huella_(a), carpetaId: f.getId(),
                 tam: a.getSize() });
    }
    var ds = f.getFolders();
    while (ds.hasNext()) { var d = ds.next(); recorrer(d, ruta.concat([d.getName()]), nivel + 1); }
  })(raiz, [], 0);
  return out;
}

/** Huella para saber si un archivo cambió: tamaño + fecha de modificación (DriveApp no da el MD5). */
function BK_huella_(a) { return a.getSize() + '-' + a.getLastUpdated().getTime(); }

/** Lo que dice la ruta: {empresa, anio, banco} (cualquiera puede faltar). */
function BK_deRuta_(ruta) {
  var o = { empresa: null, anio: '', banco: '' };
  (ruta || []).forEach(function (s) {
    if (/^(19|20)\d{2}$/.test(String(s).trim())) { o.anio = String(s).trim(); return; }
    var b = BK_bancoPorNombre_(s);
    if (b) { o.banco = b; return; }
    var e = BK_empresaPorNombre_(s) || BK_empresaPorRuc_(String(s).replace(/\D/g, ''));
    if (e) o.empresa = e;
  });
  return o;
}

function BK_bancoPorNombre_(s) {
  var p = BK_plano_(s);
  for (var i = 0; i < BK_BANCOS_.length; i++) {
    if (BK_BANCOS_[i][0] === 'OTRO') continue;
    if (p === BK_plano_(BK_BANCOS_[i][1]) || p === BK_BANCOS_[i][0].replace(/_/g, ' ')) return BK_BANCOS_[i][0];
  }
  return '';
}

function BK_nombreBanco_(clave) {
  for (var i = 0; i < BK_BANCOS_.length; i++) if (BK_BANCOS_[i][0] === clave) return BK_BANCOS_[i][1];
  return clave || 'Otro banco';
}

/* ------------------------------------------------------------ 📂 Ordenar Entrada (con vista previa y deshacer) */

/** Propuesta: archivos de 📥 Entrada ya leídos y con empresa reconocida → [{id, nombre, destino:'Empresa/2026/BCP'}] */
function BK_propuestaOrden_() {
  var raiz = BK_carpetaRaiz_(), entrada = BK_subcarpeta_(raiz, BK_.ENTRADA), arch = BK_archPorId_(), out = [], sin = [], por = [];
  var fs = entrada.getFiles();
  while (fs.hasNext()) {
    var a = fs.next();
    if (!BK_TIPOS_.test(a.getName())) continue;
    var r = arch[a.getId()];
    if (!r || !r.empresa_ruc || r.error || r.estado === 'otro_doc') {
      sin.push(a.getName());
      por.push({ nombre: a.getName(), por: !r ? '⏳ aún no se lee' : r.estado === 'error' ? '❌ no se pudo leer' : r.estado === 'otro_doc' ? '⏭️ no es estado de cuenta' : '⚠️ sin empresa reconocida (arrástrelo a la carpeta de su empresa)' });
      continue;
    }
    if (r.mismo && BK_mismosSi_()) continue;   // 📑 repetido: va aparte (papelera u «Otros formatos»), ver BK_mismosPlan_
    var emp = BK_empresaPorRuc_(r.empresa_ruc), anio = String(r.periodo || '').slice(0, 4) || String(new Date().getFullYear());
    out.push({ id: a.getId(), nombre: a.getName(), destino: [emp ? emp.nombre : r.empresa_ruc, anio, BK_nombreBanco_(r.banco)] });
  }
  return { mover: out, quedan: sin, por: por };   // por: por qué se queda cada uno en Entrada
}

/** Todo lo que haría 📂 Ordenar: {p: propuesta de Entrada, otros: 📑 de otro formato, papel: copias a la papelera, vacias: carpetas vacías}. */
function BK_ordenarPlan_(conVacias) {
  var p = BK_propuestaOrden_(), plan = [];
  try { plan = BK_mismosPlan_(); } catch (e0) { console.warn('mismos plan: ' + e0.message); plan = []; }   // si falla, se ordena como antes
  var o = { p: p, papel: plan.filter(function (x) { return x.accion === 'papelera'; }), otros: plan.filter(function (x) { return x.accion === 'mover'; }), vacias: [] };
  if (conVacias) {
    var destinos = {};   // una carpeta de empresa que va a recibir archivos ahora no se manda a la papelera
    p.mover.concat(o.otros).forEach(function (x) { if (x.destino) destinos[x.destino[0]] = 1; });
    try { o.vacias = BK_carpetasVacias_(destinos); } catch (e4) { o.vacias = []; }
  }
  o.total = p.mover.length + o.otros.length + o.papel.length + o.vacias.length;
  return o;
}

/* Historial de lo que hizo 📂 Ordenar (pestaña oculta _Orden): cada vuelta es un «lote»; «↩️ Deshacer» deshace el último lote. */
var BK_OCOLS_ = ['lote', 'cuando', 'id', 'de', 'a', 'tipo', 'nombre'];

function BK_ordenGuardar_(lote, filas) {
  if (!filas.length) return;
  var h = BK_hojaDatos_('_Orden', BK_OCOLS_), c = BK_ahora_();
  h.getRange(h.getLastRow() + 1, 1, filas.length, BK_OCOLS_.length).setNumberFormat('@')
    .setValues(filas.map(function (x) { return [lote, c, x[0], x[1] || '', x[2] || '', x[3] || '', String(x[4] || '').slice(0, 120)]; }));
  var sobra = h.getLastRow() - 1 - 3000;   // se guardan las últimas 3000 acciones
  if (sobra > 0) h.deleteRows(2, sobra);
}

/** Hace el plan en Drive. Devuelve {hecho, fallas, borrar, nm, nv, nombres}. auto = sin preguntar (⚙️ Config → ordenarAuto). */
function BK_ordenarHacer_(o, auto) {
  var raiz = BK_carpetaRaiz_(), hecho = [], fallas = 0, borrar = [], movidos = [], nombres = [];
  var ruta = function (l) { var d = raiz; l.forEach(function (n) { d = BK_subcarpeta_(d, n); }); return d; };
  var lote = (auto ? 'auto ' : 'menú ') + BK_ahora_() + ' ' + String(Date.now()).slice(-5);
  try {
    o.p.mover.forEach(function (x) {
      try {
        var dest = ruta(x.destino), a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
        a.moveTo(dest); hecho.push([x.id, de, dest.getId(), '', x.nombre]); movidos.push(x.id); nombres.push(x.nombre + ' → ' + x.destino.join('/'));
      } catch (e1) { fallas++; }
    });
    o.otros.forEach(function (x) {
      try {
        var dest = x.destino ? ruta(x.destino) : BK_subcarpeta_(DriveApp.getFolderById(x.carpeta), BK_MIS_.CARPETA);
        var a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
        a.moveTo(dest); hecho.push([x.id, de, dest.getId(), '', x.nombre]); movidos.push(x.id); nombres.push(x.nombre + ' → ' + BK_MIS_.CARPETA);
      } catch (e2) { fallas++; }
    });
    o.papel.forEach(function (x) {
      try {
        var a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
        a.setTrashed(true); hecho.push([x.id, de, '', 'papelera', x.nombre]); borrar.push(x.id); nombres.push(x.nombre + ' → 🗑️ (= ' + x.igualA + ')');
      } catch (e3) { fallas++; }
    });
    o.vacias.forEach(function (c) {
      try { DriveApp.getFolderById(c.id).setTrashed(true); hecho.push([c.id, '', '', 'carpeta', c.nombre]); nombres.push('📁 ' + c.nombre + ' → 🗑️'); } catch (e5) { fallas++; }
    });
  } finally { try { BK_ordenGuardar_(lote, hecho); } catch (e6) { console.warn('historial ordenar: ' + e6.message); } }   // lo ya hecho siempre se puede deshacer
  var lock = LockService.getScriptLock();
  if (borrar.length || movidos.length) {
    lock.waitLock(30000);
    try {
      var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), hM = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_);
      // lo que fue a la papelera sale de la hoja (ya no se sumaba); si se deshace, el robot lo vuelve a leer
      borrar.forEach(function (id) { BK_borrarDe_(hA, id); BK_borrarDe_(hM, id); });
      // lo movido: su huella y su ruta al día (así no se vuelve a leer por haberlo movido)
      var n = hA.getLastRow() - 1;
      if (n > 0 && movidos.length) {
        var I = {}; BK_ACOLS_.forEach(function (c, i) { I[c] = i; });
        var v = hA.getRange(2, 1, n, BK_ACOLS_.length).getValues(), mov = {};
        movidos.forEach(function (id) { mov[id] = 1; });
        var hu = v.map(function (r) { return [r[I.huella]]; }), ru = v.map(function (r) { return [r[I.ruta]]; }), info = {};
        v.forEach(function (r, i) {
          if (!mov[r[I.id]]) return;
          if (!info[r[I.id]]) { try { var f = DriveApp.getFileById(r[I.id]); info[r[I.id]] = { h: BK_huella_(f), r: BK_rutaDe_(f, raiz) }; } catch (e7) { info[r[I.id]] = null; } }
          if (info[r[I.id]]) { hu[i] = [info[r[I.id]].h]; ru[i] = [info[r[I.id]].r]; }
        });
        hA.getRange(2, I.huella + 1, n, 1).setNumberFormat('@').setValues(hu);
        hA.getRange(2, I.ruta + 1, n, 1).setNumberFormat('@').setValues(ru);
      }
    } finally { lock.releaseLock(); }
    if (borrar.length) BK_props_().setProperty('BK_SUCIO', '1');
  }
  var r = { hecho: hecho, fallas: fallas, borrar: borrar, nombres: nombres,
            nm: hecho.filter(function (x) { return !x[3]; }).length, nv: hecho.filter(function (x) { return x[3] === 'carpeta'; }).length };
  if (fallas) BK_log_('📂 Ordenar', fallas + ' archivo(s) no se pudieron mover ni enviar a la papelera (se quedan donde estaban)');
  if (hecho.length) BK_log_(auto ? '📂 Ordenar (automático)' : '📂 Ordenar', r.nm + ' archivo(s) a su carpeta' + (borrar.length ? ' · ' + borrar.length + ' copia(s) repetida(s) a la papelera' : '') +
    (r.nv ? ' · ' + r.nv + ' carpeta(s) vacía(s) a la papelera' : '') + ' · ' + nombres.join(' · ').slice(0, 1500));
  return r;
}

/** «Empresa / 2026 / BCP» de un archivo, desde la carpeta raíz. */
function BK_rutaDe_(f, raiz) {
  var l = [], d = f.getParents().hasNext() ? f.getParents().next() : null, rid = raiz.getId(), k = 0;
  while (d && d.getId() !== rid && k++ < 8) { l.unshift(d.getName()); var ps = d.getParents(); d = ps.hasNext() ? ps.next() : null; }
  return l.join(' / ');
}

/** Después de cada vuelta del robot (⚙️ Config → ordenarAuto = SI): ordena solo, sin preguntar. Las carpetas vacías no se tocan. */
function BK_ordenarAuto_() {
  if (!BK_si_(BK_cfg_().ordenarAuto)) return null;
  var o = BK_ordenarPlan_(false), res = { total: 0 }, movidos = [];
  if (o.total) {
    var r = BK_ordenarHacer_(o, true);
    movidos = r.hecho.filter(function (x) { return !x[3]; }).map(function (x) { return x[0]; });
    res = { total: o.total, movidos: r.nm, papelera: r.borrar.length, fallas: r.fallas };
  }
  var rn = BK_renombrarAuto_(movidos);   // ✏️ con su nombre nuevo (⚙️ renombrar); si falla, no traba el orden
  if (rn && rn.n) { res.renombrados = rn.n; BK_vistaArchivos_(BK_arch_()); }
  return res;
}

function BK_menuOrdenar() {
  var ui = SpreadsheetApp.getUi();
  try {
    var o = BK_ordenarPlan_(true), p = o.p;
    if (!o.total) { ui.alert('📂 No hay nada para ordenar en 📥 Entrada' + (p.quedan.length ? ' (hay ' + p.quedan.length + ' archivo(s) aún sin leer o sin empresa reconocida).' : '.')); return; }
    var lista = function (l, f) { return l.slice(0, 25).map(f).join('\n') + (l.length > 25 ? '\n… y ' + (l.length - 25) + ' más' : ''); };
    var txt = '';
    if (p.mover.length) txt += '📂 A su carpeta (' + p.mover.length + '):\n' + lista(p.mover, function (x) { return '• ' + x.nombre + '  →  ' + x.destino.join(' / '); }) + '\n\n';
    if (o.otros.length) txt += '📑 Mismo estado de cuenta en OTRO formato → a «' + BK_MIS_.CARPETA + '» junto al principal (' + o.otros.length + '):\n' +
      lista(o.otros, function (x) { return '• ' + x.nombre + '  (= ' + x.igualA + ')'; }) + '\n\n';
    if (o.papel.length) txt += '🗑️ Copias del MISMO estado de cuenta → a la PAPELERA de Drive (' + o.papel.length + '):\n' +
      lista(o.papel, function (x) { return '• ' + x.nombre + '  (= ' + x.igualA + ', se queda ese)'; }) + '\n\n';
    if (o.vacias.length) txt += '📁 Carpetas de empresa VACÍAS (sin ningún archivo) → a la papelera; se vuelven a crear solas cuando llegue un estado de cuenta (' + o.vacias.length + '):\n' +
      lista(o.vacias, function (x) { return '• ' + x.nombre; }) + '\n\n';
    if (p.quedan.length) txt += 'Se quedan en Entrada ' + p.quedan.length + ' (sin leer o sin empresa).\n\n';
    if (ui.alert('📂 Ordenar', txt + '¿Seguir? (se puede deshacer: la papelera de Drive guarda los archivos 30 días)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    var r = BK_ordenarHacer_(o, false);
    var rn = BK_renombrarAuto_(r.hecho.filter(function (x) { return !x[3]; }).map(function (x) { return x[0]; }));
    if (rn && rn.n) BK_vistaArchivos_(BK_arch_());
    ui.alert('✅ Listo: ' + r.nm + ' archivo(s) en su carpeta' + (rn && rn.n ? ' (' + rn.n + ' con nombre nuevo ✏️)' : '') + (r.borrar.length ? ', ' + r.borrar.length + ' copia(s) repetida(s) en la papelera' : '') + (r.nv ? ', ' + r.nv + ' carpeta(s) vacía(s) en la papelera' : '') +
      '. «↩️ Deshacer el último ordenar» los regresa' + (r.borrar.length || r.nv ? ' (y los saca de la papelera)' : '') + '.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

/** Deshace el ÚLTIMO lote de 📂 Ordenar (del menú o automático). Devuelve {n, lote, papelera}. */
function BK_deshacerOrden_() {
  var h = BK_hojaDatos_('_Orden', BK_OCOLS_), n = h.getLastRow() - 1;
  var l = [], lote = '';
  if (n > 0) {
    var v = h.getRange(2, 1, n, BK_OCOLS_.length).getValues();
    lote = String(v[n - 1][0]);
    var desde = n - 1;
    while (desde > 0 && String(v[desde - 1][0]) === lote) desde--;
    l = v.slice(desde).map(function (r) { return [r[2], r[3], r[4], r[5]]; });
    h.deleteRows(desde + 2, n - desde);
  } else {   // historial de antes (una sola vuelta, en propiedades)
    try { l = JSON.parse(BK_props_().getProperty('BK_ULTIMO_ORDEN') || '[]'); } catch (e) { l = []; }
    BK_props_().deleteProperty('BK_ULTIMO_ORDEN');
  }
  var k = 0;
  l.forEach(function (x) {
    try {
      if (x[3] === 'carpeta') { DriveApp.getFolderById(x[0]).setTrashed(false); k++; return; }
      var a = DriveApp.getFileById(x[0]);
      if (x[3] === 'papelera') { a.setTrashed(false); try { if (x[1] && a.getParents().next().getId() !== x[1]) a.moveTo(DriveApp.getFolderById(x[1])); } catch (e1) {} }
      else a.moveTo(DriveApp.getFolderById(x[1]));
      k++;
    } catch (e) { /* ya no existe */ }
  });
  if (l.length) BK_log_('↩️ Deshacer ordenar', k + ' archivo(s) o carpeta(s) regresados' + (lote ? ' (' + lote.replace(/ \d{5}$/, '') + ')' : ''));
  return { n: k, total: l.length, lote: lote, papelera: l.some(function (x) { return x[3] === 'papelera'; }) };
}

function BK_menuDeshacerOrden() {
  var ui = SpreadsheetApp.getUi();
  var h = BK_hojaDatos_('_Orden', BK_OCOLS_), n = h.getLastRow() - 1, cuantos = 0, lote = '';
  if (n > 0) { var v = h.getRange(2, 1, n, 1).getValues(); lote = String(v[n - 1][0]); v.forEach(function (r) { if (String(r[0]) === lote) cuantos++; }); }
  else { try { cuantos = JSON.parse(BK_props_().getProperty('BK_ULTIMO_ORDEN') || '[]').length; } catch (e) { cuantos = 0; } }
  if (!cuantos) { ui.alert('No hay un ordenar para deshacer.'); return; }
  if (ui.alert('↩️ Deshacer el último ordenar' + (lote ? ' (' + lote.replace(/ \d{5}$/, '') + ')' : '') + ': regresar ' + cuantos + ' archivo(s) o carpeta(s) a donde estaban?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = BK_deshacerOrden_();
  ui.alert('✅ ' + r.n + ' regresado(s).' + (r.papelera ? ' Los que salieron de la papelera se vuelven a leer en la próxima vuelta del robot.' : '') +
    (BK_si_(BK_cfg_().ordenarAuto) ? '\n\nOjo: «ordenarAuto» está en SI; si no quiere que se vuelvan a ordenar solos, póngalo en NO en ⚙️ Config.' : ''));
}

function BK_menuCarpeta() {
  var f = BK_carpetaRaiz_();
  var html = HtmlService.createHtmlOutput('<p style="font-family:sans-serif">📁 <a href="' + f.getUrl() + '" target="_blank">Abrir «' + BK_.RAIZ + '»</a></p>' +
    '<p style="font-family:sans-serif;color:#555;font-size:13px">Suelte los PDF en <b>📥 Entrada</b> o guárdelos en <b>Empresa / Año / Banco</b>.</p>').setWidth(380).setHeight(120);
  SpreadsheetApp.getUi().showModalDialog(html, 'Carpeta de estados de cuenta');
}
