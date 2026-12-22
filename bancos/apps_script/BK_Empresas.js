/**
 * 🏦 Bancos · Grupo — hoja CENTRAL de la ventanita 🏢 Empresas (el código de la ventanita está en
 * .github/actions/empresas/EMP_Formulario.js y se instala igual en todas las hojas).
 *
 * Las demás hojas mandan aquí su pedido cerrado con la llave (doPost accion 'emp'); esta hoja lo guarda cerrado,
 * llama al robot «🏢 Empresas» (empresas-alta.yml) con un número de pedido, y el robot viene a buscarlo por la puerta
 * de tareas (clave de tareas), va dejando cada paso (✅ / ❌) y al final lo que GitHub tiene de cada empresa, tapado
 * (usuario a medias, 2 últimas letras de la clave, si tiene credencial SIRE, fecha y dónde se cambió).
 * Cada hora (con el vigilante) pide al robot revisar si alguien cambió algo en GitHub. Si falla, nada más se traba.
 */
var BK_EMP_ = { WORKFLOW: 'empresas-alta.yml', REVISAR_MIN: 60, PASOS_MAX: 40 };

/** Lo que piden las ventanitas (de esta hoja o, ya abierto el sobre, de las otras). */
function BK_empAtender_(o) {
  var p = BK_props_();
  if (/^ia_/.test(String(o.accion || ''))) {   // 🔑 Claves de IA (_EmpresasIA.js)
    if (typeof EMP_iaAtender_ !== 'function') throw new Error('La ventanita de claves de IA aún no está instalada en la hoja 🏦 Bancos.');
    return EMP_iaAtender_(o);
  }
  if (o.accion === 'info') {
    var info = {}; try { info = JSON.parse(p.getProperty('EMP_INFO') || '{}'); } catch (e) {}
    var tok = p.getProperty('EMP_TOKEN_OK');
    return { ok: true, info: info.empresas || {}, ultima: info.cuando || '', token: tok === null ? null : tok === '1' };
  }
  if (o.accion === 'estado') {
    var s = null; try { s = JSON.parse(p.getProperty('EMP_EST_' + o.id) || 'null'); } catch (e2) {}
    return s ? { ok: true, pasos: s.pasos, fin: !!s.fin, bien: !!s.ok }
             : { ok: true, pasos: [{ t: '⏳ Esperando al robot…' }], fin: false };
  }
  if (o.accion === 'revisar') { BK_empLlamarRobot_('revisar', ''); return { ok: true }; }
  if (o.accion === 'pedido') {
    var x = o.p || {};
    if (!/^\d{11}$/.test(String(x.ruc || ''))) throw new Error('RUC inválido');
    var id = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    p.setProperty('EMP_PED_' + id, EMP_sellar_(x));                       // guardado CERRADO (con las claves dentro)
    p.setProperty('EMP_EST_' + id, JSON.stringify({ pasos: [{ t: '⏳ Pedido enviado al robot de GitHub (tarda 1 a 3 minutos en empezar)…' }], fin: false, ok: null, cuando: Date.now() }));
    BK_empLimpiar_();
    try { BK_empLlamarRobot_('pedido', id); }
    catch (e3) { p.deleteProperty('EMP_PED_' + id); p.deleteProperty('EMP_EST_' + id); throw e3; }
    BK_log_('🏢 Empresas', 'pedido enviado al robot (' + (x.accion === 'baja' ? 'desactivar' : x.accion === 'alta_activa' ? 'activar' : 'guardar') + ', desde ' + String(x.desde || 'una hoja').slice(0, 40) + ')');
    return { ok: true, id: id };
  }
  throw new Error('pedido desconocido');
}

/** doPost accion 'emp': el sobre de otra hoja. Se rechaza si no lo cerró la llave o si ya se usó. */
function BK_empPuerta_(d) {
  try {
    var o = EMP_abrirSobre_(d.sobre), n = String(d.sobre).slice(0, 32), c = CacheService.getScriptCache();
    if (c.get('EMP_N_' + n)) return { ok: false, error: 'pedido repetido' };
    c.put('EMP_N_' + n, '1', 1800);
    return BK_empAtender_(o);
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 200) }; }
}

function BK_empLlamarRobot_(modo, id) {
  var tok = BK_props_().getProperty('BK_GITHUB_TOKEN');
  if (!tok) throw new Error('Falta el token de GitHub en la hoja 🏦 Bancos (menú 🏦 Bancos → 🔑 Guardar token de GitHub).');
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + BK_.GH.OWNER + '/' + BK_.GH.REPO + '/actions/workflows/' + BK_EMP_.WORKFLOW + '/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: BK_.GH.RAMA, inputs: { modo: modo, id: id || '' } })
  });
  if (r.getResponseCode() !== 204) throw new Error('GitHub respondió HTTP ' + r.getResponseCode() + ' al llamar al robot 🏢 Empresas.');
  BK_props_().setProperty('EMP_ROBOT', String(Date.now()));
}

