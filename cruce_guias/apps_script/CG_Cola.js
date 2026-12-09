/**
 * 🔗 Cruce Facturas y Guías — CG_Cola.js: el trabajo por turnos. Apps Script corta a los 6 minutos: cada vuelta trabaja
 * ~4.5 min, guarda lo leído y, si falta, se programa sola para seguir al minuto. Si algo falla en una empresa, se anota
 * en 🧾 Registro y sigue con la siguiente (no traba nada).
 *
 * Trabajo = {ruc, anio, solo: bool (solo reporte, sin leer XML nuevos)}.
 */

function CG_cola_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CG_COLA') || '[]'); } catch (e) { return []; } }
function CG_guardarCola_(q) { PropertiesService.getScriptProperties().setProperty('CG_COLA', JSON.stringify(q)); }

function CG_encolar_(trabajos) {
  var q = CG_cola_();
  trabajos.forEach(function (t) {
    var i = q.findIndex(function (x) { return x.ruc === t.ruc && x.anio === t.anio; });
    if (i >= 0) { q[i].solo = q[i].solo && t.solo; if (t.leer) q[i].leer = t.leer; } else q.push(t);
  });
  CG_guardarCola_(q);
}

function CG_seguirLuego_(min) {
  CG_quitar_('CG_seguir');
  ScriptApp.newTrigger('CG_seguir').timeBased().after((min || 1) * 60 * 1000).create();
}
function CG_seguir() { CG_quitar_('CG_seguir'); CG_trabajar(); }

/** 🛟 Si hay trabajo en cola y nada programado para seguir, lo programa (no borra lo que ya hay). Devuelve true si tuvo que hacerlo. */
function CG_vigia_(min) {
  if (!CG_cola_().length) return false;
  if (ScriptApp.getProjectTriggers().some(function (x) { return x.getHandlerFunction() === 'CG_seguir'; })) return false;
  ScriptApp.newTrigger('CG_seguir').timeBased().after((min || 2) * 60 * 1000).create();
  return true;
}

/** Atiende la cola hasta el tope de tiempo. */
function CG_trabajar() {
  var lock = LockService.getScriptLock();
  // Otro turno está trabajando: antes este turno se perdía y la cola quedaba parada. Ahora deja programado el siguiente.
  if (!lock.tryLock(5000)) { try { CG_vigia_(2); } catch (e) {} return; }
  // 🛟 respaldo: si Google corta este turno (más de 6 min), el siguiente igual arranca solo en 8 minutos
  try { CG_quitar_('CG_seguir'); ScriptApp.newTrigger('CG_seguir').timeBased().after(8 * 60 * 1000).create(); } catch (e) {}
  var t0 = Date.now(), hasta = t0 + CG_.TOPE_MS, manana = false, saltar = {}, hizo = false, durMax = 0;
  try {   // ⏱ si el turno anterior lo cortó Google (más de 6 min), queda anotado en qué etapa
    var et = PropertiesService.getScriptProperties().getProperty('CG_ETAPA');
    if (et) { PropertiesService.getScriptProperties().deleteProperty('CG_ETAPA'); CG_log_('⏱ Turno cortado', '', 'Google cortó el turno anterior en: ' + et); }
  } catch (e) {}
  try {
    while (Date.now() < hasta - 20000) {
      // 🐙 las empresas que esperan a GitHub se saltan: mientras tanto se atiende a las demás
      var t = CG_cola_().filter(function (x) { return !saltar[x.ruc + '|' + x.anio]; })[0], r;
      if (!t) break;
      // ⏱ una empresa grande tarda varios minutos: si ya no alcanza el tiempo del turno, sigue en el turno siguiente
      // (antes podía empezarla tarde y Google cortaba el turno a los 6 min a medio reporte)
      if (hizo && durMax && Date.now() + durMax > t0 + 330000) break;
      var tj = Date.now();
      try { r = CG_hacer_(t, hasta); }
      catch (e) { r = { listo: true, error: e.message }; CG_log_('❌ Error', t.ruc + ' ' + t.anio, String(e.stack || e.message).slice(0, 400)); }
      if (r.esperar) { saltar[t.ruc + '|' + t.anio] = 1; continue; }
      hizo = true; durMax = Math.max(durMax, Date.now() - tj);
      if (r.tope) { manana = true; break; }
      if (!r.listo) break;
      var q = CG_cola_(), i = q.findIndex(function (x) { return x.ruc === t.ruc && x.anio === t.anio; });
      if (i >= 0) q.splice(i, 1);
      CG_guardarCola_(q);
    }
    if (manana) {   // ⏸ tope diario de XML: sigue mañana ~00:20 (Lima)
      CG_quitar_('CG_seguir');
      var m = new Date(Utilities.formatDate(new Date(Date.now() + 864e5), CG_.ZONA, "yyyy-MM-dd'T'00:20:00XXX"));
      ScriptApp.newTrigger('CG_seguir').timeBased().at(m).create();
    } else if (CG_cola_().length) CG_seguirLuego_(hizo ? 1 : 5);   // solo esperando a GitHub: se mira cada 5 min (avisa solo al terminar)
    else CG_quitar_('CG_seguir');   // nada en cola: se quita el respaldo
  } finally { CG_etapa_(''); lock.releaseLock(); }
}

