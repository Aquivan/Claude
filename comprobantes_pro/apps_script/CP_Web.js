/**
 * ⚡ Kontaflux — CP_Web.js: pedidos al robot de GitHub (llave de un solo uso) y la aplicación web que lo atiende.
 *   pedido → qué empresas · inicio → permiso de Drive, carpeta y meses · token → permiso nuevo
 *   mes    → el robot dejó el «paquete» del mes en Drive: la hoja arma el libro · error / fin · claves (motor Apps Script)
 * Nada de lo que llega se escribe en GitHub: el robot solo ve cantidades.
 */

var CP_HORAS_LLAVE_ = 8;

function CP_urlWeb_() {
  if (!CP_DEPLOYMENT_ID_) throw new Error('La aplicación web de esta hoja aún no está publicada (workflow «Desplegar Kontaflux (hoja)»).');
  return 'https://script.google.com/macros/s/' + CP_DEPLOYMENT_ID_ + '/exec';
}

function CP_llaves_() {
  var l = CP_json_('CP_LLAVES', {}), ahora = Date.now(), cambio = false;
  Object.keys(l).forEach(function (k) { if (!l[k] || l[k].vence < ahora) { delete l[k]; cambio = true; } });
  if (cambio) CP_guardarJson_('CP_LLAVES', l);
  return l;
}

/** p: {rucs, periodos, opciones, modo} → lanza el robot de GitHub. */
function CP_pedirGithub_(p) {
  if (!p.rucs || !p.rucs.length) throw new Error('No hay empresas elegidas.');
  var llave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var l = CP_llaves_();
    l[llave] = { vence: Date.now() + CP_HORAS_LLAVE_ * 3600000, rucs: p.rucs, periodos: p.periodos, opciones: p.opciones || {}, modo: p.modo || 'descargar', t: CP_ahora_() };
    CP_guardarJson_('CP_LLAVES', l);
  } finally { lock.releaseLock(); }
  CP_gh_('/actions/workflows/' + CP_.WORKFLOW + '/dispatches', 'post', {
    ref: CP_.RAMA, inputs: { destino: CP_urlWeb_(), llave: llave, modo: p.modo || 'descargar', paralelo: String(CP_cfg_().paralelo || 24) } });
  var txt = (p.modo === 'claves' ? '🔑 claves' : '🚀 GitHub · ' + (p.periodos.length === 1 ? p.periodos[0] : p.periodos[0] + ' a ' + p.periodos[p.periodos.length - 1]));
  p.rucs.forEach(function (r) { CP_marcarEmp_(r, '⏳ ' + txt + ' · ' + CP_ahora_().slice(5, 16)); });
  CP_log_('Pedido a GitHub', p.rucs.length + ' empresa(s)', txt);
  return llave;
}

function CP_marcarEmp_(ruc, texto) {
  try { var e = CP_empresa_(ruc); if (e.fila) CP_hojaEmp_().getRange(e.fila, 6).setValue(texto); } catch (x) {}
}

/* ============================================================ aplicación web */

function doGet() { return ContentService.createTextOutput('⚡ Kontaflux: aplicación web activa.'); }

function doPost(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return salida({ ok: false, error: 'pedido ilegible' }); }
  if (d.accion === 'tarea') return salida(CP_tareaWeb_(d));   // puerta de tareas remotas (clave persistente, no llave de un solo uso)
  var pedido = CP_llaves_()[d.llave];
  if (!d.llave || !pedido) return salida({ ok: false, error: 'llave vencida o desconocida (pida la descarga desde la hoja)' });
  var ruc = String(d.ruc || '');
  if (d.accion !== 'pedido' && pedido.rucs.indexOf(ruc) < 0) return salida({ ok: false, error: 'empresa no incluida en el pedido' });
  try {
    if (d.accion === 'pedido') return salida({ ok: true, rucs: pedido.rucs, modo: pedido.modo });
    if (d.accion === 'token') return salida({ ok: true, drive: ScriptApp.getOAuthToken() });
    if (d.accion === 'inicio') {
      CP_marcarEmp_(ruc, '🚀 GitHub trabajando · ' + CP_ahora_().slice(5, 16));
      return salida({ ok: true, drive: ScriptApp.getOAuthToken(), c_empresa: CP_carpetaEmpresa_(ruc).getId(), periodos: pedido.periodos,
        opciones: CP_opcRobot_(pedido.opciones), empresa: CP_empresa_(ruc).nombre, validez: (pedido.opciones || {}).validar === false ? null : CP_json_('CP_VALIDEZ', null) });
    }
    if (d.accion === 'claves') {
      CP_guardarCred_(ruc, d.cred || {});
      CP_log_('🔑 Claves guardadas (desde GitHub)', CP_empresa_(ruc).nombre, 'para el motor Apps Script');
      CP_marcarEmp_(ruc, '🔑 claves recibidas · ' + CP_ahora_().slice(5, 16));
      try { CP_formatoEmp_(); } catch (x) {}
      return salida({ ok: true });
    }
    if (d.accion === 'mes') {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(240000)) return salida({ ok: false, ocupada: true });
      try {
        var paq = JSON.parse(DriveApp.getFileById(d.paquete).getBlob().getDataAsString('UTF-8'));
        var r = CP_escribirMes_(paq);
        CP_log_('🚀 GitHub · ' + (CP_lib_(paq.libro) === 'venta' ? 'ventas ' : 'compras ') + paq.periodo, CP_empresa_(ruc).nombre, r.texto + ' · ' + CP_resumenTxt_(d.resumen));
        return salida({ ok: true, texto: r.texto });
      } finally { lock.releaseLock(); }
    }
    if (d.accion === 'error') {
      CP_log_('❌ GitHub · ' + (CP_lib_(d.libro) === 'venta' ? 'ventas ' : 'compras ') + d.periodo, CP_empresa_(ruc).nombre, String(d.error || '').slice(0, 300));
      CP_estadoError_(ruc, d.periodo, String(d.error || '').slice(0, 200), d.libro);
      return salida({ ok: true });
    }
    if (d.accion === 'fin') {
      CP_marcarEmp_(ruc, (d.fallos ? '⚠️ terminó con ' + d.fallos + ' mes(es) con error' : '✅ listo') + ' · ' + CP_ahora_().slice(5, 16));
      var lk = LockService.getScriptLock();
      if (lk.tryLock(60000)) { try { try { CP_grpEmpresa_(ruc, pedido.periodos); } catch (x) { console.warn(x); } CP_panel_(); if (CP_ss_().getSheetByName(CP_.H_CONS)) CP_consolidado_(); } catch (x) { console.warn(x); } finally { lk.releaseLock(); } }
      return salida({ ok: true });
    }
    return salida({ ok: false, error: 'acción desconocida' });
  } catch (x) {
    console.error(x);
    return salida({ ok: false, error: String(x && x.message || x).slice(0, 300) });
  }
}

/* ============================================================ puerta de tareas remotas
 * Permite ejecutar tareas de MANTENIMIENTO (no SUNAT, no borrar, no mover) desde fuera, sin la hoja
 * abierta. Se cierra con una clave persistente: el repositorio público guarda SOLO su huella SHA-256
 * (CP_TAREA_SHA_, la escribe el workflow desde el secret CP_TAREA_CLAVE); la clave en sí nunca va al repo.
 * Solo corre tareas de una lista fija (whitelist). */
