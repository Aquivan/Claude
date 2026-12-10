/**
 * FuentesKontaflux.js — Cobranzas lee las compras y ventas de ⚡ Kontaflux (SOLO LECTURA).
 *
 * Kontaflux guarda un libro por empresa, año y libro en Drive:
 *   ⚡ Kontaflux / «Nombre (RUC)» / AAAA / Compras|Ventas / «📊 Compras AAAA · Empresa» (pestaña 🧾 Comprobantes)
 * Este archivo los encuentra y arma los MISMOS documentos que antes salían de las hojas antiguas
 * «Liquidacion IGV <RUC> - <año>» (descarga SIRE lenta), así el motor de Cobranzas, Telegram y el asistente
 * siguen igual.
 *
 * ⚙️ Config → «Fuente de compras y ventas» (fila 16):
 *   KONTAFLUX (por defecto) = SOLO los libros de Kontaflux (la descarga antigua ya no se usa para nada).
 *   MIXTO                   = Kontaflux y, lo que Kontaflux no tenga, de la Liquidacion IGV antigua (como era antes).
 *   ANTIGUO                 = solo las hojas «Liquidacion IGV». MIXTO y ANTIGUO sirven de deshacer.
 * Si no se pueden buscar los libros de Kontaflux (falla de Drive), por esa vez se usa la hoja antigua y queda
 * anotado en el registro: así no se traba nada.
 */

var KFX_RAIZ_ = '⚡ Kontaflux';
var KFX_RAIZ_VIEJA_ = '📒 Comprobantes SUNAT · Pro';   // nombre anterior de Kontaflux
var KFX_FILA_FUENTE_ = 16;

/** 'KONTAFLUX', 'MIXTO' o 'ANTIGUO' (⚙️ Config, fila 16). */
var KFX_FUENTE_LEIDA_ = '';   // lo leído en esta ejecución (no se relee ⚙️ Config por cada empresa)
function KFX_fuente_(cfg) {
  if (cfg && cfg.fuenteSire) return cfg.fuenteSire;
  if (!cfg && KFX_FUENTE_LEIDA_) return KFX_FUENTE_LEIDA_;
  var v = 'KONTAFLUX';
  try {
    var sh = ssPrincipal_().getSheetByName(HOJA.CONFIG);
    if (sh) v = String(sh.getRange(KFX_FILA_FUENTE_, 2).getValue() || 'KONTAFLUX');
  } catch (e) {}
  v = /^ANT|^SIRE|^LIQ/i.test(v.trim()) ? 'ANTIGUO' : /^MIX|^AMB|^COMPLE/i.test(v.trim()) ? 'MIXTO' : 'KONTAFLUX';
  if (cfg) cfg.fuenteSire = v;
  KFX_FUENTE_LEIDA_ = v;
  return v;
}

function KFX_raiz_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('KFX_RAIZ');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(KFX_RAIZ_);
  if (!it.hasNext()) it = DriveApp.getFoldersByName(KFX_RAIZ_VIEJA_);
  if (!it.hasNext()) return null;
  var r = it.next();
  p.setProperty('KFX_RAIZ', r.getId());
  return r;
}

/** Libros de Kontaflux de las empresas y años de ⚙️ Config → [{ruc, anio, id, actualizado, kf: 'compra'|'venta', empresa}]. */
function KFX_libros_(cfg) {
  var raiz = KFX_raiz_(), out = [];
  if (!raiz) return out;
  var ie = raiz.getFolders();
  while (ie.hasNext()) {
    var fe = ie.next(), m = fe.getName().match(/^(.*)\((\d{11})\)\s*$/);
    if (!m || cfg.grupo.indexOf(m[2]) < 0) continue;
    var ruc = m[2], empresa = m[1].trim(), ia = fe.getFolders();
    while (ia.hasNext()) {
      var fa = ia.next(), anio = parseInt(fa.getName(), 10);
      if (!/^\d{4}$/.test(fa.getName()) || cfg.anios.indexOf(anio) < 0) continue;
      ['compra', 'venta'].forEach(function (lib) {
        var pref = (lib === 'venta' ? '📊 Ventas ' : '📊 Compras ') + anio;
        var sub = KFX_hijo_(fa, lib === 'venta' ? 'Ventas' : 'Compras');
        var f = (sub && KFX_archivo_(sub, pref)) || KFX_archivo_(fa, pref);
        if (f) out.push({ ruc: ruc, anio: anio, id: f.getId(), actualizado: f.getLastUpdated().getTime(), kf: lib, empresa: empresa });
      });
    }
  }
  return out;
}

function KFX_hijo_(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : null;
}
function KFX_archivo_(carpeta, pref) {
  var it = carpeta.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed() && f.getName().indexOf(pref) === 0 && f.getMimeType() === MimeType.GOOGLE_SHEETS) return f;
  }
  return null;
}

/** Carpeta «Nombre (RUC)» de una empresa dentro de ⚡ Kontaflux (o null). */
function KFX_carpetaEmpresa_(ruc) {
  var raiz = KFX_raiz_();
  if (!raiz) return null;
  var it = raiz.searchFolders("title contains '(" + ruc + ")' and trashed = false");
  return it.hasNext() ? it.next() : null;
}

