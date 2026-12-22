/**
 * 🏦 Bancos · Grupo — BK_Web.js: aplicación web de la hoja (la usa el robot de GitHub) y tareas de mantenimiento.
 *
 * Puerta de tareas (doPost, accion = 'tarea'): exige una clave; el repositorio público guarda SOLO su huella SHA-256
 * (BK_TAREA_SHA_, la escribe el workflow de despliegue en BK_Despliegue.js). Tareas del robot:
 *   bk_contar     → cuántos archivos hay por leer (sin permisos; para no instalar nada si no hay trabajo)
 *   bk_pendientes → archivos nuevos o cambiados + permiso de Drive por una hora + opciones (OCR, IA, contraseñas)
 *   bk_token      → otro permiso de Drive (si el anterior venció)
 *   bk_resultado  → lo leído de UN archivo (o su error)
 *   bk_fin        → terminó la vuelta: la hoja rehace sus pestañas en 1 minuto
 * Tareas de mantenimiento (también para revisar desde GitHub): ping, estado, rehacer, libros, releer.
 * Lo que devuelve NO lleva nombres, cuentas ni montos (los registros de GitHub son públicos).
 */
function doGet() { return ContentService.createTextOutput('🏦 Bancos · Grupo: aplicación web activa.'); }

function doPost(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return salida({ ok: false, error: 'pedido ilegible' }); }
  if (d.accion === 'emp') return salida(typeof BK_empPuerta_ === 'function' && typeof EMP_abrirSobre_ === 'function' ? BK_empPuerta_(d) : { ok: false, error: 'ventanita no instalada' });   // 🏢 pedido de otra hoja (cerrado con la llave)
  if (d.accion !== 'tarea') return salida({ ok: false, error: 'acción desconocida' });
  if (!BK_tareaAuth_(d.clave)) return salida({ ok: false, error: 'clave incorrecta' });
  try { return salida(BK_tarea_(d)); } catch (x) { BK_log_('❌ Tarea ' + d.tarea, x.message); return salida({ ok: false, error: String(x.message || x).slice(0, 300) }); }
}

function BK_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}
function BK_tareaAuth_(clave) {
  if (typeof BK_TAREA_SHA_ === 'undefined' || !BK_TAREA_SHA_ || !clave) return false;
  return BK_tareaSha_(clave) === String(BK_TAREA_SHA_);
}