function CP_sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function CP_tareaAuth_(clave) {
  if (typeof CP_TAREA_SHA_ === 'undefined' || !CP_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return CP_sha256hex_(clave) === String(CP_TAREA_SHA_);
}

/** La lista fija de tareas: la usan la puerta remota (con clave) y el menú 🔧 de la hoja (sin clave).
 *  [clave, qué hace, (pregunta para un dato), (nombre del dato)] */
var CP_TAREAS_ = [
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['guias_prueba', '🚚 Probar el menú Guías SUNAT: pide al robot los últimos 15 días de todas las empresas'],
  ['liq_armar', '🧮 Armar liquidaciones con lo ya descargado (todas las empresas)', '¿De qué año? (ej.: 2026)', 'anio'],
  ['liq_diag', '🩺 Diagnóstico de la liquidación (solo mira, no cambia nada)', '¿De qué año? (ej.: 2026)', 'anio'],
  ['consolidado', '🧮 Consolidado IGV (actualizar): vuelve a leer la liquidación de cada empresa del año', '¿Qué año? (ej.: 2026)', 'anio'],
  ['buscar_ajustes', '🔎 Buscar ajustes posteriores (compras): solo baja los meses que los tengan', '¿Qué año o meses? (ej.: 2026 o 202601-202606)', 'anio'],
  ['descargar_mes', '⬇️ Descargar un mes o un rango con GitHub (empresas activas, con validez)', '¿Qué mes? (ej.: 202611 o 202601-202606; vacío = mes anterior)', 'anio'],
  ['grupo', '🗂️ Poner al día Compras · Grupo y Ventas · Grupo (solo lee los libros)'],
  ['grupo_diag', '🔧 Diagnóstico de la tabla de Compras · Grupo (solo números)'],
  ['retencion', '🧾 Retención 3%: padrones SUNAT, columna en los libros y resumen del grupo', '¿De qué año? (ej.: 2026)', 'anio'],
  ['fotos_sire', '🟡 Traer UNA VEZ a Kontaflux las fotos de la propuesta de compras que guardó la descarga SIRE antigua (para las «No anotadas»)', '¿De qué año? (ej.: 2026)', 'anio'],
  ['cre_drive', '🔒 Comparar CRE recibidos: Drive vs. GitHub (solo cuenta, por número de empresa)', '¿De qué año? (ej.: 2026)', 'anio'],
  ['paquete_ver', '🔎 Revisar el paquete de compras de un mes: monedas, tipo de cambio e IGV (solo mira, no cambia nada)', '¿Qué mes? (ej.: 202608; empresa con «idx»)', 'anio'],
  ['sire_comparar', '🗂️ Comparar los archivos del SIRE guardados en «_sire» (compras; solo mira, no cambia nada)', '¿Qué mes o año? (ej.: 202608 o 2026; empresa con «idx»)', 'anio'],
  ['sire_consolidado', '🧾 Ajustes posteriores de un mes (compras): ¿el registro que usa la liquidación ya trae el ajuste? y cuánto cambia el IGV (solo mira)', '¿Qué mes? (ej.: 202604)', 'anio'],
  ['sire_ajustes', '🔎 Revisar en los archivos del SIRE de un mes (compras) qué se agregó o cambió entre la propuesta y el aceptado, y el «Est. Comp.» (solo mira)', '¿Qué mes? (ej.: 202604)', 'anio'],
  ['liq_desglose', '🔬 Desglosar las compras de un mes de la liquidación: gravado, no gravado, ISC, otros tributos (solo mira; montos al 🩺 Registro)', '¿Qué mes? (ej.: 202603)', 'anio'],
  ['liq_cuadrar', '⚖️ Cuadrar un mes de compras: libro (y Compras · Grupo) contra la liquidación, factura por factura (solo mira)', '¿Qué mes? (ej.: 202611; empresa con «idx»)', 'anio'],
  ['fechas_sin_hora', '📅 Quitar la hora a las fechas de los libros (Fecha y Vence) para que los filtros por fecha incluyan el último día', '¿De qué año? (ej.: 2026; empresa con «idx», vacío = todas)', 'anio'],
  ['archivos_repetidos', '📎 Contar XML, JSON y PDF con el mismo nombre repetido en las carpetas de cada mes (solo cuenta, no borra)', '¿De qué año? (ej.: 2026; empresa con «idx», vacío = todas)', 'anio'],
  ['sire_limpiar', '🧹 Copias «(hasta …)» de «_sire» que sobran (todas sus facturas están en el archivo vigente). Solo cuenta; con «correr = borrar» las manda a la papelera', '¿Qué mes o año? (ej.: 202612 o 2026; empresa con «idx», vacío = todas)', 'anio']
];

/** Corre una tarea de la lista (quien llama ya revisó la clave o es el menú de la hoja). */
/** Huella corta (no el correo: los registros de GitHub son públicos) para comparar cuentas entre proyectos. */
function CP_huellaTexto_(t) {
  if (!t) return '';
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'cta|' + String(t).toLowerCase()).slice(0, 4)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function CP_huellaCuenta_() { try { return CP_huellaTexto_(Session.getEffectiveUser().getEmail()); } catch (e) { return '?'; } }

function CP_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'kontaflux', hoja: (typeof CP_HOJA_ID_ !== 'undefined' && CP_HOJA_ID_) ? 'configurada' : 'falta', v: 2,   // sin el ID: los registros de GitHub son públicos
    puerta: (typeof CP_TAREA_SHA_ !== 'undefined' && CP_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)', cuenta: CP_huellaCuenta_(),
    raiz: (function () { try { var r = CP_raiz_(); return { duenio: CP_huellaTexto_(r.getOwner() ? r.getOwner().getEmail() : ''), compartida: r.getSharingAccess() + '' }; } catch (e) { return String(e.message).slice(0, 80); } })() };
  if (t === 'guias_prueba') { var hg = new Date(); CP_grePedir_({ empresa: 'todas', desde: CP_greFecha_(new Date(hg.getTime() - 14 * 864e5)), hasta: CP_greFecha_(hg), modo: 'dias' }); return { ok: true, pedido: 'guías últimos 15 días (todas)' }; }
  if (t === 'sire_consolidado') return CP_tareaSireConsolidado_(d);
  if (t === 'sire_ajustes') return CP_tareaSireAjustes_(d);
  if (t === 'liq_desglose') return CP_tareaLiqDesglose_(d);
  if (t === 'liq_armar') { var r = CP_liqArmarHeadless(d.anio); try { CP_log_('🧮 Tarea', 'liquidación', 'armar ' + r.anio + ' · pendientes ' + r.pendientes); } catch (x) {} return { ok: true, res: r }; }
  if (t === 'liq_diag') return { ok: true, res: CP_liqDiag_(d) };
  if (t === 'descargar_mes') return CP_tareaDescargarMes_(d);
  if (t === 'consolidado') {
    var hc = CP_ss_().getSheetByName(CP_.H_CONS), an2 = String(d.anio || '').replace(/\D/g, '');
    if (hc && an2.length === 4) hc.getRange(CP_consPos_().anio).setValue(an2);
    return { ok: true, liquidaciones: CP_menuConsolidado() };
  }
  if (t === 'buscar_ajustes') {   // 🔎 año entero → enero a diciembre (sin pasar del mes anterior)
    var dx = {}; Object.keys(d || {}).forEach(function (k) { dx[k] = d[k]; });
    var an = String(dx.anio || '').replace(/\D/g, '');
    if (an.length === 4) { var hasta = CP_mesAtras_(1); dx.anio = an + '01-' + (hasta.slice(0, 4) === an ? hasta : an + '12'); }
    dx.soloAjustes = true;
    return CP_tareaDescargarMes_(dx);
  }
  if (t === 'duplicados') return CP_tareaDuplicados_(d);
  if (t === 'sire_comparar') return CP_tareaSireComparar_(d);
  if (t === 'sire_limpiar') return CP_tareaSireLimpiar_(d);
  if (t === 'liq_cuadrar') return CP_tareaLiqCuadrar_(d);
  if (t === 'fechas_sin_hora') return CP_tareaFechasSinHora_(d);
  if (t === 'archivos_repetidos') return CP_tareaArchivosRepetidos_(d);
  if (t === 'paquete_ver') return CP_tareaPaqueteVer_(d);
  if (t === 'auto_ver' || t === 'auto_encender' || t === 'auto_apagar' || t === 'diario_respaldo') return CP_tareaAuto_(t, d);
  if (t === 'retencion') return CP_tareaRetencion_(d);
  if (t === 'fotos_sire') return CP_tareaFotosSire_(d);
  if (t === 'cre_drive') {   // 🔒 prueba: lo que el robot guardó en Drive da lo mismo que lo de GitHub
    var an = parseInt(d.anio, 10) || new Date().getFullYear(), filas = [];
    CP_empresas_().forEach(function (e, i) {
      var dr = { n: 0, s: 0, meses: 0 }, gh = { n: 0, s: 0, meses: 0 };
      for (var m = 1; m <= 12; m++) {
        var ruta = e.ruc + '/' + an + '/' + ('0' + m).slice(-2) + '/cre.csv', tx = CP_rtnDrive_(e.ruc, ruta), tg = null;
        try { var j = CP_gh_('/contents/retenciones/datos/' + ruta + '?ref=' + encodeURIComponent(CP_.RAMA)); if (j && j.content) tg = Utilities.newBlob(Utilities.base64Decode(String(j.content).replace(/\n/g, ''))).getDataAsString('UTF-8'); } catch (x) {}
        [[tx, dr], [tg, gh]].forEach(function (par) {
          if (par[0] == null) return;
          par[1].meses++;
          var v = Utilities.parseCsv(String(par[0]).replace(/^\uFEFF/, '')), h = (v[0] || []).map(function (x) { return String(x).trim().toLowerCase(); });
          v.slice(1).forEach(function (f) { if (String(f[h.indexOf('tipo')] || '').toLowerCase() !== 'recibido') return; par[1].n++; par[1].s += Number(String(f[h.indexOf('importe_retenido')] || '0').replace(/,/g, '')) || 0; });
        });
      }
      filas.push('Empresa ' + (i + 1) + ': Drive ' + dr.meses + ' meses · ' + dr.n + ' CRE · S/ ' + dr.s.toFixed(2) + ' | GitHub ' + gh.meses + ' meses · ' + gh.n + ' CRE · S/ ' + gh.s.toFixed(2) + (dr.n === gh.n && Math.abs(dr.s - gh.s) < 0.01 ? ' ✅ iguales' : ' ⚠️ distinto'));
    });
    return { ok: true, anio: an, empresas: filas };
  }
  if (t === 'grupo_diag') {   // solo números: por qué la tabla del grupo podría quedar sin fórmula
    var hv = CP_ss_().getSheetByName(CP_GRP_.compra.vista), a7 = hv.getRange('A7'), out = {};
    out.merge = a7.isPartOfMerge(); out.merges7 = hv.getRange(7, 1, 1, hv.getMaxColumns()).getMergedRanges().length;
    out.filtro = !!hv.getFilter(); out.protec = hv.getProtections(SpreadsheetApp.ProtectionType.RANGE).length + hv.getProtections(SpreadsheetApp.ProtectionType.SHEET).length;
    out.filas = hv.getMaxRows(); out.cols = hv.getMaxColumns(); out.celdas = CP_ss_().getSheets().reduce(function (n, x) { return n + x.getMaxRows() * x.getMaxColumns(); }, 0);
    out.antes = String(a7.getFormula()).length; out.valorAntes = String(a7.getValue()).length;
    hv.getRange('AD2').setFormula('=1+1'); SpreadsheetApp.flush(); out.prueba = String(hv.getRange('AD2').getFormula()); hv.getRange('AD2').clearContent();
    a7.setFormula('=1+2'); SpreadsheetApp.flush(); out.pruebaA7 = String(a7.getFormula()); out.vA7 = String(a7.getValue());
    try { CP_grpVarias_(hv, CP_GRP_.compra.datos + '!', CP_empresas_(false).map(function (e) { return e.nombre; })); } catch (e) { out.err = e.message; }
    SpreadsheetApp.flush(); out.despues = String(a7.getFormula()).length; out.diag = CP_GRP_ERR_;
    return { ok: true, diag: out };
  }
  if (t === 'grupo') {
    var t0 = Date.now(), r1 = CP_grpActualizar_('compra', null, null, t0), r2 = CP_grpActualizar_('venta', null, null, t0), ss = CP_ss_();
    var chk = function (lib) { var h = ss.getSheetByName(CP_GRP_[lib].vista); return h ? { varias: String(h.getRange('A7').getFormula()).indexOf('Varias') > 0,
      casillas: h.getRange(5, 1, 1, 24).getValues()[0].filter(function (v) { return v === true || v === false; }).length,
      periodoNoTexto: h.getRange(7, 2, Math.max(1, h.getLastRow() - 6), 1).getValues().filter(function (v) { return v[0] !== '' && !/^\d{4}-\d{2}$/.test(String(v[0])); }).length,
      productos: h.getRange(6, 8).getValue() === '📦 Productos', a7: String(h.getRange('A7').getFormula()).length, s7: String(h.getRange('S7').getFormula()).length, r7: String(h.getRange('R7').getFormula()).length, nota: String(h.getRange('A1').getNote() || '').charAt(0), err: CP_GRP_ERR_, filas: h.getRange(7, 1, Math.max(1, h.getLastRow() - 6), 1).getValues().filter(function (v) { return v[0] !== ''; }).length, v7: (function (x) { x = String(x); return x === '' ? 'vacío' : x.charAt(0) === '#' ? x.slice(0, 8) : /^Sin comprobantes/.test(x) ? 'sin' : 'dato'; })(h.getRange('A7').getValue()), conProductos: h.getRange(7, 8, Math.max(1, h.getLastRow() - 6), 1).getValues().filter(function (v) { return v[0] !== ''; }).length } : null; };
    try { CP_log_('🔧 Tarea', 'grupo', 'compras ' + r1.filas + ' · ventas ' + r2.filas); } catch (x) {}
    return { ok: true, compras: r1.filas, ventas: r2.filas, completo: r1.completo && r2.completo, vistaCompras: chk('compra'), vistaVentas: chk('venta'), detCompras: r1.det, detVentas: r2.det };
  }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Tarea «descargar_mes»: pide a GitHub un mes (aaaamm) de las empresas activas, con las opciones guardadas y la
 *  validez encendida. d.idx (opcional) = número de la empresa en la lista de activas, para pedir solo una. */
/**
 * ⬇️ Descargar por GitHub. anio = «aaaamm» o «aaaamm-aaaamm» (rango; vacío = mes anterior).
 * idx = vacío (todas las activas) · número de fila de la empresa (1, 2…) · o los 4 últimos dígitos del RUC, varios con coma
 * (así lo pide el bot de Telegram/WhatsApp sin poner el RUC completo en GitHub, cuyos registros son públicos).
 */