/** Libro «🧮 Liquidación IGV AAAA · Empresa» de Kontaflux (Spreadsheet) o null. */
function KFX_libroLiquidacion_(ruc, anio) {
  if (KFX_fuente_(null) === 'ANTIGUO') return null;
  try {
    var emp = KFX_carpetaEmpresa_(ruc), ia = emp ? emp.getFoldersByName(String(anio)) : null;
    if (!ia || !ia.hasNext()) return null;
    var f = KFX_archivo_(ia.next(), '🧮 Liquidación IGV ' + anio);
    return f ? SpreadsheetApp.open(f) : null;
  } catch (e) { console.warn('Kontaflux liquidación ' + anio + ': ' + e.message); return null; }
}

/** Junta lo de Kontaflux con las Liquidacion IGV antiguas. Primero van los libros de Kontaflux; la hoja antigua de la
 *  misma empresa y año queda como COMPLEMENTO: de ella solo se toman los documentos que Kontaflux no tiene
 *  (meses aún no descargados con Kontaflux). Así nada se pierde aunque se apague la descarga antigua. */
function KFX_mezclar_(cfg, antiguas) {
  if (KFX_fuente_(cfg) === 'ANTIGUO') return antiguas;
  var kf;
  try { kf = KFX_libros_(cfg); }
  catch (e) { console.warn('Kontaflux: no se pudo buscar los libros (' + e.message + '); se usa la Liquidacion IGV antigua'); return antiguas; }
  if (KFX_fuente_(cfg) === 'KONTAFLUX') return kf;   // solo Kontaflux: la hoja antigua no se lee
  var hay = {};
  kf.forEach(function (l) { hay[l.ruc + '|' + l.anio] = 1; });
  return kf.concat(antiguas.map(function (l) {
    if (hay[l.ruc + '|' + l.anio]) l.complemento = true;
    return l;
  }));
}

/** Tipo «01 · Factura» → '01'. */
function KFX_tipo_(t) {
  var m = String(t == null ? '' : t).match(/^\s*(\d{1,2})/);
  return m ? ('0' + m[1]).slice(-2) : '';
}

/** Documentos (mismo formato que leerDocumentosSire_) de un libro de Kontaflux. */
function KFX_documentos_(cfg, lq) {
  var ss = SpreadsheetApp.openById(lq.id), sh = ss.getSheetByName('🧾 Comprobantes'), docs = [];
  if (!sh || sh.getLastRow() < 2) return docs;
  var datos = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  var cab = datos[0].map(function (x) { return String(x).trim(); });
  var c = function (n) { return cab.indexOf(n); };
  var C = {
    fecha: c('Fecha'), tipo: c('Tipo'), sn: c('Serie-N°'), ruc: c('RUC'), nombre: c(lq.kf === 'venta' ? 'Cliente' : 'Proveedor'),
    mon: c('Mon.'), tc: c('T.C.'), total: c('Total'), prod: c('📦 Productos'), vence: c('Vence'), det: c('Detracción (bien)'),
    detMonto: c('Det. S/'), sire: c('📋 Registro SIRE'), mod: c('Clave modificado'), pdf: c('ID PDF')
  };
  if (C.nombre < 0) C.nombre = c('Proveedor') >= 0 ? c('Proveedor') : c('Cliente');
  if (C.sn < 0 || C.tipo < 0) throw new Error('el libro no tiene las columnas de Kontaflux');
  var propio = cfg.razonEmpresa[lq.ruc] || cfg.nombreEmpresa[lq.ruc] || lq.empresa || lq.ruc;
  for (var i = 1; i < datos.length; i++) {
    var r = datos[i], sn = String(r[C.sn] || '').trim(), k = sn.lastIndexOf('-');
    if (k <= 0) continue;
    var serie = sn.slice(0, k), numero = sn.slice(k + 1);
    if (!serie || numero === '') continue;
    var mod = C.mod >= 0 ? String(r[C.mod] || '').match(/^(\d+)-(\d{2})-(.+)-(\d+)$/) : null;
    var moneda = String(r[C.mon] || 'PEN').toUpperCase().trim() || 'PEN';
    var d = {
      car: '', tipo: KFX_tipo_(r[C.tipo]), serie: serie, numero: numero,
      fecha: aFecha_(r[C.fecha]), vence: C.vence >= 0 ? aFecha_(r[C.vence]) : null, moneda: moneda,
      total: aNumero_(r[C.total]), tc: moneda === 'PEN' ? 1 : (aNumero_(C.tc >= 0 ? r[C.tc] : 0) || 1),
      modTipo: mod ? mod[2] : '', modSerie: mod ? mod[3] : '', modNumero: mod ? mod[4] : '',
      producto: C.prod >= 0 ? String(r[C.prod] || '').replace(/\s*┃\s*/g, ' | ') : '',
      linkPdf: C.pdf >= 0 && r[C.pdf] ? 'https://drive.google.com/file/d/' + r[C.pdf] + '/view' : '',
      detraccionSire: C.det >= 0 && String(r[C.det] || '').trim() !== '',
      estadoSire: lq.kf === 'compra' && C.sire >= 0 ? textoRegistroSire_(r[C.sire]) : '',
      fuente: 'Kontaflux'
    };
    var otro = aRuc_(r[C.ruc]), otroNom = String(r[C.nombre] || '');
    if (lq.kf === 'venta') {
      d.emisorRuc = lq.ruc; d.emisorNombre = propio; d.receptorRuc = otro; d.receptorNombre = otroNom;
    } else {
      d.emisorRuc = otro; d.emisorNombre = otroNom; d.receptorRuc = lq.ruc; d.receptorNombre = propio;
    }
    docs.push(d);
  }
  return docs;
}
