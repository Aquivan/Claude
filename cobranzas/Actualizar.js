/**
 * Actualizar.js
 * Orquesta una actualizacion completa: lee fuentes → ejecuta el motor →
 * escribe las hojas. Se ejecuta sola cada 10 minutos (solo si algo cambio:
 * vouchers, SIRE, registro manual, marcas ✔/✖ o configuracion) y desde el
 * menu 💼 Cobranzas → 🔄 Actualizar ahora.
 */

function actualizacionAutomatica__reg() {
  try {
    actualizarTodo_(false);
  } catch (e) {
    Logger.log('Error en actualizacion automatica: ' + e.message + '\n' + e.stack);
  }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (PAD_actualizarSiToca_(ss)) actualizarTodo_(true);  // padrones SUNAT: una vez por semana
  } catch (e) {
    Logger.log('Error al actualizar padrones SUNAT: ' + e.message);
  }
  try {
    IMP_limpiarTemporales_(true);  // archivos subidos en 📥 Importar: a la papelera a los 7 días
  } catch (e) {
    Logger.log('Error en actualizacion automatica: ' + e.message + '\n' + e.stack);
  }
}

// Subir este numero cuando cambie la forma de calcular o escribir, para que la
// siguiente actualizacion automatica rehaga todo aunque los datos no cambien.
var VERSION_CALCULO_ = '19';

function huellaExterna_(ss, cfg, liqs) {
  var partes = ['v' + VERSION_CALCULO_, Utilities.formatDate(new Date(), 'America/Lima', 'yyyyMMdd')]; // cambia de dia: recalcular vencidos
  try { partes.push(DriveApp.getFileById(cfg.idVouchers).getLastUpdated().getTime()); } catch (e) { partes.push('sin-vouchers'); }
  liqs.forEach(function (l) { partes.push(l.id + ':' + l.actualizado); });
  if (cfg.idDetracciones) { try { partes.push('det:' + DriveApp.getFileById(cfg.idDetracciones).getLastUpdated().getTime()); } catch (e) { partes.push('sin-detracciones'); } }
  if (cfg.idRetenciones) { try { partes.push('ret:' + DriveApp.getFileById(cfg.idRetenciones).getLastUpdated().getTime()); } catch (e) { partes.push('sin-retenciones'); } }
  var man = ss.getSheetByName(HOJA.MANUAL);
  if (man && man.getLastRow() > 1) partes.push(hashTexto_(JSON.stringify(man.getRange(2, 1, man.getLastRow() - 1, 10).getDisplayValues())));
  var reas = ss.getSheetByName(HOJA_REASIGNAR_);
  if (reas && reas.getLastRow() > 3) partes.push(hashTexto_(JSON.stringify(reas.getRange(4, 1, reas.getLastRow() - 3, 6).getDisplayValues())));
  try { partes.push('ini:' + INI_huella_(ss)); } catch (e) {}
  try { partes.push('exc:' + EXC_huella_(ss)); } catch (e) {}
  try { partes.push('mon:' + MON_huella_(ss)); } catch (e) {}
  var conf = ss.getSheetByName(HOJA.CONFIG);
  if (conf) partes.push(hashTexto_(JSON.stringify(conf.getDataRange().getDisplayValues())));
  return partes.join('#');
}

function huellaMarcas_(ss) {
  var sh = ss.getSheetByName(HOJA.CONC);
  if (!sh || sh.getLastRow() < 2) return '';
  var v = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  var marcadas = [];
  v.forEach(function (r, i) { if (r[0] === true || r[1] === true) marcadas.push(i + ':' + r[0] + r[1]); });
  return marcadas.join(',');
}

function actualizarTodo_(forzar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return 'Ya hay una actualización en curso; intenta en un minuto.';
  var inicio = Date.now();
  try {
    return actualizarTodoInterno_(forzar);
  } catch (e) {
    try { bitacora_(ssPrincipal_(), 'ERROR', inicio, e.message + ' | ' + String(e.stack || '').slice(0, 400)); } catch (e2) { /* sin bitacora */ }
    throw e;
  } finally {
    lock.releaseLock();
  }
}