/** ⏱ Anota la etapa en curso (vacío = terminó bien) y devuelve los segundos desde la anterior. */
var CG_ET_ = { t: 0, txt: '' };
function CG_etapa_(txt) {
  var p = PropertiesService.getScriptProperties(), s = CG_ET_.t ? Math.round((Date.now() - CG_ET_.t) / 1000) : 0;
  CG_ET_.t = Date.now(); CG_ET_.txt = txt;
  try { if (txt) p.setProperty('CG_ETAPA', txt + ' (' + CG_ahora_() + ')'); else p.deleteProperty('CG_ETAPA'); } catch (e) {}
  return s;
}

/** Empresa, libros, comprobantes y guías de un trabajo (lo usan el turno y el pedido de GitHub). */
function CG_prep_(t) {
  var e = CG_empresas_(false).filter(function (x) { return x.ruc === t.ruc; })[0] || { ruc: t.ruc, nombre: t.ruc, fijo: {} };
  var L = CG_buscarLibros_(e.ruc, t.anio);
  if (t.anio === new Date().getFullYear()) {   // los enlaces pegados en 🏢 Empresas mandan (son del año actual)
    if (e.fijo.compra) L.compra = e.fijo.compra;
    if (e.fijo.venta) L.venta = e.fijo.venta;
    if (e.fijo.guias) L.guias = [{ id: e.fijo.guias, anio: t.anio }].concat(L.guias.filter(function (x) { return x.anio !== t.anio; }));
  }
  if (!L.compra && !L.venta) return { e: e, L: L, vacio: true };
  var facturas = CG_leerFacturas_(L.compra, 'compra', e.ruc).concat(CG_leerFacturas_(L.venta, 'venta', e.ruc));
  var control = [];
  L.guias.forEach(function (x) {
    try { control = control.concat(CG_leerControlGuias_(x.id)); } catch (er) { CG_log_('⚠️ Libro de guías', e.nombre, String(er.message).slice(0, 200)); }
  });
  // de los años vecinos, solo las guías cerca del borde (±60 días)
  var ini = (t.anio) + '-01-01', fin = (t.anio) + '-12-31';
  control = control.filter(function (c) {
    var f = c.fechaCtl;
    if (!f) return true;
    return (CG_dias_(ini, f) >= -60) && (CG_dias_(f, fin) >= -60);
  });
  return { e: e, L: L, facturas: facturas, control: control };
}