function CP_tareaDescargarMes_(d) {
  var txt = String((d && d.anio) || '').replace(/[^\d-]/g, ''), m = txt.match(/^(\d{6})(?:-(\d{6}))?$/);
  var de = m ? m[1] : CP_mesAtras_(1), a = m && m[2] ? m[2] : de;
  var ok = function (p) { return /^20\d{2}(0[1-9]|1[0-2])$/.test(p); };
  if (!ok(de) || !ok(a)) return { ok: false, error: 'mes no válido (use aaaamm o aaaamm-aaaamm, ej.: 202611)' };
  if (a < de) { var t = de; de = a; a = t; }
  var pers = [];
  for (var p = de; p <= a && pers.length < 24; ) {
    pers.push(p);
    var y = +p.slice(0, 4), mm = +p.slice(4) + 1;
    if (mm > 12) { mm = 1; y++; }
    p = y + ('0' + mm).slice(-2);
  }
  var emp = CP_empresas_(true), sel = String((d && d.idx) || '').trim();
  if (sel) {
    var partes = sel.split(/\s*,\s*/).filter(String), elegidas = [];
    partes.forEach(function (x) {
      var e = /^\d{1,2}$/.test(x) ? emp[+x - 1] : /^\d{4}$/.test(x) ? emp.filter(function (z) { return z.ruc.slice(-4) === x; })[0] : null;
      if (e && elegidas.indexOf(e) < 0) elegidas.push(e);
    });
    emp = elegidas;
  }
  if (!emp.length) return { ok: false, error: 'no hay empresas activas' + (sel ? ' con ese número' : '') };
  var c = CP_cfg_();
  var msg = CP_lanzar_({ rucs: emp.map(function (e) { return e.ruc; }), periodos: pers, motor: 'github',
    opciones: { xml: c.xml, json: c.json, pdf: c.pdf, validar: true, libros: d && d.soloAjustes ? ['compra'] : c.libros, solo_ajustes: !!(d && d.soloAjustes) } });
  try { CP_log_('🔧 Tarea', d && d.soloAjustes ? 'buscar ajustes' : 'descargar', pers[0] + (pers.length > 1 ? '–' + pers[pers.length - 1] : '') + ' · ' + emp.length + ' empresa(s)'); } catch (x) {}
  return { ok: msg.indexOf('❌') !== 0, periodo: pers[0], hasta: pers[pers.length - 1], meses: pers.length, empresas: emp.length, res: msg.split('\n')[0] };
}

/** 🧾 Padrones al día, libros rehechos (columna de retención) y pestaña «🧾 Retención 3%». Por tiempo: lo que falte sigue en otra vuelta. */
function CP_tareaRetencion_(d) {
  var anio = String((d && d.anio) || new Date().getFullYear()).replace(/\D/g, '').slice(0, 4), t0 = Date.now();
  // los padrones se bajan de nuevo solo si tienen más de 6 horas (cada vuelta de la tarea no los repite)
  var fp = Number(CP_prop_('CP_RTN_PAD_FECHA') || 0);
  var pad = (Date.now() - fp > 6 * 3600e3) ? CP_rtnPadronActualizar_() : 'Padrones SUNAT al ' + Utilities.formatDate(new Date(fp), CP_.ZONA, 'yyyy-MM-dd HH:mm') + ' (ya al día)';
  var hechos = 0, faltan = 0, err = [];
  var hecho = CP_json_('CP_RTN_HECHOS_' + anio, {});
  CP_empresas_(false).forEach(function (e) {
    ['compra', 'venta'].forEach(function (lib) {
      var k = e.ruc + lib;
      if (hecho[k] && Date.now() - hecho[k] < 6 * 3600e3) return;
      if (Date.now() - t0 > 240000) { faltan++; return; }
      try { if (CP_rehacerLibro_(e.ruc, anio, lib)) hechos++; hecho[k] = Date.now(); } catch (x) { err.push(String(x.message).slice(0, 80)); }
    });
  });
  CP_guardarJson_('CP_RTN_HECHOS_' + anio, hecho);
  var r = faltan ? null : CP_rtnResumen_(anio);
  try { CP_log_('🧾 Tarea', 'retención', anio + ' · libros ' + hechos + (faltan ? ' · faltan ' + faltan : '')); } catch (x) {}
  return { ok: !err.length, padrones: pad.replace(/\d{11}/g, '…'), libros: hechos, faltan: faltan, errores: err.slice(0, 3), resumen: r };
}

/** Entrada de la puerta remota: revisa la clave y corre la tarea. Devuelve {ok, ...}. */
function CP_tareaWeb_(d) {
  if (!CP_tareaAuth_(d.clave)) return { ok: false, error: 'no autorizado' };
  try { return CP_tareaCorrer_(d); } catch (x) { return { ok: false, error: String(x && x.message || x).slice(0, 300) }; }
}

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja (sin clave). */
function CP_menuTareas() {
  var ui = SpreadsheetApp.getUi(), lista = CP_TAREAS_;
  var r = ui.prompt('🔧 Tareas de mantenimiento · Kontaflux',
    lista.map(function (y, i) { return (i + 1) + '. ' + y[1]; }).join('\n') + '\n\nEscriba el número (vacío = 1):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var n = parseInt(r.getResponseText(), 10) || 1;
  if (n < 1 || n > lista.length) { ui.alert('Ese número no está en la lista.'); return; }
  var x = lista[n - 1], d = { tarea: x[0] };
  if (x[2]) {
    var r2 = ui.prompt('🔧 ' + x[1], x[2], ui.ButtonSet.OK_CANCEL);
    if (r2.getSelectedButton() !== ui.Button.OK) return;
    d[x[3]] = String(r2.getResponseText() || '').trim() || (x[0] === 'descargar_mes' ? CP_mesAtras_(1) : String(CP_anioPanel_()));
  }
  var res;
  try { res = CP_tareaCorrer_(d); } catch (e) { res = { ok: false, error: String(e && e.message || e).slice(0, 300) }; }
  var cuerpo = res && (res.res || res) || {};
  var lineas = typeof cuerpo !== 'object' ? [String(cuerpo)] : Object.keys(cuerpo).filter(function (k) { return k !== 'ok'; }).map(function (k) {
    var v = cuerpo[k]; return '• ' + k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v);
  });
  ui.alert('🔧 Tareas de mantenimiento · Kontaflux', (res && res.ok ? '✅ Listo: ' : '❌ No se pudo: ') + x[1] + '\n\n' + lineas.join('\n').slice(0, 1500), ui.ButtonSet.OK);
}

/** Diagnóstico de la liquidación (sin nombres ni RUC, para no dejar datos de clientes en los registros).
 *  Sin idx: recorre todas las empresas y devuelve, por empresa (por número), cuántos meses y comprobantes
 *  ve en Drive y cuántas filas tiene _Datos. Con idx (+ correr=1): corre un mes real de esa empresa y
 *  devuelve el error exacto (con stack) y las filas de _Datos antes/después. */
function CP_liqDiag_(d) {
  var anio = String(d.anio || '').replace(/\D/g, '') || String(new Date().getFullYear());
  var emps = CP_empresas_(false), idx = d.idx ? parseInt(d.idx, 10) : 0;
  var out = { anio: anio, n: emps.length, filas: [] }, primer = null;
  var rango = idx ? [idx - 1] : emps.map(function (_, i) { return i; });
  rango.forEach(function (i) {
    var emp = emps[i]; if (!emp) return;
    var ruc = emp.ruc, row = { i: i + 1 };
    ['compra', 'venta'].forEach(function (lib) {
      var meses = 0, comp = 0, cl = null;
      try {
        cl = CP_carpetaLibro_(ruc, anio, lib, false);
        if (cl) {
          var it = cl.getFolders();
          while (it.hasNext()) {
            var mf = it.next(); if (!/^\d\d · /.test(mf.getName())) continue; meses++;
            var dd = mf.getFoldersByName('_datos');
            if (dd.hasNext()) {
              var ff = dd.next().getFilesByName('_paquete.json');
              if (ff.hasNext()) { var paq = JSON.parse(ff.next().getBlob().getDataAsString('UTF-8')); var c = (paq.comprobantes || []).length; comp += c; if (idx && !primer && c) primer = { paq: paq, lib: lib, ruc: ruc }; }
            }
          }
        }
      } catch (e) { row[lib + 'Err'] = String(e && e.message || e).slice(0, 120); }
      row[lib[0] + 'm'] = meses; row[lib[0] + 'c'] = comp; row[lib[0] + 'cl'] = !!cl;
    });
    try { var lb = CP_liqLibro_(ruc, anio, false); var hd = lb && lb.getSheetByName(CP_LIQ_H_.DAT); row.dat = hd ? hd.getLastRow() - 1 : (lb ? 'noDAT' : 'noFile'); }
    catch (e) { row.datErr = String(e && e.message || e).slice(0, 120); }
    out.filas.push(row);
  });
  if (idx && String(d.correr) === '1' && primer) {
    try { primer.paq.libro = primer.paq.libro || primer.lib; primer.paq.ruc = primer.paq.ruc || primer.ruc; CP_liqMes_(primer.paq); out.corrio = 'ok ' + primer.paq.periodo; }
    catch (e) { out.corrio = 'ERR: ' + String((e && e.stack) || (e && e.message) || e).slice(0, 600); }
    try { var lb3 = CP_liqLibro_(primer.ruc, anio, false); var hd3 = lb3 && lb3.getSheetByName(CP_LIQ_H_.DAT); out.datDespues = hd3 ? hd3.getLastRow() - 1 : 'noDAT'; } catch (e) {}
  }
  return out;
}

function CP_resumenTxt_(s) {
  if (!s) return '';
  return 'XML nuevos ' + (s.xml || 0) + ' · PDF ' + (s.pdf || 0) + ' · ya estaban ' + (s.ya || 0) + (s.sin_xml ? ' · sin XML en SUNAT ' + s.sin_xml : '') +
    (s.errores ? ' · errores ' + s.errores : '') + ' · validados ' + (s.validados || 0);
}

/** Opciones que viajan al robot: las del pedido + las generales (🗂️ versiones del SIRE). */
function CP_opcRobot_(op) {
  var o = {}, c = CP_cfg_();
  Object.keys(op || {}).forEach(function (k) { o[k] = op[k]; });
  o.sire_versiones = c.sireVersiones !== false;
  o.no_anotados = c.noAnotados !== false;
  o.sire_limpiar = c.sireLimpiar !== false;
  o.sire_ajustes = c.sireAjustes !== false;
  return o;
}

/**
 * 🟡 Se usa UNA sola vez: copia a «_sire» de cada mes (compras) las fotos de la propuesta que guardó la descarga SIRE antigua
 * en el repositorio (sire/<RUC>/historico/<AAAAMM>/Propuesta_compra.zip), con el nombre «Propuesta compras AAAAMM (foto descarga
 * antigua).zip». Desde ahí el robot de Kontaflux las junta con sus propias propuestas guardadas. Lo que ya está no se repite.
 */