function BK_tarea_(d) {
  var t = String(d.tarea || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'bancos', empresas: BK_empresas_().length };
  if (/^emp_/.test(t)) return BK_empTarea_(d) || { ok: false, error: 'tarea desconocida: ' + t };   // 🏢 robot «Empresas» (BK_Empresas.js)
  if (t === 'bk_contar') { var c = BK_porLeer_(d.version); return { ok: true, n: c.length, automatico: BK_tocaAuto_(d.evento || '') }; }   // ⏰ la vuelta de cada hora trabaja solo cuando toca (BK_Auto.js)
  if (t === 'bk_pendientes') return BK_pendientes_(d);
  if (t === 'bk_token') return { ok: true, token: ScriptApp.getOAuthToken() };
  if (t === 'bk_resultado') return BK_resultado_(d);
  if (t === 'bk_fin') return BK_fin_(d);
  if (t === 'estado') return BK_estado_();
  if (t === 'cruzar') { var cr = BK_cruzar_(); return { ok: cr.ok, cruzados: cr.ok_n, por_elegir: cr.posibles, sin_pareja: cr.sin, fuentes: cr.fuentes, error: cr.error }; }   // solo números
  if (t === 'renombrar') { var rp = BK_renPlan_(null), rr = rp.length ? BK_renHacer_(rp, 'pedido') : { n: 0, fallas: 0 }; if (rr.n) BK_vistaArchivos_(BK_arch_()); return { ok: true, plan: rp.length, renombrados: rr.n, fallas: rr.fallas }; }   // solo con aprobación del usuario (solo números)
  if (t === 'vacias') return BK_vaciasPapelera_();   // solo con aprobación del usuario: carpetas de empresa sin archivos a la papelera (solo números)
  if (t === 'rehacer') { BK_rehacer_(); try { BK_ordenarAuto_(); } catch (e) { BK_log_('⚠️ Ordenar automático', String(e.message || e).slice(0, 300)); } return BK_estado_(); }
  if (t === 'libros') { var lr = BK_rehacerLibros_(null); return { ok: true, libros: lr.n, faltan: lr.faltan.length }; }
  if (t === 'releer') { BK_props_().setProperty('BK_RELEER', String(Date.now())); return { ok: true, res: 'en la próxima vuelta se vuelven a leer todos' }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** Archivos que hay que leer: nuevos, cambiados, de una versión anterior del lector o pedidos con «Volver a leer TODO». */
function BK_porLeer_(version) {
  var arch = BK_archPorId_(), releer = Number(BK_props_().getProperty('BK_RELEER') || 0);
  var conIA = BK_si_(BK_cfg_().iaEmpresa) && !!BK_props_().getProperty('BK_IA_CLAVE');
  return BK_listar_().filter(function (f) {
    var a = arch[f.id];
    if (!a) return true;
    // 🤖 sin empresa y la IA aún no lo miró (p. ej. la clave se guardó después): solo esos se vuelven a leer
    if (conIA && !a.empresa_ruc && a.estado !== 'otro_doc' && a.estado !== 'error' && !a.ia) return true;
    if (conIA && !a.empresa_ruc && a.ia === 'falló' && Date.now() - BK_ms_(a.leido) > 3600e3) return true;   // Gemini no respondió: otra vez, 1 h después
    if (String(a.huella) !== String(f.md5)) return true;
    if (version && String(a.version) !== String(version)) return true;
    if (releer && a.leido && BK_ms_(a.leido) < releer) return true;
    return false;
  });
}

/** «2026-12-18 10:30» (hora de Lima) o fecha → milisegundos. */
function BK_ms_(v) {
  if (v instanceof Date) return v.getTime();
  var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 5, +m[5]) : 0;
}

function BK_pendientes_(d) {
  var cfg = BK_cfg_(), max = Math.max(1, Math.min(200, parseInt(d.max, 10) || parseInt(cfg.maxPorCorrida, 10) || 40));
  var l = BK_porLeer_(d.version);
  // primero lo de 📥 Entrada y lo más chico (se ve antes en la hoja)
  l.sort(function (a, b) { var ea = a.ruta[0] === BK_.ENTRADA ? 0 : 1, eb = b.ruta[0] === BK_.ENTRADA ? 0 : 1; return ea - eb || a.tam - b.tam; });
  var va = l.slice(0, max), info = {};
  va.forEach(function (f) { info[f.id] = { nombre: f.nombre, ruta: f.ruta, huella: f.md5, carpeta: f.carpetaId }; });
  BK_guardarPendInfo_(info);
  var claves = BK_contrasenas_().concat(BK_empresas_().map(function (e) { return e.ruc; }));
  var op = { ocr: BK_si_(cfg.ocr), reintentar_ocr: BK_si_(cfg.reintentarOcr), docling: BK_si_(cfg.docling), contrasenas: claves, desbloquear: BK_si_(cfg.desbloquear),
             empresas: BK_empresas_().map(function (e) { return { ruc: e.ruc, nombre: e.nombre }; }) };   // para reconocer la empresa por su nombre (BanBif)
  if (BK_si_(cfg.ia) && BK_props_().getProperty('BK_IA_CLAVE')) { op.ia_clave = BK_props_().getProperty('BK_IA_CLAVE'); op.ia_modelo = cfg.iaModelo; }
  if (BK_si_(cfg.iaEmpresa) && BK_props_().getProperty('BK_IA_CLAVE')) { op.ia_empresa = true; op.ia_clave_emp = BK_props_().getProperty('BK_IA_CLAVE'); op.ia_modelo = cfg.iaModelo; }   // solo para decir de quién es
  if (va.length) BK_log_('🤖 Robot leyendo', va.length + ' archivo(s)' + (l.length > va.length ? ' (quedan ' + (l.length - va.length) + ' para la siguiente vuelta)' : ''));
  return { ok: true, token: ScriptApp.getOAuthToken(), archivos: va.map(function (f) { return { id: f.id, nombre: f.nombre, md5: f.md5 }; }),
           quedan: l.length - va.length, opciones: op };
}

function BK_resultado_(d) {
  var r = BK_guardarResultado_(d);
  var p = BK_pendInfo_()[d.id] || {};
  if (d.desbloqueo && d.desbloqueo.rev) BK_desbloqGuardar_(d.id, d.desbloqueo.rev, p.nombre);
  if (d.error) BK_log_('❌ No se pudo leer', (p.nombre || d.id) + ': ' + String(d.error).slice(0, 200));
  else {
    var cu = d.r.cuadre || {};
    if (cu.estado === 'otro_doc') { BK_log_('⏭️ No es estado de cuenta', (p.nombre || d.id) + ' · ' + (d.r.tipo_doc || '')); return { ok: true, estado: r.estado }; }
    BK_log_({ cuadra: '✅ Cuadra', diferencia: '⚠️ Diferencia', sin_saldo: '❓ Sin saldo' }[cu.estado] || cu.estado,
      (p.nombre || d.id) + ' · ' + BK_nombreBanco_(d.r.banco) + ' · ' + (d.r.periodo || '¿periodo?') + ' · ' + cu.n + ' mov. · ' + d.r.metodo +
      ' · columnas: ' + (d.r.columnas || []).join(', ') + (cu.estado === 'diferencia' ? ' · dif ' + cu.diferencia + (cu.pagina_error ? ' (pág. ' + cu.pagina_error + ')' : '') : '') +
      (r.empresa === 'no' ? ' · ⚠️ sin empresa reconocida' : ''));
    var lp = {};
    try { lp = JSON.parse(BK_props_().getProperty('BK_LIBROS_PEND') || '{}'); } catch (e) { lp = {}; }
    BK_arch_().forEach(function (a) { if (a.id === d.id && a.empresa_ruc && a.periodo) lp[a.empresa_ruc + '|' + String(a.periodo).slice(0, 4)] = 1; });
    BK_props_().setProperty('BK_LIBROS_PEND', JSON.stringify(lp));
  }
  return { ok: true, estado: r.estado };
}

function BK_fin_(d) {
  var c = d.cuenta || {};
  BK_props_().setProperty('BK_ROBOT_FIN', String(Date.now()));
  BK_props_().setProperty('BK_QUEDAN', String(Number(d.quedan) || 0));   // si quedaron archivos, tras rehacer se pide otra vuelta
  BK_log_('🤖 Robot terminó', '✅ ' + (c.cuadra || 0) + ' cuadran · ⚠️ ' + (c.diferencia || 0) + ' con diferencia · ❓ ' + (c.sin_saldo || 0) +
    ' sin saldo · ❌ ' + (c.error || 0) + ' error · ⏭️ ' + (c.otro_doc || 0) + ' no son estados de cuenta · ' + (d.movimientos || 0) + ' movimientos');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'BK_rehacerProgramado') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('BK_rehacerProgramado').timeBased().after(60 * 1000).create();
  return { ok: true };
}

