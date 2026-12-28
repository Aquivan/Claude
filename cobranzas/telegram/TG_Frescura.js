/**
 * ⏰ AVISO DE HOJAS QUE DEJARON DE ACTUALIZARSE (pedido del usuario, 01/12/2026).
 *
 * Pasó con Honorarios (13/10 → 01/12) y Retenciones (desde el 28/10): GitHub sí bajaba los datos, pero la hoja perdió su
 * actualización diaria y nadie se enteró. Ahora el vigía de cada hora (TG_vigia) mira la «Última actualización» de cada
 * hoja del grupo y, si pasó más del límite, avisa UNA vez al día a quienes tienen el aviso 🩺 de fallas, con el arreglo.
 * Funciones TGFR_.
 */

/** [nombre, de dónde sale el ID, días de tolerancia, cómo se arregla] */
function TGFR_hojas_(cfg) {
  var cob = cfg.cob || {};
  return [
    { nombre: 'Honorarios · Grupo', id: cfg.idHonorarios, dias: 2, arreglo: '🧑‍💼 Honorarios → ⏰ Activar actualización diaria' },
    { nombre: 'Retenciones · Grupo', id: cob.idRetenciones, dias: 2, arreglo: 'su menú → ⏰ Activar actualización diaria' },
    { nombre: 'Detracciones · Grupo', id: cob.idDetracciones, dias: 2, arreglo: 'su menú → ⏰ Activar actualización diaria' },
    { nombre: 'Notificaciones · Grupo', id: cfg.idNotificaciones, dias: 2, arreglo: 'su menú → ⏰ Activar actualización diaria' },
    { nombre: 'Declaraciones · Grupo', id: cfg.idDeclaraciones, dias: 40, arreglo: 'su menú → ⏰ Activar descarga mensual' },
    { nombre: 'Descarga Sire completa', id: cfg.idSire, dias: 2, sire: true, arreglo: 'SIRE SUNAT → 🔧 Reparar ejecuciones automáticas' }
  ].filter(function (h) { return h.id; });
}

/** Fecha de la última actualización que la hoja anota (⚙️ Config «Última actualización», o «Actualizado:» del Panel del SIRE). */
function TGFR_ultima_(h) {
  var ss = SpreadsheetApp.openById(h.id), txt = '';
  if (h.sire) {
    var p = ss.getSheetByName('Panel de Control') || ss.getSheets()[0];
    p.getRange(1, 1, 6, Math.min(12, p.getMaxColumns())).getDisplayValues().some(function (r) {
      return r.some(function (c) { if (/Actualizado:/i.test(c)) { txt = c; return true; } return false; });
    });
  } else {
    var c = ss.getSheets().filter(function (x) { return /config/i.test(x.getName()); })[0];
    if (c) c.getRange(1, 1, Math.min(c.getLastRow(), 40), 2).getDisplayValues().some(function (r) {
      if (/ltima actualizaci/i.test(r[0])) { txt = r[1]; return true; } return false;
    });
  }
  var m = String(txt).match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0)) : null;
}

/** 🔌 ¿La descarga SIRE antigua está apagada (la hace ⚡ Kontaflux)? Es el mismo interruptor que usan la hoja SIRE y GitHub:
 *  existe scripts/SIRE_ANTIGUO_APAGADO.txt. true / false, o null si GitHub no respondió (se vuelve a mirar en 6 horas). */
function TGFR_sireApagado_(cfg) {
  try {
    var l = TG_gh_(cfg, '/contents/scripts?ref=' + encodeURIComponent(cfg.rama));
    return Array.isArray(l) ? l.some(function (x) { return x.name === 'SIRE_ANTIGUO_APAGADO.txt'; }) : null;
  } catch (e) { console.warn('SIRE antiguo: ' + e.message); return null; }
}

/** Tarea del vigía (como TGF_aviso_): mensajes para quienes tienen el aviso 🩺 de fallas. Una vez al día por hoja. */
function TG_avisoFrescura_(c, V, cfg) {
  var props = PropertiesService.getScriptProperties(), hoy = Utilities.formatDate(new Date(), 'America/Lima', 'yyyy-MM-dd'), L = [];
  // abrir 6 hojas grandes cada hora alarga el vigía: basta con mirar cada 6 horas
  var ult = Number(props.getProperty('TGFR_ULTIMA') || 0);
  if (Date.now() - ult < 6 * 3600 * 1000) return [];
  props.setProperty('TGFR_ULTIMA', String(Date.now()));
  TGFR_hojas_(cfg).forEach(function (h) {
    var k = 'TGFR_' + h.id.slice(0, 20);
    if (props.getProperty(k) === hoy) return;
    var f = null;
    try { f = TGFR_ultima_(h); } catch (e) { return; }   // sin acceso o la hoja cambió: no se molesta
    if (!f) return;
    var dias = Math.floor((Date.now() - f.getTime()) / 86400000);
    if (dias <= h.dias) return;
    if (h.sire && TGFR_sireApagado_(cfg) !== false) return;   // 🔌 apagada a propósito: es normal que no se actualice
    props.setProperty(k, hoy);
    L.push('• <b>' + TG_esc_(h.nombre) + '</b>: última actualización el ' + Utilities.formatDate(f, 'America/Lima', 'dd/MM/yyyy') + ' (hace ' + dias + ' días).\n' +
      '   👉 Abra la hoja → ' + TG_esc_(h.arreglo) + ' (y si Google pide permisos, acéptelos). <a href="https://docs.google.com/spreadsheets/d/' + h.id + '/edit">Abrir</a>');
    try { REG_anotar_('Cobranzas', 'hoja sin actualizar', dias, h.nombre); } catch (e) {}
  });
  if (!L.length) return [];
  return [{ html: '⏰ <b>Hoja(s) que dejaron de actualizarse solas</b>\nGitHub puede estar bajando los datos, pero la hoja no los está tomando:\n\n' + L.join('\n\n') }];
}
