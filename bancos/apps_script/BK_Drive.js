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
  var l = BK_carpetasVacias_(null), hecho = [];
  l.forEach(function (c) { try { DriveApp.getFolderById(c.id).setTrashed(true); hecho.push([c.id, '', '', 'carpeta']); } catch (e) { /* sin permiso */ } });
  if (hecho.length) {
    var prev = [];
    try { prev = JSON.parse(BK_props_().getProperty('BK_ULTIMO_ORDEN') || '[]'); } catch (e) { prev = []; }
    BK_props_().setProperty('BK_ULTIMO_ORDEN', JSON.stringify(prev.concat(hecho)));
    BK_log_('📁 Carpetas vacías', hecho.length + ' carpeta(s) de empresa sin archivos a la papelera («↩️ Deshacer el último ordenar» las recupera)');
  }
  return { ok: true, vacias: l.length, a_papelera: hecho.length };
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
  var raiz = BK_carpetaRaiz_(), entrada = BK_subcarpeta_(raiz, BK_.ENTRADA), arch = BK_archPorId_(), out = [], sin = [];
  var fs = entrada.getFiles();
  while (fs.hasNext()) {
    var a = fs.next();
    if (!BK_TIPOS_.test(a.getName())) continue;
    var r = arch[a.getId()];
    if (!r || !r.empresa_ruc || r.error || r.estado === 'otro_doc') { sin.push(a.getName()); continue; }
    if (r.mismo && BK_mismosSi_()) continue;   // 📑 repetido: va aparte (papelera u «Otros formatos»), ver BK_mismosPlan_
    var emp = BK_empresaPorRuc_(r.empresa_ruc), anio = String(r.periodo || '').slice(0, 4) || String(new Date().getFullYear());
    out.push({ id: a.getId(), nombre: a.getName(), destino: [emp ? emp.nombre : r.empresa_ruc, anio, BK_nombreBanco_(r.banco)] });
  }
  return { mover: out, quedan: sin };
}

