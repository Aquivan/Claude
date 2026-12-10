/**
 * 🤖 Telegram / WhatsApp — 📑 Declaraciones y 🔗 Cruce facturas-guías desde el bot (10/12/2026).
 *
 *  - «📑 Declaraciones»: pide a la hoja «Declaraciones · Grupo» (su puerta de tareas, deploy-declaraciones.yml) que baje
 *    de SUNAT las declaraciones (PDT 621, 601, 626) de TODAS las empresas, de un mes o un rango. El aviso llega al
 *    terminar la corrida real (declaraciones-descargar.yml).
 *  - «🔗 Cruce facturas-guías»: pone en cola el cruce de todas las empresas del año (deploy-cruce-guias.yml → la hoja
 *    del Cruce lo hace por turnos). El resultado se consulta con «📊 Resultado del cruce» (lee el 📊 Panel de esa hoja).
 * A GitHub solo viajan periodos (nada de RUC ni nombres: los registros son públicos).
 * Apagar: «declaraciones y cruce: no» en el bot (vuelve el menú de antes) · encender: «declaraciones y cruce: sí».
 * Si algo falla aquí, el resto del bot sigue igual.
 */

var TG_CRUCE_TITULO_ = '🔗 Cruce Facturas y Guías · Grupo';

function TGX_activo_() {
  try { return PropertiesService.getScriptProperties().getProperty('TG_DEC_CRUCE') !== 'no'; } catch (e) { return true; }
}
function TGX_onOff_(texto) {
  var m = String(texto || '').match(/^\s*\/?declaraciones\s+y\s+cruce\s*:?\s*(s[ií]|no)\s*[.!]?\s*$/i);
  if (!m) return null;
  var no = /^no$/i.test(m[1]);
  PropertiesService.getScriptProperties().setProperty('TG_DEC_CRUCE', no ? 'no' : 'si');
  TGX_aplicar_();
  return no ? '⚪ Listo: quité 📑 Declaraciones y 🔗 Cruce del menú de descargas. Para volver: «declaraciones y cruce: sí».'
    : '🟢 Listo: 📑 Declaraciones y 🔗 Cruce están en el menú de descargas. Para quitarlos: «declaraciones y cruce: no».';
}

var TGX_PROY_ = {
  declaraciones: { nombre: '📑 Declaraciones (PDT 621, 601, 626)', wf: 'declaraciones-descargar.yml', wfPedir: 'deploy-declaraciones.yml', soloTodas: true,
    inputs: function (x) {
      var d = String(x.desde || '').replace(/\D/g, '').slice(0, 6), h = String(x.hasta || '').replace(/\D/g, '').slice(0, 6) || d;
      if (h < d) { var t = d; d = h; h = t; }
      return { accion: 'ejecutar', tarea: 'descargar', anio: !d ? '' : d === h ? d : d + '-' + h, idx: '' };
    } },
  cruce: { nombre: '🔗 Cruce facturas y guías', wf: 'deploy-cruce-guias.yml', soloTodas: true, unPeriodo: true, sinSeguir: true,
    inputs: function (x) {
      var a = String(x.desde || '').replace(/\D/g, '').slice(0, 4) || String(new Date().getFullYear());
      return { accion: 'ejecutar', tarea: 'cruzar', anio: a, idx: '' };
    } }
};
function TGX_aplicar_() {
  var on = TGX_activo_();
  Object.keys(TGX_PROY_).forEach(function (k) { if (on) TG_PROYECTOS_[k] = TGX_PROY_[k]; else delete TG_PROYECTOS_[k]; });
  return on;
}
try { if (typeof TG_PROYECTOS_ !== 'undefined') TGX_aplicar_(); } catch (e) { console.warn('Declaraciones y cruce: ' + e.message); }   // el orden de carga de los archivos varía

/** Texto al pedirlo (el cruce no es una descarga: se pone en cola en su hoja). */
function TGX_textoPedido_(acc, txt) {
  if (acc.proyecto === 'cruce') return '✅ <b>Cruce en cola</b>: ' + txt + '\nLa hoja del Cruce lo hace sola por turnos (unos minutos por empresa). ' +
    'Para ver cómo va: botón «📊 Resultado del cruce» o escriba «¿cómo va el cruce?».';
  return '';
}

/* ---------------------------------------------------------------- leer la hoja del Cruce */

function TGX_libroCruce_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('TG_CRUCE_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { p.deleteProperty('TG_CRUCE_ID'); } }
  var it = DriveApp.searchFiles('title = "' + TG_CRUCE_TITULO_ + '" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false');
  if (!it.hasNext()) throw new Error('no encontré la hoja «' + TG_CRUCE_TITULO_ + '» en Drive');
  var f = it.next();
  p.setProperty('TG_CRUCE_ID', f.getId());
  return SpreadsheetApp.openById(f.getId());
}