function CP_tareaFotosSire_(d) {
  var anio = String((d && d.anio) || new Date().getFullYear()).replace(/\D/g, '').slice(0, 4), out = [], total = 0;
  var rama = 'claude/python-codes-izve18';
  CP_empresas_(true).forEach(function (e, i) {
    var n = 0, err = '';
    try {
      var emp = CP_carpetaEmpresa_(e.ruc), ia = emp.getFoldersByName(anio);
      var cA = ia.hasNext() ? ia.next() : emp.createFolder(anio);
      var ic = cA.getFoldersByName('Compras'), base = ic.hasNext() ? ic.next() : cA;
      for (var m = 1; m <= 12; m++) {
        var per = anio + ('0' + m).slice(-2);
        var r = UrlFetchApp.fetch('https://raw.githubusercontent.com/Aquivan/Claude/' + rama + '/sire/' + e.ruc + '/historico/' + per + '/Propuesta_compra.zip', { muteHttpExceptions: true });
        if (r.getResponseCode() !== 200) continue;
        var nm = ('0' + m).slice(-2) + ' · ' + CP_.MESES[m], im = base.getFoldersByName(nm), cM = im.hasNext() ? im.next() : base.createFolder(nm);
        var is = cM.getFoldersByName('_sire'), cS = is.hasNext() ? is.next() : cM.createFolder('_sire');
        var nombre = 'Propuesta compras ' + per + ' (foto descarga antigua).zip';
        if (cS.getFilesByName(nombre).hasNext()) continue;
        cS.createFile(r.getBlob().setName(nombre).setContentType('application/zip'));
        n++;
      }
    } catch (x) { err = String(x.message || x).slice(0, 100); }
    total += n;
    out.push({ empresa: i + 1, fotos_copiadas: n, error: err || undefined });
  });
  try { CP_log_('🟡 Tarea', 'fotos SIRE', anio + ': ' + total + ' foto(s) copiada(s)'); } catch (z) {}
  return { ok: true, anio: anio, total: total, empresas: out };
}

/** 🔎 Tarea «duplicados» (solo lee): config. del automático y comprobantes repetidos en los libros del año. */
function CP_tareaDuplicados_(d) {
  var an = parseInt(d && d.anio, 10) || new Date().getFullYear(), c = CP_cfg_(), out = [];
  var trig = ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === 'CP_diario'; }).length;
  CP_empresas_(true).forEach(function (e, i) {
    ['compra', 'venta'].forEach(function (lib) {
      var libro = CP_libro_(e.ruc, an, false, lib), h = libro ? libro.getSheetByName('🧾 Comprobantes') : null;
      if (!h) return;
      var filas = CP_leer_(h, CP_COLS_.length), cnt = {}, acept = {}, rep = 0, noAnoAcept = 0, noAno = 0, ejemplos = [];
      filas.forEach(function (f) {
        var k = String(f[CP_C_['Clave']]), est = String(f[CP_C_['📋 Registro SIRE']]);
        cnt[k] = (cnt[k] || 0) + 1;
        if (/No anotado/.test(est)) noAno++; else acept[k] = 1;
      });
      Object.keys(cnt).forEach(function (k) { if (cnt[k] > 1) { rep += cnt[k] - 1; if (ejemplos.length < 3) ejemplos.push(k.replace(/\d{11}/g, '#RUC') + ' ×' + cnt[k]); } });
      filas.forEach(function (f) { var k = String(f[CP_C_['Clave']]); if (/No anotado/.test(String(f[CP_C_['📋 Registro SIRE']])) && acept[k]) noAnoAcept++; });
      out.push('Empresa ' + (i + 1) + ' ' + lib + 's: ' + filas.length + ' filas · repetidas ' + rep + (ejemplos.length ? ' (' + ejemplos.join(', ') + ')' : '') +
        ' · no anotadas ' + noAno + ' (de ellas ya aceptadas en otra fila: ' + noAnoAcept + ')');
    });
  });
  return { ok: true, anio: an, automatico: { encendido: c.auto, hora: c.autoHora, mesAnteriorHastaDia: c.autoGracia, repasos: c.autoRepaso, motor: c.motor, disparadores: trig }, libros: out };
}

/** ⏰ Tareas del automático: ver (qué baja hoy y los próximos días) · encender · apagar · diario_respaldo (lo corre
 *  GitHub cada día por si el disparador de la hoja no corrió: si hoy ya corrió o está apagado, no hace nada). */
function CP_tareaAuto_(t, d) {
  // auto_encender: «anio» = hora (0-23), opcional
  if (t === 'auto_encender') { var hh = parseInt(d && d.anio, 10); CP_guardarCfg_(hh >= 0 && hh <= 23 ? { auto: true, autoHora: hh } : { auto: true }); CP_programarAuto_(true); CP_log_('⏰ Automático', 'encendido', 'desde GitHub'); }
  if (t === 'auto_apagar') { CP_guardarCfg_({ auto: false }); CP_programarAuto_(false); CP_log_('⏰ Automático', 'apagado', 'desde GitHub'); }
  var c = CP_cfg_();
  if (t === 'diario_respaldo') {
    if (!c.auto) return { ok: true, res: 'automático apagado: nada que hacer' };
    if (CP_prop_('CP_DIARIO_ULT') === CP_hoy_()) return { ok: true, res: 'hoy ya corrió desde la hoja' };
    CP_diario(); return { ok: true, res: 'no había corrido hoy: lanzado ' + CP_periodosAuto_(new Date(), c).periodos.join(' + ') };
  }
  var prox = [];
  for (var i = 0; i < 40; i++) {
    var f = new Date(Date.now() + i * 864e5), pa = CP_periodosAuto_(f, c);
    if (pa.periodos.length > 1) prox.push(Utilities.formatDate(f, CP_.ZONA, 'dd/MM') + ' (' + pa.periodos[0] + ')');
  }
  return { ok: true, encendido: c.auto, hora: c.autoHora, disparadores: ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === 'CP_diario'; }).length,
    ultimaVez: CP_prop_('CP_DIARIO_ULT') || 'nunca', hoy: CP_periodosAuto_(new Date(), c), diasConMesAnterior40: prox.join(', ') };
}


/* ============================================================ 🗂️ comparar archivos del SIRE (solo lee) */

/** Filas de un archivo del SIRE guardado en Drive (ZIP o TXT) → {cab: bool, ncol, filas: [{k, igv, fe}]}. */
function CP_sireLeerArchivo_(file) {
  var blob = file.getBlob(), txts = [], partes = [];
  var b = blob.getBytes();
  var leer = function (bl, nombre, nivel) {
    var by = bl.getBytes();
    if (by.length > 1 && by[0] === 0x50 && by[1] === 0x4B && nivel < 3) {   // ZIP (también un ZIP dentro de otro)
      var hijos = [];
      try { hijos = Utilities.unzip(Utilities.newBlob(by, 'application/zip', 'x.zip')); } catch (e) { hijos = []; }
      if (!hijos.length) { try { hijos = CP_unzipPropio_(by); } catch (e2) { partes.push({ n: nombre, error: String(e2.message).slice(0, 80) }); return; } }
      partes.push({ n: nombre, zip: hijos.length });
      hijos.forEach(function (x) { leer(x, String(x.getName() || '').replace(/\d{6,}/g, '#'), nivel + 1); });
    } else {
      var t = Utilities.newBlob(by).getDataAsString('UTF-8');
      partes.push({ n: nombre, bytes: by.length, lineas: t.split('\n').length });
      txts.push(t);
    }
  };
  leer(blob, 'archivo', 0);
  var out = { cab: true, ncol: 0, filas: [], partes: partes, txts: txts };
  txts.forEach(function (t) {
    var lin = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    if (!lin.length) return;
    var cab = lin[0].replace(/\uFEFF/g, '').split('|').map(function (h) { return h.trim(); });
    out.ncol = cab.length;
    if (/^\d{11}$/.test(cab[0])) { out.cab = false; return; }   // sin encabezado: no se puede leer por nombre
    var ix = function (rx) { for (var j = 0; j < cab.length; j++) if (rx.test(cab[j])) return j; return -1; };
    var iT = ix(/^tipo cp/i), iS = ix(/^serie del cdp|^serie/i), iN = ix(/^nro cp o doc|^nro cp/i), iR = ix(/^nro doc identidad/i), iF = ix(/^fecha de emisi/i);
    var iI = [ix(/^igv \/ ipm dg$/i), ix(/^igv \/ ipm dgng/i), ix(/^igv \/ ipm dng/i)];
    lin.slice(1).forEach(function (l) {
      var c = l.split('|'), g = function (j) { return j < 0 ? '' : String(c[j] || '').trim(); };
      var tp = g(iT).replace(/\D/g, ''); tp = tp ? ('0' + tp.replace(/^0+/, '')).slice(-2) : '00';
      var nu = g(iN); if (/^\d+$/.test(nu)) nu = String(+nu);
      var igv = iI.reduce(function (s, j) { return s + (Number(g(j).replace(/,/g, '')) || 0); }, 0);
      var fe = g(iF), m = fe.match(/^(\d{2})\/(\d{2})\/(\d{4})/) || fe.match(/^(\d{4})-(\d{2})/);
      out.filas.push({ k: g(iR).replace(/\D/g, '') + '-' + tp + '-' + g(iS) + '-' + nu, igv: Math.round(igv * 100) / 100,
        fe: m ? (m[3] ? m[3] + m[2] : m[1] + m[2]) : '' });
    });
  });
  return out;
}

/** 🗂️ Tarea «sire_comparar» (solo lee): compara los archivos de «_sire» de compras de un mes (o de todo un año) de una empresa
 *  con el archivo vigente («Registro aceptado compras AAAAMM.zip» / «Propuesta compras AAAAMM.zip»). A GitHub (público) solo
 *  van cantidades; los importes de IGV quedan en 🩺 Registro de esta hoja. */
function CP_tareaSireComparar_(d) {
  var x = String(d.anio || '').replace(/\D/g, ''), idx = parseInt(d.idx, 10) || 0, emps = CP_empresas_(false);
  if (!/^\d{4}(\d{2})?$/.test(x)) return { ok: false, error: 'mes o año inválido (ej.: 202608 o 2026)' };
  var anio = x.slice(0, 4), meses = x.length === 6 ? [+x.slice(4)] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  var lista = idx ? [idx] : emps.map(function (_, i) { return i + 1; }), res = [], t0 = Date.now();
  lista.forEach(function (n) {
    var e = emps[n - 1]; if (!e || Date.now() - t0 > 300000) return;
    var cl = null; try { cl = CP_carpetaLibro_(e.ruc, anio, 'compra', false); } catch (z) {}
    if (!cl) { res.push({ empresa: n, nota: 'sin carpeta de compras ' + anio }); return; }
    // todo lo aceptado del año (para saber si lo «de más» de una propuesta se anotó en otro mes)
    var acepAnio = {}, porMes = {};
    var it = cl.getFolders();
    while (it.hasNext()) {
      var mf = it.next(), mm = mf.getName().match(/^(\d\d) · /); if (!mm) continue;
      var sd = mf.getFoldersByName('_sire'); if (!sd.hasNext()) continue;
      var arch = [], fi = sd.next().getFiles();
      while (fi.hasNext()) { var f = fi.next(); if (/^(Propuesta|Registro aceptado) compras \d{6}/.test(f.getName())) arch.push(f); }
      porMes[+mm[1]] = arch;
      arch.forEach(function (f) { if (/^Registro aceptado compras \d{6}\.(zip|txt)$/.test(f.getName())) CP_sireLeerArchivo_(f).filas.forEach(function (r) { acepAnio[r.k] = 1; }); });
    }
    meses.forEach(function (m) {
      var arch = porMes[m]; if (!arch || !arch.length) return;
      var per = anio + ('0' + m).slice(-2), leidos = {};
      arch.forEach(function (f) { leidos[f.getName()] = CP_sireLeerArchivo_(f); });
      var base = { R: leidos['Registro aceptado compras ' + per + '.zip'] || leidos['Registro aceptado compras ' + per + '.txt'],
        P: leidos['Propuesta compras ' + per + '.zip'] || leidos['Propuesta compras ' + per + '.txt'] };
      var mapa = function (o) { var h = {}; (o ? o.filas : []).forEach(function (r) { h[r.k] = (h[r.k] || 0) + r.igv; }); return h; };
      var mR = mapa(base.R), filas = [], log = [];
      Object.keys(leidos).sort().forEach(function (nom) {
        var o = leidos[nom], tipo = /^Registro/.test(nom) ? 'R' : 'P', mb = mapa(base[tipo]), me = mapa(o);
        var sol = 0, fal = 0, dif = 0, igv = 0, noAcep = 0, noAcepAnio = 0, feMas = {};
        Object.keys(me).forEach(function (k) {
          igv += me[k];
          if (!(k in mb)) sol++; else if (Math.abs(mb[k] - me[k]) > 0.01) dif++;
          if (tipo === 'P' && !(k in mR)) { noAcep++; if (!acepAnio[k]) noAcepAnio++; }
        });
        Object.keys(mb).forEach(function (k) { if (!(k in me)) fal++; });
        if (tipo === 'P') o.filas.forEach(function (r) { if (!(r.k in mR) && !acepAnio[r.k]) feMas[r.fe || '?'] = (feMas[r.fe || '?'] || 0) + 1; });
        var etiqueta = nom.replace(/ compras \d{6}/, '').replace(/\.(zip|txt)$/, '');
        var fila = { archivo: etiqueta, facturas: o.filas.length, encabezado: o.cab, columnas: o.ncol, partes: o.filas.length ? undefined : o.partes,
          igual_al_vigente: !sol && !fal && !dif, solo_en_este: sol, faltan_vs_vigente: fal, otro_igv: dif };
        if (tipo === 'P') { fila.no_estan_en_aceptado_del_mes = noAcep; fila.no_anotadas_en_todo_el_anio = noAcepAnio; fila.no_anotadas_por_mes_emision = feMas; }
        filas.push(fila);
        log.push(etiqueta + ': ' + o.filas.length + ' fact. · IGV S/ ' + (Math.round(igv * 100) / 100).toFixed(2) + (fila.igual_al_vigente ? ' · igual al vigente' : ' · distinto: +' + sol + ' / −' + fal + ' / IGV ' + dif) +
          (tipo === 'P' ? ' · no anotadas en el año: ' + noAcepAnio : ''));
      });
      try { CP_log_('🗂️ Comparar SIRE', e.nombre, per + '\n' + log.join('\n')); } catch (z) {}
      res.push({ empresa: n, periodo: per, archivos: filas });
    });
  });
  return { ok: true, res: res };
}


