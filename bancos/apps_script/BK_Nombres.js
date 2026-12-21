/**
 * 🏦 Bancos · Grupo — ✏️ Renombrar cada estado de cuenta con lo que leyó el robot (⚙️ Config → renombrar = SI):
 *
 *     2026-03 · BCP · S · 1234 · EMPRESA A.pdf            (un mes)
 *     2026-01 a 2026-03 · BanBif · S · 9012 · EMPRESA B.pdf   (un PDF con varios meses)
 *     2026-03 · Nación · Detracciones · 3456 · EMPRESA C.pdf  (cuenta de detracciones)
 *
 * El año y el mes primero: dentro de cada carpeta quedan de enero a diciembre. De la cuenta, los últimos 4 números.
 * Solo se renombra lo leído, con empresa, banco y mes; nunca lo que no es estado de cuenta. Solo (sin preguntar): lo que
 * 📂 Ordenar saca de 📥 Entrada y lo que llega por primera vez directo a la carpeta de su empresa. Lo que ya estaba
 * ordenado: menú «✏️ Renombrar estados de cuenta» (muestra la lista antes). El nombre de antes queda en la pestaña oculta
 * _Nombres (y como nota en 📂 Archivos): «↩️ Volver a los nombres de antes» los regresa. Si algo falla, se anota y sigue.
 */
var BK_NCOLS_ = ['lote', 'cuando', 'id', 'antes', 'despues', 'deshecho'];
var BK_BANCO_CORTO_ = { NACION: 'Nación', COMERCIO: 'Banco de Comercio' };

/** Nombre nuevo de un archivo a partir de sus renglones de _Arch (uno por mes si el PDF trae varios). '' = no se renombra. */
function BK_nombreNuevo_(filas, actual) {
  var ok = (filas || []).filter(function (a) { return a.estado !== 'otro_doc' && a.estado !== 'error' && a.empresa_ruc && a.banco && a.banco !== 'OTRO' && /^\d{6}$/.test(String(a.periodo || '')); });
  if (!ok.length || ok.length < (filas || []).filter(function (a) { return a.estado !== 'otro_doc'; }).length) return '';
  var ps = ok.map(function (a) { return String(a.periodo); }).sort(), f = function (p) { return p.slice(0, 4) + '-' + p.slice(4); };
  var per = ps[0] === ps[ps.length - 1] ? f(ps[0]) : f(ps[0]) + ' a ' + f(ps[ps.length - 1]);
  var a = ok[0], emp = BK_empresaPorRuc_(a.empresa_ruc);
  var banco = BK_BANCO_CORTO_[a.banco] || BK_nombreBanco_(a.banco);
  var mon = a.banco === 'NACION' ? 'Detracciones' : (a.moneda === 'USD' ? 'US$' : 'S');
  var cta = String(a.cuenta || '').replace(/\D/g, '').slice(-4);
  var ext = (String(actual || '').match(/\.[a-z0-9]{2,5}$/i) || ['.pdf'])[0].toLowerCase();
  var partes = [per, banco, mon].concat(cta ? [cta] : []).concat([emp ? emp.nombre : (a.empresa || a.empresa_ruc)]);
  return partes.join(' · ').replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180).replace(/[.\s]+$/, '') + ext;   // «S.A.C.» + «.pdf» sin doble punto
}

/** Plan: [{id, antes, despues}] para los archivos dados (ids) o para todos los ya ordenados (ids = null). */
function BK_renPlan_(ids, lista) {
  lista = lista || BK_listar_();
  var porId = {}, filas = {}, usados = {};
  lista.forEach(function (f) { porId[f.id] = f; usados[f.carpetaId + '|' + f.nombre.toLowerCase()] = f.id; });
  BK_arch_().forEach(function (a) { (filas[a.id] = filas[a.id] || []).push(a); });
  var quiero = ids ? ids.reduce(function (o, id) { o[id] = 1; return o; }, {}) : null, out = [];
  lista.forEach(function (f) {
    if ((quiero && !quiero[f.id]) || !filas[f.id] || f.ruta[0] === BK_.ENTRADA) return;   // en 📥 Entrada todavía no: primero se ordena
    if (filas[f.id].some(function (a) { return /^copia:/.test(String(a.mismo || '')); })) return;   // la copia repetida va a la papelera, no se renombra
    var n = BK_nombreNuevo_(filas[f.id], f.nombre);
    if (!n || n === f.nombre) return;
    var base = n.replace(/\.[^.]+$/, ''), ext = n.slice(base.length), k = 1;
    while (usados[f.carpetaId + '|' + n.toLowerCase()] && usados[f.carpetaId + '|' + n.toLowerCase()] !== f.id) n = base + ' (' + (++k) + ')' + ext;   // dos con el mismo nombre en la carpeta
    if (n === f.nombre) return;
    delete usados[f.carpetaId + '|' + f.nombre.toLowerCase()];
    usados[f.carpetaId + '|' + n.toLowerCase()] = f.id;
    out.push({ id: f.id, antes: f.nombre, despues: n });
  });
  return out;
}

