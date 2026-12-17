/**
 * 🔧 Cobranzas — Tareas de mantenimiento (igual que ⚡ Kontaflux).
 * Una sola lista fija de tareas (TG_TAREAS_) que se usa por dos entradas:
 *   1) la puerta remota (aplicación web): exige una clave persistente; el repositorio público guarda
 *      SOLO su huella SHA-256 (TG_TAREA_SHA_, la escribe el workflow de despliegue); la clave nunca va al repo;
 *   2) el menú de la hoja «🔧 Tareas de mantenimiento…» (TG_menuTareas): no pide clave porque quien lo usa
 *      ya entró con su cuenta de Google. Desde el editor de Apps Script también se puede correr TG_menuTareas.
 * Solo tareas de mantenimiento o revisión: no borra ni mueve nada. Si una tarea falla, no toca lo demás.
 */
var TG_TAREAS_ = [
  // [clave, qué hace, (pregunta para un dato), (nombre del dato)]
  ['ping', 'Revisar que la puerta de tareas responde'],
  ['avisos_buzon', '📬 Revisar qué avisaría el Buzón SUNAT (solo mira: no manda ni marca nada)'],
  ['buzon_ajuste', '📬 Cambiar qué avisa el Buzón SUNAT: «todas» / «importantes» y mensajes «si» / «no»', '¿todas o importantes? (vacío = no cambiar)', 'nivel'],
  ['sire_kf', '📅 Revisar en ⚡ Kontaflux qué meses tienen el SIRE presentado (marca los presentados, como hace solo cada hora)'],
  ['fuentes_kf', '⚡ Comparar compras y ventas: Kontaflux vs. Liquidacion IGV antigua (solo mira)'],
  ['fuente_docs', '⚡ Probar de dónde lee Cobranzas las compras y ventas (cuántos libros de Kontaflux / antiguos y cuántos documentos; solo mira)'],
  ['retencion_3', '🧾 Probar la consulta de retención 3% del bot (solo cuenta)'],
  ['guias_tg', '🚚 Probar el botón «Guías de remisión» del bot: pide el mes actual de todas las empresas'],
  ['menu_tg', '⬇ Ver qué opciones tiene hoy el menú de descargas (Telegram y WhatsApp) y a qué robot va cada una (solo mira)'],
  ['cruce_tg', '🔗 Probar «📊 Resultado del cruce» del bot: lee la hoja del Cruce (solo cuenta, sin nombres)'],
  ['datos_drive', '🔒 Probar que el bot lee Retenciones y Honorarios desde Drive (solo cuenta, por número de empresa)']
];

function TG_tareaSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function TG_tareaAuth_(clave) {
  if (typeof TG_TAREA_SHA_ === 'undefined' || !TG_TAREA_SHA_) return false;   // puerta cerrada si no hay huella
  if (!clave) return false;
  return TG_tareaSha_(clave) === String(TG_TAREA_SHA_);
}