/** Un trabajo: leer fuentes → completar índice → cruzar → reporte. → {listo} · {esperar} si lo está leyendo GitHub. */
function CG_hacer_(t, hasta) {
  if (!t.solo && CG_ghEsperando_(t.ruc)) return { listo: false, esperar: true };
  CG_etapa_(t.ruc + ' ' + t.anio + ' · leer libros');
  var P = CG_prep_(t), e = P.e, L = P.L, tiempos = [];
  if (P.vacio) {
    CG_marcarEmpresa_(e, '⚪ ' + t.anio + ': no hay libros de Kontaflux (compras ni ventas) para cruzar.');
    return { listo: true };
  }
  var facturas = P.facturas, control = P.control;
  tiempos.push('libros ' + CG_etapa_(e.nombre + ' ' + t.anio + ' · abrir lo leído') + ' s');
  var carpeta = CG_carpetaEmpresa_(e), ind = CG_indice_(carpeta), av = { nuevas: 0, pendientes: 0 };
  tiempos.push('índice ' + CG_etapa_(e.nombre + ' ' + t.anio + ' · leer XML') + ' s');
  if (!t.solo) {
    var cfgT = CG_cfg_();
    if (CG_ghUsar_(cfgT, e.ruc, t)) {   // 🐙 XML por leer: que los lea GitHub de golpe (GITHUB: siempre · AUTO: si son muchos)
      var nf = CG_faltan_(ind, facturas, control).length;
      if (nf >= (CG_ghModo_(cfgT, t) === 'GITHUB' ? 1 : CG_GH_.MIN)) {
        try {
          CG_ghPedir_(e, t.anio);
          CG_marcarEmpresa_(e, '⏳ ' + t.anio + ': ' + nf + ' XML pedidos a GitHub (los lee en paralelo; la hoja sigue sola al terminar).');
          CG_log_('🐙 GitHub', e.nombre, t.anio + ' · pedido de ' + nf + ' XML');
          return { listo: false, esperar: true };
        } catch (x) {
          CG_ghProps_().setProperty('CG_GHNO_' + e.ruc, CG_ghHoy_());
          CG_log_('⚠️ GitHub', e.nombre, 'no se pudo pedir (' + String(x.message).slice(0, 160) + '): sigue leyendo con la hoja');
        }
      }
    }
    av = CG_completarIndice_(ind, facturas, control, hasta - 100000, cfgT.topeXml);   // deja tiempo para guardar lo leído
    if (av.nuevas) CG_guardarIndice_(carpeta, ind);
    if (av.pendientes && av.tope) {
      CG_marcarEmpresa_(e, '⏸ ' + t.anio + ': se llegó al tope de ' + cfgT.topeXml + ' XML leídos hoy; faltan ' + av.pendientes + ' (sigue sola mañana temprano).');
      CG_log_('⏸ Tope diario', e.nombre, cfgT.topeXml + ' XML leídos hoy · faltan ' + av.pendientes);
      return { listo: false, tope: true };
    }
    if (av.pendientes) {
      CG_marcarEmpresa_(e, '⏳ ' + t.anio + ': leyendo XML… faltan ' + av.pendientes + ' (sigue sola al minuto).');
      return { listo: false };
    }
  }
  if (!t.solo) tiempos.push('XML ' + CG_etapa_(e.nombre + ' ' + t.anio + ' · cruzar') + ' s'); else CG_etapa_(e.nombre + ' ' + t.anio + ' · cruzar');
  facturas.forEach(function (f) { var x = ind.f[f.idXml]; f.refs = x && x.r ? x.r : []; f.xml = !!x; });
  var guias = CG_armarGuias_(ind, control);
  var res = CG_cruzar_(e.ruc, facturas, guias, CG_cfg_(), CG_reglas_());
  tiempos.push('cruce ' + CG_etapa_(e.nombre + ' ' + t.anio + ' · escribir el reporte') + ' s');
  var ss = CG_escribirReporte_(e, t.anio, res, L, carpeta);
  tiempos.push('reporte ' + CG_etapa_(e.nombre + ' ' + t.anio + ' · panel') + ' s');
  var cuenta = CG_contar_(res);
  cuenta._huerf = res.huerfanas.length;
  CG_panel_(e, t.anio, cuenta, ss);
  var sinXmlG = guias.filter(function (g) { return g.sinXml; }).length, sinXmlF = facturas.filter(function (f) { return !f.idXml && ['01', '03'].indexOf(f.tipo) >= 0; }).length;
  CG_marcarEmpresa_(e, '✅ ' + t.anio + ': ' + facturas.length + ' comprobantes y ' + guias.length + ' guías cruzados · ❌ ' + cuenta.falta + ' · ⚠️ ' + cuenta.revisar +
    ' · 🚚 sin factura ' + res.huerfanas.length + (sinXmlG ? ' · ' + sinXmlG + ' guía(s) sin XML' : '') + (sinXmlF ? ' · ' + sinXmlF + ' factura(s) sin XML' : '') +
    (L.guias.length ? '' : ' · ⚠️ no se encontró el libro de guías (descargue las guías desde la hoja SIRE)'));
  CG_log_('✅ Cruce', e.nombre, t.anio + ' · ' + facturas.length + ' comprobantes · ' + guias.length + ' guías · ' + av.nuevas + ' XML leídos ahora · ⏱ ' + tiempos.join(', '));
  return { listo: true };
}