function actualizarTodoInterno_(forzar) {
  {
    var tIni = Date.now();   // inicio REAL de esta ejecución (antes de la huella): Google corta a los 6 min
    var ss = ssPrincipal_();
    // La hoja debe estar en hora de Peru; si no, las fechas se ven un dia antes.
    if (ss.getSpreadsheetTimeZone() !== 'America/Lima') ss.setSpreadsheetTimeZone('America/Lima');
    var props = PropertiesService.getDocumentProperties();
    var cfg = leerConfig_(ss);
    var liqs = buscarLiquidaciones_(cfg);
    var huella = huellaExterna_(ss, cfg, liqs) + '|' + huellaMarcas_(ss);
    if (!forzar && huella === props.getProperty('huella')) return 'Sin cambios.';

    var t0 = Date.now();
    bitacora_(ss, 'Inicio', t0, forzar ? 'manual' : 'automática');
    // ⏱ cuánto tarda cada lectura (el 01/12/2026 la lectura tardaba 75-185 s y una vez pasó de 6 min)
    var lect = [], tL = Date.now();
    var marca = function (n) { var a = Date.now(); lect.push(n + ' ' + Math.round((a - tL) / 1000) + 's'); tL = a; };
    var avisosRespaldo = [];
    try { avisosRespaldo = respaldarDatosManuales_(ss, 'automático', false); } catch (e) { bitacora_(ss, 'Respaldo ERROR', t0, e.message); }
    marca('respaldo');
    var decisiones = leerYGuardarDecisiones_(ss);
    marca('decisiones');
    var docs = leerDocumentosSire_(cfg, liqs).filter(function (d) {
      var t = normTipo_(d.tipo);
      if (t === '07' || t === '08') return true; // notas: siempre (se aplican a su factura)
      if (cfg.tipos.indexOf(t) === -1) return false;
      return !cfg.desde || !d.fecha || d.fecha >= cfg.desde;
    });
    // 🔗 Originales que llegaron después de su foto: se completan con lo trabajado en Fotos (solo celdas vacías; VcoCopias.js)
    marca('SIRE (' + liqs.length + ' liquidaciones)');
    var vco = { hechos: 0, avisos: [] };
    try { vco = VCO_auto_(ss, cfg); if (vco.hechos) bitacora_(ss, 'Fotos → Originales', t0, vco.hechos + ' dato(s) copiados a Originales'); } catch (e) { bitacora_(ss, 'Fotos → Originales ERROR', t0, e.message); }
    marca('fotos→originales');
    var vch = leerVouchers_(cfg);
    marca('vouchers');
    var manual = leerRegistroManual_(ss);
    var ret = leerRetencionesSunat_(cfg, manual);
    aplicarReasignaciones_(ss, ret);
    marca('retenciones');
    var det = leerDetraccionesSunat_(cfg, manual);
    marca('detracciones');

    // 📥 Saldos iniciales y facturas fuera de SIRE (SaldosIniciales.js): van DESPUÉS de las del SIRE (si la misma está en
    // el SIRE, manda la del SIRE) y sin el filtro de fecha «desde»; lo de antes del corte de esas facturas ya está en su saldo.
    var ini = { docs: [], pagos: [], cortes: {}, avisos: [], n: 0 }, pagosTodos = vch.pagos.concat(manual, ret.pagos, det.pagos);
    try {
      ini = INI_leer_(ss, cfg);
      var fi = INI_filtrarAntesDelCorte_(ini, docs.concat(ini.docs), pagosTodos.concat(ini.pagos));
      docs = fi.docs; pagosTodos = fi.pagos;
      if (ini.n) bitacora_(ss, 'Saldos iniciales', t0, ini.n + ' factura(s)' + (fi.quitados ? ' · ' + fi.quitados + ' movimiento(s) de antes del corte ya incluidos en el saldo' : ''));
    } catch (e) { bitacora_(ss, 'Saldos iniciales ERROR', t0, e.message); }
    // 🚫 facturas excluidas a mano (Excluidas.js): anuladas, canceladas antes del sistema, duplicadas…
    try {
      var ex = EXC_filtrar_(ss, docs), exP = EXC_filtrarPagos_(ss, pagosTodos); docs = ex.docs; pagosTodos = exP.pagos;
      if (ex.n || exP.n) bitacora_(ss, 'Excluidas', t0, ex.n + ' documento(s) y ' + exP.n + ' voucher(s)/movimiento(s) fuera de los reportes');
    } catch (e) { bitacora_(ss, 'Excluidas ERROR', t0, e.message); }

    try { var nMon = MON_aplicar_(ss, pagosTodos); if (nMon) bitacora_(ss, 'Montos de cruce', t0, nMon + ' voucher(s) con montos fijos'); } catch (e) { bitacora_(ss, 'Montos de cruce ERROR', t0, e.message); }   // 🔒 MontosCruce.js

    var res = ejecutarCruce_({
      docs: docs, pagos: pagosTodos, decisiones: decisiones,
      grupo: cfg.grupo, alias: cfg.aliasNombre, categorias: cfg.categorias,
      opciones: { modo: cfg.modo, tolerancia: cfg.tolerancia, diasVentana: cfg.ventana },
    });
    vch.duplicados.forEach(function (d) {
      res.errores.unshift({ tipo: 'Voucher repetido', detalle: 'Mismo banco, operación y monto que ' + d.otra + ' (se tomó solo una vez, el de ' + d.otra.split('!')[0] + ')' +
        (d.tomados.length ? '; de esta fila se completó: ' + d.tomados.join(', ') : ''), fuente: d.fuente });
    });

    ret.avisos.forEach(function (a) { res.errores.push(a); });
    ini.avisos.forEach(function (a) { res.errores.push(a); });
    (vco.avisos || []).forEach(function (a) { res.errores.unshift(a); });
    det.avisos.forEach(function (a) { res.errores.push(a); });
    avisosRespaldo.forEach(function (a) { res.errores.unshift(a); });
    marca('saldos iniciales, excluidas y cruce');
    bitacora_(ss, 'Lectura (detalle)', tIni, lect.join(' · '));
    // 🛑 Si leer ya tomó más de 3½ min, no se empieza a escribir (Google la cortaría a la mitad y dejaría hojas a medias):
    // la huella no se guarda, así que la próxima vuelta (10 min) lo rehace completo.
    if (Date.now() - tIni > 210000) {
      bitacora_(ss, 'Escritura pospuesta', tIni, 'la lectura tardó demasiado (otra hoja ocupada, p. ej. SIRE rehaciendo liquidaciones); se reintenta en la próxima vuelta');
      return 'La lectura tardó demasiado; se reintenta sola en 10 minutos.';
    }
    bitacora_(ss, 'Lectura y cruce', t0, docs.length + ' docs SIRE, ' + vch.pagos.length + ' vouchers, ' + manual.length + ' manuales, ' + ret.pagos.length + ' retenciones SUNAT, ' + det.pagos.length + ' detracciones SUNAT');

    // 🧾 Retenciones IGV 3%: qué facturas se deben retener (padrón SUNAT + detracción + S/700)
    var padron = {}, infoPadron = '';
    try {
      var rucsDocs = {};
      res.docs.forEach(function (d) { rucsDocs[d.emisorRuc] = 1; rucsDocs[d.receptorRuc] = 1; });
      try { var rb = RES_prepararPosible_(res, vch, cfg); Object.keys(rb).forEach(function (r) { rucsDocs[r] = 1; }); } catch (e) { bitacora_(ss, 'Posible retención ERROR', t0, e.message); }
      var pl = PAD_leer_(ss, rucsDocs);
      padron = pl.mapa; infoPadron = pl.info;
      RTN_evaluar_(res, cfg, padron, RTN_detraccionConfig_(ss));
    } catch (e) { bitacora_(ss, 'Retenciones ERROR', t0, e.message); }
    // 📋 «Resultado» de cada voucher en la hoja de Vouchers (ResultadoVouchers.js)
    try {
      var excl = {}; try { excl = EXC_mapa_(ss)._p || {}; } catch (e) {}
      var mapaRes = RES_textos_(res, vch, cfg, excl, padron);
      try { RES_retencionInicial_(cfg, mapaRes); } catch (e) { REG_anotar_('Cobranzas', 'retención inicial · ERROR', '', e.message); }
      var nRes = RES_escribir_(cfg, mapaRes);
      try { var rba = RBA_completar_(cfg, res, vch); if (rba) bitacora_(ss, 'RUC beneficiario por nombre', t0, rba); } catch (eR) { bitacora_(ss, 'RUC beneficiario por nombre ERROR', t0, eR.message); }
      if (nRes) bitacora_(ss, 'Resultado (Vouchers)', t0, nRes + ' celda(s) actualizadas');
    } catch (e) { bitacora_(ss, 'Resultado (Vouchers) ERROR', t0, e.message); }

    var hoy = new Date();
    var filasDocs = construirFilasDocumentos_(res, cfg, hoy);
    var t1 = Date.now();
    escribirDocumentos_(ss, filasDocs); bitacora_(ss, 'Documentos', t1, filasDocs.length + ' filas'); t1 = Date.now();
    try { bitacora_(ss, 'SSCO', t1, SSCO_escribir_(ss, res, cfg) + ' proveedores/clientes en la lista de SUNAT'); } catch (e) { bitacora_(ss, 'SSCO ERROR', t1, e.message); }
    t1 = Date.now();
    escribirPanel_(ss, filasDocs, res, cfg, liqs); bitacora_(ss, 'Panel', t1, ''); t1 = Date.now();
    escribirMovimientos_(ss, res, cfg); bitacora_(ss, 'Movimientos', t1, res.movimientos.length + ' filas'); t1 = Date.now();
    escribirConciliar_(ss, res, cfg); bitacora_(ss, 'Conciliar', t1, res.sugerencias.length + ' sugerencias, ' + res.errores.length + ' avisos, ' + res.sinCruzar.length + ' sin cruzar'); t1 = Date.now();
    escribirOtrosPagos_(ss, res, cfg); bitacora_(ss, 'Otros pagos', t1, res.sinFactura.length + ' pagos sin factura'); t1 = Date.now();
    escribirNoAplicados_(ss, res, cfg); t1 = Date.now();
    try {   // ↩️ devoluciones de proveedores detectadas: se marcan en su voucher (solo si «Tipo y Nº Doc.» está vacío)
      var nDev = marcarDevolucionesEnVouchers_(cfg, res);
      bitacora_(ss, 'Devoluciones', t1, (res.devoluciones || []).length + ' devoluciones de proveedores' + (nDev ? ', ' + nDev + ' marcada(s) en Vouchers' : ''));
    } catch (e) { bitacora_(ss, 'Devoluciones ERROR', t1, e.message); }
    t1 = Date.now();
    try { var rr = RTN_escribirHoja_(ss, res, cfg, padron, infoPadron); bitacora_(ss, 'Retenciones', t1, rr.proveedores + ' proveedores, ' + rr.facturas + ' facturas sujetas (' + rr.porAtender + ' por atender), ' + rr.vouchers + ' vouchers'); }
    catch (e) { bitacora_(ss, 'Retenciones ERROR', t1, e.message); }
    t1 = Date.now();
    try { escribirSugeridasReasignar_(ss, res, cfg); } catch (e) { bitacora_(ss, 'Reasignar ERROR', t1, e.message); }
    // 🤝 Conciliar con IA: crear/completar su pestaña y refrescar sus listas (si falla, se ve en su celda Estado).
    try { CIA_actualizarLista_(ss, null, cfg); } catch (e) {
      bitacora_(ss, 'Conciliar IA ERROR', t1, e.message);
      try { CIA_hoja_(ss).getRange('B9').setValue('❌ ' + e.message); } catch (e2) { /* nada */ }
    }
    try { IA_retirar_(ss); } catch (e) { /* el asistente anterior ya no está */ }
    try { protegerDatosManuales_(ss, cfg.confirmarManual); } catch (e) { bitacora_(ss, 'Protección ERROR', t1, e.message); }
    if (Date.now() - tIni < 300000) {
      try { renderConsulta_(ss); bitacora_(ss, 'Consulta', t1, ''); } catch (e) { bitacora_(ss, 'Consulta ERROR', t1, e.message); }
    } else {
      bitacora_(ss, 'Consulta omitida', t1, 'poco tiempo restante; se redibuja al cambiar un selector');
    }

    props.setProperty('huella', huellaExterna_(ss, cfg, liqs) + '|' + huellaMarcas_(ss));
    props.setProperty('ultimaActualizacion', new Date().toISOString());
    var aplicados = res.pagos.filter(function (p) { return p.aplicado && p.modalidad === MODALIDAD.PAGO; }).length;
    return 'Listo en ' + Math.round((Date.now() - t0) / 1000) + ' s: ' + filasDocs.length + ' documentos de ' + liqs.length +
      ' liquidaciones, ' + aplicados + ' vouchers cruzados, ' + res.sugerencias.length + ' sugerencias por revisar.';
  }
}

/** Registra una etapa en la hoja oculta _Registro (para revisar tiempos y errores). */
function bitacora_(ss, etapa, desde, detalle) {
  var sh = ss.getSheetByName('_Registro');
  if (!sh) {
    sh = ss.insertSheet('_Registro');
    sh.getRange(1, 1, 1, 4).setValues([['Fecha', 'Etapa', 'Segundos', 'Detalle']]).setFontWeight('bold');
    sh.hideSheet();
  }
  sh.appendRow([new Date(), etapa, Math.round((Date.now() - desde) / 100) / 10, String(detalle || '').slice(0, 500)]);
  if (sh.getLastRow() > 400) sh.deleteRows(2, sh.getLastRow() - 300);
}