/** Corre una tarea de la lista (quien llama ya revisó la clave o es el menú de la hoja). */
function TG_tareaCorrer_(d) {
  var t = String((d && d.tarea) || '');
  if (t === 'ping') return { ok: true, pong: true, proyecto: 'cobranzas', v: 2,
    puerta: (typeof TG_TAREA_SHA_ !== 'undefined' && TG_TAREA_SHA_) ? 'abierta' : 'sin huella (se pone sola al desplegar)' };
  if (t === 'avisos_buzon') return TG_tareaAvisosBuzon_();
  if (t === 'buzon_ajuste') {   // anio = todas / importantes · correr = si / no (mensajes). Vacío = no cambia eso.
    if (String(d.idx || '') === 'ver') {   // diagnóstico: nombres de los parámetros (columna A) y si su valor tiene lista
      var shV = TG_ss_().getSheetByName(TG_HOJA_), nV = Math.min(shV.getLastRow(), 30), aV = shV.getRange(1, 1, nV, 2).getValues(), vV = shV.getRange(1, 2, nV, 1).getDataValidations();
      return { ok: true, filas: aV.map(function (r, i) { var dv = vV[i][0]; return (i + 1) + ': ' + String(r[0]).slice(0, 40) + (dv ? ' [lista: ' + String(dv.getCriteriaValues()[0]).slice(0, 40) + ']' : ''); }) };
    }
    var ssB = TG_ss_(), niv = String(d.nivel || d.anio || '').toLowerCase(), msj = String(d.correr || '').toLowerCase();
    if (/^tod/.test(niv)) TG_guardarParametro_(ssB, 'notifNivel', 'Todas'); else if (/^imp/.test(niv)) TG_guardarParametro_(ssB, 'notifNivel', 'Importantes');
    if (/^s/.test(msj)) TG_guardarParametro_(ssB, 'notifMensajes', 'SI'); else if (/^n/.test(msj)) TG_guardarParametro_(ssB, 'notifMensajes', 'NO');
    var cB = TG_cfg_(ssB);
    var colA = TG_hoja_(ssB).getRange(1, 1, 40, 2).getValues(), filas = {};
    colA.forEach(function (r, i) { var x = String(r[0]); if (/^Buzón SUNAT/.test(x)) filas[x.replace('Buzón SUNAT: ', '')] = (i + 1) + ' = ' + String(r[1]).slice(0, 15); });
    var vacias = colA.slice(3, 25).map(function (r, i) { return r[0] === '' && r[1] === '' ? i + 4 : 0; }).filter(Boolean);
    return { ok: true, que_avisa: cB.notifNivel, avisa_mensajes: cB.notifMensajes ? 'si' : 'no', solo_no_leidas: cB.notifNoLeidas !== false, filas_buzon: filas, filas_vacias: vacias };
  }
  if (t === 'sire_kf') { CacheService.getScriptCache().remove('tgv_sire_kf'); var t0 = Date.now(), nk = TGV_detectarSireRepo_(TG_ss_()); return { ok: true, libros_kontaflux: TGV_SIRE_DIAG_.libros, meses_presentados: TGV_SIRE_DIAG_.presentados, meses_solo_propuesta: TGV_SIRE_DIAG_.propuesta, marcados_nuevos: nk, seg: Math.round((Date.now() - t0) / 1000) }; }
  if (t === 'fuentes_kf') return TG_tareaFuentesKf_();
  if (t === 'retencion_3') return TG_tareaRet3_(d);
  if (t === 'guias_tg') { var p = TG_PROYECTOS_.guias, inp = p.inputs({ empresa: 'todas', desde: TG_mes_(0) }); TG_pedirProyecto_(TG_cfg_(TG_ss_()), p, inp);
    return { ok: true, pedido: p.wf, modo: inp.modo, desde: inp.desde, hasta: inp.hasta, texto: TG_textoDescarga_({ proyecto: 'guias', empresa: 'todas', desde: TG_mes_(0) }) }; }
  if (t === 'menu_tg') return { ok: true, kontaflux: TG_kfActivo_(), declaraciones_y_cruce: TGX_activo_(),
    telegram: Object.keys(TG_PROYECTOS_).map(function (k) { var p = TG_PROYECTOS_[k]; return k + ' → ' + (p.wfPedir ? p.wfPedir + ' → ' : '') + p.wf; }),
    whatsapp: TGDM_waOpc_().map(function (o, i) { return (i + 1) + '. ' + o[0]; }),
    prueba_textos: ['declaraciones', 'cruce'].filter(function (k) { return TG_PROYECTOS_[k]; }).map(function (k) { return TG_textoDescarga_({ proyecto: k, empresa: 'todas', desde: '' }); }) };
  if (t === 'datos_drive') {
    var g = TG_cfg_(TG_ss_()).cob.grupo, out = { ok: true };
    ['retenciones', 'honorarios'].forEach(function (pr) {
      out[pr] = g.map(function (ruc, i) {
        var ix = DAT_indice_(pr, ruc), ks = ix ? Object.keys(ix) : [], pdf = ks.filter(function (k) { return /\.pdf$/i.test(k); }), leido = '';
        if (pdf.length) { var b = DAT_blob_(pr, pdf[pdf.length - 1]); leido = b && b.getBytes().length > 500 ? ' · PDF leído ✅' : ' · PDF ⚠️'; }
        return 'Empresa ' + (i + 1) + ': ' + (ix === null ? 'sin carpeta' : ks.length + ' archivos') + leido;
      });
    });
    return out;
  }
  if (t === 'fuente_docs') {
    var cf = leerConfig_(ssPrincipal_()), t1 = Date.now(), lqs = buscarLiquidaciones_(cf), dd = leerDocumentosSire_(cf, lqs), porEmp = {};
    dd.forEach(function (d) { var r = cf.grupo.indexOf(d.receptorRuc) >= 0 ? d.receptorRuc : d.emisorRuc, k = 'Empresa ' + (cf.grupo.indexOf(r) + 1); porEmp[k] = (porEmp[k] || 0) + 1; });
    return { ok: true, fuente: KFX_fuente_(cf), anios: cf.anios, libros_kontaflux: lqs.filter(function (l) { return l.kf; }).length,
      libros_antiguos: lqs.filter(function (l) { return !l.kf; }).length, documentos: dd.length, por_empresa: porEmp, seg: Math.round((Date.now() - t1) / 1000) };
  }
  if (t === 'cruce_tg') { var rc = TGX_cruce_(null, { anio: new Date().getFullYear() });
    return { ok: true, empresas: rc.filas.length, filas: rc.filas.map(function (f, i) { return 'Empresa ' + (i + 1) + ': ✅ ' + f[4] + ' · ⚠️ ' + f[6] + ' · ❌ ' + f[7] + ' · 🚚 ' + f[9] + (/^⏳/.test(f[11]) ? ' · ⏳ en curso' : ''); }) }; }
  return { ok: false, error: 'tarea desconocida: ' + t };
}

