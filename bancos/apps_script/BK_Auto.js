/**
 * 🏦 Bancos · Grupo — BK_Auto.js: que todo pase solo.
 *
 *   ⏰ Cada cuántas horas: el robot de GitHub pasa CADA HORA, pero solo trabaja cuando toca según ⚙️ Config
 *      (cadaHoras = 1, 2, 3, 4, 6, 8, 12 o 24 · horario = «7-19», hora de Lima, «0-24» = todo el día).
 *   👀 Vigilante (con el token de GitHub guardado y vigilar = SI): la hoja mira la carpeta cada 15 minutos dentro del
 *      horario; si llegó algo nuevo (y ya terminó de subirse) llama al robot al momento, sin esperar las horas.
 *   📂 Ordenar solo (ordenarAuto = SI): después de cada lectura, lo leído pasa de 📥 Entrada a Empresa / Año / Banco,
 *      la otra copia del mismo estado de cuenta a la papelera y el de otro formato a «📑 Otros formatos».
 *      Queda anotado en 🩺 Registro y «↩️ Deshacer el último ordenar» lo regresa.
 * Si algo de esto falla, la lectura normal sigue igual.
 */
var BK_AUTO_ = { HORAS: [1, 2, 3, 4, 6, 8, 12, 24], VIGILA_MIN: 15, QUIETO_MIN: 3, ESPERA_ROBOT_MIN: 45 };

/** Horas de ⚙️ Config → número permitido (por defecto 2). */
function BK_cadaHoras_(cfg) {
  var h = parseInt(String((cfg || BK_cfg_()).cadaHoras || '2').replace(/\D/g, ''), 10) || 2;
  var ok = BK_AUTO_.HORAS.filter(function (x) { return x >= h; });
  return ok.length ? ok[0] : 24;
}

/** {desde, hasta} de ⚙️ Config → horario («7-19»; «0-24» = todo el día). */
function BK_horario_(cfg) {
  var m = String((cfg || BK_cfg_()).horario || '7-19').match(/(\d{1,2})\D+(\d{1,2})/);
  var d = m ? Math.min(23, +m[1]) : 7, h = m ? Math.min(24, +m[2]) : 19;
  return { desde: d, hasta: h };
}

function BK_horaLima_(f) { return parseInt(Utilities.formatDate(f || new Date(), BK_.ZONA, 'H'), 10); }

function BK_enHorario_(cfg, f) {
  var r = BK_horario_(cfg), h = BK_horaLima_(f);
  if (r.desde <= r.hasta) return h >= r.desde && (h <= r.hasta || r.hasta >= 24);
  return h >= r.desde || h <= r.hasta;   // por ejemplo «20-6»: de noche
}

/**
 * ¿Le toca trabajar a la vuelta AUTOMÁTICA del robot (la que pasa cada hora)? Sí si automatico = SI, está dentro del
 * horario y ya pasaron «cadaHoras» desde la última vuelta automática que trabajó. Las vueltas pedidas (📥 Leer ahora,
 * vigilante) no pasan por aquí.
 */
function BK_tocaAuto_(evento) {
  var cfg = BK_cfg_();
  if (!BK_si_(cfg.automatico)) return false;
  if (evento !== 'schedule') return true;
  if (!BK_enHorario_(cfg)) return false;
  var ult = Number(BK_props_().getProperty('BK_ULT_AUTO') || 0), cada = BK_cadaHoras_(cfg) * 3600e3;
  if (Date.now() - ult < cada - 20 * 60e3) return false;   // 20 min de holgura: GitHub a veces se atrasa
  BK_props_().setProperty('BK_ULT_AUTO', String(Date.now()));
  return true;
}

/* ------------------------------------------------------------ 👀 vigilante */

/** Pone o quita el activador de cada 15 minutos según ⚙️ Config (vigilar) y si hay token. No falla nunca. */
function BK_asegurarVigilante_() {
  try {
    var quiere = BK_si_(BK_cfg_().vigilar) && !!BK_props_().getProperty('BK_GITHUB_TOKEN');
    var ts = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'BK_vigilar'; });
    if (quiere && !ts.length) ScriptApp.newTrigger('BK_vigilar').timeBased().everyMinutes(BK_AUTO_.VIGILA_MIN).create();
    if (!quiere) ts.forEach(function (t) { ScriptApp.deleteTrigger(t); });
    return quiere;
  } catch (e) { console.warn('vigilante: ' + e.message); return null; }
}