function BK_rehacerProgramado() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'BK_rehacerProgramado') ScriptApp.deleteTrigger(t); });
  var t0 = Date.now();
  BK_rehacer_();
  BK_despuesDeLeer_();   // 📂 ordenar solo y seguir leyendo lo que quedó (opcional; si falla, no traba nada)
  if (BK_si_(BK_cfg_().libros)) {
    var lp = {};
    try { lp = JSON.parse(BK_props_().getProperty('BK_LIBROS_PEND') || '{}'); } catch (e) { lp = {}; }
    BK_props_().deleteProperty('BK_LIBROS_PEND');
    if (Object.keys(lp).length) {
      var faltan = BK_rehacerLibros_(lp, t0).faltan;
      if (faltan.length) {   // no alcanzó el tiempo: lo que falta, en otra vuelta (no se pierde)
        var q = {};
        faltan.forEach(function (k) { q[k] = 1; });
        BK_props_().setProperty('BK_LIBROS_PEND', JSON.stringify(q));
        ScriptApp.newTrigger('BK_rehacerProgramado').timeBased().after(2 * 60 * 1000).create();
      }
    }
  }
}

/** Resumen para la tarea «estado»: solo números. */
function BK_estado_() {
  var a = BK_arch_(), por = {}, met = {}, bancos = {};
  a.forEach(function (x) { por[x.estado || '?'] = (por[x.estado || '?'] || 0) + 1; met[x.metodo || '-'] = (met[x.metodo || '-'] || 0) + 1; bancos[x.banco || '?'] = (bancos[x.banco || '?'] || 0) + 1; });
  return { ok: true, archivos: a.length, por_estado: por, por_metodo: met, por_banco: bancos, sin_empresa: a.filter(function (x) { return !x.empresa_ruc; }).length,
           repetidos: { copias: a.filter(function (x) { return /^copia:/.test(String(x.mismo || '')); }).length, otro_formato: a.filter(function (x) { return /^formato:/.test(String(x.mismo || '')); }).length },
           movimientos: Math.max(0, BK_hojaDatos_(BK_.H_DMOV, BK_MCOLS_).getLastRow() - 1), por_leer: BK_porLeer_('').length,
           auto: (function () { try { return BK_autoEstado_(); } catch (e) { return null; } })(),
           sin_empresa_por: (function () { var o = {}; a.filter(function (x) { return !x.empresa_ruc; }).forEach(function (x) { var k = (x.estado === 'otro_doc' ? 'no_eecc ' : '') + (x.banco || '?'); o[k] = (o[k] || 0) + 1; }); return o; })(),
           sin_cuenta_por: (function () { var o = {}; a.filter(function (x) { return !x.cuenta && x.estado !== 'otro_doc' && x.estado !== 'error'; }).forEach(function (x) { var k = x.banco || '?'; o[k] = (o[k] || 0) + 1; }); return o; })(),
           desbloqueados: BK_desbloqCuantos_(),
           sin_empresa_ia: (function () { var o = {}; a.filter(function (x) { return !x.empresa_ruc; }).forEach(function (x) { var k = String(x.estado) + '|ia=' + JSON.stringify(x.ia); o[k] = (o[k] || 0) + 1; }); return o; })(),
           ia_clave: !!BK_props_().getProperty('BK_IA_CLAVE'), ia_empresa: BK_si_(BK_cfg_().iaEmpresa),
           sin_empresa_titular: a.filter(function (x) { return !x.empresa_ruc && x.estado !== 'otro_doc'; }).filter(function (x) { return x.titular; }).length,
           renombrados: (function () { try { var h = BK_ss_().getSheetByName('_Nombres'); return h && h.getLastRow() > 1 ? h.getRange(2, 6, h.getLastRow() - 1, 1).getValues().filter(function (r) { return !r[0]; }).length : 0; } catch (e) { return null; } })(),
           renombrar_pendientes: (function () { try { return JSON.parse(BK_props_().getProperty('BK_REN_NUEVOS') || '[]').length; } catch (e) { return null; } })(),
           empresas_extra: (function () { try { var l = BK_extraFilas_(); return { filas: l.length, con_ruc: l.filter(function (x) { return x.ruc.length === 11; }).length }; } catch (e) { return null; } })(),
           en_entrada: (function () { try { var p = BK_propuestaOrden_(), o = { para_mover: p.mover.length }; p.por.forEach(function (x) { o[x.por.slice(0, 2)] = (o[x.por.slice(0, 2)] || 0) + 1; }); return o; } catch (e) { return String(e.message).slice(0, 80); } })(),
           ultimo_orden: (function () { try { var h = BK_ss_().getSheetByName('_Orden'); if (!h || h.getLastRow() < 2) return null; var v = h.getRange(2, 1, h.getLastRow() - 1, 6).getValues(), l = String(v[v.length - 1][0]), t = {};
             v.forEach(function (r) { if (String(r[0]) === l) t[r[5] || 'mover'] = (t[r[5] || 'mover'] || 0) + 1; }); return { auto: /^auto/.test(l), cuando: String(v[v.length - 1][1]), acciones: t }; } catch (e) { return null; } })(),
           cruces: (function () { try { return JSON.parse(BK_props_().getProperty('BK_CRU_RES') || 'null'); } catch (e) { return null; } })() };
}