/** 🔎 Tarea «sire_ajustes» (solo lee): en los archivos vigentes de «_sire» (propuesta y registro aceptado de compras de un mes)
 *  cuenta el «Est. Comp.» de cada factura, las que se agregaron o cambiaron de reparto (gravado / no gravado) entre la propuesta
 *  y el aceptado, y las que vienen solo con el total. A GitHub: cantidades, códigos y FRACCIONES del «no gravado» del aceptado;
 *  los comprobantes y montos van a 🩺 Registro. */
function CP_tareaSireAjustes_(d) {
  var per = String(d.anio || '').replace(/\D/g, ''), n = parseInt(d.idx, 10) || 0, e = CP_empresas_(false)[n - 1];
  if (!/^\d{6}$/.test(per) || !e) return { ok: false, error: 'falta mes (AAAAMM) o empresa (idx)' };
  var cl = CP_carpetaLibro_(e.ruc, per.slice(0, 4), 'compra', false); if (!cl) return { ok: false, error: 'sin carpeta' };
  var it = cl.getFolders(), sd = null;
  while (it.hasNext()) { var mf = it.next(); if (mf.getName().indexOf(per.slice(4) + ' · ') === 0) { var q = mf.getFoldersByName('_sire'); if (q.hasNext()) sd = q.next(); } }
  if (!sd) return { ok: false, error: 'sin _sire del mes' };
  var leer = function (pref) {
    var fi = sd.getFiles(), f = null;
    while (fi.hasNext()) { var x = fi.next(); if (x.getName() === pref + ' compras ' + per + '.zip' || x.getName() === pref + ' compras ' + per + '.txt') f = x; }
    if (!f) return null;
    var o = CP_sireLeerArchivo_(f), filas = {}, cab = [];
    o.txts.forEach(function (t) {
      var lin = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); }); if (!lin.length) return;
      cab = lin[0].replace(/\uFEFF/g, '').split('|').map(function (h) { return h.trim(); });
      var ix = function (rx) { for (var j = 0; j < cab.length; j++) if (rx.test(cab[j])) return j; return -1; };
      var I = { t: ix(/^tipo cp/i), s: ix(/^serie del cdp|^serie/i), n: ix(/^nro cp o doc|^nro cp/i), r: ix(/^nro doc identidad/i), est: ix(/^est\. comp/i), per: ix(/^periodo$/i),
        bdg: ix(/^bi gravado dg$/i), idg: ix(/^igv \/ ipm dg$/i), bgn: ix(/^bi gravado dgng/i), ign: ix(/^igv \/ ipm dgng/i), bng: ix(/^bi gravado dng/i), ing: ix(/^igv \/ ipm dng/i),
        ng: ix(/^valor adq/i), isc: ix(/^isc$/i), icb: ix(/^icbper/i), otr: ix(/^otros trib/i), tot: ix(/^total cp/i) };
      lin.slice(1).forEach(function (l) {
        var c = l.split('|'), g = function (j) { return j < 0 ? '' : String(c[j] || '').trim(); }, v = function (k) { return Number(g(I[k]).replace(/,/g, '')) || 0; };
        var tp = g(I.t).replace(/\D/g, ''); tp = tp ? ('0' + tp.replace(/^0+/, '')).slice(-2) : '00';
        var nu = g(I.n); if (/^\d+$/.test(nu)) nu = String(+nu);
        var k = g(I.r).replace(/\D/g, '') + '-' + tp + '-' + g(I.s) + '-' + nu;
        var r = { k: k, doc: tp + ' ' + g(I.s) + '-' + nu, tipo: tp, letra: g(I.s).charAt(0), est: g(I.est) || '(vacío)', per: g(I.per),
          parts: { bdg: v('bdg'), idg: v('idg'), bdgng: v('bgn'), idgng: v('ign'), bdng: v('bng'), idng: v('ing'), ng: v('ng'), isc: v('isc'), icb: v('icb'), otros: v('otr'), total: v('tot') },
          gr: v('bdg') + v('idg') + v('bgn') + v('ign') + v('bng') + v('ing'), igv: v('idg') + v('ign') + v('ing'), ng: v('ng'), otros: v('isc') + v('icb') + v('otr'), tot: v('tot') };
        r.resto = r.tot - r.gr - r.ng - r.otros;
        filas[k] = r;
      });
    });
    return { filas: filas, cab: cab };
  };
  var R = leer('Registro aceptado'), P = leer('Propuesta');
  if (!R) return { ok: false, error: 'sin registro aceptado guardado' };
  var base = 0; Object.keys(R.filas).forEach(function (k) { base += R.filas[k].ng; }); base = base || 1;
  var f6 = function (x) { return Math.round(x / base * 1e6) / 1e6; }, r2 = function (x) { return Math.round(x * 100) / 100; };
  var est = {}, perCol = {}, agregadas = [], cambiadas = [], soloTotal = [], log = [];
  Object.keys(R.filas).forEach(function (k) {
    var r = R.filas[k], p = P && P.filas[k];
    est[r.est] = (est[r.est] || 0) + 1;
    if (r.per) perCol[r.per === per ? 'el mismo mes' : 'otro: ' + r.per] = (perCol[r.per === per ? 'el mismo mes' : 'otro: ' + r.per] || 0) + 1;
    var linea = r.doc + ' · est ' + r.est + ' · gravado+IGV ' + r2(r.gr) + ' (IGV ' + r2(r.igv) + ') · NG ' + r2(r.ng) + ' · otros ' + r2(r.otros) + ' · total ' + r2(r.tot) + ' · sin repartir ' + r2(r.resto);
    if (Math.abs(r.resto) > 0.05) { soloTotal.push({ tipo: r.tipo, letra: r.letra, est: r.est, en_propuesta: !!p, resto: f6(r.resto) }); log.push('SOLO TOTAL · ' + linea); }
    if (P && !p) { agregadas.push({ tipo: r.tipo, letra: r.letra, est: r.est, gravado: f6(r.gr), igv: f6(r.igv), ng: f6(r.ng), resto: f6(r.resto) }); log.push('AGREGADA (no estaba en la propuesta) · ' + linea); }
    else if (p && (Math.abs(p.gr - r.gr) > 0.01 || Math.abs(p.ng - r.ng) > 0.01 || Math.abs(p.tot - r.tot) > 0.01)) {
      var cx = { tipo: r.tipo, est: r.est, d_gravado: f6(r.gr - p.gr), d_igv: f6(r.igv - p.igv), d_ng: f6(r.ng - p.ng), d_total: f6(r.tot - p.tot) };
      if (Math.abs(r.ng - p.ng) > 0.01) { var pa = function (o) { var z = {}; Object.keys(o.parts).forEach(function (q) { if (o.parts[q]) z[q] = f6(o.parts[q]); }); return z; }; cx.aceptado = pa(r); cx.propuesta = pa(p); }
      cambiadas.push(cx);
      log.push('CAMBIÓ vs propuesta · ' + linea + ' · propuesta: gravado+IGV ' + r2(p.gr) + ' NG ' + r2(p.ng) + ' total ' + r2(p.tot));
    }
  });
  var quitadas = P ? Object.keys(P.filas).filter(function (k) { return !R.filas[k]; }).length : null;
  var colsClave = R.cab.filter(function (h) { return /est|ajust|indic|period|origen|car |modif|tipo/i.test(h); });
  try { CP_log_('🔎 SIRE ajustes ' + per, e.nombre, 'NG del aceptado ' + r2(base) + '\n' + log.join('\n').slice(0, 45000)); } catch (z) {}
  return { ok: true, periodo: per, facturas_aceptado: Object.keys(R.filas).length, facturas_propuesta: P ? Object.keys(P.filas).length : null, quitadas_de_la_propuesta: quitadas,
    est_comp: est, columna_periodo: perCol, columnas_relacionadas: colsClave, agregadas: agregadas, cambiadas_vs_propuesta: cambiadas, solo_total: soloTotal };
}

/** 🧾 Tarea «sire_consolidado» (solo lee): con el «Consolidado» de «_sire» (cada factura «Original» y cada «Ajuste») mira si el
 *  «Registro aceptado» que usa la liquidación coincide con el ORIGINAL o con el AJUSTE, y cuánto cambia el IGV y el no gravado por
 *  los ajustes. A GitHub: cantidades y fracciones del no gravado del registro; los comprobantes y montos van a 🩺 Registro. */