function CG_contar_(res) {
  var c = { compra: 0, venta: 0, ok: 0, aprox: 0, revisar: 0, falta: 0, no: 0 };
  res.filas.forEach(function (R) {
    c[R.F.lib]++;
    var e = R.estado || '';
    if (/^✅/.test(e)) c.ok++; else if (/^🔎/.test(e)) c.aprox++; else if (/^⚠️/.test(e)) c.revisar++; else if (/^❌/.test(e)) c.falta++; else c.no++;
  });
  return c;
}

function CG_marcarEmpresa_(e, txt) {
  if (!e.fila) return;
  try { CG_ss_().getSheetByName(CG_.H_EMP).getRange(e.fila, 7, 1, 2).setValues([[CG_ahora_(), txt]]); } catch (x) {}
}

function CG_panel_(e, anio, c, ss) {
  var h = CG_ss_().getSheetByName(CG_.H_PANEL), n = h.getLastRow() - 1, fila = 0;
  if (n > 0) h.getRange(2, 1, n, 3).getValues().forEach(function (f, i) { if (String(f[1]) === e.ruc && Number(f[2]) === anio) fila = i + 2; });
  if (!fila) fila = h.getLastRow() + 1;
  h.getRange(fila, 1, 1, 13).setValues([[e.nombre, e.ruc, anio, c.compra, c.venta, c.ok, c.aprox, c.revisar, c.falta, c.no, c._huerf || '', '', CG_ahora_()]]);
  h.getRange(fila, 2).setNumberFormat('@');
  h.getRange(fila, 12).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('🔗 Abrir').setLinkUrl(ss.getUrl()).build());
  h.getRange(fila, 9).setBackground(c.falta ? '#FDE2E1' : null);
  h.getRange(fila, 8).setBackground(c.revisar ? '#FEF3C7' : null);
}

/* ================================================================ menú */

function CG_menuCruzarTodo() { CG_cruzarTodo_(''); }
function CG_menuCruzarTodoGh() { CG_cruzarTodo_('GITHUB'); }
function CG_menuCruzarTodoHoja() { CG_cruzarTodo_('HOJA'); }

/** leer: '' = como diga ⚙️ Configuración → leerXml · 'GITHUB' = leer los XML en GitHub · 'HOJA' = leerlos en la hoja (.gs). */
function CG_cruzarTodo_(leer) {
  CG_preparar_();
  var emp = CG_empresas_(true), anio = new Date().getFullYear();
  if (!emp.length) { CG_ui_().alert('Primero 🔍 Buscar empresas y libros (o marque «Activa» en 🏢 Empresas).'); return; }
  if (leer === 'GITHUB' && !CG_ghToken_()) { CG_ui_().alert('Falta el token de GitHub: ⚙️ Automático → 🔑 Guardar token de GitHub.'); return; }
  CG_encolar_(emp.map(function (e) { return leer ? { ruc: e.ruc, anio: anio, leer: leer } : { ruc: e.ruc, anio: anio }; }));
  CG_log_('▶️ Cruzar todo', '', emp.length + ' empresa(s) · ' + anio + ' · XML con ' + (leer === 'GITHUB' ? '🐙 GitHub' : leer === 'HOJA' ? 'la hoja' : CG_ghModo_(CG_cfg_(), null)));
  CG_seguirLuego_();
  CG_ui_().alert('▶️ En marcha', 'Se cruzarán ' + emp.length + ' empresa(s) de ' + anio + '. La primera vez lee todos los XML y puede tardar varios minutos ' +
    '(sigue sola, por turnos). Mire el avance en 🏢 Empresas → «Resultado», o en ⏳ ¿Cómo va?.', CG_ui_().ButtonSet.OK);
}