/** Resultado del cruce por empresa (📊 Panel) + avance (🏢 Empresas). a = {empresa?, anio?} */
function TGX_cruce_(c, a) {
  a = a || {};
  var ss = TGX_libroCruce_(), anio = parseInt(a.anio || a.año, 10) || 0, ruc = '';
  if (a.empresa && !/^tod/i.test(String(a.empresa))) ruc = c ? ANA_empresa_(c, a.empresa) : String(a.empresa);
  var res = { columnas: ['empresa', 'año', 'compras', 'ventas', '✅ con guía', '🔎 aproximado', '⚠️ revisar', '❌ sin guía', '➖ no aplica', '🚚 guías sin factura', 'actualizado', 'avance'], filas: [] };
  var av = {}, he = ss.getSheetByName('🏢 Empresas');
  if (he && he.getLastRow() > 1) he.getRange(2, 1, he.getLastRow() - 1, 8).getDisplayValues().forEach(function (f) {
    var r = String(f[1] || f[0]).replace(/\D/g, '').slice(-11);
    if (r) av[r] = f[7];
  });
  var hp = ss.getSheetByName('📊 Panel');
  if (hp && hp.getLastRow() > 1) hp.getRange(2, 1, hp.getLastRow() - 1, 13).getDisplayValues().forEach(function (f) {
    var r = String(f[1]).replace(/\D/g, '');
    if ((ruc && r !== ruc) || (anio && Number(f[2]) !== anio)) return;
    res.filas.push([f[0], f[2], f[3], f[4], f[5], f[6], f[7], f[8], f[9], f[10] || 0, f[12], String(av[r] || '').slice(0, 160)]);
  });
  res.nota = 'Cruce de facturas (⚡ Kontaflux) con guías de remisión. «❌ sin guía» = facturas que deberían tener guía y no se encontró; ' +
    '«🚚 guías sin factura» = guías sin factura en el libro (traslados, etc.). «avance» dice si está en curso (⏳) o terminó (✅). ' +
    'Para volver a cruzar: lanzar_descarga {proyecto:"cruce"}. Enlace a la hoja: ' + ss.getUrl();
  return res;
}

/** Mensaje de Telegram con el resultado del cruce. */
function TGX_cruceTg_(ctx) {
  var r;
  try { r = TGX_cruce_(null, { anio: new Date().getFullYear() }); } catch (e) { return TG_enviar_(ctx.chatId, '⚠️ ' + TG_esc_(e.message)); }
  if (!r.filas.length) return TG_enviar_(ctx.chatId, '🔗 Aún no hay resultados del cruce de este año.', [[{ text: '🔗 Cruzar ahora', callback_data: 'dw:p:cruce' }]]);
  var txt = '🔗 <b>Cruce facturas y guías · ' + new Date().getFullYear() + '</b>\n' + r.filas.map(function (f) {
    var curso = /^⏳/.test(f[11]) ? ' ⏳ en curso' : '';
    return '• <b>' + TG_esc_(f[0]) + '</b>' + curso + ': ✅ ' + f[4] + ' · ⚠️ ' + f[6] + ' · ❌ ' + f[7] + ' · 🚚 ' + f[9] + ' <i>(' + TG_esc_(f[10]) + ')</i>';
  }).join('\n') + '\n<i>❌ = facturas sin guía · ⚠️ = revisar · 🚚 = guías sin factura.</i>';
  return TG_enviar_(ctx.chatId, txt, [[{ text: '🔗 Cruzar de nuevo', callback_data: 'dw:p:cruce' }, { text: '📄 Abrir la hoja', url: r.nota.split('Enlace a la hoja: ')[1] }]]);
}

/** WhatsApp: resultado del cruce en texto. */
function TGX_cruceWa_() {
  var r = TGX_cruce_(null, { anio: new Date().getFullYear() });
  if (!r.filas.length) return '🔗 Aún no hay resultados del cruce de este año.';
  return '🔗 *Cruce facturas y guías · ' + new Date().getFullYear() + '*\n' + r.filas.map(function (f) {
    return '• *' + f[0] + '*' + (/^⏳/.test(f[11]) ? ' ⏳ en curso' : '') + ': ✅ ' + f[4] + ' · ⚠️ ' + f[6] + ' · ❌ ' + f[7] + ' · 🚚 ' + f[9];
  }).join('\n') + '\n❌ facturas sin guía · ⚠️ revisar · 🚚 guías sin factura';
}