/** Tareas del robot 🏢 Empresas (puerta de tareas, con su clave). Solo números y textos cortos en el registro. */
function BK_empTarea_(d) {
  var p = BK_props_();
  // 🔑 Claves de IA ↔ secreto IA_CLAVES de GitHub (respaldo; y si alguien lo cambia allá, se trae)
  if (d.tarea === 'emp_ia_dar') {
    if (typeof EMP_iaLeer_ !== 'function') return { ok: false, error: 'claves de IA no instaladas' };
    var ia = EMP_iaLeer_();
    return { ok: true, sobre: EMP_sellar_({ claves: ia.claves, ver: ia.ver }), gh: ia.gh_ts || '', n: Object.keys(ia.claves).length };
  }
  if (d.tarea === 'emp_ia_visto') {
    if (typeof EMP_iaLeer_ !== 'function') return { ok: false };
    var iv = EMP_iaLeer_();
    if (d.gh) { iv.gh_ts = String(d.gh); p.setProperty('EMP_IA', JSON.stringify(iv)); }
    return { ok: true, gh: iv.gh_ts || '', n: Object.keys(iv.claves).length };
  }
  if (d.tarea === 'emp_ia_poner') {   // lo cambiado a mano en GitHub (vale lo más reciente): llega cerrado con la llave
    if (typeof EMP_iaLeer_ !== 'function') return { ok: false };
    var x = EMP_abrirSobre_(d.sobre), di = EMP_iaLeer_(), n = 0;
    (x.claves || []).forEach(function (c) {
      var e = di.claves[c.id], cat = EMP_iaCat_(c.id);
      if (!c.clave || (e && e.clave === c.clave)) return;
      if (!cat && !(c.base && c.modelo)) return;
      di.claves[c.id] = { id: c.id, nombre: cat ? cat.nombre : (c.nombre || c.id), tipo: cat ? cat.tipo : 'openai', base: cat ? cat.base : c.base,
        imagen: cat ? cat.imagen : !!c.imagen, modelo: c.modelo || (e && e.modelo) || '', usar: e ? e.usar !== false : (cat ? cat.gratis !== false : true),
        clave: c.clave, cuando: EMP_iaAhora_(), donde: 'GitHub (IA_CLAVES)', probada: null, prev: e ? { clave: e.clave, cuando: e.cuando } : null };
      n++;
    });
    if (d.gh) di.gh_ts = String(d.gh);
    if (n) EMP_iaEscribirCentral_(di, 'github'); else p.setProperty('EMP_IA', JSON.stringify(di));
    return { ok: true, n: n };
  }
  if (d.tarea === 'emp_dar') {
    var s = p.getProperty('EMP_PED_' + d.id);
    return s ? { ok: true, sobre: s } : { ok: false, error: 'pedido no encontrado (ya se atendió o venció)' };
  }
  if (d.tarea === 'emp_paso' || d.tarea === 'emp_fin') {
    var e = {}; try { e = JSON.parse(p.getProperty('EMP_EST_' + d.id) || '{}'); } catch (x) {}
    e.pasos = (e.pasos || []).filter(function (q) { return !/^⏳ (Pedido enviado|Esperando)/.test(q.t); });
    if (d.texto) e.pasos.push({ t: String(d.texto).slice(0, 300), ok: d.bien === undefined ? null : !!d.bien });
    e.pasos = e.pasos.slice(-BK_EMP_.PASOS_MAX);
    if (d.tarea === 'emp_fin') { e.fin = true; e.ok = !!d.bien; p.deleteProperty('EMP_PED_' + d.id); }
    p.setProperty('EMP_EST_' + d.id, JSON.stringify(e));
    return { ok: true };
  }
  if (d.tarea === 'emp_info') {   // lo que GitHub tiene (tapado) + si el permiso de GitHub funciona + lo ya visto
    if (d.info) p.setProperty('EMP_INFO', JSON.stringify({ empresas: d.info, cuando: BK_ahora_() }));
    if (d.token !== undefined) p.setProperty('EMP_TOKEN_OK', d.token ? '1' : '0');
    if (d.visto) p.setProperty('EMP_VISTO', JSON.stringify(d.visto));
    if (d.registro) BK_log_('🏢 Empresas', String(d.registro).slice(0, 500));
    return { ok: true };
  }
  if (d.tarea === 'emp_visto') { var v = {}; try { v = JSON.parse(p.getProperty('EMP_VISTO') || '{}'); } catch (x2) {} return { ok: true, visto: v }; }
  return null;
}

/** Del vigilante (cada 15 min): una vez por hora, que el robot mire si alguien cambió algo en GitHub. Nunca falla. */
function BK_empRevisarAuto_() {
  try {
    var p = BK_props_();
    if (p.getProperty('EMP_TOKEN_OK') !== '1') return;   // hasta que el permiso de GitHub esté puesto, no se gasta nada
    if (Date.now() - Number(p.getProperty('EMP_ROBOT') || 0) < BK_EMP_.REVISAR_MIN * 60e3) return;
    BK_empLlamarRobot_('revisar', '');
  } catch (e) { console.warn('empresas revisar: ' + e.message); }
}

/** Borra pedidos y estados de más de 2 días. */
function BK_empLimpiar_() {
  try {
    var p = BK_props_(), todas = p.getProperties(), lim = Date.now() - 2 * 864e5;
    Object.keys(todas).forEach(function (k) {
      if (!/^EMP_EST_/.test(k)) return;
      var e = {}; try { e = JSON.parse(todas[k]); } catch (x) {}
      if (Number(e.cuando || 0) < lim) { p.deleteProperty(k); p.deleteProperty(k.replace('EMP_EST_', 'EMP_PED_')); }
    });
  } catch (e) { /* nada */ }
}