function CP_tareaSireConsolidado_(d) {
  var per = String(d.anio || '').replace(/\D/g, ''), n = parseInt(d.idx, 10) || 0, e = CP_empresas_(false)[n - 1];
  if (!/^\d{6}$/.test(per) || !e) return { ok: false, error: 'falta mes (AAAAMM) o empresa (idx)' };
  var cl = CP_carpetaLibro_(e.ruc, per.slice(0, 4), 'compra', false); if (!cl) return { ok: false, error: 'sin carpeta' };
  var it = cl.getFolders(), sd = null;
  while (it.hasNext()) { var mf = it.next(); if (mf.getName().indexOf(per.slice(4) + ' · ') === 0) { var q = mf.getFoldersByName('_sire'); if (q.hasNext()) sd = q.next(); } }
  if (!sd) return { ok: false, error: 'sin _sire del mes' };
  var arch = function (pref) { var fi = sd.getFiles(); while (fi.hasNext()) { var x = fi.next(); if (new RegExp('^' + pref + ' compras ' + per + '\\.(zip|txt)$').test(x.getName())) return x; } return null; };
  var fC = arch('Consolidado'), fR = arch('Registro aceptado');
  if (!fC || !fR) return { ok: false, error: 'falta ' + (!fC ? 'Consolidado' : 'Registro aceptado') };
  var num = function (v) { return Number(String(v || '').replace(/,/g, '')) || 0; }, r2 = function (x) { return Math.round(x * 100) / 100; };
  var key = function (ruc, tp, se, nu) { tp = String(tp).replace(/\D/g, ''); tp = tp ? ('0' + tp.replace(/^0+/, '')).slice(-2) : '00'; nu = String(nu).trim(); if (/^\d+$/.test(nu)) nu = String(+nu); return String(ruc).replace(/\D/g, '') + '-' + tp + '-' + String(se).trim() + '-' + nu; };
  // consolidado (sin encabezado): 1 Original/Ajuste · 9 tipo · 10 serie · 12 número · 15 RUC · 17-22 bases/IGV · 23 NG · 24-26 otros · 27 total
  var C = {};
  CP_sireLeerArchivo_(fC).txts.forEach(function (t) {
    t.replace(/\r/g, '').split('\n').forEach(function (l) {
      var f = l.split('|'); if (f.length < 27 || !/^(Original|Ajuste)$/.test(String(f[0]).trim())) return;
      var g = function (j) { return num(f[j - 1]); };
      var p = { gr: g(17) + g(19) + g(21), igv: g(18) + g(20) + g(22), ng: g(23), tot: g(27) };
      var k = key(f[14], f[8], f[9], f[11]), x = C[k] = C[k] || { o: null, a: [] };
      if (String(f[0]).trim() === 'Original') x.o = p; else x.a.push(p);
    });
  });
  // registro aceptado (con encabezado)
  var R = {};
  CP_sireLeerArchivo_(fR).txts.forEach(function (t) {
    var lin = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); }); if (!lin.length) return;
    var cab = lin[0].replace(/\uFEFF/g, '').split('|').map(function (h) { return h.trim(); });
    var ix = function (rx) { for (var j = 0; j < cab.length; j++) if (rx.test(cab[j])) return j; return -1; };
    var I = { t: ix(/^tipo cp/i), s: ix(/^serie del cdp|^serie/i), n: ix(/^nro cp o doc|^nro cp/i), r: ix(/^nro doc identidad/i), b1: ix(/^bi gravado dg$/i), i1: ix(/^igv \/ ipm dg$/i),
      b2: ix(/^bi gravado dgng/i), i2: ix(/^igv \/ ipm dgng/i), b3: ix(/^bi gravado dng/i), i3: ix(/^igv \/ ipm dng/i), ng: ix(/^valor adq/i), tot: ix(/^total cp/i) };
    lin.slice(1).forEach(function (l) {
      var c = l.split('|'), g = function (k) { return I[k] < 0 ? 0 : num(c[I[k]]); };
      R[key(c[I.r], c[I.t], c[I.s], c[I.n])] = { gr: g('b1') + g('i1') + g('b2') + g('i2') + g('b3') + g('i3'), igv: g('i1') + g('i2') + g('i3'), ng: g('ng'), tot: g('tot') };
    });
  });
  var baseNg = 0; Object.keys(R).forEach(function (k) { baseNg += R[k].ng; }); baseNg = baseNg || 1;
  var igual = function (a, b) { return a && b && Math.abs(a.gr - b.gr) < 0.02 && Math.abs(a.igv - b.igv) < 0.02 && Math.abs(a.ng - b.ng) < 0.02; };
  var res = { con_ajuste: 0, registro_igual_al_AJUSTE: 0, registro_igual_al_ORIGINAL: 0, ninguno: 0, no_esta_en_registro: 0 }, dIgv = 0, dNg = 0, dGr = 0, log = [];
  Object.keys(C).forEach(function (k) {
    var x = C[k]; if (!x.a.length) return;
    res.con_ajuste++;
    var ult = x.a[x.a.length - 1], r = R[k];
    var cual = !r ? 'no_esta_en_registro' : igual(r, ult) ? 'registro_igual_al_AJUSTE' : igual(r, x.o) ? 'registro_igual_al_ORIGINAL' : 'ninguno';
    res[cual]++;
    if (cual === 'ninguno') {   // a GitHub solo qué partes difieren (sin importes)
      var dif = function (a, b) { return ['gr', 'igv', 'ng', 'tot'].filter(function (q) { return !b || Math.abs(a[q] - b[q]) >= 0.02; }).join('+') || '-'; };
      var difAbs = function (a, b) { return ['gr', 'igv', 'ng', 'tot'].filter(function (q) { return !b || Math.abs(Math.abs(a[q]) - Math.abs(b[q])) >= 0.02; }).join('+') || '-'; };
      (res.ninguno_detalle = res.ninguno_detalle || []).push({ tipo: k.split('-')[1], ajustes: x.a.length, vs_original: dif(r, x.o), vs_ajuste: dif(r, ult),
        vs_ajuste_sin_signo: difAbs(r, ult), vs_algun_ajuste: x.a.map(function (a) { return dif(r, a); }).join(' / ') });
    }
    if (x.o) { dIgv += ult.igv - x.o.igv; dNg += ult.ng - x.o.ng; dGr += ult.gr - x.o.gr; }
    var tx = function (p) { return p ? 'gravado+IGV ' + r2(p.gr) + ' (IGV ' + r2(p.igv) + ') · NG ' + r2(p.ng) + ' · total ' + r2(p.tot) : '(no estaba)'; };
    log.push(k.split('-').slice(1).join('-') + ' · ' + cual + ' · original: ' + tx(x.o) + ' → ajuste: ' + tx(ult) + ' · registro: ' + tx(r));
  });
  try { CP_log_('🧾 SIRE consolidado ' + per, e.nombre, 'Efecto de los ajustes: IGV ' + r2(dIgv) + ' · gravado+IGV ' + r2(dGr) + ' · no gravado ' + r2(dNg) + '\n' + log.join('\n').slice(0, 45000)); } catch (z) {}
  res.efecto_igv_fraccion_ng = Math.round(dIgv / baseNg * 1e6) / 1e6; res.efecto_ng_fraccion_ng = Math.round(dNg / baseNg * 1e6) / 1e6; res.efecto_gravado_fraccion_ng = Math.round(dGr / baseNg * 1e6) / 1e6;
  res.ok = true; res.periodo = per;
  return res;
}

/** ⚖️ Tarea «liq_cuadrar» (solo lee): compara el IGV de compras de un mes en el libro (🧾 Comprobantes, lo que suma Compras ·
 *  Grupo) con el de la liquidación (_Datos, libro «C»), factura por factura. A GitHub van cantidades y la parte de la diferencia
 *  que explica cada causa; el detalle con importes queda en 🩺 Registro. */
function CP_tareaLiqCuadrar_(d) {
  var per = String(d.anio || '').replace(/\D/g, ''), n = parseInt(d.idx, 10) || 0, e = CP_empresas_(false)[n - 1];
  if (!/^\d{6}$/.test(per) || !e) return { ok: false, error: 'falta mes (AAAAMM) o empresa (idx)' };
  var anio = per.slice(0, 4), C = CP_C_, r2 = function (v) { return Math.round(v * 100) / 100; }, cn = String(d.correr || '') === 'CN';
  CP_VENTA_ = false;
  var lb = CP_libro_(e.ruc, anio, false, 'compra'); if (!lb) return { ok: false, error: 'sin libro de compras ' + anio };
  var L = {}, info = {};
  CP_leer_(lb.getSheetByName('🧾 Comprobantes'), CP_COLS_.length).forEach(function (f) {
    if (CP_grpPeriodo_(f[C['Período']]).replace('-', '') !== per) return;
    var k = String(f[C['Clave']]), no = /^🟡/.test(String(f[C['📋 Registro SIRE']]));
    if (no !== cn) return;   // «correr = CN»: compara solo las 🟡 No anotadas
    L[k] = (L[k] || 0) + (Number(f[C['IGV']]) || 0);
    info[k] = { doc: f[C['Serie-N°']], tipo: String(f[C['Tipo']]).slice(0, 2), mon: f[C['Mon.']] };
  });
  var liq = CP_liqLibro_(e.ruc, anio, false), hd = liq && liq.getSheetByName(CP_LIQ_H_.DAT);
  if (!hd) return { ok: false, error: 'sin liquidación ' + anio };
  CP_liqAncho_(hd);
  var ix = function (k) { return 6 + CP_LIQ_CAMPOS_.indexOf(k); }, iDG = ix('idg'), iGN = ix('idgng'), iNG = ix('idng');
  var Q = {}, Qdg = {}, nc = 6 + CP_LIQ_CAMPOS_.length;
  hd.getRange(2, 1, Math.max(1, hd.getLastRow() - 1), nc).getValues().forEach(function (f) {
    if (String(f[1]) !== per || f[2] !== (cn ? 'CN' : 'C')) return;
    var k = String(f[0]);
    Qdg[k] = (Qdg[k] || 0) + (Number(f[iDG]) || 0);
    Q[k] = (Q[k] || 0) + (Number(f[iDG]) || 0) + (iGN > 5 ? Number(f[iGN]) || 0 : 0) + (iNG > 5 ? Number(f[iNG]) || 0 : 0);
    if (!info[k]) info[k] = { doc: f[5], tipo: '', mon: '' };
  });
  var tL = 0, tQ = 0, tDG = 0, cat = { solo_en_libro: [0, 0], solo_en_liquidacion: [0, 0], igv_distinto: [0, 0], igv_no_es_DG: [0, 0] }, det = [], porTipo = {};
  var todas = {}; Object.keys(L).concat(Object.keys(Q)).forEach(function (k) { todas[k] = 1; });
  Object.keys(todas).forEach(function (k) {
    var a = L[k] || 0, b = Q[k] || 0, g = cn ? b : (Qdg[k] || 0); tL += a; tQ += b; tDG += g;
    var c = !(k in Q) ? 'solo_en_libro' : !(k in L) ? 'solo_en_liquidacion' : Math.abs(a - b) > 0.01 ? 'igv_distinto' : '';
    if (c) { cat[c][0]++; cat[c][1] += a - g; det.push(c + ' · ' + info[k].doc + ' · ' + info[k].tipo + ' ' + info[k].mon + ' · libro ' + r2(a) + ' · liquidación ' + r2(g)); porTipo[info[k].tipo + ' ' + info[k].mon] = (porTipo[info[k].tipo + ' ' + info[k].mon] || 0) + 1; }
    if (k in Q && Math.abs(b - g) > 0.01) { cat.igv_no_es_DG[0]++; cat.igv_no_es_DG[1] += b - g; if (!c) det.push('igv_no_es_DG · ' + info[k].doc + ' · ' + r2(b - g)); }
  });
  var dif = cn ? tL - tQ : tL - tDG, out = { ok: true, solo_no_anotadas: cn, periodo: per, facturas_libro: Object.keys(L).length, facturas_liquidacion: Object.keys(Q).length, libro_entre_liquidacion: tDG ? r2(tL / tDG * 10000) / 10000 : null, causas: {}, tipos_con_diferencia: porTipo };
  Object.keys(cat).forEach(function (c) { out.causas[c] = { facturas: cat[c][0], parte_de_la_diferencia: dif ? Math.round(cat[c][1] / dif * 1000) / 1000 : 0 }; });
  try { CP_log_('⚖️ Cuadrar compras ' + per, e.nombre, 'IGV libro ' + r2(tL) + ' · liquidación (DG) ' + r2(tDG) + ' · diferencia ' + r2(dif) + '\n' + det.join('\n').slice(0, 45000)); } catch (z) {}
  return out;
}