/** 📬 Diagnóstico de los avisos del Buzón: cómo está configurado y cuántas notificaciones avisaría hoy con esa
 *  configuración. Solo cuenta (sin empresas, RUC ni asuntos: los registros de GitHub son públicos). No manda
 *  mensajes ni las anota como vistas. */
function TG_tareaAvisosBuzon_() {
  var ss = TG_ss_(), cfg = TG_cfg_(ss), c = TG_ctxDatos_(ss);
  var t = TG_tablaLibro_(c, 'notificaciones', 'Notificaciones');
  var I = function (n) { return TG_col_(t.columnas, n); };
  var jT = I('Tipo de documento'), jA = I('Asunto'), jG = I('Etiqueta'), jP = I('PDF'), jL = I('Leída'), jRu = I('Rutas'), jC = I('Código'), jR = I('RUC empresa'), jN = I('N° documento'), jF = I('Fecha publicación');
  var claveN = function (f) { return String(jC >= 0 && f[jC] ? f[jC] : [f[jR], f[jN], f[jF]].join('|')); };
  var V = TG_vistos_(ss), vistas = V.mapa.notif || {};
  var n = { filas: t.filas.length, sin_avisar: 0, no_leidas: 0, pasan_filtro: 0, con_pdf: 0, pdf_fallo: 0, esperando_pdf: 0 }, tipos = {};
  var paso = function (f) { return TG_notifImporta_(cfg.notifNivel, f[jT], [jG >= 0 ? f[jG] : '', f[jA]].join(' ')); };
  t.filas.forEach(function (f) {
    var pdf = jP >= 0 && TG_idDrive_(String(f[jP]).split(' ')[0]);
    if (pdf) n.con_pdf++;
    if (!pdf && jRu >= 0 && /^\s*⚠️/.test(String(f[jRu] || ''))) n.pdf_fallo++;
    if (TG_noLeida_(f, jL)) n.no_leidas++;
    if (paso(f)) { n.pasan_filtro++; var k = String(jT >= 0 && f[jT] || 'sin tipo'); tipos[k] = (tipos[k] || 0) + 1; }
    if (!vistas[claveN(f)]) n.sin_avisar++;
  });
  try { n.esperando_pdf = Object.keys(JSON.parse(PropertiesService.getScriptProperties().getProperty('TGV_NOTIF_ESPERA') || '{}')).length; } catch (x) {}
  var us = TG_usuarios_(ss).filter(function (u) { return u.activo; });
  var conNotif = us.filter(function (u) { return u.avisos.indexOf('notif') >= 0; }).length;
  return { ok: true, avisos_activos: !!cfg.avisosActivos, canal: (cfg.notifTG ? 'Telegram' : '') + (cfg.notifTG && cfg.notifWA ? ' + ' : '') + (cfg.notifWA ? 'WhatsApp' : '') || 'ninguno',
    que_avisa: /^tod/i.test(cfg.notifNivel) ? 'Todas' : /^importan|^principal/i.test(cfg.notifNivel) ? 'Importantes' : 'palabras propias',
    solo_no_leidas: cfg.notifNoLeidas !== false, avisa_mensajes: cfg.notifMensajes ? 'si' : 'no', ya_empezo: !!V.mapa.notif,
    usuarios_telegram: us.length, reciben_buzon: conNotif || ('(nadie marcó 📬: van a ' + us.filter(function (u) { return u.rol === 'admin'; }).length + ' administrador(es))'),
    conteo: n, tipos_que_avisa: tipos };
}