function CG_menuCruzarUna() {
  CG_preparar_();
  var ui = CG_ui_(), emp = CG_empresas_(false);
  if (!emp.length) { ui.alert('Primero 🔍 Buscar empresas y libros.'); return; }
  var lista = emp.map(function (e, i) { return (i + 1) + '. ' + e.nombre; }).join('\n');
  var r = ui.prompt('🏢 Cruzar una empresa', lista + '\n\nEscriba el número de la empresa y el año (ej.: «2 2026»):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().match(/(\d+)\D+(\d{4})/) || r.getResponseText().match(/^(\d+)\s*$/);
  var e = m && emp[Number(m[1]) - 1], anio = m && m[2] ? Number(m[2]) : new Date().getFullYear();
  if (!e) { ui.alert('No entendí. Ejemplo: «2 2026».'); return; }
  CG_encolar_([{ ruc: e.ruc, anio: anio }]);
  CG_log_('🏢 Cruzar una', e.nombre, String(anio));
  CG_trabajar();
  ui.alert('🏢 ' + e.nombre + ' · ' + anio, 'Mire «Resultado» en 🏢 Empresas y el 📊 Panel. Si dice ⏳, sigue sola al minuto.', ui.ButtonSet.OK);
}

function CG_menuSoloReporte() {
  CG_preparar_();
  var anio = new Date().getFullYear(), emp = CG_empresas_(true);
  CG_encolar_(emp.map(function (e) { return { ruc: e.ruc, anio: anio, solo: true }; }));
  CG_log_('⚡ Solo reportes', '', emp.length + ' empresa(s)');
  CG_trabajar();
  CG_ui_().alert('⚡ Reportes rehechos con lo ya leído (útil después de cambiar ⚙️ Configuración o 📌 Reglas).');
}

function CG_menuEstado() {
  var q = CG_cola_(), emp = {};
  CG_empresas_(false).forEach(function (e) { emp[e.ruc] = e.nombre; });
  CG_ui_().alert('⏳ ¿Cómo va?', q.length ? 'En cola: ' + q.map(function (t) { return (emp[t.ruc] || t.ruc) + ' ' + t.anio + (t.solo ? ' (solo reporte)' : ''); }).join(', ') +
    '\n\nEl avance de cada empresa está en 🏢 Empresas → «Resultado».' : 'No hay nada en cola. ✅', CG_ui_().ButtonSet.OK);
}

function CG_menuDetener() {
  CG_guardarCola_([]); CG_quitar_('CG_seguir'); CG_log_('⏹ Detener', '', 'cola vaciada');
  CG_ui_().alert('⏹ Detenido. Lo ya leído de los XML queda guardado: la próxima vez sigue desde ahí.');
}

function CG_menuBorrarIndice() {
  var ui = CG_ui_();
  if (ui.alert('🧹 Borrar lo leído', 'Se borrará el archivo «_indice_cruce.json» de cada empresa (va a la papelera de Drive, se puede recuperar). ' +
    'La próxima vez se vuelven a leer todos los XML. Úselo solo si cambió algo en las guías o facturas ya leídas. ¿Continuar?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var n = 0;
  CG_empresas_(false).forEach(function (e) {
    var f = CG_archivoEn_(CG_carpetaEmpresa_(e), function (x) { return x === '_indice_cruce.json'; });
    if (f) { f.setTrashed(true); n++; }
  });
  CG_log_('🧹 Borrar índice', '', n + ' archivo(s) a la papelera');
  ui.alert('🧹 ' + n + ' índice(s) a la papelera.');
}