/** Cambia los nombres en Drive, guarda el de antes (para deshacer) y pone al día la hoja (sin volver a leerlos). */
function BK_renHacer_(plan, como) {
  var hechos = [], fallas = 0, lote = como + ' ' + BK_ahora_() + ' ' + String(Date.now()).slice(-5), huella = {};
  plan.forEach(function (x) {
    try { var f = DriveApp.getFileById(x.id); f.setName(x.despues); hechos.push(x); huella[x.id] = BK_huella_(f); } catch (e) { fallas++; }
  });
  if (hechos.length) {
    var h = BK_hojaDatos_('_Nombres', BK_NCOLS_), c = BK_ahora_();
    h.getRange(h.getLastRow() + 1, 1, hechos.length, BK_NCOLS_.length).setNumberFormat('@')
      .setValues(hechos.map(function (x) { return [lote, c, x.id, x.antes, x.despues, '']; }));
    BK_renHoja_(hechos, huella);
    BK_log_('✏️ Renombrar' + (como === 'auto' ? ' (automático)' : ''), hechos.length + ' estado(s) de cuenta con nombre nuevo · ' +
      hechos.slice(0, 20).map(function (x) { return x.antes + ' → ' + x.despues; }).join(' · ').slice(0, 1500));
  }
  if (fallas) BK_log_('✏️ Renombrar', fallas + ' archivo(s) no se pudieron renombrar (¿no son suyos?): se quedan con su nombre');
  return { n: hechos.length, fallas: fallas };
}

/** En _Arch: el nombre nuevo (con su «· 1/3» si el PDF trae varios meses) y la huella al día (así no se vuelve a leer). */
function BK_renHoja_(hechos, huella) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), n = hA.getLastRow() - 1;
    if (n < 1) return;
    var I = {}; BK_ACOLS_.forEach(function (c, i) { I[c] = i; });
    var v = hA.getRange(2, 1, n, BK_ACOLS_.length).getValues(), por = {};
    hechos.forEach(function (x) { por[x.id] = x; });
    var no = v.map(function (r) {
      var x = por[r[I.id]], s = String(r[I.nombre]);
      if (!x) return [s];
      return [s.indexOf(x.antes) === 0 ? x.despues + s.slice(x.antes.length) : x.despues];
    });
    var hu = v.map(function (r) { return [huella[r[I.id]] && por[r[I.id]] ? huella[r[I.id]] : r[I.huella]]; });
    hA.getRange(2, I.nombre + 1, n, 1).setNumberFormat('@').setValues(no);
    hA.getRange(2, I.huella + 1, n, 1).setNumberFormat('@').setValues(hu);
  } finally { lock.releaseLock(); }
  BK_props_().setProperty('BK_SUCIO', '1');
}

/** Archivos que llegaron por primera vez (para renombrarlos solos cuando ya tengan empresa y estén en su carpeta). */
function BK_renNuevo_(id) {
  try {
    var p = BK_props_(), l = JSON.parse(p.getProperty('BK_REN_NUEVOS') || '[]');
    if (l.indexOf(id) < 0) l.push(id);
    p.setProperty('BK_REN_NUEVOS', JSON.stringify(l.slice(-400)));
  } catch (e) { /* no traba la lectura */ }
}

/** Solo (después de ordenar): lo que se acaba de mover + lo nuevo que ya está en su carpeta. Nunca traba el orden. */
function BK_renombrarAuto_(movidos) {
  try {
    if (!BK_si_(BK_cfg_().renombrar)) return null;
    var p = BK_props_(), nuevos = JSON.parse(p.getProperty('BK_REN_NUEVOS') || '[]');
    var ids = (movidos || []).concat(nuevos);
    if (!ids.length) return null;
    var lista = BK_listar_(), plan = BK_renPlan_(ids, lista), r = plan.length ? BK_renHacer_(plan, 'auto') : { n: 0, fallas: 0 };
    // se siguen esperando solo los que aún están en 📥 Entrada o sin empresa (máximo 400)
    var listos = {};
    var arch = BK_archPorId_(), enCarpeta = {};
    lista.forEach(function (f) { enCarpeta[f.id] = f.ruta[0] !== BK_.ENTRADA ? 1 : 0; });
    nuevos.forEach(function (id) { var a = arch[id]; if (!(id in enCarpeta) || (a && (a.estado === 'otro_doc' || a.estado === 'error')) || (enCarpeta[id] && a && a.empresa_ruc)) listos[id] = 1; });
    p.setProperty('BK_REN_NUEVOS', JSON.stringify(nuevos.filter(function (id) { return !listos[id]; })));
    return r;
  } catch (e) { BK_log_('⚠️ Renombrar', String(e.message || e).slice(0, 300)); return null; }
}