function BK_menuOrdenar() {
  var ui = SpreadsheetApp.getUi();
  try {
    var p = BK_propuestaOrden_(), plan = [];
    try { plan = BK_mismosPlan_(); } catch (e0) { console.warn('mismos plan: ' + e0.message); plan = []; }   // si falla, se ordena como antes
    var papel = plan.filter(function (x) { return x.accion === 'papelera'; }), otros = plan.filter(function (x) { return x.accion === 'mover'; });
    var destinos = {};   // una carpeta de empresa que va a recibir archivos ahora no se manda a la papelera
    p.mover.concat(otros).forEach(function (x) { if (x.destino) destinos[x.destino[0]] = 1; });
    var vacias = [];
    try { vacias = BK_carpetasVacias_(destinos); } catch (e4) { vacias = []; }
    if (!p.mover.length && !plan.length && !vacias.length) { ui.alert('📂 No hay nada para ordenar en 📥 Entrada' + (p.quedan.length ? ' (hay ' + p.quedan.length + ' archivo(s) aún sin leer o sin empresa reconocida).' : '.')); return; }
    var lista = function (l, f) { return l.slice(0, 25).map(f).join('\n') + (l.length > 25 ? '\n… y ' + (l.length - 25) + ' más' : ''); };
    var txt = '';
    if (p.mover.length) txt += '📂 A su carpeta (' + p.mover.length + '):\n' + lista(p.mover, function (x) { return '• ' + x.nombre + '  →  ' + x.destino.join(' / '); }) + '\n\n';
    if (otros.length) txt += '📑 Mismo estado de cuenta en OTRO formato → a «' + BK_MIS_.CARPETA + '» junto al principal (' + otros.length + '):\n' +
      lista(otros, function (x) { return '• ' + x.nombre + '  (= ' + x.igualA + ')'; }) + '\n\n';
    if (papel.length) txt += '🗑️ Copias del MISMO estado de cuenta → a la PAPELERA de Drive (' + papel.length + '):\n' +
      lista(papel, function (x) { return '• ' + x.nombre + '  (= ' + x.igualA + ', se queda ese)'; }) + '\n\n';
    if (vacias.length) txt += '📁 Carpetas de empresa VACÍAS (sin ningún archivo) → a la papelera; se vuelven a crear solas cuando llegue un estado de cuenta (' + vacias.length + '):\n' +
      lista(vacias, function (x) { return '• ' + x.nombre; }) + '\n\n';
        if (p.quedan.length) txt += 'Se quedan en Entrada ' + p.quedan.length + ' (sin leer o sin empresa).\n\n';
    var r = ui.alert('📂 Ordenar', txt + '¿Seguir? (se puede deshacer: la papelera de Drive guarda los archivos 30 días)', ui.ButtonSet.YES_NO);
    if (r !== ui.Button.YES) return;
    var raiz = BK_carpetaRaiz_(), hecho = [], fallas = 0, borrar = [];
    var ruta = function (l) { var d = raiz; l.forEach(function (n) { d = BK_subcarpeta_(d, n); }); return d; };
    try {
      p.mover.forEach(function (x) {
        try {
          var dest = ruta(x.destino), a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
          a.moveTo(dest);
          hecho.push([x.id, de, dest.getId()]);
        } catch (e1) { fallas++; }
      });
      otros.forEach(function (x) {
        try {
          var dest = x.destino ? ruta(x.destino) : BK_subcarpeta_(DriveApp.getFolderById(x.carpeta), BK_MIS_.CARPETA);
          var a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
          a.moveTo(dest);
          hecho.push([x.id, de, dest.getId()]);
        } catch (e2) { fallas++; }
      });
      papel.forEach(function (x) {
        try {
          var a = DriveApp.getFileById(x.id), de = a.getParents().next().getId();
          a.setTrashed(true);
          hecho.push([x.id, de, '', 'papelera']);
          borrar.push(x.id);
        } catch (e3) { fallas++; }
      });
      vacias.forEach(function (c) {
        try { DriveApp.getFolderById(c.id).setTrashed(true); hecho.push([c.id, '', '', 'carpeta']); } catch (e5) { fallas++; }
      });
    } finally { BK_props_().setProperty('BK_ULTIMO_ORDEN', JSON.stringify(hecho)); }   // lo ya hecho siempre se puede deshacer
    if (borrar.length) {   // lo que fue a la papelera sale de la hoja (ya no se sumaba); si se deshace, el robot lo vuelve a leer
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), hM = BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_);
        borrar.forEach(function (id) { BK_borrarDe_(hA, id); BK_borrarDe_(hM, id); });
      } finally { lock.releaseLock(); }
      BK_props_().setProperty('BK_SUCIO', '1');
    }
    var nm = hecho.filter(function (x) { return !x[3]; }).length, nv = hecho.filter(function (x) { return x[3] === 'carpeta'; }).length;
    if (fallas) BK_log_('📂 Ordenar', fallas + ' archivo(s) no se pudieron mover ni enviar a la papelera (se quedan donde estaban)');
    BK_log_('📂 Ordenar', nm + ' archivo(s) movidos a su carpeta' + (otros.length ? ' (con «' + BK_MIS_.CARPETA + '»)' : '') + (borrar.length ? ' · ' + borrar.length + ' copia(s) repetida(s) a la papelera' : '') + (nv ? ' · ' + nv + ' carpeta(s) de empresa vacía(s) a la papelera' : ''));
    ui.alert('✅ Listo: ' + nm + ' archivo(s) en su carpeta' + (borrar.length ? ', ' + borrar.length + ' copia(s) repetida(s) en la papelera' : '') + (nv ? ', ' + nv + ' carpeta(s) vacía(s) en la papelera' : '') +
      '. «↩️ Deshacer el último ordenar» los regresa' + (borrar.length ? ' (y los saca de la papelera)' : '') + '.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

function BK_menuDeshacerOrden() {
  var ui = SpreadsheetApp.getUi(), l = [];
  try { l = JSON.parse(BK_props_().getProperty('BK_ULTIMO_ORDEN') || '[]'); } catch (e) { l = []; }
  if (!l.length) { ui.alert('No hay un ordenar para deshacer.'); return; }
  if (ui.alert('↩️ Regresar ' + l.length + ' archivo(s) a donde estaban?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var n = 0;
  l.forEach(function (x) {
    try {
      if (x[3] === 'carpeta') { DriveApp.getFolderById(x[0]).setTrashed(false); n++; return; }
      var a = DriveApp.getFileById(x[0]);
      if (x[3] === 'papelera') { a.setTrashed(false); try { if (a.getParents().next().getId() !== x[1]) a.moveTo(DriveApp.getFolderById(x[1])); } catch (e1) {} }
      else a.moveTo(DriveApp.getFolderById(x[1]));
      n++;
    } catch (e) { /* ya no existe */ }
  });
  BK_props_().deleteProperty('BK_ULTIMO_ORDEN');
  BK_log_('↩️ Deshacer ordenar', n + ' archivo(s) regresados');
  ui.alert('✅ ' + n + ' archivo(s) regresados.' + (l.some(function (x) { return x[3] === 'papelera'; }) ? ' Los que salieron de la papelera se vuelven a leer en la próxima vuelta del robot.' : ''));
}

function BK_menuCarpeta() {
  var f = BK_carpetaRaiz_();
  var html = HtmlService.createHtmlOutput('<p style="font-family:sans-serif">📁 <a href="' + f.getUrl() + '" target="_blank">Abrir «' + BK_.RAIZ + '»</a></p>' +
    '<p style="font-family:sans-serif;color:#555;font-size:13px">Suelte los PDF en <b>📥 Entrada</b> o guárdelos en <b>Empresa / Año / Banco</b>.</p>').setWidth(380).setHeight(120);
  SpreadsheetApp.getUi().showModalDialog(html, 'Carpeta de estados de cuenta');
}