/** Cada 15 minutos (activador): si llegó algo nuevo y ya terminó de subirse, llama al robot. */
function BK_vigilar() {
  BK_empRevisarAuto_();   // 🏢 una vez por hora: ¿alguien cambió una clave en GitHub?
  try {   // 🏢 ¿escribió un RUC en Empresas extra? se aplica sin esperar al robot
    var hx = BK_extraHuella_();
    if (BK_extraHoja_(false) && hx !== BK_props_().getProperty('BK_EXTRA_HUELLA')) {
      BK_rehacer_();
      BK_despuesDeLeer_();
      BK_log_('🏢 Empresas extra', 'cambió la pestaña: empresas reasignadas y pestañas al día');
    } else if (BK_si_(BK_cfg_().ordenarAuto)) {
      BK_ordenarAuto_();   // 📂 algo en Entrada ya tiene empresa (p. ej. se reconoció con 🔄 Rehacer): a su carpeta, sin esperar al robot
    }
  } catch (e0) { console.warn('extra: ' + e0.message); }
  try {
    var cfg = BK_cfg_();
    if (!BK_si_(cfg.vigilar) || !BK_si_(cfg.automatico) || !BK_enHorario_(cfg)) return;
    if (!BK_props_().getProperty('BK_GITHUB_TOKEN')) return;
    var pedido = Number(BK_props_().getProperty('BK_ROBOT_PEDIDO') || 0), fin = Number(BK_props_().getProperty('BK_ROBOT_FIN') || 0);
    if (pedido > fin && Date.now() - pedido < BK_AUTO_.ESPERA_ROBOT_MIN * 60e3) return;   // el robot ya está en camino
    var l = BK_porLeer_('');
    if (!l.length) return;
    var ultimo = Math.max.apply(null, l.map(function (f) { return Number(String(f.md5).split('-')[1]) || 0; }));
    if (Date.now() - ultimo < BK_AUTO_.QUIETO_MIN * 60e3) return;   // todavía se están subiendo archivos: en la próxima mirada
    BK_pedirRobot_('vigilante');
    BK_props_().setProperty('BK_ROBOT_PEDIDO', String(Date.now()));
    BK_log_('👀 Vigilante', l.length + ' archivo(s) nuevo(s) en la carpeta: robot llamado');
  } catch (e) { console.warn('vigilar: ' + e.message); }
}

/* ------------------------------------------------------------ después de cada lectura */

/** Lo llama BK_rehacerProgramado tras rehacer las pestañas: ordena solo y, si quedaron archivos sin leer, vuelve a llamar al robot. */
function BK_despuesDeLeer_() {
  try {
    var r = BK_ordenarAuto_();
    if (r && r.papelera) BK_vistaArchivos_(BK_arch_());   // las copias que se fueron a la papelera ya no se listan
  } catch (e) { BK_log_('⚠️ Ordenar automático', String(e.message || e).slice(0, 300)); }
  try {
    var quedan = Number(BK_props_().getProperty('BK_QUEDAN') || 0);
    if (quedan > 0 && BK_props_().getProperty('BK_GITHUB_TOKEN') && BK_si_(BK_cfg_().automatico)) {
      BK_pedirRobot_('sigue');
      BK_props_().setProperty('BK_ROBOT_PEDIDO', String(Date.now()));
      BK_log_('🤖 Robot', 'quedaron ' + quedan + ' archivo(s) por leer: se pidió otra vuelta');
    }
  } catch (e2) { console.warn('seguir: ' + e2.message); }
  BK_asegurarVigilante_();
}

/** Para 🩺 / tarea «estado»: cómo está lo automático (sin datos privados). */
function BK_autoEstado_() {
  var cfg = BK_cfg_(), hor = BK_horario_(cfg);
  var vig = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'BK_vigilar'; });
  return { automatico: BK_si_(cfg.automatico), cada_horas: BK_cadaHoras_(cfg), horario: hor.desde + '-' + hor.hasta, ordenar_auto: BK_si_(cfg.ordenarAuto),
           vigilar: BK_si_(cfg.vigilar), token: !!BK_props_().getProperty('BK_GITHUB_TOKEN'), vigilante_activo: vig };
}