/** ⚡ Compara, por empresa y año, los documentos que salen de Kontaflux con los de la Liquidacion IGV antigua.
 *  Solo cantidades (empresas por su número en ⚙️ Config, sin RUC: los registros de GitHub son públicos). */
function TG_tareaFuentesKf_() {
  var cfg = leerConfig_(ssPrincipal_()), t0 = Date.now();
  var kf = KFX_libros_(cfg), ant = [];
  var it = DriveApp.searchFiles("title contains 'Liquidacion IGV ' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
  while (it.hasNext()) {
    var f = it.next(), m = f.getName().match(/^Liquidacion IGV (\d{11}) - (\d{4})$/);
    if (m && cfg.grupo.indexOf(m[1]) >= 0 && cfg.anios.indexOf(+m[2]) >= 0) ant.push({ ruc: m[1], anio: +m[2], id: f.getId() });
  }
  var grupos = {};
  kf.forEach(function (l) { (grupos[l.ruc + '|' + l.anio] = grupos[l.ruc + '|' + l.anio] || { kf: [], ant: [] }).kf.push(l); });
  ant.forEach(function (l) { (grupos[l.ruc + '|' + l.anio] = grupos[l.ruc + '|' + l.anio] || { kf: [], ant: [] }).ant.push(l); });
  var mapa = function (docs) {
    var o = {};
    docs.forEach(function (d) { o[claveDoc_(d.emisorRuc, d.tipo, d.serie, d.numero)] = d; });
    return o;
  };
  var res = [];
  Object.keys(grupos).sort().forEach(function (k) {
    var g = grupos[k], ruc = k.split('|')[0], fila = { empresa: cfg.grupo.indexOf(ruc) + 1, anio: +k.split('|')[1], libros_kf: g.kf.length, hoja_antigua: g.ant.length };
    try {
      var tk = Date.now(), dk = [];
      g.kf.forEach(function (l) { dk = dk.concat(KFX_documentos_(cfg, l)); });
      fila.seg_kf = Math.round((Date.now() - tk) / 1000);
      var ta = Date.now(), da = [];
      g.ant.forEach(function (l) { leerLiquidacionAntigua_(l, da); });
      fila.seg_antigua = Math.round((Date.now() - ta) / 1000);
      var mk = mapa(dk), ma = mapa(da), comun = 0, soloKf = 0, soloAnt = 0, difTotal = 0, difEstado = 0, porTipoSoloAnt = {}, porMesSoloAnt = {}, porEstSoloAnt = {};
      Object.keys(mk).forEach(function (c) {
        if (!ma[c]) { soloKf++; return; }
        comun++;
        if (Math.abs((mk[c].total || 0) - (ma[c].total || 0)) > 0.05) difTotal++;
        if (mk[c].estadoSire && ma[c].estadoSire && mk[c].estadoSire.slice(0, 2) !== ma[c].estadoSire.slice(0, 2)) difEstado++;
      });
      Object.keys(ma).forEach(function (c) { if (!mk[c]) { soloAnt++; var tp = normTipo_(ma[c].tipo) + (ma[c].receptorRuc === ruc ? ' compra' : ' venta'); porTipoSoloAnt[tp] = (porTipoSoloAnt[tp] || 0) + 1;
        var fm = ma[c].fecha instanceof Date ? Utilities.formatDate(ma[c].fecha, 'America/Lima', 'yyyy-MM') : String(ma[c].fecha || '').slice(0, 7); porMesSoloAnt[fm] = (porMesSoloAnt[fm] || 0) + 1; var es = String(ma[c].estadoSire || '(vacío)').slice(0, 14); porEstSoloAnt[es] = (porEstSoloAnt[es] || 0) + 1; } });
      fila.solo_antigua_por_estado = porEstSoloAnt;
      // ¿Por qué faltan? Para cada una (máx. 10), si Kontaflux tiene el mismo número con otra clave (sin datos: solo la forma).
      var forma = function (x) { return String(x || '').replace(/\d/g, '9').replace(/[A-Za-z]/g, 'A'); };
      var porNum = {};
      dk.forEach(function (d) { var n = String(d.serie || '').toUpperCase() + '-' + (+d.numero || d.numero); (porNum[n] = porNum[n] || []).push(d); });
      fila.solo_antigua_detalle = Object.keys(ma).filter(function (c) { return !mk[c]; }).slice(0, 10).map(function (c) {
        var a = ma[c], n = String(a.serie || '').toUpperCase() + '-' + (+a.numero || a.numero), p = porNum[n] || [];
        return { serie: forma(a.serie), tipo: a.tipo, emisor_largo: String(a.emisorRuc || '').length, en_kf_mismo_numero: p.length,
          kf_tipo: p.map(function (d) { return d.tipo; }).join(','), kf_mismo_emisor: p.some(function (d) { return String(d.emisorRuc) === String(a.emisorRuc); }),
          kf_mes: p.map(function (d) { return d.fecha instanceof Date ? Utilities.formatDate(d.fecha, 'America/Lima', 'yyyy-MM') : String(d.fecha || '').slice(0, 7); }).join(',') };
      });
      fila.solo_antigua_por_mes = porMesSoloAnt;
      var juntos = leerDocumentosSire_(cfg, g.kf.concat(g.ant.map(function (l) { return { ruc: l.ruc, anio: l.anio, id: l.id, complemento: g.kf.length > 0 }; })));
      fila.juntos_unicos = Object.keys(mapa(juntos)).length;
      fila.docs_kf = dk.length; fila.docs_antigua = da.length; fila.en_ambos = comun; fila.solo_kf = soloKf; fila.solo_antigua = soloAnt;
      fila.total_distinto = difTotal; fila.estado_sire_distinto = difEstado; fila.solo_antigua_por_tipo = porTipoSoloAnt;
    } catch (e) { fila.error = String(e.message).slice(0, 160); }
    res.push(fila);
  });
  var diag = {};
  try {
    var n = 0, itr = DriveApp.getFoldersByName(KFX_RAIZ_); while (itr.hasNext()) { itr.next(); n++; }
    diag.carpetas_kontaflux = n;
    var nk = 0, itk = DriveApp.searchFolders("title contains 'Kontaflux' and trashed = false"); while (itk.hasNext()) { itk.next(); nk++; }
    diag.buscar_kontaflux = nk;
    var rz = KFX_raiz_(); diag.raiz = !!rz;
    if (rz) {
      var ie = rz.getFolders(), emp = 0, conRuc = 0, delGrupo = 0, anios = 0, sub = [];
      while (ie.hasNext()) {
        var fe = ie.next(), m = fe.getName().match(/^(.*)\((\d{11})\)\s*$/); emp++;
        if (!m) continue; conRuc++;
        if (cfg.grupo.indexOf(m[2]) < 0) continue; delGrupo++;
        var ia = fe.getFolders();
        while (ia.hasNext()) { var fa = ia.next(); if (/^\d{4}$/.test(fa.getName())) { anios++; if (sub.length < 6) { var s2 = [], i2 = fa.getFolders(); while (i2.hasNext()) s2.push(i2.next().getName().slice(0, 12)); var nf = 0, i3 = fa.getFiles(); while (i3.hasNext()) { i3.next(); nf++; } sub.push(fa.getName() + ': ' + s2.join(',') + ' · ' + nf + ' archivos'); } } }
      }
      diag.carpetas_empresa = emp; diag.con_ruc = conRuc; diag.del_grupo = delGrupo; diag.carpetas_anio = anios; diag.muestra = sub;
    }
  } catch (e) { diag.error = String(e.message).slice(0, 160); }
  return { ok: true, fuente: KFX_fuente_(cfg), anios: cfg.anios, empresas: cfg.grupo.length, seg: Math.round((Date.now() - t0) / 1000), diag: diag, comparacion: res };
}

/** Entrada de la puerta remota (?canal=tarea): revisa la clave y corre la tarea. Responde JSON con
 *  ContentService, para que quien sigue la redirección 302 de Apps Script pueda leer el resultado. */
function TG_tareaWeb_(e) {
  var salida = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  var d; try { d = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return salida({ ok: false, error: 'pedido ilegible' }); }
  if (!TG_tareaAuth_(d.clave)) return salida({ ok: false, error: 'no autorizado' });
  try { return salida(TG_tareaCorrer_(d)); } catch (x) { return salida({ ok: false, error: String(x && x.message || x).slice(0, 300) }); }
}

/** 🔧 Menú «Tareas de mantenimiento…»: las mismas tareas de la puerta remota, desde la hoja. */
function TG_menuTareas() { return TG_tareaMenu_(TG_TAREAS_, TG_tareaCorrer_, 'Cobranzas'); }

function TG_tareaMenu_(lista, correr, nombre) {
  var ui = null; try { ui = SpreadsheetApp.getUi(); } catch (e) { ui = null; }   // sin hoja (editor): corre la 1.ª
  var d = { tarea: lista[0][0] }, x = lista[0];
  if (ui) {
    if (lista.length > 1) {
      var r = ui.prompt('🔧 Tareas de mantenimiento · ' + nombre,
        lista.map(function (y, i) { return (i + 1) + '. ' + y[1]; }).join('\n') + '\n\nEscriba el número (vacío = 1):', ui.ButtonSet.OK_CANCEL);
      if (r.getSelectedButton() !== ui.Button.OK) return null;
      var n = parseInt(r.getResponseText(), 10) || 1;
      if (n < 1 || n > lista.length) { ui.alert('Ese número no está en la lista.'); return null; }
      x = lista[n - 1]; d.tarea = x[0];
    }
    if (x[2]) {
      var r2 = ui.prompt('🔧 ' + x[1], x[2], ui.ButtonSet.OK_CANCEL);
      if (r2.getSelectedButton() !== ui.Button.OK) return null;
      d[x[3] || 'dato'] = String(r2.getResponseText() || '').trim();
    }
  }
  var res;
  try { res = correr(d); } catch (e) { res = { ok: false, error: String(e && e.message || e).slice(0, 300) }; }
  var cuerpo = res && (res.res || res) || {};
  var lineas = typeof cuerpo !== 'object' ? [String(cuerpo)] : Object.keys(cuerpo).filter(function (k) { return k !== 'ok'; }).map(function (k) {
    var v = cuerpo[k]; return '• ' + k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v);
  });
  var msg = (res && res.ok ? '✅ Listo: ' : '❌ No se pudo: ') + x[1] + '\n\n' + lineas.join('\n').slice(0, 1500);
  if (ui) ui.alert('🔧 Tareas de mantenimiento · ' + nombre, msg, ui.ButtonSet.OK); else Logger.log(msg);
  return res;
}

/** 🧾 Prueba de la herramienta retencion_3 (la que usa la IA del bot). Solo números por empresa (n.º de orden): sin nombres ni RUC. */
function TG_tareaRet3_(d) {
  var c = TG_ctxDatos_(TG_ss_()), anio = parseInt(d && d.anio, 10) || new Date().getFullYear(), out = [], t0 = Date.now();
  c.cfg.grupo.forEach(function (ruc, i) {
    var r = TGH_.retencion_3(c, { empresa: ruc, anio: anio, max: 1500 }), n = { compras: 0, ventas: 0, s_compras: 0, s_ventas: 0 };
    r.filas.forEach(function (f) { var k = /Compras/.test(f[1]) ? 'compras' : 'ventas'; n[k]++; n['s_' + k] = Math.round((n['s_' + k] + (Number(f[f.length - 1]) || 0)) * 100) / 100; });
    n.empresa = i + 1; out.push(n);
  });
  return { ok: true, anio: anio, segundos: Math.round((Date.now() - t0) / 1000), empresas: out };
}