/** 🔬 Tarea «liq_desglose» (solo mira): suma cada campo de las compras (C) de un mes en _Datos de la liquidación.
 *  A GitHub van solo cantidades y FRACCIONES de la suma «no gravado» (ng); los montos y comprobantes van a 🩺 Registro. */
function CP_tareaLiqDesglose_(d) {
  var per = String(d.anio || '').replace(/\D/g, ''), n = parseInt(d.idx, 10) || 0, e = CP_empresas_(false)[n - 1];
  if (!/^\d{6}$/.test(per) || !e) return { ok: false, error: 'falta mes (AAAAMM) o empresa (idx)' };
  var liq = CP_liqLibro_(e.ruc, per.slice(0, 4), false), hd = liq && liq.getSheetByName(CP_LIQ_H_.DAT);
  if (!hd) return { ok: false, error: 'sin liquidación' };
  CP_liqAncho_(hd);
  var F = CP_LIQ_CAMPOS_, nc = 6 + F.length, S = {}, filas = 0, det = [], partes = [], r2 = function (v) { return Math.round(v * 100) / 100; };
  F.forEach(function (k) { S[k] = 0; }); S.resto = 0;
  hd.getRange(2, 1, Math.max(1, hd.getLastRow() - 1), nc).getValues().forEach(function (f) {
    if (String(f[1]) !== per || f[2] !== 'C') return;
    filas++;
    var v = {}; F.forEach(function (k, j) { v[k] = Number(f[6 + j]) || 0; S[k] += v[k]; });
    var resto = v.total - (v.bdg + v.idg + v.bdgng + v.idgng + v.bdng + v.idng + v.ng);
    S.resto += resto;
    if (Math.abs(resto) > 0.05) partes.push({ tipo: String(f[0]).split('-')[1] || '?', serie_letra: String(String(f[0]).split('-')[2] || '').charAt(0), resto: Math.round(resto / 1e3) / 1e3, total: 0, _t: v.total, _r: resto, partes_cero: !(v.bdg || v.idg || v.ng) });
    if (Math.abs(resto) > 0.05 || v.otros || v.isc || v.icb || v.bdgng || v.bdng)
      det.push(f[5] + ' · ' + f[4] + ' · DG ' + r2(v.bdg) + '+' + r2(v.idg) + ' · DGNG ' + r2(v.bdgng) + '+' + r2(v.idgng) + ' · DNG ' + r2(v.bdng) + '+' + r2(v.idng) +
        ' · NG ' + r2(v.ng) + ' · ISC ' + r2(v.isc) + ' · ICBPER ' + r2(v.icb) + ' · otros ' + r2(v.otros) + ' · total ' + r2(v.total) + ' · resto ' + r2(resto));
  });
  var base = S.ng || 1, fr = {};
  Object.keys(S).forEach(function (k) { if (S[k]) fr[k] = Math.round(S[k] / base * 1e8) / 1e8; });
  try { CP_log_('🔬 Desglose compras ' + per, e.nombre, Object.keys(S).map(function (k) { return k + ' ' + r2(S[k]); }).join(' · ') + '\n' + det.join('\n').slice(0, 45000)); } catch (z) {}
  partes.forEach(function (x) { x.resto = Math.round(x._r / base * 1e6) / 1e6; x.total = Math.round(x._t / base * 1e6) / 1e6; delete x._r; delete x._t; });
  return { ok: true, periodo: per, filas: filas, filas_con_algo_aparte: det.length, fraccion_de_no_gravado: fr, con_resto: partes };
}

/** 📅 Tarea «fechas_sin_hora»: en los libros de compras y ventas (🧾 Comprobantes: Fecha y Vence; 📦 Productos: Fecha) cambia
 *  las fechas guardadas a las 12:00 por la misma fecha a las 00:00. Solo toca esas columnas y solo las celdas que cambian. */
function CP_tareaFechasSinHora_(d) {
  var anio = String(d.anio || '').replace(/\D/g, '') || String(new Date().getFullYear()), idx = parseInt(d.idx, 10) || 0, emps = CP_empresas_(false);
  var lista = idx ? [idx] : emps.map(function (_, i) { return i + 1; }), res = [], t0 = Date.now(), falta = [];
  lista.forEach(function (n) {
    var e = emps[n - 1]; if (!e) return;
    ['compra', 'venta'].forEach(function (lib) {
      if (Date.now() - t0 > 300000) { falta.push(n + (lib === 'venta' ? 'v' : 'c')); return; }
      CP_VENTA_ = lib === 'venta';
      var libro = null; try { libro = CP_libro_(e.ruc, anio, false, lib); } catch (z) {}
      if (!libro) return;
      var cambiadas = 0;
      [['🧾 Comprobantes', [CP_C_['Fecha'], CP_C_['Vence']]], ['📦 Productos', [CP_P_['Fecha']]]].forEach(function (x) {
        var h = libro.getSheetByName(x[0]), nf = h ? h.getLastRow() - 1 : 0; if (nf < 1) return;
        x[1].forEach(function (c) {
          if (c == null || c < 0) return;
          var r = h.getRange(2, c + 1, nf, 1), v = r.getValues(), cambio = 0;
          v.forEach(function (f) { var nv = CP_sinHora_(f[0]); if (nv instanceof Date && f[0] instanceof Date && nv.getTime() !== f[0].getTime()) { f[0] = nv; cambio++; } });
          if (cambio) { r.setValues(v); cambiadas += cambio; }
        });
      });
      res.push({ empresa: n, libro: lib, fechas_cambiadas: cambiadas });
    });
  });
  var tz = ''; try { tz = CP_ss_().getSpreadsheetTimeZone(); } catch (z) {}
  return { ok: true, anio: anio, res: res, faltan: falta, zona_hoja_principal: tz, zona_script: CP_.ZONA };
}

/** 📎 Tarea «archivos_repetidos» (solo cuenta): en cada mes (carpeta del mes y su «_datos») busca archivos XML, JSON y PDF que
 *  tengan el MISMO nombre más de una vez. A GitHub solo van cantidades; los nombres quedan en 🩺 Registro. */
function CP_tareaArchivosRepetidos_(d) {
  var anio = String(d.anio || '').replace(/\D/g, '') || String(new Date().getFullYear()), idx = parseInt(d.idx, 10) || 0, emps = CP_empresas_(false);
  var lista = idx ? [idx] : emps.map(function (_, i) { return i + 1; }), res = [], t0 = Date.now(), falta = [];
  lista.forEach(function (n) {
    var e = emps[n - 1]; if (!e) return;
    ['compra', 'venta'].forEach(function (lib) {
      if (Date.now() - t0 > 320000) { falta.push(n + (lib === 'venta' ? 'v' : 'c')); return; }
      var cl = null; try { cl = CP_carpetaLibro_(e.ruc, anio, lib, false); } catch (z) {}
      if (!cl) return;
      var c = { empresa: n, libro: lib, archivos: 0, xml_rep: 0, json_rep: 0, pdf_rep: 0, otros_rep: 0, copias_de_mas: 0 }, log = [];
      var revisar = function (carpeta, mes) {
        var vistos = {}, it = carpeta.getFiles();
        while (it.hasNext()) { var f = it.next(), nm = f.getName(); c.archivos++; (vistos[nm] = vistos[nm] || []).push(f); }
        Object.keys(vistos).forEach(function (nm) {
          var k = vistos[nm].length; if (k < 2) return;
          var ext = (nm.match(/\.(xml|json|pdf)$/i) || [, 'otros'])[1].toLowerCase();
          c[ext + '_rep']++; c.copias_de_mas += k - 1; log.push(mes + ' · ' + nm + ' ×' + k);
        });
      };
      var it = cl.getFolders();
      while (it.hasNext()) {
        var mf = it.next(), mm = mf.getName().match(/^(\d\d) · /); if (!mm) continue;
        revisar(mf, mm[1]);
        var dd = mf.getFoldersByName('_datos'); if (dd.hasNext()) revisar(dd.next(), mm[1] + ' _datos');
      }
      res.push(c);
      if (log.length) { try { CP_log_('📎 Archivos repetidos ' + anio, e.nombre + (lib === 'venta' ? ' (ventas)' : ''), log.join('\n').slice(0, 45000)); } catch (z) {} }
    });
  });
  return { ok: true, anio: anio, res: res, faltan: falta };
}

/** 🧹 Tarea «sire_limpiar»: en «_sire» (compras y ventas) busca las copias «(hasta …)» que SOBRAN: todas sus facturas están,
 *  con el mismo IGV, en el archivo vigente del mismo tipo (Propuesta con Propuesta, Registro con Registro). Sin «correr = borrar»
 *  solo cuenta. Con «correr = borrar» las manda a la papelera de Drive (se recuperan 30 días). Las copias con alguna factura
 *  que ya no está, las que no se pueden leer y la «foto descarga antigua» NO se tocan. A GitHub solo van cantidades. */