/** Menú: renombrar los ya ordenados (muestra la lista antes). */
function BK_menuRenombrar() {
  var ui = SpreadsheetApp.getUi();
  try {
    var plan = BK_renPlan_(null);
    if (!plan.length) { ui.alert('✏️ Todos los estados de cuenta ya tienen su nombre (o falta leerlos / ordenarlos).'); return; }
    var txt = plan.slice(0, 25).map(function (x) { return '• ' + x.antes + '\n     → ' + x.despues; }).join('\n') + (plan.length > 25 ? '\n… y ' + (plan.length - 25) + ' más' : '');
    if (ui.alert('✏️ Renombrar ' + plan.length + ' estado(s) de cuenta', txt + '\n\n¿Seguir? (se deshace con «↩️ Volver a los nombres de antes»)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    var r = BK_renHacer_(plan, 'menú');
    BK_vistaArchivos_(BK_arch_());
    ui.alert('✅ ' + r.n + ' renombrado(s)' + (r.fallas ? ' · ' + r.fallas + ' no se pudieron (se quedan como estaban)' : '') + '.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

/** Devuelve a cada archivo el nombre que tenía antes (todos los renombrados que no se deshicieron). Devuelve {n, fallas}. */
function BK_renDeshacer_() {
  var h = BK_ss_().getSheetByName('_Nombres');
  if (!h || h.getLastRow() < 2) return { n: 0, fallas: 0 };
  var n = h.getLastRow() - 1, v = h.getRange(2, 1, n, BK_NCOLS_.length).getValues(), ultimo = {}, primero = {}, huella = {}, fallas = 0;
  for (var i = n - 1; i >= 0; i--) {   // del último al primero: si se renombró dos veces, vuelve al primer nombre
    if (v[i][5]) continue;
    var id = String(v[i][2]);
    try {
      var f = DriveApp.getFileById(id);
      if (f.getName() === String(v[i][4])) { f.setName(String(v[i][3])); huella[id] = BK_huella_(f); }
      if (!(id in ultimo)) ultimo[id] = String(v[i][4]);
      primero[id] = String(v[i][3]);
      v[i][5] = BK_ahora_();
    } catch (e) { fallas++; }
  }
  var hechos = Object.keys(ultimo).map(function (id) { return { id: id, antes: ultimo[id], despues: primero[id] }; });
  if (hechos.length) BK_renHoja_(hechos, huella);   // en _Arch el nombre vuelve al de antes
  h.getRange(2, 6, n, 1).setNumberFormat('@').setValues(v.map(function (r) { return [r[5]]; }));
  BK_log_('↩️ Nombres de antes', hechos.length + ' archivo(s) con su nombre original' + (fallas ? ' · ' + fallas + ' ya no existen' : ''));
  return { n: hechos.length, fallas: fallas };
}

function BK_menuRenDeshacer() {
  var ui = SpreadsheetApp.getUi(), h = BK_ss_().getSheetByName('_Nombres');
  var k = h && h.getLastRow() > 1 ? h.getRange(2, 6, h.getLastRow() - 1, 1).getValues().filter(function (r) { return !r[0]; }).length : 0;
  if (!k) { ui.alert('No hay archivos renombrados para deshacer.'); return; }
  if (ui.alert('↩️ Volver a los nombres de antes', 'Se devuelve su nombre original a ' + k + ' cambio(s) de nombre y «renombrar» queda en NO (para que no se vuelvan a renombrar solos). ¿Seguir?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = BK_renDeshacer_();
  BK_cfgPoner_('renombrar', 'NO');
  BK_vistaArchivos_(BK_arch_());
  ui.alert('✅ ' + r.n + ' archivo(s) con su nombre de antes. Para volver a renombrar: ⚙️ Config → renombrar = SI y menú ✏️ Renombrar.');
}

/** {id: nombre original} para la nota de 📂 Archivos. */
function BK_renOriginales_() {
  var o = {};
  try {
    var h = BK_ss_().getSheetByName('_Nombres');
    if (!h || h.getLastRow() < 2) return o;
    h.getRange(2, 1, h.getLastRow() - 1, BK_NCOLS_.length).getValues().forEach(function (r) { if (!r[5] && !o[r[2]]) o[r[2]] = String(r[3]); });
  } catch (e) { /* sin nota */ }
  return o;
}