function CP_tareaSireLimpiar_(d) {
  var x = String(d.anio || '').replace(/\D/g, ''), idx = parseInt(d.idx, 10) || 0, emps = CP_empresas_(false), borrar = String(d.correr || '') === 'borrar';
  if (!/^\d{4}(\d{2})?$/.test(x)) return { ok: false, error: 'mes o año inválido (ej.: 202612 o 2026)' };
  var anio = x.slice(0, 4), soloMes = x.length === 6 ? x.slice(4) : '';
  var lista = idx ? [idx] : emps.map(function (_, i) { return i + 1; }), res = [], t0 = Date.now(), incompleto = false;
  lista.forEach(function (n) {
    var e = emps[n - 1]; if (!e) return;
    ['compra', 'venta'].forEach(function (lib) {
      if (Date.now() - t0 > 300000) { incompleto = true; return; }
      var cl = null; try { cl = CP_carpetaLibro_(e.ruc, anio, lib, false); } catch (z) {}
      if (!cl) return;
      var it = cl.getFolders(), cuenta = { empresa: n, libro: lib, copias: 0, sobran: 0, se_quedan: 0, enviadas_a_papelera: 0, por_mes: {} }, log = [];
      while (it.hasNext()) {
        var mf = it.next(), mm = mf.getName().match(/^(\d\d) · /); if (!mm || (soloMes && mm[1] !== soloMes)) continue;
        var sd = mf.getFoldersByName('_sire'); if (!sd.hasNext()) continue;
        var fi = sd.next().getFiles(), vig = {}, copias = [];
        while (fi.hasNext()) {
          var f = fi.next(), nom = f.getName(), m = nom.match(/^(Propuesta|Registro aceptado) (compras|ventas) \d{6}( \(\d+\))?( \(hasta [^)]*\))?\.(zip|txt)$/);
          if (!m) continue;
          var tipo = m[1] + (m[3] || '');
          if (m[4]) copias.push({ f: f, tipo: tipo }); else vig[tipo] = f;
        }
        if (!copias.length) continue;
        var mapas = {}, mapa = function (f) { var h = {}; CP_sireLeerArchivo_(f).filas.forEach(function (r) { h[r.k] = (h[r.k] || 0) + r.igv; }); return h; };
        var pm = { copias: copias.length, sobran: 0 };
        copias.forEach(function (c) {
          cuenta.copias++;
          var v = vig[c.tipo], sobra = false;
          try {
            if (v) {
              if (!(c.tipo in mapas)) mapas[c.tipo] = mapa(v);
              var mv = mapas[c.tipo], mc = mapa(c.f), ks = Object.keys(mc);
              sobra = ks.length > 0 && ks.every(function (k) { return (k in mv) && Math.abs(mv[k] - mc[k]) <= 0.01; });
            }
          } catch (z) { sobra = false; }
          if (!sobra) { cuenta.se_quedan++; log.push(mm[1] + ' · se queda: ' + c.f.getName()); return; }
          cuenta.sobran++; pm.sobran++;
          if (borrar) { try { c.f.setTrashed(true); cuenta.enviadas_a_papelera++; log.push(mm[1] + ' · a la papelera: ' + c.f.getName()); } catch (z) { log.push(mm[1] + ' · no se pudo: ' + c.f.getName()); } }
          else log.push(mm[1] + ' · sobra: ' + c.f.getName());
        });
        cuenta.por_mes[anio + mm[1]] = pm;
      }
      if (cuenta.copias) { res.push(cuenta); try { CP_log_('🧹 Limpiar _sire' + (borrar ? '' : ' (solo cuenta)'), e.nombre + (lib === 'venta' ? ' (ventas)' : ''), log.join('\n').slice(0, 45000)); } catch (z) {} }
    });
  });
  return { ok: true, borrar: borrar, incompleto: incompleto, res: res };
}

/** 🔎 Tarea «paquete_ver» (solo lee): el _paquete.json de compras de un mes de UNA empresa. Cuenta monedas y compara el IGV
 *  que usa la liquidación (convertido a soles) con el IGV tal como viene en el TXT del SIRE (sin convertir). A GitHub (público)
 *  solo van cantidades y proporciones; los importes quedan en 🩺 Registro de esta hoja. */
function CP_tareaPaqueteVer_(d) {
  var per = String(d.anio || '').replace(/\D/g, ''), n = parseInt(d.idx, 10) || 0, e = CP_empresas_(false)[n - 1];
  if (!/^\d{6}$/.test(per) || !e) return { ok: false, error: 'falta mes (AAAAMM) o empresa (idx)' };
  var lib = String(d.correr || '') === 'venta' ? 'venta' : 'compra';   // «correr = venta» para revisar ventas
  var cl = CP_carpetaLibro_(e.ruc, per.slice(0, 4), lib, false), paq = null;
  if (cl) {
    var it = cl.getFolders();
    while (it.hasNext()) {
      var mf = it.next(); if (mf.getName().indexOf(per.slice(4) + ' · ') !== 0) continue;
      var dd = mf.getFoldersByName('_datos'); if (!dd.hasNext()) continue;
      var ff = dd.next().getFilesByName('_paquete.json'); if (ff.hasNext()) paq = JSON.parse(ff.next().getBlob().getDataAsString('UTF-8'));
    }
  }
  if (!paq) return { ok: false, error: 'sin _paquete.json de ' + per };
  // ¿el TXT del SIRE trae las facturas en dólares EN DÓLARES o ya en soles? Se compara su «Total CP» con el total del JSON de
  // SUNAT de esa factura (siempre en la moneda de la factura): igual → dólares; igual × tipo de cambio → soles.
  var moneda = { comparadas: 0, sire_en_dolares: 0, sire_en_soles: 0, otra_cosa: 0, sin_json: 0 };
  try {
    var dat = null, it2 = cl.getFolders();
    while (it2.hasNext()) { var m2 = it2.next(); if (m2.getName().indexOf(per.slice(4) + ' · ') === 0) { var d2 = m2.getFoldersByName('_datos'); if (d2.hasNext()) dat = d2.next(); } }
    (paq.comprobantes || []).forEach(function (r) {
      if (String(r.moneda || 'PEN') === 'PEN' || moneda.comparadas >= 25 || !dat) return;
      var fj = dat.getFilesByName((lib === 'venta' ? (r.emisor || e.ruc) : r.ruc) + '-' + r.tipo + '-' + r.serie + '-' + r.numero + '.json');
      if (!fj.hasNext()) { moneda.sin_json++; return; }
      var j = JSON.parse(fj.next().getBlob().getDataAsString('UTF-8')), jt = Number(String(j.montoTotalGeneral || '').replace(/,/g, ''));
      var st = Math.abs(Number(r.total) || 0), tc = Number(r.tc) || 0;
      if (!jt || !st) { moneda.otra_cosa++; return; }
      moneda.comparadas++;
      if (Math.abs(st - jt) <= 0.05) moneda.sire_en_dolares++;
      else if (tc && Math.abs(st - jt * tc) <= Math.max(1, jt * tc * 0.002)) moneda.sire_en_soles++;
      else moneda.otra_cosa++;
    });
  } catch (eM) { moneda.error = String(eM.message).slice(0, 80); }
  var c = { filas: 0, no_anotadas: 0, repetidas: 0, monedas: {}, tc_vacio: 0 }, s = { liq: 0, crudo: 0, liqMes: 0, crudoMes: 0, usdLiq: 0, usdCrudo: 0 }, vistos = {};
  var ej = [];
  (paq.comprobantes || []).forEach(function (r) {
    if (/^🟡/.test(String(r.sire_estado || ''))) { c.no_anotadas++; return; }
    c.filas++;
    if (vistos[r.clave]) c.repetidas++; vistos[r.clave] = 1;
    var mon = String(r.moneda || 'PEN'), tc = Number(r.tc) || 0, q = r.liq || {};
    c.monedas[mon] = (c.monedas[mon] || 0) + 1;
    var igvLiq = (Number(lib === 'venta' ? q.igv : q.idg) || 0);
    var igvCrudo = mon !== 'PEN' && tc ? igvLiq / tc : igvLiq;   // como venía en el TXT (antes de multiplicar por el tipo de cambio)
    if (mon !== 'PEN' && !tc) c.tc_vacio++;
    var delMes = String(r.fecha || '').replace(/-/g, '').slice(0, 6) >= per;
    s.liq += igvLiq; s.crudo += igvCrudo;
    s.nuevo = (s.nuevo || 0) + (lib === 'venta' ? 0 : CP_liqImportes_(r, false, paq)[CP_LIQ_CAMPOS_.indexOf('idg')]);   // lo que usa ahora la liquidación
    if (delMes) { s.liqMes += igvLiq; s.crudoMes += igvCrudo; }
    if (mon !== 'PEN') { s.usdLiq += igvLiq; s.usdCrudo += igvCrudo; if (ej.length < 5) ej.push({ tc: tc, igv_sire: Math.round(igvCrudo * 100) / 100, igv_xml: r.igv_xml != null ? r.igv_xml : (r.xml && r.xml.igv) }); }
  });
  var R = function (x) { return Math.round(x * 100) / 100; };
  try {
    CP_log_('🔎 Paquete', e.nombre, per + ' compras · facturas ' + c.filas + ' · monedas ' + JSON.stringify(c.monedas) +
      '\nIGV que usa la liquidación (convertido): S/ ' + R(s.liq) + ' (del mes ' + R(s.liqMes) + ')' +
      '\nIGV como viene en el TXT del SIRE: ' + R(s.crudo) + ' (del mes ' + R(s.crudoMes) + ')' +
      '\nFacturas en otra moneda: liquidación ' + R(s.usdLiq) + ' · TXT ' + R(s.usdCrudo));
  } catch (z) {}
  var claves = Object.keys(paq.comprobantes[0] || {}).filter(function (k) { return /igv|xml|json|mto|monto|imp/i.test(k); });
  var porMes = {}, claves = (paq.comprobantes || []).map(function (r) { var pm = String(r.fecha || '').replace(/-/g, '').slice(0, 6); porMes[pm] = (porMes[pm] || 0) + 1; return r.clave; }).sort();
  var huella = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, claves.join(','))).slice(0, 10);   // para comparar dos meses sin mostrar datos
  return { ok: true, periodo: per, modo: paq.modo, cuenta: c, moneda_del_txt: moneda, n: claves.length, fechas_por_mes: porMes, huella: huella,
    proporcion_liquidacion_sobre_txt: s.crudo ? Math.round(s.liq / s.crudo * 10000) / 10000 : null,
    proporcion_liquidacion_ahora_sobre_txt: s.crudo && lib !== 'venta' ? Math.round(s.nuevo / s.crudo * 10000) / 10000 : null,
    proporcion_del_mes: s.crudoMes ? Math.round(s.liqMes / s.crudoMes * 10000) / 10000 : null,
    parte_de_la_diferencia_por_otra_moneda: (s.liq - s.crudo) ? Math.round((s.usdLiq - s.usdCrudo) / (s.liq - s.crudo) * 10000) / 10000 : null,
    campos_con_importes: claves };
}


/** 📦 Abre un ZIP sin Utilities.unzip (que devuelve 0 archivos con los ZIP del SIRE): lee el directorio central del ZIP y
 *  descomprime cada archivo envolviéndolo como .gz para Utilities.ungzip. Solo «guardado» (0) y «deflate» (8). → [Blob] */
function CP_unzipPropio_(by) {
  var u8 = function (i) { return by[i] & 255; }, u16 = function (i) { return u8(i) | (u8(i + 1) << 8); };
  var u32 = function (i) { return (u16(i) + u16(i + 2) * 65536); };
  var fin = -1;
  for (var i = by.length - 22; i >= Math.max(0, by.length - 66000); i--) if (u32(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('ZIP sin directorio central');
  var n = u16(fin + 10), p = u32(fin + 16), out = [];
  for (var k = 0; k < n; k++) {
    if (u32(p) !== 0x02014b50) throw new Error('ZIP: entrada ' + k + ' inválida');
    var met = u16(p + 10), crc = u32(p + 16), cs = u32(p + 20), us = u32(p + 24), nl = u16(p + 28), el = u16(p + 30), cl = u16(p + 32), off = u32(p + 42);
    var nombre = Utilities.newBlob(by.slice(p + 46, p + 46 + nl)).getDataAsString('UTF-8');
    p += 46 + nl + el + cl;
    if (/\/$/.test(nombre)) continue;   // carpeta
    var ini = off + 30 + u16(off + 26) + u16(off + 28), datos = by.slice(ini, ini + cs), blob;
    if (met === 0) blob = Utilities.newBlob(datos);
    else if (met === 8) {
      if (!us) { blob = Utilities.newBlob([]); }
      else {
        var le = function (v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255].map(function (x) { return x > 127 ? x - 256 : x; }); };
        var gz = [0x1f, -117, 8, 0, 0, 0, 0, 0, 0, -1].concat(datos).concat(le(crc)).concat(le(us));
        blob = Utilities.ungzip(Utilities.newBlob(gz, 'application/x-gzip', 'x.gz'));
      }
    } else throw new Error('ZIP: método ' + met + ' no soportado');
    blob.setName(nombre.split('/').pop());
    out.push(blob);
  }
  return out;
}
